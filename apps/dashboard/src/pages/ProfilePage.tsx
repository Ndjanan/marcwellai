import { useEffect, useState, type FormEvent } from "react";
import { useToast } from "../components/toast";
import { Button, ErrorBox, Field, PageHeader, Spinner } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import type { SiteSettings } from "../lib/shared";
import { useAsync } from "../lib/useAsync";

const TEXT: { k: keyof SiteSettings; label: string; hint?: string; area?: boolean; max: number }[] = [
  { k: "brand_name", label: "Nom de la marque", max: 80 }, { k: "owner_name", label: "Votre prénom ou nom d'usage", hint: "L'assistant dit « {nom} vous répond sur WhatsApp ».", max: 80 },
  { k: "headline", label: "Grand titre de l'accueil", max: 200 }, { k: "tagline", label: "Phrase d'accroche", hint: "Affichée aussi par l'assistant à l'accueil.", max: 300 },
  { k: "hero_text", label: "Texte sous le titre", area: true, max: 1000 }, { k: "bio", label: "Votre présentation (parcours, vision)", hint: "Page « À propos » et réponses de l'assistant à « qui êtes-vous ? ».", area: true, max: 4000 },
  { k: "photo_url", label: "Lien de votre photo", hint: "Adresse https:// d'une image déjà en ligne.", max: 500 },
  { k: "whatsapp_number", label: "Numéro WhatsApp professionnel", hint: "Exemple : 6 77 12 34 56 (les boutons du site l'utilisent).", max: 40 }, { k: "phone_display", label: "Numéro affiché (format lisible)", hint: "Exemple : +237 6 77 12 34 56", max: 60 },
  { k: "email", label: "E-mail professionnel", max: 200 }, { k: "city", label: "Ville", max: 120 }, { k: "address", label: "Adresse ou zone d'intervention", max: 200 }, { k: "hours", label: "Horaires de disponibilité", hint: "Ex. : lundi au samedi, 9h à 18h", max: 300 },
  { k: "site_description", label: "Description pour Google (1-2 phrases)", max: 300 }, { k: "cta_title", label: "Titre de l'appel final", max: 160 }, { k: "cta_text", label: "Texte de l'appel final", max: 400 },
  { k: "assistant_greeting", label: "Phrase d'accueil de l'assistant (facultatif)", hint: "Remplace « Bonjour, je suis l'assistant de … ».", max: 300 }
];

export default function ProfilePage() {
  const toast = useToast();
  const data = useAsync(async () => api.get<SiteSettings>("/site-settings"), []);
  const [f, setF] = useState<Record<string, string>>({});
  const [socials, setSocials] = useState("");
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = data.data; if (!d) return;
    setF(Object.fromEntries(TEXT.map((t) => [t.k, (d[t.k] as string | null) ?? ""])));
    setSocials(d.socials.map((s) => `${s.label} | ${s.url}`).join("\n"));
  }, [data.data]);

  async function save(e: FormEvent) {
    e.preventDefault(); setError(null);
    const links = socials.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [label, url] = l.split("|").map((x) => x.trim()); return { label: label ?? "", url: url ?? "" }; });
    if (links.some((l) => !l.label || !l.url)) { setError("Réseaux : une ligne par réseau, au format « LinkedIn | https://… »."); return; }
    const body: Record<string, unknown> = { socials: links };
    for (const t of TEXT) body[t.k] = (f[t.k] ?? "").trim() === "" ? (t.k === "brand_name" || t.k === "owner_name" ? undefined : null) : f[t.k].trim();
    setSaving(true);
    try { await api.put("/site-settings", body as never); toast("Enregistré. Le site se met à jour en quelques minutes si la publication automatique est configurée."); data.reload(); }
    catch (err) { setError(errorMessage(err)); } finally { setSaving(false); }
  }
  async function publish() {
    setPublishing(true);
    try { await api.post("/site/publish"); toast("Publication demandée : le site sera à jour dans quelques minutes."); }
    catch (err) { toast(errorMessage(err), "error"); } finally { setPublishing(false); }
  }

  if (data.loading) return <Spinner />;
  if (data.error) return <ErrorBox message={data.error} onRetry={data.reload} />;
  return (
    <>
      <PageHeader title="Mon profil et mon site" subtitle="Votre identité, vos coordonnées et vos textes d'accueil." />
      <div className="card mb-4">
        <b className="block">Publier le site</b>
        <p className="mb-3 text-sm text-slate-700">L'assistant utilise vos changements tout de suite (en moins d'une minute). Le <b>site</b> est reconstruit automatiquement après chaque enregistrement (si la publication est configurée). Ce bouton permet de relancer à la main.</p>
        <Button type="button" loading={publishing} onClick={() => void publish()}>Publier le site</Button>
      </div>
      <form onSubmit={save} className="card grid gap-4">
        {TEXT.map((t) => (
          <Field key={t.k} label={t.label} hint={t.hint}>{(id, d) => t.area
            ? <textarea id={id} aria-describedby={d} className="input min-h-[110px] py-2" maxLength={t.max} value={f[t.k] ?? ""} onChange={(e) => setF({ ...f, [t.k]: e.target.value })} />
            : <input id={id} aria-describedby={d} className="input" maxLength={t.max} value={f[t.k] ?? ""} onChange={(e) => setF({ ...f, [t.k]: e.target.value })} />}</Field>
        ))}
        <Field label="Vos réseaux et liens" hint="Une ligne par réseau : « LinkedIn | https://… »">{(id, d) => <textarea id={id} aria-describedby={d} className="input min-h-[90px] py-2" value={socials} onChange={(e) => setSocials(e.target.value)} />}</Field>
        {error && <p role="alert" className="font-semibold text-red-700">{error}</p>}
        <Button type="submit" loading={saving}>Enregistrer</Button>
      </form>
    </>
  );
}
