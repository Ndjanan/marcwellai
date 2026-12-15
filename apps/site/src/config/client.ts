/**
 * Contenu du site : lu dans la base (API publique) au moment de la construction du site. RIEN n'est écrit ici :
 * identité, textes, services, solutions, démos, réalisations, compétences, témoignages et FAQ se gèrent dans le tableau de bord
 * (menus « Mon profil et mon site » et « Contenu »), puis « Publier le site ».
 * Seuls les choix de design (couleurs) sont définis dans ce fichier.
 */
import { DEFAULT_SETTINGS, type PortfolioItem, type PublicFaq, type SiteSettings, type ContentKind } from '../../../../packages/shared/src/portfolio';

export interface SiteContent { settings: SiteSettings; items: PortfolioItem[]; faqs: PublicFaq[]; loaded: boolean }

const API = (process.env.PUBLIC_API_URL || '').replace(/\/+$/, '');

async function load(): Promise<SiteContent> {
  if (!API) {
    // Premier déploiement ou développement local : l'API n'existe pas encore. Le site s'affiche vide, avec un message de configuration.
    return { settings: DEFAULT_SETTINGS, items: [], faqs: [], loaded: false };
  }
  // Si l'API est annoncée mais ne répond pas, on ARRÊTE le build : mieux vaut garder l'ancien site que publier un site vide.
  const res = await fetch(`${API}/public/portfolio`);
  if (!res.ok) throw new Error(`[site] L'API publique a répondu ${res.status} sur /public/portfolio. Vérifiez le Worker déployé (et la migration 0510).`);
  const json = (await res.json()) as { data: { settings: Partial<SiteSettings>; items: PortfolioItem[]; faqs: PublicFaq[] } };
  return { settings: { ...DEFAULT_SETTINGS, ...json.data.settings }, items: json.data.items, faqs: json.data.faqs, loaded: true };
}

export const content: SiteContent = await load();
export const ofKind = (kind: ContentKind): PortfolioItem[] => content.items.filter((i) => i.kind === kind);

const st = content.settings;
export const client = {
  businessName: st.brand_name, owner: st.owner_name, city: st.city ?? '', address: st.address ?? '', hours: st.hours ?? '', email: st.email ?? '',
  whatsappNumber: st.whatsapp_number ?? '', phoneDisplay: st.phone_display ?? '', photo: st.photo_url ?? '', socials: st.socials, bio: st.bio ?? '',
  headline: st.headline ?? st.brand_name, tagline: st.tagline ?? '', heroText: st.hero_text ?? '',
  description: st.site_description ?? st.tagline ?? `${st.brand_name} — portfolio, services et solutions de ${st.owner_name}.`,
  cta: { title: st.cta_title ?? 'Parlons de votre projet', text: st.cta_text ?? '' },
  websiteUrl: (process.env.SITE_URL || 'http://localhost:4321').replace(/\/+$/, ''),
  // Design (pas du contenu)
  primaryColor: '#0F7A52', secondaryColor: '#0B6342', onPrimary: '#FFFFFF'
};
if (process.env.NODE_ENV === 'production' && content.loaded && !st.whatsapp_number) {
  console.warn('\n[site] ⚠ Aucun numéro WhatsApp dans « Mon profil et mon site » : les boutons WhatsApp seront masqués.\n');
}
if (process.env.NODE_ENV === 'production' && !content.loaded) {
  console.warn('\n[site] ⚠ Contenu non chargé (API injoignable au premier déploiement) : le site est vide. Remplissez le tableau de bord puis « Publier le site ».\n');
}

/** Couleur de texte lisible (noir ou blanc) sur une couleur de fond. */
export function onColor(hex: string): string {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#111111' : '#ffffff';
}
