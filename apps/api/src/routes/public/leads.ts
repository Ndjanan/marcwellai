/**
 * API PUBLIQUE — prospects et assistant du site (MARC-WELL AI), montée sur /public par routes/public/index.ts.
 *  POST /public/leads      formulaire de contact (honeypot + limite par IP)
 *  POST /public/assistant  un tour de conversation avec l'assistant (état renvoyé au navigateur, aucune donnée serveur)
 * L'entreprise vient TOUJOURS de env.BUSINESS_ID (jamais de la requête) ; le garde de index.ts refuse si elle manque.
 */
import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../../env';
import { byIp, getSupabaseAdmin, rateLimit } from '../../auth/index';
import { normalizePhone } from '../../lib/phone';
import { initialState, MENU_CHIPS, respond, welcome, type AssistantState, type LeadPatch } from '../../assistant/engine';
import { loadKnowledge } from '../../assistant/knowledge';
import { leadAlert, notifyNewLead, saveLead } from '../../assistant/leads-store';

export const leadRoutes = new Hono<AppEnv>();
type C = Context<AppEnv>;
const err = (c: C, status: 400 | 422 | 500, code: string, message: string) => c.json({ error: { code, message } }, status);
const bid = (c: C) => c.env.BUSINESS_ID!;

const txt = (max: number) => z.string().trim().max(max);
const formSchema = z.object({
  name: txt(120).min(2), shop_name: txt(160).min(2), activity: txt(160).min(2), need: txt(1000).min(3),
  whatsapp: z.string().trim().max(40),
  offer: z.string().trim().max(160).optional(),
  website: z.string().max(200).optional() // piège à robots : un humain ne voit pas ce champ
}).strict();

const save = (c: C, source: 'site_form' | 'assistant', patch: LeadPatch, sessionId: string | null) => saveLead(getSupabaseAdmin(c.env), bid(c), source, patch, sessionId);
const notifyOwner = (c: C, title: string, body: string) => notifyNewLead(getSupabaseAdmin(c.env), bid(c), title, body);

leadRoutes.post('/leads', rateLimit({ key: byIp('lead-form'), limit: 5, windowSec: 600 }), async (c) => {
  const parsed = formSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return err(c, 422, 'donnees_invalides', 'Vérifiez le formulaire : nom, commerce, activité, besoin et numéro WhatsApp sont nécessaires.');
  const f = parsed.data;
  if (f.website) return c.json({ data: { received: true } }, 201); // robot : on fait semblant, rien n'est enregistré
  const phone = normalizePhone(f.whatsapp);
  if (!phone) return err(c, 422, 'telephone_invalide', "Ce numéro WhatsApp n'est pas valide. Exemple : 6 77 12 34 56.");
  const saved = await save(c, 'site_form', { name: f.name, shop_name: f.shop_name, activity: f.activity, need: f.need, whatsapp: phone, offer: f.offer || undefined, status: 'new' }, null);
  if (!saved) return err(c, 500, 'erreur_base', "Votre demande n'a pas pu être enregistrée. Écrivez-nous directement sur WhatsApp.");
  await notifyOwner(c, `Nouveau prospect : ${f.shop_name}`, `${f.name} · ${phone} · ${f.activity}${f.offer ? ` · Service : ${f.offer}` : ''} · Formulaire du site`);
  return c.json({ data: { received: true } }, 201);
});

const sessionId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const s300 = z.string().max(300).optional();
const stateSchema = z.object({
  step: z.enum(['menu', 'offers_choice', 'q_shop', 'q_activity', 'q_problem', 'q_timeline', 'demo_followup', 'rdv_name', 'rdv_phone', 'rdv_slots', 'handoff_phone', 'fallback_confirm']),
  offersShown: z.boolean(), pending: z.enum(['demo', 'rdv']).nullable(),
  data: z.object({
    shop: s300, activity: s300, problem: s300, timeline: s300, name: s300, phone: s300, slots: s300, reason: s300, offer: z.string().max(160).optional(), demoId: z.string().max(64).optional()
  }).strict()
}).strict();
const turnSchema = z.object({ session_id: sessionId, state: stateSchema.optional(), text: z.string().max(500).optional() }).strict();

const siteUrl = (c: C) => (c.env.SITE_URL || new URL(c.req.url).origin).replace(/\/+$/, '');

leadRoutes.post('/assistant', rateLimit({ key: byIp('assistant'), limit: 60, windowSec: 60 }), async (c) => {
  const parsed = turnSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return err(c, 422, 'donnees_invalides', 'Message invalide.');
  const { session_id, state, text } = parsed.data;
  const knowledge = await loadKnowledge(getSupabaseAdmin(c.env), bid(c), siteUrl(c), c.env.CACHE);
  if (!text || !text.trim()) return c.json({ data: { text: welcome(knowledge), state: initialState(), chips: MENU_CHIPS } });

  const r = respond((state as AssistantState | undefined) ?? initialState(), text, { knowledge });
  if (r.lead) {
    const saved = await save(c, 'assistant', r.lead, session_id);
    if (saved && (r.event === 'appointment' || r.event === 'handoff')) {
      const a = leadAlert(r.event, r.lead);
      await notifyOwner(c, a.title, a.body);
    }
  }
  return c.json({ data: { text: r.text, state: r.state, chips: r.chips } });
});
