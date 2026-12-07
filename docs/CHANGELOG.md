# Journal des modifications

## 2026-12-07 — Paiements Mollie, codes d'activation, pilotage Google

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
