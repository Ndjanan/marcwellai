import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp, call, fake, M_A, M_B, seedTwoBusinesses } from './harness';

vi.mock('../../../auth/index', async () => (await import('./harness')).authMock);

let app: Awaited<ReturnType<typeof buildApp>>;
beforeEach(async () => { seedTwoBusinesses(); app = await buildApp(); });

describe('FAQ', () => {
  it('crée, liste, modifie, supprime — uniquement pour son propre commerce', async () => {
    const created = await call(app, 'POST', '/faqs', 'tok-a', { question: 'Vous livrez ?', answer: 'Oui, partout à Yaoundé.', keywords: ['livraison'] });
    expect(created.status).toBe(201);
    expect(fake.rows('faqs')[0].business_id).toBe(M_A);
    const id = created.json.data.id;
    expect((await call(app, 'PATCH', `/faqs/${id}`, 'tok-a', { answer: 'Oui, 1000 FCFA.' })).json.data.answer).toBe('Oui, 1000 FCFA.');
    expect((await call(app, 'GET', '/faqs', 'tok-a')).json.data).toHaveLength(1);
    expect((await call(app, 'GET', '/faqs', 'tok-b')).json.data).toHaveLength(0);
    expect((await call(app, 'DELETE', `/faqs/${id}`, 'tok-b')).status).toBe(404);
    expect((await call(app, 'PATCH', `/faqs/${id}`, 'tok-b', { answer: 'Piraté' })).status).toBe(404);
    expect(fake.rows('faqs')[0].answer).toBe('Oui, 1000 FCFA.');
    expect((await call(app, 'DELETE', `/faqs/${id}`, 'tok-a')).status).toBe(200);
    expect(fake.rows('faqs')).toHaveLength(0);
  });

  it('refuse un business_id, une question trop courte, trop de mots-clés', async () => {
    expect((await call(app, 'POST', '/faqs', 'tok-a', { question: 'Vous livrez ?', answer: 'Oui', business_id: M_B })).status).toBe(422);
    expect((await call(app, 'POST', '/faqs', 'tok-a', { question: 'Hé', answer: 'Oui' })).status).toBe(422);
    expect((await call(app, 'POST', '/faqs', 'tok-a', { question: 'Vous livrez ?', answer: 'Oui', keywords: Array(11).fill('x') })).status).toBe(422);
  });
});
