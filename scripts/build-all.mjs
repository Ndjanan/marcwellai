#!/usr/bin/env node
/**
 * Construit TOUT ce que sert le Worker dans .build/public :
 *   /        site vitrine (Astro ; le contenu est lu dans l'API du Worker (tableau de bord) ; au 1er déploiement le site est vide)
 *   /admin/  tableau de bord (React)
 *
 *   npm run build:all
 *
 * Lit wrangler.toml (racine) : SUPABASE_URL, SUPABASE_ANON_KEY (clé PUBLIQUE), CORS_ORIGIN (1re = adresse du site), SITE_URL.
 * Aucun secret n'est lu ici.
 */
import { readFileSync, mkdirSync, rmSync, cpSync, appendFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const tomlVar = (toml, k) => (toml.match(new RegExp(`^${k}\\s*=\\s*"([^"]*)"`, 'm')) ?? [])[1];

/** Vérifie la configuration ; renvoie les valeurs utiles au build. */
export function readConfig(toml) {
  const f = 'wrangler.toml';
  const missing = ['BUSINESS_ID', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SITE_URL'].filter((k) => !tomlVar(toml, k) || /REPLACE/.test(tomlVar(toml, k)));
  if (missing.length) throw new Error(`${f} : à renseigner : ${missing.join(', ')}.`);
  if (/REPLACE_WITH_KV_ID/.test(toml)) throw new Error(`${f} : l'identifiant KV n'est pas renseigné (REPLACE_WITH_KV_ID).`);
  const siteUrl = ((tomlVar(toml, 'CORS_ORIGIN') ?? '').split(',')[0] || '').trim().replace(/\/+$/, '');
  if (!siteUrl) throw new Error(`${f} : CORS_ORIGIN (1re URL = le site) manquant.`);
  return { siteUrl, supabaseUrl: tomlVar(toml, 'SUPABASE_URL'), anonKey: tomlVar(toml, 'SUPABASE_ANON_KEY'), brand: tomlVar(toml, 'BRAND_NAME') };
}

const sh = (cmd, args, cwd, env) => {
  const r = spawnSync(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error(`Échec : ${cmd} ${args.join(' ')}`);
};

async function apiAnswers(url) {
  try { const r = await fetch(`${url}/health`, { signal: AbortSignal.timeout(8000) }); const j = await r.json().catch(() => ({})); return r.ok && j.ok === true; } catch { return false; }
}

async function main() {
  const cfg = readConfig(readFileSync(join(ROOT, 'wrangler.toml'), 'utf8'));
  const out = join(ROOT, '.build', 'public');
  rmSync(join(ROOT, '.build'), { recursive: true, force: true }); mkdirSync(out, { recursive: true });

  // 1. Site. Au tout premier déploiement l'API n'existe pas encore : le site est alors vide ; relancez le build après avoir rempli le tableau de bord.
  const live = await apiAnswers(cfg.siteUrl);
  console.log(live ? `▶ Site : contenu lu depuis ${cfg.siteUrl}` : `▶ Site : API injoignable (${cfg.siteUrl}/health) → site vide. Remplissez le tableau de bord puis relancez le build.`);
  sh('npm', ['run', 'build'], join(ROOT, 'apps/site'), { SITE_URL: cfg.siteUrl, PUBLIC_API_URL: live ? cfg.siteUrl : '' });
  cpSync(join(ROOT, 'apps/site/dist'), out, { recursive: true });

  // 2. Tableau de bord sous /admin/ (même origine que l'API : pas de CORS, VITE_API_URL vide)
  console.log('▶ Tableau de bord');
  sh('npm', ['run', 'build'], join(ROOT, 'apps/dashboard'), {
    DASHBOARD_BASE: '/admin/', VITE_API_URL: '', VITE_SUPABASE_URL: cfg.supabaseUrl, VITE_SUPABASE_ANON_KEY: cfg.anonKey, ...(cfg.brand ? { VITE_BRAND_NAME: cfg.brand } : {})
  });
  const admin = join(out, 'admin');
  cpSync(join(ROOT, 'apps/dashboard/dist'), admin, { recursive: true });
  // _headers / _redirects ne sont lus qu'à la racine : on retire ceux du tableau de bord et on ajoute son cache.
  rmSync(join(admin, '_headers'), { force: true }); rmSync(join(admin, '_redirects'), { force: true });
  const headers = join(out, '_headers');
  appendFileSync(headers, `${existsSync(headers) ? '\n' : ''}/admin/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/admin/*\n  X-Frame-Options: DENY\n`);
  console.log('✔ Prêt dans .build/public (site + /admin/). Déployez avec : npx wrangler deploy');
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(`✘ ${e.message}`); process.exit(1); });
