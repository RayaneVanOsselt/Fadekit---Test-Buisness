# Journal des modifications

## 2026-12-11 — Lot 7 : chaque pack dans sa couleur, partout
- Couleurs des packs (`--pack-*` dans tokens.css) appliquées au-delà de la page Packs : pages de détail (bandeau,
  badge, fil d'Ariane, icônes, prix, boutons), en-têtes du tableau comparatif, badges des modèles (galerie et Studio),
  carte « Modèle inclus dans un pack » du Studio. Social = bleu glacier, Growth Pro = lime, Elite = corail,
  Sur mesure = graphite + lime. L'en-tête et le pied de page gardent le lime de la marque.
- Nouvelles pages **Elite Custom** (`packs/elite/`, `en/packs/elite/`) et **Sur mesure** (`packs/sur-mesure/`,
  `en/packs/custom/`) : contenu, « Pour qui ? », informations ; Elite garde le formulaire « Préviens-moi »,
  Sur mesure renvoie vers la demande de devis. Liens depuis chaque carte « Voir le détail », le pied de page et l'assistant.
- Apps Script **version 6** : la liste d'attente enregistre « ELITE » (au lieu de « TOUS ») et l'e-mail porte le nom du pack.
- Tests : unitaires 11, Apps Script 24, navigateur 26 (nouveau : pages et couleurs des 4 packs) ;
  28 pages × 8 largeurs (320 à 1920 px) sans débordement ni erreur console.

## 2026-12-09 — Lot 6 : vérification finale
- 250 contrôles de mise en page (25 pages × 10 tailles) : corrigés le menu hors écran à 320 px et les tableaux
  légaux qui élargissaient la page sur mobile (défilement dans leur cadre). Test de non-régression à 320 px.
- Accessibilité : cellules « inclus / non inclus » lues par les lecteurs d'écran, contraste AA des tirets, lien
  « → » de la licence avec un vrai libellé.
- Assistant : « Combien pour [prestation non listée] ? » ne montre plus la grille comme si elle s'appliquait (pas de
  tarif publié → devis sur mesure) ; « Vous faites des sites web ? » → réponse « hors offre ».
- Mesures : LCP ≈ 1 s, CLS ≈ 0 sur téléphone simulé ; tests unitaires 11, Apps Script 24, navigateur 24.
- docs/STATUS.md et docs/QA_REPORT.md à jour.

## 2026-12-09 — Lot 5 : finitions
- Section témoignages prête mais **masquée** : elle n'apparaît que si `src/config/testimonials.mjs` contient de vrais
  avis avec `consent: true` (règles rappelées dans le fichier, aucun faux contenu).
- Mini-guide gratuit (PDF FR) réécrit au vouvoiement, avec la typographie française ; `npm run content:build -- --public-only`
  régénère le mini-guide sans toucher aux PDF premium.
- Données structurées : `Organization` complétée (description, zone desservie Belgique, langues, `sameAs` dès qu'un
  réseau social est renseigné). Pas de `LocalBusiness` : il exige une adresse physique, que FADEKIT n'a pas.
- Titres FR plus explicites (« Questions fréquentes », « Nous contacter ») ; favicon PNG en plus du SVG.
- Micro-interactions : survols et transitions ramenés à 180–220 ms, apparition au défilement plus légère (12 px).

## 2026-12-09 — Lot 4 : assistant « Une question ? » (Fade), local et sans IA
- Bouton flottant (réduit au défilement, une pulsation à 8 s), panneau sombre translucide / feuille mobile,
  réponses rapides, indicateur d'écriture, nouvelle conversation, Échap, focus piégé, `aria-live`.
- Base de connaissances `src/assistant/connaissances.json` → `assets/assistant/connaissances.{fr,en}.json` au build,
  avec les prix du catalogue et les textes i18n (aucun prix inventé ; liens et traductions vérifiés au build).
- Conseil d'un pack en 2–3 questions → « Faire ma demande avec le pack X » pré-remplit le formulaire (pack + résumé).
- Hors sujet recentré, détournement refusé, données personnelles signalées, réponse courte en néerlandais,
  mode secours (FAQ + contact) si les fichiers ne se chargent pas. Rendu sans `innerHTML`.
- Chargement à la demande (bouton ≈ 2 Ko), conversation en `sessionStorage` uniquement, absent du Studio.
- Désactivable : `assistant: false`. Doc : `docs/ASSISTANT.md`. Tests : unitaires 10, navigateur 22.

