import { Download, MessageCircle, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useToast } from "../components/toast";
import { Badge, EmptyState, ErrorBox, PageHeader, Spinner } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { fmtDateTime, phoneDisplay } from "../lib/format";
import { LEAD_SOURCE_LABEL_FR, LEAD_STATUSES, LEAD_STATUS_LABEL_FR, type LeadStatus } from "../lib/shared";
import { supabase } from "../lib/supabase";
import type { Lead, LeadsSummary } from "../lib/types";

const tone = (s: LeadStatus) => ({ new: "orange", demo_sent: "blue", appointment_set: "blue", quote_sent: "blue", client: "green", lost: "gray" } as const)[s];
const waHref = (p: string) => `https://wa.me/${p.replace(/\D/g, "")}`;

function Tile({ value, label }: { value: number; label: string }) {
  return <div className="card flex flex-col gap-1"><strong className="text-3xl font-extrabold leading-none">{value}</strong><span className="text-sm font-medium text-slate-700">{label}</span></div>;
}

/** Export CSV : le jeton est envoyé dans l'en-tête, on télécharge donc le fichier via fetch puis un lien temporaire. */
async function downloadCsv() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Votre session a expiré. Reconnectez-vous.");
  const base = ((import.meta.env.VITE_API_URL as string | undefined) ?? "").replace(/\/$/, "");
  const res = await fetch(`${base}/api/business/leads/export.csv`, { headers: { Authorization: `Bearer ${session.access_token}` } });
  if (!res.ok) throw new Error("L'export n'a pas fonctionné. Réessayez dans un instant.");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url; a.download = "prospects-marc-well-ai.csv"; a.click();
  URL.revokeObjectURL(url);
}

export default function LeadsPage() {
  const toast = useToast();
  const [status, setStatus] = useState<"" | LeadStatus>("");
  const [q, setQ] = useState("");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [summary, setSummary] = useState<LeadsSummary | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (p: number, reset: boolean, st: string, term: string) => {
    setLoading(true); setError(null);
    try {
      const qs = `page=${p}&limit=20${st ? `&status=${st}` : ""}${term ? `&q=${encodeURIComponent(term)}` : ""}`;
      const res = await api.getPage<Lead[]>(`/leads?${qs}`);
      setLeads((prev) => (reset ? res.data : [...prev, ...res.data])); setHasMore(!!res.meta?.has_more); setPage(p);
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, []);
  const loadSummary = useCallback(() => { api.get<LeadsSummary>("/leads/summary").then(setSummary).catch(() => setSummary(null)); }, []);
  useEffect(() => { const t = setTimeout(() => void load(1, true, status, q.trim()), q ? 300 : 0); return () => clearTimeout(t); }, [status, q, load]);
  useEffect(() => { loadSummary(); }, [loadSummary]);

  async function changeStatus(l: Lead, next: LeadStatus) {
    const before = leads;
    setLeads((prev) => prev.map((x) => (x.id === l.id ? { ...x, status: next } : x)));
    try { await api.patch(`/leads/${l.id}`, { status: next }); loadSummary(); }
    catch (e) { setLeads(before); toast(errorMessage(e), "error"); }
  }

  return (
    <>
      <PageHeader title="Mes prospects" subtitle="Les personnes qui ont demandé une démo ou un rendez-vous."
        action={<button className="btn-secondary btn-sm" onClick={() => downloadCsv().catch((e) => toast(e instanceof Error ? e.message : "Export impossible.", "error"))}><Download size={16} /> Exporter en CSV</button>} />
      {summary && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile value={summary.total} label="Prospects" /><Tile value={summary.demos} label="Démos envoyées" /><Tile value={summary.appointments} label="Rendez-vous demandés" /><Tile value={summary.by_status.client} label="Clients" />
        </div>
      )}
      {summary && (
        <p className="mb-4 text-sm text-slate-600">
          {Object.entries(summary.by_offer).length > 0 ? `Services demandés : ${Object.entries(summary.by_offer).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${k} (${n})`).join(" · ")} · ` : ""}{summary.this_week} nouveau(x) cette semaine.
        </p>
      )}
      <input className="input mb-3" type="search" placeholder="Chercher un nom, un commerce, un numéro…" aria-label="Chercher un prospect" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Filtrer par statut">
        {[{ v: "" as const, label: "Tous" }, ...LEAD_STATUSES.map((v) => ({ v, label: LEAD_STATUS_LABEL_FR[v] }))].map((t) => (
          <button key={t.v} role="tab" aria-selected={status === t.v} onClick={() => setStatus(t.v)} className={`min-h-[44px] shrink-0 rounded-full border px-4 font-semibold ${status === t.v ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 bg-white"}`}>{t.label}</button>
        ))}
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load(1, true, status, q.trim())} />}
      {!error && !loading && leads.length === 0 && <EmptyState icon={<Users />} title="Aucun prospect ici">Quand un visiteur remplira le formulaire ou parlera à l'assistant du site, il apparaîtra ici.</EmptyState>}
      <div className="grid gap-3">
        {leads.map((l) => (
          <div key={l.id} className="card">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><b className="block truncate text-lg">{l.shop_name ?? l.name ?? "Visiteur de l'assistant"}</b>{l.shop_name && l.name && <span className="text-slate-700">{l.name}</span>}</div>
              <Badge tone={tone(l.status)}>{LEAD_STATUS_LABEL_FR[l.status]}</Badge>
            </div>
            <p className="mt-1 text-sm text-slate-600">{[l.activity, l.offer && l.offer !== "unknown" ? l.offer : null, LEAD_SOURCE_LABEL_FR[l.source], fmtDateTime(l.created_at)].filter(Boolean).join(" · ")}</p>
            {l.need && <p className="mt-2 text-slate-800">{l.need}</p>}
            {l.main_problem && <p className="mt-1 text-sm text-slate-700">Problème : {l.main_problem}{l.timeline ? ` · Délai souhaité : ${l.timeline}` : ""}</p>}
            {l.availability && <p className="mt-1 text-sm text-slate-700">Disponibilités : {l.availability}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {l.whatsapp ? <a className="btn-primary btn-sm" href={waHref(l.whatsapp)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> {phoneDisplay(l.whatsapp)}</a> : <span className="text-sm text-slate-500">Pas encore de numéro</span>}
              <label className="ml-auto flex items-center gap-2 text-sm font-medium"><span className="sr-only md:not-sr-only">Statut</span>
                <select className="input min-h-[44px] py-1" value={l.status} onChange={(e) => void changeStatus(l, e.target.value as LeadStatus)}>
                  {LEAD_STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS_LABEL_FR[s]}</option>)}
                </select></label>
            </div>
          </div>
        ))}
      </div>
      {loading && <Spinner />}
      {!loading && hasMore && <button className="btn-secondary mt-4 w-full" onClick={() => void load(page + 1, false, status, q.trim())}>Voir plus de prospects</button>}
    </>
  );
}
