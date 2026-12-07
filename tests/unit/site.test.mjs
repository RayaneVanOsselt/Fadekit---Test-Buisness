// Site configuration and catalogue rules that the static build relies on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formsEndpoint, checkI18n } from '../../scripts/build.mjs';
import { routes, legalOrder } from '../../src/config/routes.mjs';
import { PRODUCTS, isSellable, formatPrice, canAccessTier } from '../../shared/catalog.js';

test('forms endpoint: only an Apps Script Web App URL is accepted', () => {
  assert.equal(formsEndpoint(''), '');
  assert.equal(formsEndpoint(null), '');
  const ok = 'https://script.google.com/macros/s/AKfycbx_abc-DEF123456/exec';
  assert.equal(formsEndpoint(`  ${ok} `), ok);
  for (const bad of ['http://script.google.com/macros/s/AKfycbx_abc-DEF123456/exec', 'https://evil.example.com/macros/s/AKfycbx_abc-DEF123456/exec', 'https://script.google.com/macros/s/AKfycbx_abc-DEF123456/dev', 'https://script.google.com/macros/s/short/exec']) {
    assert.throws(() => formsEndpoint(bad), /FADEKIT_FORMS_URL/, bad);
  }
});

test('no purchase, activation or library page is published', () => {
  const ids = routes.map((r) => r.id);
  for (const gone of ['checkout', 'order-success', 'library', 'activation', 'terms', 'withdrawal']) assert.ok(!ids.includes(gone), gone);
  assert.deepEqual(legalOrder, ['legal-notice', 'license', 'privacy', 'cookies']);
});

test('French and English texts have the same keys', () => {
  assert.doesNotThrow(() => checkI18n());
});

test('catalogue: prices in cents, tiers cumulative, Growth Pro not sellable while in preparation', () => {
  assert.equal(PRODUCTS.SOCIAL.priceCents, 990);
  assert.equal(isSellable('FREE'), false);
  assert.equal(isSellable('PRO'), false);
  assert.ok(canAccessTier(['PRO'], 'social'));
  assert.ok(!canAccessTier([], 'social'));
  assert.equal(formatPrice(990, 'fr-BE').replace(/\s/g, ' '), '9,90 €');
});
