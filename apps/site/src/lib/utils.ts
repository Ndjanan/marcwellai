import { client } from '../config/client';
export const hasWhatsapp = Boolean(client.whatsappNumber);
/** Lien WhatsApp ; sans numéro configuré, renvoie vers la page Contact (aucun faux numéro n'est jamais affiché). */
export const waLink = (msg: string) => (hasWhatsapp ? `https://wa.me/${client.whatsappNumber}?text=${encodeURIComponent(msg)}` : '/contact/');
export const abs = (path: string) => new URL(path, client.websiteUrl).href;
export const paragraphs = (s: string) => s.split(/\n{1,}/).map((p) => p.trim()).filter(Boolean);
/** Données structurées de la page d'accueil et du contact. */
export const personLd = () => ({
  '@context': 'https://schema.org', '@type': 'ProfessionalService', name: client.businessName, description: client.description, url: client.websiteUrl,
  ...(hasWhatsapp ? { telephone: `+${client.whatsappNumber}` } : {}), ...(client.email ? { email: client.email } : {}),
  ...(client.city ? { areaServed: client.city, address: { '@type': 'PostalAddress', addressLocality: client.city, addressCountry: 'CM' } } : {}),
  founder: { '@type': 'Person', name: client.owner, ...(client.photo ? { image: client.photo } : {}) },
  ...(client.socials.length ? { sameAs: client.socials.map((s) => s.url) } : {})
});
