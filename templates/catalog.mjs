// Public catalogue of templates that EXIST (metadata only: no layers, no source data).
// Free templates are described by their own file (templates/free/index.mjs).
// Premium entries below are shown as watermarked previews; their sources live in
// content/premium/ (git-ignored, never published) and are served by the API after purchase.
// Order = display order in the gallery and the Studio.

export const premium = [
  { id: 'soc-last-minute', tier: 'social', category: 'lastminute', name: { fr: 'Dernière minute', en: 'Last minute' } },
  { id: 'soc-dispo-semaine', tier: 'social', category: 'availability', name: { fr: 'Dispos de la semaine', en: 'This week’s availability' } },
  { id: 'soc-horaires', tier: 'social', category: 'hours', name: { fr: 'Horaires de la semaine', en: 'Weekly hours' } },
  { id: 'soc-conges', tier: 'social', category: 'closing', name: { fr: 'Fermeture congés', en: 'Holiday closure' } },
  { id: 'soc-hausse-tarifs', tier: 'social', category: 'prices', name: { fr: 'Nouveaux tarifs', en: 'New prices' } },
  { id: 'soc-prix-unique', tier: 'social', category: 'prices', name: { fr: 'Prix vedette', en: 'Featured price' } },
  { id: 'soc-avant-apres', tier: 'social', category: 'beforeafter', name: { fr: 'Avant / après', en: 'Before / after' } },
  { id: 'soc-editorial', tier: 'social', category: 'news', name: { fr: 'Photo éditoriale', en: 'Editorial photo' } },
  { id: 'soc-equipe', tier: 'social', category: 'news', name: { fr: 'Nouveau dans l’équipe', en: 'New team member' } },
  { id: 'soc-produit', tier: 'social', category: 'news', name: { fr: 'Produit en vente', en: 'Product for sale' } },
  { id: 'soc-ouverture', tier: 'social', category: 'news', name: { fr: 'Ouverture', en: 'Opening' } },
  { id: 'soc-fidelite', tier: 'social', category: 'loyalty', name: { fr: 'Carte fidélité', en: 'Loyalty card' } },
  { id: 'soc-anniversaire', tier: 'social', category: 'anniversary', name: { fr: 'Anniversaire du salon', en: 'Shop anniversary' } },
  { id: 'soc-avis', tier: 'social', category: 'reviews', name: { fr: 'Avis client', en: 'Client review' } },
  { id: 'soc-reservation', tier: 'social', category: 'booking', name: { fr: 'Comment réserver', en: 'How to book' } },
  { id: 'soc-conseil', tier: 'social', category: 'tips', name: { fr: 'Conseil du barbier', en: 'Barber tip' } },
  { id: 'soc-concours', tier: 'social', category: 'contest', name: { fr: 'Concours', en: 'Giveaway' } },
];

export const categoryOrder = ['availability', 'lastminute', 'prices', 'hours', 'closing', 'news', 'beforeafter', 'loyalty', 'anniversary', 'reviews', 'booking', 'tips', 'contest'];
