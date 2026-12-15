/** Faux services en mémoire pour tester le moteur sans réseau ni base. */
import type { BotAccess, IncomingJob, Messenger } from "../../packages/shared/src/contracts";
import type { LeadPatch } from "../../apps/api/src/assistant/engine";
import { buildKnowledge, type Knowledge } from "../../apps/api/src/assistant/knowledge";
import type { EngineDeps } from "../../apps/api/src/engine/deps";
import { handleIncomingWith } from "../../apps/api/src/engine/handle";
import { emptyState } from "../../apps/api/src/engine/types";
import type { BotContext, ContactRow, ConversationRow, EngineStore, NotificationRow, StoredMessage } from "../../apps/api/src/engine/types";

export const BUSINESS_ID = "m1", BOT_ID = "b1", PHONE = "+237670000001";
// Contenu de TEST uniquement : en production tout vient du tableau de bord (base de données).
export const TEST_KNOWLEDGE: Knowledge = buildKnowledge(
  { brand_name: "MARC-WELL AI", owner_name: "Marc-Well", tagline: "Je rends vos commerces plus efficaces.", hours: "lundi au samedi, 9h à 18h", city: "Yaoundé", whatsapp_number: "237699999999" },
  [
    { id: "s1", kind: "service", title: "Assistant WhatsApp", subtitle: "Un assistant qui répond à vos clients", price_label: "65 000 FCFA", features: ["Prise de rendez-vous"], limits: ["Agenda Google automatique non inclus"], sort_order: 1 },
    { id: "s2", kind: "service", title: "Suivi mensuel", price_label: "15 000 FCFA par mois", sort_order: 2 },
    { id: "d1", kind: "demo", title: "Démo immobilier", category: "immobilier", keywords: ["agence", "location"], demo_url: "https://demo.test/immo", sort_order: 3 },
    { id: "d2", kind: "demo", title: "Démo nettoyage", category: "nettoyage", demo_url: "https://demo.test/clean", sort_order: 4 }
  ],
  [], "https://site.test"
);

export interface SavedLead extends LeadPatch { businessId: string; sessionId: string }

export class FakeStore implements EngineStore {
  ctx: BotContext = {
    bot: { id: BOT_ID, businessId: BUSINESS_ID, name: "Bot", isEnabled: true, status: "active" },
    business: { id: BUSINESS_ID, businessName: "MARC-WELL AI" },
    botPhone: "+237699999999"
  };
  contacts: ContactRow[] = [];
  conversations: ConversationRow[] = [];
  messages: StoredMessage[] = [];
  notifications: NotificationRow[] = [];
  leads: SavedLead[] = [];
  knowledge: Knowledge = TEST_KNOWLEDGE;
  processed: string[] = [];
  private n = 0;
  private id(p: string) { return `${p}${++this.n}`; }

  async getBotContext(botId: string) { return botId === BOT_ID ? this.ctx : null; }
  async upsertContact(businessId: string, whatsappId: string, displayName?: string) {
    let c = this.contacts.find((x) => x.businessId === businessId && x.whatsappId === whatsappId);
    if (!c) { c = { id: this.id("c"), businessId, whatsappId, displayName: displayName ?? null }; this.contacts.push(c); }
    return c;
  }
  async getContact(id: string) { return this.contacts.find((c) => c.id === id) ?? null; }
  async updateContact(id: string, p: { optedOutAt?: string | null; marketingConsentAt?: string | null; displayName?: string }) { Object.assign(this.contacts.find((c) => c.id === id)!, p); }
  async getOrCreateConversation(botId: string, businessId: string, contactId: string) {
    let c = this.conversations.find((x) => x.botId === botId && x.contactId === contactId && x.status !== "closed");
    if (!c) { c = { id: this.id("v"), botId, businessId, contactId, status: "open", state: emptyState() }; this.conversations.push(c); }
    return JSON.parse(JSON.stringify(c)) as ConversationRow; // copie : comme une vraie base, rien n'est écrit sans updateConversation
  }
  async getConversation(id: string) { const c = this.conversations.find((x) => x.id === id); return c ? (JSON.parse(JSON.stringify(c)) as ConversationRow) : null; }
  async updateConversation(id: string, p: Partial<ConversationRow>) { Object.assign(this.conversations.find((c) => c.id === id)!, JSON.parse(JSON.stringify(p))); }
  async insertMessage(m: StoredMessage) {
    if (this.messages.some((x) => x.providerMessageId === m.providerMessageId)) return { inserted: false };
    this.messages.push({ ...m, createdAt: new Date().toISOString() }); return { inserted: true };
  }
  async recentMessages(conversationId: string, limit: number) { return this.messages.filter((m) => m.conversationId === conversationId).slice(-limit); }
  async loadKnowledge() { return this.knowledge; }
  async saveLead(businessId: string, patch: LeadPatch, sessionId: string) {
    const i = this.leads.findIndex((l) => l.businessId === businessId && l.sessionId === sessionId);
    const merged = { ...(i >= 0 ? this.leads[i] : {}), ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)), businessId, sessionId } as SavedLead;
    if (i >= 0) this.leads[i] = merged; else this.leads.push(merged);
    return { id: this.id("l"), isNew: i < 0, whatsapp: merged.whatsapp ?? null };
  }
  async insertNotification(n: NotificationRow) { this.notifications.push(n); }
  async markWebhookProcessed(eventId: string) { this.processed.push(eventId); }
}

