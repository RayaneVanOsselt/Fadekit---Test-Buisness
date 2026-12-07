// Route map: one entry per page, with its localized path for each language.
// Paths are directory-style ("packs/social/") so URLs stay clean on any static host.
// `noindex` pages are excluded from the sitemap and get <meta name="robots" content="noindex">.

export const routes = [
  { id: 'home', view: 'pages/home.njk', path: { fr: '', en: 'en/' }, priority: 1.0 },
  { id: 'packs', view: 'pages/packs.njk', path: { fr: 'packs/', en: 'en/packs/' }, priority: 0.9 },
  { id: 'pack-social', view: 'pages/pack.njk', data: { sku: 'SOCIAL' }, path: { fr: 'packs/social/', en: 'en/packs/social/' }, priority: 0.9 },
  { id: 'pack-growth', view: 'pages/pack.njk', data: { sku: 'PRO' }, path: { fr: 'packs/growth/', en: 'en/packs/growth/' }, priority: 0.8 },
  { id: 'studio', view: 'pages/studio.njk', path: { fr: 'studio/', en: 'en/studio/' }, priority: 0.9, studio: true },
  { id: 'checkout', view: 'pages/checkout.njk', path: { fr: 'checkout/', en: 'en/checkout/' }, noindex: true },
  { id: 'order-success', view: 'pages/order.njk', data: { state: 'success' }, path: { fr: 'commande/succes/', en: 'en/order/success/' }, noindex: true },
  { id: 'order-cancelled', view: 'pages/order.njk', data: { state: 'cancelled' }, path: { fr: 'commande/annulee/', en: 'en/order/cancelled/' }, noindex: true },
  { id: 'order-pending', view: 'pages/order.njk', data: { state: 'pending' }, path: { fr: 'commande/en-attente/', en: 'en/order/pending/' }, noindex: true },
  { id: 'library', view: 'pages/library.njk', path: { fr: 'bibliotheque/', en: 'en/library/' }, noindex: true },
  { id: 'activation', view: 'pages/activation.njk', path: { fr: 'activation/', en: 'en/activation/' }, noindex: true },
  { id: 'faq', view: 'pages/faq.njk', path: { fr: 'faq/', en: 'en/faq/' }, priority: 0.6 },
  { id: 'contact', view: 'pages/contact.njk', path: { fr: 'contact/', en: 'en/contact/' }, priority: 0.4 },
  { id: 'legal-notice', view: 'pages/legal.njk', data: { doc: 'legal-notice' }, path: { fr: 'mentions-legales/', en: 'en/legal-notice/' }, priority: 0.2, legal: true },
  { id: 'terms', view: 'pages/legal.njk', data: { doc: 'terms' }, path: { fr: 'cgv/', en: 'en/terms/' }, priority: 0.2, legal: true },
  { id: 'privacy', view: 'pages/legal.njk', data: { doc: 'privacy' }, path: { fr: 'confidentialite/', en: 'en/privacy/' }, priority: 0.2, legal: true },
  { id: 'cookies', view: 'pages/legal.njk', data: { doc: 'cookies' }, path: { fr: 'cookies/', en: 'en/cookies/' }, priority: 0.2, legal: true },
  { id: 'license', view: 'pages/legal.njk', data: { doc: 'license' }, path: { fr: 'licence/', en: 'en/license/' }, priority: 0.2, legal: true },
  { id: 'withdrawal', view: 'pages/withdrawal.njk', path: { fr: 'retractation/', en: 'en/withdrawal/' }, priority: 0.2, legal: true },
];

/** Special single-file pages generated at the site root (not localized by path). */
export const specialPages = [
  { id: '404', view: 'pages/404.njk', file: '404.html', lang: 'fr' },
  { id: '500', view: 'pages/500.njk', file: '500.html', lang: 'fr' },
];

export const legalOrder = ['legal-notice', 'terms', 'withdrawal', 'license', 'privacy', 'cookies'];
