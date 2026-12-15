/**
 * Actions du tableau de bord (Messages) : répondre à un client, rendre la main à l'assistant.
 * SÉCURITÉ : `opts.businessId` (tiré du JWT) est toujours passé par les routes : on vérifie que la conversation appartient au commerce.
 */
import { inWindow } from "./outbox";
import type { EngineDeps } from "./deps";
import { emptyState } from "./types";

export class EngineActionError extends Error {
  constructor(public readonly code: "not_found" | "forbidden" | "invalid_state" | "window_closed" | "opted_out", message: string) { super(message); }
}

export interface ActionOpts { businessId?: string; userId?: string }

async function loadConv(deps: EngineDeps, conversationId: string, opts: ActionOpts) {
  const conv = await deps.store.getConversation(conversationId);
  if (!conv || (opts.businessId && conv.businessId !== opts.businessId)) throw new EngineActionError("not_found", "Conversation introuvable.");
  const [contact, bot] = await Promise.all([deps.store.getContact(conv.contactId), deps.store.getBotContext(conv.botId)]);
  if (!contact || !bot) throw new EngineActionError("not_found", "Conversation introuvable.");
  return { conv, contact, bot };
}

/** Réponse manuelle de Marc-Well. Le bot se met en pause pour ne pas parler par-dessus. Hors fenêtre de 24 h : refusé. */
export async function sendBusinessReply(deps: EngineDeps, conversationId: string, text: string, opts: ActionOpts = {}) {
  const clean = text.trim();
  if (!clean) throw new EngineActionError("invalid_state", "Le message est vide.");
  const { conv, contact, bot } = await loadConv(deps, conversationId, opts);
  if (contact.optedOutAt) throw new EngineActionError("opted_out", "Ce client s'est désinscrit (STOP) : aucun message ne peut lui être envoyé.");
  if (!inWindow(conv.lastInboundAt, deps.now())) throw new EngineActionError("window_closed", "La fenêtre de 24 h est fermée : attendez un nouveau message du client.");
  const key = `business:${conv.id}:${deps.now().getTime()}`;
  const r = await deps.messenger.sendText({ botId: bot.bot.id, to: contact.whatsappId, text: clean, idempotencyKey: key });
  await deps.store.insertMessage({ conversationId: conv.id, businessId: bot.business.id, providerMessageId: r.providerMessageId, direction: "outbound", sender: "business", contentType: "text", body: clean, deliveryStatus: "sent" });
  const patch: Parameters<typeof deps.store.updateConversation>[1] = { lastMessageAt: deps.now().toISOString() };
  if (conv.status !== "human_handover") { patch.status = "human_handover"; patch.humanHandoverAt = deps.now().toISOString(); }
  await deps.store.updateConversation(conv.id, patch);
  return { providerMessageId: r.providerMessageId };
}

/** Marc-Well rend la main à l'assistant : la conversation repart du menu. */
export async function resumeBot(deps: EngineDeps, conversationId: string, opts: ActionOpts = {}) {
  const { conv } = await loadConv(deps, conversationId, opts);
  await deps.store.updateConversation(conv.id, { status: "open", humanHandoverAt: null, state: { ...emptyState(), lastProcessedProviderId: conv.state?.lastProcessedProviderId } });
  return { status: "open" as const };
}
