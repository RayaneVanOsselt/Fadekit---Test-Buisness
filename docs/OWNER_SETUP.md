# Mise en service — actions du propriétaire

Il te reste 3 choses à faire : publier le site sur GitHub Pages, installer l'Apps Script, relier les deux.
Aucun paiement, aucune carte bancaire. Ne colle jamais un mot de passe ou un code 2FA dans un chat.

Durée : environ 30 minutes.

---

## 0. Sauvegarde du contenu premium (5 min)

Les sources des modèles premium et les PDF du Social Pack sont dans `content/premium/` **uniquement sur ce Mac**
(volontairement hors du dépôt public). Copie ce dossier en lieu sûr (clé USB, drive personnel, dépôt **privé**).

## 1. Publier le site sur GitHub Pages (5 min)

1. Fusionne la pull request dans `main` sur github.com.
2. Dépôt › **Settings** › **Pages** › *Build and deployment* › Source : **GitHub Actions**.
3. Dépôt › **Actions** › *Deploy site (GitHub Pages)* › **Run workflow**. Après 1 à 2 minutes, le site est en ligne à
   `https://<ton-compte>.github.io/Fadekit---Test-Buisness/` (lien affiché dans le résultat du workflow).

Ensuite, chaque modification fusionnée dans `main` est publiée automatiquement, après les tests.
Les formulaires s'affichent « bientôt actif » tant que l'étape 3 n'est pas faite.

## 2. Installer l'Apps Script (15 min)

Il reçoit les formulaires du site, les range dans ta feuille et t'envoie un e-mail pour chaque message de contact.
Il tourne chez Google, ordinateur éteint, gratuitement.

1. **Compte** : idéalement un Gmail dédié à FADEKIT (c'est l'expéditeur des notifications ; limite 100 e-mails/jour).
2. **Feuille** : crée une Google Sheet nommée **FADEKIT — Pilotage**.
3. **Code** : dans la feuille, *Extensions* › *Apps Script*.
   - Dans le terminal du projet : `npm run apps-script:copy` (copie `Code.js` en gardant les accents, et le vérifie).
   - Efface le contenu de `Code.gs` et colle (Cmd+V).
   - ⚠️ N'utilise pas `pbcopy` seul : dans certains terminaux, il transforme « é » en « √© ».
   - ⚙️ *Paramètres du projet* › coche **Afficher le fichier manifeste « appsscript.json »**.
   - Retourne dans l'éditeur, ouvre `appsscript.json` et remplace son contenu par `integrations/apps-script/appsscript.json`.
   - Enregistre (icône disquette).
4. **Ton adresse** : ⚙️ *Paramètres du projet* › *Propriétés du script* › *Ajouter* :
   `OWNER_EMAIL` = l'adresse qui doit recevoir les messages du site.
   Tu reçois aussi un e-mail à chaque inscription « Préviens-moi ». Pour l'éviter : `NOTIFY_WAITLIST` = `false`.
   Chaque visiteur qui écrit via *Contact* reçoit un accusé de réception (sans copie de son message). Pour le couper :
   `SEND_ACK` = `false`. Autres réglages facultatifs (signature, délai de réponse annoncé…) : `emails/README.md`.
5. **Installation** : dans l'éditeur, choisis la fonction `setup` dans la liste en haut, clique **Exécuter**.
   Google demande l'autorisation : *Examiner les autorisations* › ton compte › *Paramètres avancés* ›
   *Accéder à FADEKIT (non sécurisé)* › *Autoriser*. C'est normal pour un script que tu as créé toi-même.
   Le script demande seulement : modifier **cette** feuille, envoyer des e-mails en ton nom, afficher des menus.
   Retourne dans l'onglet de la feuille : un message « FADEKIT est prêt » s'affiche et les onglets sont créés.
6. **Mise en ligne du script** : *Déployer* › *Nouveau déploiement* › ⚙️ type **Application Web** :
   - Description : `FADEKIT formulaires`
   - Exécuter en tant que : **Moi**
   - Qui a accès : **Tout le monde**
   - *Déployer*, puis copie l'**URL de l'application Web** (elle finit par `/exec`).
