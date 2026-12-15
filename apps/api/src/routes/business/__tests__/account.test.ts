import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adaptersMock, buildApp, call, fake, M_A, M_B, seedTwoBusinesses } from './harness';

vi.mock('../../../auth/index', async () => (await import('./harness')).authMock);
vi.mock('../adapters', async () => (await import('./harness')).adaptersMock);

let app: Awaited<ReturnType<typeof buildApp>>;
beforeEach(async () => { seedTwoBusinesses(); app = await buildApp(); });

describe('Authentification (401 / 403)', () => {
  const routes: [string, string][] = [['GET', '/me'], ['GET', '/summary'], ['GET', '/faqs'], ['GET', '/conversations'], ['GET', '/settings'], ['GET', '/leads'], ['GET', '/leads/summary'], ['POST', '/whatsapp/connect']];
  it.each(routes)('%s %s sans jeton → 401 avec message français', async (method, path) => {
    const r = await call(app, method, path);
    expect(r.status).toBe(401);
    expect(r.json.error).toEqual({ code: 'non_authentifie', message: expect.stringMatching(/Connexion/) });
  });
  it('jeton inconnu → 401', async () => { expect((await call(app, 'GET', '/leads', 'tok-pirate')).status).toBe(401); });
  it('compte sans commerce → 403 sur les routes commerçant, mais /me reste accessible', async () => {
    for (const p of ['/summary', '/leads', '/faqs', '/settings']) expect((await call(app, 'GET', p, 'tok-new')).status).toBe(403);
    expect((await call(app, 'GET', '/me', 'tok-new')).status).toBe(200);
  });
});

