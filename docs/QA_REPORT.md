# Rapport QA

**Date** : 2026-12-07 · **Machine** : macOS (Darwin 27.2), Node.js 22, Playwright 1.65.2 avec Google Chrome
(desktop 1280 px + émulation Pixel 7). **Environnement** : local uniquement. Rien n'est déployé.

## Commandes et résultats réels

| Commande | Résultat |
|---|---|
| `npm run lint` | ✓ 0 erreur |
| `npm run content:validate` | ✓ 3 modèles gratuits, 17 premium valides |
| `npm run build` | ✓ 40 pages générées |
| `npm test` (unitaires) | ✓ 11/11 |
| `npm run test:integration` | ✓ 47/47 (43 API + base, 4 worker Apps Script) |
| `npm run check:public` | ✓ aucune source premium, fichier privé, secret, source map ou adresse e-mail publiés |
| `npm run check:links` | ✓ 40 pages : liens internes, ressources et SEO de base |
| `npm run test:e2e` | ✓ 8/8 (4 scénarios × desktop + mobile) |
| `npm run launch:check` | ✗ 18 bloquants (attendu : identité légale, URL de production, pages légales à valider) |

## Ce qui est réellement testé

Les tests d'intégration exécutent **le vrai code de l'API** (`handler.js`) contre **les vraies migrations SQL**
(Postgres embarqué PGlite), avec un faux Mollie qui renvoie les mêmes formes de réponse que l'API Mollie v2.

- **Garde-fous** : vente fermée par défaut ; clé `live_` refusée sans `ALLOW_LIVE_PAYMENTS` ; CORS limité.
- **Checkout** : prix lu dans le catalogue serveur (un prix envoyé par le navigateur est ignoré) ; produits non
  vendables refusés ; arriver sur la page de succès ne crée **aucune** licence ; panne Mollie gérée ; limitation de débit.
- **Paiement → licence** : un webhook « payé » crée exactement une licence et un e-mail, même répété ; le code n'est
  jamais en clair en base et la copie chiffrée est effacée après envoi ; la feuille ne reçoit jamais le code.
- **Ne débloquent rien** : statuts failed, canceled, expired, pending, open ; webhooks forgés ; montant différent ;
  paiement live interdit ; Mollie injoignable (→ 503, Mollie réessaie).
- **Remboursement total et contestation** : licence révoquée immédiatement ; un webhook tardif ne la rétablit pas.
- **Activation** : mauvais code / bon code avec autre e-mail → même message ; saisie approximative acceptée
  (minuscules, espaces, O/0) ; force brute limitée par e-mail quelle que soit l'IP ; 5 appareils maximum.
- **Récupération** : même réponse que l'adresse existe ou non ; lien à usage unique ; limité.
- **Rétractation** : sans « accès immédiat », le pack s'ouvre après 14 jours.
- **File d'envoi** : réessais avec délais croissants, abandon signalé après 10 essais, quota Gmail = report sans perte,
  reprise après plantage du worker.
- **Outils propriétaire** : requêtes non signées, mal signées, rejouées ou périmées refusées ; licence offerte,
  nouveau code (l'ancien cesse de marcher), révocation, recherche, code promo à usage limité.
- **Base verrouillée** : les rôles `anon`/`authenticated` ne peuvent ni lire les tables ni appeler les fonctions.
- **Worker Apps Script** (vrai `Code.js` dans un bac à sable) : signature acceptée par l'API, rejeu refusé,
  e-mail « Ton pack FADEKIT est prêt ! » envoyé, lignes de feuille écrites, aucun code dans la feuille, formules valides.

**Navigateur (Playwright, desktop + mobile)** : modèles gratuits utilisables sans code et premium verrouillés ;
achat complet (checkout → page Mollie simulée → « Paiement confirmé » → e-mail reçu dans la boîte locale →
activation → bibliothèque → téléchargement → modèle premium ouvert dans le Studio) ; paiement annulé ne débloque
rien ; page d'activation sans défilement horizontal.

**Vérifications manuelles** (navigateur intégré, simulateur local) : code erroné refusé avec message clair ; lien de
récupération retiré de l'adresse après usage ; URL de fichier signée modifiée → 403 ; modèle premium sans session →
403 ; aucun code dans `localStorage`/`sessionStorage` ; animation de succès et redirection vers la bibliothèque.

## Limites (non testé)
- **Aucun test contre les vrais services** Mollie, Supabase, Netlify et Google : comptes non créés (actions du
  propriétaire). Le faux Mollie suit la documentation officielle mais ne remplace pas un test réel en mode test
  (docs/OWNER_SETUP.md étape 6).
- Le runtime Deno de Supabase n'est pas exécuté localement : le handler est testé sous Node (API Web standard
  `Request`/`Response`/`crypto.subtle` identiques) ; `index.js` (adaptateurs REST/Storage) n'est vérifié qu'au déploiement.
- Safari réel et Firefox non testés (Chrome + émulation mobile Chromium uniquement).
- Envoi Gmail réel et rendu des e-mails dans les clients mail non testés.
- Lighthouse non mesuré dans cette session.
