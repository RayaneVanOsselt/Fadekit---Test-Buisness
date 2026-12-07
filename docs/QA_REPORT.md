# Rapport QA

**Date** : 2026-12-07 · **Machine** : macOS (Darwin 27.2), Node.js 22, Playwright 1.65.2 avec Google Chrome
(desktop 1280 px + émulation Pixel 7). **Environnement** : local uniquement. Rien n'est encore publié.

## Commandes et résultats réels

| Commande | Résultat |
|---|---|
| `npm run lint` | ✓ 0 erreur |
| `npm run content:validate` | ✓ 3 modèles gratuits, 17 premium valides |
| `npm run build` | ✓ 24 pages |
| `npm test` (unitaires) | ✓ 4/4 |
| `npm run test:integration` (Apps Script) | ✓ 19/19 |
| `npm run check:public` | ✓ aucune source premium, fichier privé, secret, source map ou adresse e-mail publiés |
| `npm run check:links` | ✓ 24 pages, en local et avec `SITE_URL=https://<compte>.github.io/Fadekit---Test-Buisness` |
| `npm run test:e2e` | ✓ 8/8 (4 scénarios × desktop + mobile) |
| `npm run launch:check` | ✗ 15 points (attendu : identité légale et pages légales à valider) |

## Ce qui est testé

**Apps Script** (le vrai `Code.js`, services Google simulés) :
- réponse de santé (`doGet`) ;
- contact → ligne *Messages* + e-mail au propriétaire (texte + HTML), « Répondre à » = visiteur, bouton de réponse
  pré-rempli, heure de Bruxelles, lien vers la feuille ; saisies du visiteur échappées dans le HTML ;
- un e-mail qui ne part pas (Gmail en échec, `OWNER_EMAIL` absente, quota) ne fait jamais perdre le message : le
  visiteur reçoit « ok », la ligne est écrite, la cause est notée dans *Erreurs* ;
- menu « e-mail de test » : exemple identique à un vrai message, rien d'écrit dans la feuille ;
- code collé avec des accents abîmés (reproduit en relisant le fichier UTF-8 en Mac Roman, comme `pbcopy` sans
  locale UTF-8) : détecté (`encoding: "broken"`, `setup()` refuse) ; avec le bon code, `setup()` renomme l'onglet
  abîmé (ou fusionne un doublon), réécrit les en-têtes, répare les textes écrits par le script, sans toucher aux saisies ;
- liste d'attente → une ligne par adresse et par pack, doublons ignorés (majuscules comprises), pack inconnu → `TOUS` ;
- un e-mail par nouvelle inscription (pas pour un doublon), désactivable avec `NOTIFY_WAITLIST=false` ;
- refus : JSON invalide, corps trop long, type inconnu, e-mail invalide, consentement absent ou non booléen,
  message trop court, prénom vide — rien n'est écrit ni envoyé ;
- champ piège : réponse « ok » sans effet ;
- formules neutralisées (`=HYPERLINK(...)`, `+cmd...`) ;
- limites : 3 envois par adresse, puis plafond global de 40 ;
- quota Gmail presque épuisé : message enregistré, pas d'e-mail ;
- `setup()` exige `OWNER_EMAIL`, crée les onglets, formules du tableau de bord en syntaxe en_US ;
- effacement RGPD d'une adresse ;
- manifeste : exécution en tant que propriétaire, accès anonyme, droits minimaux.

**Navigateur** (site construit, Apps Script simulé par interception de son URL) :
- modèles gratuits utilisables ; premium verrouillé avec lien vers la liste d'attente du pack ;
- contact : formulaire vide refusé localement ; envoi en POST `text/plain` avec les bons champs ; confirmation affichée ;
- liste d'attente (EN) : envoi avec le pack ; message « Trop de tentatives » sur limite atteinte (FR) ;
- anciennes pages d'achat/activation/CGV/rétractation → 404 ; page pack sans défilement horizontal.

**Vérification visuelle** (navigateur intégré, 1280 px et 375 px) : formulaire « Préviens-moi » dans la colonne du pack,
état « bientôt actif » quand l'URL n'est pas configurée.

**Vrai Apps Script** (déployé par le propriétaire, URL dans `src/config/site.mjs`), uniquement avec des requêtes sans effet :
- `GET` → `{"ok":true,"service":"fadekit-forms","version":2}` ;
- `POST` JSON invalide → `{"ok":false,"error":"bad_request"}` ;
- depuis la page *Contact* servie en local, dans un vrai navigateur : `POST` avec le champ piège rempli → `200 {"ok":true}`
  après la redirection vers `script.googleusercontent.com` ; aucune erreur CORS ni CSP, formulaire actif.

## Limites (non testé)
- **Envoi réel** (ligne dans la feuille + e-mail reçu) : à faire par le propriétaire sur le site publié, pour ne pas
  écrire de fausses données dans sa feuille.
- Publication GitHub Pages pas encore vérifiée : le workflow ne tourne qu'une fois la pull request mergée dans `main`.
- Safari réel et Firefox non testés (Chrome + émulation mobile uniquement). Lighthouse non mesuré.
