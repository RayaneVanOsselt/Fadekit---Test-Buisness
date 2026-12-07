# État du projet — 2026-12-07

**Branche** : `claude/fadekit-mvp-5e8664` (pull request vers `main` ; merge = mise en ligne, sur accord du propriétaire).
**Hébergement** : GitHub Pages (source « GitHub Actions » activée ; le site se publie au merge sur `main`). **Paiements** : aucun, reportés. **Coût** : 0 €/mois.

## Fait et testé
- Site bilingue FR/EN (24 pages), design « dark + lime », responsive, SEO, sans cookie ni traceur.
- Studio canvas : 3 formats, export PNG, 3 modèles gratuits ; 17 modèles Social en aperçu verrouillé.
- Pages packs : contenu, aperçus, prix prévus, formulaire « Préviens-moi au lancement ».
- Formulaire de contact + liste d'attente → Google Apps Script → feuille « FADEKIT — Pilotage » + e-mail au propriétaire,
  avec anti-spam (champ piège, limites), validation et protection contre l'injection de formules.
  **Apps Script déployé par le propriétaire** et relié au site (`FORMS_URL` dans `src/config/site.mjs`) ; réponse
  vérifiée depuis un vrai navigateur (requête « robot » sans effet : CORS et CSP OK).
- **Script version 4** (dans le dépôt) : e-mail lisible avec bouton « Répondre », e-mail à chaque inscription,
  aucun message perdu si Gmail échoue, détection d'un code mal copié (`encoding` dans la réponse de `…/exec`) et
  réparation des accents de la feuille par *Installer / vérifier*. La version 3 en ligne a été collée avec des accents
  abîmés (« √© ») : **à recoller avec `npm run apps-script:copy`** (docs/OWNER_SETUP.md § 4).
- Publication automatique sur GitHub Pages après les tests (`.github/workflows/pages.yml`), CI sur chaque push.
- Tests : unitaires 4/4, Apps Script 19/19, navigateur 8/8 (desktop + mobile), lint, contrôles publics et liens ✓
  (docs/QA_REPORT.md).

## Retiré le 2026-12-07 (demande du propriétaire)
Mollie, Supabase, Netlify : paiement, API, base de données, codes d'activation, bibliothèque, page d'activation,
CGV et formulaire de rétractation. Récupérable dans l'historique git si besoin.

## Pas encore fait
- Solution de paiement (décision du propriétaire) — et donc vente des packs, CGV, rétractation.
- **Growth Pro** : 40 modèles et 5 livrables restants. **Elite** : phase 2.
- Campagne marketing (`marketing/` vide).

## Actions du propriétaire (docs/OWNER_SETUP.md)
1. Sauvegarde privée de `content/premium/` (présent uniquement sur ce Mac).
2. ~~Installation de l'Apps Script~~ ✓ fait, URL reliée au site.
3. Mise à jour de l'Apps Script en version 4 (≈ 3 min, docs/OWNER_SETUP.md § 4) : coller, *Installer / vérifier*,
   nouvelle version du déploiement, puis menu FADEKIT › e-mail de test.
4. ✓ Site en ligne (pull requests #3 et #4 mergées). Merger la suivante pour publier les derniers changements.
5. Test réel sur le site publié : un message *Contact* + une inscription sur une page pack (ligne + e-mail).
6. Identité légale (`npm run launch:check` : 15 points, identité et mentions légales).

## Prochaine tâche
Après la mise en ligne : tester contact + liste d'attente sur le site publié, compléter l'identité légale.
Ensuite, au choix du propriétaire : contenus Growth Pro, campagne marketing, ou choix d'une solution de paiement.
