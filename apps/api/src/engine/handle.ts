/**
 * Orchestrateur : traite UN message WhatsApp entrant de bout en bout.
 *   0. contexte (bot, commerce) → contact → conversation → enregistrement du message (idempotent)
 *   1. STOP / ré-inscription (obligation Meta)
 *   2. accès (bot activé, numéro connecté)
 *   3. pause « human_handover » : le bot se tait, Marc-Well est prévenu
 *   4. vocal / photo / autre : réponse simple (l'assistant ne lit que le texte)
 *   5. sécurité (injection, codes secrets) puis l'ASSISTANT (assistant/engine.ts) : mêmes règles que sur le site
 * Le contenu (services, démos, FAQ, bio…) est lu dans la base à chaque message (Knowledge) : rien n'est écrit dans le code.
 * L'état est sauvegardé UNE fois à la fin ; `lastProcessedProviderId` protège des doubles réponses quand la Queue rejoue un message.
 */
import type { IncomingJob } from "../../../../packages/shared/src/contracts";
import { initialState, respond, welcome } from "../assistant/engine";
import { leadAlert } from "../assistant/leads-store";
import { CTWA_WINDOW_HOURS, type EngineDeps } from "./deps";
import { M } from "./messages";
import { sendText, type Ctx } from "./outbox";
import { detectBotLoop } from "./ratelimit";
import { looksLikeInjection, matchOptOut, sharesSecretCode } from "./text";
import { emptyState, type ConversationState } from "./types";

export type HandleResult =
  | { status: "processed" }
  | { status: "duplicate" }
  | { status: "ignored"; reason: string };

export async function handleIncomingWith(deps: EngineDeps, job: IncomingJob): Promise<HandleResult> {
  const now = deps.now();
  const bot = await deps.store.getBotContext(job.botId);
  if (!bot || bot.bot.businessId !== job.businessId) {
    deps.log("error", "bot_context_missing_or_mismatch", { botId: job.botId });
    return { status: "ignored", reason: "unknown_bot" };
  }

  const from = deps.normalizePhone(job.from);
  // Message envoyé par le numéro du bot lui-même (boucle) : on ignore.
  if (bot.botPhone && deps.normalizePhone(bot.botPhone) === from) return { status: "ignored", reason: "self_message" };

  const contact = await deps.store.upsertContact(bot.business.id, from);
  const conv = await deps.store.getOrCreateConversation(bot.bot.id, bot.business.id, contact.id);
  const state: ConversationState = { ...emptyState(), ...conv.state, v: 2 };

  // Idempotence : message déjà traité (rejeu de la Queue)
  if (state.lastProcessedProviderId === job.providerMessageId) return { status: "duplicate" };

  const ins = await deps.store.insertMessage({
    conversationId: conv.id, businessId: bot.business.id, providerMessageId: job.providerMessageId, direction: "inbound",
    sender: "customer", contentType: job.type === "other" ? "unsupported" : job.type, body: job.text ?? null
  });
  if (!ins.inserted && state.lastProcessedProviderId !== job.providerMessageId) {
    deps.log("info", "resume_after_partial_processing", { providerMessageId: job.providerMessageId });
  }

  // Suivi de la fenêtre de 24 h et de l'entrée Click-to-WhatsApp
  conv.lastInboundAt = job.receivedAt && !Number.isNaN(Date.parse(job.receivedAt)) ? job.receivedAt : now.toISOString();
  conv.lastMessageAt = conv.lastInboundAt;
  if (job.referral?.source === "click_to_whatsapp") conv.entryPointExpiresAt = new Date(Date.parse(conv.lastInboundAt) + CTWA_WINDOW_HOURS * 3600_000).toISOString();

  const knowledge = await deps.store.loadKnowledge(bot.business.id);
  const ctx: Ctx = { deps, job, bot, contact, conv, state, now, seq: 0, knowledge };

  // Boucle bot-à-bot (répondeur automatique, écho, ping-pong) : on n'entretient pas la conversation.
  const loop = detectBotLoop(job.type === "text" ? job.text : undefined, await deps.store.recentMessages(conv.id, 8));
  if (loop.loop) {
    deps.log("warn", "bot_loop_detected", { conv: conv.id, reason: loop.reason });
    state.lastProcessedProviderId = job.providerMessageId;
    await deps.store.updateConversation(conv.id, { lastInboundAt: conv.lastInboundAt, lastMessageAt: conv.lastMessageAt, entryPointExpiresAt: conv.entryPointExpiresAt ?? null, state });
    return { status: "ignored", reason: `bot_loop:${loop.reason}` };
  }

  await process(ctx); // si une erreur survient, l'état n'est PAS sauvegardé : la Queue rejouera le message
  state.lastProcessedProviderId = job.providerMessageId;
  await deps.store.updateConversation(conv.id, {
    status: conv.status, humanHandoverAt: conv.humanHandoverAt ?? null, lastInboundAt: conv.lastInboundAt,
    entryPointExpiresAt: conv.entryPointExpiresAt ?? null, lastMessageAt: conv.lastMessageAt, state
  });
  return { status: "processed" };
}

