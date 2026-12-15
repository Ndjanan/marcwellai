/**
 * API PUBLIQUE du site — montée sur /public. AUCUNE authentification : uniquement des données publiées (FAQ), jamais de données privées.
 * Le déploiement est confiné à `env.BUSINESS_ID` (jamais pris dans l'URL ni dans le corps) ; sans lui → 503.
 *   GET /public/portfolio · GET /public/faqs · POST /public/events/whatsapp-click · POST /public/leads · POST /public/assistant (routes/public/leads.ts)
 */
import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../../env';
import { getSupabaseAdmin, rateLimit, byIp } from '../../auth/index';
import { isUuid } from '../../db/businesses';
import { leadRoutes } from './leads';
import { DEFAULT_SETTINGS } from '../../../../../packages/shared/src/portfolio';

export const publicRoutes = new Hono<AppEnv>();

type C = Context<AppEnv>;
const err = (c: C, status: 400 | 404 | 500 | 503, code: string, message: string) => c.json({ error: { code, message } }, status);
const cache = (c: C, seconds: number) => c.header('Cache-Control', `public, max-age=${seconds}, s-maxage=${seconds}, stale-while-revalidate=${seconds * 5}`);

/** Entreprise du déploiement, ou null si la configuration est absente/invalide. */
const businessId = (c: C): string | null => (c.env.BUSINESS_ID && isUuid(c.env.BUSINESS_ID) ? c.env.BUSINESS_ID : null);

publicRoutes.use('*', async (c, next) => {
  if (!businessId(c)) return err(c, 503, 'deploiement_non_configure', "Ce site n'est pas encore relié à une entreprise.");
  await next();
});

/** Liste blanche de champs : même si une requête ramenait plus de colonnes, rien d'autre ne sort. */
const pick = (o: Record<string, any>, keys: string[]) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
type Item = Record<string, any>;

const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);
const ITEM_KEYS = ['id', 'kind', 'title', 'subtitle', 'description', 'category', 'price_label', 'status', 'client_name', 'audience', 'features', 'limits', 'problem', 'solution', 'result', 'delay', 'url', 'demo_url', 'image_url', 'parent_id', 'keywords', 'sort_order'];

/** Tout le contenu PUBLIÉ du site (réglages, services, solutions, démos, réalisations, compétences, témoignages, FAQ). Lu au build du site. */
publicRoutes.get('/portfolio', async (c) => {
  const db = getSupabaseAdmin(c.env);
  const id = businessId(c)!;
  const [st, it, fq] = await Promise.all([
    db.from('site_settings').select('*').eq('business_id', id).maybeSingle(),
    db.from('portfolio_items').select('*').eq('business_id', id).eq('is_published', true).order('sort_order', { ascending: true }).limit(300),
    db.from('faqs').select('id, question, answer, keywords').eq('business_id', id).eq('is_active', true).order('created_at', { ascending: true }).limit(200)
  ]);
  cache(c, 60);
  return c.json({ data: {
    settings: { ...DEFAULT_SETTINGS, ...pick((st.data as Item | null) ?? {}, SETTING_KEYS) },
    items: ((it.data ?? []) as Item[]).map((r) => pick(r, ITEM_KEYS)),
    faqs: ((fq.data ?? []) as Item[]).map((f) => pick(f, ['id', 'question', 'answer', 'keywords']))
  } });
});

publicRoutes.get('/faqs', async (c) => {
  const { data } = await getSupabaseAdmin(c.env).from('faqs').select('id, question, answer')
    .eq('business_id', businessId(c)!).eq('is_active', true).order('created_at', { ascending: true });
  cache(c, 300);
  return c.json({ data: ((data ?? []) as Item[]).map((f) => pick(f, ['id', 'question', 'answer'])) });
});

const clickSchema = z.object({ target: z.enum(['whatsapp_header', 'whatsapp_floating', 'whatsapp_contact']), session_id: z.string().max(64).optional() }).strict();

/** Compte un clic WhatsApp du site (statistique réelle). Limité par IP. */
publicRoutes.post('/events/whatsapp-click', rateLimit({ key: byIp('wa-click'), limit: 30, windowSec: 60 }), async (c) => {
  const body = clickSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return err(c, 400, 'donnees_invalides', 'Évènement invalide.');
  await getSupabaseAdmin(c.env).from('analytics_events').insert({
    business_id: businessId(c)!, event_type: 'whatsapp_click', session_id: body.data.session_id ?? null,
    properties: { target: body.data.target }
  });
  return c.body(null, 204);
});

// MARC-WELL AI : formulaire de prospect et assistant du site (POST /public/leads, POST /public/assistant).
publicRoutes.route('/', leadRoutes);
