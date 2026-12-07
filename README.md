# FADEKIT

Studio visuel bilingue (FR/EN) pour barbiers : site statique + Studio d'édition (exports PNG Instagram/TikTok gratuits).
Les packs payants sont présentés « bientôt disponibles » avec une liste « Préviens-moi au lancement ».
Marché de lancement : Belgique.

- **Site** : HTML/CSS/JS vanilla construit avec Nunjucks → `dist/`, publié sur **GitHub Pages** par GitHub Actions
- **Formulaires** (contact, liste d'attente) : **Google Apps Script** → feuille « FADEKIT — Pilotage » + e-mail (`integrations/apps-script/`)
- **Paiements** : aucun pour l'instant · **Coût : 0 €/mois**

## Démarrer en 5 minutes

Prérequis : Node.js ≥ 22.13 (Google Chrome recommandé pour les tests navigateur).

```bash
npm ci
```

```bash
npm run dev
```

Site sur http://localhost:8080. Les formulaires sont désactivés tant que l'adresse de l'Apps Script n'est pas fournie
(`FADEKIT_FORMS_URL`, voir docs/OWNER_SETUP.md).

## Commandes

| Commande | Rôle |
|---|---|
| `npm run ci` | lint + validation des modèles + build + tests unitaires et Apps Script + contrôles publics et liens |
| `npm run test:e2e` | parcours dans un vrai navigateur (desktop + mobile), Apps Script simulé |
| `npm run build` | construit `dist/` (variables `SITE_URL`, `FADEKIT_FORMS_URL`) |
| `npm run check:public` | vérifie qu'aucun secret ni contenu premium n'est publié |
| `npm run launch:check` | liste ce qui manque avant de promouvoir le site |
| `npm run previews` / `npm run brand:export` | régénère les aperçus des modèles / les exports du logo |

## Documentation

| Fichier | Pour |
|---|---|
| [docs/OWNER_SETUP.md](docs/OWNER_SETUP.md) | **mise en ligne** : GitHub Pages + installation et adaptation de l'Apps Script |
| [docs/STATUS.md](docs/STATUS.md) | état exact du projet |
| [docs/CHANGER-QUOI.md](docs/CHANGER-QUOI.md) | changer logo, couleur, texte, prix, modèles |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | quotidien : messages, liste d'attente, RGPD, spam |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | variables, publication, retour arrière, sauvegardes |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/DECISIONS.md](docs/DECISIONS.md) | fonctionnement et choix techniques |
| [docs/LEGAL_CHECKLIST.md](docs/LEGAL_CHECKLIST.md) · [docs/QA_REPORT.md](docs/QA_REPORT.md) · [docs/PLAN.md](docs/PLAN.md) · [docs/CHANGELOG.md](docs/CHANGELOG.md) | légal, tests, lots, historique |

## Sécurité

Le dépôt est **public** : les sources premium (`content/premium/`) et `.env` ne sont jamais commités.
Aucun secret dans le code. L'adresse de l'Apps Script n'est pas secrète ; ses protections (anti-spam, validation,
limites) sont dans le script lui-même.
