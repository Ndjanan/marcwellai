# MARC-WELL AI — guide du projet

Portfolio professionnel de **Marc-Well** : sa présentation, ses services, ses solutions (SaaS) et démos, ses réalisations, ses compétences. Le même contenu alimente le site **et** l'assistant qui répond aux prospects (sur le site et sur le numéro WhatsApp business).

## 1. Principe : rien n'est écrit dans le code
Tout se gère dans le tableau de bord (`/admin`) :

| Menu | Ce que vous y gérez |
|---|---|
| **Mon profil et mon site** | marque, prénom, titre d'accueil, accroche, présentation (bio), photo, numéro WhatsApp, e-mail, ville, horaires, réseaux, textes de l'appel final, phrase d'accueil de l'assistant. Bouton **Publier le site**. |
| **Contenu → Services** | nom, prix affiché (texte libre : « 15 000 FCFA », « Sur devis »), inclus, limites, délai |
| **Contenu → Solutions** | vos SaaS et outils : description, statut (en ligne, bêta, prototype…), pour qui, client, lien, capture |
| **Contenu → Démos** | lien de démo, secteur et mots-clés, rattachée à une solution : l'assistant envoie la bonne démo selon l'activité du prospect |
| **Contenu → Réalisations** | projets livrés : client, problème, solution, résultat réel |
| **Contenu → Compétences** | outils et savoir-faire, rangés par catégorie |
| **Contenu → Témoignages** | vrais avis uniquement |
| **FAQ** | questions/réponses : utilisées par l'assistant et par la page FAQ du site |
| **Prospects** | personnes venues par le formulaire, l'assistant du site ou WhatsApp (statuts, export CSV) |
| **Messages** | conversations WhatsApp ; vous répondez et rendez la main au bot |

**Ce qui est encore dans le code** (comportement, pas contenu) : les phrases de l'assistant (« Voici les services : … », « Quel est votre nom ? »…), l'enchaînement démo → rendez-vous → transmission, et le design (couleurs, `apps/site/src/styles/wp.css`).

## 2. Comment l'assistant décide
`apps/api/src/assistant/engine.ts` : règles, **sans IA générative**. À chaque message il lit vos données (cache de 60 s) :
- **Services et prix** : uniquement ceux publiés, avec le prix écrit tel quel (vide → « prix sur demande »). Il ne calcule et n'invente jamais un prix.
- **Une question sur un service précis** : fiche du service ; une précision (« agenda Google inclus ? ») est lue dans ses « inclus/limites ».
- **Qui êtes-vous, compétences, solutions, réalisations, horaires, contact** : lus dans vos réglages et contenus ; si l'information n'existe pas il le dit et propose de vous transmettre la question.
- **Démo** : 3 questions (entreprise, activité, besoin, délai), puis la démo dont le secteur/mots-clés correspondent ; sinon la liste des démos ; sinon il dit qu'aucune démo n'est publiée.
- **Rendez-vous de 15 min, négociation/devis/paiement** : prospect enregistré, vous êtes alerté ; sur WhatsApp le bot se met en pause pour que vous répondiez.
- Il ne demande jamais de données bancaires et termine chaque réponse par une question.

## 3. Mise en ligne
1. **Supabase** : exécuter `supabase/migrations/0001…0999` dans l'ordre (dont `0500_leads.sql` et `0510_portfolio.sql`), puis `select public.provision_business('marc-well-ai','MARC-WELL AI','<votre e-mail>','services','+237…','Yaoundé');` → copier l'UUID.
2. **Cloudflare** : KV `marc-well-ai-cache`, files `marc-well-ai-incoming` et `marc-well-ai-incoming-dlq`.
3. `wrangler.toml` : BUSINESS_ID, SUPABASE_URL, SUPABASE_ANON_KEY, KV, `REPLACE_SUBDOMAIN`.
4. Secrets : `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY`, `ZERNIO_API_KEY`, `ZERNIO_WEBHOOK_SECRET` (et, plus tard, `DEPLOY_HOOK_URL`).
5. `npm run deploy` (premier déploiement : le site est vide, c'est normal).
6. `/admin` → connexion avec l'e-mail propriétaire → **Mon profil et mon site** (numéro WhatsApp, présentation…) → **Contenu** → **Paramètres → Connecter mon WhatsApp** → activer l'assistant.
7. Relancer `npm run deploy` : le site se construit avec votre contenu.

**Publier le site en un clic** : Cloudflare → votre Worker → Settings → Builds : connecter le dépôt Git (commande de build `npm run build:all`), créer un **Deploy hook**, puis `npx wrangler secret put DEPLOY_HOOK_URL`. Le bouton « Publier le site » du tableau de bord déclenchera alors la reconstruction. Sans cela : `npm run deploy` depuis votre ordinateur.

## 4. Scénario de test
1. Remplir le profil, créer 2 services (un avec prix, un « sur devis »), 1 solution, 1 démo avec mots-clés, 1 compétence → *Publier*.
2. Site : les pages Services, Solutions et démos, Réalisations apparaissent seulement si elles ont du contenu ; les boutons WhatsApp n'apparaissent qu'avec un numéro.
3. Assistant du site puis WhatsApp : « prix » (vos services et vos prix exacts), « démo » → (activité) → démo choisie selon vos mots-clés, « qui êtes-vous ? » (votre bio), « horaires », une question de votre FAQ, « je veux négocier » (transmission).
4. Modifier un prix dans le tableau de bord → l'assistant donne le nouveau prix en moins d'une minute.
5. Prospects : statuts, export CSV. Messages : répondre, rendre la main.
6. STOP / START sur WhatsApp ; vocal ou photo → « écrivez-moi votre message ».

## 5. À valider avant mise en ligne
- [ ] Contenu réel : présentation, services, prix, solutions, démos, réalisations (avec chiffres **réels** seulement), témoignages vrais.
- [ ] Photo et captures : **liens https d'images déjà en ligne** (le téléversement direct depuis le tableau de bord n'est pas encore fait).
- [ ] Conditions et confidentialité : projets à faire valider ; durée de conservation des prospects à décider (aucune suppression automatique).
- [ ] Le site est **statique** : toute modification doit être suivie de « Publier le site » (l'assistant, lui, est à jour tout de suite).
- [ ] Hors fenêtre de 24 h WhatsApp : aucun texte libre n'est envoyé (règle Meta) ; pas de modèle approuvé prévu.

## 6. Limites connues (honnêtes)
- Le site (Astro) et le tableau de bord (React) **n'ont pas pu être compilés ni testés dans un navigateur** là où ce projet a été écrit (pas d'accès réseau) : lancer `npm install && npm run build && npm test` avant de déployer. Exécutés avec succès : assistant (19 cas), bot WhatsApp (15), actions (4), file d'attente (11). Les tests de l'API (contenu, public, rôles…) sont écrits mais n'ont pas pu être exécutés ; l'API et le tableau de bord sont vérifiés par le compilateur TypeScript (références, imports).
- Rien n'est testé contre de vrais services (Supabase, Zernio, Cloudflare).
- L'assistant suit des règles : pour mieux répondre, enrichir vos services (inclus/limites), votre FAQ et vos mots-clés.
- Tables inutilisées en base (migrations anciennes) : catalogue, commandes, rendez-vous, journaux d'IA, abonnements.
