# Plan par lots et critères de fin

Lots du brief (docs/PROJECT_BRIEF.md §11), adaptés à la pile Mollie + Netlify + Supabase + Google (D-07, D-08).
✅ fait et testé · 🟡 partiel · ⏳ à faire · 🔒 dépend du propriétaire

| Lot | Contenu | État |
|---|---|---|
| **A** | Audit, identité de marque, design system, site public FR/EN, démo gratuite | ✅ |
| **B** | Studio canvas (3 formats, export PNG), 3 modèles gratuits, 17 modèles Social (+3 gratuits = 20), PDF Social Pack | ✅ Social · 🟡 Growth Pro (40 modèles + 5 livrables manquants, non vendable) |
| **C** | Base Supabase, checkout Mollie test, webhook vérifié, droits, bibliothèque, récupération, e-mails + feuille Google, réconciliation | ✅ en local (simulateur + vrai SQL) · 🔒 sur Supabase réel |
| **D** | Conformité, sécurité, accessibilité, SEO, tests e2e, optimisation | ✅ tests e2e, SEO, sécurité · 🟡 campagne marketing (`marketing/` vide) |
| **E** | Déploiement test (Netlify + Supabase), webhook réel en mode test, preuve e-mail + feuille | 🔒 comptes du propriétaire (docs/OWNER_SETUP.md) |
| **F** | Documentation, actions propriétaire, secrets, retour arrière, QA, mise en production conditionnelle | ✅ docs · 🔒 feu vert pour les ventes réelles |

## Critères de fin (Definition of Done) — état au 2026-12-07

| Critère | État | Preuve |
|---|---|---|
| Build, lint, tests unitaires/intégration/e2e passent | ✅ | docs/QA_REPORT.md |
| Navigation sans lien mort, SEO de base, 40 pages | ✅ | `npm run check:links` |
| Responsive (desktop + Pixel 7 en e2e ; 360–1440 vérifiés au lot A) | ✅ | `npm run test:e2e` |
| Achat test : sélection → Mollie (simulé) → webhook relu → licence → e-mail → activation → bibliothèque → téléchargement → remboursement → accès retiré | ✅ local · 🔒 réel | tests d'intégration + e2e |
| Paiement en attente / échoué / annulé / expiré ne donne aucun droit ; doublons ; pannes Mollie | ✅ | `tests/integration/api.test.mjs` |
| Aucun prix manipulable, aucune donnée de carte stockée (page Mollie hébergée) | ✅ | tests + architecture |
| Contenu premium et codes absents des fichiers publics | ✅ | `npm run check:public` |
| Identité légale, fiscalité, CGV validées | 🔒 | `npm run launch:check` (18 bloquants) |
| `COMMERCE_ENABLED` fermé tant que non validé | ✅ | valeur par défaut |

## Statut de lancement
- **PRÊT LOCAL** : oui.
- **PRÊT STAGING** : code prêt ; attend les comptes Supabase, Netlify, Mollie (test) et Google du propriétaire.
- **PRÊT VENTE RÉELLE** : **non** — bloqué par l'identité légale, l'avis comptable, la vérification Mollie et le test de bout en bout déployé.

## Après le lancement (ordre proposé)
1. Contenus Growth Pro (40 modèles, guide marketing, calendrier 30 jours, 15 scripts vidéo, calculateur, 10 messages de fidélisation), puis `status: 'ready'`.
2. Campagne `marketing/` (positionnement, lancement 7 jours, calendrier 30 jours, scripts, visuels).
3. Factures selon l'avis du comptable.
4. Outils RGPD (export/suppression) — manuels pour l'instant via la base.
5. Elite (phase 2).
