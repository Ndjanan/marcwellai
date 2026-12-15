import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { fake, M_A, M_B } from '../../business/__tests__/harness';

vi.mock('../../../auth/index', async () => {
  const h = await import('../../business/__tests__/harness');
  return { ...h.authMock, getSupabaseAdmin: () => h.fake, rateLimit: () => async (_c: any, next: any) => next(), byIp: () => () => 'ip' };
});
async function appFor(businessId: string | undefined) {
  const { publicRoutes } = await import('../index');
  const app = new Hono<any>();
  app.route('/public', publicRoutes);
  return (path: string, init?: RequestInit) => app.request(`/public${path}`, init, { BUSINESS_ID: businessId, SITE_URL: 'https://site.test' } as any);
}
const json = (b: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });

beforeEach(() => fake.reset());

describe('API publique du site (confinée au BUSINESS_ID du déploiement)', () => {
  it('sans BUSINESS_ID (ou invalide) : 503, aucune donnée servie', async () => {
    fake.seed('faqs', [{ business_id: M_A, question: 'Q ?', answer: 'R', is_active: true }]);
    expect((await (await appFor(undefined))('/faqs')).status).toBe(503);
    expect((await (await appFor('pas-un-uuid'))('/faqs')).status).toBe(503);
    expect((await (await appFor(undefined))('/leads', json({}))).status).toBe(503);
  });

  it('FAQ : seulement les questions actives de cette entreprise', async () => {
    fake.seed('faqs', [{ business_id: M_A, question: 'Livrez-vous ?', answer: 'Oui', is_active: true }, { business_id: M_A, question: 'Cachée', answer: 'x', is_active: false }, { business_id: M_B, question: 'Autre', answer: 'y', is_active: true }]);
    const get = await appFor(M_A);
    const f: any = await (await get('/faqs')).json();
    expect(f.data.map((x: any) => x.question)).toEqual(['Livrez-vous ?']);
  });

  it('plus de catalogue public ni d\'images : routes inexistantes', async () => {
    const get = await appFor(M_A);
    expect((await get('/catalog')).status).toBe(404);
    expect((await get('/images/11111111-1111-4111-8111-111111111111')).status).toBe(404);
  });

  it('clic WhatsApp : enregistré pour CETTE entreprise ; corps invalide refusé', async () => {
    const get = await appFor(M_A);
    expect((await get('/events/whatsapp-click', json({ target: 'whatsapp_header' }))).status).toBe(204);
    expect(fake.rows('analytics_events')[0]).toMatchObject({ business_id: M_A, event_type: 'whatsapp_click' });
    expect((await get('/events/whatsapp-click', json({ target: 'whatsapp_header', business_id: M_B }))).status).toBe(400);
    expect((await get('/events/whatsapp-click', json({ target: 'x' }))).status).toBe(400);
  });
});

describe('Contenu du site (GET /public/portfolio)', () => {
  it('renvoie uniquement le contenu publié de CETTE entreprise, avec des valeurs par défaut sans invention', async () => {
    fake.seed('site_settings', [{ business_id: M_A, brand_name: 'MARC-WELL AI', tagline: 'Accroche', whatsapp_number: '237677123456' }, { business_id: M_B, brand_name: 'Autre', tagline: 'Secret B' }]);
    fake.seed('portfolio_items', [
      { business_id: M_A, kind: 'service', title: 'Publié', is_published: true, sort_order: 1, features: ['a'], keywords: [] },
      { business_id: M_A, kind: 'service', title: 'Caché', is_published: false, sort_order: 2 },
      { business_id: M_B, kind: 'service', title: 'Chez B', is_published: true, sort_order: 1 }
    ]);
    fake.seed('faqs', [{ business_id: M_A, question: 'Q ?', answer: 'R', keywords: [], is_active: true }, { business_id: M_B, question: 'QB ?', answer: 'RB', keywords: [], is_active: true }]);
    const r: any = await (await (await appFor(M_A))('/portfolio')).json();
    expect(r.data.settings).toMatchObject({ brand_name: 'MARC-WELL AI', tagline: 'Accroche', owner_name: 'Marc-Well', bio: null });
    expect(r.data.items.map((i: any) => i.title)).toEqual(['Publié']);
    expect(r.data.faqs.map((f: any) => f.question)).toEqual(['Q ?']);
    expect(JSON.stringify(r)).not.toContain('Secret B');
    expect(Object.keys(r.data.items[0])).not.toContain('business_id');
  });
  it('sans aucun contenu : réponse valide et vide (le site s\'affiche en « configuration »)', async () => {
    const r: any = await (await (await appFor(M_A))('/portfolio')).json();
    expect(r.data.items).toEqual([]);
    expect(r.data.settings.brand_name).toBe('MARC-WELL AI');
  });
});

