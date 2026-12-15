# Dépannage (un client à la fois)

Où regarder : `npx wrangler tail` (journaux du Worker), tableau de bord Cloudflare (file et DLQ), Supabase → Logs.

**Le bot ne répond plus**
1. Tableau de bord du client : l'assistant est-il activé (interrupteur) ? WhatsApp est-il connecté ?
2. `wrangler tail` : le webhook arrive-t-il ? Une erreur de signature (`invalid_signature`) = le secret du Worker ne correspond pas à celui saisi chez Zernio.
3. File saturée ou messages en DLQ : corriger la cause puis rejouer depuis le tableau de bord Cloudflare.

**Les réponses sont génériques / « menu simple »** : le modèle de langage est indisponible ou son quota est épuisé (repli automatique voulu). Vérifier la clé et le quota du fournisseur ; la table `ai_provider_status` indique la dernière erreur.

**Un client ne voit pas ses données** : vérifier qu'il s'est connecté avec l'e-mail donné à `--owner-email` (rattachement automatique à la première connexion) ; sinon ajouter le rôle à la main dans `business_users`.

**Le site n'affiche pas une nouvelle FAQ** : le site est statique ; relancer `npm run deploy` (reconstruit le site et le déploie).

**Message refusé hors fenêtre de 24 h** : utiliser un modèle approuvé.

**Une migration a échoué** : ne jamais modifier une migration déjà appliquée ; en écrire une nouvelle (additive).
