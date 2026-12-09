# État du projet — 2026-12-09

**Branche** : `optimisation-lancement` (6 lots, un commit par lot ; **pas encore poussée**). Merge sur `main` = mise
en ligne, uniquement avec l'accord du propriétaire.
**Hébergement** : GitHub Pages. **Paiements** : aucun, reportés. **Coût** : 0 €/mois.

## Fait et testé
- Site bilingue FR/EN (26 pages), vouvoiement partout côté client, typographie française (espaces insécables).
- **Offre** : Free Starter, Social Pack 9,90 €, Growth Pro 29,90 € (recommandé, en préparation), Elite Custom 79,90 €
  (phase 2), Sur mesure (sur devis), options sur demande. Chaque « Choisir ce pack » ouvre le formulaire pré-rempli.
- **Formulaire de contact** : pack souhaité, salon, téléphone/WhatsApp (facultatifs), validation en direct,
  anti-spam (champ piège + délai minimum), page « Merci », formulaire conservé en cas d'erreur.
- **Apps Script version 5** (dans le dépôt) : e-mail au propriétaire avec pack, salon, téléphone, bouton WhatsApp ;
  accusé de réception au visiteur (FR/EN, sans recopier son message, limité contre les abus, désactivable).
  **La version en ligne est encore la 3 ou la 4 : à recoller** (docs/OWNER_SETUP.md § 4).
- **Animation d'entrée** « Révélation signature » sur l'accueil : ≈ 2,2 s, une fois par visite, passable, absente si
  « réduire les animations » ou lien direct vers une section (docs/ANIMATION-INTRO.md).
- **Assistant « Une question ? » (Fade)** : local, sans IA, sans serveur ; conseille un pack en 2–3 questions et
  pré-remplit le formulaire ; refuse les détournements ; n'invente aucun prix (docs/ASSISTANT.md).
- Finitions : section avis prête mais masquée (vrais avis uniquement), mini-guide PDF au vouvoiement, données
  structurées `Organization` (zone desservie : Belgique), titres uniques par langue, favicon PNG, transitions 180–220 ms.
- Corrigé au lot 6 : menu inaccessible à 320 px, tableaux des pages légales qui élargissaient la page sur mobile,
  lien « → » sans nom, cellules « inclus / non inclus » muettes pour les lecteurs d'écran, contraste des tirets.
- Tests : unitaires 11/11, Apps Script 24/24, navigateur 24/24 (desktop + mobile), lint, contrôles publics et liens ✓,
  25 pages × 10 tailles d'écran sans débordement ni erreur console (docs/QA_REPORT.md).

## Pas encore fait
- Solution de paiement (décision du propriétaire) — et donc vente des packs, CGV, rétractation.
- **Growth Pro** : 40 modèles et 5 livrables restants. **Elite** : phase 2.
- Avis clients : à ajouter dans `src/config/testimonials.mjs` quand de vrais avis existent (avec accord écrit).

## Actions du propriétaire (docs/OWNER_SETUP.md)
1. Relire la branche (aperçu local `npm run dev`), puis donner l'accord pour pousser et merger.
2. Apps Script v5 : `npm run apps-script:copy`, coller, *Installer / vérifier*, nouvelle version du déploiement,
   menus FADEKIT › e-mail de test et accusé de réception de test.
3. Test réel sur le site publié : une demande avec un pack (ligne + 2 e-mails) et une inscription « Préviens-moi ».
4. Fournir une adresse e-mail publique de contact (`contactEmail`) pour le lien de secours du formulaire.
5. Identité légale et pages légales (`npm run launch:check` : 15 points).
6. Sauvegarde privée de `content/premium/` (présent uniquement sur ce Mac).

## Prochaine tâche
Accord du propriétaire → push de `optimisation-lancement`, pull request, merge (mise en ligne), puis tests réels.
