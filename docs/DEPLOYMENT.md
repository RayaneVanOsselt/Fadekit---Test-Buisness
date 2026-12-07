# Déploiement

Première mise en service pas à pas : **docs/OWNER_SETUP.md**. Ce fichier sert de référence technique.

## Environnements

| Environnement | Commande / déclencheur | Formulaires |
|---|---|---|
| Local | `npm run dev` → http://localhost:8080 | désactivés (sauf `FADEKIT_FORMS_URL=… npm run dev`) |
| Production | push sur `main` → *Deploy site (GitHub Pages)* | actifs si la variable `FADEKIT_FORMS_URL` existe |

## Variables

| Variable | Où | Rôle |
|---|---|---|
| `SITE_URL` | fournie automatiquement par le workflow (`actions/configure-pages`) | URL canonique, hreflang, sitemap, chemins de la page 404 |
| `FADEKIT_FORMS_URL` | GitHub › Settings › Secrets and variables › Actions › **Variables** | URL `…/exec` de l'Apps Script (pas un secret) |
| `OWNER_EMAIL`, `NOTIFY_WAITLIST` | Apps Script › Paramètres du projet › Propriétés du script | destinataire des messages ; `false` = pas d'e-mail à chaque inscription |

## Déployer

- **Site** : chaque push sur `main` lance `.github/workflows/pages.yml` : `npm ci`, `npm run ci` (lint, tests,
  contrôles publics et liens), puis publication de `dist/`. Si un test échoue, rien n'est publié.
  Relance manuelle : Actions › *Deploy site (GitHub Pages)* › *Run workflow*.
- **Apps Script** : coller la nouvelle version de `Code.js`, puis *Déployer* › *Gérer les déploiements* › ✏️ ›
  *Nouvelle version*. L'URL `…/exec` ne change pas.

## Vérifier après déploiement

1. Le site s'ouvre à l'adresse affichée dans le résultat du workflow.
2. L'URL `…/exec` ouverte dans un navigateur répond `{"ok":true,…}`.
3. Un message de contact et une inscription arrivent dans la feuille ; l'e-mail de contact est reçu.

## Retour en arrière

- **Site** : `git revert` du commit fautif sur `main` (le workflow republie), ou Actions › relancer *Deploy site* sur un
  ancien commit.
- **Apps Script** : *Gérer les déploiements* › ✏️ › choisir une version précédente.
- **Couper les formulaires** : supprimer la variable `FADEKIT_FORMS_URL` puis relancer le workflow (les formulaires
  s'affichent désactivés), ou *Archiver* le déploiement Apps Script.

## Sauvegardes

La feuille « FADEKIT — Pilotage » contient les messages et la liste d'attente : Fichier › Télécharger › .xlsx une fois
par mois, rangé hors du dépôt (données personnelles). Garder une copie privée de `content/premium/`.
