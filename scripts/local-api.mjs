// Local, account-free simulation of the whole backend, for development and end-to-end tests:
//   - the REAL API handler (supabase/functions/api/handler.js)
//   - the REAL SQL schema on an in-memory Postgres (PGlite)
//   - a simulated Mollie checkout page (test buttons: paid / failed / canceled / expired)
//   - a simulated Apps Script worker that "sends" e-mails into a local inbox (/__mail)
// Nothing leaves the machine. Data is lost when the process stops.
//
//   npm run api:local            -> http://localhost:8787
//   FADEKIT_API_URL=http://localhost:8787/functions/v1/api npm run dev
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../supabase/functions/api/handler.js';
import { b64url, hmacHex, randomToken } from '../supabase/functions/api/lib/crypto.js';
import { createTestDb, createFakeMollie } from '../tests/helpers/backend.mjs';
import { loadPremium, premiumRows } from './lib/premium.mjs';
import freeTemplates from '../templates/free/index.mjs';
import { premium as premiumMeta } from '../templates/catalog.mjs';

const PORT = Number(process.env.PORT ?? 8787);
const SITE = process.env.SITE_URL ?? 'http://localhost:8080/';
const ORIGIN = `http://localhost:${PORT}`;
const API = `${ORIGIN}/functions/v1/api`;
const root = fileURLToPath(new URL('..', import.meta.url));

const env = {
  SITE_URL: SITE,
  FK_API_URL: API,
  SUPABASE_URL: ORIGIN,
  ALLOWED_ORIGINS: [new URL(SITE).origin, new URL(SITE).origin.replace('localhost', '127.0.0.1')].join(','),
  COMMERCE_ENABLED: process.env.COMMERCE_ENABLED ?? 'true',
  MOLLIE_API_KEY: 'test_local' + randomToken(12),
  FK_CODE_PEPPER: randomToken(32),
  FK_OUTBOX_KEY: b64url(crypto.getRandomValues(new Uint8Array(32))),
  FK_OPS_SECRET: randomToken(32),
  FK_SELLER_LINE: '[Identité du vendeur à compléter] — environnement local de test',
};

const db = await createTestDb();
const mollie = createFakeMollie();
const premium = await loadPremium(root);
const rows = premium.available ? premiumRows(premium) : fixtureRows();

/** Public clone / CI: no private content. Use clearly fake stand-ins (built from a FREE template). */
function fixtureRows() {
  const base = freeTemplates[0];
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n').toString('base64');
  const files = [];
  for (const [id, sku] of [['guide-social', 'SOCIAL'], ['legendes-30', 'SOCIAL']]) for (const lang of ['fr', 'en']) files.push({ id, lang, sku, path: `${sku.toLowerCase()}/${lang}/fixture-${id}-${lang}.pdf`, name: `[FIXTURE] ${id} (${lang})`, size_bytes: 120, base64: pdf });
  return { templates: premiumMeta.map((m) => ({ id: m.id, tier: m.tier, data: { ...base, id: m.id, tier: m.tier, category: m.category, name: m.name } })), files };
}
for (const t of rows.templates) await db.pg.query('insert into premium_templates(id, tier, data) values ($1, $2, $3)', [t.id, t.tier, JSON.stringify(t.data)]);
for (const f of rows.files) await db.pg.query('insert into premium_files(id, lang, sku, path, name, size_bytes) values ($1,$2,$3,$4,$5,$6)', [f.id, f.lang, f.sku, f.path, f.name, f.size_bytes]);

const signedFiles = new Map(); // token -> path
const storage = {
  async signUrl(p, expiresIn, downloadName) {
    const t = randomToken(16);
    signedFiles.set(t, { p, until: Date.now() + expiresIn * 1000 });
    return `${ORIGIN}/__storage/${t}/${encodeURIComponent(downloadName ?? path.basename(p))}`;
  },
};

const handle = createHandler(env, { db, storage, fetch: mollie.fetch });

