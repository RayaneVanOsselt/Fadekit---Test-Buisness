# Architecture FADEKIT

```
 GitHub (dépôt public)                          Navigateur du visiteur
 ─────────────────────                          ──────────────────────
 push sur main ─▶ Actions « Deploy site »        site statique (GitHub Pages)
   npm run ci (tests) ─▶ dist/ ─▶ GitHub Pages ─▶ · Studio : modèles gratuits, export PNG, tout en local
                                                 · packs : aperçus + « Préviens-moi au lancement »
                                                 · contact
                                                        │ POST text/plain (JSON) — formulaires seulement
                                                        ▼
                                   Google Apps Script (Application Web, compte du propriétaire)
                                     doPost : validation, anti-spam, écriture
                                        ├─▶ Google Sheets « FADEKIT — Pilotage » (Messages, Liste d’attente…)
                                        └─▶ Gmail : e-mail au propriétaire pour chaque message de contact
```

## Composants

| Élément | Emplacement | Rôle |
|---|---|---|
| Site statique | `src/` → `dist/` (`scripts/build.mjs`) | Pages FR/EN, Studio, packs, contact, pages légales |
| Catalogue | `shared/catalog.js` | Prix, paliers, statut des packs (affichage) |
| Modèles | `templates/free/` (publics) · `templates/catalog.mjs` (fiches) · `content/premium/` (privé, ignoré par git) | |
| Formulaires | `src/assets/js/forms.js` | Envoi vers l'Apps Script (`data-forms` sur `<body>`) |
| Apps Script | `integrations/apps-script/Code.js` + `appsscript.json` | Réception des formulaires, feuille, e-mails, menu |
| Publication | `.github/workflows/pages.yml` | Tests puis mise en ligne sur GitHub Pages |
| CI | `.github/workflows/ci.yml` | Tests à chaque push et pull request |

## Choix techniques importants
- **Liens relatifs** partout : le site fonctionne sous un sous-chemin (`/<dépôt>/`). Seule la page 404 utilise des
  chemins depuis la racine du site (calculés depuis `SITE_URL`), car GitHub Pages la sert à n'importe quelle adresse.
- **Requête « simple » vers Apps Script** : `fetch` en POST avec un corps texte (pas d'en-tête personnalisé), donc pas
  de pré-vérification CORS — c'est la seule forme qu'une Application Web Apps Script accepte. La réponse est redirigée
  vers `script.googleusercontent.com`, autorisé dans la CSP (`connect-src`) seulement quand l'URL est configurée.
- **Sans URL configurée**, les formulaires restent visibles mais désactivés, avec un message honnête.
- **Premium** : aucune source premium n'est publiée. Le Studio montre un aperçu filigrané et renvoie vers la liste
  d'attente du pack.

## Sécurité
- **Site** : CSP stricte en `<meta>` (scripts et styles du site uniquement), aucun cookie, aucun traceur, images du
  Studio traitées dans le navigateur.
- **Apps Script** :
  - champ piège invisible (les robots reçoivent « ok » sans effet) ;
  - validation stricte (type, e-mail, consentement, longueurs, sujets connus) et corps limité à 8 000 caractères ;
  - limites : 3 envois par adresse et 40 au total par fenêtre de 10 minutes (empreinte SHA-256 de l'adresse en cache) ;
  - réserve de 10 e-mails sur le quota Gmail ; au-delà, le message est enregistré sans notification ;
  - neutralisation des formules (`=`, `+`, `-`, `@` en début de cellule) ;
  - aucun e-mail envoyé à l'adresse saisie (impossible d'utiliser le formulaire pour spammer un tiers) ;
  - droits minimaux : cette feuille uniquement, envoi d'e-mails, menus.
- **Dépôt public** : `npm run check:public` refuse toute fuite (sources premium, secrets, cartes de sources, adresses e-mail).

## Données dans Google Sheets
- *Messages* : date, prénom, e-mail, sujet, message, langue, statut (`nouveau` → `traité`).
- *Liste d'attente* : date, e-mail, pack, langue, consentement, statut (`inscrit`, `désinscrit`).
- *Erreurs*, *Tableau de bord* (formules). Menu FADEKIT : test d'e-mail, quota, effacement RGPD d'une adresse.
