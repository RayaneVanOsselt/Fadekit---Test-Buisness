// Runs the REAL Apps Script worker (integrations/apps-script/Code.js) in a sandbox where Google's
// services are simulated, against the REAL API handler + SQL schema. Checks the HMAC signature
// is accepted, e-mails are "sent", the sheet is filled, and no activation code reaches the sheet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createBackend, buyer } from '../helpers/backend.mjs';

const CODE = await readFile(new URL('../../integrations/apps-script/Code.js', import.meta.url), 'utf8');

function fakeSpreadsheet() {
  const sheets = new Map();
  const makeSheet = (name) => {
    const rows = [];
    const sh = {
      name,
      rows,
      getLastRow: () => rows.length,
      appendRow: (r) => rows.push([...r]),
      setFrozenRows() {},
      setColumnWidth() {},
      clear: () => (rows.length = 0),
      getRange(r, c, nr = 1, nc = 1) {
        const range = {
          setValues(vals) {
            vals.forEach((v, i) => {
              rows[r - 1 + i] ??= [];
              v.forEach((x, j) => (rows[r - 1 + i][c - 1 + j] = x));
            });
            return range;
          },
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => rows[r - 1 + i]?.[c - 1 + j] ?? '')),
          setFontWeight: () => range,
          setBackground: () => range,
          setFontColor: () => range,
          setFontSize: () => range,
        };
        return range;
      },
    };
    return sh;
  };
  const ss = {
    sheets,
    getSheetByName: (n) => sheets.get(n) ?? null,
    insertSheet: (n) => {
      const s = makeSheet(n);
      sheets.set(n, s);
      return s;
    },
  };
  return ss;
}

