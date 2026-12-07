// FADEKIT API — one Supabase Edge Function, plain JavaScript, Web-standard Request/Response.
// Pure module: all I/O is injected (db, storage, fetch) so the same code runs in Deno (prod)
// and in Node tests against a real Postgres (PGlite) and a simulated Mollie.
//
// Routes (prefix /functions/v1/api):
//   GET  /config                     public runtime config (commerce on/off, test/live)
//   POST /checkout                   create order + Mollie payment -> checkout URL
//   POST /orders/status              success page polling (needs the checkout status token)
//   POST /webhooks/mollie            Mollie webhook (id only; status re-fetched from Mollie)
//   POST /activate                   e-mail + activation code -> device session
//   POST /recover/request|consume    access recovery by e-mail link
//   GET  /me · POST /signout         library / session
//   GET  /templates/:id              premium template source (entitlement checked)
//   GET  /files/:id?lang=            signed URL to a private file (entitlement checked)
//   POST /contact · /withdrawal      forms
//   POST /ops/pull|ack|admin         Apps Script worker + owner tools (HMAC-signed)

import { PRODUCTS, isSellable } from '../_shared/catalog.js';
import { generateCode, normalizeCode, hashCode, hashToken, hashIp, randomToken, orderRef, licenseRef, encryptSecret, decryptSecret, hmacHex, safeEqual, maskEmail } from './lib/crypto.js';
import { createMollie, mapPayment, keyMode } from './lib/mollie.js';
import { licenseEmail, recoveryEmail, withdrawalAckEmail, ownerEmail } from './lib/email.js';

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{2,}$/;
const SESSION_DAYS = 180;
const RECOVERY_TTL_MIN = 30;
const MAX_BODY = 20_000;

