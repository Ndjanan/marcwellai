import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useToast } from "../components/toast";
import { Badge, ConfirmDialog, EmptyState, ErrorBox, PageHeader, Spinner, Toggle } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { CONTENT_KINDS, CONTENT_KIND_LABEL_FR, ITEM_STATUS_LABEL_FR, type ContentKind, type PortfolioItem } from "../lib/shared";
import { useAsync } from "../lib/useAsync";

/** Tout le contenu du site et de l'assistant : une rubrique par onglet. */
export default function ContentPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const kind = (CONTENT_KINDS as readonly string[]).includes(params.get("kind") ?? "") ? (params.get("kind") as ContentKind) : "service";
  const list = useAsync(async () => (await api.getPage<PortfolioItem[]>(`/content?kind=${kind}&limit=200`)).data, [kind]);
  const [toDelete, setToDelete] = useState<PortfolioItem | null>(null);
  const [busy, setBusy] = useState(false);
  const label = CONTENT_KIND_LABEL_FR[kind];

  async function setPublished(i: PortfolioItem, v: boolean) {
    try { await api.patch(`/content/${i.id}`, { is_published: v }); list.reload(); } catch (e) { toast(errorMessage(e), "error"); }
  }
  async function remove() {
    if (!toDelete) return;
    setBusy(true);
    try { await api.del(`/content/${toDelete.id}`); toast(`${label.one} supprimé(e).`); setToDelete(null); list.reload(); } catch (e) { toast(errorMessage(e), "error"); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title="Mon contenu" subtitle="Tout ce que montre votre site et tout ce que sait votre assistant."
        action={<Link className="btn-primary btn-sm shrink-0" to={`/contenu/nouveau?kind=${kind}`}><Plus size={18} /> Ajouter</Link>} />
      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Rubriques">
        {CONTENT_KINDS.map((k) => (
          <button key={k} role="tab" aria-selected={k === kind} onClick={() => setParams({ kind: k })}
            className={`min-h-[44px] shrink-0 rounded-full border px-4 font-semibold ${k === kind ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 bg-white"}`}>{CONTENT_KIND_LABEL_FR[k].many}</button>
        ))}
      </div>
      <p className="mb-3 text-sm text-slate-600">{label.hint}</p>
      {list.loading && <Spinner />}
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {list.data && list.data.length === 0 && <EmptyState title={`Aucun(e) ${label.one.toLowerCase()} pour l'instant`}>Cliquez sur « Ajouter » pour commencer.</EmptyState>}
      <div className="grid gap-3">
        {list.data?.map((i) => (
          <div key={i.id} className={`card ${i.is_published ? "" : "opacity-70"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><b className="block truncate text-lg">{i.title}</b>
                {(i.subtitle || i.category) && <span className="text-slate-700">{i.subtitle ?? i.category}</span>}</div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {i.price_label && <Badge tone="blue">{i.price_label}</Badge>}
                {i.status && <Badge tone={i.status === "live" ? "green" : "orange"}>{ITEM_STATUS_LABEL_FR[i.status]}</Badge>}
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <Toggle checked={i.is_published} onChange={(v) => void setPublished(i, v)} label={`Publier ${i.title}`} />
              <span className="text-sm">{i.is_published ? "Publié" : "Non publié"}</span>
              <Link className="btn-secondary btn-sm ml-auto" to={`/contenu/${i.id}`}><Pencil size={16} /> Modifier</Link>
              <button className="btn-danger btn-sm" onClick={() => setToDelete(i)} aria-label={`Supprimer ${i.title}`}><Trash2 size={16} /></button>
            </div>
          </div>
        ))}
      </div>
      <ConfirmDialog open={!!toDelete} title="Supprimer ce contenu ?" confirmLabel="Oui, supprimer" danger loading={busy} onConfirm={remove} onCancel={() => setToDelete(null)}>« {toDelete?.title} » disparaîtra du site et de l'assistant.</ConfirmDialog>
    </>
  );
}
