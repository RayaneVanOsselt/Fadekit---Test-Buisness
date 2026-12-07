// End-to-end API scenarios on the real SQL migration (PGlite) with a simulated Mollie.
// Run: npm run test:integration
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { createBackend, buyer } from '../helpers/backend.mjs';

const CODE_RE = /FADE-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}/;

/** Buy a pack all the way to a paid Mollie payment + webhook. Returns the order + payment id. */
async function buy(b, over = {}, mollieOver = { status: 'paid', method: 'bancontact' }) {
  const r = await b.api('POST', '/checkout', { body: buyer(over) });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const p = b.mollie.last();
  b.mollie.set(p.id, mollieOver);
  const w = await b.api('POST', '/webhooks/mollie', { form: { id: p.id } });
  assert.equal(w.status, 200);
  return { ...r.data, paymentId: p.id };
}

/** Run the Apps Script worker once: returns the jobs and acknowledges them as delivered. */
async function drain(b, { ack = true } = {}) {
  const r = await b.ops('pull', { limit: 50 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  if (ack && r.data.jobs.length) await b.ops('ack', { results: r.data.jobs.map((j) => ({ id: j.id, ok: true })) });
  return r.data.jobs;
}

const codeFrom = (jobs, to) => jobs.find((j) => j.type === 'email' && j.topic === 'license' && (!to || j.to === to))?.text.match(CODE_RE)?.[0];

async function seedPremium(b) {
  await b.db.pg.exec(`
    insert into premium_templates(id, tier, data) values
      ('soc-test', 'social', '{"id":"soc-test","tier":"social","layers":[]}'),
      ('pro-test', 'pro', '{"id":"pro-test","tier":"pro","layers":[]}');
    insert into premium_files(id, lang, sku, path, name, size_bytes) values
      ('guide-social', 'fr', 'SOCIAL', 'social/fr/guide.pdf', 'Guide Social', 1000),
      ('guide-social', 'en', 'SOCIAL', 'social/en/guide.pdf', 'Social guide', 1000),
      ('ebook-marketing', 'fr', 'PRO', 'pro/fr/ebook.pdf', 'Ebook', 1000);`);
}

describe('config & commerce guard', () => {
  test('config reports test mode when commerce is on with a test key', async () => {
    const b = await createBackend();
    const r = await b.api('GET', '/config');
    assert.deepEqual(r.data, { online: true, commerceEnabled: true, mode: 'test', emailEnabled: true });
    assert.equal(r.headers.get('cache-control'), 'no-store');
  });

  test('COMMERCE_ENABLED=false (default) refuses every checkout', async () => {
    const b = await createBackend({ COMMERCE_ENABLED: undefined });
    assert.equal((await b.api('GET', '/config')).data.commerceEnabled, false);
    const r = await b.api('POST', '/checkout', { body: buyer() });
    assert.equal(r.status, 403);
    assert.equal(b.mollie.payments.size, 0);
  });

  test('a live key is refused unless ALLOW_LIVE_PAYMENTS=true', async () => {
    const b = await createBackend({ MOLLIE_API_KEY: 'live_' + 'y'.repeat(30) });
    assert.equal((await b.api('GET', '/config')).data.commerceEnabled, false);
    assert.equal((await b.api('POST', '/checkout', { body: buyer() })).status, 403);
  });

  test('CORS only for allowed origins', async () => {
    const b = await createBackend();
    const ok = await b.api('GET', '/config');
    assert.equal(ok.headers.get('access-control-allow-origin'), 'https://fadekit.test');
    const bad = await b.api('GET', '/config', { headers: { origin: 'https://evil.example' } });
    assert.equal(bad.headers.get('access-control-allow-origin'), null);
  });
});

describe('checkout', () => {
  let b;
  before(async () => (b = await createBackend()));

  test('rejects products that are not sellable, bad e-mails, missing terms', async () => {
    for (const sku of ['PRO', 'ELITE', 'FREE', 'NOPE']) assert.equal((await b.api('POST', '/checkout', { body: buyer({ sku }) })).data.error, 'not_sellable', sku);
    assert.equal((await b.api('POST', '/checkout', { body: buyer({ email: 'nope' }) })).data.error, 'email');
    assert.equal((await b.api('POST', '/checkout', { body: buyer({ acceptTerms: false }) })).data.error, 'terms');
    assert.equal((await b.api('POST', '/checkout', { body: buyer({ buyerType: 'business' }) })).data.error, 'company');
    assert.equal(b.mollie.payments.size, 0);
  });

  test('the price comes from the server catalogue, never from the browser', async () => {
    const r = await b.api('POST', '/checkout', { body: buyer({ price: 1, amount: '0.01', priceCents: 1 }) });
    assert.equal(r.status, 200);
    const p = b.mollie.last();
    assert.deepEqual(p.amount, { currency: 'EUR', value: '9.90' });
    assert.match(r.data.checkoutUrl, /^https:\/\/www\.mollie\.com\//);
    assert.equal(p.webhookUrl, 'https://proj.supabase.test/functions/v1/api/webhooks/mollie');
    // no personal data in the redirect URL
    assert.equal(p.redirectUrl, 'https://fadekit.test/commande/succes/');
    assert.ok(!p.redirectUrl.includes('@'));
    const o = await b.db.one('select status, amount_cents, provider_mode from orders where order_ref = $1', [r.data.orderRef]);
    assert.deepEqual(o, { status: 'open', amount_cents: 990, provider_mode: 'test' });
  });

  test('landing on the success page never creates a licence', async () => {
    const r = await b.api('POST', '/checkout', { body: buyer({ email: 'lander@example.com' }) });
    const s = await b.api('POST', '/orders/status', { body: { orderRef: r.data.orderRef, statusToken: r.data.statusToken } });
    assert.equal(s.status, 200);
    assert.equal(s.data.status, 'open');
    assert.equal(s.data.licenseIssued, false);
    assert.equal(s.data.email, 'l***@example.com');
    assert.equal((await b.db.one('select count(*)::int n from licenses')).n, 0);
    // status without the token = not found
    assert.equal((await b.api('POST', '/orders/status', { body: { orderRef: r.data.orderRef, statusToken: 'x'.repeat(43) } })).status, 404);
  });

  test('Mollie outage at checkout -> clean error, order marked failed', async () => {
    b.mollie.setDown(true);
    const r = await b.api('POST', '/checkout', { body: buyer({ email: 'outage@example.com' }) });
    b.mollie.setDown(false);
    assert.equal(r.status, 502);
    assert.equal((await b.db.one(`select status from orders where email = 'outage@example.com'`)).status, 'failed');
  });

  test('rate limit on checkout per e-mail', async () => {
    const statuses = [];
    for (let i = 0; i < 10; i++) statuses.push((await b.api('POST', '/checkout', { body: buyer({ email: 'spam@example.com' }) })).status);
    assert.ok(statuses.includes(429));
  });
});

describe('payment -> unique licence -> e-mail -> activation', () => {
  let b;
  let order;
  let code;
  let session;
  before(async () => {
    b = await createBackend();
    await seedPremium(b);
  });

  test('paid webhook creates exactly one licence and one e-mail, even if Mollie retries', async () => {
    order = await buy(b);
    // duplicate + concurrent deliveries of the same webhook
    await Promise.all([1, 2, 3].map(() => b.api('POST', '/webhooks/mollie', { form: { id: order.paymentId } })));
    await b.api('POST', '/webhooks/mollie', { form: { id: order.paymentId } });
    assert.equal((await b.db.one('select count(*)::int n from licenses')).n, 1);
    assert.equal((await b.db.one(`select count(*)::int n from outbox where kind = 'email' and topic = 'license'`)).n, 1);
    const o = await b.db.one('select status, payment_method, fee_estimate_cents, access_from is not null as acc from orders where order_ref = $1', [order.orderRef]);
    assert.deepEqual(o, { status: 'paid', payment_method: 'bancontact', fee_estimate_cents: 39, acc: true });
    const s = await b.api('POST', '/orders/status', { body: { orderRef: order.orderRef, statusToken: order.statusToken } });
    assert.equal(s.data.status, 'paid');
    assert.equal(s.data.licenseIssued, true);
  });

  test('the worker receives the e-mail with the code; sheets never see it', async () => {
    const jobs = await drain(b);
    const mail = jobs.find((j) => j.type === 'email' && j.topic === 'license');
    assert.equal(mail.subject, 'Ton pack FADEKIT est prêt !');
    assert.equal(mail.to, 'client@example.com');
    code = codeFrom(jobs);
    assert.match(code, CODE_RE);
    for (const s of ['Salut,', 'Merci pour ton achat et bienvenue chez FADEKIT.', 'Ton pack est maintenant disponible.', `Ton code d’activation : ${code}`, 'Ton pack : Social Pack', 'ACTIVER MON PACK : https://fadekit.test/activation/', 'Des coupes propres. Une image encore plus propre.', order.orderRef]) assert.ok(mail.text.includes(s), s);
    assert.ok(mail.html.includes(code));
    const sheets = jobs.filter((j) => j.type === 'sheet');
    assert.ok(sheets.length >= 2);
    assert.ok(!JSON.stringify(sheets).includes(code.slice(5)), 'code leaked to sheets');
    assert.ok(!JSON.stringify(sheets).includes('secret'), 'secret field leaked to sheets');
  });

  test('the database never holds the code in clear; the encrypted copy is wiped after sending', async () => {
    const dump = JSON.stringify(await b.db.all(`select row_to_json(t) from (select * from licenses) t`)) + JSON.stringify(await b.db.all('select * from outbox')) + JSON.stringify(await b.db.all('select * from orders'));
    assert.ok(!dump.includes(code.slice(5)));
    assert.equal((await b.db.one(`select count(*)::int n from outbox where secret_enc is not null and status = 'sent'`)).n, 0);
    assert.equal((await b.db.one(`select status from outbox where topic = 'license'`)).status, 'sent');
  });

  test('wrong code, right code with another e-mail -> refused with the same message', async () => {
    const wrong = await b.api('POST', '/activate', { body: { email: 'client@example.com', code: 'FADE-0000-0000-0000-0000' } });
    assert.deepEqual([wrong.status, wrong.data.error], [400, 'invalid']);
    const other = await b.api('POST', '/activate', { body: { email: 'thief@example.com', code } });
    assert.deepEqual([other.status, other.data.error], [400, 'invalid']);
    const junk = await b.api('POST', '/activate', { body: { email: 'client@example.com', code: '<script>' } });
    assert.equal(junk.status, 400);
  });

  test('activation works with a sloppily typed code (lower case, spaces, O/0)', async () => {
    const typed = code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o');
    const r = await b.api('POST', '/activate', { body: { email: ' Client@Example.com ', code: typed } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.firstActivation, true);
    assert.equal(r.data.sku, 'SOCIAL');
    session = r.data.token;
    assert.ok(session.length >= 43);
    // the session token is stored hashed only
    assert.equal((await b.db.one('select count(*)::int n from sessions where token_hash = $1', [session])).n, 0);
  });

  test('library: tiers, files, premium templates are checked server-side', async () => {
    const me = await b.api('GET', '/me', { token: session });
    assert.equal(me.status, 200);
    assert.deepEqual(me.data.tiers.sort(), ['free', 'social']);
    assert.deepEqual(me.data.files.map((f) => f.id), ['guide-social']);
    assert.equal(me.data.email, 'c***@example.com');

    assert.equal((await b.api('GET', '/templates/soc-test')).status, 403); // no session
    assert.equal((await b.api('GET', '/templates/soc-test', { token: 'A'.repeat(43) })).status, 403); // fake session
    const t = await b.api('GET', '/templates/soc-test', { token: session });
    assert.equal(t.status, 200);
    assert.equal(t.data.id, 'soc-test');
    assert.equal((await b.api('GET', '/templates/pro-test', { token: session })).status, 403); // not purchased
    assert.equal((await b.api('GET', '/templates/nope', { token: session })).status, 404);

    const f = await b.api('GET', '/files/guide-social?lang=fr', { token: session });
    assert.equal(f.status, 200);
    assert.match(f.data.url, /^https:\/\/storage\.test\/signed\/social\/fr\/guide\.pdf\?expires=120/);
    assert.equal((await b.api('GET', '/files/ebook-marketing?lang=fr', { token: session })).status, 403);
    assert.equal((await b.api('GET', '/files/guide-social?lang=fr')).status, 401);
  });

  test('a new device signs in with e-mail + code; activation is counted once; max 5 devices', async () => {
    const tokens = [];
    for (let i = 0; i < 5; i++) {
      const r = await b.api('POST', '/activate', { body: { email: 'client@example.com', code } });
      assert.equal(r.status, 200);
      assert.equal(r.data.firstActivation, false);
      tokens.push(r.data.token);
    }
    const l = await b.db.one('select activated_at is not null as a, activation_count from licenses');
    assert.deepEqual(l, { a: true, activation_count: 6 });
    // 6 sessions created, only 5 stay active: the oldest one (first device) is signed out
    assert.equal((await b.api('GET', '/me', { token: session })).status, 401);
    assert.equal((await b.api('GET', '/me', { token: tokens.at(-1) })).status, 200);
    // sign-out
    await b.api('POST', '/signout', { token: tokens.at(-1) });
    assert.equal((await b.api('GET', '/me', { token: tokens.at(-1) })).status, 401);
    session = tokens[3];
  });

  test('brute force on activation is rate limited (per e-mail, whatever the IP)', async () => {
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await b.api('POST', '/activate', { body: { email: 'victim@example.com', code: `FADE-0000-0000-0000-${String(i).padStart(4, '0')}` } })).status);
    assert.equal(statuses.at(-1), 429);
    assert.ok(statuses.filter((s) => s === 429).length >= 2);
  });

  test('full refund revokes the licence immediately; a late webhook cannot bring it back', async () => {
    b.mollie.set(order.paymentId, { refundedCents: 990 });
    await b.api('POST', '/webhooks/mollie', { form: { id: order.paymentId } });
    assert.equal((await b.db.one('select status from orders where order_ref = $1', [order.orderRef])).status, 'refunded');
    assert.equal((await b.db.one('select status, revoke_reason from licenses')).status, 'revoked');
    const me = await b.api('GET', '/me', { token: session });
    assert.deepEqual(me.data.tiers, ['free']);
    assert.equal((await b.api('GET', '/templates/soc-test', { token: session })).status, 403);
    assert.equal((await b.api('GET', '/files/guide-social?lang=fr', { token: session })).status, 403);
    const again = await b.api('POST', '/activate', { body: { email: 'client@example.com', code }, fromIp: '10.9.9.9' });
    assert.deepEqual([again.status, again.data.error], [403, 'revoked']);
    // late/out-of-order webhook
    b.mollie.set(order.paymentId, { status: 'pending', amountRefunded: undefined });
    await b.api('POST', '/webhooks/mollie', { form: { id: order.paymentId } });
    assert.equal((await b.db.one('select status from orders where order_ref = $1', [order.orderRef])).status, 'refunded');
    assert.equal((await b.db.one('select count(*)::int n from licenses')).n, 1);
  });
});

describe('payments that must NOT unlock anything', () => {
  let b;
  before(async () => (b = await createBackend()));

  for (const status of ['failed', 'canceled', 'expired', 'pending', 'open']) {
    test(`status ${status}: no licence, no e-mail`, async () => {
      const o = await buy(b, { email: `${status}@example.com` }, { status });
      const row = await b.db.one('select status from orders where order_ref = $1', [o.orderRef]);
      assert.equal(row.status, ['pending', 'open'].includes(status) ? 'pending' : status);
      assert.equal((await b.db.one('select count(*)::int n from licenses l join orders o on o.id = l.order_id where o.order_ref = $1', [o.orderRef])).n, 0);
    });
  }

  test('pending then paid (Bancontact delays) -> licence once paid', async () => {
    const o = await buy(b, { email: 'slow@example.com' }, { status: 'pending' });
    b.mollie.set(o.paymentId, { status: 'paid', method: 'bancontact' });
    await b.api('POST', '/webhooks/mollie', { form: { id: o.paymentId } });
    assert.equal((await b.db.one('select count(*)::int n from licenses l join orders o on o.id = l.order_id where o.order_ref = $1', [o.orderRef])).n, 1);
  });

  test('forged webhooks: unknown, malformed or empty ids change nothing', async () => {
    const before = await b.db.one('select count(*)::int n from licenses');
    for (const id of ['tr_doesnotexist', 'tr_<script>', '', 'ord_123', '../../etc']) {
      const r = await b.api('POST', '/webhooks/mollie', { form: { id } });
      assert.equal(r.status, 200);
    }
    assert.deepEqual(await b.db.one('select count(*)::int n from licenses'), before);
  });

  test('amount mismatch is flagged and never unlocks', async () => {
    const r = await b.api('POST', '/checkout', { body: buyer({ email: 'mismatch@example.com' }) });
    const p = b.mollie.last();
    b.mollie.set(p.id, { status: 'paid', amount: { currency: 'EUR', value: '0.01' } });
    await b.api('POST', '/webhooks/mollie', { form: { id: p.id } });
    const o = await b.db.one('select status, error from orders where order_ref = $1', [r.data.orderRef]);
    assert.deepEqual(o, { status: 'open', error: 'amount_mismatch' });
  });

  test('a live-mode payment is ignored while live payments are not allowed', async () => {
    const r = await b.api('POST', '/checkout', { body: buyer({ email: 'live@example.com' }) });
    const p = b.mollie.last();
    b.mollie.set(p.id, { status: 'paid', mode: 'live' });
    await b.api('POST', '/webhooks/mollie', { form: { id: p.id } });
    assert.equal((await b.db.one('select status from orders where order_ref = $1', [r.data.orderRef])).status, 'open');
  });

  test('Mollie unreachable during webhook -> 503 so Mollie retries later', async () => {
    const r = await b.api('POST', '/checkout', { body: buyer({ email: 'retry@example.com' }) });
    const p = b.mollie.last();
    b.mollie.set(p.id, { status: 'paid' });
    b.mollie.setDown(true);
    assert.equal((await b.api('POST', '/webhooks/mollie', { form: { id: p.id } })).status, 503);
    b.mollie.setDown(false);
    assert.equal((await b.api('POST', '/webhooks/mollie', { form: { id: p.id } })).status, 200);
    assert.equal((await b.db.one('select status from orders where order_ref = $1', [r.data.orderRef])).status, 'paid');
  });

  test('chargeback revokes the licence', async () => {
    const o = await buy(b, { email: 'cb@example.com' });
    b.mollie.set(o.paymentId, { chargedBackCents: 990 });
    await b.api('POST', '/webhooks/mollie', { form: { id: o.paymentId } });
    const l = await b.db.one('select l.status, l.revoke_reason from licenses l join orders o on o.id = l.order_id where o.order_ref = $1', [o.orderRef]);
    assert.deepEqual(l, { status: 'revoked', revoke_reason: 'charged_back' });
  });
});

describe('withdrawal period choice', () => {
  test('without immediate access the pack opens after 14 days', async () => {
    const b = await createBackend();
    const o = await buy(b, { immediateAccess: false });
    const jobs = await drain(b);
    const code = codeFrom(jobs);
    assert.ok(jobs.find((j) => j.topic === 'license').text.includes('à la fin du délai de rétractation'));
    const r = await b.api('POST', '/activate', { body: { email: 'client@example.com', code } });
    assert.equal(r.status, 200);
    assert.ok(new Date(r.data.accessFrom) > new Date(Date.now() + 13 * 86400e3));
    const me = await b.api('GET', '/me', { token: r.data.token });
    assert.deepEqual(me.data.tiers, ['free']);
    assert.equal(me.data.licenses[0].order_ref, o.orderRef);
  });
});

describe('access recovery', () => {
  let b;
  before(async () => {
    b = await createBackend();
    await buy(b);
    await drain(b);
  });

  test('same answer whether or not the address bought something', async () => {
    const a = await b.api('POST', '/recover/request', { body: { email: 'nobody@example.com' } });
    const c = await b.api('POST', '/recover/request', { body: { email: 'client@example.com' } });
    assert.deepEqual([a.status, a.data], [c.status, c.data]);
    const jobs = await drain(b);
    const mails = jobs.filter((j) => j.topic === 'recovery');
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, 'client@example.com');
  });

  test('the e-mailed link opens a session once, then is dead', async () => {
    await b.api('POST', '/recover/request', { body: { email: 'client@example.com' } });
    const jobs = await drain(b);
    const link = jobs.find((j) => j.topic === 'recovery').text.match(/https:\/\/fadekit\.test\/activation\/#r=([A-Za-z0-9_-]+)/);
    assert.ok(link, 'link in e-mail');
    const r = await b.api('POST', '/recover/consume', { body: { token: link[1] } });
    assert.equal(r.status, 200);
    assert.equal((await b.api('GET', '/me', { token: r.data.token })).data.tiers.includes('social'), true);
    assert.equal((await b.api('POST', '/recover/consume', { body: { token: link[1] } })).status, 400);
    assert.equal((await b.api('POST', '/recover/consume', { body: { token: 'B'.repeat(43) } })).status, 400);
  });

  test('recovery requests are rate limited', async () => {
    const s = [];
    for (let i = 0; i < 6; i++) s.push((await b.api('POST', '/recover/request', { body: { email: 'client@example.com' } })).status);
    assert.equal(s.at(-1), 429);
  });
});

describe('outbox reliability (e-mail / sheet outage)', () => {
  test('failed sends are retried with backoff, then marked dead and reported; deferrals do not count', async () => {
    const b = await createBackend();
    await buy(b);
    let jobs = (await b.ops('pull', { limit: 50 })).data.jobs;
    const mail = jobs.find((j) => j.topic === 'license');
    // a job leased by one worker is not handed to another
    assert.equal((await b.ops('pull', { limit: 50 })).data.jobs.find((j) => j.id === mail.id), undefined);
    // quota reached -> deferred, not counted
    await b.ops('ack', { results: [{ id: mail.id, ok: false, deferred: true, error: 'quota' }] });
    let row = await b.db.one('select status, attempts, next_attempt_at > now() as later from outbox where id = $1', [mail.id]);
    assert.deepEqual(row, { status: 'pending', attempts: 0, later: true });
    // ten real failures -> dead, secret wiped, error event for the sheet
    for (let i = 0; i < 10; i++) {
      await b.db.pg.query(`update outbox set next_attempt_at = now() - interval '1 second' where id = $1`, [mail.id]);
      jobs = (await b.ops('pull', { limit: 50 })).data.jobs;
      assert.ok(jobs.find((j) => j.id === mail.id), `attempt ${i + 1}`);
      await b.ops('ack', { results: [{ id: mail.id, ok: false, error: 'smtp down' }] });
    }
    row = await b.db.one('select status, secret_enc from outbox where id = $1', [mail.id]);
    assert.deepEqual(row, { status: 'dead', secret_enc: null });
    assert.equal((await b.db.one(`select count(*)::int n from outbox where kind = 'sheet' and topic = 'error' and payload->>'dead' = 'true'`)).n, 1);
    // the payment is not lost: the order is paid and the owner can re-issue a code
    assert.equal((await b.db.one('select status from orders')).status, 'paid');
    const lic = (await b.db.one('select license_ref from licenses')).license_ref;
    const rot = await b.ops('admin', { action: 'rotate', licenseRef: lic });
    assert.equal(rot.data.ok, true);
    const resent = codeFrom(await drain(b));
    assert.equal(resent, rot.data.code);
  });

  test('expired leases are handed out again (worker crashed mid-run)', async () => {
    const b = await createBackend();
    await buy(b);
    const first = (await b.ops('pull', {})).data.jobs;
    await b.db.pg.query(`update outbox set lease_until = now() - interval '1 second'`);
    const second = (await b.ops('pull', {})).data.jobs;
    assert.deepEqual(second.map((j) => j.id), first.map((j) => j.id));
  });
});

describe('owner tools (signed requests only)', () => {
  let b;
  before(async () => (b = await createBackend()));

  test('unsigned, badly signed, replayed or stale requests are refused', async () => {
    assert.equal((await b.api('POST', '/ops/pull', { body: {} })).status, 401);
    assert.equal((await b.ops('pull', {}, { secret: 'wrong-' + 'w'.repeat(40) })).status, 401);
    assert.equal((await b.ops('pull', {}, { ts: Math.floor(Date.now() / 1000) - 900 })).status, 401);
    const nonce = 'n'.repeat(24);
    assert.equal((await b.ops('admin', { action: 'health' }, { nonce })).status, 200);
    assert.equal((await b.ops('admin', { action: 'health' }, { nonce })).status, 401);
  });

  test('gift licence: code shown once to the owner, e-mailed, activatable', async () => {
    const g = await b.ops('admin', { action: 'gift', email: 'Friend@Example.com', sku: 'SOCIAL', note: 'partenariat' });
    assert.equal(g.data.ok, true);
    assert.match(g.data.code, CODE_RE);
    const jobs = await drain(b);
    assert.equal(codeFrom(jobs, 'friend@example.com'), g.data.code);
    const r = await b.api('POST', '/activate', { body: { email: 'friend@example.com', code: g.data.code } });
    assert.equal(r.status, 200);
    assert.deepEqual((await b.api('GET', '/me', { token: r.data.token })).data.tiers.sort(), ['free', 'social']);
    assert.equal((await b.ops('admin', { action: 'gift', email: 'x@example.com', sku: 'ELITE' })).data.ok, false);
  });

  test('rotate: the old code stops working; revoke: access removed', async () => {
    const g = await b.ops('admin', { action: 'gift', email: 'rot@example.com', sku: 'SOCIAL', sendEmail: false });
    const lic = g.data.license_ref;
    const r1 = await b.ops('admin', { action: 'rotate', licenseRef: lic, sendEmail: false });
    assert.equal((await b.api('POST', '/activate', { body: { email: 'rot@example.com', code: g.data.code } })).status, 400);
    const ok = await b.api('POST', '/activate', { body: { email: 'rot@example.com', code: r1.data.code } });
    assert.equal(ok.status, 200);
    assert.equal((await b.ops('admin', { action: 'revoke', licenseRef: lic, reason: 'fraude' })).data.ok, true);
    assert.deepEqual((await b.api('GET', '/me', { token: ok.data.token })).data.tiers, ['free']);
    assert.equal((await b.ops('admin', { action: 'revoke', licenseRef: lic })).data.ok, false);
  });

  test('find an order by e-mail or reference', async () => {
    const o = await buy(b, { email: 'findme@example.com' });
    const byMail = await b.ops('admin', { action: 'find', query: 'FindMe@example.com' });
    assert.equal(byMail.data.orders[0].order_ref, o.orderRef);
    const byRef = await b.ops('admin', { action: 'find', query: o.orderRef.toLowerCase() });
    assert.equal(byRef.data.orders[0].status, 'paid');
    assert.ok(!JSON.stringify(byRef.data).includes('code_hash'));
  });

  test('promo code: applied server-side, single use, counted only when paid', async () => {
    const p = await b.ops('admin', { action: 'promo', code: 'LANCEMENT20', percentOff: 20, sku: 'SOCIAL', maxUses: 1 });
    assert.equal(p.data.ok, true);
    const r = await b.api('POST', '/checkout', { body: buyer({ email: 'promo@example.com', promo: 'lancement20' }) });
    assert.equal(r.status, 200);
    assert.deepEqual(b.mollie.last().amount, { currency: 'EUR', value: '7.92' });
    // unpaid: still usable
    assert.equal((await b.api('POST', '/checkout', { body: buyer({ email: 'promo2@example.com', promo: 'LANCEMENT20' }) })).status, 200);
    b.mollie.set(b.mollie.last().id, { status: 'paid' });
    await b.api('POST', '/webhooks/mollie', { form: { id: b.mollie.last().id } });
    const again = await b.api('POST', '/checkout', { body: buyer({ email: 'promo3@example.com', promo: 'LANCEMENT20' }) });
    assert.deepEqual([again.status, again.data.error], [400, 'promo_invalid']);
    assert.equal((await b.api('POST', '/checkout', { body: buyer({ email: 'promo4@example.com', promo: 'FAUX' }) })).data.error, 'promo_invalid');
  });
});

describe('forms', () => {
  test('contact + withdrawal: owner notified, customer acknowledged, sheet updated', async () => {
    const b = await createBackend();
    assert.equal((await b.api('POST', '/contact', { body: { email: 'a@example.com', name: 'A', message: 'court' , consent: true } })).status, 400);
    assert.equal((await b.api('POST', '/contact', { body: { email: 'a@example.com', name: 'A', topic: 'question', message: 'Bonjour, une question sur le pack.', consent: true } })).status, 200);
    assert.equal((await b.api('POST', '/withdrawal', { body: { email: 'a@example.com', name: 'A', orderId: 'bad' } })).status, 400);
    const w = await b.api('POST', '/withdrawal', { body: { email: 'a@example.com', name: 'A', orderId: 'FK-ABCDEFGHJK', orderDate: '2026-12-01' } });
    assert.equal(w.status, 200);
    const jobs = await drain(b);
    assert.equal(jobs.filter((j) => j.type === 'email' && j.to === '__owner__').length, 2);
    const ack = jobs.find((j) => j.topic === 'withdrawal_ack');
    assert.equal(ack.to, 'a@example.com');
    assert.match(ack.subject, /FK-ABCDEFGHJK/);
    assert.equal(jobs.filter((j) => j.type === 'sheet' && j.topic === 'message').length, 2);
    // honeypot
    assert.equal((await b.api('POST', '/contact', { body: { email: 'bot@example.com', message: 'x'.repeat(20), consent: true, website: 'http://spam' } })).status, 200);
    assert.equal((await b.db.one(`select count(*)::int n from messages where email = 'bot@example.com'`)).n, 0);
  });

  test('oversized bodies are refused', async () => {
    const b = await createBackend();
    const r = await b.api('POST', '/contact', { body: { email: 'a@example.com', message: 'x'.repeat(30_000), consent: true } });
    assert.equal(r.status, 413);
  });
});

describe('database lock-down', () => {
  test('anon/authenticated roles cannot read tables or call functions', async () => {
    const b = await createBackend();
    await buy(b);
    for (const role of ['anon', 'authenticated']) {
      await b.db.pg.exec(`set role ${role}`);
      await assert.rejects(b.db.pg.query('select * from licenses'), /permission denied/);
      await assert.rejects(b.db.pg.query('select * from orders'), /permission denied/);
      await assert.rejects(b.db.pg.query(`select fk_health()`), /permission denied/);
      await b.db.pg.exec('reset role');
    }
    const rls = await b.db.all(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
    assert.deepEqual(rls, []);
  });
});
