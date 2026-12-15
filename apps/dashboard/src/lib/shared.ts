// Contrats communs aux 5 zones (IA-1 : packages/shared/src/contracts.ts). Point d'entrée unique côté dashboard.

export { LEAD_STATUSES, LEAD_STATUS_LABEL_FR, LEAD_SOURCE_LABEL_FR } from "../../../../packages/shared/src/leads";
export type { LeadStatus, LeadSource } from "../../../../packages/shared/src/leads";

export { CONTENT_KINDS, CONTENT_KIND_LABEL_FR, ITEM_STATUSES, ITEM_STATUS_LABEL_FR, DEFAULT_SETTINGS } from "../../../../packages/shared/src/portfolio";
export type { ContentKind, ItemStatus, SiteSettings, PortfolioItem, SocialLink } from "../../../../packages/shared/src/portfolio";
