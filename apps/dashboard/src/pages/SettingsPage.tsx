import { CheckCircle2, XCircle, CircleDashed } from "lucide-react";
import { useEffect, useState } from "react";
import { useSummary } from "../components/SummaryContext";
import { useToast } from "../components/toast";
import { Badge, Button, ErrorBox, PageHeader, Spinner, Toggle } from "../components/ui";
import { useAuth } from "../auth/AuthProvider";
import { api, errorMessage } from "../lib/api";
import { phoneDisplay } from "../lib/format";
import { useAsync } from "../lib/useAsync";
import type { Bot, Business, WhatsappInfo } from "../lib/types";

interface SettingsData { business: Business; bot: Bot | null; whatsapp: WhatsappInfo | null }

export default function SettingsPage() {
  const toast = useToast();
  const { refreshMe, signOut } = useAuth();
  const { reload: reloadSummary } = useSummary();
  const { data, error, loading, reload } = useAsync(() => api.get<SettingsData>("/settings"), []);
  const [toggling, setToggling] = useState(false);
  const [connecting, setConnecting] = useState(false);

  // À l'ouverture (ou au retour de Zernio : ?connected=1) : si WhatsApp n'est pas marqué connecté, on vérifie chez Zernio.
  // Un numéro déjà connecté là-bas est alors relié automatiquement, sans rien faire.
  const waConnected = data?.whatsapp?.connected;
  useEffect(() => {
    if (!data || waConnected) return;
    let alive = true;
    api.get<{ connected: boolean }>("/whatsapp/status").then(async (st) => { if (alive && st.connected) { await refreshMe(); reload(); } }).catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!data, waConnected]);
  // Numéro connecté : on vérifie en douce (au plus 1 fois/heure côté serveur) que Zernio envoie bien les messages à l'assistant.
  useEffect(() => {
    if (waConnected) void api.post("/whatsapp/webhook", {}).catch(() => undefined);
  }, [waConnected]);
  const [repairing, setRepairing] = useState(false);
  async function repairWebhook() {
    setRepairing(true);
    try { await api.post("/whatsapp/webhook", { force: true }); toast("Réception des messages vérifiée et réparée."); }
    catch (err) { toast(errorMessage(err), "error"); } finally { setRepairing(false); }
  }
  type DiagStep = { id: string; label: string; ok: boolean | null; detail: string; fix?: string };
  const [diag, setDiag] = useState<DiagStep[] | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  async function runDiag() {
    setDiagLoading(true);
    try { setDiag((await api.get<{ steps: DiagStep[] }>("/whatsapp/diagnostic")).steps); }
    catch (err) { toast(errorMessage(err), "error"); } finally { setDiagLoading(false); }
  }
  async function toggleBot(enabled: boolean) {
    setToggling(true);
    try { await api.patch("/bot/enabled", { enabled }); toast(enabled ? "Votre assistant est activé." : "Votre assistant est en pause."); await refreshMe(); reload(); reloadSummary(); }
    catch (err) { toast(errorMessage(err), "error"); } finally { setToggling(false); }
  }

  async function connect() {
    setConnecting(true);
    try {
      const r = await api.post<{ url: string | null; connected?: boolean }>("/whatsapp/connect");
      if (r.connected || !r.url) { toast("Votre numéro WhatsApp est relié."); await refreshMe(); reload(); setConnecting(false); return; }
      window.location.assign(r.url);
    } catch (err) { toast(errorMessage(err), "error"); setConnecting(false); }
  }

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Impossible de charger vos paramètres."} onRetry={reload} />;
  const bot = data.bot; const wa = data.whatsapp;

  return (
    <>
      <PageHeader title="Paramètres" subtitle="Votre assistant WhatsApp et votre numéro." />

      <section className="card mb-4 flex items-center gap-3">
        <div className="min-w-0 flex-1"><b className="block text-lg">Mon assistant WhatsApp</b><span className="text-slate-700">{bot?.is_enabled ? "Actif : il répond à vos clients." : "En pause : il ne répond pas."}</span></div>
        <Toggle checked={!!bot?.is_enabled} onChange={toggleBot} disabled={toggling || !bot} label="Activer mon assistant" />
      </section>

      <section className="card mb-4 space-y-2">
        <div className="flex items-center justify-between gap-2"><b className="text-lg">WhatsApp</b>{wa?.connected ? <Badge tone="green">Connecté</Badge> : <Badge tone="orange">Non connecté</Badge>}</div>
        {wa?.connected ? <p>Numéro connecté : <b>{phoneDisplay(wa.phone_number)}</b></p> : <p className="text-slate-700">Connectez le numéro WhatsApp Business de votre commerce pour que l'assistant puisse répondre.</p>}
        <Button className={wa?.connected ? "btn-secondary w-full" : "btn-primary w-full"} loading={connecting} onClick={connect}>{wa?.connected ? "Reconnecter mon numéro" : "Connecter mon WhatsApp"}</Button>
        {wa?.connected && <Button className="btn-ghost btn-sm w-full" loading={repairing} onClick={repairWebhook}>L'assistant ne répond pas ? Réparer la réception des messages</Button>}
        {wa?.connected && <Button className="btn-secondary btn-sm w-full" loading={diagLoading} onClick={runDiag}>Faire le diagnostic de mon assistant</Button>}
        {diag && (
          <ul className="grid gap-2" aria-label="Résultat du diagnostic">
            {diag.map((st) => (
              <li key={st.id} className={`rounded-xl border p-3 ${st.ok === false ? "border-red-200 bg-red-50" : st.ok ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
                <div className="flex items-start gap-2">
                  {st.ok === false ? <XCircle className="mt-0.5 shrink-0 text-red-600" size={20} /> : st.ok ? <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-600" size={20} /> : <CircleDashed className="mt-0.5 shrink-0 text-slate-500" size={20} />}
                  <div className="min-w-0"><b className="block">{st.label}</b><span className="text-sm text-slate-700">{st.detail}</span>{st.fix && <span className="mt-1 block text-sm font-semibold text-slate-900">→ {st.fix}</span>}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6 grid gap-2"><button className="btn-secondary" onClick={signOut}>Me déconnecter</button></section>
    </>
  );
}
