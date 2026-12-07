// FADEKIT — central site configuration (brand, URLs, owner identity).
// Everything the owner may need to rename or complete lives here. See docs/CHANGER-QUOI.md.
//
// IMPORTANT: legal identity fields are intentionally null until the owner validates them.
// Pages display a visible [À COMPLÉTER] marker instead of inventing data.

const siteUrl = (process.env.SITE_URL || 'http://localhost:8080').replace(/\/+$/, '');

export default {
  brand: {
    name: 'FADEKIT',
    wordmark: 'FADEKIT.',
  },
  /** Absolute public URL of the site, without trailing slash (used for canonical, hreflang, sitemap, OG). */
  siteUrl,
  languages: ['fr', 'en'],
  defaultLang: 'fr',
  locales: { fr: 'fr-BE', en: 'en' },
  /** Launch market. Extension to France only after tax/terms validation. */
  market: 'BE',
  /** Public contact e-mail: null until validated by the owner (do not publish an unvalidated address). */
  contactEmail: null,
  /** Owner legal identity — to be provided/validated by the owner (see docs/LEGAL_CHECKLIST.md). */
  legal: {
    tradeName: 'FADEKIT',
    legalName: null,
    status: null,
    address: null,
    bce: null,
    vat: null,
    vatRegime: null,
    /** Website host (static pages). The API and database run on Supabase (see privacy policy). */
    host: {
      name: 'Netlify, Inc.',
      address: null, // to copy from Netlify's legal pages when the site goes live (do not guess)
    },
  },
  social: {
    instagram: null,
    tiktok: null,
  },
  /** Version of the legal documents (shown on pages and stored with consents). */
  legalVersion: '2026-12-07-draft',
};
