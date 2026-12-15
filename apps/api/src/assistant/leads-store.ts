/** Enregistrement des prospects et alerte du propriétaire — partagé par le site (HTTP) et WhatsApp (moteur). */
import type { SupabaseClient } from '@supabase/supabase-js';
import { LEAD_STATUS_RANK, type LeadStatus } from '../../../../packages/shared/src/leads';
import type { LeadPatch } from './engine';

export type SaveResult = { id: string; isNew: boolean; whatsapp: string | null };

/** Crée ou complète le prospect d'une session (un prospect = une ligne par session). Ne fait jamais reculer le statut. */
export async function saveLead(db: SupabaseClient, businessId: string, source: 'site_form' | 'assistant' | 'whatsapp', patch: LeadPatch, sessionId: string | null): Promise<SaveResult | null> {
  const now = new Date().toISOString();
  let existing: Record<string, any> | null = null;
  if (sessionId) {
    const r = await db.from('leads').select('*').eq('business_id', businessId).eq('session_id', sessionId).maybeSingle();
    existing = (r.data as Record<string, any> | null) ?? null;
  }
  const row: Record<string, any> = {};
  const put = (k: string, v: unknown) => { if (v !== undefined && v !== null && v !== '') row[k] = v; };
  put('name', patch.name); put('shop_name', patch.shop_name); put('activity', patch.activity); put('whatsapp', patch.whatsapp);
  put('need', patch.need); put('sector', patch.sector); put('main_problem', patch.main_problem);
  put('timeline', patch.timeline); put('availability', patch.availability);
  if (patch.offer) row.offer = patch.offer.slice(0, 160);
  if (patch.demo_sent && !existing?.demo_sent_at) row.demo_sent_at = now;
  if (patch.appointment_requested && !existing?.appointment_requested_at) row.appointment_requested_at = now;
  const wanted = (patch.status ?? 'new') as LeadStatus;
  const current = (existing?.status ?? 'new') as LeadStatus;
  row.status = existing && LEAD_STATUS_RANK[wanted] <= LEAD_STATUS_RANK[current] ? current : wanted;

  if (existing) {
    const { error } = await db.from('leads').update(row).eq('business_id', businessId).eq('id', existing.id);
    if (error) { console.error(JSON.stringify({ level: 'error', scope: 'leads', action: 'update', message: error.message })); return null; }
    return { id: existing.id, isNew: false, whatsapp: row.whatsapp ?? existing.whatsapp ?? null };
  }
  const { data, error } = await db.from('leads').insert({ business_id: businessId, source, session_id: sessionId, ...row }).select('id').single();
  if (error || !data) { console.error(JSON.stringify({ level: 'error', scope: 'leads', action: 'insert', message: error?.message })); return null; }
  return { id: (data as { id: string }).id, isNew: true, whatsapp: row.whatsapp ?? null };
}

export async function notifyNewLead(db: SupabaseClient, businessId: string, title: string, body: string): Promise<void> {
  const { error } = await db.from('business_notifications').insert({ business_id: businessId, kind: 'new_lead', title: title.slice(0, 160), body: body.slice(0, 600) });
  if (error) console.error(JSON.stringify({ level: 'warn', scope: 'leads', action: 'notify', message: error.message }));
}

/** Texte de la notification pour un rendez-vous ou un passage à l'humain. */
export function leadAlert(event: 'appointment' | 'handoff', lead: LeadPatch): { title: string; body: string } {
  const what = event === 'appointment' ? 'Demande de rendez-vous (15 min)' : 'À reprendre par vous (assistant)';
  return {
    title: `${what} : ${lead.shop_name ?? lead.name ?? 'prospect'}`,
    body: `${lead.name ?? ''} ${lead.whatsapp ?? ''} ${lead.availability ? `· Disponibilités : ${lead.availability}` : ''} ${lead.need ? `· ${lead.need}` : ''}`.replace(/\s+/g, ' ').trim()
  };
}
