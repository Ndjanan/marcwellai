import { Suspense } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthProvider";
import LoginPage from "./auth/LoginPage";
import Layout from "./components/Layout";
import { ToastProvider } from "./components/toast";
import { ErrorBox, Spinner } from "./components/ui";
import { isSupabaseConfigured } from "./lib/supabase";
import ConversationThreadPage from "./pages/ConversationThreadPage";
import ConversationsPage from "./pages/ConversationsPage";
import FaqPage from "./pages/FaqPage";
import HomePage from "./pages/HomePage";
import MorePage from "./pages/MorePage";
import ContentFormPage from "./pages/ContentFormPage";
import ContentPage from "./pages/ContentPage";
import LeadsPage from "./pages/LeadsPage";
import ProfilePage from "./pages/ProfilePage";
import SettingsPage from "./pages/SettingsPage";


function ConfigMissing() {
  return (
    <main className="mx-auto max-w-lg p-6">
      <h1 className="text-2xl font-extrabold">Configuration manquante</h1>
      <p className="mt-2">Renseignez <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_ANON_KEY</code> dans <code>apps/dashboard/.env</code> (voir <code>.env.example</code>), puis relancez.</p>
    </main>
  );
}

/** Barrière : connexion obligatoire. */
function RequireAuth() {
  const { session, loading, me, meError, refreshMe } = useAuth();
  if (loading) return <Spinner />;
  if (!session) return <Navigate to="/connexion" replace />;
  if (meError && !me) return <div className="mx-auto max-w-md p-5"><ErrorBox message={meError} onRetry={() => void refreshMe()} /></div>;
  if (!me) return <Spinner label="Ouverture de votre espace…" />;
  return <Outlet />;
}

function RequireBusiness() {
  const { me, signOut } = useAuth();
  if (me?.business) return <Outlet />;
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-2xl font-extrabold">Compte non relié</h1>
      <p className="mt-2">Ce compte n'est pas relié à MARC-WELL AI. Connectez-vous avec l'adresse e-mail du propriétaire.</p>
      <button className="btn-secondary mt-4" onClick={signOut}>Me déconnecter</button>
    </main>
  );
}

export default function App() {
  if (!isSupabaseConfigured) return <ConfigMissing />;
  return (
    <AuthProvider>
      <ToastProvider>
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route path="/connexion" element={<LoginPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<RequireBusiness />}>
                <Route element={<Layout />}>
                  <Route index element={<HomePage />} />
                  <Route path="faq" element={<FaqPage />} />
                  <Route path="prospects" element={<LeadsPage />} />
                  <Route path="contenu" element={<ContentPage />} />
                  <Route path="contenu/nouveau" element={<ContentFormPage />} />
                  <Route path="contenu/:id" element={<ContentFormPage />} />
                  <Route path="profil" element={<ProfilePage />} />
                  <Route path="conversations" element={<ConversationsPage />} />
                  <Route path="conversations/:id" element={<ConversationThreadPage />} />
                  <Route path="parametres" element={<SettingsPage />} />
                  <Route path="plus" element={<MorePage />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ToastProvider>
    </AuthProvider>
  );
}
