// FADEKIT — FREE templates (public). Bundled into the static site as assets/templates/free.json.
// Premium templates are NOT here: they live in content/premium/ (git-ignored) and are only
// served by the API after an entitlement check. Sample data below is fictional.

const DARK = { bg: '#101110', fg: '#F5F4EE', accent: '#D9FA63' };

export default [
  /* ------------------------------------------------------------ 1. Open slots */
  {
    id: 'free-creneaux',
    v: 1,
    tier: 'free',
    category: 'availability',
    name: { fr: 'Créneaux libres', en: 'Open slots' },
    colors: { ...DARK },
    fonts: { display: 'Anton', body: 'Manrope' },
    fields: [
      { key: 'salon', type: 'text', max: 24, label: { fr: 'Nom du salon', en: 'Shop name' } },
      { key: 'day', type: 'text', max: 22, label: { fr: 'Jour', en: 'Day' } },
      { key: 'title', type: 'text', max: 30, label: { fr: 'Titre', en: 'Title' } },
      { key: 'slots', type: 'list', max: 6, itemMax: 14, label: { fr: 'Créneaux (un par ligne)', en: 'Slots (one per line)' } },
      { key: 'cta', type: 'text', max: 30, label: { fr: 'Appel à l’action', en: 'Call to action' } },
      { key: 'handle', type: 'text', max: 30, optional: true, label: { fr: 'Instagram / adresse', en: 'Instagram / address' } },
    ],
    defaults: {
      fr: { salon: 'Atelier Nord', day: 'Aujourd’hui', title: 'Créneaux libres', slots: '10:30\n14:00\n16:15\n18:45', cta: 'Réserve en DM', handle: '@atelier.nord' },
      en: { salon: 'North Studio', day: 'Today', title: 'Open slots', slots: '10:30\n14:00\n16:15\n18:45', cta: 'Book via DM', handle: '@north.studio' },
    },
    layers: [
      { type: 'fade', box: { r: 80, y: 90, w: 300, h: 150 }, count: 7, fill: '$accent', at: { story: { box: { y: 270 } } } },
      { type: 'text', field: 'salon', box: { x: 80, y: 90, w: 560, h: 50 }, font: 'body', weight: 800, size: 30, min: 22, lines: 1, upper: true, ls: 0.16, valign: 'middle', at: { story: { box: { y: 270 } } } },
      { type: 'text', field: 'day', box: { x: 80, y: '27%', w: 760, h: 72 }, font: 'body', weight: 800, size: 32, min: 24, lines: 1, upper: true, ls: 0.1, bg: '$accent', color: '$ink', bgPadX: 26, bgPadY: 14, valign: 'middle', at: { story: { box: { y: '27%' } }, square: { box: { y: '24%' } } } },
      { type: 'text', field: 'title', box: { x: 72, y: '34%', w: 936, h: '32%' }, size: 200, min: 96, lines: 2, lh: 0.9, upper: true, valign: 'top', at: { square: { box: { y: '32%', h: '34%' } }, story: { box: { y: '33%', h: '28%' }, size: 230 } } },
      { type: 'list', field: 'slots', style: 'chips', box: { x: 80, y: '67%', w: 920, h: '15%' }, font: 'Space Grotesk', weight: 700, size: 44, chipFill: '$bg3', color: '$fg', max: 6, at: { story: { box: { y: '63%', h: '14%' }, size: 50 }, square: { box: { y: '68%', h: '16%' }, size: 38 } } },
      { type: 'line', box: { x: 80, b: 180, w: 920, h: 0 }, stroke: '$line', sw: 2, at: { story: { box: { b: 460 } }, square: { box: { b: 160 } } } },
      { type: 'text', field: 'cta', suffix: ' →', box: { x: 80, b: 80, w: 600, h: 70 }, font: 'body', weight: 700, size: 38, min: 26, lines: 1, valign: 'middle', at: { story: { box: { b: 370 } }, square: { box: { b: 60 } } } },
      { type: 'text', field: 'handle', box: { r: 80, b: 80, w: 380, h: 70 }, font: 'body', weight: 600, size: 30, min: 20, lines: 1, color: '$muted', align: 'right', valign: 'middle', at: { story: { box: { b: 370 } }, square: { box: { b: 60 } } } },
    ],
  },

  /* ------------------------------------------------------------ 2. Price list */
  {
    id: 'free-tarifs',
    v: 1,
    tier: 'free',
    category: 'prices',
    name: { fr: 'Carte des tarifs', en: 'Price list' },
    colors: { bg: '#EDEBE3', fg: '#131413', accent: '#D9FA63' },
    fonts: { display: 'Playfair Display', body: 'Manrope' },
    fields: [
      { key: 'salon', type: 'text', max: 28, label: { fr: 'Nom du salon', en: 'Shop name' } },
      { key: 'title', type: 'text', max: 16, label: { fr: 'Titre', en: 'Title' } },
      { key: 'subtitle', type: 'text', max: 40, optional: true, label: { fr: 'Sous-titre', en: 'Subtitle' } },
      { key: 'items', type: 'list', max: 7, itemMax: 34, label: { fr: 'Prestations (Libellé | Prix)', en: 'Services (Label | Price)' } },
      { key: 'badge', type: 'text', max: 26, optional: true, label: { fr: 'Mention', en: 'Note' } },
      { key: 'handle', type: 'text', max: 40, optional: true, label: { fr: 'Adresse / Instagram', en: 'Address / Instagram' } },
    ],
    defaults: {
      fr: { salon: 'Atelier Nord', title: 'Tarifs', subtitle: 'Coupe · Barbe · Soins', items: 'Coupe homme | 20 €\nCoupe + barbe | 28 €\nDégradé américain | 22 €\nTaille de barbe | 12 €\nEnfant (−12 ans) | 15 €', badge: 'Sur rendez-vous', handle: 'Rue de l’Exemple 12 · Bruxelles' },
      en: { salon: 'North Studio', title: 'Prices', subtitle: 'Cut · Beard · Care', items: 'Men’s cut | €20\nCut + beard | €28\nSkin fade | €22\nBeard trim | €12\nKids (under 12) | €15', badge: 'By appointment', handle: '12 Example Street · Brussels' },
    },
    layers: [
      { type: 'rect', box: { x: 40, y: 40, r: 40, b: 40 }, stroke: '$fg', sw: 3, at: { story: { box: { y: 200, b: 290 } } } },
      { type: 'text', field: 'salon', box: { x: 100, y: 100, r: 100, h: 50 }, font: 'body', weight: 800, size: 28, min: 20, lines: 1, upper: true, ls: 0.22, align: 'center', valign: 'middle', at: { story: { box: { y: 270 } }, square: { box: { y: 80 } } } },
      { type: 'text', field: 'title', box: { x: 80, y: 160, r: 80, h: 220 }, italic: true, weight: 700, size: 170, min: 90, lines: 1, align: 'center', valign: 'middle', at: { story: { box: { y: 340, h: 260 }, size: 190 }, square: { box: { y: 120, h: 170 }, size: 140 } } },
      { type: 'text', field: 'subtitle', box: { x: 100, y: 390, r: 100, h: 44 }, font: 'body', weight: 600, size: 26, min: 20, lines: 1, color: '$muted', align: 'center', valign: 'middle', at: { story: { box: { y: 610 } }, square: { box: { y: 292 } } } },
      { type: 'list', field: 'items', style: 'menu', box: { x: 120, y: '36%', r: 120, h: '42%' }, font: 'body', weight: 700, size: 44, valueFont: 'display', valueSize: 50, valueColor: '$fg', rowMax: 120, max: 7, valign: 'middle', at: { story: { box: { y: '36%', h: '38%' }, size: 48 }, square: { box: { y: '33%', h: '44%' }, size: 38, valueSize: 42 } } },
      { type: 'text', field: 'badge', box: { x: 100, b: 150, r: 100, h: 70 }, font: 'body', weight: 800, size: 30, min: 22, lines: 1, upper: true, ls: 0.08, align: 'center', valign: 'middle', bg: '$accent', color: '$ink', bgPadX: 30, bgPadY: 14, at: { story: { box: { b: 440 } }, square: { box: { b: 120 } } } },
      { type: 'text', field: 'handle', box: { x: 100, b: 72, r: 100, h: 50 }, font: 'body', weight: 600, size: 26, min: 18, lines: 1, color: '$muted', align: 'center', valign: 'middle', at: { story: { box: { b: 350 } }, square: { box: { b: 56 } } } },
    ],
  },

  /* ------------------------------------------------------------ 3. Photo + news */
  {
    id: 'free-nouveaute',
    v: 1,
    tier: 'free',
    category: 'news',
    name: { fr: 'Nouvelle coupe', en: 'New cut' },
    colors: { ...DARK },
    fonts: { display: 'Bebas Neue', body: 'Manrope' },
    fields: [
      { key: 'salon', type: 'text', max: 24, label: { fr: 'Nom du salon', en: 'Shop name' } },
      { key: 'kicker', type: 'text', max: 20, label: { fr: 'Étiquette', en: 'Label' } },
      { key: 'title', type: 'text', max: 26, label: { fr: 'Titre', en: 'Title' } },
      { key: 'subtitle', type: 'textarea', max: 80, optional: true, label: { fr: 'Description', en: 'Description' } },
      { key: 'cta', type: 'text', max: 30, label: { fr: 'Appel à l’action', en: 'Call to action' } },
      { key: 'photo', type: 'image', label: { fr: 'Photo', en: 'Photo' } },
      { key: 'logo', type: 'image', optional: true, label: { fr: 'Logo', en: 'Logo' } },
    ],
    defaults: {
      fr: { salon: 'Atelier Nord', kicker: 'Nouveau', title: 'Le burst fade', subtitle: 'Dégradé arrondi autour de l’oreille, finitions au rasoir.', cta: 'Dispo cette semaine' },
      en: { salon: 'North Studio', kicker: 'New', title: 'The burst fade', subtitle: 'Rounded fade around the ear, razor finish.', cta: 'Available this week' },
    },
    layers: [
      { type: 'image', field: 'photo', box: { x: 0, y: 0, w: '100%', h: '100%' } },
      { type: 'rect', box: { x: 0, y: 0, w: '100%', h: '100%' }, gradient: { angle: 180, stops: [[0, '$bg', 0.55], [0.22, '$bg', 0], [0.42, '$bg', 0.05], [0.7, '$bg', 0.82], [1, '$bg', 0.96]] } },
      { type: 'image', field: 'logo', shape: 'circle', fallback: 'initials', box: { x: 72, y: 72, w: 104, h: 104 }, at: { story: { box: { y: 262 } } } },
      { type: 'text', field: 'salon', box: { x: 200, y: 72, w: 640, h: 104 }, font: 'body', weight: 800, size: 30, min: 22, lines: 1, upper: true, ls: 0.14, valign: 'middle', at: { story: { box: { y: 262 } } } },
      { type: 'text', field: 'kicker', box: { x: 72, y: '57%', w: 600, h: 64 }, font: 'body', weight: 800, size: 30, min: 22, lines: 1, upper: true, ls: 0.12, bg: '$accent', color: '$ink', bgPadX: 24, bgPadY: 12, valign: 'middle', at: { story: { box: { y: '54%' } }, square: { box: { y: '46%' } } } },
      { type: 'text', field: 'title', box: { x: 66, y: '62.5%', r: 72, h: '21%' }, size: 230, min: 110, lines: 2, lh: 0.88, upper: true, valign: 'top', at: { story: { box: { y: '59%', h: '17%' }, size: 250 }, square: { box: { y: '53%', h: '25%' }, size: 200 } } },
      { type: 'text', field: 'subtitle', box: { x: 72, y: '84%', r: 160, h: '8%' }, font: 'body', weight: 500, size: 34, min: 24, lines: 2, lh: 1.3, colorAlpha: 0.86, at: { story: { box: { y: '76%', h: '6%' } }, square: { box: { y: '79%', h: '10%' }, size: 30 } } },
      { type: 'text', field: 'cta', suffix: '  →', box: { x: 72, b: 56, w: '70%', h: 56 }, font: 'body', weight: 800, size: 32, min: 22, lines: 1, color: '$accent', valign: 'middle', at: { story: { box: { b: 370 } }, square: { box: { b: 48 } } } },
    ],
  },
];
