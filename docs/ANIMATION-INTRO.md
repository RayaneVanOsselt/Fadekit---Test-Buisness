# Animation d’entrée — « Révélation signature »

Page d’accueil uniquement (FR et EN), **une fois par visite** (mémoire de l’onglet, `sessionStorage`),
**2,2 s au maximum**, retirée d’office après 4 s quoi qu’il arrive.

| Temps | Ce qui se passe |
| --- | --- |
| 0 → 0,75 s | Le « F » du logo se dessine au trait, en lime. |
| 0,35 → 1 s | « FADEKIT » apparaît lettre par lettre ; le trait se remplit, les trois barres du dégradé glissent, le carré lime « tombe » en place. |
| 0,8 → 1,4 s | Un filet lime et la phrase « Le studio visuel des barbiers ». |
| 1,5 → 2,15 s | Le fond se referme en cercle **sur le logo de l’en-tête** ; le titre de la page monte mot à mot pendant ce temps. |

- **Passer** : bouton « Passer », clic ou toucher n’importe où, n’importe quelle touche (Échap…), molette ou glissement.
  Au clavier, le focus est ensuite placé sur le contenu principal.
- **Mouvement réduit** (réglage du système) : aucune animation, la page s’affiche directement.
- **Lien avec ancre** (`/#packs`) : pas d’animation, le visiteur arrive directement à l’endroit voulu.
- **Aucun effet sur le référencement ni sur le LCP** : la page est rendue normalement en dessous ; l’animation est
  une couche posée par-dessus, ignorée des lecteurs d’écran (`aria-hidden`). Seuls `transform`, `opacity`,
  `clip-path` et le tracé SVG sont animés.
- Fichiers : `src/assets/js/intro.js`, `src/assets/css/intro.css` ; la décision « jouer ou non » est prise dans le
  petit script de démarrage de `scripts/build.mjs` (avant le premier affichage, pour éviter tout flash).

**Désactiver** : `intro: false` dans `src/config/site.mjs`.

## Deux variantes possibles (non développées)

1. **« Dégradé »** — neuf barres horizontales (le motif « fade » déjà présent sur le site) se retirent de bas en
   haut, de plus en plus fines, comme un dégradé à la tondeuse, et découvrent la page ; le logo reste au centre
   jusqu’à la dernière barre. Très lié au métier, 1,6 s.
2. **« Contour »** — un filet lime trace le contour de l’écran comme un contour à la lame (line-up), puis la
   couverture se fend en deux à l’horizontale et s’ouvre vers le haut et le bas sur la page. Plus graphique, 1,8 s.