export function createHandler(env, deps) {
  const { db, storage } = deps;
  const fetchImpl = deps.fetch ?? fetch;
  const pepper = env.FK_CODE_PEPPER;
  const outboxKey = env.FK_OUTBOX_KEY;
  const site = (env.SITE_URL ?? '').replace(/\/?$/, '/');
  const apiUrl = (env.FK_API_URL ?? `${env.SUPABASE_URL}/functions/v1/api`).replace(/\/$/, '');
  const origins = new Set(String(env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  const mollieMode = keyMode(env.MOLLIE_API_KEY);
  const liveAllowed = env.ALLOW_LIVE_PAYMENTS === 'true';
  const commerceOn = env.COMMERCE_ENABLED === 'true' && Boolean(mollieMode) && (mollieMode === 'test' || liveAllowed);
  const mollie = env.MOLLIE_API_KEY ? createMollie({ apiKey: env.MOLLIE_API_KEY, fetchImpl }) : null;
  const rpc = (name, args) => db.rpc(name, args);

  /* ------------------------------------------------------------ http helpers */
  function corsHeaders(req) {
    const o = req.headers.get('origin');
    if (!o || !origins.has(o)) return {};
    return { 'access-control-allow-origin': o, vary: 'Origin', 'access-control-allow-headers': 'content-type, authorization, x-fadekit', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '600' };
  }
  const base = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  const json = (req, status, body) => new Response(JSON.stringify(body), { status, headers: { ...base, ...corsHeaders(req) } });

  async function readBody(req) {
    const text = await req.text();
    if (text.length > MAX_BODY) throw Object.assign(new Error('too_large'), { status: 413 });
    return text;
  }
  async function readJson(req) {
    const text = await readBody(req);
    try {
      const v = JSON.parse(text || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch {
      throw Object.assign(new Error('bad_json'), { status: 400 });
    }
  }
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const ipOf = (req) => (req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'unknown').split(',')[0].trim();

  async function limited(req, scope, windowSec, limit, extraKey) {
    const keys = [`${scope}:ip:${await hashIp(pepper, ipOf(req))}`];
    if (extraKey) keys.push(`${scope}:k:${await hashIp(pepper, extraKey)}`);
    for (const k of keys) if (!(await rpc('fk_rate_hit', { p_key: k, p_window_seconds: windowSec, p_limit: limit }))) return true;
    return false;
  }

  async function session(req) {
    const m = /^Bearer ([A-Za-z0-9_-]{40,60})$/.exec(req.headers.get('authorization') ?? '');
    if (!m) return null;
    const s = await rpc('fk_session', { p_token_hash: await hashToken(pepper, m[1]) });
    return s?.ok ? s : null;
  }

  /* ------------------------------------------------------------ routes */
  async function config(req) {
    return json(req, 200, { online: true, commerceEnabled: commerceOn, mode: commerceOn ? mollieMode : null, emailEnabled: true });
  }

  async function checkout(req) {
    const b = await readJson(req);
    if (!commerceOn) return json(req, 403, { error: 'commerce_disabled' });
    if (b.website) return json(req, 400, { error: 'invalid' }); // honeypot
    const sku = str(b.sku, 10).toUpperCase();
    const email = str(b.email, 254).toLowerCase();
    const lang = b.lang === 'en' ? 'en' : 'fr';
    if (!PRODUCTS[sku] || !isSellable(sku)) return json(req, 400, { error: 'not_sellable' });
    if (!EMAIL_RE.test(email)) return json(req, 400, { error: 'email' });
    if (b.acceptTerms !== true) return json(req, 400, { error: 'terms' });
    const buyerType = b.buyerType === 'business' ? 'business' : 'consumer';
    if (buyerType === 'business' && str(b.company, 120).length < 2) return json(req, 400, { error: 'company' });
    if (await limited(req, 'checkout', 600, 8, email)) return json(req, 429, { error: 'rate' });

    const promo = str(b.promo, 40);
    const statusToken = randomToken();
    const ref = orderRef();
    const created = await rpc('fk_create_order', {
      p_order_ref: ref,
      p_email: email,
      p_lang: lang,
      p_sku: sku,
      p_list_price_cents: PRODUCTS[sku].priceCents,
      p_promo_hash: promo ? await hmacHex(pepper, `promo:${promo.toUpperCase().replace(/\s/g, '')}`) : null,
      p_status_token_hash: await hashToken(pepper, statusToken),
      p_buyer_type: buyerType,
      p_company: buyerType === 'business' ? str(b.company, 120) : '',
      p_vat_number: buyerType === 'business' ? str(b.vatNumber, 20) : '',
      p_address: buyerType === 'business' ? str(b.address, 300) : '',
      p_terms_version: str(b.termsVersion, 40) || 'unknown',
      p_immediate_access: b.immediateAccess === true,
      p_marketing: b.marketing === true,
    });
    if (!created?.ok) return json(req, 400, { error: created?.error ?? 'invalid' });
    if (created.amount_cents < 50) return json(req, 400, { error: 'promo_invalid' });

    const paths = lang === 'en' ? ['en/order/success/', 'en/order/cancelled/'] : ['commande/succes/', 'commande/annulee/'];
    try {
      const p = await mollie.createPayment({
        amountCents: created.amount_cents,
        description: `FADEKIT ${PRODUCTS[sku].name} — ${ref}`,
        redirectUrl: site + paths[0],
        cancelUrl: site + paths[1],
        webhookUrl: `${apiUrl}/webhooks/mollie`,
        locale: lang === 'en' ? 'en_US' : 'fr_BE',
        methods: String(env.MOLLIE_METHODS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
        metadata: { order_ref: ref },
      });
      if (p.mode === 'live' && !liveAllowed) throw new Error('live payment refused by guard');
      await rpc('fk_attach_payment', { p_order_ref: ref, p_payment_id: p.id, p_mode: p.mode });
      if (!/^https:\/\/([a-z0-9-]+\.)*mollie\.com\//.test(p.checkoutUrl)) throw new Error('unexpected checkout host');
      return json(req, 200, { checkoutUrl: p.checkoutUrl, orderRef: ref, statusToken });
    } catch (e) {
      await rpc('fk_order_fail', { p_order_ref: ref, p_error: String(e.message) });
      return json(req, 502, { error: 'payment_start' });
    }
  }

  async function orderStatus(req) {
    const b = await readJson(req);
    const ref = str(b.orderRef, 20).toUpperCase();
    const token = str(b.statusToken, 64);
    if (!/^FK-[0-9A-Z]{10}$/.test(ref) || token.length < 40) return json(req, 400, { error: 'invalid' });
    if (await limited(req, 'status', 60, 40)) return json(req, 429, { error: 'rate' });
    const s = await rpc('fk_order_status', { p_order_ref: ref, p_status_token_hash: await hashToken(pepper, token) });
    if (!s?.ok) return json(req, 404, { error: 'not_found' });
    return json(req, 200, { orderRef: s.order_ref, status: s.status, sku: s.sku, email: maskEmail(s.email), accessFrom: s.access_from, licenseIssued: s.license });
  }

  async function mollieWebhook(req) {
    const text = await readBody(req);
    const id = new URLSearchParams(text).get('id') ?? '';
    if (!/^tr_[A-Za-z0-9]{4,40}$/.test(id)) return new Response('ok', { status: 200 }); // nothing to do; don't leak info
    if (!mollie) return new Response('not configured', { status: 503 });
    let p;
    try {
      p = mapPayment(await mollie.getPayment(id)); // the ONLY source of truth for the status
    } catch (e) {
      if (e.status === 404) return new Response('ok', { status: 200 });
      return new Response('retry', { status: 503 }); // Mollie retries later
    }
    if (p.mode === 'live' && !liveAllowed) {
      await rpc('fk_log_webhook', { p_provider: 'mollie', p_id: id, p_result: 'ignored_live_guard' });
      return new Response('ok', { status: 200 });
    }
    if (p.currency !== 'EUR' || !Number.isInteger(p.amountCents)) return new Response('ok', { status: 200 });

    // A licence is prepared on every call; the database keeps it only if THIS call makes the order paid.
    const code = generateCode();
    const res = await rpc('fk_apply_payment', {
      p_payment_id: p.id,
      p_status: p.status,
      p_mode: p.mode,
      p_method: p.method,
      p_amount_cents: p.amountCents,
      p_refunded_cents: p.refundedCents,
      p_charged_back: p.chargedBack,
      p_fee_estimate_cents: p.feeEstimateCents,
      p_new_license_ref: licenseRef(),
      p_new_code_hash: await hashCode(pepper, code),
      p_new_secret_enc: await encryptSecret(outboxKey, code),
    });
    await rpc('fk_log_webhook', { p_provider: 'mollie', p_id: id, p_result: res?.ok ? `${res.previous}->${res.status}${res.license_created ? ' +license' : ''}${res.license_revoked ? ' -license' : ''}` : res?.error });
    return new Response('ok', { status: 200 });
  }

  async function activate(req) {
    const b = await readJson(req);
    const email = str(b.email, 254).toLowerCase();
    const code = normalizeCode(str(b.code, 64));
    if (await limited(req, 'activate', 900, 10, email || 'none')) return json(req, 429, { error: 'rate' });
    if (!EMAIL_RE.test(email) || !code) return json(req, 400, { error: 'invalid' });
    const token = randomToken();
    const r = await rpc('fk_activate', { p_email: email, p_code_hash: await hashCode(pepper, code), p_session_hash: await hashToken(pepper, token), p_session_days: SESSION_DAYS });
    if (!r?.ok) return json(req, r?.error === 'revoked' ? 403 : 400, { error: r?.error ?? 'invalid' });
    return json(req, 200, { token, sku: r.sku, firstActivation: r.first_activation, accessFrom: r.access_from });
  }

  async function recoverRequest(req) {
    const b = await readJson(req);
    const email = str(b.email, 254).toLowerCase();
    if (b.website) return json(req, 202, { ok: true });
    if (!EMAIL_RE.test(email)) return json(req, 400, { error: 'invalid' });
    if (await limited(req, 'recover', 3600, 4, email)) return json(req, 429, { error: 'rate' });
    const token = randomToken();
    await rpc('fk_recovery_request', { p_email: email, p_token_hash: await hashToken(pepper, token), p_secret_enc: await encryptSecret(outboxKey, token), p_ttl_minutes: RECOVERY_TTL_MIN });
    return json(req, 202, { ok: true }); // identical answer whether or not the address has purchases
  }

  async function recoverConsume(req) {
    const b = await readJson(req);
    const token = str(b.token, 64);
    if (await limited(req, 'consume', 900, 10)) return json(req, 429, { error: 'rate' });
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return json(req, 400, { error: 'invalid' });
    const s = randomToken();
    const r = await rpc('fk_recovery_consume', { p_token_hash: await hashToken(pepper, token), p_session_hash: await hashToken(pepper, s), p_session_days: SESSION_DAYS });
    if (!r?.ok) return json(req, 400, { error: 'invalid' });
    return json(req, 200, { token: s });
  }

  async function me(req) {
    const s = await session(req);
    if (!s) return json(req, 401, { error: 'unauthorized' });
    const lang = new URL(req.url).searchParams.get('lang') === 'en' ? 'en' : s.lang;
    const files = await rpc('fk_files_for', { p_tiers: s.tiers, p_lang: lang });
    return json(req, 200, { email: maskEmail(s.email), tiers: s.tiers, licenses: s.licenses, files });
  }

  async function signout(req) {
    const m = /^Bearer ([A-Za-z0-9_-]{40,60})$/.exec(req.headers.get('authorization') ?? '');
    if (m) await rpc('fk_signout', { p_token_hash: await hashToken(pepper, m[1]) });
    return json(req, 200, { ok: true });
  }

  async function template(req, id) {
    if (!/^[a-z0-9-]{3,60}$/.test(id)) return json(req, 404, { error: 'not_found' });
    const t = await rpc('fk_premium_template', { p_id: id });
    if (!t?.ok) return json(req, 404, { error: 'not_found' });
    const s = await session(req);
    if (!s || !s.tiers.includes(t.tier)) return json(req, 403, { error: 'locked' });
    return json(req, 200, t.data);
  }

  async function file(req, id) {
    const lang = new URL(req.url).searchParams.get('lang') === 'en' ? 'en' : 'fr';
    const s = await session(req);
    if (!s) return json(req, 401, { error: 'unauthorized' });
    if (await limited(req, 'files', 3600, 60)) return json(req, 429, { error: 'rate' });
    const f = await rpc('fk_premium_file', { p_id: id, p_lang: lang });
    if (!f?.ok) return json(req, 404, { error: 'not_found' });
    const need = PRODUCTS[f.sku]?.tiers?.at(-1);
    if (!need || !s.tiers.includes(need)) return json(req, 403, { error: 'locked' });
    return json(req, 200, { url: await storage.signUrl(f.path, 120, f.path.split('/').pop()) });
  }

  async function message(req, kind) {
    const b = await readJson(req);
    if (b.website) return json(req, 200, { ok: true });
    const email = str(b.email, 254).toLowerCase();
    if (!EMAIL_RE.test(email)) return json(req, 400, { error: 'email' });
    if (await limited(req, kind, 3600, 5)) return json(req, 429, { error: 'rate' });
    const orderId = str(b.orderId, 20).toUpperCase();
    if (kind === 'withdrawal' && !/^FK-[0-9A-Z]{6,32}$/.test(orderId)) return json(req, 400, { error: 'order' });
    if (kind === 'contact' && (str(b.message, 3000).length < 10 || b.consent !== true)) return json(req, 400, { error: 'message' });
    const r = await rpc('fk_save_message', { p_kind: kind, p_email: email, p_name: str(b.name, 120), p_order_ref: orderId, p_topic: str(b.topic, 40), p_body: str(b.message, 3000) || (kind === 'withdrawal' ? `Date de commande: ${str(b.orderDate, 20)}` : ''), p_lang: b.lang === 'en' ? 'en' : 'fr' });
    return json(req, 200, { ok: true, receivedAt: r.received_at });
  }

  /* ------------------------------------------------------------ ops (Apps Script, HMAC) */
  async function verifyOps(req, path, body) {
    const ts = Number(req.headers.get('x-fk-ts'));
    const nonce = req.headers.get('x-fk-nonce') ?? '';
    const sig = req.headers.get('x-fk-sig') ?? '';
    if (!env.FK_OPS_SECRET || !Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300 || !/^[A-Za-z0-9_-]{16,64}$/.test(nonce)) return false;
    const expected = await hmacHex(env.FK_OPS_SECRET, `${ts}.${nonce}.${path}.${body}`);
    if (!safeEqual(expected, sig)) return false;
    return rpc('fk_use_nonce', { p_nonce: nonce }); // replay protection
  }

  async function renderJob(j) {
    if (j.kind === 'sheet') return { id: j.id, type: 'sheet', topic: j.topic, ref: j.ref, payload: j.payload };
    const d = j.payload;
    let mail;
    if (j.topic === 'license') mail = licenseEmail({ env: { ...env, SITE_URL: site }, payload: d, code: await decryptSecret(outboxKey, j.secret_enc) });
    else if (j.topic === 'recovery') mail = recoveryEmail({ env: { ...env, SITE_URL: site }, payload: d, token: await decryptSecret(outboxKey, j.secret_enc) });
    else if (j.topic === 'withdrawal_ack') mail = withdrawalAckEmail({ env: { ...env, SITE_URL: site }, payload: d });
    else mail = ownerEmail({ topic: j.topic, payload: d });
    return { id: j.id, type: 'email', topic: j.topic, ref: j.ref, to: d.to, replyTo: d.reply_to ?? null, ...mail };
  }

  async function ops(req, action) {
    const path = `/ops/${action}`;
    const text = await readBody(req);
    if (!(await verifyOps(req, path, text))) return json(req, 401, { error: 'unauthorized' });
    const b = text ? JSON.parse(text) : {};
    if (action === 'pull') {
      const jobs = await rpc('fk_outbox_lease', { p_limit: Math.min(Number(b.limit) || 20, 50), p_lease_seconds: 300 });
      const out = [];
      for (const j of jobs) {
        try {
          out.push(await renderJob(j));
        } catch (e) {
          await rpc('fk_outbox_ack', { p_id: j.id, p_ok: false, p_error: `render: ${e.message}`, p_deferred: false });
        }
      }
      return json(req, 200, { jobs: out });
    }
    if (action === 'ack') {
      for (const r of Array.isArray(b.results) ? b.results.slice(0, 100) : []) {
        await rpc('fk_outbox_ack', { p_id: Number(r.id), p_ok: r.ok === true, p_error: str(r.error, 300), p_deferred: r.deferred === true });
      }
      return json(req, 200, { ok: true });
    }
    if (action === 'admin') return json(req, 200, await admin(b));
    return json(req, 404, { error: 'not_found' });
  }

  async function admin(b) {
    switch (b.action) {
      case 'health':
        return rpc('fk_health', {});
      case 'find':
        return { ok: true, orders: await rpc('fk_admin_find', { p_query: str(b.query, 254) }) };
      case 'rotate': {
        const code = generateCode();
        const r = await rpc('fk_admin_rotate', { p_license_ref: str(b.licenseRef, 20), p_code_hash: await hashCode(pepper, code), p_secret_enc: await encryptSecret(outboxKey, code), p_send_email: b.sendEmail !== false });
        return r.ok ? { ...r, code } : r;
      }
      case 'revoke':
        return rpc('fk_admin_revoke', { p_license_ref: str(b.licenseRef, 20), p_reason: str(b.reason, 200) || 'owner' });
      case 'gift': {
        const email = str(b.email, 254).toLowerCase();
        const sku = str(b.sku, 10).toUpperCase();
        if (!EMAIL_RE.test(email) || !['SOCIAL', 'PRO'].includes(sku)) return { ok: false, error: 'invalid' };
        const code = generateCode();
        const r = await rpc('fk_admin_gift', { p_email: email, p_lang: b.lang === 'en' ? 'en' : 'fr', p_sku: sku, p_license_ref: licenseRef(), p_code_hash: await hashCode(pepper, code), p_secret_enc: await encryptSecret(outboxKey, code), p_send_email: b.sendEmail !== false, p_note: str(b.note, 200) });
        return r.ok ? { ...r, code } : r;
      }
      case 'promo': {
        const code = str(b.code, 40).toUpperCase().replace(/\s/g, '') || `FK${generateCode().slice(5, 14).replace(/-/g, '')}`;
        const pct = Number(b.percentOff) || null;
        const amt = Number(b.amountOffCents) || null;
        if (!/^[A-Z0-9-]{4,40}$/.test(code) || (pct && (pct < 1 || pct > 90)) || (!pct && !amt)) return { ok: false, error: 'invalid' };
        const r = await rpc('fk_admin_promo', { p_code_hash: await hmacHex(pepper, `promo:${code}`), p_label: str(b.label, 80) || code.slice(0, 3) + '…', p_sku: b.sku ? str(b.sku, 10).toUpperCase() : null, p_percent_off: pct, p_amount_off_cents: pct ? null : amt, p_max_uses: Math.max(1, Number(b.maxUses) || 1), p_expires_at: b.expiresAt || null });
        return r.ok ? { ...r, code } : r;
      }
      default:
        return { ok: false, error: 'unknown_action' };
    }
  }

  /* ------------------------------------------------------------ router */
  return async function handle(req) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^.*?\/api(?=\/|$)/, '') || '/';
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
      if (req.method === 'GET') {
        if (path === '/config' || path === '/config.json') return await config(req);
        if (path === '/me') return await me(req);
        let m;
        if ((m = /^\/templates\/([^/]+)$/.exec(path))) return await template(req, m[1]);
        if ((m = /^\/files\/([a-z0-9-]{2,40})$/.exec(path))) return await file(req, m[1]);
        if (path === '/health') return json(req, 200, { ok: true });
      }
      if (req.method === 'POST') {
        if (path === '/webhooks/mollie') return await mollieWebhook(req);
        if (path === '/checkout') return await checkout(req);
        if (path === '/orders/status') return await orderStatus(req);
        if (path === '/activate') return await activate(req);
        if (path === '/recover/request') return await recoverRequest(req);
        if (path === '/recover/consume') return await recoverConsume(req);
        if (path === '/signout') return await signout(req);
        if (path === '/contact') return await message(req, 'contact');
        if (path === '/withdrawal') return await message(req, 'withdrawal');
        const m = /^\/ops\/(pull|ack|admin)$/.exec(path);
        if (m) return await ops(req, m[1]);
      }
      return json(req, 404, { error: 'not_found' });
    } catch (e) {
      if (e.status) return json(req, e.status, { error: e.message });
      console.error('api error', path, e?.message);
      return json(req, 500, { error: 'server' });
    }
  };
}
