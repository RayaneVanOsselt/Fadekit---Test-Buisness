# Plan par lots et critères de fin

Lots du brief (docs/PROJECT_BRIEF.md §11), adaptés à la décision D-12 : site statique sur GitHub Pages, formulaires
via Google Apps Script, **paiements reportés**.
✅ fait et testé · 🟡 partiel · ⏸ reporté · 🔒 dépend du propriétaire

| Lot | Contenu | État |
|---|---|---|
| **A** | Audit, identité de marque, design system, site public FR/EN, démo gratuite | ✅ |
| **B** | Studio canvas (3 formats, export PNG), 3 modèles gratuits, 17 modèles Social, PDF Social Pack | ✅ Social (privé, non vendu) · 🟡 Growth Pro |
| **C** | Paiement, droits d'accès, bibliothèque | ⏸ reporté (aucun paiement) · ✅ formulaires + feuille Google |
| **D** | Conformité, sécurité, accessibilité, SEO, tests e2e | ✅ · 🟡 campagne marketing |
| **E** | Mise en ligne de test, preuve e-mail + feuille | 🟡 Apps Script déployé et relié · 🔒 merge dans `main` + envoi réel |
| **F** | Documentation, actions propriétaire, retour arrière, QA | ✅ |

## Critères de fin — état au 2026-12-07

| Critère | État | Preuve |
|---|---|---|
| Build, lint, tests unitaires/intégration/e2e | ✅ | docs/QA_REPORT.md |
| Navigation sans lien mort, SEO de base (24 pages), y compris sous `/<dépôt>/` | ✅ | `npm run check:links` |
| Responsive (desktop + Pixel 7) | ✅ | `npm run test:e2e` |
| Formulaires : validation, anti-spam, feuille, e-mail | ✅ simulé · ✅ vrai script joignable · 🔒 envoi réel | tests Apps Script + e2e, docs/QA_REPORT.md |
| Aucune source premium ni secret publié | ✅ | `npm run check:public` |
| Identité légale complétée | 🔒 | `npm run launch:check` |

## Ensuite (au choix du propriétaire)
1. Contenus Growth Pro (40 modèles, guide marketing, calendrier, scripts vidéo, calculateur, messages de fidélisation).
2. Campagne `marketing/`.
3. Solution de paiement + CGV + rétractation (et hébergement compatible avec la vente, voir D-12).
