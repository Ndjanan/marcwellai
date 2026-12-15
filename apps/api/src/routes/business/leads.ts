/** Prospects (leads) — tableau de bord : liste, résumé, changement de statut, notes, export CSV. */
import { Hono } from 'hono';
import { z } from 'zod';
import { LEAD_SOURCE_LABEL_FR, LEAD_STATUSES, LEAD_STATUS_LABEL_FR, type LeadSource, type LeadStatus } from '../../../../../packages/shared/src/leads';
import { audit, db, getOwned, idParam, ok, pageSchema, paginate, parseBody, parseQuery, rangeOf, unwrap } from './http';
import type { BusinessEnv, Row } from './types';

export const leadRoutes = new Hono<BusinessEnv>();

const leadOut = (l: Row) => ({
  id: l.id, name: l.name ?? null, shop_name: l.shop_name ?? null, activity: l.activity ?? null, whatsapp: l.whatsapp ?? null, need: l.need ?? null,
  offer: l.offer ?? null, source: l.source, status: l.status, sector: l.sector ?? null, main_problem: l.main_problem ?? null,
  timeline: l.timeline ?? null, availability: l.availability ?? null, notes: l.notes ?? null,
  demo_sent_at: l.demo_sent_at ?? null, appointment_requested_at: l.appointment_requested_at ?? null, created_at: l.created_at, updated_at: l.updated_at
});

/** Recherche : on retire les caractères qui ont un sens dans un filtre PostgREST. */
const safeLike = (s: string) => s.replace(/[%_\\,()*]/g, ' ').trim().slice(0, 60);

leadRoutes.get('/leads', async (c) => {
  const { page, limit, status, q } = parseQuery(c, pageSchema.extend({ status: z.enum(LEAD_STATUSES).optional(), q: z.string().trim().max(60).optional() }));
  const [from, to] = rangeOf(page, limit);
  let query = db(c).from('leads').select('*').eq('business_id', c.var.businessId);
  if (status) query = query.eq('status', status);
  const term = q ? safeLike(q) : '';
  if (term) query = query.or(`name.ilike.%${term}%,shop_name.ilike.%${term}%,whatsapp.ilike.%${term}%,activity.ilike.%${term}%`);
  const rows = unwrap(await query.order('created_at', { ascending: false }).range(from, to), 'leads:list') as Row[];
  const { items, meta } = paginate(rows, page, limit);
  return ok(c, items.map(leadOut), meta);
});

/** Tableau simple : prospects, offres, démos, rendez-vous. Calculé sur les 5 000 derniers prospects. */
leadRoutes.get('/leads/summary', async (c) => {
  const rows = unwrap(await db(c).from('leads').select('status, offer, source, demo_sent_at, appointment_requested_at, created_at').eq('business_id', c.var.businessId).order('created_at', { ascending: false }).limit(5000), 'leads:summary') as Row[];
  const by_status = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0])) as Record<LeadStatus, number>;
  const by_offer: Record<string, number> = {};
  const weekAgo = Date.now() - 7 * 86_400_000;
  let demos = 0, appointments = 0, this_week = 0;
  for (const r of rows) {
    by_status[r.status as LeadStatus]++;
    if (r.offer && r.offer !== 'unknown') by_offer[r.offer] = (by_offer[r.offer] ?? 0) + 1;
    if (r.demo_sent_at) demos++;
    if (r.appointment_requested_at) appointments++;
    if (new Date(r.created_at).getTime() >= weekAgo) this_week++;
  }
  return ok(c, { total: rows.length, this_week, demos, appointments, by_status, by_offer });
});

/** CSV : on neutralise les formules (=, +, -, @) pour qu'Excel n'exécute rien venant d'un visiteur. */
export const csvCell = (v: unknown): string => {
  let s = v == null ? '' : String(v).replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
export function leadsToCsv(rows: Row[]): string {
  const head = ['Date', 'Nom', 'Commerce', 'Activité', 'WhatsApp', 'Besoin', 'Service', 'Source', 'Statut', 'Délai souhaité', 'Disponibilités', 'Notes'];
  const lines = rows.map((l) => [
    new Date(l.created_at).toISOString().slice(0, 16).replace('T', ' '), l.name, l.shop_name, l.activity, l.whatsapp, l.need,
    l.offer && l.offer !== 'unknown' ? l.offer : '', LEAD_SOURCE_LABEL_FR[l.source as LeadSource] ?? l.source,
    LEAD_STATUS_LABEL_FR[l.status as LeadStatus] ?? l.status, l.timeline, l.availability, l.notes
  ].map(csvCell).join(','));
  return '\uFEFF' + [head.map(csvCell).join(','), ...lines].join('\r\n') + '\r\n'; // BOM : Excel lit bien les accents
}
leadRoutes.get('/leads/export.csv', async (c) => {
  const rows = unwrap(await db(c).from('leads').select('*').eq('business_id', c.var.businessId).order('created_at', { ascending: false }).limit(5000), 'leads:export') as Row[];
  return c.body(leadsToCsv(rows), 200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="prospects-marc-well-ai.csv"', 'Cache-Control': 'no-store' });
});

leadRoutes.get('/leads/:id', async (c) => ok(c, leadOut(await getOwned(c, 'leads', idParam(c, 'id', 'Prospect'), 'Prospect introuvable.'))));

const patchSchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(), offer: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(2000).nullable().optional()
}).strict().refine((v) => Object.keys(v).length > 0, 'Aucune modification');

leadRoutes.patch('/leads/:id', async (c) => {
  const lead = await getOwned(c, 'leads', idParam(c, 'id', 'Prospect'), 'Prospect introuvable.');
  const body = await parseBody(c, patchSchema);
  const updated = unwrap(await db(c).from('leads').update(body).eq('business_id', c.var.businessId).eq('id', lead.id).select('*').single(), 'leads:update') as Row;
  await audit(c, 'lead.update', 'lead', lead.id, { fields: Object.keys(body), status: body.status ?? null });
  return ok(c, leadOut(updated));
});
