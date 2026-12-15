/**
 * Implémentation Supabase de `EngineStore` (clé service role : serveur uniquement).
 * Le `business_id` est toujours renseigné ou filtré explicitement, car la clé service role contourne la RLS.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { saveLead } from "../assistant/leads-store";
import { loadKnowledge } from "../assistant/knowledge";
import { emptyState } from "./types";
import type { ConversationRow, EngineStore, StoredMessage } from "./types";

function ok(r: { data: any; error: { message: string; code?: string } | null }): any {
  if (r.error) throw Object.assign(new Error(`Supabase: ${r.error.message}`), { code: r.error.code });
  return r.data;
}

const mapConv = (r: any): ConversationRow => ({
  id: r.id, botId: r.bot_id, businessId: r.business_id, contactId: r.contact_id, status: r.status,
  humanHandoverAt: r.human_handover_at, lastInboundAt: r.last_inbound_at, entryPointExpiresAt: r.entry_point_expires_at,
  lastMessageAt: r.last_message_at,
  // Ancien état (v1, du modèle) : on repart d'un état vide plutôt que de mal l'interpréter.
  state: r.state && typeof r.state === "object" && r.state.v === 2 ? r.state : emptyState()
});

const mapContact = (r: any) => ({
  id: r.id, businessId: r.business_id, whatsappId: r.whatsapp_id, displayName: r.display_name,
  marketingConsentAt: r.marketing_consent_at, optedOutAt: r.opted_out_at
});

export function createSupabaseEngineStore(db: SupabaseClient, siteUrl: string, kv?: Parameters<typeof loadKnowledge>[3]): EngineStore {
  return {
    loadKnowledge: (businessId) => loadKnowledge(db, businessId, siteUrl, kv),
    async getBotContext(botId) {
      const bot = ok(await db.from("bots").select("*").eq("id", botId).maybeSingle());
      if (!bot) return null;
      const m = ok(await db.from("businesses").select("id,business_name").eq("id", bot.business_id).maybeSingle());
      if (!m) return null;
      const acc = ok(await db.from("whatsapp_accounts").select("phone_number").eq("bot_id", botId).limit(1).maybeSingle());
      return {
        bot: { id: bot.id, businessId: bot.business_id, name: bot.name, isEnabled: !!bot.is_enabled, status: bot.status },
        business: { id: m.id, businessName: m.business_name },
        botPhone: acc?.phone_number ?? null
      };
    },

    async upsertContact(businessId, whatsappId, displayName) {
      const existing = ok(await db.from("contacts").select("*").eq("business_id", businessId).eq("whatsapp_id", whatsappId).limit(1).maybeSingle());
      if (existing) return mapContact(existing);
      const row = ok(await db.from("contacts").upsert({ business_id: businessId, whatsapp_id: whatsappId, display_name: displayName ?? null }, { onConflict: "business_id,whatsapp_id" }).select("*").single());
      return mapContact(row);
    },
    async getContact(id) { const r = ok(await db.from("contacts").select("*").eq("id", id).maybeSingle()); return r ? mapContact(r) : null; },
    async updateContact(id, p) {
      const patch: Record<string, unknown> = {};
      if (p.optedOutAt !== undefined) patch.opted_out_at = p.optedOutAt;
      if (p.marketingConsentAt !== undefined) patch.marketing_consent_at = p.marketingConsentAt;
      if (p.displayName !== undefined) patch.display_name = p.displayName;
      ok(await db.from("contacts").update(patch).eq("id", id));
    },

    async getOrCreateConversation(botId, businessId, contactId) {
      const r = ok(await db.from("conversations").select("*").eq("bot_id", botId).eq("contact_id", contactId).in("status", ["open", "human_handover"]).order("created_at", { ascending: false }).limit(1).maybeSingle());
      if (r) return mapConv(r);
      const created = ok(await db.from("conversations").insert({ bot_id: botId, business_id: businessId, contact_id: contactId, status: "open", state: emptyState() }).select("*").single());
      return mapConv(created);
    },
    async getConversation(id) { const r = ok(await db.from("conversations").select("*").eq("id", id).maybeSingle()); return r ? mapConv(r) : null; },
    async updateConversation(id, p) {
      const patch: Record<string, unknown> = {};
      if (p.status !== undefined) patch.status = p.status;
      if (p.humanHandoverAt !== undefined) patch.human_handover_at = p.humanHandoverAt;
      if (p.lastInboundAt !== undefined) patch.last_inbound_at = p.lastInboundAt;
      if (p.entryPointExpiresAt !== undefined) patch.entry_point_expires_at = p.entryPointExpiresAt;
      if (p.lastMessageAt !== undefined) patch.last_message_at = p.lastMessageAt;
      if (p.state !== undefined) patch.state = p.state;
      ok(await db.from("conversations").update(patch).eq("id", id));
    },

    async insertMessage(m: StoredMessage) {
      const rows = ok(await db.from("messages").upsert({
        conversation_id: m.conversationId, business_id: m.businessId, provider_message_id: m.providerMessageId, direction: m.direction, sender: m.sender,
        content_type: m.contentType, body: m.body ?? null, template_name: m.templateName ?? null, delivery_status: m.deliveryStatus ?? null
      }, { onConflict: "provider_message_id", ignoreDuplicates: true }).select("id"));
      return { inserted: (rows?.length ?? 0) > 0 };
    },
    async recentMessages(conversationId, limit) {
      const rows = ok(await db.from("messages").select("*").eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(limit)) ?? [];
      return rows.reverse().map((r: any): StoredMessage => ({
        conversationId: r.conversation_id, businessId: r.business_id, providerMessageId: r.provider_message_id, direction: r.direction, sender: r.sender,
        contentType: r.content_type, body: r.body, templateName: r.template_name, deliveryStatus: r.delivery_status, createdAt: r.created_at
      }));
    },

    async saveLead(businessId, patch, sessionId) { return saveLead(db, businessId, "whatsapp", patch, sessionId); },
    async insertNotification(n) {
      ok(await db.from("business_notifications").insert({ business_id: n.businessId, kind: n.kind, title: n.title, body: n.body, conversation_id: n.conversationId ?? null }));
    },

    async recordProcessing(eventId, info) {
      const cur = ok(await db.from("webhook_events").select("payload").eq("provider", "zernio").eq("event_id", eventId).maybeSingle());
      if (!cur) return;
      const payload = { ...(cur.payload ?? {}), _processing: { ...info, detail: info.detail?.slice(0, 400), at: new Date().toISOString() } };
      ok(await db.from("webhook_events").update({ payload }).eq("provider", "zernio").eq("event_id", eventId));
    },
    async markWebhookProcessed(eventId) {
      ok(await db.from("webhook_events").update({ processed_at: new Date().toISOString() }).eq("provider", "zernio").eq("event_id", eventId));
    }
  };
}