7. **Vérification** : ouvre cette URL dans ton navigateur. Tu dois voir `{"ok":true,"service":"fadekit-forms","version":5,"encoding":"ok"}`.
   Dans la feuille, menu **FADEKIT** › *M'envoyer un e-mail de test* : tu reçois un exemple exact de l'e-mail
   « nouvelle demande » ; *M'envoyer un exemple d'accusé de réception* : celui que reçoit le visiteur
   (rien n'est écrit dans la feuille). Regarde aussi le dossier Spam la première fois.

> Cette URL n'est pas un secret : elle sera visible dans le code du site (c'est le principe d'un formulaire).
> Les protections sont dans le script : champ piège anti-robots, limites d'envoi, validation, aucune formule exécutée.

## 3. Relier le site au script (3 min)

1. Dépôt GitHub › **Settings** › **Secrets and variables** › **Actions** › onglet **Variables** › *New repository variable* :
   nom `FADEKIT_FORMS_URL`, valeur = l'URL `…/exec`.
2. **Actions** › *Deploy site (GitHub Pages)* › **Run workflow**.
3. Sur le site en ligne : envoie un message depuis *Contact* et inscris-toi sur la page d'un pack.
   Tu dois recevoir l'e-mail et voir les lignes dans les onglets *Messages* et *Liste d'attente*.

(Variante : envoie-moi l'URL, elle n'est pas secrète, et je l'inscris dans `src/config/site.mjs`.
**C'est ce qui a été fait le 2026-12-07** : la variable GitHub est donc facultative. Si tu la crées, elle remplace
l'URL écrite dans `site.mjs`, par exemple pour passer à un autre déploiement sans modifier le code.)

## 4. Si tu modifies le script plus tard

Après chaque changement du code dans l'éditeur Apps Script : *Déployer* › *Gérer les déploiements* › ✏️ ›
Version : **Nouvelle version** › *Déployer*. L'URL ne change pas. Sans cette étape, le site continue d'utiliser l'ancienne version.

**Mettre à jour vers une nouvelle version de `Code.js`** (par exemple la version 6 du 2026-12-11 : liste d'attente Elite Custom enregistrée à part) :
1. Dans le terminal du projet : `npm run apps-script:copy` (doit afficher ✓ … accents intact).
2. Éditeur Apps Script › `Code.gs` › tout sélectionner (Cmd+A) › coller (Cmd+V) › enregistrer.
3. Recharge la feuille › menu **FADEKIT** › *Installer / vérifier* (ajoute les nouvelles colonnes, répare aussi les
   accents abîmés par une ancienne copie).
4. *Déployer* › *Gérer les déploiements* › ✏️ › Version : **Nouvelle version** › *Déployer*.
5. Ouvre l'URL `…/exec` : `version` doit être le nouveau numéro et `encoding` doit valoir `"ok"`.
   `"broken"` = le code a été collé avec des accents abîmés : recommence à l'étape 1.
`appsscript.json` ne change pas ; aucune nouvelle autorisation n'est demandée.

Ce qui se règle facilement dans `Code.js` :

| Je veux… | Où dans `Code.js` |
|---|---|
| changer les sujets du formulaire | `TOPICS` (garder les mêmes clés que `contact.topics` dans `src/i18n/fr.mjs` et `en.mjs`) |
| ne plus être prévenu à chaque inscription | propriété `NOTIFY_WAITLIST` = `false` (sans toucher au code) |
| changer les limites anti-spam | `LIMITS` (`perEmail`, `global`, `windowSeconds`) |
| ajouter une colonne | `HEADERS` + la ligne `appendRow([...])` correspondante dans `saveContact_` ou `saveWaitlist_` |
| couper l'accusé de réception aux visiteurs | propriété `SEND_ACK` = `false` |
| annoncer un délai de réponse, changer la signature | propriétés `REPLY_DELAY`, `SIGNATURE_NAME`, `SIGNATURE_PHONE`, `INSTAGRAM_URL` (voir `emails/README.md`) |
| changer l'e-mail reçu | `contactMail_` (demande de contact), `ackMail_` (accusé au visiteur) et `waitlistMail_` (inscription) ; puis `npm run emails:preview` pour revoir le rendu dans `emails/apercu.html` |

Après une modification, lance aussi `npm run test:integration` (le test exécute le vrai `Code.js`).

## 5. Légal (avant de faire connaître le site)

Envoie-moi ton identité légale (nom, forme, adresse, BCE, statut TVA, e-mail de contact public) : je l'intègre.
`npm run launch:check` liste ce qui manque (docs/LEGAL_CHECKLIST.md).

## Paiements (plus tard)

Rien n'est branché. Quand tu voudras vendre, on choisira ensemble la solution. Attention : GitHub Pages n'autorise pas
un site principalement dédié aux transactions commerciales ; la vente demandera sans doute un autre hébergement ou
une page de paiement externe (docs/DECISIONS.md D-12).
