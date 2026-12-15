import type { LeadSource, LeadStatus } from "./shared";

export interface Business { id: string; business_name: string; city: string | null }
export interface Bot { id: string; name: string | null; is_enabled: boolean; status: "draft" | "pending_connection" | "active" | "paused"; paused_reason: string | null }
export interface WhatsappInfo { phone_number: string | null; connection_status: string | null; connected: boolean }
export interface Me { user_id: string; role: string; is_staff: boolean; business: Business | null; bot: Bot | null; whatsapp: WhatsappInfo | null }

export interface Faq { id: string; question: string; answer: string; keywords: string[]; is_active: boolean }

export interface ConversationSummary {
  id: string; status: "open" | "human_handover" | "closed"; needs_human: boolean; last_message_at: string | null;
  contact: { id: string; display_name: string | null; whatsapp_id: string | null; anonymized: boolean } | null; preview: string | null; last_sender: string | null;
}
export interface ConversationDetail { id: string; status: string; needs_human: boolean; window_open: boolean; contact: ConversationSummary["contact"] }
export interface ChatMessage {
  id: string; direction: "inbound" | "outbound"; sender: "customer" | "bot" | "business"; content_type: string; body: string | null;
  transcription: string | null; delivery_status: string | null; created_at: string;
}
export interface Summary { conversations_today: number; handover_waiting: number; bot: { is_enabled: boolean; status: string } | null }
export interface PageMeta { page: number; limit: number; has_more: boolean }

export interface Lead {
  id: string; name: string | null; shop_name: string | null; activity: string | null; whatsapp: string | null; need: string | null;
  offer: string | null; source: LeadSource; status: LeadStatus; sector: string | null;
  main_problem: string | null; timeline: string | null; availability: string | null; notes: string | null;
  demo_sent_at: string | null; appointment_requested_at: string | null; created_at: string; updated_at: string;
}
export interface LeadsSummary {
  total: number; this_week: number; demos: number; appointments: number;
  by_status: Record<LeadStatus, number>; by_offer: Record<string, number>;
}