describe('/me', () => {
  it('nouveau compte : pas de commerce', async () => {
    const r = await call(app, 'GET', '/me', 'tok-new');
    expect(r.json.data).toMatchObject({ business: null, is_staff: false });
  });
  it('commerçant : son commerce, son rôle, son assistant', async () => {
    const r = await call(app, 'GET', '/me', 'tok-a');
    expect(r.json.data).toMatchObject({ business_role: 'owner', business: { id: M_A } });
  });
  it('expose le rôle pour afficher (ou non) l’espace admin', async () => {
    fake.rows('profiles').find((p) => p.id === 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')!.role = 'support';
    expect((await call(app, 'GET', '/me', 'tok-a')).json.data).toMatchObject({ role: 'support', is_staff: true });
    expect((await call(app, 'GET', '/me', 'tok-b')).json.data).toMatchObject({ role: 'member', is_staff: false });
  });
});

describe('Réglages (lecture seule : l’assistant est dans le code)', () => {
  it('lecture : chacun ne voit que son commerce', async () => {
    expect((await call(app, 'GET', '/settings', 'tok-a')).json.data.business.id).toBe(M_A);
    expect((await call(app, 'GET', '/settings', 'tok-b')).json.data.business.id).toBe(M_B);
  });
  it('plus de modification des réglages métier par l’API', async () => {
    expect([404, 405]).toContain((await call(app, 'PATCH', '/settings', 'tok-a', { business: { business_name: 'X' } })).status);
  });
});

describe('Interrupteur du bot', () => {
  it("refuse d'activer sans WhatsApp connecté", async () => {
    const r = await call(app, 'PATCH', '/bot/enabled', 'tok-b', { enabled: true });
    expect(r.status).toBe(409);
    expect(r.json.error.code).toBe('whatsapp_non_connecte');
    expect(fake.rows('bots')[1].is_enabled).toBe(false);
  });

  it('active quand tout est en règle, puis met en pause (raison : commerçant) et peut réactiver', async () => {
    expect((await call(app, 'PATCH', '/bot/enabled', 'tok-a', { enabled: true })).json.data).toMatchObject({ is_enabled: true, status: 'active' });
    expect(adaptersMock.botAccess).toHaveBeenCalledWith(expect.anything(), 'bot-a');
    expect((await call(app, 'PATCH', '/bot/enabled', 'tok-a', { enabled: false })).json.data).toMatchObject({ is_enabled: false, status: 'paused', paused_reason: 'business' });
    expect((await call(app, 'PATCH', '/bot/enabled', 'tok-a', { enabled: true })).json.data).toMatchObject({ is_enabled: true, status: 'active', paused_reason: null });
  });

  it("bot en pause côté serveur : refus avec message clair et retour à l'état précédent", async () => {
    adaptersMock.botAccess.mockResolvedValueOnce({ allowed: false, reason: 'paused' } as any);
    const r = await call(app, 'PATCH', '/bot/enabled', 'tok-a', { enabled: true });
    expect(r.status).toBe(409);
    expect(r.json.error).toMatchObject({ code: 'acces_paused', message: expect.stringMatching(/pause/) });
    expect(fake.rows('bots')[0]).toMatchObject({ is_enabled: false, status: 'pending_connection' });
  });

  it("un bot suspendu côté serveur ne peut pas être réactivé par le commerçant", async () => {
    Object.assign(fake.rows('bots')[0], { status: 'paused', paused_reason: 'abuse' });
    const r = await call(app, 'PATCH', '/bot/enabled', 'tok-a', { enabled: true });
    expect(r.json.error.code).toBe('bot_suspendu');
    expect(fake.rows('bots')[0].is_enabled).toBe(false);
  });

  it("n'agit que sur le bot du commerçant du JWT", async () => {
    await call(app, 'PATCH', '/bot/enabled', 'tok-a', { enabled: true });
    expect(fake.rows('bots')[1]).toMatchObject({ is_enabled: false, status: 'pending_connection' });
  });
});

describe('Connexion WhatsApp', () => {
  it("lance la connexion et lit le statut avec le business_id du JWT", async () => {
    expect((await call(app, 'POST', '/whatsapp/connect', 'tok-a', { business_id: M_B })).json.data.url).toBe('https://connect.example/start');
    expect(adaptersMock.beginWhatsappConnection).toHaveBeenCalledWith(expect.anything(), { businessId: M_A });
    expect((await call(app, 'GET', '/whatsapp/status', 'tok-a')).json.data).toEqual({ connected: true, status: 'connected', phone_number: '+237677000000' });
    expect(adaptersMock.whatsappStatus).toHaveBeenCalledWith(expect.anything(), { businessId: M_A });
  });
  it('panne du fournisseur : message clair, sans détail technique', async () => {
    adaptersMock.beginWhatsappConnection.mockRejectedValueOnce(new Error('Zernio 503 secret-detail'));
    const r = await call(app, 'POST', '/whatsapp/connect', 'tok-a');
    expect(r.status).toBe(502);
    expect(JSON.stringify(r.json)).not.toMatch(/Zernio|secret/);
  });
});

describe('Résumé de l’accueil', () => {
  it('renvoie des chiffres réels, propres au commerçant', async () => {
    fake.seed('contacts', [{ business_id: M_A, whatsapp_id: '+237677111111', display_name: 'Awa' }]);
    const awa = fake.rows('contacts')[0];
    const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    fake.seed('conversations', [
      { business_id: M_A, bot_id: 'bot-a', contact_id: awa.id, status: 'human_handover', last_message_at: new Date().toISOString() },
      { business_id: M_A, bot_id: 'bot-a', contact_id: awa.id, status: 'open', last_message_at: ago(72) },
      { business_id: M_B, bot_id: 'bot-b', contact_id: awa.id, status: 'human_handover', last_message_at: new Date().toISOString() }
    ]);
    const r = await call(app, 'GET', '/summary', 'tok-a');
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({ conversations_today: 1, handover_waiting: 1 });
  });
  it('tout à zéro pour un commerce vide (aucun chiffre inventé)', async () => {
    fake.reset(); fake.seed('businesses', [{ id: M_A, owner_user_id: 'x', business_name: 'Vide' }]);
    const r = await call(app, 'GET', '/summary', 'tok-a');
    expect(r.json.data).toMatchObject({ conversations_today: 0, handover_waiting: 0, bot: null });
  });
});
