// Production adapters: Supabase PostgREST (RPC) and Storage, over plain fetch with the service key.
// The service key only lives in the Edge Function environment (never in the browser or the repo).

function authHeaders(key) {
  const h = { apikey: key, 'content-type': 'application/json' };
  if (/^eyJ/.test(key)) h.authorization = `Bearer ${key}`; // legacy JWT service_role key
  return h;
}

export function createRestDb({ url, key, fetchImpl = fetch }) {
  if (!url || !key) throw new Error('SUPABASE_URL and a service key are required');
  return {
    async rpc(name, args = {}) {
      const res = await fetchImpl(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers: authHeaders(key), body: JSON.stringify(args) });
      const text = await res.text();
      if (!res.ok) throw new Error(`rpc ${name} ${res.status}: ${text.slice(0, 200)}`);
      return text ? JSON.parse(text) : null;
    },
  };
}

export function createStorage({ url, key, bucket, fetchImpl = fetch }) {
  return {
    /** Short-lived signed download URL for a private object. */
    async signUrl(path, expiresIn = 120, downloadName) {
      const res = await fetchImpl(`${url}/storage/v1/object/sign/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'POST',
        headers: authHeaders(key),
        body: JSON.stringify({ expiresIn }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.signedURL) throw new Error(`storage sign ${res.status}`);
      const u = new URL(`${url}/storage/v1${data.signedURL}`);
      if (downloadName) u.searchParams.set('download', downloadName);
      return u.toString();
    },
  };
}
