import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adaptersMock, buildApp, call, fake, M_A, M_B, seedTwoBusinesses } from './harness';

vi.mock('../../../auth/index', async () => (await import('./harness')).authMock);
vi.mock('../adapters', async () => (await import('./harness')).adaptersMock);

let app: Awaited<ReturnType<typeof buildApp>>;
beforeEach(async () => { seedTwoBusinesses(); app = await buildApp(); });

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

describe('Conversations', () => {
  function seedChats() {
    fake.seed('contacts', [{ business_id: M_A, whatsapp_id: '+237677111111', display_name: 'Awa' }, { business_id: M_B, whatsapp_id: '+237699222222', display_name: 'Client B' }]);
    const [cA, cB] = fake.rows('contacts');
    fake.seed('conversations', [
      { business_id: M_A, bot_id: 'bot-a', contact_id: cA.id, status: 'human_handover', last_message_at: inHours(-1), last_inbound_at: inHours(-1), state: { step: 'x' } },
      { business_id: M_B, bot_id: 'bot-b', contact_id: cB.id, status: 'open', last_message_at: inHours(-1), last_inbound_at: inHours(-1) }
    ]);
    const [vA, vB] = fake.rows('conversations');
    fake.seed('messages', [
      { business_id: M_A, conversation_id: vA.id, direction: 'inbound', sender: 'customer', content_type: 'text', body: 'Bonjour, vous avez du 42 ?', created_at: inHours(-2) },
      { business_id: M_A, conversation_id: vA.id, direction: 'inbound', sender: 'customer', content_type: 'audio', body: null, transcription: 'Je voudrais parler à quelqu’un', created_at: inHours(-1) },
      { business_id: M_B, conversation_id: vB.id, direction: 'inbound', sender: 'customer', content_type: 'text', body: 'Secret de B', created_at: inHours(-1) }
    ]);
    return { cA, cB, vA, vB };
  }

  it('liste uniquement les conversations du commerçant, avec aperçu et alerte « humain attendu »', async () => {
    seedChats();
    const r = await call(app, 'GET', '/conversations', 'tok-a');
    expect(r.json.data).toHaveLength(1);
    expect(r.json.data[0]).toMatchObject({ needs_human: true, contact: { display_name: 'Awa' }, preview: expect.stringContaining('quelqu’un') });
    expect(JSON.stringify(r.json)).not.toMatch(/Secret de B|Client B/);
    expect((await call(app, 'GET', '/conversations?status=open', 'tok-a')).json.data).toHaveLength(0);
  });

  it("messages : lecture de la sienne ; 404 pour celle d'un autre", async () => {
    const { vA, vB } = seedChats();
    const r = await call(app, 'GET', `/conversations/${vA.id}/messages`, 'tok-a');
    expect(r.json.data).toHaveLength(2);
    expect(r.json.data[0].created_at > r.json.data[1].created_at).toBe(true); // plus récent d'abord
    expect((await call(app, 'GET', `/conversations/${vB.id}/messages`, 'tok-a')).status).toBe(404);
    expect((await call(app, 'GET', `/conversations/${vB.id}`, 'tok-a')).status).toBe(404);
  });

  it('indique si la fenêtre WhatsApp de 24 h est ouverte', async () => {
    const { vA } = seedChats();
    expect((await call(app, 'GET', `/conversations/${vA.id}`, 'tok-a')).json.data.window_open).toBe(true);
    vA.last_inbound_at = inHours(-30);
    expect((await call(app, 'GET', `/conversations/${vA.id}`, 'tok-a')).json.data.window_open).toBe(false);
    vA.entry_point_expires_at = inHours(20); // pub « Click to WhatsApp » : fenêtre étendue
    expect((await call(app, 'GET', `/conversations/${vA.id}`, 'tok-a')).json.data.window_open).toBe(true);
  });

  it('reprendre la main : envoie via IA-2 avec le business_id du JWT ; 404/422/502 gérés', async () => {
    const { vA, vB } = seedChats();
    expect((await call(app, 'POST', `/conversations/${vA.id}/reply`, 'tok-a', { text: 'Bonjour, oui nous avons du 42 !' })).json.data.sent).toBe(true);
    expect(adaptersMock.businessReply).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ businessId: M_A, conversationId: vA.id, text: 'Bonjour, oui nous avons du 42 !' }));
    adaptersMock.businessReply.mockClear();
    expect((await call(app, 'POST', `/conversations/${vB.id}/reply`, 'tok-a', { text: 'Intrusion' })).status).toBe(404);
    expect(adaptersMock.businessReply).not.toHaveBeenCalled();
    expect((await call(app, 'POST', `/conversations/${vA.id}/reply`, 'tok-a', { text: '   ' })).status).toBe(422);
    adaptersMock.businessReply.mockRejectedValueOnce(new Error('fenêtre 24h fermée'));
    const fail = await call(app, 'POST', `/conversations/${vA.id}/reply`, 'tok-a', { text: 'Bonjour' });
    expect(fail.status).toBe(502);
    expect(fail.json.error.message).toMatch(/24 h/);
  });

  it('rendre la main au bot : sien seulement', async () => {
    const { vA, vB } = seedChats();
    expect((await call(app, 'POST', `/conversations/${vA.id}/resume-bot`, 'tok-a')).status).toBe(200);
    expect(adaptersMock.resumeBotFor).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ businessId: M_A, conversationId: vA.id }));
    expect((await call(app, 'POST', `/conversations/${vB.id}/resume-bot`, 'tok-a')).status).toBe(404);
    expect(adaptersMock.resumeBotFor).toHaveBeenCalledTimes(1);
  });
});

