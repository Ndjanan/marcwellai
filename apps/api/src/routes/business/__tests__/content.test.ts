import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp, call, fake, M_A, M_B, seedTwoBusinesses } from './harness';

vi.mock('../../../auth/index', async () => (await import('./harness')).authMock);
vi.mock('../adapters', async () => (await import('./harness')).adaptersMock);

let app: Awaited<ReturnType<typeof buildApp>>;
beforeEach(async () => { seedTwoBusinesses(); app = await buildApp(); });

describe('Réglages du site (/site-settings)', () => {
  it('sans réglages enregistrés : valeurs par défaut (marque MARC-WELL AI), rien d’inventé', async () => {
    const r = await call(app, 'GET', '/site-settings', 'tok-a');
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({ brand_name: 'MARC-WELL AI', owner_name: 'Marc-Well', bio: null, whatsapp_number: null, socials: [] });
  });
  it('enregistre, normalise le numéro WhatsApp et reste propre à chaque commerce', async () => {
    const r = await call(app, 'PUT', '/site-settings', 'tok-a', { tagline: 'Accroche', whatsapp_number: '6 77 12 34 56', socials: [{ label: 'LinkedIn', url: 'https://linkedin.com/in/x' }] });
    expect(r.status).toBe(200);
    expect(fake.rows('site_settings')[0]).toMatchObject({ business_id: M_A, tagline: 'Accroche', whatsapp_number: '237677123456' });
    expect((await call(app, 'GET', '/site-settings', 'tok-b')).json.data.tagline).toBeNull();
  });
  it('refuse un numéro invalide, un lien non https et un champ inconnu', async () => {
    expect((await call(app, 'PUT', '/site-settings', 'tok-a', { whatsapp_number: 'abc' })).status).toBe(422);
    expect((await call(app, 'PUT', '/site-settings', 'tok-a', { socials: [{ label: 'X', url: 'http://x.com' }] })).status).toBe(422);
    expect((await call(app, 'PUT', '/site-settings', 'tok-a', { business_id: M_B })).status).toBe(422);
  });
});

describe('Contenus (/content)', () => {
  const svc = { kind: 'service', title: 'Site vitrine', price_label: '50 000 FCFA', features: ['5 pages'], limits: ['Sans paiement en ligne'] };
  it('crée, lit, modifie et supprime un service ; le prix reste un texte libre', async () => {
    const c = await call(app, 'POST', '/content', 'tok-a', svc);
    expect(c.status).toBe(201);
    const id = c.json.data.id;
    expect(fake.rows('portfolio_items')[0]).toMatchObject({ business_id: M_A, kind: 'service', price_label: '50 000 FCFA', features: ['5 pages'] });
    expect((await call(app, 'PATCH', `/content/${id}`, 'tok-a', { price_label: 'Sur devis', is_published: false })).json.data).toMatchObject({ price_label: 'Sur devis', is_published: false });
    expect((await call(app, 'GET', '/content?kind=service', 'tok-a')).json.data).toHaveLength(1);
    expect((await call(app, 'DELETE', `/content/${id}`, 'tok-a')).status).toBe(200);
    expect(fake.rows('portfolio_items')).toHaveLength(0);
  });
  it('isolation : un commerce ne voit, ne modifie et ne supprime pas le contenu d’un autre', async () => {
    const id = (await call(app, 'POST', '/content', 'tok-a', svc)).json.data.id;
    expect((await call(app, 'GET', '/content', 'tok-b')).json.data).toHaveLength(0);
    expect((await call(app, 'PATCH', `/content/${id}`, 'tok-b', { title: 'Piraté' })).status).toBe(404);
    expect((await call(app, 'DELETE', `/content/${id}`, 'tok-b')).status).toBe(404);
  });
  it('valide : rubrique inconnue, lien non https, champ inconnu, business_id envoyé', async () => {
    expect((await call(app, 'POST', '/content', 'tok-a', { kind: 'autre', title: 'x' })).status).toBe(422);
    expect((await call(app, 'POST', '/content', 'tok-a', { kind: 'demo', title: 'D', demo_url: 'http://x.com' })).status).toBe(422);
    expect((await call(app, 'POST', '/content', 'tok-a', { ...svc, business_id: M_B })).status).toBe(422);
    expect((await call(app, 'POST', '/content', 'tok-a', { kind: 'service', title: '' })).status).toBe(422);
  });
  it('une démo se rattache à une solution du MÊME commerce uniquement', async () => {
    const sol = (await call(app, 'POST', '/content', 'tok-a', { kind: 'solution', title: 'SaaS' })).json.data.id;
    const other = (await call(app, 'POST', '/content', 'tok-b', { kind: 'solution', title: 'SaaS de B' })).json.data.id;
    expect((await call(app, 'POST', '/content', 'tok-a', { kind: 'demo', title: 'Démo', parent_id: sol })).status).toBe(201);
    expect((await call(app, 'POST', '/content', 'tok-a', { kind: 'demo', title: 'Démo', parent_id: other })).status).toBe(404);
  });
});

describe('Publication du site (/site/publish)', () => {
  it('non configurée : message clair (409), aucune requête sortante', async () => {
    const r = await call(app, 'POST', '/site/publish', 'tok-a');
    expect(r.status).toBe(409);
    expect(r.json.error.code).toBe('publication_non_configuree');
  });
});

describe('Publication automatique', () => {
  it('sans adresse de publication : enregistrer n’envoie rien et réussit', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    expect((await call(app, 'POST', '/content', 'tok-a', { kind: 'service', title: 'Auto' })).status).toBe(201);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('avec adresse : un enregistrement réussi relance le site, pas une lecture ni une erreur', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('ok'));
    const send = (method: string, body?: unknown) => app.request('/api/business/content', { method, headers: { Authorization: 'Bearer tok-a', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }, { DEPLOY_HOOK_URL: 'https://hook.test/x' });
    await send('GET');
    await send('POST', {});
    expect(spy).not.toHaveBeenCalled();
    expect((await send('POST', { kind: 'service', title: 'Auto' })).status).toBe(201);
    expect(spy).toHaveBeenCalledWith('https://hook.test/x', { method: 'POST' });
    spy.mockRestore();
  });
});
