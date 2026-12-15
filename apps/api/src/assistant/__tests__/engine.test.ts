import { describe, expect, it } from 'vitest';
import { buildKnowledge, emptyKnowledge, type Knowledge } from '../knowledge';
import { initialState, respond, servicesText, welcome, type AssistantReply, type AssistantState } from '../engine';

// Jeu de données de TEST uniquement : en production tout vient du tableau de bord.
const items = [
  { id: 's1', kind: 'service', title: 'Assistant WhatsApp', subtitle: 'Un assistant qui répond à vos clients', price_label: '65 000 FCFA', features: ['Catalogue de 20 produits', 'Prise de rendez-vous'], limits: ['Agenda Google automatique non inclus', 'Paiement en ligne non inclus'], delay: 'Confirmé après un échange', sort_order: 1 },
  { id: 's2', kind: 'service', title: 'Suivi mensuel', subtitle: 'Mises à jour et support', price_label: '15 000 FCFA par mois', features: ['Hébergement', 'Support prioritaire'], limits: [], sort_order: 2 },
  { id: 's3', kind: 'service', title: 'Site vitrine', subtitle: 'Un site professionnel', price_label: null, sort_order: 3 },
  { id: 'p1', kind: 'solution', title: 'Habitat Pro', subtitle: 'Plateforme de location de logements', status: 'live', url: 'https://habitat.test', sort_order: 4 },
  { id: 'd1', kind: 'demo', title: 'Démo immobilier', category: 'immobilier', keywords: ['agence', 'location', 'maison'], demo_url: 'https://demo.test/immo', parent_id: 'p1', sort_order: 5 },
  { id: 'd2', kind: 'demo', title: 'Démo nettoyage', category: 'nettoyage', keywords: ['propreté', 'cleaning'], demo_url: 'https://demo.test/clean', sort_order: 6 },
  { id: 'r1', kind: 'project', title: 'Joker Cleaning', subtitle: 'Devis plus rapides', problem: 'Devis incomplets', sort_order: 7 },
  { id: 'k1', kind: 'skill', title: 'React', category: 'Web', sort_order: 8 },
  { id: 'k2', kind: 'skill', title: 'Automatisation', category: 'IA', sort_order: 9 },
  { id: 'x1', kind: 'service', title: 'Brouillon', price_label: '999 999 FCFA', is_published: false, sort_order: 10 }
];
const settings = { brand_name: 'MARC-WELL AI', owner_name: 'Marc-Well', tagline: 'Je rends vos commerces plus efficaces.', bio: 'Entrepreneur et développeur à Yaoundé.', city: 'Yaoundé', hours: 'lundi au samedi, 9h à 18h', email: 'contact@test.cm', whatsapp_number: '237677000000', phone_display: '+237 677 00 00 00' };
const faqs = [{ question: 'Travaillez-vous avec des clients hors de Yaoundé ?', answer: 'Oui, à distance pour tout le Cameroun.', keywords: ['hors de yaounde', 'douala'], is_active: true }];
const K: Knowledge = buildKnowledge(settings, items, faqs, 'https://site.test');
const ctxOf = (knowledge: Knowledge, knownPhone?: string) => ({ knowledge, knownPhone });

const say = (state: AssistantState, msgs: string[], k: Knowledge = K): AssistantReply => {
  let r: AssistantReply = { text: '', state, chips: [], lead: null, event: null };
  for (const m of msgs) r = respond(r.state, m, ctxOf(k));
  return r;
};
const prices = (t: string) => [...t.matchAll(/\d[\d  ]*\s?FCFA/g)].map((m) => m[0].replace(/[  ]/g, ' ').trim());
const KNOWN = items.filter((i: any) => i.is_published !== false).map((i: any) => i.price_label).filter(Boolean).map((p: string) => p.replace(/ par mois$/, ''));

