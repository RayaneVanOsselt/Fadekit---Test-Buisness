# Je veux changer…

Après chaque modification : `npm run ci` (tout doit passer), puis commit et push sur une branche, pull request,
merge sur `main` → GitHub Pages publie le site automatiquement.

| Je veux changer… | Fichier | Commande après |
|---|---|---|
| **le logo** | `brand/svg/*.svg` (mêmes noms de fichiers) | `npm run brand:export` |
| **une couleur** | `src/assets/css/tokens.css` (`--c-accent` = vert citron, `--c-bg` = fond…) | — |
| **une police du site** | `src/assets/css/tokens.css` (`@font-face`, `--font-*`) + `.woff2` dans `src/assets/fonts/` | — |
| **un texte du site** | `src/i18n/fr.mjs` et `src/i18n/en.mjs` (même clé dans les deux) | — |
| **une page légale** | `src/views/legal/` | relire docs/LEGAL_CHECKLIST.md |
| **un prix affiché** | `shared/catalog.js` → `priceCents` (en centimes : 990 = 9,90 €) | — |
| **le nom d'un pack** | `shared/catalog.js` (`name`) + textes `products` dans `src/i18n/*.mjs` | — |
| **un modèle gratuit** | `templates/free/index.mjs` | `npm run content:validate && npm run previews` |
| **un modèle premium** | source : `content/premium/` (privé) · fiche publique : `templates/catalog.mjs` | `npm run content:validate && npm run previews` |
| **le mini-guide gratuit** | `content/public/mini-guide.mjs` | `npm run content:build` |
| **les sujets du formulaire contact** | `contact.topics` dans `src/i18n/*.mjs` **et** `TOPICS` dans `integrations/apps-script/Code.js` (mêmes clés) | nouvelle version du déploiement Apps Script |
| **l'adresse de l'Apps Script** | variable GitHub `FADEKIT_FORMS_URL` (ou `FORMS_URL` dans `src/config/site.mjs`) | relancer *Deploy site* |
| **l'identité légale / contact** | `src/config/site.mjs` (`legal`, `contactEmail`) | `npm run launch:check` |
| **réseaux sociaux** | `src/config/site.mjs` → `social` | — |
| **une adresse de page** | `src/config/routes.mjs` | — |

## Prévisualiser avant de publier

```bash
npm run dev
```

Site sur http://localhost:8080. Pour tester les formulaires en local avec ton vrai Apps Script :

```bash
FADEKIT_FORMS_URL=https://script.google.com/macros/s/TON_ID/exec npm run dev
```