async function sandbox(b, { quota = 100 } = {}) {
  const ss = fakeSpreadsheet();
  const sent = [];
  const calls = [];
  let responder = () => ({ status: 200, body: '{"jobs":[]}' });
  const ctx = {
    Date,
    JSON,
    Math,
    String,
    Number,
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ API_URL: 'https://proj.supabase.test/functions/v1/api', OPS_SECRET: b.env.FK_OPS_SECRET, OWNER_EMAIL: 'owner@example.com' })[k] ?? null }) },
    Utilities: {
      Charset: { UTF_8: 'UTF-8' },
      getUuid: () => randomUUID(),
      computeHmacSha256Signature: (msg, key) => [...createHmac('sha256', key).update(msg, 'utf8').digest()].map((x) => (x > 127 ? x - 256 : x)),
    },
    UrlFetchApp: {
      fetch(url, opts) {
        calls.push({ url, opts });
        const r = responder(url, opts);
        return { getResponseCode: () => r.status, getContentText: () => r.body };
      },
    },
    MailApp: {
      getRemainingDailyQuota: () => quota - sent.length,
      sendEmail: (o) => sent.push(o),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { getActive: () => ss },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  /** Replay a recorded Apps Script request against the real API (async). */
  const replay = async ({ url, opts }) => b.handle(new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', ...opts.headers }, body: opts.payload }));
  return { ctx, ss, sent, calls, replay, setResponder: (f) => (responder = f) };
}

test('Apps Script signatures are accepted by the API, and a replay is refused', async () => {
  const b = await createBackend();
  const s = await sandbox(b);
  s.setResponder(() => ({ status: 200, body: '{"ok":true,"pending_emails":0,"dead_jobs":0,"orders_paid":0}' }));
  s.ctx.callOps_('admin', { action: 'health' });
  const first = await s.replay(s.calls[0]);
  assert.equal(first.status, 200);
  assert.equal((await first.json()).ok, true);
  assert.equal((await s.replay(s.calls[0])).status, 401); // same nonce replayed
});

test('tick(): sends the licence e-mail, fills the sheet, never writes the code', async () => {
  const b = await createBackend();
  const r = await b.api('POST', '/checkout', { body: buyer({ email: 'barber@example.com' }) });
  const p = b.mollie.last();
  b.mollie.set(p.id, { status: 'paid', method: 'bancontact' });
  await b.api('POST', '/webhooks/mollie', { form: { id: p.id } });
  await b.api('POST', '/contact', { body: { email: 'q@example.com', name: 'Q', topic: 'question', message: 'Une question sur le Social Pack.', consent: true } });

  const s = await sandbox(b);
  // The sandbox is synchronous like Apps Script: serve the real API answers recorded just before.
  const pulled = await b.ops('pull', { limit: 30 });
  let ackBody = null;
  s.setResponder((url, opts) => {
    if (url.endsWith('/ops/pull')) return { status: 200, body: JSON.stringify(pulled.data) };
    if (url.endsWith('/ops/ack')) {
      ackBody = opts.payload;
      return { status: 200, body: '{"ok":true}' };
    }
    return { status: 404, body: '{}' };
  });
  s.ctx.tick();

  // e-mails
  const licence = s.sent.find((m) => m.subject === 'Ton pack FADEKIT est prêt !');
  assert.equal(licence.to, 'barber@example.com');
  assert.equal(licence.name, 'FADEKIT');
  const code = licence.body.match(/FADE-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}/)[0];
  const owner = s.sent.find((m) => m.to === 'owner@example.com');
  assert.equal(owner.replyTo, 'q@example.com');

  // sheet
  const orders = s.ss.getSheetByName('Commandes').rows;
  assert.equal(orders[0][0], 'Réf. commande');
  const row = orders.find((x) => x[0] === r.data.orderRef);
  assert.ok(row, 'order row');
  assert.equal(row[8], 'payée');
  assert.equal(row[5], 9.9);
  assert.equal(row[11], 0.39); // fee estimate (Bancontact public rate)
  assert.equal(s.ss.getSheetByName('Messages').rows.length, 2);
  assert.equal(s.ss.getSheetByName('E-mails').rows.filter((x) => x[5] === 'envoyé').length, 2);
  const everything = JSON.stringify([...s.ss.sheets.values()].map((x) => x.rows));
  assert.ok(!everything.includes(code.slice(5)), 'activation code must never reach the sheet');

  // the recorded ack is accepted by the real API and marks the jobs as sent
  const ackReq = s.calls.find((c) => c.url.endsWith('/ops/ack'));
  assert.equal((await s.replay(ackReq)).status, 200);
  assert.ok(JSON.parse(ackBody).results.every((x) => x.ok));
  const ids = pulled.data.jobs.map((j) => j.id);
  assert.equal((await b.db.one(`select count(*)::int n from outbox where id = any($1::bigint[]) and status <> 'sent'`, [ids])).n, 0);
  // acknowledging the licence e-mail queues one sheet update (the order's "e-mail status" column)
  assert.deepEqual(await b.db.all(`select kind, topic from outbox where status = 'pending'`), [{ kind: 'sheet', topic: 'order' }]);
});

test('tick(): quota exhausted -> e-mails deferred (not lost), sheet rows still written', async () => {
  const b = await createBackend();
  await b.api('POST', '/checkout', { body: buyer() });
  const p = b.mollie.last();
  b.mollie.set(p.id, { status: 'paid' });
  await b.api('POST', '/webhooks/mollie', { form: { id: p.id } });
  const s = await sandbox(b, { quota: 0 });
  const pulled = await b.ops('pull', { limit: 30 });
  s.setResponder((url) => (url.endsWith('/ops/pull') ? { status: 200, body: JSON.stringify(pulled.data) } : { status: 200, body: '{"ok":true}' }));
  s.ctx.tick();
  assert.equal(s.sent.length, 0);
  await s.replay(s.calls.find((c) => c.url.endsWith('/ops/ack')));
  const mail = await b.db.one(`select status, attempts, secret_enc is not null as has_secret from outbox where topic = 'license'`);
  assert.deepEqual(mail, { status: 'pending', attempts: 0, has_secret: true });
  assert.ok(s.ss.getSheetByName('Commandes').rows.length >= 2);
});

test('dashboard formulas use the en_US syntax expected by Apps Script', async () => {
  const b = await createBackend();
  const s = await sandbox(b);
  s.ctx.buildDashboard_(s.ss);
  const cells = s.ss.getSheetByName('Tableau de bord').rows.flat().filter((v) => typeof v === 'string' && v.startsWith('='));
  assert.ok(cells.length >= 8);
  for (const f of cells) assert.ok(!f.includes(';'), f);
});
