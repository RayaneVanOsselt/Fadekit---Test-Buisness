// Runs the REAL Apps Script (integrations/apps-script/Code.js) in a sandbox where Google's services
// (SpreadsheetApp, MailApp, CacheService, LockService, ContentService…) are simulated.
// Checks what the site's forms rely on: validation, sheet rows, owner e-mail, anti-spam, RGPD erase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const CODE = await readFile(new URL('../../integrations/apps-script/Code.js', import.meta.url), 'utf8');
const MANIFEST = JSON.parse(await readFile(new URL('../../integrations/apps-script/appsscript.json', import.meta.url), 'utf8'));

function fakeSpreadsheet() {
  const sheets = new Map();
  const makeSheet = (name) => {
    const rows = [];
    const sh = {
      name,
      rows,
      getLastRow: () => rows.length,
      appendRow: (r) => rows.push([...r]),
      deleteRow: (i) => rows.splice(i - 1, 1),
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
  return {
    sheets,
    getSheetByName: (n) => sheets.get(n) ?? null,
    insertSheet: (n) => {
      const s = makeSheet(n);
      sheets.set(n, s);
      return s;
    },
  };
}

function sandbox({ quota = 100, props = { OWNER_EMAIL: 'owner@example.com' } } = {}) {
  const ss = fakeSpreadsheet();
  const sent = [];
  const cache = new Map();
  const alerts = [];
  const ctx = {
    Date,
    JSON,
    Math,
    String,
    Number,
    Object,
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null }) },
    Utilities: {
      Charset: { UTF_8: 'UTF-8' },
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (_alg, s) => [...createHash('sha256').update(s, 'utf8').digest()].map((x) => (x > 127 ? x - 256 : x)),
    },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
    MailApp: { getRemainingDailyQuota: () => quota - sent.length, sendEmail: (o) => sent.push(o) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
    SpreadsheetApp: { getActive: () => ss, getUi: () => ({ alert: (t) => alerts.push(t) }) },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  /** Simulates the browser's POST (text/plain body containing JSON). */
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text);
  return { ctx, ss, sent, alerts, post, rows: (name) => ss.getSheetByName(name)?.rows ?? [] };
}

const contact = (o = {}) => ({ kind: 'contact', name: 'Sami', email: 'sami@example.com', topic: 'question', message: 'Bonjour, une question sur le Studio.', consent: true, lang: 'fr', website: '', ...o });
const waitlist = (o = {}) => ({ kind: 'waitlist', email: 'barber@example.com', pack: 'SOCIAL', consent: true, lang: 'fr', website: '', ...o });

test('doGet answers a health check', () => {
  const s = sandbox();
  assert.deepEqual(JSON.parse(s.ctx.doGet().text), { ok: true, service: 'fadekit-forms', version: 2 });
});

test('contact: row in "Messages" + e-mail to the owner with the visitor as reply-to', () => {
  const s = sandbox();
  assert.deepEqual(s.post(contact()), { ok: true });
  const rows = s.rows('Messages');
  assert.equal(rows[0][0], 'Date');
  assert.deepEqual(rows[1].slice(1), ['Sami', 'sami@example.com', 'Question sur le Studio', 'Bonjour, une question sur le Studio.', 'fr', 'nouveau']);
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0].to, 'owner@example.com');
  assert.equal(s.sent[0].replyTo, 'sami@example.com');
  assert.match(s.sent[0].body, /une question sur le Studio/);
  assert.equal(s.sent[0].htmlBody, undefined, 'plain text only');
});

test('waitlist: one row per address and pack, duplicates ignored, no e-mail by default', () => {
  const s = sandbox();
  assert.equal(s.post(waitlist()).ok, true);
  assert.deepEqual(s.post(waitlist({ email: 'BARBER@example.com' })), { ok: true, already: true });
  assert.equal(s.post(waitlist({ pack: 'PRO', email: 'other@example.com' })).ok, true);
  assert.equal(s.post(waitlist({ pack: 'NOPE', email: 'third@example.com' })).ok, true);
  const rows = s.rows('Liste d’attente');
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.slice(1).map((r) => r[2]), ['SOCIAL', 'PRO', 'TOUS']);
  assert.equal(rows[1][5], 'inscrit');
  assert.equal(s.sent.length, 0);
});

