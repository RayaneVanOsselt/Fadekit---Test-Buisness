// FADEKIT — product catalogue. SINGLE SOURCE OF TRUTH for SKUs, prices and access tiers.
// Imported by the static site build (display) AND by the Worker API (authoritative pricing).
// The browser never sends a price: the server reads it from here.
//
// status:
//   'available'  free product, usable now
//   'ready'      all deliverables complete & validated -> can be sold once COMMERCE_ENABLED=true
//   'preparing'  deliverables incomplete -> NEVER sellable
//   'phase2'     not offered at launch
//
// Change a price: edit priceCents here, then create the matching Stripe Price and set its ID
// in the Worker env (STRIPE_PRICE_SOCIAL / STRIPE_PRICE_PRO). See docs/OPERATIONS.md.

export const CURRENCY = 'EUR';

/** Access tiers unlocked by each SKU (cumulative). */
export const TIERS = /** @type {const} */ (['free', 'social', 'pro']);

export const PRODUCTS = Object.freeze({
  FREE: Object.freeze({
    sku: 'FREE',
    priceCents: 0,
    status: 'available',
    tiers: ['free'],
    templateTarget: 3,
    files: ['mini-guide'],
  }),
  SOCIAL: Object.freeze({
    sku: 'SOCIAL',
    priceCents: 990,
    status: 'ready',
    tiers: ['free', 'social'],
    templateTarget: 20,
    stripePriceEnv: 'STRIPE_PRICE_SOCIAL',
    files: ['guide-social', 'legendes-30'],
  }),
  PRO: Object.freeze({
    sku: 'PRO',
    priceCents: 2990,
    status: 'preparing',
    tiers: ['free', 'social', 'pro'],
    templateTarget: 60,
    stripePriceEnv: 'STRIPE_PRICE_PRO',
    files: ['guide-social', 'legendes-30', 'ebook-marketing', 'calendrier-30-jours', 'scripts-video-15', 'calculateur', 'messages-fidelisation-10'],
  }),
  ELITE: Object.freeze({
    sku: 'ELITE',
    priceCents: 7990,
    status: 'phase2',
    tiers: ['free', 'social', 'pro'],
    templateTarget: 60,
    files: [],
  }),
});

export const SKUS = Object.keys(PRODUCTS);

/** A SKU can be sold only when its deliverables are complete (status 'ready'). */
export function isSellable(sku) {
  const p = PRODUCTS[sku];
  return Boolean(p && p.priceCents > 0 && p.status === 'ready');
}

/** Union of tiers unlocked by a list of owned SKUs. */
export function tiersForSkus(skus) {
  const out = new Set(['free']);
  for (const sku of skus) for (const t of PRODUCTS[sku]?.tiers ?? []) out.add(t);
  return [...out];
}

/** Can a set of owned SKUs open a template of the given tier? */
export function canAccessTier(skus, tier) {
  return tiersForSkus(skus).includes(tier);
}

/** Files (deliverables) unlocked by owned SKUs. */
export function filesForSkus(skus) {
  const out = new Set();
  for (const sku of skus) for (const f of PRODUCTS[sku]?.files ?? []) out.add(f);
  return [...out];
}

/** Format cents as a localized EUR price string. */
export function formatPrice(cents, locale = 'fr-BE') {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: CURRENCY }).format(cents / 100);
}