async function process(c: Ctx) {
  const { deps, job, contact, conv, state } = c;
  const biz = c.knowledge.settings.brandName;

  // --- STOP / ré-inscription : prioritaires, avant tout contrôle d'accès ---
  const rawText = (job.text ?? "").trim();
  if (job.type === "text" && rawText) {
    const opt = matchOptOut(rawText);
    if (opt === "stop") {
      await deps.store.updateContact(contact.id, { optedOutAt: c.now.toISOString() });
      contact.optedOutAt = c.now.toISOString();
      state.assistant = undefined;
      const access = await deps.getBotAccess(c.bot.bot.id);
      if (access.allowed) await sendText(c, M.optOut(biz), { allowOptedOut: true }); // seule réponse permise après STOP
      return;
    }
    if (opt === "optin" && contact.optedOutAt) {
      await deps.store.updateContact(contact.id, { optedOutAt: null });
      contact.optedOutAt = null;
      const access = await deps.getBotAccess(c.bot.bot.id);
      if (access.allowed) await sendText(c, M.optIn(biz));
      return;
    }
  }
  // Un client qui a dit STOP et qui réécrit : le message est enregistré, mais plus aucun envoi automatique (règle Meta).
  if (contact.optedOutAt) return;

  // --- Accès (bot activé / connexion) ---
  const access = await deps.getBotAccess(c.bot.bot.id);
  if (!access.allowed) {
    const last = state.neutralSentAt ? Date.parse(state.neutralSentAt) : 0;
    if (access.neutralMessage && c.now.getTime() - last > 24 * 3600_000) {
      await sendText(c, access.neutralMessage);
      state.neutralSentAt = c.now.toISOString();
    }
    return; // sinon : silence
  }

  // --- Pause : Marc-Well a la main ---
  if (conv.status === "human_handover") {
    const last = state.handoverNotifiedAt ? Date.parse(state.handoverNotifiedAt) : 0;
    if (c.now.getTime() - last > 15 * 60_000) {
      await deps.store.insertNotification({
        businessId: c.bot.business.id, kind: "customer_message", conversationId: conv.id,
        title: `Nouveau message de ${contact.displayName ?? contact.whatsappId}`, body: (job.text ?? `[${job.type}]`).slice(0, 200)
      });
      state.handoverNotifiedAt = c.now.toISOString();
    }
    return;
  }

  // --- Médias : l'assistant ne lit que le texte ---
  if (job.type === "audio") { await sendText(c, M.voice()); return; }
  if (job.type !== "text" || !rawText) { await sendText(c, M.media()); return; }

  // --- Sécurité : les messages sont des données, jamais des instructions ---
  if (sharesSecretCode(rawText)) { await sendText(c, M.secretCode()); return; }
  if (looksLikeInjection(rawText)) {
    deps.log("warn", "prompt_injection_attempt", { conv: conv.id });
    await sendText(c, M.injection(biz));
    return;
  }

  await assistantTurn(c, rawText);
}

/** Un tour de l'assistant (mêmes règles que sur le site) + enregistrement du prospect + alerte de Marc-Well. */
async function assistantTurn(c: Ctx, text: string) {
  const { deps, contact, conv, state } = c;
  const first = !state.assistant;
  const phone = contact.whatsappId.startsWith("+") ? contact.whatsappId : `+${contact.whatsappId}`;
  let r = respond(state.assistant ?? initialState(), text, { knowledge: c.knowledge, knownPhone: phone });
  // Premier message sans demande claire (« Bonjour », « Salut »…) : on accueille avec le menu au lieu de « je ne sais pas ».
  if (first && r.state.step === "fallback_confirm") r = { text: welcome(c.knowledge), state: initialState(), chips: [], lead: null, event: null };
  state.assistant = r.state;
  await sendText(c, r.text);

  if (!r.lead) return;
  const saved = await deps.store.saveLead(c.bot.business.id, { ...r.lead, whatsapp: phone }, `wa:${contact.whatsappId}`);
  if (!saved) { deps.log("error", "lead_save_failed", { conv: conv.id }); return; }
  if (r.event === "handoff") {
    // Le bot se met en pause : Marc-Well répond lui-même depuis le tableau de bord (Messages).
    conv.status = "human_handover"; conv.humanHandoverAt = c.now.toISOString();
    const a = leadAlert("handoff", { ...r.lead, whatsapp: phone });
    await deps.store.insertNotification({ businessId: c.bot.business.id, kind: "handover", conversationId: conv.id, title: a.title, body: a.body });
  } else if (r.event === "appointment") {
    const a = leadAlert("appointment", { ...r.lead, whatsapp: phone });
    await deps.store.insertNotification({ businessId: c.bot.business.id, kind: "new_lead", conversationId: conv.id, title: a.title, body: a.body });
  }
}