test('waitlist notification is opt-in (NOTIFY_WAITLIST=true)', () => {
  const s = sandbox({ props: { OWNER_EMAIL: 'owner@example.com', NOTIFY_WAITLIST: 'true' } });
  s.post(waitlist());
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0].to, 'owner@example.com');
});

test('validation: bad JSON, unknown kind, bad e-mail, no consent, short message', () => {
  const s = sandbox();
  assert.equal(s.post('not json').error, 'bad_request');
  assert.equal(s.post('').error, 'bad_request');
  assert.equal(s.post('x'.repeat(9000)).error, 'bad_request');
  assert.equal(s.post(contact({ kind: 'order' })).error, 'bad_request');
  assert.equal(s.post(contact({ email: 'nope' })).error, 'email');
  assert.equal(s.post(contact({ consent: 'true' })).error, 'consent');
  assert.equal(s.post(contact({ message: 'court' })).error, 'message');
  assert.equal(s.post(contact({ name: '   ' })).error, 'name');
  assert.equal(s.rows('Messages').length, 0);
  assert.equal(s.sent.length, 0);
});

test('honeypot: bots get "ok" but nothing is stored or sent', () => {
  const s = sandbox();
  assert.deepEqual(s.post(contact({ website: 'http://spam.example.com' })), { ok: true });
  assert.equal(s.rows('Messages').length, 0);
  assert.equal(s.sent.length, 0);
});

test('spreadsheet formula injection is neutralised', () => {
  const s = sandbox();
  s.post(contact({ name: '=HYPERLINK("http://evil")', message: '+cmd|calc!A1 and more text' }));
  const row = s.rows('Messages')[1];
  assert.equal(row[1], '\'=HYPERLINK("http://evil")');
  assert.equal(row[4], "'+cmd|calc!A1 and more text");
});

test('rate limit per address, then a global cap', () => {
  const s = sandbox();
  for (let i = 0; i < 3; i++) assert.equal(s.post(contact()).ok, true);
  assert.equal(s.post(contact()).error, 'rate');
  for (let i = 0; i < 37; i++) assert.equal(s.post(contact({ email: `v${i}@example.com` })).ok, true);
  assert.equal(s.post(contact({ email: 'late@example.com' })).error, 'rate');
});

test('Gmail quota nearly used: message still saved, no e-mail sent', () => {
  const s = sandbox({ quota: 5 });
  assert.equal(s.post(contact()).ok, true);
  assert.equal(s.rows('Messages').length, 2);
  assert.equal(s.sent.length, 0);
});

test('setup() needs OWNER_EMAIL, creates the tabs; dashboard formulas use en_US syntax', () => {
  assert.throws(() => sandbox({ props: {} }).ctx.setup(), /OWNER_EMAIL/);
  const s = sandbox();
  s.ctx.setup();
  for (const n of ['Tableau de bord', 'Messages', 'Liste d’attente', 'Erreurs']) assert.ok(s.ss.getSheetByName(n), n);
  const cells = s.rows('Tableau de bord').flat().filter((v) => typeof v === 'string' && v.startsWith('='));
  assert.ok(cells.length >= 7);
  for (const f of cells) assert.ok(!f.includes(';'), f);
});

test('RGPD erase removes every row of an address', () => {
  const s = sandbox();
  s.post(contact({ email: 'gone@example.com' }));
  s.post(waitlist({ email: 'gone@example.com' }));
  s.post(waitlist({ email: 'stay@example.com' }));
  assert.equal(s.ctx.forget_(s.ss, 'gone@example.com'), 2);
  assert.equal(s.rows('Messages').length, 1);
  assert.deepEqual(s.rows('Liste d’attente').slice(1).map((r) => r[1]), ['stay@example.com']);
});

test('manifest: web app runs as the owner, open to anonymous visitors, minimal scopes', () => {
  assert.deepEqual(MANIFEST.webapp, { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' });
  assert.ok(!MANIFEST.oauthScopes.some((s) => /external_request|drive|gmail\.|spreadsheets$/.test(s)), 'no broad scope');
});
