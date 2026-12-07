// FADEKIT API client. The API is a Supabase Edge Function on another origin; its URL is set at
// build time (FADEKIT_API_URL -> <body data-api>). Without it (e.g. a plain static preview) every
// call resolves to { offline: true } and the UI shows an honest "not connected yet" state.
//
// Device session: after activation the server returns a random session token (256 bits). It is
// kept in localStorage on this device only and sent as a Bearer header. It is NOT an activation
// code: it can be revoked server-side (sign-out, refund, max 5 devices) and the server only stores
// its hash. Activation codes themselves are never stored in the browser.

const SESSION_KEY = 'fadekit:session';
const base = () => document.body?.dataset.api ?? '';

export const session = {
  get() {
    try {
      const v = localStorage.getItem(SESSION_KEY);
      return v && /^[A-Za-z0-9_-]{40,60}$/.test(v) ? v : null;
    } catch {
      return null;
    }
  },
  set(token) {
    try {
      localStorage.setItem(SESSION_KEY, token);
    } catch {
      /* private mode: session lasts for this page only */
    }
  },
  clear() {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
  },
};

/** @returns {Promise<{ok:boolean, status:number, data:any, offline?:boolean}>} */
export async function api(path, opts = {}) {
  const cfg = await getConfig();
  if (!cfg.online) return { ok: false, status: 0, data: null, offline: true };
  const res = await request(path, opts);
  if (res.status === 401 && session.get()) session.clear(); // expired or revoked on the server
  return res;
}

async function request(path, { method = 'GET', body, timeout = 12000, auth = true } = {}) {
  const root = base();
  if (!root) return { ok: false, status: 0, data: null, offline: true };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const headers = { 'x-fadekit': '1' };
  if (body) headers['content-type'] = 'application/json';
  const token = auth ? session.get() : null;
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const res = await fetch(root + path.replace(/^\//, ''), {
      method,
      mode: 'cors',
      credentials: 'omit',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
    const type = res.headers.get('content-type') || '';
    if (!type.includes('application/json')) return { ok: false, status: res.status, data: null, offline: res.status === 0 };
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null, offline: true };
  } finally {
    clearTimeout(timer);
  }
}

let configPromise;
/**
 * Public runtime config from the API: { online, commerceEnabled, mode: 'test'|'live'|null }.
 * Commerce is OFF unless the server explicitly says otherwise.
 */
export function getConfig() {
  configPromise ??= request('config', { timeout: 6000, auth: false }).then((r) =>
    r.ok && r.data?.online ? { online: true, commerceEnabled: r.data.commerceEnabled === true, mode: r.data.mode ?? null } : { online: false, commerceEnabled: false, mode: null },
  );
  return configPromise;
}

/** Only ever redirect the buyer to Mollie's hosted checkout (or the local simulator in dev). */
export function isTrustedCheckoutUrl(href) {
  try {
    const u = new URL(href);
    if (u.protocol === 'https:' && (u.hostname === 'mollie.com' || u.hostname.endsWith('.mollie.com'))) return true;
    const apiOrigin = new URL(base(), location.href).origin;
    return /^(localhost|127\.0\.0\.1)$/.test(u.hostname) && u.origin === apiOrigin;
  } catch {
    return false;
  }
}
