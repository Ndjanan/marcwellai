import { ChevronRight, MessageCircle, TriangleAlert, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { useSummary } from "../components/SummaryContext";
import { Badge, EmptyState, ErrorBox, Spinner } from "../components/ui";
import { api } from "../lib/api";
import { fmtDateTime, fmtDayLong } from "../lib/format";
import { LEAD_STATUS_LABEL_FR } from "../lib/shared";
import type { Lead, LeadsSummary } from "../lib/types";
import { useAsync } from "../lib/useAsync";

function Stat({ to, icon, value, label }: { to: string; icon: React.ReactNode; value: number; label: string }) {
  return (
    <Link to={to} className="card flex flex-col gap-1 hover:-translate-y-1 hover:shadow-soft">
      <span className="mb-1 grid h-10 w-10 place-items-center rounded-full border-[1.5px] border-brand-200 bg-white text-brand-700">{icon}</span>
      <strong className="text-3xl font-extrabold leading-none">{value}</strong>
      <span className="text-sm font-medium text-slate-700">{label}</span>
    </Link>
  );
}

export default function HomePage() {
  const { me } = useAuth();
  const { summary, error, loading, reload } = useSummary();
  const bot = me?.bot;
  const leads = useAsync(async () => ({ summary: await api.get<LeadsSummary>("/leads/summary"), recent: await api.get<Lead[]>("/leads?limit=5") }), []);

  return (
    <>
      {/* Bandeau dégradé bleu : même langage visuel que les bandeaux du site vitrine */}
      <div className="hero-grad relative mb-4 overflow-hidden rounded-[20px] px-6 py-6 text-white">
        <span aria-hidden className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
        <p className="relative text-sm font-bold text-[#A9C3FF]">{fmtDayLong(new Date())}</p>
        <h1 className="relative mt-1 text-3xl font-extrabold leading-tight">Bonjour, {me?.business?.business_name} 👋</h1>
      </div>

      <div className={`mb-4 flex items-center gap-3 rounded-2xl border p-4 ${bot?.is_enabled ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-white"}`}>
        <span className={`h-3 w-3 shrink-0 rounded-full ${bot?.is_enabled ? "bg-emerald-600" : "bg-slate-400"}`} />
        <div className="min-w-0 flex-1"><b>{bot?.is_enabled ? "Votre assistant WhatsApp est actif" : "Votre assistant est en pause"}</b>
          <p className="text-sm text-slate-700">{bot?.is_enabled ? "Il répond à vos clients, même quand vous êtes occupé." : "Il ne répond pas à vos clients pour le moment."}</p></div>
        <Link to="/parametres" className="btn-secondary btn-sm">Gérer</Link>
      </div>

      {loading && !summary && <Spinner />}
      {error && !summary && <ErrorBox message={error} onRetry={reload} />}

      {summary && (
        <>
          {summary.handover_waiting > 0 && (
            <Link to="/conversations" className="mb-4 flex items-center gap-3 rounded-2xl border-2 border-red-300 bg-red-50 p-4 text-red-900">
              <TriangleAlert className="shrink-0" />
              <div className="flex-1"><b className="block">{summary.handover_waiting === 1 ? "1 client attend votre réponse" : `${summary.handover_waiting} clients attendent votre réponse`}</b><span className="text-sm">L'assistant a passé la main. Répondez-leur directement.</span></div>
              <ChevronRight />
            </Link>
          )}

          <div className="mb-5 grid grid-cols-3 gap-3">
            <Stat to="/conversations" icon={<MessageCircle />} value={summary.conversations_today} label="Conversations aujourd'hui" />
            <Stat to="/prospects" icon={<Users />} value={leads.data?.summary.by_status.new ?? 0} label="Nouveaux prospects" />
          </div>

          <section className="mb-5">
            <div className="mb-2 flex items-center justify-between"><h2 className="text-lg font-bold">Derniers prospects</h2><Link to="/prospects" className="inline-flex min-h-[44px] items-center font-semibold text-brand-700">Tout voir</Link></div>
            {leads.data && (
              <p className="mb-2 text-sm text-slate-600">{leads.data.summary.total} prospect(s) · {leads.data.summary.demos} démo(s) envoyée(s) · {leads.data.summary.appointments} rendez-vous demandé(s)</p>
            )}
            {leads.error && <ErrorBox message={leads.error} onRetry={leads.reload} />}
            {!leads.error && leads.data && leads.data.recent.length === 0 ? <EmptyState title="Aucun prospect pour l'instant">Les demandes du formulaire et de l'assistant du site apparaîtront ici.</EmptyState> : (
              <div className="grid gap-2">{(leads.data?.recent ?? []).map((l) => (
                <Link key={l.id} to="/prospects" className="card flex items-center gap-3">
                  <div className="min-w-0 flex-1"><b className="block truncate">{l.shop_name ?? l.name ?? "Visiteur de l'assistant"}</b><span className="text-sm text-slate-600">{l.offer && l.offer !== "unknown" ? `${l.offer} · ` : ""}{fmtDateTime(l.created_at)}</span></div>
                  <Badge tone={l.status === "client" ? "green" : l.status === "lost" ? "gray" : l.status === "new" ? "orange" : "blue"}>{LEAD_STATUS_LABEL_FR[l.status]}</Badge>
                </Link>))}</div>
            )}
          </section>
        </>
      )}
    </>
  );
}
