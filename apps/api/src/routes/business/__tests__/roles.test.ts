import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp, call, seedTwoBusinesses } from './harness';
import { rolesAllowedFor } from '../index';

vi.mock('../../../auth/index', async () => (await import('./harness')).authMock);
vi.mock('../adapters', async () => (await import('./harness')).adaptersMock);

describe('rôles dans une entreprise (owner / admin / manager / support)', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  beforeEach(async () => { seedTwoBusinesses(); app = await buildApp(); });

  it('la table des droits : lecture pour tous, WhatsApp owner/admin, FAQ et prospects owner/admin/manager', () => {
    expect(rolesAllowedFor('GET', '/settings')).toHaveLength(4);
    expect(rolesAllowedFor('GET', '/leads')).toHaveLength(4);
    expect(rolesAllowedFor('POST', '/whatsapp/connect')).toEqual(['owner', 'admin']);
    expect(rolesAllowedFor('PATCH', '/bot/enabled')).toEqual(['owner', 'admin']);
    expect(rolesAllowedFor('POST', '/contacts/abc/erase')).toEqual(['owner', 'admin']);
    expect(rolesAllowedFor('POST', '/faqs')).toEqual(['owner', 'admin', 'manager']);
    expect(rolesAllowedFor('PATCH', '/leads/1')).toEqual(['owner', 'admin', 'manager']);
    expect(rolesAllowedFor('POST', '/conversations/1/reply')).toHaveLength(4);
  });

  it('support : peut lire les FAQ mais pas les modifier (403 forbidden_role)', async () => {
    expect((await call(app, 'GET', '/faqs', 'tok-a-support')).status).toBe(200);
    const r = await call(app, 'POST', '/faqs', 'tok-a-support', { question: 'Question test ?', answer: 'Réponse.' });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('forbidden_role');
  });

  it('support : ne peut pas changer le statut d’un prospect', async () => {
    expect((await call(app, 'PATCH', '/leads/inconnu', 'tok-a-support', { status: 'client' })).status).toBe(403);
  });

  it('manager : ne peut pas connecter WhatsApp ni activer le bot', async () => {
    expect((await call(app, 'POST', '/whatsapp/connect', 'tok-a-manager')).status).toBe(403);
    expect((await call(app, 'PATCH', '/bot/enabled', 'tok-a-manager', { enabled: true })).status).toBe(403);
  });

  it('support : peut répondre à une conversation (pas bloqué par le rôle)', async () => {
    const r = await call(app, 'POST', '/conversations/inconnue/reply', 'tok-a-support', { text: 'Bonjour' });
    expect(r.status).not.toBe(403);
  });
});