/* ---------- simulated Apps Script worker: pulls the outbox every 2 s into a local inbox ---------- */
const inbox = [];
const sheet = [];
async function opsCall(action, body) {
  const text = JSON.stringify(body);
  const ts = Math.floor(Date.now() / 1000);
  const nonce = randomToken(18);
  const sig = await hmacHex(env.FK_OPS_SECRET, `${ts}.${nonce}./ops/${action}.${text}`);
  const res = await handle(new Request(`${API}/ops/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-fk-ts': String(ts), 'x-fk-nonce': nonce, 'x-fk-sig': sig }, body: text }));
  return res.json();
}
async function workerTick() {
  const { jobs = [] } = await opsCall('pull', { limit: 50 });
  if (!jobs.length) return;
  for (const j of jobs) (j.type === 'email' ? inbox : sheet).unshift({ ...j, at: new Date().toISOString(), to: j.to === '__owner__' ? 'owner@local.test' : j.to });
  await opsCall('ack', { results: jobs.map((j) => ({ id: j.id, ok: true })) });
}
setInterval(() => workerTick().catch((e) => console.error('worker', e.message)), 2000).unref();

/* ---------- http ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (title, body) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;background:#101110;color:#f5f4ee;margin:0;padding:32px;max-width:760px;margin:auto}button{font:inherit;font-weight:700;border:0;border-radius:999px;padding:12px 20px;margin:6px 6px 0 0;cursor:pointer}.pay{background:#d9fa63}.ko{background:#2a2c29;color:#f5f4ee}.box{background:#181a18;border:1px solid #30332f;border-radius:14px;padding:24px;margin:16px 0}small{color:#a4a7a1}iframe{width:100%;height:520px;border:0;border-radius:10px;background:#101110}</style></head><body>${body}</body></html>`;

async function toWebRequest(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  headers.set('x-forwarded-for', req.socket.remoteAddress ?? '127.0.0.1');
  return new Request(`${ORIGIN}${req.url}`, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
}

async function send(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, ORIGIN);
    if (url.pathname.startsWith('/functions/v1/api')) {
      const r = await handle(await toWebRequest(req));
      // point the simulated Mollie checkout to the local test page
      if (url.pathname.endsWith('/checkout') && r.status === 200) {
        const data = await r.json();
        data.checkoutUrl = `${ORIGIN}/__mollie/checkout/${data.checkoutUrl.split('/').pop()}`;
        return send(res, Response.json(data, { headers: r.headers }));
      }
      return send(res, r);
    }
    let m;
    if ((m = /^\/__mollie\/checkout\/(tr_\w+)$/.exec(url.pathname))) {
      const p = mollie.payments.get(m[1]);
      if (!p) return send(res, new Response('unknown payment', { status: 404 }));
      if (req.method === 'POST') {
        const form = new URLSearchParams(await (await toWebRequest(req)).text());
        const status = form.get('status');
        if (!['paid', 'failed', 'canceled', 'expired'].includes(status)) return send(res, new Response('bad', { status: 400 }));
        mollie.set(p.id, { status, method: status === 'paid' ? form.get('method') || 'bancontact' : null });
        // Mollie calls the webhook server-to-server, then sends the buyer back to the shop.
        await handle(new Request(p.webhookUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `id=${p.id}` }));
        return send(res, new Response(null, { status: 303, headers: { location: status === 'canceled' && p.cancelUrl ? p.cancelUrl : p.redirectUrl } }));
      }
      return send(res, new Response(page('Mollie (simulation)', `<p><small>SIMULATION LOCALE — aucun paiement réel</small></p><div class="box"><h1>Paiement test</h1><p>${esc(p.description)}<br><strong>${esc(p.amount.value)} ${esc(p.amount.currency)}</strong></p>
<form method="post"><input type="hidden" name="method" value="bancontact"><button class="pay" name="status" value="paid" data-test="pay">Payer (Bancontact test)</button><button class="ko" name="status" value="failed" data-test="fail">Échec</button><button class="ko" name="status" value="canceled" data-test="cancel">Annuler</button><button class="ko" name="status" value="expired">Expiré</button></form></div>`), { headers: { 'content-type': 'text/html; charset=utf-8' } }));
    }
    if (url.pathname === '/__mail.json') return send(res, Response.json(inbox));
    if (url.pathname === '/__sheet.json') return send(res, Response.json(sheet));
    if (url.pathname === '/__mail') {
      return send(res, new Response(page('Boîte mail locale', `<h1>Boîte mail locale</h1><p><small>E-mails « envoyés » par le worker simulé (Apps Script). Rafraîchir après un achat.</small></p>${inbox.map((m) => `<div class="box"><small>${esc(m.at)} → ${esc(m.to)}</small><h3>${esc(m.subject)}</h3><iframe sandbox srcdoc="${esc(m.html)}"></iframe></div>`).join('') || '<p>Vide.</p>'}`), { headers: { 'content-type': 'text/html; charset=utf-8' } }));
    }
    if ((m = /^\/__storage\/([\w-]+)\//.exec(url.pathname))) {
      const s = signedFiles.get(m[1]);
      if (!s || s.until < Date.now()) return send(res, new Response('expired', { status: 403 }));
      const f = rows.files.find((x) => x.path === s.p);
      return send(res, new Response(Buffer.from(f.base64, 'base64'), { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${path.basename(f.path)}"` } }));
    }
    if (url.pathname === '/') return send(res, new Response(page('FADEKIT API locale', `<h1>FADEKIT — API locale</h1><p>API : <code>${API}</code><br>Boîte mail : <a href="/__mail" style="color:#d9fa63">/__mail</a></p>`), { headers: { 'content-type': 'text/html; charset=utf-8' } }));
    return send(res, new Response('not found', { status: 404 }));
  } catch (e) {
    console.error(e);
    return send(res, new Response('error', { status: 500 }));
  }
});

server.listen(PORT, () => {
  console.log(`FADEKIT local API  ${API}`);
  console.log(`Local inbox        ${ORIGIN}/__mail`);
  console.log(`Premium content    ${premium.available ? `${rows.templates.length} templates, ${rows.files.length} files` : `absent (public clone): ${rows.templates.length} FIXTURE templates, ${rows.files.length} fixture files`}`);
  console.log(`Run the site with: FADEKIT_API_URL=${API} npm run dev`);
});
