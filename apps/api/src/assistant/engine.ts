/**
 * Assistant MARC-WELL AI — moteur de conversation DÉTERMINISTE (aucun appel à un modèle d'IA générative).
 * Pourquoi : les règles métier sont strictes (jamais de prix inventé, toujours les services avant de conclure, toujours une question finale).
 * Une machine à états les garantit et se teste.
 * TOUT le contenu (services, prix, solutions, démos, bio, FAQ, coordonnées) vient de `Knowledge`, donc du tableau de bord : rien n'est écrit ici.
 * Fonction pure : (état, message, connaissances) -> (réponse, nouvel état, fiche prospect à enregistrer).
 */
import { ITEM_STATUS_LABEL_FR, type ItemStatus } from '../../../../packages/shared/src/portfolio';
import { normalizePhone } from '../lib/phone';
import { ofKind, type KFaq, type KItem, type Knowledge } from './knowledge';
const cleanPhone = (s: string): string | null => normalizePhone(s);

export type Step =
  | 'menu' | 'offers_choice' | 'q_shop' | 'q_activity' | 'q_problem' | 'q_timeline' | 'demo_followup'
  | 'rdv_name' | 'rdv_phone' | 'rdv_slots' | 'handoff_phone' | 'fallback_confirm';

export interface AssistantData {
  shop?: string; activity?: string; problem?: string; timeline?: string; name?: string; phone?: string; slots?: string;
  /** Titre du service qui intéresse le visiteur. */
  offer?: string; reason?: string;
  /** Id de la démo envoyée : le lien est relu dans les connaissances, jamais pris dans l'état renvoyé par le navigateur. */
  demoId?: string;
}
export interface AssistantState { step: Step; offersShown: boolean; pending: 'demo' | 'rdv' | null; data: AssistantData }

export interface LeadPatch {
  name?: string; shop_name?: string; activity?: string; whatsapp?: string; need?: string; offer?: string;
  sector?: string; main_problem?: string; timeline?: string; availability?: string;
  status?: 'new' | 'demo_sent' | 'appointment_set'; demo_sent?: boolean; appointment_requested?: boolean;
}
export type AssistantEvent = 'demo_sent' | 'appointment' | 'handoff' | null;
export interface AssistantReply { text: string; state: AssistantState; chips: string[]; lead: LeadPatch | null; event: AssistantEvent }
/** `knownPhone` : sur WhatsApp, le numéro du client est déjà connu (on ne le redemande pas). */
export interface AssistantContext { knowledge: Knowledge; knownPhone?: string }

export const initialState = (): AssistantState => ({ step: 'menu', offersShown: false, pending: null, data: {} });

export function welcome(k: Knowledge): string {
  const { brandName, tagline, greeting } = k.settings;
  const head = greeting ?? `Bonjour 👋 Je suis l'assistant de ${brandName}.${tagline ? `\n${tagline}` : ''}`;
  return `${head}\nVous voulez :\n1. Voir les services et les prix\n2. Voir une démo\n3. Prendre un rendez-vous de 15 minutes\n4. Poser une question`;
}
export const MENU_CHIPS = ['1. Services et prix', '2. Voir une démo', '3. Rendez-vous 15 min', '4. Poser une question'];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
const clean = (s: string, max = 300) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const has = (t: string, re: RegExp) => re.test(t);
const short = (s: string | undefined, n: number) => (s ? (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s) : '');
const YES = /^(oui|ok|okay|d'accord|dac|yes|ouais|volontiers|bien sur|avec plaisir|s'il vous plait|svp)\b/;
const NO = /^(non|no|nn|pas maintenant|plus tard|pas besoin)\b/;

const STOP = new Set(['les', 'des', 'une', 'que', 'qui', 'quoi', 'est', 'sont', 'pour', 'dans', 'avec', 'sans', 'sur', 'vos', 'votre', 'mes', 'nos', 'notre', 'vous', 'avez', 'etes', 'suis', 'pas', 'plus', 'tout', 'tous', 'fait', 'faire', 'peut', 'puis', 'comment', 'quel', 'quelle', 'quels', 'quelles', 'bonjour', 'merci', 'svp', 'prix', 'tarif', 'combien', 'cout', 'coute', 'offre', 'offres', 'service', 'services', 'aussi', 'cest', 'est-ce', 'voulez', 'veux', 'voudrais', 'savoir', 'avoir']);
const toks = (s: string): string[] => norm(s).split(/[^a-z0-9]+/).map((w) => (w.length > 3 ? w.replace(/[sx]$/, '') : w)).filter((w) => w.length >= 3 && !STOP.has(w));
const overlap = (q: string[], hay: string[]) => { const set = new Set(hay); return q.filter((w) => set.has(w)).length; };

