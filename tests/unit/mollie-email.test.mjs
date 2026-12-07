import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCents, fromCents, keyMode, mapPayment, estimateFeeCents } from '../../supabase/functions/api/lib/mollie.js';
import { licenseEmail, recoveryEmail } from '../../supabase/functions/api/lib/email.js';

test('money conversions never use floating point', () => {
  assert.equal(toCents('9.90'), 990);
  assert.equal(toCents('29.9'), 2990);
  assert.equal(toCents('0.07'), 7);
  assert.ok(Number.isNaN(toCents('9,90')));
  assert.ok(Number.isNaN(toCents('-1.00')));
  assert.equal(fromCents(990), '9.90');
  assert.equal(fromCents(7), '0.07');
});

test('key mode detection', () => {
  assert.equal(keyMode('test_abc'), 'test');
  assert.equal(keyMode('live_abc'), 'live');
  assert.equal(keyMode('sk_abc'), null);
  assert.equal(keyMode(undefined), null);
});

test('payment mapping: refunds, chargebacks, fee estimate', () => {
  const p = mapPayment({ id: 'tr_1', status: 'paid', mode: 'test', method: 'bancontact', amount: { currency: 'EUR', value: '9.90' }, amountRefunded: { currency: 'EUR', value: '9.90' }, metadata: { order_ref: 'FK-1' } });
  assert.deepEqual(p, { id: 'tr_1', status: 'paid', mode: 'test', method: 'bancontact', currency: 'EUR', amountCents: 990, refundedCents: 990, chargedBack: false, orderRef: 'FK-1', feeEstimateCents: 39 });
  assert.equal(mapPayment({ id: 'tr_2', status: 'paid', mode: 'live', amount: { currency: 'EUR', value: '9.90' }, amountChargedBack: { value: '9.90' } }).chargedBack, true);
  assert.equal(estimateFeeCents('creditcard', 2990), 79);
  assert.equal(estimateFeeCents('unknown', 990), null);
});

const env = { SITE_URL: 'https://fadekit.test' };

test('licence e-mail: exact wording, escaping, order details', () => {
  const m = licenseEmail({ env, code: 'FADE-X7K9-M2P4-R8T6-0A1B', payload: { lang: 'fr', sku: 'SOCIAL', order_ref: 'FK-ABC', amount_cents: 990, currency: 'EUR', paid_at: '2026-12-07T10:00:00Z', immediate_access: true, company: '<b>Salon</b>', terms_version: '2026-12-07' } });
  assert.equal(m.subject, 'Ton pack FADEKIT est prêt !');
  assert.ok(m.text.includes('Ton code d’activation : FADE-X7K9-M2P4-R8T6-0A1B'));
  assert.ok(m.text.includes('ACTIVER MON PACK : https://fadekit.test/activation/'));
  assert.ok(m.text.includes('9,90'));
  assert.ok(m.html.includes('&lt;b&gt;Salon&lt;/b&gt;'));
  assert.ok(!m.html.includes('<b>Salon</b>'));
  assert.ok(m.html.includes('[Identité du vendeur à compléter]'));
  const en = licenseEmail({ env, code: 'FADE-X', payload: { lang: 'en', sku: 'SOCIAL', resend: true } });
  assert.equal(en.subject, 'Your new FADEKIT activation code');
  assert.ok(en.html.includes('en/activation/'));
});

test('recovery e-mail puts the token in the URL fragment (never sent to servers)', () => {
  const m = recoveryEmail({ env, token: 'tok123', payload: { lang: 'fr', ttl_minutes: 30 } });
  assert.ok(m.text.includes('https://fadekit.test/activation/#r=tok123'));
  assert.ok(m.text.includes('30 minutes'));
});
