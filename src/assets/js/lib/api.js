// Tiny same-origin API client. On a static host (GitHub Pages) there is no API:
// every call resolves to { offline: true } and the UI shows the "not connected yet" state.

const base = () => document.body?.dataset.api ?? './api/';

/** @returns {Promise<{ok:boolean, status:number, data:any, offline?:boolean}>} */
export async function api(path, opts = {}) {
  const cfg = await getConfig();
  if (!cfg.online) return { ok: false, status: 0, data: null, offline: true };
  return request(path, opts);
}

async function request(path, { method = 'GET', body, timeout = 10000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(base() + path.replace(/^\//, ''), {
      method,
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json', 'x-fadekit': '1' } : { 'x-fadekit': '1' },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
      cache: 'no-store',
    });
    const type = res.headers.get('content-type') || '';
    if (!type.includes('application/json')) return { ok: false, status: res.status, data: null, offline: true };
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
 * Public runtime config. On a static host, dist/api/config.json says { static: true } and the
 * site stays in demo mode. On Cloudflare, the Worker answers this path dynamically.
 * Commerce is OFF unless the server explicitly says otherwise.
 */
export function getConfig() {
  configPromise ??= request('config.json', { timeout: 5000 }).then((r) =>
    r.ok && r.data && !r.data.static ? { online: true, ...r.data } : { online: false, commerceEnabled: false, emailEnabled: false },
  );
  return configPromise;
}