// ---------- Connaissances : recherches dans les données du tableau de bord ----------
function matchFaq(t: string, q: string[], faqs: KFaq[]): KFaq | null {
  let best: { f: KFaq; score: number } | null = null;
  for (const f of faqs) {
    const kw = f.keywords.some((w) => norm(w).length >= 3 && t.includes(norm(w)));
    const score = (kw ? 3 : 0) + overlap(q, toks(`${f.question} ${f.keywords.join(' ')}`));
    if (score >= 2 && (!best || score > best.score)) best = { f, score };
  }
  return best?.f ?? null;
}

function matchItem(t: string, q: string[], items: KItem[]): { item: KItem; line?: string } | null {
  let best: { item: KItem; score: number } | null = null;
  for (const item of items) {
    const phrase = (norm(item.title).length >= 4 && t.includes(norm(item.title))) || item.keywords.some((w) => norm(w).length >= 4 && t.includes(norm(w)));
    const sT = overlap(q, toks(`${item.title} ${item.keywords.join(' ')} ${item.category ?? ''}`));
    const sB = overlap(q, toks(`${item.subtitle ?? ''} ${item.description ?? ''} ${item.features.join(' ')} ${item.limits.join(' ')} ${item.audience ?? ''}`));
    const score = (phrase ? 5 : 0) + 2 * sT + sB;
    const ok = phrase || sT >= 2 || (sT >= 1 && sB >= 1) || sB >= 3;
    if (ok && (!best || score > best.score)) best = { item, score };
  }
  if (!best) return null;
  const lines = [...best.item.features, ...best.item.limits];
  const need = q.length <= 1 ? 1 : 2;
  const line = lines.map((l) => ({ l, s: overlap(q, toks(l)) })).filter((x) => x.s >= need).sort((a, b) => b.s - a.s)[0]?.l;
  return { item: best.item, line };
}

function card(i: KItem): string {
  const out = [`${i.title}${i.priceLabel ? ` — ${i.priceLabel}` : ''}`];
  const body = i.subtitle ?? short(i.description, 220);
  if (body) out.push(body);
  if (i.status) out.push(`Statut : ${ITEM_STATUS_LABEL_FR[i.status as ItemStatus] ?? i.status}`);
  if (i.problem && i.kind === 'project') out.push(`Problème : ${short(i.problem, 160)}`);
  if (i.features.length) out.push(`Inclus : ${i.features.slice(0, 5).join(' ; ')}`);
  if (i.limits.length) out.push(`Limites : ${i.limits.slice(0, 3).join(' ; ')}`);
  if (i.delay) out.push(`Délai : ${i.delay}`);
  if (i.demoUrl) out.push(`Démo : ${i.demoUrl}`);
  else if (i.url) out.push(`Lien : ${i.url}`);
  return out.join('\n');
}

const ASK_MORE = '\nSouhaitez-vous voir une démo ou prendre rendez-vous ?';
const contactUrl = (k: Knowledge) => (k.settings.whatsappNumber ? `https://wa.me/${k.settings.whatsappNumber}` : `${k.siteUrl}/contact/`);

