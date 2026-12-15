/**
 * Contenu du site et de l'assistant, géré depuis le tableau de bord :
 *   GET/PUT  /site-settings       identité, coordonnées, textes d'accroche
 *   GET/POST /content             services, solutions, démos, réalisations, compétences, témoignages
 *   GET/PATCH/DELETE /content/:id
 *   POST     /site/publish        redéploie le site statique (si DEPLOY_HOOK_URL est configuré)
 * Le commerce vient TOUJOURS du jeton (c.var.businessId), jamais du corps de la requête.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import { CONTENT_KINDS, DEFAULT_SETTINGS, ITEM_STATUSES } from '../../../../../packages/shared/src/portfolio';
import { normalizePhone } from '../../lib/phone';
import { audit, db, getOwned, idParam, ok, pageSchema, paginate, parseBody, parseQuery, rangeOf, unwrap } from './http';
import { ApiError, type BusinessEnv, type Row } from './types';

export const contentRoutes = new Hono<BusinessEnv>();

// ---------- Aides de validation (champ vide = pas de valeur) ----------
const blank = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const text = (max: number) => z.preprocess(blank, z.string().trim().max(max).nullable()).optional();
const httpsUrl = z.preprocess(blank, z.string().trim().max(500).regex(/^https:\/\/[^\s]+$/i, 'Le lien doit commencer par https://').nullable()).optional();
const stringList = (n: number, max: number) => z.array(z.string().trim().min(1).max(max)).max(n);

// ---------- Réglages du site ----------
const phoneDigits = z.preprocess(blank, z.string().trim().max(40).nullable().transform((v, ctx) => {
  if (v === null) return null;
  const e164 = normalizePhone(v);
  if (!e164) { ctx.addIssue({ code: 'custom', message: 'Numéro WhatsApp invalide. Exemple : 6 77 12 34 56.' }); return z.NEVER; }
  return e164.replace(/\D/g, '');
})).optional();

const settingsSchema = z.object({
  brand_name: z.string().trim().min(1).max(80), owner_name: z.string().trim().min(1).max(80),
  headline: text(200), tagline: text(300), hero_text: text(1000), bio: text(4000), photo_url: httpsUrl,
  whatsapp_number: phoneDigits, phone_display: text(60), email: z.preprocess(blank, z.string().trim().email().max(200).nullable()).optional(),
  city: text(120), address: text(200), hours: text(300),
  socials: z.array(z.object({ label: z.string().trim().min(1).max(40), url: z.string().trim().max(500).regex(/^https:\/\/[^\s]+$/i, 'Le lien doit commencer par https://') }).strict()).max(12),
  site_description: text(300), cta_title: text(160), cta_text: text(400), assistant_greeting: text(300)
}).strict().partial();

const settingsOut = (r: Row | null) => { const out: Record<string, unknown> = {}; for (const [k, d] of Object.entries(DEFAULT_SETTINGS)) out[k] = r?.[k] ?? d; return out; };

contentRoutes.get('/site-settings', async (c) => {
  const row = unwrap(await db(c).from('site_settings').select('*').eq('business_id', c.var.businessId).maybeSingle(), 'site:get') as Row | null;
  return ok(c, settingsOut(row));
});

contentRoutes.put('/site-settings', async (c) => {
  const body = await parseBody(c, settingsSchema);
  const row = unwrap(await db(c).from('site_settings').upsert({ business_id: c.var.businessId, ...body }, { onConflict: 'business_id' }).select('*').single(), 'site:upsert') as Row;
  await audit(c, 'site.settings.update', 'site_settings', c.var.businessId, { fields: Object.keys(body) });
  return ok(c, settingsOut(row));
});

// ---------- Contenus ----------
const itemFields = {
  title: z.string().trim().min(1).max(160), subtitle: text(300), description: text(4000), category: text(120), price_label: text(120),
  status: z.preprocess(blank, z.enum(ITEM_STATUSES).nullable()).optional(),
  client_name: text(160), audience: text(300), features: stringList(30, 300).optional(), limits: stringList(30, 300).optional(),
  problem: text(1000), solution: text(1000), result: text(1000), delay: text(200),
  url: httpsUrl, demo_url: httpsUrl, image_url: httpsUrl, parent_id: z.preprocess(blank, z.string().uuid().nullable()).optional(),
  keywords: stringList(30, 40).optional(), sort_order: z.number().int().min(0).max(100000).optional(), is_published: z.boolean().optional()
};
const createSchema = z.object({ kind: z.enum(CONTENT_KINDS), ...itemFields }).strict();
const updateSchema = z.object(itemFields).partial().strict().refine((v) => Object.keys(v).length > 0, 'Aucune modification');

const itemOut = (r: Row) => ({
  id: r.id, kind: r.kind, title: r.title, subtitle: r.subtitle ?? null, description: r.description ?? null, category: r.category ?? null, price_label: r.price_label ?? null,
  status: r.status ?? null, client_name: r.client_name ?? null, audience: r.audience ?? null, features: r.features ?? [], limits: r.limits ?? [],
  problem: r.problem ?? null, solution: r.solution ?? null, result: r.result ?? null, delay: r.delay ?? null,
  url: r.url ?? null, demo_url: r.demo_url ?? null, image_url: r.image_url ?? null, parent_id: r.parent_id ?? null, keywords: r.keywords ?? [],
  sort_order: r.sort_order, is_published: r.is_published, updated_at: r.updated_at
});

/** Une démo ne peut dépendre que d'une solution de CE commerce. */
async function checkParent(c: Parameters<typeof getOwned>[0], parentId: string | null | undefined) {
  if (!parentId) return;
  const parent = await getOwned(c, 'portfolio_items', parentId, 'La solution choisie est introuvable.');
  if (parent.kind !== 'solution') throw new ApiError(422, 'donnees_invalides', 'Une démo doit être rattachée à une solution.');
}

