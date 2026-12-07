# Décisions

Chaque décision : contexte, choix, raisons, sources officielles consultées (date de lecture).

---

## D-12 · 2026-12-07 · Site 100 % statique sur GitHub Pages + formulaires Google Apps Script ; paiements reportés

**Contexte.** Le propriétaire ne veut utiliser ni Mollie, ni Supabase, ni Netlify, et décidera des paiements plus tard.
Il veut garder Google Apps Script et que le projet fonctionne sur GitHub.

**Choix.**
- **Hébergement : GitHub Pages**, publié par GitHub Actions (`.github/workflows/pages.yml`) après les tests.
- **Formulaires : Google Apps Script** déployé en Application Web, lié à la feuille « FADEKIT — Pilotage ».
- **Packs payants** : présentés « bientôt disponibles », avec une liste d'attente consentie (prévue par le brief
  quand l'encaissement est bloqué). Aucune page d'achat, d'activation ou de bibliothèque.
- **Retiré du code** : API Supabase, schéma SQL, paiement Mollie, codes d'activation, bibliothèque, CGV et formulaire
  de rétractation (sans vente, ils n'ont plus d'objet). Tout reste consultable dans l'historique git (merge `522b425`).

**Limites et conditions (lues le 2026-12-07)**

| Service | Gratuit | Limites utiles |
|---|---|---|
| GitHub Pages | oui, dépôt public | site publié ≤ 1 Go ; bande passante « souple » de 100 Go/mois. Pages n'est pas destiné à faire tourner une activité commerciale en ligne : un site **principalement** consacré aux transactions commerciales ou au SaaS est exclu |
| GitHub Actions | oui, dépôt public | — |
| Google Apps Script (compte Gmail) | oui | 100 destinataires d'e-mails/jour ; 6 min par exécution ; 20 000 appels URL/jour (non utilisé) |

**Conséquence pour plus tard.** Le site actuel présente des produits et collecte une liste d'attente : il ne réalise
aucune transaction. Le jour où la vente ouvrira, il faudra soit une page de paiement externe adaptée, soit un autre
hébergement pour la partie vente. À décider avec le propriétaire.

**Coût mensuel : 0 €.** Pas de nom de domaine acheté (adresse `*.github.io`).

Sources : https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits ·
https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages ·
https://developers.google.com/apps-script/guides/web · https://developers.google.com/apps-script/guides/services/quotas

## D-07 à D-11 · 2026-12-07 · Annulées

Mollie (paiement), Netlify + Supabase (hébergement, base, API), codes d'activation, file d'envoi : annulées le jour
même par le propriétaire (remplacées par D-12). Les tarifs Mollie relevés alors (Bancontact 1,40 % + 0,25 €, cartes
UE 1,80 % + 0,25 €, sans frais fixes) restent dans l'historique git si la question des paiements revient.

---

Décisions antérieures (D-01 à D-06, lots A–B) : site statique vanilla + Nunjucks, Studio canvas unique pour aperçu et
export, sources premium privées hors dépôt public, aucun cookie, bilingue FR/EN, design « dark + lime ».
Stripe et Cloudflare : abandonnés par le propriétaire.
