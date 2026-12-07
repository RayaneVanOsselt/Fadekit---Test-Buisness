# FADEKIT — règles durables du projet

Lis ce fichier, puis `docs/STATUS.md` (état exact) avant toute modification.

## Produit
Studio visuel bilingue (FR principal, EN) pour barbiers : site statique + Studio canvas (exports PNG gratuits).
Les packs payants sont présentés « bientôt disponibles » avec une liste « Préviens-moi au lancement ».
**Aucun paiement n'est branché** : le propriétaire choisira la solution plus tard. Marché de lancement : Belgique.

## Pile technique (décidée le 2026-12-07, voir docs/DECISIONS.md D-12)
- Site : HTML/CSS/JS vanilla, build Nunjucks (`scripts/build.mjs`) → `dist/`, publié sur **GitHub Pages**
  par `.github/workflows/pages.yml` (liens relatifs : fonctionne sous `https://<compte>.github.io/<dépôt>/`).
- Formulaires (contact, liste d'attente) : **Google Apps Script** en Application Web (`integrations/apps-script/`),
  qui écrit dans la feuille « FADEKIT — Pilotage » et prévient le propriétaire par e-mail.
  URL `…/exec` fournie au build par `FADEKIT_FORMS_URL` (variable GitHub) ou `src/config/site.mjs`.
- **Abandonnés par le propriétaire** : Stripe, Cloudflare, Mollie, Supabase, Netlify. N'en réintroduis aucun
  (ni code, ni doc, ni dépendance) sans demande explicite.

## Règles non négociables
1. Aucun abonnement payant, aucun dépassement facturable, aucune carte ajoutée à un service sans accord écrit du propriétaire.
2. Aucun encaissement tant que le propriétaire n'a pas choisi et validé une solution de paiement (et les prérequis légaux).
   Rappel : les conditions de GitHub Pages excluent un site principalement destiné aux transactions commerciales.
3. Le dépôt GitHub est **public** : `content/premium/` (sources premium) reste ignoré par git, jamais publié.
   `npm run check:public` doit passer avant chaque push.
4. Aucun secret dans le chat, le code, les logs ou les fichiers publics. Ne demande jamais de mot de passe,
   code 2FA ou clé secrète au propriétaire : il les saisit lui-même dans les tableaux de bord.
5. Aucune donnée inventée (avis, chiffres, compteurs, promos fictives). Identité légale : `[À COMPLÉTER]` visible.
6. Aucune donnée personnelle dans les URL. Ne touche pas au salon existant du propriétaire.
7. Travaille sur une branche ; merge sur `main` (= mise en ligne) seulement avec l'accord du propriétaire.

## Commandes
- `npm run dev` site local · `npm run ci` lint + validation + build + tests + contrôles publics et liens
- `npm run test:e2e` parcours navigateur (desktop + mobile, Apps Script simulé)
- `npm run launch:check` ce qui manque avant de promouvoir le site

## Documentation
docs/STATUS.md (état) · docs/OWNER_SETUP.md (actions du propriétaire, installation Apps Script) ·
docs/ARCHITECTURE.md · docs/DECISIONS.md · docs/DEPLOYMENT.md · docs/OPERATIONS.md · docs/CHANGER-QUOI.md ·
docs/LEGAL_CHECKLIST.md · docs/QA_REPORT.md · docs/PLAN.md · docs/CHANGELOG.md.
`docs/PROJECT_BRIEF.md` est le brief d'origine (sections paiement/hébergement caduques).
