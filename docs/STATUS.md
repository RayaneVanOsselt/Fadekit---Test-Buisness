# État du projet — 2026-12-07

**Branche** : `claude/fadekit-mvp-5e8664` (pull request vers `main`, merge sur accord du propriétaire).
**Déployé** : non. **Ventes** : fermées (`COMMERCE_ENABLED` absent). **Coût fixe** : 0 €/mois.

## Statut de lancement
| Niveau | État |
|---|---|
| PRÊT LOCAL | ✅ achat complet fonctionnel avec le simulateur (`npm run api:local`) |
| PRÊT STAGING | ⏳ code prêt ; attend les comptes du propriétaire (docs/OWNER_SETUP.md) |
| PRÊT VENTE RÉELLE | ❌ identité légale, avis comptable, vérification Mollie, test déployé |

## Fait et testé
- Site bilingue FR/EN, 40 pages, design « dark + lime », responsive, SEO, sans cookie.
- Studio canvas : 3 formats, export PNG, 3 modèles gratuits + 17 Social (Social Pack = 20 modèles, 30 légendes, guide PDF).
- Paiement Mollie (Bancontact, cartes) par page hébergée ; confirmation uniquement par webhook relu chez Mollie.
- Codes d'activation `FADE-XXXX-XXXX-XXXX-XXXX` (80 bits, hachés), page `/activation/`, récupération par lien,
  5 appareils, révocation sur remboursement/contestation, codes promo, licences offertes.
- E-mail « Ton pack FADEKIT est prêt ! » et feuille « FADEKIT — Pilotage » via Google Apps Script, réessais sans perte.
- Bibliothèque : téléchargements par URL signée 2 min ; modèles premium servis après contrôle des droits.
- CI GitHub Actions (tests + e2e) ; déploiement Supabase manuel protégé ; Netlify configuré par `netlify.toml`.
- Tests : unitaires 11/11, intégration 47/47, e2e 8/8, lint, contrôles publics et liens ✓ (docs/QA_REPORT.md).

## Pas encore fait
- **Growth Pro** : 40 modèles et 5 livrables (guide marketing, calendrier, scripts vidéo, calculateur, messages de
  fidélisation) — statut `preparing`, impossible à acheter.
- **Elite** : phase 2. **Campagne marketing** (`marketing/`) : à produire.
- Factures (selon l'avis du comptable), outils RGPD d'export/suppression (manuels via la base pour l'instant).
- Aucun test contre les vrais services (Mollie, Supabase, Netlify, Google) : comptes à créer.

## Bloquants (propriétaire)
1. Comptes Supabase, Netlify, Mollie, Google + secrets → docs/OWNER_SETUP.md (≈ 2 h, sans carte bancaire).
2. Identité légale, TVA, CGV → docs/LEGAL_CHECKLIST.md ; `npm run launch:check` (18 points).
3. Sauvegarde privée de `content/premium/` (présent uniquement sur ce Mac).
4. Validation des prix (9,90 € / 29,90 €).

## Prochaine tâche
Après création des comptes : déploiement test, achat Mollie en mode test sur le site Netlify, preuve e-mail + feuille,
puis rapport. En parallèle : contenus Growth Pro ou campagne marketing.
