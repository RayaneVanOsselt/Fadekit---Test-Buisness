# Je veux changer…

Après chaque modification : `npm run ci` (tout doit passer), puis commit et push sur une branche, pull request,
merge sur `main` → Netlify publie le site. Si la modification touche l'API (`supabase/`), lancer aussi
GitHub › Actions › *Deploy Supabase*.

| Je veux changer… | Fichier | Commande après |
|---|---|---|
| **le logo** | `brand/svg/*.svg` (mêmes noms de fichiers) | `npm run brand:export` (régénère PNG + copies du site) |
| **une couleur** | `src/assets/css/tokens.css` (`--c-accent` = vert citron, `--c-bg` = fond…) | — |
| **une police du site** | `src/assets/css/tokens.css` (`@font-face`, `--font-*`) + fichier `.woff2` dans `src/assets/fonts/` | — |
| **un texte du site** | `src/i18n/fr.mjs` (français) et `src/i18n/en.mjs` (anglais), même clé dans les deux | — |
| **une page légale** | `src/views/legal/` | relire docs/LEGAL_CHECKLIST.md |
| **un prix** | `supabase/functions/_shared/catalog.js` → `priceCents` (en centimes : 990 = 9,90 €) | push + *Deploy Supabase* |
| **le nom d'un pack** | catalogue (`name`) + textes `packs` dans `src/i18n/*.mjs` | push + *Deploy Supabase* |
| **créer un pack** | catalogue : nouvelle entrée `SKU` (prix, `tiers`, `files`, `status: 'preparing'`), textes i18n, fichiers dans `content/premium/files/` | `npm run premium:upload`, puis `status: 'ready'` quand tout est livré |
| **un modèle gratuit** | `templates/free/index.mjs` | `npm run content:validate && npm run previews` |
| **un modèle premium** | source : `content/premium/` · fiche publique : `templates/catalog.mjs` | `npm run content:validate && npm run previews && npm run premium:upload` |
| **un PDF du pack** | `content/premium/files/<SKU>/<fr|en>/` | `npm run premium:upload` |
| **le mini-guide gratuit** | `content/public/mini-guide.mjs` | `npm run content:build` |
| **l'e-mail client** | texte : `supabase/functions/api/lib/email.js` | *Deploy Supabase* |
| **l'identité légale / contact** | `src/config/site.mjs` (`legal`, `contactEmail`) | `npm run launch:check` |
| **réseaux sociaux** | `src/config/site.mjs` → `social` | — |
| **l'adresse du site** | Netlify › variable `SITE_URL` + secrets Supabase `SITE_URL`, `ALLOWED_ORIGINS` | redéployer |
| **une adresse de page** | `src/config/routes.mjs` (garder l'ancienne en redirection dans `scripts/build.mjs` › `_redirects`) | — |

## Prévisualiser avant de publier

```bash
npm run dev
```

Site sur http://localhost:8080. Pour tester l'achat complet en local (paiement simulé, e-mails dans une boîte locale) :

```bash
npm run api:local
```

puis, dans un autre terminal :

```bash
FADEKIT_API_URL=http://localhost:8787 npm run dev
```

Boîte mail locale : http://localhost:8787/__mail