contentRoutes.get('/content', async (c) => {
  const { page, limit, kind } = parseQuery(c, pageSchema.extend({ limit: z.coerce.number().int().min(1).max(200).default(100), kind: z.enum(CONTENT_KINDS).optional() }));
  const [from, to] = rangeOf(page, limit);
  let q = db(c).from('portfolio_items').select('*').eq('business_id', c.var.businessId);
  if (kind) q = q.eq('kind', kind);
  const rows = unwrap(await q.order('sort_order', { ascending: true }).order('created_at', { ascending: true }).range(from, to), 'content:list') as Row[];
  const { items, meta } = paginate(rows, page, limit);
  return ok(c, items.map(itemOut), meta);
});

contentRoutes.get('/content/:id', async (c) => ok(c, itemOut(await getOwned(c, 'portfolio_items', idParam(c, 'id', 'Contenu'), 'Contenu introuvable.'))));

contentRoutes.post('/content', async (c) => {
  const body = await parseBody(c, createSchema);
  await checkParent(c, body.parent_id);
  const row = unwrap(await db(c).from('portfolio_items').insert({ ...body, business_id: c.var.businessId }).select('*').single(), 'content:insert') as Row;
  await audit(c, 'content.create', 'portfolio_item', row.id, { kind: body.kind });
  return ok(c, itemOut(row), undefined, 201);
});

contentRoutes.patch('/content/:id', async (c) => {
  const id = idParam(c, 'id', 'Contenu');
  const body = await parseBody(c, updateSchema);
  const current = await getOwned(c, 'portfolio_items', id, 'Contenu introuvable.');
  if (body.parent_id) { if (body.parent_id === id) throw new ApiError(422, 'donnees_invalides', 'Un contenu ne peut pas dépendre de lui-même.'); await checkParent(c, body.parent_id); }
  const row = unwrap(await db(c).from('portfolio_items').update(body).eq('id', current.id).eq('business_id', c.var.businessId).select('*').single(), 'content:update') as Row;
  await audit(c, 'content.update', 'portfolio_item', id, { fields: Object.keys(body) });
  return ok(c, itemOut(row));
});

contentRoutes.delete('/content/:id', async (c) => {
  const id = idParam(c, 'id', 'Contenu');
  await getOwned(c, 'portfolio_items', id, 'Contenu introuvable.');
  unwrap(await db(c).from('portfolio_items').delete().eq('id', id).eq('business_id', c.var.businessId), 'content:delete');
  await audit(c, 'content.delete', 'portfolio_item', id);
  return ok(c, { id });
});

// ---------- Publication du site ----------
// Le site est statique : il est reconstruit à partir des contenus. Le « deploy hook » (Cloudflare Workers Builds) lance cette reconstruction.
contentRoutes.post('/site/publish', async (c) => {
  const hook = c.env.DEPLOY_HOOK_URL;
  if (!hook || !/^https:\/\//.test(hook)) {
    throw new ApiError(409, 'publication_non_configuree', "La publication en un clic n'est pas encore configurée. En attendant, lancez « npm run deploy » depuis votre ordinateur.");
  }
  const res = await fetch(hook, { method: 'POST' }).catch(() => null);
  if (!res || !res.ok) throw new ApiError(502, 'publication_echec', "La demande de publication a échoué. Réessayez dans un instant.");
  await audit(c, 'site.publish', 'site', c.var.businessId);
  return ok(c, { requested_at: new Date().toISOString() });
});
