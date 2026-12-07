// Test harness for the API: the REAL SQL migration on an in-process Postgres (PGlite), the REAL
// handler, a simulated Mollie API and a simulated Storage. No network, no account needed.
import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
import { createHandler } from '../../supabase/functions/api/handler.js';
import { b64url, hmacHex, randomToken } from '../../supabase/functions/api/lib/crypto.js';

const MIGRATIONS = new URL('../../supabase/migrations/', import.meta.url);

export async function createTestDb() {
  const pg = new PGlite();
  // Supabase roles, so the migration's grants/revokes run as in production.
  await pg.exec('create role anon; create role authenticated; create role service_role;');
  for (const f of (await readdir(MIGRATIONS)).filter((n) => n.endsWith('.sql')).sort()) {
    await pg.exec(await readFile(new URL(f, MIGRATIONS), 'utf8'));
  }
  const types = new Map();
  async function argTypes(name) {
    if (!types.has(name)) {
      const r = await pg.query(
        `select p.proargnames as names, array(select format_type(t, null) from unnest(p.proargtypes::oid[]) t) as types
         from pg_proc p where p.proname = $1`,
        [name],
      );
      if (!r.rows.length) throw new Error(`no function ${name}`);
      const { names, types: ts } = r.rows[0];
      types.set(name, Object.fromEntries((names ?? []).map((n, i) => [n, ts[i]])));
    }
    return types.get(name);
  }
  // Same contract as PostgREST's POST /rest/v1/rpc/<fn> with named JSON arguments.
  async function rpc(name, args = {}) {
    const t = await argTypes(name);
    const params = [];
    const parts = [];
    for (const [k, v] of Object.entries(args)) {
      if (!(k in t)) throw new Error(`${name}: unknown argument ${k}`);
      let val = v;
      if (Array.isArray(v)) val = `{${v.map((x) => `"${String(x).replace(/"/g, '\\"')}"`).join(',')}}`;
      else if (v && typeof v === 'object') val = JSON.stringify(v);
      params.push(val ?? null);
      parts.push(`${k} => $${params.length}::${t[k]}`);
    }
    const r = await pg.query(`select ${name}(${parts.join(', ')}) as r`, params);
    return r.rows[0]?.r ?? null;
  }
  const one = async (sql, p = []) => (await pg.query(sql, p)).rows[0];
  const all = async (sql, p = []) => (await pg.query(sql, p)).rows;
  return { pg, rpc, one, all };
}

/** Simulated Mollie Payments API (only what the handler uses). */
export function createFakeMollie() {
  const payments = new Map();
  let seq = 0;
  let down = false;
  const toValue = (c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
  async function fetchImpl(url, init = {}) {
    const u = new URL(url);
    if (u.hostname !== 'api.mollie.com') throw new Error(`unexpected fetch ${url}`);
    if (down) return new Response('{"title":"Service Unavailable"}', { status: 503 });
    if (!/^Bearer test_/.test(init.headers?.authorization ?? '')) return new Response('{"title":"Unauthorized"}', { status: 401 });
    if (init.method === 'POST' && u.pathname === '/v2/payments') {
      const b = JSON.parse(init.body);
      const id = `tr_test${String(++seq).padStart(6, '0')}`;
      const p = { resource: 'payment', id, mode: 'test', status: 'open', amount: b.amount, description: b.description, metadata: b.metadata, method: null, redirectUrl: b.redirectUrl, cancelUrl: b.cancelUrl, webhookUrl: b.webhookUrl, _links: { checkout: { href: `https://www.mollie.com/checkout/select-method/${id}` } } };
      payments.set(id, p);
      return Response.json(p, { status: 201 });
    }
    const m = /^\/v2\/payments\/(.+)$/.exec(u.pathname);
    if (init.method === 'GET' && m) {
      const p = payments.get(decodeURIComponent(m[1]));
      return p ? Response.json(p) : new Response('{"title":"Not Found"}', { status: 404 });
    }
    return new Response('{}', { status: 404 });
  }
  return {
    fetch: fetchImpl,
    payments,
    last: () => [...payments.values()].at(-1),
    setDown: (v) => (down = v),
    /** Simulate what the customer/bank does on Mollie's side. */
    set(id, patch) {
      const p = payments.get(id);
      Object.assign(p, patch);
      if (patch.refundedCents != null) p.amountRefunded = { currency: 'EUR', value: toValue(patch.refundedCents) };
      if (patch.chargedBackCents != null) p.amountChargedBack = { currency: 'EUR', value: toValue(patch.chargedBackCents) };
      return p;
    },
  };
}

export function createFakeStorage() {
  return { signed: [], async signUrl(path, expiresIn) { this.signed.push(path); return `https://storage.test/signed/${path}?expires=${expiresIn}&token=x`; } };
}

export const TEST_ENV = {
  SITE_URL: 'https://fadekit.test/',
  SUPABASE_URL: 'https://proj.supabase.test',
  ALLOWED_ORIGINS: 'https://fadekit.test',
  COMMERCE_ENABLED: 'true',
  MOLLIE_API_KEY: 'test_' + 'x'.repeat(30),
  FK_CODE_PEPPER: 'pepper-' + 'p'.repeat(40),
  FK_OUTBOX_KEY: b64url(new Uint8Array(32).fill(7)),
  FK_OPS_SECRET: 'ops-' + 's'.repeat(40),
};

export async function createBackend(envOverrides = {}) {
  const db = await createTestDb();
  const mollie = createFakeMollie();
  const storage = createFakeStorage();
  const env = { ...TEST_ENV, ...envOverrides };
  const handle = createHandler(env, { db, storage, fetch: mollie.fetch });
  let ip = 0;
  const api = async (method, path, { body, token, form, headers = {}, fromIp } = {}) => {
    const h = { 'x-forwarded-for': fromIp ?? `10.0.0.${(ip++ % 250) + 1}`, origin: 'https://fadekit.test', ...headers };
    let payload;
    if (form) {
      h['content-type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(form).toString();
    } else if (body !== undefined) {
      h['content-type'] = 'application/json';
      payload = typeof body === 'string' ? body : JSON.stringify(body);
    }
    if (token) h.authorization = `Bearer ${token}`;
    const res = await handle(new Request(`https://proj.supabase.test/functions/v1/api${path}`, { method, headers: h, body: payload }));
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data, headers: res.headers };
  };
  /** Signed call as the Apps Script worker does it. */
  const ops = async (action, body = {}, { secret = env.FK_OPS_SECRET, ts = Math.floor(Date.now() / 1000), nonce = randomToken(18) } = {}) => {
    const text = JSON.stringify(body);
    const sig = await hmacHex(secret, `${ts}.${nonce}.${`/ops/${action}`}.${text}`);
    return api('POST', `/ops/${action}`, { body: text, headers: { 'x-fk-ts': String(ts), 'x-fk-nonce': nonce, 'x-fk-sig': sig } });
  };
  return { db, mollie, storage, env, handle, api, ops };
}

export const buyer = (over = {}) => ({ sku: 'SOCIAL', email: 'client@example.com', lang: 'fr', acceptTerms: true, immediateAccess: true, termsVersion: '2026-12-07', ...over });
