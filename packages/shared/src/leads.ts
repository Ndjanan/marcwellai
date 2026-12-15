/** Prospects (leads) de MARC-WELL AI — valeurs EXACTES des contraintes CHECK de 0500_leads.sql. */
export const LEAD_STATUSES = ['new', 'demo_sent', 'appointment_set', 'quote_sent', 'client', 'lost'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_STATUS_LABEL_FR: Record<LeadStatus, string> = {
  new: 'Nouveau', demo_sent: 'Démo envoyée', appointment_set: 'Rendez-vous fixé', quote_sent: 'Devis envoyé', client: 'Client', lost: 'Perdu'
};
export const LEAD_SOURCES = ['site_form', 'assistant', 'whatsapp', 'manual'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];
export const LEAD_SOURCE_LABEL_FR: Record<LeadSource, string> = { site_form: 'Formulaire du site', assistant: 'Assistant du site', whatsapp: 'WhatsApp', manual: 'Ajouté à la main' };
/** Ordre de progression : l'assistant ne fait jamais reculer un prospect (« perdu » est décidé à la main). */
export const LEAD_STATUS_RANK: Record<LeadStatus, number> = { new: 0, demo_sent: 1, appointment_set: 2, quote_sent: 3, client: 4, lost: -1 };
