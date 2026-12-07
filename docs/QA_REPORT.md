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
| `npm run test:integration` (Apps Script) | ✓ 12/12 |
| `npm run check:public` | ✓ aucune source premium, fichier privé, secret, source map ou adresse e-mail publiés |
| `npm run check:links` | ✓ 24 pages, en local et avec `SITE_URL=https://<compte>.github.io/Fadekit---Test-Buisness` |
| `npm run test:e2e` | ✓ 8/8 (4 scénarios × desktop + mobile) |
| `npm run launch:check` | ✗ 16 points (attendu : identité légale, URL des formulaires, pages légales à valider) |

## Ce qui est testé

**Apps Script** (le vrai `Code.js`, services Google simulés) :
- réponse de santé (`doGet`) ;
- contact → ligne *Messages* + e-mail au propriétaire en texte brut, « Répondre à » = visiteur ;
- liste d'attente → une ligne par adresse et par pack, doublons ignorés (majuscules comprises), pack inconnu → `TOUS` ;
- notification d'inscription seulement si `NOTIFY_WAITLIST=true` ;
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

## Limites (non testé)
- **Pas de test contre le vrai Google** : l'Apps Script n'est pas encore déployé (action du propriétaire). Le
  comportement CORS d'une Application Web (POST texte → redirection vers `script.googleusercontent.com`) suit la
  documentation Google mais doit être confirmé sur le site publié (docs/OWNER_SETUP.md étape 3).
- GitHub Pages pas encore activé : publication réelle non vérifiée.
- Safari réel et Firefox non testés (Chrome + émulation mobile uniquement). Lighthouse non mesuré.
