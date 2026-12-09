# Offre — éléments à valider avant la mise en ligne

Branche `optimisation-lancement` (2026-12-08). Rien de ceci n'est publié tant que la branche n'est pas fusionnée dans `main`.
Prix inchangés (source unique : `shared/catalog.js`). Textes : `src/i18n/fr.mjs` et `en.mjs` › `products`, `offer`.

## Structure

| Rôle | Pack | Prix | Couleur |
|---|---|---|---|
| Gratuit (bandeau) | Free Starter | 0 € | — |
| Entrée | Social Pack | 9,90 € | bleu glacier `#5CC8F0` |
| **Recommandé** | Growth Pro (en préparation) | 29,90 € | lime de la marque `#D9FA63` |
| Premium | Elite Custom (phase 2) | 79,90 € | corail `#FF5E5B` |
| Sur mesure | Sur mesure | sur devis | graphite `#1C1F24` + liseré lime |

⚠️ Le pack mis en avant (Growth Pro) est encore **en préparation** : la carte l'indique. Si vous préférez mettre en avant
un pack déjà prêt, on repasse le badge sur le Social Pack (une ligne dans `src/views/partials/macros.njk`).

Le badge « Le plus choisi » demandé n'est pas utilisé : aucune vente n'a encore eu lieu, ce serait une donnée inventée.
Il est remplacé par « Recommandé ».

## Nouveautés à valider (marquées 🆕)

**Social Pack (Entrée)**
- 🆕 « Idéal pour : le barbier indépendant qui veut publier chaque semaine sans repartir de zéro. »
- 🆕 « Exports PNG **illimités** » (le Studio n'impose aucune limite d'export)
- 🆕 « Licence d'usage commercial pour votre salon » (déjà dans la fiche, désormais dans la liste)
- 🆕 « Réponse à vos questions par e-mail » (l'assistance existait via la page contact)

**Growth Pro (Recommandé)** — contenu inchangé, présenté en « Tout le Social Pack, plus : »
- 🆕 « Idéal pour : le salon qui veut une communication complète : contenu, vidéo et fidélisation. »

**Elite Custom (Premium)** — « Tout Growth Pro, plus : »
- 🆕 « À vos couleurs et avec votre logo »
- 🆕 « Livrés en PNG aux 3 formats »
- 🆕 « Délai de livraison : [À COMPLÉTER] »
- 🆕 « Nombre de révisions : [À COMPLÉTER] »

**Sur mesure** (nouvelle formule, sur devis)
- 🆕 Visuels conçus selon votre brief · premier échange pour cadrer le besoin · devis personnalisé avant tout
  engagement · délais et révisions fixés dans le devis

**Options à la carte** (nouvelles, prix `[À COMPLÉTER]`)
- 🆕 Visuel personnalisé supplémentaire
- 🆕 Mise aux couleurs de votre salon (logo + palette appliqués aux modèles du pack)
- 🆕 Légendes personnalisées

**Engagements** (bloc sous les packs)
- Paiement unique · Vos photos restent chez vous · Licence claire : déjà vrais aujourd'hui.
- 🆕 « Une vraie réponse : chaque demande reçoit une réponse personnelle par e-mail. » — à tenir.
- Aucun délai de réponse chiffré n'est promis. Pour en afficher un (ex. « sous 24 h »), dites-le-moi.

**Modalités de paiement** : `[À COMPLÉTER]` — « aucun paiement n'est demandé aujourd'hui ».

## Propositions de noms (non appliquées)

Les noms actuels (Social Pack, Growth Pro, Elite Custom) sont clairs et déjà utilisés dans la feuille et le Studio ;
je les ai gardés. Si vous voulez des noms plus « barber » :

| Actuel | Proposition | Idée |
|---|---|---|
| Social Pack | **Line Up** | le contour net : la base propre |
| Growth Pro | **Skin Fade** | la coupe signature qui fait la réputation |
| Elite Custom | **Signature** | fait main, à votre image |
| Sur mesure | **Atelier** | une commande travaillée ensemble |

Changer un nom = `products.<SKU>.name` dans `fr.mjs` / `en.mjs` (+ `PACK_NAMES` dans l'Apps Script).