export interface Sent { kind: "text" | "image" | "template"; to: string; text?: string; template?: string; vars?: string[]; key: string }

export class FakeMessenger implements Messenger {
  sent: Sent[] = [];
  failNext = 0;
  private n = 0;
  private seen = new Map<string, string>();
  private rec(s: Sent) {
    if (this.failNext > 0) { this.failNext--; throw new Error("réseau coupé"); }
    const prev = this.seen.get(s.key); // idempotence comme Zernio : même clé = pas de second envoi
    if (prev) return { providerMessageId: prev };
    const id = `wamid.out${++this.n}`; this.seen.set(s.key, id); this.sent.push(s); return { providerMessageId: id };
  }
  async sendText(a: { to: string; text: string; idempotencyKey: string }) { return this.rec({ kind: "text", to: a.to, text: a.text, key: a.idempotencyKey }); }
  async sendImage(a: { to: string; imageUrl: string; caption?: string; idempotencyKey: string }) { return this.rec({ kind: "image", to: a.to, text: a.caption, key: a.idempotencyKey }); }
  async sendTemplate(a: { to: string; templateName: string; variables: string[]; idempotencyKey: string }) { return this.rec({ kind: "template", to: a.to, template: a.templateName, vars: a.variables, key: a.idempotencyKey }); }
  async downloadMedia(): Promise<never> { throw new Error("non utilisé"); }
  texts() { return this.sent.map((s) => s.text ?? `[template:${s.template}]`); }
  last() { return this.sent[this.sent.length - 1]?.text ?? ""; }
  all() { return this.texts().join("\n---\n"); }
  clear() { this.sent = []; }
}

export interface World {
  store: FakeStore; messenger: FakeMessenger; deps: EngineDeps;
  clock: { now: Date }; access: { value: BotAccess };
  say(text: string, extra?: Partial<IncomingJob>): Promise<string>;
  job(text: string, extra?: Partial<IncomingJob>): IncomingJob;
}

export function makeWorld(): World {
  const store = new FakeStore(), messenger = new FakeMessenger();
  const clock = { now: new Date("2026-11-23T08:00:00Z") };
  const access = { value: { allowed: true } as BotAccess };
  let seq = 0;
  const deps: EngineDeps = {
    store, messenger,
    getBotAccess: async () => access.value,
    rateLimiter: { allow: async () => true },
    normalizePhone: (r) => `+${String(r).replace(/\D/g, "")}`,
    now: () => clock.now,
    log: () => undefined
  };
  const job = (text: string, extra: Partial<IncomingJob> = {}): IncomingJob => ({
    eventId: `e${++seq}`, botId: BOT_ID, businessId: BUSINESS_ID, from: PHONE, providerMessageId: `wamid.in${seq}`, type: "text", text,
    receivedAt: clock.now.toISOString(), ...extra
  });
  return {
    store, messenger, deps, clock, access, job,
    async say(text, extra) { messenger.clear(); await handleIncomingWith(deps, job(text, extra)); return messenger.all(); }
  };
}