describe("Suppression des données d'un contact", () => {
  function seedData() {
    fake.seed('contacts', [{ business_id: M_A, whatsapp_id: '+237677111111', display_name: 'Awa', marketing_consent_at: '2026-01-01T00:00:00Z' }, { business_id: M_B, whatsapp_id: '+237699222222', display_name: 'Client B' }]);
    const [cA, cB] = fake.rows('contacts');
    fake.seed('conversations', [{ business_id: M_A, bot_id: 'bot-a', contact_id: cA.id, status: 'open', state: { v: 2 } }, { business_id: M_B, bot_id: 'bot-b', contact_id: cB.id, status: 'open', state: { v: 2 } } }]);
    const [vA, vB] = fake.rows('conversations');
    fake.seed('messages', [{ business_id: M_A, conversation_id: vA.id, body: 'Mon adresse : Bastos', transcription: null, media_path: 'p/1' }, { business_id: M_B, conversation_id: vB.id, body: 'Message de B', media_path: 'p/2' }]);
    fake.seed('leads', [{ business_id: M_A, whatsapp: '+237677111111', name: 'Awa', shop_name: 'Salon Awa', status: 'new', offer: 'essentiel', source: 'whatsapp' }, { business_id: M_B, whatsapp: '+237699222222', name: 'Client B', shop_name: 'Boutique B', status: 'new', offer: 'unknown', source: 'whatsapp' }]);
    return { cA, cB };
  }

  it('anonymise le contact, ses messages et ses prospects', async () => {
    const { cA } = seedData();
    const r = await call(app, 'POST', `/contacts/${cA.id}/erase`, 'tok-a', { confirm: true });
    expect(r.status).toBe(200);
    const [contact] = fake.rows('contacts');
    expect(contact).toMatchObject({ display_name: null, marketing_consent_at: null, whatsapp_id: `anonymise:${cA.id}` });
    expect(contact.anonymized_at).toBeTruthy();
    expect(fake.rows('messages')[0]).toMatchObject({ body: null, media_path: null });
    expect(fake.rows('conversations')[0]).toMatchObject({ state: {}, status: 'closed' });
    expect(fake.rows('leads')[0]).toMatchObject({ name: 'Client anonymisé', whatsapp: null, shop_name: null });
    expect(fake.rows('audit_logs')[0]).toMatchObject({ action: 'contact.erased', business_id: M_A });
  });

  it("ne touche à AUCUNE donnée d'un autre commerçant (404)", async () => {
    const { cB } = seedData();
    expect((await call(app, 'POST', `/contacts/${cB.id}/erase`, 'tok-a', { confirm: true })).status).toBe(404);
    expect(fake.rows('contacts')[1]).toMatchObject({ display_name: 'Client B', whatsapp_id: '+237699222222' });
    expect(fake.rows('messages')[1].body).toBe('Message de B');
    expect(fake.rows('leads')[1].name).toBe('Client B');
  });

  it('exige une confirmation explicite', async () => {
    const { cA } = seedData();
    expect((await call(app, 'POST', `/contacts/${cA.id}/erase`, 'tok-a', {})).status).toBe(422);
    expect((await call(app, 'POST', `/contacts/${cA.id}/erase`, 'tok-a', { confirm: false })).status).toBe(422);
    expect(fake.rows('contacts')[0].display_name).toBe('Awa');
  });
});
