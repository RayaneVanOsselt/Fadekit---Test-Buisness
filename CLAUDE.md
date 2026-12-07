# FADEKIT — règles durables du projet

Lis ce fichier, puis `docs/STATUS.md` (état exact) avant toute modification.

## Produit
Studio visuel bilingue (FR principal, EN) pour barbiers : site statique + Studio canvas (exports PNG)
+ packs numériques payants débloqués par **code d'activation**. Marché de lancement : Belgique.

## Pile technique (décidée le 2026-12-07, voir docs/DECISIONS.md)
- Site : HTML/CSS/JS vanilla, build Nunjucks (`scripts/build.mjs`) → `dist/`, hébergé sur **Netlify Free**.
- API : **une** Supabase Edge Function en JavaScript (`supabase/functions/api/`), logique pure dans `handler.js`.
- Base : **Supabase Postgres** (`supabase/migrations/`), RLS partout, fonctions `fk_*` réservées à `service_role`.
- Paiement : **Mollie** (Bancontact, cartes), page de paiement hébergée par Mollie.
- E-mails + pilotage : **Google Apps Script** lié à la feuille « FADEKIT — Pilotage » (`integrations/apps-script/`).
- **Stripe et Cloudflare sont abandonnés** : n'en réintroduis aucun (ni code, ni doc, ni dépendance).

## Règles non négociables
1. Aucun abonnement payant, aucun dépassement facturable, aucune carte ajoutée à un service sans accord écrit du propriétaire.
2. Jamais de vrais paiements sans autorisation explicite : `COMMERCE_ENABLED` est faux par défaut ;
   une clé Mollie `live_` est refusée tant que `ALLOW_LIVE_PAYMENTS=true` n'est pas posé par le propriétaire.
3. Le serveur est la seule autorité : prix (catalogue `supabase/functions/_shared/catalog.js`), statut de paiement
   (relu chez Mollie), droits d'accès. Le navigateur n'envoie jamais de prix et la page de succès ne débloque rien.
4. Codes d'activation : CSPRNG, jamais stockés en clair (HMAC seulement), jamais dans le JS/HTML public,
   le localStorage, Google Sheets, les logs ou le dépôt. Un paiement = une seule licence.
5. Le dépôt GitHub est **public** : `content/premium/` (sources premium) reste ignoré par git, jamais publié.
   `npm run check:public` doit passer avant chaque push.
6. Aucun secret dans le chat, le code, les logs ou les fichiers publics. Ne demande jamais de mot de passe,
   code 2FA ou clé secrète au propriétaire : il les saisit lui-même dans les tableaux de bord.
7. Aucune donnée inventée (avis, chiffres, compteurs, promos fictives). Identité légale : `[À COMPLÉTER]` visible.
8. Aucune donnée personnelle dans les URL. Ne touche pas au salon existant du propriétaire.
9. Travaille sur une branche ; merge sur `main` et mise en production seulement avec l'accord du propriétaire.

## Commandes
- `npm run dev` site local · `npm run api:local` backend simulé (Mollie + boîte mail locales)
- `npm run ci` lint + validation + build + tests unitaires/intégration + contrôles publics
- `npm run test:e2e` parcours complet navigateur (desktop + mobile)
- `npm run premium:upload` (propriétaire) · `npm run launch:check` bloquants avant ventes réelles

## Documentation
docs/STATUS.md (état) · docs/ARCHITECTURE.md · docs/DECISIONS.md · docs/OWNER_SETUP.md (actions du
propriétaire) · docs/DEPLOYMENT.md · docs/OPERATIONS.md · docs/LEGAL_CHECKLIST.md · docs/QA_REPORT.md ·
docs/CHANGER-QUOI.md · docs/CHANGELOG.md. `docs/PROJECT_BRIEF.md` est le brief d'origine (sections Stripe/Cloudflare caduques).
