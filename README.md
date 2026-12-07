# FADEKIT

Studio visuel bilingue (FR/EN) pour barbiers : site statique + Studio d'édition (exports PNG Instagram/TikTok)
+ packs numériques débloqués par **code d'activation** après paiement **Mollie** (Bancontact, cartes).
Marché de lancement : Belgique.

- **Site** : HTML/CSS/JS vanilla construit avec Nunjucks → `dist/`, hébergé sur Netlify (plan gratuit)
- **API** : une Supabase Edge Function (`supabase/functions/api/`) · **Base** : Supabase Postgres (`supabase/migrations/`)
- **E-mails + pilotage** : Google Apps Script + Google Sheets (`integrations/apps-script/`)
- **Coût fixe : 0 €/mois** ; frais Mollie par vente uniquement (docs/DECISIONS.md)

## Démarrer en 5 minutes

Prérequis : Node.js ≥ 22.13 (Google Chrome recommandé pour les tests navigateur).

```bash
npm ci
```

```bash
npm run dev
```

Site sur http://localhost:8080 (sans paiement). Parcours d'achat complet en local, avec Mollie simulé et une boîte
mail locale :

```bash
npm run api:local
```

puis, dans un second terminal :

```bash
FADEKIT_API_URL=http://localhost:8787 npm run dev
```

Boîte mail locale : http://localhost:8787/__mail · Feuille simulée : http://localhost:8787/__sheet.json

## Commandes

| Commande | Rôle |
|---|---|
| `npm run ci` | lint + validation des modèles + build + tests unitaires et d'intégration + contrôles publics et liens |
| `npm run test:e2e` | achat complet dans un vrai navigateur (desktop + mobile) |
| `npm run build` | construit `dist/` (variables `SITE_URL`, `FADEKIT_API_URL`) |
| `npm run check:public` | vérifie qu'aucun secret, code ou contenu premium n'est publié |
| `npm run launch:check` | liste ce qui bloque encore les ventes réelles |
| `npm run premium:upload` | envoie le contenu premium privé vers Supabase (propriétaire, `.env`) |
| `npm run previews` / `npm run brand:export` | régénère les aperçus des modèles / les exports du logo |

## Documentation

| Fichier | Pour |
|---|---|
| [docs/STATUS.md](docs/STATUS.md) | état exact du projet |
| [docs/OWNER_SETUP.md](docs/OWNER_SETUP.md) | **mise en service par le propriétaire** (comptes, secrets, tests) |
| [docs/CHANGER-QUOI.md](docs/CHANGER-QUOI.md) | changer logo, couleur, texte, prix, créer un pack |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | quotidien : renvoyer un accès, rembourser, promos, quotas |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | variables, déploiement, retour arrière, sauvegardes |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/DECISIONS.md](docs/DECISIONS.md) | fonctionnement et choix techniques (tarifs et limites vérifiés) |
| [docs/LEGAL_CHECKLIST.md](docs/LEGAL_CHECKLIST.md) · [docs/QA_REPORT.md](docs/QA_REPORT.md) · [docs/PLAN.md](docs/PLAN.md) · [docs/CHANGELOG.md](docs/CHANGELOG.md) | légal, tests, lots, historique |

## Sécurité

Le dépôt est **public** : les sources premium (`content/premium/`) et `.env` ne sont jamais commités.
Aucun secret dans le code ; les clés se saisissent dans les tableaux de bord Supabase, Netlify et Google.
Les ventes sont fermées par défaut (`COMMERCE_ENABLED`) et une clé Mollie `live_` est refusée sans
`ALLOW_LIVE_PAYMENTS=true`.
