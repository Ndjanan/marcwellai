/** Contenus du site et de l'assistant (MARC-WELL AI) — valeurs EXACTES des contraintes de 0510_portfolio.sql. */
export const CONTENT_KINDS = ['service', 'solution', 'demo', 'project', 'skill', 'testimonial'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];
export const CONTENT_KIND_LABEL_FR: Record<ContentKind, { one: string; many: string; hint: string }> = {
  service: { one: 'Service', many: 'Services', hint: 'Ce que vous vendez, avec un prix ou « sur devis ».' },
  solution: { one: 'Solution', many: 'Solutions', hint: 'Vos SaaS et outils (à vous ou faits pour des clients).' },
  demo: { one: 'Démo', many: 'Démos', hint: 'Un lien pour tester une solution ; l’assistant l’envoie selon le secteur du prospect.' },
  project: { one: 'Réalisation', many: 'Réalisations', hint: 'Un projet livré : problème, solution, résultat.' },
  skill: { one: 'Compétence', many: 'Compétences', hint: 'Un outil ou un savoir-faire, rangé par catégorie.' },
  testimonial: { one: 'Témoignage', many: 'Témoignages', hint: 'Un vrai avis de client. Ne jamais en inventer.' }
};
export const ITEM_STATUSES = ['live', 'beta', 'dev', 'prototype', 'archived'] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export const ITEM_STATUS_LABEL_FR: Record<ItemStatus, string> = { live: 'En ligne', beta: 'Version bêta', dev: 'En développement', prototype: 'Prototype', archived: 'Archivé' };

export interface SocialLink { label: string; url: string }
export interface SiteSettings {
  brand_name: string; owner_name: string; headline: string | null; tagline: string | null; hero_text: string | null; bio: string | null; photo_url: string | null;
  whatsapp_number: string | null; phone_display: string | null; email: string | null; city: string | null; address: string | null; hours: string | null;
  socials: SocialLink[]; site_description: string | null; cta_title: string | null; cta_text: string | null; assistant_greeting: string | null;
}
export const DEFAULT_SETTINGS: SiteSettings = {
  brand_name: 'MARC-WELL AI', owner_name: 'Marc-Well', headline: null, tagline: null, hero_text: null, bio: null, photo_url: null,
  whatsapp_number: null, phone_display: null, email: null, city: null, address: null, hours: null, socials: [],
  site_description: null, cta_title: null, cta_text: null, assistant_greeting: null
};
export interface PortfolioItem {
  id: string; kind: ContentKind; title: string; subtitle: string | null; description: string | null; category: string | null; price_label: string | null;
  status: ItemStatus | null; client_name: string | null; audience: string | null; features: string[]; limits: string[];
  problem: string | null; solution: string | null; result: string | null; delay: string | null;
  url: string | null; demo_url: string | null; image_url: string | null; parent_id: string | null; keywords: string[];
  sort_order: number; is_published: boolean;
}
export interface PublicFaq { id?: string; question: string; answer: string; keywords?: string[] }
