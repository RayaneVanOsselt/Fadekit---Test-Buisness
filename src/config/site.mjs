// FADEKIT — central site configuration (brand, URLs, owner identity).
// Everything the owner may need to rename or complete lives here. See docs/CHANGER-QUOI.md.
//
// IMPORTANT: legal identity fields are intentionally null until the owner validates them.
// Pages display a visible [À COMPLÉTER] marker instead of inventing data.

const siteUrl = (process.env.SITE_URL || 'http://localhost:8080').replace(/\/+$/, '');

/**
 * Address of the Google Apps Script Web App that receives the contact and waitlist forms
 * (integrations/apps-script/, see docs/OWNER_SETUP.md). Public by nature: it is not a secret.
 * Paste it in FORMS_URL below, or set the FADEKIT_FORMS_URL variable (GitHub › Settings › Secrets and variables › Actions › Variables).
 * null = forms shown but disabled, with an honest notice.
 */
const FORMS_URL = 'https://script.google.com/macros/s/AKfycbz228xPrgH4cbi4cZv9JpPWNjmDJbCxc0bP9HrBMMd-N-yyhz1OxpXy1TtfjzR-ExHScw/exec';
const formsUrl = (process.env.FADEKIT_FORMS_URL || '').trim() || FORMS_URL;

export default {
  brand: {
    name: 'FADEKIT',
    wordmark: 'FADEKIT.',
  },
  /** Absolute public URL of the site, without trailing slash (used for canonical, hreflang, sitemap, OG). */
  siteUrl,
  formsUrl,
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
    /** Website host: GitHub Pages. Forms are received by Google Apps Script (see privacy policy). */
    host: {
      name: 'GitHub, Inc.',
      address: null, // to copy from GitHub's legal pages when the site goes live (do not guess)
    },
  },
  social: {
    instagram: null,
    tiktok: null,
  },
  /** Local "Une question ?" assistant (no AI, no server). false = hidden. See docs/ASSISTANT.md. */
  assistant: true,
  /** Home page intro animation (once per visit, ≤ 2.2 s, never with "reduce motion"). false = off. See docs/ANIMATION-INTRO.md. */
  intro: true,
  /** Version of the legal documents (shown on pages and stored with consents). */
  legalVersion: '2026-12-09-draft',
};