## 2026-12-09 — Lot 3 : animation d'entrée « Révélation signature »
- Accueil FR/EN, une fois par visite, 2,2 s maximum (retrait forcé à 4 s) : logo dessiné au trait, nom lettre par
  lettre, fermeture circulaire sur le logo de l'en-tête pendant que le titre monte mot à mot.
- Passable (bouton, clic, toucher, toute touche, molette, glissement) ; aucune animation en « mouvement réduit »
  ni sur un lien avec ancre ; ignorée des lecteurs d'écran ; page rendue normalement dessous (SEO/LCP intacts).
- Désactivable : `intro: false` dans `src/config/site.mjs`. Détails et 2 variantes : `docs/ANIMATION-INTRO.md`.
- Tests navigateur : 16.

## 2026-12-09 — Lot 2 : formulaire de contact et e-mails (Apps Script version 5)
- Formulaire : champ « Pack souhaité » (dont « Je ne sais pas encore, conseillez-moi »), pré-rempli par
  `?pack=` (boutons « Choisir ce pack ») ou par l'assistant ; nom du salon et téléphone/WhatsApp facultatifs.
- Validation en direct accessible (à la sortie du champ, puis à chaque frappe une fois l'erreur affichée).
- Anti-spam : champ piège + délai minimum (le script ignore un formulaire envoyé en moins de 2 s ; un humain
  très rapide attend simplement un instant) + double clic bloqué. Bouton « Envoi en cours… » avec indicateur.
- Succès : page `merci/` (`en/thank-you/`) avec les prochaines étapes. Erreur : message clair (+ lien e-mail de
  secours dès qu'une adresse publique validée est configurée).
- Notification interne : objet `Nouvelle demande · {pack} · {prénom}`, logo, badge du pack, tableau complet,
  boutons Répondre / Appeler / WhatsApp, Reply-To = visiteur.
- Nouveau : accusé de réception au visiteur, dans sa langue, en vouvoiement, contenu fixe (aucune copie du message),
  une fois par adresse et par 6 h, priorité du quota à la notification, désactivable (`SEND_ACK=false`).
- E-mails : tableaux, styles en ligne, 600 px, boutons compatibles Outlook, mode sombre, preheader, version texte,
  typographie française. Aperçus générés : `npm run emails:preview` → `emails/`.
- Feuille *Messages* : colonnes Salon, Téléphone, Pack, Page d'origine.
- Confidentialité et cookies FR/EN mis à jour ; pages légales FR au vouvoiement.
- Tests Apps Script : 24.

## 2026-12-07 (nuit) — Accents abîmés dans les e-mails (Apps Script version 4)
- Cause : le code avait été copié avec `pbcopy` dans un terminal sans locale UTF-8, qui lit le fichier en Mac Roman
  (« é » → « √© »). Le code collé dans Apps Script, donc les e-mails, menus, onglets et en-têtes, étaient abîmés.
- `npm run apps-script:copy` : copie `Code.js` en UTF-8 et vérifie le presse-papiers.
- Le script signale un code mal collé (`encoding: "broken"` sur `…/exec`, `setup()` refuse de tourner).
- *Installer / vérifier* répare une feuille abîmée : nom de l'onglet *Liste d'attente*, en-têtes, textes écrits par
  le script (sujet, consentement, erreurs) ; les saisies des visiteurs ne sont jamais modifiées.
- Tests Apps Script : 19.

## 2026-12-07 (nuit) — E-mails du formulaire de contact (Apps Script version 3)
- E-mail « nouveau message » plus lisible : sujet `Nouveau message de <prénom> — <sujet>`, version HTML aux couleurs
  FADEKIT, bouton « Répondre à <prénom> » pré-rempli (dans la langue du visiteur), heure de Bruxelles, lien vers la feuille.
- Un e-mail par nouvelle inscription « Préviens-moi », avec le total d'inscrits (désactivable : `NOTIFY_WAITLIST=false`).
- Un échec d'envoi (Gmail, quota, `OWNER_EMAIL` absente) ne fait plus jamais perdre ni dupliquer un message : le
  visiteur voit la confirmation, la ligne est écrite et la cause apparaît dans l'onglet *Erreurs*.
- Menu « M'envoyer un e-mail de test » : envoie un exemple identique à un vrai message.
- Tests Apps Script : 16.

## 2026-12-07 (nuit) — Formulaires reliés au vrai Apps Script
- URL de l'Application Web du propriétaire inscrite dans `src/config/site.mjs` (`FORMS_URL`) : contact et liste
  d'attente actifs dès la mise en ligne, sans variable GitHub.
- Vérifié sans écrire dans la feuille : réponse du script, refus d'une requête invalide, envoi « robot » depuis un vrai
  navigateur (CORS + CSP OK).

## 2026-12-07 (soir) — Site 100 % GitHub, formulaires Apps Script, paiements reportés

À la demande du propriétaire : **Mollie, Supabase et Netlify sont retirés**, les paiements seront choisis plus tard.

**Supprimé** : API Supabase et schéma SQL, paiement Mollie, codes d'activation, pages checkout, commande, activation,
bibliothèque, CGV et rétractation ; simulateur local, envoi du contenu premium vers Supabase, `netlify.toml`,
workflow de déploiement Supabase, dépendance PGlite.

**Ajouté**
- Publication automatique sur **GitHub Pages** après les tests (`.github/workflows/pages.yml`), site compatible
  avec l'adresse `https://<compte>.github.io/<dépôt>/` (page 404 comprise).
- **Apps Script réécrit** en Application Web : reçoit le formulaire de contact et la liste « Préviens-moi au lancement »,
  écrit dans « FADEKIT — Pilotage », prévient le propriétaire par e-mail ; anti-spam, validation, protection des
  formules, effacement RGPD, tableau de bord.
- Formulaire « Préviens-moi au lancement » sur les pages packs ; le Studio renvoie les modèles verrouillés vers ce formulaire.
- Tests : Apps Script (12), unitaires du site (4), navigateur desktop + mobile (8).
- Guide d'installation de l'Apps Script et d'adaptation du script (docs/OWNER_SETUP.md).

**Modifié** : textes FR/EN (packs « bientôt », FAQ, contact), confidentialité et cookies (GitHub + Google uniquement),
mentions légales, licence, documentation complète.

## 2026-12-07 — Paiements Mollie, codes d'activation, pilotage Google (retiré le soir même)

**Remplacé** : Stripe → **Mollie** (Bancontact, cartes) ; Cloudflare → **Netlify** (site) + **Supabase** (base,
API, fichiers) + **Google Apps Script** (e-mails, feuille de pilotage). Plus aucun code ni dépendance Stripe/Cloudflare.

**Ajouté**
- API unique `supabase/functions/api` : checkout (prix lus côté serveur), webhook Mollie avec relecture du statut,
  statut de commande, activation, récupération, bibliothèque, fichiers signés, modèles premium, contact, rétractation,
  routes d'administration signées.
- Schéma Postgres (`supabase/migrations/`) : commandes, licences, codes hachés, sessions d'appareil, promos,
  file d'envoi chiffrée, limitation de débit ; RLS partout ; une licence par paiement garantie par contrainte.
- Page `/activation/` (FR/EN) : e-mail + code, mise en forme automatique du code, lien de récupération,
  animation de succès, redirection vers la bibliothèque.
- E-mail « Ton pack FADEKIT est prêt ! » (texte du propriétaire) + e-mails de récupération et de rétractation.
- Worker Apps Script (`integrations/apps-script/`) : envoi Gmail avec réessais, feuille « FADEKIT — Pilotage »
  (commandes, licences, e-mails, erreurs, messages, tableau de bord), menu propriétaire.
- Codes promo et licences offertes ; révocation automatique sur remboursement total ou contestation.
- Simulateur local complet (`npm run api:local`), tests d'intégration (PGlite), tests Apps Script, tests navigateur
  Playwright desktop + mobile, intégration continue GitHub Actions, workflow de déploiement Supabase manuel.
- `npm run launch:check` : liste des bloquants avant ventes réelles.
- Documentation : CLAUDE.md, ARCHITECTURE, DECISIONS, OWNER_SETUP, DEPLOYMENT, OPERATIONS, LEGAL_CHECKLIST,
  QA_REPORT, CHANGER-QUOI, STATUS, PLAN.

**Modifié** : checkout (code promo, mention mode test, moyens de paiement), page commande, bibliothèque, Studio
(déblocage par session), pages légales (sous-traitants, stockage local), FAQ.
**Supprimé** : page `/acces/` (redirigée vers `/activation/`).

## 2026-12-06 — MVP (lots A–B)
Identité de marque, site bilingue (accueil, packs, FAQ, contact, pages légales), Studio d'édition canvas avec
export PNG, 3 modèles gratuits + 17 modèles Social, mini-guide PDF, pipeline de contenu.
