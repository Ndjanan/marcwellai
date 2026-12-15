/** Types internes du moteur WhatsApp. */
import type { AssistantState, LeadPatch } from "../assistant/engine";
import type { SaveResult } from "../assistant/leads-store";
import type { Knowledge } from "../assistant/knowledge";

export type ConversationStatus = "open" | "human_handover" | "closed";

export interface BusinessRow { id: string; businessName: string }
export interface BotRow { id: string; businessId: string; name?: string | null; isEnabled: boolean; status: string }
/** Tout ce qu'il faut savoir d'un bot pour répondre. `botPhone` = numéro WhatsApp du bot. */
export interface BotContext { bot: BotRow; business: BusinessRow; botPhone: string | null }

export interface ContactRow {
  id: string; businessId: string; whatsappId: string; displayName?: string | null;
  marketingConsentAt?: string | null; optedOutAt?: string | null;
}

/** État sauvegardé dans la conversation (JSON). */
export interface ConversationState {
  v: 2;
  assistant?: AssistantState;
  lastProcessedProviderId?: string;
  neutralSentAt?: string;
  handoverNotifiedAt?: string;
}
export const emptyState = (): ConversationState => ({ v: 2 });

export interface ConversationRow {
  id: string; botId: string; businessId: string; contactId: string;
  status: ConversationStatus;
  humanHandoverAt?: string | null;
  lastInboundAt?: string | null;
  entryPointExpiresAt?: string | null;
  lastMessageAt?: string | null;
  state: ConversationState;
}

export interface StoredMessage {
  conversationId: string; businessId?: string; providerMessageId: string;
  direction: "inbound" | "outbound"; sender: "customer" | "bot" | "business";
  contentType: string; body?: string | null; templateName?: string | null; deliveryStatus?: string | null; createdAt?: string;
}

export interface NotificationRow {
  businessId: string; kind: "handover" | "customer_message" | "new_lead";
  title: string; body: string; conversationId?: string | null;
}

export interface EngineStore {
  getBotContext(botId: string): Promise<BotContext | null>;
  upsertContact(businessId: string, whatsappId: string, displayName?: string): Promise<ContactRow>;
  getContact(id: string): Promise<ContactRow | null>;
  updateContact(id: string, patch: { optedOutAt?: string | null; marketingConsentAt?: string | null; displayName?: string }): Promise<void>;
  getOrCreateConversation(botId: string, businessId: string, contactId: string): Promise<ConversationRow>;
  getConversation(id: string): Promise<ConversationRow | null>;
  updateConversation(id: string, patch: Partial<Pick<ConversationRow, "status" | "humanHandoverAt" | "lastInboundAt" | "entryPointExpiresAt" | "state" | "lastMessageAt">>): Promise<void>;
  insertMessage(m: StoredMessage): Promise<{ inserted: boolean }>;
  recentMessages(conversationId: string, limit: number): Promise<StoredMessage[]>;
  /** Tout le contenu de l'assistant (réglages, services, démos, FAQ) : lu dans la base, jamais écrit dans le code. */
  loadKnowledge(businessId: string): Promise<Knowledge>;
  /** Prospect : une ligne par numéro WhatsApp (session `wa:<numéro>`). */
  saveLead(businessId: string, patch: LeadPatch, sessionId: string): Promise<SaveResult | null>;
  insertNotification(n: NotificationRow): Promise<void>;
  markWebhookProcessed(eventId: string): Promise<void>;
  /** Garde la raison du traitement dans webhook_events.payload._processing : lue par le diagnostic. */
  recordProcessing?(eventId: string, info: { status: string; detail?: string; attempt?: number }): Promise<void>;
}