/** Réponses issues des réglages et des contenus (null = pas de donnée : l'assistant le dit au lieu d'inventer). */
function knowledgeAnswer(t: string, k: Knowledge): { text: string | null; topic: string } | null {
  const st = k.settings;
  if (has(t, /horaire|heures? d'ouverture|quand etes vous|etes vous disponible|disponibilite/)) return { topic: 'horaires', text: st.hours ? `${st.ownerName} est disponible : ${st.hours}.${ASK_MORE}` : null };
  if (has(t, /ou etes|ou se trouve|adresse|zone d'intervention|a distance|e-?mail|\bmail\b|telephone|numero de|coordonnees/)) {
    const parts = [st.city && `Basé à ${st.city}`, st.address, st.email && `E-mail : ${st.email}`, st.phoneDisplay && `WhatsApp : ${st.phoneDisplay}`].filter(Boolean);
    return { topic: 'contact', text: parts.length ? `${parts.join('. ')}.${ASK_MORE}` : null };
  }
  if (has(t, /qui etes|qui est|presente|parcours|a propos|biographie|experience/)) return { topic: 'bio', text: st.bio ? `${short(st.bio, 420)}${ASK_MORE}` : null };
  if (has(t, /competences?|savez.*faire|technologies?|outils/)) {
    const sk = ofKind(k, 'skill').map((i) => i.title);
    return { topic: 'competences', text: sk.length ? `Compétences : ${sk.slice(0, 14).join(', ')}.${ASK_MORE}` : null };
  }
  if (has(t, /solutions?|saas|produits?|applications?|logiciels?/)) {
    const sol = ofKind(k, 'solution');
    return { topic: 'solutions', text: sol.length ? `Solutions :\n${sol.slice(0, 5).map((i) => `- ${i.title}${i.subtitle ? ` : ${short(i.subtitle, 110)}` : ''}`).join('\n')}${ASK_MORE}` : null };
  }
  if (has(t, /realisations?|projets?|references?|clients?\b/)) {
    const pr = ofKind(k, 'project');
    return { topic: 'realisations', text: pr.length ? `Réalisations :\n${pr.slice(0, 5).map((i) => `- ${i.title}${i.subtitle ? ` : ${short(i.subtitle, 110)}` : ''}`).join('\n')}${ASK_MORE}` : null };
  }
  return null;
}

// ---------- Services (toujours présentés avant de conclure) ----------
const services = (k: Knowledge) => ofKind(k, 'service');
export function servicesText(k: Knowledge): string {
  const list = services(k).slice(0, 6);
  if (!list.length) return `Le détail des services est en cours de mise à jour. ${k.settings.ownerName} peut vous répondre directement.\nVoulez-vous que je lui transmette votre demande ?`;
  const rows = list.map((s, i) => `${i + 1}. ${s.title} — ${s.priceLabel ?? 'prix sur demande'}${s.subtitle ? `\n${short(s.subtitle, 160)}` : ''}`);
  return `Voici les services :\n\n${rows.join('\n\n')}${services(k).length > list.length ? '\n\nEt d\'autres services sur demande.' : ''}\n\nLequel vous intéresse ?`;
}
function pickService(t: string, k: Knowledge): string | undefined {
  const list = services(k).slice(0, 6);
  const n = t.match(/^(\d)\b/)?.[1];
  if (n && list[Number(n) - 1]) return list[Number(n) - 1].title;
  if (has(t, /\b(premi|1er)/)) return list[0]?.title;
  if (has(t, /\b(deuxi|second)/)) return list[1]?.title;
  const q = toks(t);
  const best = list.map((s) => ({ s, sc: overlap(q, toks(s.title)) })).sort((a, b) => b.sc - a.sc)[0];
  return best && best.sc >= 1 ? best.s.title : undefined;
}

// ---------- Démos ----------
function chooseDemos(k: Knowledge, text: string): { best?: KItem; list: KItem[] } {
  const demos = ofKind(k, 'demo');
  const q = toks(text);
  const solTitle = (d: KItem) => k.items.find((i) => i.id === d.parentId)?.title ?? '';
  const scored = demos.map((d) => ({ d, sc: overlap(q, toks(`${d.title} ${d.category ?? ''} ${d.keywords.join(' ')} ${solTitle(d)}`)) })).sort((a, b) => b.sc - a.sc);
  const best = scored[0] && scored[0].sc > 0 ? scored[0].d : demos.length === 1 ? demos[0] : undefined;
  return { best, list: demos };
}
const demoLink = (d: KItem, k: Knowledge) => d.demoUrl ?? d.url ?? `${k.siteUrl}/solutions/`;

// ---------- Étapes de la conversation ----------
const menuReply = (state: AssistantState, text: string): AssistantReply => ({ text, state: { ...state, step: 'menu', pending: null }, chips: MENU_CHIPS, lead: null, event: null });
const reply = (state: AssistantState, text: string, step: Step, extra: Partial<AssistantReply> = {}): AssistantReply =>
  ({ text, state: { ...state, step }, chips: [], lead: null, event: null, ...extra });

const wants = {
  bank: /carte bancaire|numero de carte|code secret|mot de passe|iban|rib\b|compte bancaire|code pin/,
  handoff: /negoci|rabais|reduction|remise|moins cher|baisser le prix|payer|je paie|paiement|facture|virement|orange money|momo|devis|partenariat|developpeur|\bapi\b|parler (a|avec) (marc|quelqu|un humain|une personne)|un humain|une vraie personne/,
  rdv: /rendez.?vous|\brdv\b|rencontr|appel|15 ?min|me rappeler|reserver un creneau/,
  demo: /demo|exemple|montre|voir un site|voir comment|tester/,
  prices: /prix|tarif|combien|cout|coute|offres?|forfait|formules?|services?/,
  hello: /^(bonjour|bonsoir|salut|hello|coucou|hey|salam)\b/,
  thanks: /^(merci|thanks|c'est bon|top|super|parfait|genial)\b/,
  menu: /^(menu|retour|recommencer|annuler|stop)\b/
};

function showServices(state: AssistantState, k: Knowledge, pending: 'demo' | 'rdv' | null): AssistantReply {
  const list = services(k).slice(0, 6);
  if (!list.length) return reply({ ...state, offersShown: true, pending: null, data: { ...state.data, reason: 'Demande de renseignements sur les services' } }, servicesText(k), 'fallback_confirm', { chips: ['Oui, transmettre', 'Non merci'] });
  return reply({ ...state, offersShown: true, pending }, servicesText(k), 'offers_choice', { chips: list.slice(0, 4).map((s, i) => `${i + 1}. ${short(s.title, 40)}`) });
}
const startDemo = (state: AssistantState): AssistantReply => reply(state, "Pour vous montrer la bonne démo, j'ai 3 petites questions. D'abord : quel est le nom de votre entreprise ou de votre projet ?", 'q_shop');
const startRdv = (state: AssistantState): AssistantReply => reply(state, 'Avec plaisir, un rendez-vous de 15 minutes. Quel est votre nom ?', 'rdv_name');

function startHandoff(state: AssistantState, reason: string, ctx: AssistantContext): AssistantReply {
  const owner = ctx.knowledge.settings.ownerName;
  const data = { ...state.data, reason: clean(reason, 300) };
  if (ctx.knownPhone) { // WhatsApp : on connaît déjà le numéro, on transmet tout de suite
    return reply({ ...state, data: { ...data, phone: ctx.knownPhone } }, `Je transmets votre demande à ${owner}. Il vous répond ici, sur WhatsApp, dans les plus brefs délais.\nAvez-vous autre chose à lui préciser ?`, 'menu', {
      chips: MENU_CHIPS, event: 'handoff',
      lead: { whatsapp: ctx.knownPhone, name: data.name, shop_name: data.shop, offer: data.offer, need: `À traiter par ${owner} : ${data.reason}`.slice(0, 400), status: 'new' }
    });
  }
  return reply({ ...state, data }, `Je transmets votre demande à ${owner}. Il vous répond sur WhatsApp dans les plus brefs délais.\nPouvez-vous me laisser votre numéro WhatsApp ?`, 'handoff_phone');
}

export function respond(prev: AssistantState, input: string, ctx: AssistantContext): AssistantReply {
  const k = ctx.knowledge;
  const owner = k.settings.ownerName;
  const raw = clean(input, 500);
  const t = norm(raw);
  const s: AssistantState = { ...prev, data: { ...prev.data } };
  if (!t) return menuReply(s, welcome(k));
  const noServices = services(k).length === 0;

  // Sécurité : jamais de données bancaires.
  if (has(t, wants.bank)) {
    return reply(s, `Pour votre sécurité, ne partagez jamais de données bancaires ici. ${owner} vous donnera les modalités de paiement directement sur WhatsApp.\nSouhaitez-vous qu'il vous écrive ?`, 'fallback_confirm');
  }
  if (has(t, wants.menu) && s.step !== 'menu') return menuReply(s, welcome(k));

  switch (s.step) {
    case 'offers_choice': {
      const offer = pickService(t, k);
      if (offer) s.data.offer = offer;
      const pending = s.pending; s.pending = null;
      if (offer || YES.test(t) || NO.test(t)) {
        if (pending === 'demo') return startDemo(s);
        if (pending === 'rdv') return startRdv(s);
        return menuReply(s, offer ? 'Très bien, c\'est noté. Voulez-vous voir une démo ou prendre un rendez-vous de 15 minutes ?' : 'Pas de souci. Voulez-vous voir une démo, prendre un rendez-vous de 15 minutes ou poser une question ?');
      }
      s.pending = pending; // autre message : on le traite normalement, mais on garde l'intention en attente
      break;
    }
    case 'q_shop': s.data.shop = clean(raw, 160); return reply(s, "Merci. Quelle est votre activité (par exemple : salon, boutique, restaurant, agence immobilière, école…) ?", 'q_activity');
    case 'q_activity': s.data.activity = clean(raw, 160); return reply(s, 'Compris. Quel est votre besoin principal en ce moment ?', 'q_problem');
    case 'q_problem': s.data.problem = clean(raw, 300); return reply(s, 'Merci. Dans quel délai souhaiteriez-vous démarrer ?', 'q_timeline');
    case 'q_timeline': {
      s.data.timeline = clean(raw, 120);
      const { best, list } = chooseDemos(k, `${s.data.activity ?? ''} ${s.data.problem ?? ''} ${s.data.shop ?? ''}`);
      const base: LeadPatch = { shop_name: s.data.shop, activity: s.data.activity, sector: s.data.activity, main_problem: s.data.problem, timeline: s.data.timeline, offer: s.data.offer };
      if (best) {
        s.data.demoId = best.id;
        return reply(s, `Parfait. Voici la démo adaptée à votre activité : ${best.title}\n${demoLink(best, k)}\nVous pouvez la tester en ligne.\nSouhaitez-vous qu'on en parle 15 minutes ?`, 'demo_followup', {
          chips: ['Oui, 15 minutes', 'Non merci'], event: 'demo_sent', lead: { ...base, need: `Démo : ${best.title}`, status: 'demo_sent', demo_sent: true }
        });
      }
      if (list.length) {
        const rows = list.slice(0, 4).map((d) => `- ${d.title} : ${demoLink(d, k)}`).join('\n');
        return reply(s, `Voici les démos disponibles :\n${rows}\nSouhaitez-vous qu'on en parle 15 minutes ?`, 'demo_followup', {
          chips: ['Oui, 15 minutes', 'Non merci'], event: 'demo_sent', lead: { ...base, need: 'Démos envoyées (liste)', status: 'demo_sent', demo_sent: true }
        });
      }
      return reply(s, `Je n'ai pas encore de démo en ligne pour votre activité. ${owner} peut vous en préparer une.\nSouhaitez-vous qu'on en parle 15 minutes ?`, 'demo_followup', { chips: ['Oui, 15 minutes', 'Non merci'], lead: { ...base, need: 'Demande de démo (aucune démo publiée)', status: 'new' } });
    }
    case 'demo_followup':
      if (YES.test(t)) return s.offersShown || noServices ? startRdv(s) : showServices(s, k, 'rdv');
      if (NO.test(t)) return menuReply(s, 'Pas de souci. Voulez-vous revoir les services ou poser une question ?');
      break;
    case 'rdv_name':
      s.data.name = clean(raw, 120);
      if (ctx.knownPhone) { s.data.phone = ctx.knownPhone; return reply(s, 'Merci. Quelles sont deux disponibilités qui vous conviennent (jour et heure) ?', 'rdv_slots'); }
      return reply(s, 'Merci. Quel est votre numéro WhatsApp ?', 'rdv_phone');
    case 'rdv_phone': {
      const phone = cleanPhone(raw);
      if (!phone) return reply(s, "Je n'arrive pas à lire ce numéro. Pouvez-vous l'écrire comme 6XX XX XX XX ?", 'rdv_phone');
      s.data.phone = phone; return reply(s, 'Parfait. Quelles sont deux disponibilités qui vous conviennent (jour et heure) ?', 'rdv_slots');
    }
    case 'rdv_slots': {
      if (raw.length < 3) return reply(s, 'Pouvez-vous me donner deux disponibilités, par exemple « mardi 10h » et « jeudi 15h » ?', 'rdv_slots');
      s.data.slots = clean(raw, 300);
      const demo = k.items.find((i) => i.id === s.data.demoId);
      const extra = demo ? `En attendant, voici le lien de la démo : ${demoLink(demo, k)}` : `En attendant, vous pouvez découvrir les solutions : ${k.siteUrl}/solutions/`;
      return reply(s, `Merci ✅ J'ai noté votre demande. ${owner} vous confirmera le créneau sur WhatsApp.\n${extra}\nAvez-vous une autre question ?`, 'menu', {
        chips: MENU_CHIPS, event: 'appointment',
        lead: { name: s.data.name, whatsapp: s.data.phone, shop_name: s.data.shop, activity: s.data.activity, sector: s.data.activity, availability: s.data.slots, offer: s.data.offer, need: 'Rendez-vous de 15 minutes', status: 'appointment_set', appointment_requested: true }
      });
    }
    case 'handoff_phone': {
      const phone = cleanPhone(raw);
      if (!phone) {
        if (NO.test(t)) return menuReply(s, `Pas de souci. Vous pouvez écrire directement à ${owner} sur WhatsApp : ${contactUrl(k)}\nAvez-vous une autre question ?`);
        return reply(s, "Je n'arrive pas à lire ce numéro. Pouvez-vous l'écrire comme 6XX XX XX XX ?", 'handoff_phone');
      }
      s.data.phone = phone;
      return reply(s, `Merci ✅ Votre demande est transmise à ${owner}. Il vous écrit sur WhatsApp.\nAvez-vous une autre question ?`, 'menu', {
        chips: MENU_CHIPS, event: 'handoff',
        lead: { whatsapp: phone, name: s.data.name, shop_name: s.data.shop, offer: s.data.offer, need: `À traiter par ${owner} : ${s.data.reason ?? ''}`.slice(0, 400), status: 'new' }
      });
    }
    case 'fallback_confirm':
      if (YES.test(t)) return startHandoff(s, s.data.reason ?? raw, ctx);
      if (NO.test(t)) return menuReply(s, 'Pas de souci. Voulez-vous voir les services, une démo ou poser une autre question ?');
      break;
    default: break;
  }

  // --- Routage libre (menu, ou message hors parcours) ---
  const choice = s.step === 'menu' ? t.match(/^([1-4])\b/)?.[1] : undefined;
  const q = toks(raw);

  const faq = matchFaq(t, q, k.faqs);
  if (faq) return menuReply(s, `${faq.answer}\nAvez-vous une autre question, ou voulez-vous voir les services ?`);
  const hit = choice ? null : matchItem(t, q, k.items.filter((i) => i.kind === 'service' || i.kind === 'solution' || i.kind === 'project'));
  // Précision exacte lue dans « inclus / limites » (ex. « paiement en ligne ») : prioritaire sur le passage à l'humain.
  if (hit?.line) return menuReply(s, `À propos de « ${hit.item.title} » : ${hit.line}.${ASK_MORE}`);
  if (has(t, wants.handoff)) return startHandoff(s, raw, ctx);
  if (choice === '3' || has(t, wants.rdv)) return s.offersShown || noServices ? startRdv(s) : showServices(s, k, 'rdv');
  if (choice === '2' || has(t, wants.demo)) return s.offersShown || noServices ? startDemo(s) : showServices(s, k, 'demo');
  if (!choice) {
    if (hit) return menuReply(s, `${card(hit.item)}${ASK_MORE}`);
    const info = knowledgeAnswer(t, k);
    if (info) {
      if (info.text) return menuReply(s, info.text);
      return reply({ ...s, data: { ...s.data, reason: raw } }, `Je n'ai pas encore cette information. ${owner} peut vous répondre directement.\nVoulez-vous que je lui transmette votre question ?`, 'fallback_confirm', { chips: ['Oui, transmettre', 'Non merci'] });
    }
  }
  if (choice === '1' || has(t, wants.prices)) return showServices(s, k, null);
  if (choice === '4') return menuReply({ ...s, step: 'menu' }, 'Je vous écoute. Quelle est votre question ?');
  if (has(t, wants.hello)) return menuReply(s, welcome(k));
  if (has(t, wants.thanks)) return menuReply(s, 'Avec plaisir. Voulez-vous voir les services, une démo ou prendre un rendez-vous ?');
  return reply({ ...s, data: { ...s.data, reason: raw } }, `Je préfère ne pas inventer une réponse. ${owner} peut vous répondre directement sur WhatsApp.\nVoulez-vous que je lui transmette votre question ?`, 'fallback_confirm', { chips: ['Oui, transmettre', 'Non merci'] });
}
