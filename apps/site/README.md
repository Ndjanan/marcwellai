# MARC-WELL AI — site

Astro statique, servi par le Worker (voir `docs/MARC_WELL_AI.md`). Pages : Accueil, Services, Solutions et démos, Réalisations, À propos, Contact, FAQ, Conditions, Confidentialité, 404. Les rubriques sans contenu disparaissent du menu.

    npm install
    npm run dev:site      # sans API : site vide (message « en configuration »)
    npm run build:all     # depuis la racine : lit le contenu dans l'API déployée

**Aucun contenu n'est dans le code** : il est lu dans `GET /public/portfolio` au moment de la construction (gérez-le dans le tableau de bord, puis « Publier le site »). Seul le design est dans `src/config/client.ts` (couleurs) et `src/styles/wp.css`.