describe('Formulaire de contact (POST /public/leads)', () => {
  const form = { name: 'Paul', shop_name: 'Salon Paul', activity: 'Coiffure', need: 'Je veux une démo', whatsapp: '6 77 12 34 56', offer: 'Assistant WhatsApp' };

  it('crée un prospect pour CETTE entreprise (numéro normalisé) et alerte le propriétaire', async () => {
    const get = await appFor(M_A);
    const r = await get('/leads', json(form));
    expect(r.status).toBe(201);
    expect(fake.rows('leads')).toHaveLength(1);
    expect(fake.rows('leads')[0]).toMatchObject({ business_id: M_A, name: 'Paul', shop_name: 'Salon Paul', whatsapp: '+237677123456', offer: 'Assistant WhatsApp', source: 'site_form', status: 'new' });
    expect(fake.rows('business_notifications')[0]).toMatchObject({ business_id: M_A, kind: 'new_lead' });
  });

  it('refuse un numéro invalide, un formulaire incomplet et un business_id envoyé par le visiteur', async () => {
    const get = await appFor(M_A);
    expect((await get('/leads', json({ ...form, whatsapp: 'abc' }))).status).toBe(422);
    expect((await get('/leads', json({ ...form, name: '' }))).status).toBe(422);
    expect((await get('/leads', json({ ...form, business_id: M_B }))).status).toBe(422);
    expect(fake.rows('leads')).toHaveLength(0);
  });

  it('piège à robots : champ caché rempli → réponse normale, rien d\'enregistré', async () => {
    const get = await appFor(M_A);
    expect((await get('/leads', json({ ...form, website: 'http://spam.test' }))).status).toBe(201);
    expect(fake.rows('leads')).toHaveLength(0);
    expect(fake.rows('business_notifications')).toHaveLength(0);
  });
});

describe('Assistant du site (POST /public/assistant)', () => {
  const sid = 'session-test-0001';
  async function talk(get: Awaited<ReturnType<typeof appFor>>, state: unknown, text?: string) {
    const r = await get('/assistant', json({ session_id: sid, state, text }));
    expect(r.status).toBe(200);
    return ((await r.json()) as any).data as { text: string; state: any; chips: string[] };
  }

  const seedContent = () => {
    fake.seed('site_settings', [{ business_id: M_A, brand_name: 'MARC-WELL AI', owner_name: 'Marc-Well', tagline: 'Accroche test' }]);
    fake.seed('portfolio_items', [
      { business_id: M_A, kind: 'service', title: 'Service A', price_label: '10 000 FCFA', is_published: true, sort_order: 1 },
      { business_id: M_A, kind: 'service', title: 'Service B', price_label: '20 000 FCFA', is_published: true, sort_order: 2 },
      { business_id: M_A, kind: 'service', title: 'Brouillon', price_label: '1 FCFA', is_published: false, sort_order: 3 },
      { business_id: M_A, kind: 'demo', title: 'Démo immobilier', keywords: ['immobilier', 'agence'], demo_url: 'https://demo.test/immo', is_published: true, sort_order: 4 },
      { business_id: M_B, kind: 'service', title: 'Service de B', price_label: '5 FCFA', is_published: true, sort_order: 1 }
    ]);
  };

  it("sans message : renvoie l'accueil avec la marque des réglages ; les prix viennent de la base", async () => {
    seedContent();
    const get = await appFor(M_A);
    const hello = await talk(get, undefined);
    expect(hello.text).toContain("Je suis l'assistant de MARC-WELL AI");
    expect(hello.text).toContain('Accroche test');
    const prices = await talk(get, hello.state, 'prix');
    expect(prices.text).toContain('Service A — 10 000 FCFA');
    expect(prices.text).toContain('Service B — 20 000 FCFA');
    expect(prices.text).not.toContain('Brouillon');
    expect(prices.text).not.toContain('Service de B');
  });

  it('démo puis rendez-vous : un seul prospect par session, statut qui progresse, propriétaire alerté', async () => {
    const get = await appFor(M_A);
    seedContent();
    let s: any = (await talk(get, undefined)).state;
    for (const m of ['démo', '1', 'Immoservice', 'agence immobilière', 'les prix', 'ce mois-ci']) s = (await talk(get, s, m)).state;
    expect(fake.rows('leads')).toHaveLength(1);
    expect(fake.rows('leads')[0]).toMatchObject({ business_id: M_A, source: 'assistant', status: 'demo_sent', activity: 'agence immobilière', offer: 'Service A', timeline: 'ce mois-ci', session_id: sid });
    expect(fake.rows('leads')[0].demo_sent_at).toBeTruthy();
    for (const m of ['oui', 'Paul', '677123456', 'mardi 10h ou jeudi 15h']) s = (await talk(get, s, m)).state;
    expect(fake.rows('leads')).toHaveLength(1);
    expect(fake.rows('leads')[0]).toMatchObject({ status: 'appointment_set', whatsapp: '+237677123456', name: 'Paul' });
    expect(fake.rows('business_notifications').map((n: any) => n.kind)).toEqual(['new_lead']);
  });

  it('refuse un état falsifié ou des champs inconnus', async () => {
    const get = await appFor(M_A);
    expect((await get('/assistant', json({ session_id: sid, state: { step: 'hack', offersShown: true, pending: null, data: {} }, text: 'x' }))).status).toBe(422);
    expect((await get('/assistant', json({ session_id: 'court', text: 'x' }))).status).toBe(422);
    expect((await get('/assistant', json({ session_id: sid, text: 'x', business_id: M_B }))).status).toBe(422);
  });
});
