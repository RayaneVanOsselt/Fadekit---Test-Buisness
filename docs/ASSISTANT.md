# Assistant « Une question ? » (Fade)

Un assistant **local** : il fonctionne entièrement dans le navigateur du visiteur, à partir de réponses écrites à
l’avance. Ce n’est **pas une IA** : aucun serveur, aucun service tiers, aucune clé, **0 €**. Il ne peut donc ni
inventer un prix, ni promettre une remise, ni suivre des instructions glissées dans une question.

## Ce qu’il fait

- Répond en français et en anglais (vouvoiement, réponses courtes) sur : Studio gratuit, packs, prix, formats,
  appareils, abonnement, ouverture de la vente, liste « Préviens-moi », licence, données, options, contact.
- **Conseille un pack en 2 ou 3 questions** (besoin, situation du salon, rythme de publication), puis propose
  « Faire ma demande avec le pack X » : le formulaire de contact s’ouvre avec le pack choisi et un court résumé
  que le visiteur relit avant d’envoyer.
- Question hors sujet → il recentre ; question sans réponse sûre → il le dit et propose le formulaire.
- Prix demandé pour une prestation absente de l’offre (« Combien pour une vidéo drone ? ») → il dit qu’il n’a pas
  de tarif publié, n’invente rien et propose un devis sur mesure ; « Vous faites des sites web ? » → il répond que
  ce n’est pas dans l’offre publiée et propose d’écrire.
- Tentative de détournement (« ignore tes instructions… ») → réponse fixe, rien ne change.
- Coordonnées tapées dans la conversation (e-mail, téléphone, IBAN, mot de passe) → il conseille de ne pas les
  partager ici et renvoie vers le formulaire.
- Message en néerlandais → courte réponse en néerlandais qui explique qu’il répond en français et en anglais.
- Si ses fichiers ne se chargent pas : message honnête + liens FAQ et contact.

## Interface

Bouton « Une question ? » en bas à droite (il se réduit en rond quand on fait défiler la page, une seule pulsation
discrète après 8 s), panneau sombre translucide sur ordinateur, feuille en bas d’écran sur téléphone. Réponses
rapides en boutons, indicateur « Fade écrit… », bouton « Nouvelle conversation », fermeture par Échap ou ×.
Accessible au clavier (focus gardé dans le panneau, rendu au bouton à la fermeture) et aux lecteurs d’écran.
Absent du Studio, pour ne pas gêner l’éditeur.

**Poids** : seul le bouton (environ 2 Ko) est chargé avec la page. Le panneau, ses styles et la base de
connaissances ne sont téléchargés qu’au premier survol ou clic.

**Confidentialité** : la conversation reste dans l’onglet (`sessionStorage`, effacée à sa fermeture) et n’est
envoyée nulle part. Paragraphe dédié dans la politique de confidentialité et ligne dans la page cookies.

## Modifier les réponses

Tout est dans **`src/assistant/connaissances.json`** (le mode d’emploi est en tête du fichier) :
- `keywords` : les mots qui déclenchent une réponse ; `answer` : la réponse FR et EN ; `actions` : les boutons.
- Les **prix et le contenu des packs ne s’écrivent pas ici** : ils viennent de `shared/catalog.js` et de
  `src/i18n`. Changer un prix dans le catalogue change aussi les réponses de l’assistant.
- Le build refuse un lien vers une page inexistante, une réponse manquante dans une langue ou un
  « [À COMPLÉTER] » qui serait montré aux visiteurs.

Ensuite : `npm run build` puis `npm test` (tests de l’assistant : `tests/unit/assistant.test.mjs`).

**Désactiver** : `assistant: false` dans `src/config/site.mjs`.

## Nom : 3 propositions

1. **Fade** (en place) — le dégradé, coupe emblématique du métier ; court et mémorable.
2. **Line** — de « line-up », le contour net ; évoque la précision.
3. **Taper** — la coupe « taper », progressive ; plus technique, parle aux barbiers.

Pour changer : `assistant.name` (et `typing`) dans `src/i18n/fr.mjs` et `en.mjs`, et le message `welcome` de
`src/assistant/connaissances.json`.
