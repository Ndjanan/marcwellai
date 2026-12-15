import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useToast } from "../components/toast";
import { Button, ErrorBox, Field, PageHeader, Spinner, Toggle } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { CONTENT_KINDS, CONTENT_KIND_LABEL_FR, ITEM_STATUSES, ITEM_STATUS_LABEL_FR, type ContentKind, type PortfolioItem } from "../lib/shared";
import { useAsync } from "../lib/useAsync";

type FieldKey = "subtitle" | "description" | "category" | "price_label" | "status" | "client_name" | "audience" | "features" | "limits" | "problem" | "solution" | "result" | "delay" | "url" | "demo_url" | "image_url" | "parent_id" | "keywords";
type Kind = "text" | "area" | "list" | "url" | "status" | "parent";
const META: Record<FieldKey, { label: string; hint?: string; kind: Kind }> = {
  subtitle: { label: "Phrase courte", hint: "Une ligne qui résume (affichée sous le titre).", kind: "text" },
  description: { label: "Description", kind: "area" },
  category: { label: "Catégorie", kind: "text" },
  price_label: { label: "Prix affiché", hint: "Écrit tel quel : « 15 000 FCFA », « À partir de 50 000 FCFA », « Sur devis ». Laissez vide si pas de prix : l'assistant dira « prix sur demande ».", kind: "text" },
  status: { label: "Statut", kind: "status" },
  client_name: { label: "Client", hint: "Pour qui ? Laissez vide si c'est votre propre solution.", kind: "text" },
  audience: { label: "Pour qui ?", kind: "text" },
  features: { label: "Ce qui est inclus", hint: "Une ligne par élément.", kind: "list" },
  limits: { label: "Limites (ce qui n'est pas inclus)", hint: "Une ligne par élément. L'assistant s'en sert pour répondre honnêtement.", kind: "list" },
  problem: { label: "Le problème", kind: "area" }, solution: { label: "La solution", kind: "area" }, result: { label: "Le résultat", hint: "Seulement des résultats réels.", kind: "area" },
  delay: { label: "Délai", hint: "Écrit tel quel. Laissez vide si vous préférez ne pas en annoncer.", kind: "text" },
  url: { label: "Lien du site ou du produit", hint: "Doit commencer par https://", kind: "url" },
  demo_url: { label: "Lien de la démo", hint: "Doit commencer par https://", kind: "url" },
  image_url: { label: "Lien d'une image (capture d'écran)", hint: "Adresse https:// d'une image déjà en ligne.", kind: "url" },
  parent_id: { label: "Solution concernée", kind: "parent" },
  keywords: { label: "Mots-clés pour l'assistant", hint: "Séparés par des virgules : secteurs ou synonymes (ex. immobilier, agence, location). L'assistant choisit la bonne démo avec eux.", kind: "text" }
};
const FIELDS: Record<ContentKind, FieldKey[]> = {
  service: ["subtitle", "description", "price_label", "features", "limits", "delay", "keywords"],
  solution: ["subtitle", "description", "status", "audience", "client_name", "features", "url", "image_url", "keywords"],
  demo: ["subtitle", "category", "parent_id", "demo_url", "keywords"],
  project: ["subtitle", "client_name", "category", "problem", "solution", "result", "url", "demo_url", "image_url", "keywords"],
  skill: ["category"],
  testimonial: ["description", "category"]
};
const OVERRIDE: Partial<Record<ContentKind, Partial<Record<"title" | FieldKey, string>>>> = {
  service: { title: "Nom du service" }, solution: { title: "Nom de la solution" }, demo: { title: "Nom de la démo", category: "Secteur concerné" },
  project: { title: "Nom du projet", category: "Secteur" }, skill: { title: "Compétence ou outil", category: "Catégorie (ex. Web, IA, Vidéo)" },
  testimonial: { title: "Nom de l'auteur", description: "Son témoignage", category: "Sa fonction ou son entreprise" }
};

const toLines = (a: string[]) => a.join("\n");
const fromLines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30);
const fromCsv = (s: string) => [...new Set(s.split(/[,;]/).map((x) => x.trim()).filter(Boolean))].slice(0, 30);

