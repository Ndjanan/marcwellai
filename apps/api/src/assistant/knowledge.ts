/**
 * Connaissances de l'assistant : tout vient de la base (réglages du site, contenus, FAQ), rien n'est écrit dans le code.
 * Chargé à chaque conversation (cache de 60 s dans le KV si disponible) : une modification du tableau de bord est prise en compte en moins d'une minute.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ContentKind } from '../../../../packages/shared/src/portfolio';

export interface KItem {
  id: string; kind: ContentKind; title: string; subtitle?: string; description?: string; category?: string; priceLabel?: string; status?: string;
  clientName?: string; audience?: string; features: string[]; limits: string[]; problem?: string; solution?: string; result?: string; delay?: string;
  url?: string; demoUrl?: string; parentId?: string; keywords: string[]; sortOrder: number;
}
export interface KFaq { question: string; answer: string; keywords: string[] }
export interface KSettings {
  brandName: string; ownerName: string; tagline?: string; bio?: string; city?: string; address?: string; hours?: string;
  email?: string; phoneDisplay?: string; whatsappNumber?: string; greeting?: string;
}
export interface Knowledge { settings: KSettings; items: KItem[]; faqs: KFaq[]; siteUrl: string }

const s = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim()) : []);

/** Assemble les connaissances à partir de lignes de base de données (snake_case). Les contenus non publiés sont ignorés. */
export function buildKnowledge(settings: Record<string, any> | null, items: Record<string, any>[], faqs: Record<string, any>[], siteUrl: string): Knowledge {
  const st = settings ?? {};
  return {
    siteUrl: siteUrl.replace(/\/+$/, ''),
    settings: {
      brandName: s(st.brand_name) ?? 'MARC-WELL AI', ownerName: s(st.owner_name) ?? 'Marc-Well', tagline: s(st.tagline), bio: s(st.bio), city: s(st.city), address: s(st.address),
      hours: s(st.hours), email: s(st.email), phoneDisplay: s(st.phone_display), whatsappNumber: s(st.whatsapp_number)?.replace(/\D/g, ''), greeting: s(st.assistant_greeting)
    },
    items: items.filter((r) => r.is_published !== false).map((r): KItem => ({
      id: String(r.id), kind: r.kind, title: String(r.title), subtitle: s(r.subtitle), description: s(r.description), category: s(r.category), priceLabel: s(r.price_label), status: s(r.status),
      clientName: s(r.client_name), audience: s(r.audience), features: list(r.features), limits: list(r.limits), problem: s(r.problem), solution: s(r.solution), result: s(r.result),
      delay: s(r.delay), url: s(r.url), demoUrl: s(r.demo_url), parentId: s(r.parent_id), keywords: list(r.keywords), sortOrder: Number(r.sort_order ?? 100)
    })).sort((a, b) => a.sortOrder - b.sortOrder),
    faqs: faqs.filter((f) => f.is_active !== false).map((f): KFaq => ({ question: String(f.question), answer: String(f.answer), keywords: list(f.keywords) }))
  };
}

type Kv = { get(key: string, type: 'json'): Promise<unknown>; put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> };

export async function loadKnowledge(db: SupabaseClient, businessId: string, siteUrl: string, kv?: Kv | null): Promise<Knowledge> {
  const key = `knowledge:${businessId}`;
  if (kv) { try { const hit = (await kv.get(key, 'json')) as Knowledge | null; if (hit?.settings) return { ...hit, siteUrl: siteUrl.replace(/\/+$/, '') }; } catch { /* cache indisponible : on lit la base */ } }
  const [st, it, fq] = await Promise.all([
    db.from('site_settings').select('*').eq('business_id', businessId).maybeSingle(),
    db.from('portfolio_items').select('*').eq('business_id', businessId).eq('is_published', true).order('sort_order', { ascending: true }).limit(300),
    db.from('faqs').select('question, answer, keywords, is_active').eq('business_id', businessId).eq('is_active', true).limit(200)
  ]);
  const k = buildKnowledge((st.data as Record<string, any> | null) ?? null, (it.data as Record<string, any>[] | null) ?? [], (fq.data as Record<string, any>[] | null) ?? [], siteUrl);
  if (kv) { try { await kv.put(key, JSON.stringify(k), { expirationTtl: 60 }); } catch { /* sans importance */ } }
  return k;
}

export const emptyKnowledge = (siteUrl = ''): Knowledge => buildKnowledge(null, [], [], siteUrl);
export const ofKind = (k: Knowledge, kind: ContentKind): KItem[] => k.items.filter((i) => i.kind === kind);