describe('Assistant : contenu piloté par la base', () => {
  it("l'accueil utilise la marque et l'accroche des réglages (rien en dur)", () => {
    const w = welcome(K);
    expect(w).toContain("Je suis l'assistant de MARC-WELL AI");
    expect(w).toContain('Je rends vos commerces plus efficaces.');
    expect(w).toContain('4. Poser une question');
    expect(welcome(buildKnowledge({ ...settings, brand_name: 'Autre Marque', assistant_greeting: 'Salut, je suis le bot.' }, [], [], 'https://x.test'))).toContain('Salut, je suis le bot.');
  });

  it('services : tous ceux publiés, avec le prix tel que saisi, jamais celui d’un brouillon', () => {
    const r = say(initialState(), ['prix']);
    expect(r.text).toContain('Assistant WhatsApp — 65 000 FCFA');
    expect(r.text).toContain('Suivi mensuel — 15 000 FCFA par mois');
    expect(r.text).toContain('Site vitrine — prix sur demande');
    expect(r.text).not.toContain('Brouillon');
    expect(r.text).not.toContain('999 999');
    expect(r.text.trim().endsWith('Lequel vous intéresse ?')).toBe(true);
  });

  it("n'invente aucun prix : tout montant cité existe dans les données", () => {
    for (const m of ['prix', 'combien coûte le suivi mensuel', 'assistant whatsapp', 'bonjour', '1', '2', '3', 'horaires', 'solutions', 'xyz', 'qui êtes-vous']) {
      for (const p of prices(say(initialState(), [m]).text)) expect(KNOWN, `${m} → ${p}`).toContain(p);
    }
  });

  it('une question sur un service précis renvoie sa fiche (prix, inclus, limites)', () => {
    const r = say(initialState(), ['combien coûte le suivi mensuel ?']);
    expect(r.text).toContain('Suivi mensuel — 15 000 FCFA par mois');
    expect(r.text).toContain('Support prioritaire');
  });

  it('une précision (ex. agenda Google) est lue dans les « limites » du service, pas inventée', () => {
    const r = say(initialState(), ["l'agenda google est inclus ?"]);
    expect(r.text).toContain('Agenda Google automatique non inclus');
    expect(say(initialState(), ['vous faites le paiement en ligne ?']).text).toContain('Paiement en ligne non inclus');
  });

  it('une FAQ saisie dans le tableau de bord est utilisée', () => {
    expect(say(initialState(), ['vous travaillez à Douala ?']).text).toContain('à distance pour tout le Cameroun');
  });

  it('réglages : horaires, contact, présentation, compétences, solutions, réalisations viennent des données', () => {
    expect(say(initialState(), ['quels sont vos horaires ?']).text).toContain('lundi au samedi, 9h à 18h');
    expect(say(initialState(), ['quelle est votre adresse e-mail ?']).text).toContain('contact@test.cm');
    expect(say(initialState(), ['qui êtes-vous ?']).text).toContain('Entrepreneur et développeur à Yaoundé');
    expect(say(initialState(), ['quelles sont vos compétences ?']).text).toContain('React, Automatisation');
    expect(say(initialState(), ['quelles solutions avez-vous ?']).text).toContain('Habitat Pro');
    expect(say(initialState(), ['vos réalisations ?']).text).toContain('Joker Cleaning');
  });

  it('donnée absente : il le dit et propose de transmettre au lieu d’inventer', () => {
    const empty = emptyKnowledge('https://site.test');
    for (const m of ['quels sont vos horaires ?', 'qui êtes-vous ?', 'quelles solutions avez-vous ?']) {
      const r = say(initialState(), [m], empty);
      expect(r.text).toContain("pas encore cette information");
      expect(r.state.step).toBe('fallback_confirm');
    }
    const none = say(initialState(), ['prix'], empty);
    expect(none.text).toContain('en cours de mise à jour');
    expect(none.text.trim().endsWith('?')).toBe(true);
  });

  it('démo : services d’abord, puis 3 questions, puis la démo qui correspond à l’activité', () => {
    let r = say(initialState(), ['2']);
    expect(r.text).toContain('Voici les services');
    r = respond(r.state, '1', ctxOf(K));
    expect(r.state.data.offer).toBe('Assistant WhatsApp');
    expect(r.text).toMatch(/nom de votre entreprise/);
    r = say(r.state, ['Immoservice', 'agence immobilière', 'les gens demandent les prix', 'ce mois-ci']);
    expect(r.text).toContain('Démo immobilier');
    expect(r.text).toContain('https://demo.test/immo');
    expect(r.text).not.toContain('demo.test/clean');
    expect(r.text.trim().endsWith("Souhaitez-vous qu'on en parle 15 minutes ?")).toBe(true);
    expect(r.event).toBe('demo_sent');
    expect(r.lead).toMatchObject({ status: 'demo_sent', shop_name: 'Immoservice', activity: 'agence immobilière', timeline: 'ce mois-ci', offer: 'Assistant WhatsApp', demo_sent: true });
  });

  it('activité sans démo dédiée : la liste des démos, jamais une démo au hasard', () => {
    const r = say(initialState(), ['démo', '1', 'Mon salon', 'coiffure', 'rien', 'bientôt']);
    expect(r.text).toContain('Voici les démos disponibles');
    expect(r.text).toContain('https://demo.test/immo');
    expect(r.text).toContain('https://demo.test/clean');
  });

  it('aucune démo publiée : il l’annonce honnêtement', () => {
    const k = buildKnowledge(settings, items.filter((i: any) => i.kind !== 'demo'), [], 'https://site.test');
    const r = say(initialState(), ['démo', '1', 'Mon salon', 'coiffure', 'rien', 'bientôt'], k);
    expect(r.text).toContain("pas encore de démo en ligne");
    expect(r.event).toBeNull();
  });

  it('rendez-vous : nom, numéro (validé), 2 disponibilités, confirmation avec le lien de la démo', () => {
    let r = say(initialState(), ['rendez-vous']);
    expect(r.text).toContain('Voici les services');
    r = say(r.state, ['la première', 'Paul', 'abc']);
    expect(r.text).toMatch(/n'arrive pas à lire/);
    r = say(r.state, ['6 77 12 34 56', 'mardi 10h ou jeudi 15h']);
    expect(r.text).toContain("Merci ✅ J'ai noté votre demande. Marc-Well vous confirmera le créneau sur WhatsApp.");
    expect(r.event).toBe('appointment');
    expect(r.lead).toMatchObject({ name: 'Paul', whatsapp: '+237677123456', status: 'appointment_set', availability: 'mardi 10h ou jeudi 15h' });
  });

  it("passage à l'humain (négocier, payer, devis…) : numéro demandé puis prospect", () => {
    for (const q of ['je veux négocier le prix', 'comment je paie ?', 'je voudrais un devis']) {
      let r = say(initialState(), [q]);
      expect(r.text).toContain('Je transmets votre demande à Marc-Well');
      expect(r.text).toContain('numéro WhatsApp ?');
      r = respond(r.state, '699 00 11 22', ctxOf(K));
      expect(r.event).toBe('handoff');
      expect(r.lead).toMatchObject({ whatsapp: '+237699001122', status: 'new' });
    }
  });

  it('sur WhatsApp (numéro connu) : le numéro n’est pas redemandé', () => {
    const r = respond(initialState(), 'je veux négocier', ctxOf(K, '+237670000001'));
    expect(r.text).not.toContain('numéro WhatsApp ?');
    expect(r.event).toBe('handoff');
    expect(r.lead?.whatsapp).toBe('+237670000001');
  });

  it('refuse les données bancaires', () => {
    expect(say(initialState(), ['je vous donne ma carte bancaire ?']).text).toMatch(/ne partagez jamais de données bancaires/);
  });

  it('question inconnue : ne répond pas au hasard', () => {
    const r = say(initialState(), ['vous vendez des chaussures ?']);
    expect(r.text).toMatch(/ne pas inventer/);
    expect(r.state.step).toBe('fallback_confirm');
  });

  it('état falsifié : une démo inconnue ne produit aucun lien', () => {
    const r = respond({ step: 'rdv_slots', offersShown: true, pending: null, data: { name: 'Paul', phone: '+237677123456', demoId: 'inconnue' } }, 'lundi 9h', ctxOf(K));
    expect(r.text).not.toContain('http://');
    expect(r.text).toContain('https://site.test/solutions/');
  });

  it('chaque réponse se termine par une question (hors accueil imposé)', () => {
    const scenarios = [['bonjour'], ['prix'], ['2'], ['3'], ['4'], ['merci'], ['horaires'], ['xyz'], ['négocier'], ['solutions'], ['compétences'], ['2', '1', 'A', 'immobilier', 'x', 'bientôt'], ['3', '2', 'Jo', '655443322', 'lundi 9h et mardi 9h']];
    for (const sc of scenarios) {
      let r: AssistantReply = { text: '', state: initialState(), chips: [], lead: null, event: null };
      for (const m of sc) {
        r = respond(r.state, m, ctxOf(K));
        if (!r.text.startsWith('Bonjour 👋')) expect(r.text.trim().endsWith('?'), `« ${m} » → ${r.text}`).toBe(true);
      }
    }
    expect(servicesText(K).trim().endsWith('?')).toBe(true);
  });

  it("n'écho jamais le texte saisi par le visiteur", () => {
    expect(say(initialState(), ['<script>alert(1)</script> prix']).text).not.toContain('<script>');
  });
});