export default function ContentFormPage() {
  const toast = useToast();
  const nav = useNavigate();
  const { id } = useParams();
  const [params] = useSearchParams();
  const existing = useAsync(async () => (id ? await api.get<PortfolioItem>(`/content/${id}`) : null), [id]);
  const solutions = useAsync(async () => (await api.getPage<PortfolioItem[]>("/content?kind=solution&limit=200")).data, []);
  const [kind, setKind] = useState<ContentKind>("service");
  const [f, setF] = useState<Record<string, string>>({ title: "", sort_order: "100" });
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const k = params.get("kind");
    if (!id && k && (CONTENT_KINDS as readonly string[]).includes(k)) setKind(k as ContentKind);
  }, [id, params]);
  useEffect(() => {
    const i = existing.data;
    if (!i) return;
    setKind(i.kind); setPublished(i.is_published);
    setF({
      title: i.title, sort_order: String(i.sort_order), subtitle: i.subtitle ?? "", description: i.description ?? "", category: i.category ?? "", price_label: i.price_label ?? "",
      status: i.status ?? "", client_name: i.client_name ?? "", audience: i.audience ?? "", features: toLines(i.features), limits: toLines(i.limits),
      problem: i.problem ?? "", solution: i.solution ?? "", result: i.result ?? "", delay: i.delay ?? "", url: i.url ?? "", demo_url: i.demo_url ?? "", image_url: i.image_url ?? "",
      parent_id: i.parent_id ?? "", keywords: i.keywords.join(", ")
    });
  }, [existing.data]);

  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const over = OVERRIDE[kind] ?? {};

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!f.title.trim()) { setError(`Écrivez le nom (${over.title ?? "titre"}).`); return; }
    const body: Record<string, unknown> = { title: f.title.trim(), sort_order: Number.parseInt(f.sort_order, 10) || 100, is_published: published };
    for (const k of FIELDS[kind]) {
      const v = (f[k] ?? "").trim();
      body[k] = k === "features" || k === "limits" ? fromLines(f[k] ?? "") : k === "keywords" ? fromCsv(f[k] ?? "") : v === "" ? null : v;
    }
    setSaving(true);
    try {
      if (id) await api.patch(`/content/${id}`, body as never);
      else await api.post("/content", { kind, ...body } as never);
      toast("Enregistré.");
      nav(`/contenu?kind=${kind}`);
    } catch (err) { setError(errorMessage(err)); } finally { setSaving(false); }
  }

  if (id && existing.loading) return <Spinner />;
  if (id && existing.error) return <ErrorBox message={existing.error} onRetry={existing.reload} />;
  const label = CONTENT_KIND_LABEL_FR[kind];

  return (
    <>
      <PageHeader title={id ? `Modifier : ${label.one}` : `Ajouter : ${label.one}`} subtitle={label.hint} />
      <form onSubmit={save} className="card grid gap-4">
        {!id && (
          <Field label="Rubrique">{(fid) => (
            <select id={fid} className="input" value={kind} onChange={(e) => setKind(e.target.value as ContentKind)}>{CONTENT_KINDS.map((k) => <option key={k} value={k}>{CONTENT_KIND_LABEL_FR[k].one}</option>)}</select>)}</Field>
        )}
        <Field label={over.title ?? "Titre"}>{(fid, d) => <input id={fid} aria-describedby={d} className="input" maxLength={160} value={f.title} onChange={(e) => set("title", e.target.value)} />}</Field>
        {FIELDS[kind].map((k) => {
          const m = META[k];
          const lab = over[k] ?? m.label;
          return (
            <Field key={k} label={lab} hint={m.hint}>{(fid, d) => {
              if (m.kind === "area") return <textarea id={fid} aria-describedby={d} className="input min-h-[110px] py-2" value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} />;
              if (m.kind === "list") return <textarea id={fid} aria-describedby={d} className="input min-h-[110px] py-2" value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} />;
              if (m.kind === "status") return <select id={fid} aria-describedby={d} className="input" value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)}><option value="">Non précisé</option>{ITEM_STATUSES.map((s) => <option key={s} value={s}>{ITEM_STATUS_LABEL_FR[s]}</option>)}</select>;
              if (m.kind === "parent") return <select id={fid} aria-describedby={d} className="input" value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)}><option value="">Aucune</option>{solutions.data?.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>;
              return <input id={fid} aria-describedby={d} className="input" inputMode={m.kind === "url" ? "url" : undefined} maxLength={500} value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} />;
            }}</Field>
          );
        })}
        <Field label="Ordre d'affichage" hint="Les petits numéros apparaissent en premier.">{(fid, d) => <input id={fid} aria-describedby={d} className="input" inputMode="numeric" value={f.sort_order} onChange={(e) => set("sort_order", e.target.value.replace(/\D/g, ""))} />}</Field>
        <div className="flex items-center gap-2"><Toggle checked={published} onChange={setPublished} label="Publié" /><span>{published ? "Publié (visible sur le site et pour l'assistant)" : "Non publié (caché)"}</span></div>
        {error && <p role="alert" className="font-semibold text-red-700">{error}</p>}
        <div className="grid gap-2"><Button type="submit" loading={saving}>Enregistrer</Button><Link className="btn-secondary text-center" to={`/contenu?kind=${kind}`}>Annuler</Link></div>
      </form>
    </>
  );
}
