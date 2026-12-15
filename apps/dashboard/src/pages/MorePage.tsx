import { ChevronRight, CircleHelp, LogOut, Settings, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { PageHeader } from "../components/ui";

export default function MorePage() {
  const { me, signOut } = useAuth();
  const items = [
    { to: "/profil", label: "Mon profil et mon site", icon: UserRound },
    { to: "/faq", label: "Questions fréquentes (FAQ)", icon: CircleHelp },
    { to: "/parametres", label: "Paramètres de mon assistant WhatsApp", icon: Settings }
  ];
  return (
    <>
      <PageHeader title="Plus" subtitle={me?.business?.business_name} />
      <div className="grid gap-2">
        {items.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className="card flex min-h-[60px] items-center gap-3 font-semibold"><Icon className="text-brand-700" size={22} />{label}<ChevronRight className="ml-auto text-slate-400" size={20} /></Link>
        ))}
        <button onClick={signOut} className="btn-secondary mt-3"><LogOut size={18} /> Me déconnecter</button>
      </div>
    </>
  );
}
