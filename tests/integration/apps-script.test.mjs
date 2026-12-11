// Runs the REAL Apps Script (integrations/apps-script/Code.js) in a sandbox where Google's services
// (SpreadsheetApp, MailApp, CacheService, LockService, ContentService…) are simulated.
// Checks what the site's forms rely on: validation, sheet rows, owner e-mail, visitor acknowledgment, anti-spam, RGPD erase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const CODE = await readFile(new URL('../../integrations/apps-script/Code.js', import.meta.url), 'utf8');
/** The script as it arrives after a copy that reads UTF-8 as Mac Roman (pbcopy without a UTF-8 locale). */
const MANGLED = new TextDecoder('macintosh').decode(Buffer.from(CODE, 'utf8'));
const MANIFEST = JSON.parse(await readFile(new URL('../../integrations/apps-script/appsscript.json', import.meta.url), 'utf8'));

function fakeSpreadsheet() {
  const sheets = new Map();
  const makeSheet = (name) => {
    const rows = [];
    const sh = {
      name,
      rows,
      getName: () => sh.name,
      setName(n) {
        sheets.delete(sh.name);
        sh.name = n;
        sheets.set(n, sh);
      },
      getLastRow: () => rows.length,
      getLastColumn: () => Math.max(0, ...rows.map((r) => r.length)),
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
          setValue(v) {
            rows[r - 1][c - 1] = v;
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
    getUrl: () => 'https://docs.google.com/spreadsheets/d/FAKE_SHEET_ID/edit',
    getSheets: () => [...sheets.values()],
    deleteSheet: (sh) => sheets.delete(sh.name),
    getSheetByName: (n) => sheets.get(n) ?? null,
    insertSheet: (n) => {
      const s = makeSheet(n);
      sheets.set(n, s);
      return s;
    },
  };
}

function sandbox({ quota = 100, props = { OWNER_EMAIL: 'owner@example.com' }, mailFails = false, code = CODE, ss = fakeSpreadsheet() } = {}) {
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
    encodeURIComponent,
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null }) },
    Utilities: {
      Charset: { UTF_8: 'UTF-8' },
      DigestAlgorithm: { SHA_256: 'sha256' },
      newBlob: (bytes) => ({ getDataAsString: () => Buffer.from(bytes.map((b) => b & 255)).toString('utf8') }),
      formatDate: (d, tz, fmt) => `${d.toISOString()}|${tz}|${fmt}`,
      computeDigest: (_alg, s) => [...createHash('sha256').update(s, 'utf8').digest()].map((x) => (x > 127 ? x - 256 : x)),
    },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
    MailApp: {
      getRemainingDailyQuota: () => quota - sent.length,
      sendEmail: (o) => {
        if (mailFails) throw new Error('Service invoked too many times');
        sent.push(o);
      },
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
    SpreadsheetApp: { getActive: () => ss, getUi: () => ({ alert: (t) => alerts.push(t) }) },
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  /** Simulates the browser's POST (text/plain body containing JSON). */
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text);
  return { ctx, ss, sent, alerts, post, rows: (name) => ss.getSheetByName(name)?.rows ?? [] };
}

const contact = (o = {}) => ({ kind: 'contact', name: 'Sami', email: 'sami@example.com', topic: 'question', message: 'Bonjour, une question sur le Studio.', consent: true, lang: 'fr', website: '', ...o });
const waitlist = (o = {}) => ({ kind: 'waitlist', email: 'barber@example.com', pack: 'SOCIAL', consent: true, lang: 'fr', website: '', ...o });

test('doGet answers a health check', () => {
  const s = sandbox();
  assert.deepEqual(JSON.parse(s.ctx.doGet().text), { ok: true, service: 'fadekit-forms', version: 6, encoding: 'ok' });
});

test('badly pasted code (accents read as Mac Roman) is detected and setup() refuses to run', () => {
  assert.match(MANGLED, /Donn√©es personnelles/, 'the test really reproduces the bug');
  const bad = sandbox({ code: MANGLED });
  assert.equal(JSON.parse(bad.ctx.doGet().text).encoding, 'broken');
  assert.throws(() => bad.ctx.setup(), /mal copie/);
});

test('setup() repairs a sheet filled by badly pasted code, without touching what visitors typed', () => {
  const bad = sandbox({ code: MANGLED });
  bad.post(contact({ topic: 'data', name: 'Zoé', message: 'Café crème — l’été ? 100 % ok' }));
  bad.post(waitlist());
  bad.ctx.logError_('contact', 'E-mail non envoyé : test');
  assert.ok(bad.ss.getSheetByName('Liste d‚Äôattente'), 'broken tab name, as in the owner’s sheet');
  assert.equal(bad.rows('Messages')[0][1], 'Pr√©nom');

  const good = sandbox({ ss: bad.ss });
  good.ctx.setup();
  assert.equal(good.ss.getSheetByName('Liste d‚Äôattente'), null);
  const wl = good.rows('Liste d’attente');
  assert.deepEqual(wl[0], ['Date', 'E-mail', 'Pack', 'Langue', 'Consentement', 'Statut']);
  assert.equal(wl[1][4], 'oui — formulaire du site');
  const msg = good.rows('Messages');
  assert.deepEqual(msg[0], ['Date', 'Prénom', 'E-mail', 'Sujet', 'Message', 'Langue', 'Statut', 'Salon', 'Téléphone', 'Pack', 'Page d’origine']);
  assert.deepEqual(msg[1].slice(1, 5), ['Zoé', 'sami@example.com', 'Données personnelles (RGPD)', 'Café crème — l’été ? 100 % ok']);
  assert.equal(good.rows('Erreurs')[1][2], 'E-mail non envoyé : test');
  assert.match(good.alerts.at(-1), /Accents réparés : \d+/);

  good.ctx.setup();
  assert.doesNotMatch(good.alerts.at(-1), /Accents réparés/, 'second run: nothing left to repair');
});

test('repair merges a duplicate tab (broken name + correct name) and leaves correct text alone', () => {
  const bad = sandbox({ code: MANGLED });
  bad.post(waitlist({ email: 'first@example.com' }));
  const good = sandbox({ ss: bad.ss });
  good.post(waitlist({ email: 'second@example.com' }));
  good.ctx.setup();
  assert.equal(good.ss.getSheetByName('Liste d‚Äôattente'), null);
  const wl = good.rows('Liste d’attente');
  assert.deepEqual(wl.slice(1).map((r) => [r[1], r[4]]), [
    ['second@example.com', 'oui — formulaire du site'],
    ['first@example.com', 'oui — formulaire du site'],
  ]);
  for (const ok of ['Données à l’été', 'Ça coûte 9,90 €', 'plain ascii']) assert.equal(good.ctx.unmangle_(ok), ok);
  assert.equal(good.ctx.unmangle_('R√©pondre √† Sami ‚Äî ok'), 'Répondre à Sami — ok');
});

test('contact: row in "Messages" + e-mail to the owner with the visitor as reply-to', () => {
  const s = sandbox();
  assert.deepEqual(s.post(contact()), { ok: true });
  const rows = s.rows('Messages');
  assert.equal(rows[0][0], 'Date');
  assert.deepEqual(rows[1].slice(1), ['Sami', 'sami@example.com', 'Question sur le Studio', 'Bonjour, une question sur le Studio.', 'fr', 'nouveau', '', '', '', '']);
  assert.equal(s.sent.length, 2, 'owner notification + visitor acknowledgment');
  const mail = s.sent[0];
  assert.equal(mail.to, 'owner@example.com');
  assert.equal(mail.replyTo, 'sami@example.com');
  assert.equal(mail.subject, '[FADEKIT] Nouveau message de Sami — Question sur le Studio');
  assert.match(mail.body, /une question sur le Studio/);
  assert.match(mail.body, /Europe\/Brussels/, 'date shown in Belgian time');
  assert.match(mail.body, /docs\.google\.com\/spreadsheets/, 'link to the sheet');
  assert.match(mail.htmlBody, /href="mailto:sami@example\.com\?subject=Re%3A%20votre%20message%20%C3%A0%20FADEKIT&amp;body=Bonjour%20Sami%2C/);
  assert.match(mail.htmlBody, /<meta name="color-scheme" content="light dark">/);
  assert.match(mail.htmlBody, /<img src="https:\/\/rayanevanosselt\.github\.io\/Fadekit---Test-Buisness\/assets\/img\/brand\/icon-192\.png"/, 'logo: absolute https URL');
  assert.match(mail.htmlBody, /<!--\[if mso\]><v:roundrect/, 'bulletproof button for Outlook');
  assert.doesNotMatch(mail.htmlBody, /tel:|wa\.me/, 'no call buttons without a phone number');
  assert.match(mail.htmlBody, />Répondre à Sami</);
  assert.equal(s.rows('Erreurs').length, 0);
});

test('owner e-mail: visitor input is escaped in HTML, English visitors flagged', () => {
  const s = sandbox();
  s.post(contact({ name: '<img src=x onerror=alert(1)>', message: 'Hello\n<script>alert("x")</script> & co', lang: 'en', email: "o'brien+test@example.com" }));
  const html = s.sent[0].htmlBody;
  assert.ok(!/<script|<img src=x/i.test(html), 'no raw tag from the visitor');
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; co/);
  assert.match(html, /Hello<br>/);
  assert.match(html, /href="mailto:o&#39;brien%2Btest@example\.com\?subject=Re%3A%20your%20message/);
  assert.match(s.sent[0].body, /réponds en anglais/);
});

test('Gmail failure never loses a message: visitor gets "ok", row saved, error logged', () => {
  const s = sandbox({ mailFails: true });
  assert.deepEqual(s.post(contact()), { ok: true });
  assert.equal(s.rows('Messages').length, 2);
  assert.match(s.rows('Erreurs')[1][2], /E-mail non envoyé.*Service invoked too many times/);
});

test('OWNER_EMAIL missing: message saved, problem visible in "Erreurs"', () => {
  const s = sandbox({ props: {} });
  assert.deepEqual(s.post(contact()), { ok: true });
  assert.equal(s.rows('Messages').length, 2);
  assert.equal(s.sent.length, 0);
  assert.match(s.rows('Erreurs')[1][2], /OWNER_EMAIL/);
});

test('waitlist: one row per address and pack, duplicates ignored, one e-mail per new sign-up', () => {
  const s = sandbox();
  assert.equal(s.post(waitlist()).ok, true);
  assert.deepEqual(s.post(waitlist({ email: 'BARBER@example.com' })), { ok: true, already: true });
  assert.equal(s.post(waitlist({ pack: 'PRO', email: 'other@example.com' })).ok, true);
  assert.equal(s.post(waitlist({ pack: 'NOPE', email: 'third@example.com' })).ok, true);
  assert.equal(s.post(waitlist({ pack: 'ELITE', email: 'fourth@example.com' })).ok, true);
  const rows = s.rows('Liste d’attente');
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.slice(1).map((r) => r[2]), ['SOCIAL', 'PRO', 'TOUS', 'ELITE']);
  assert.equal(rows[1][5], 'inscrit');
  assert.equal(s.sent.length, 4, 'no e-mail for the duplicate');
  assert.equal(s.sent[0].to, 'owner@example.com');
  assert.equal(s.sent[0].replyTo, 'barber@example.com');
  assert.equal(s.sent[0].subject, '[FADEKIT] Nouvelle inscription — Social Pack (1 au total)');
  assert.equal(s.sent[2].subject, '[FADEKIT] Nouvelle inscription — tous les packs (3 au total)');
  assert.equal(s.sent[3].subject, '[FADEKIT] Nouvelle inscription — Elite Custom (4 au total)');
});

test('waitlist e-mails can be switched off (NOTIFY_WAITLIST=false)', () => {
  const s = sandbox({ props: { OWNER_EMAIL: 'owner@example.com', NOTIFY_WAITLIST: ' False ' } });
  assert.equal(s.post(waitlist()).ok, true);
  assert.equal(s.rows('Liste d’attente').length, 2);
  assert.equal(s.sent.length, 0);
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

test('contact with pack, salon, phone and origin page: subject, badge, call and WhatsApp buttons', () => {
  const s = sandbox();
  assert.deepEqual(s.post(contact({ pack: 'PRO', salon: 'Barber  Sami', phone: '0470 12 34 56', origin: '/packs/', topic: 'packs' })), { ok: true });
  assert.deepEqual(s.rows('Messages')[1].slice(7), ['Barber Sami', '0470 12 34 56', 'Growth Pro', '/packs/']);
  const mail = s.sent[0];
  assert.equal(mail.subject, '[FADEKIT] Nouvelle demande · Growth Pro · Sami');
  assert.match(mail.htmlBody, /background:#D9FA63;[^>]*>Growth Pro</, 'pack badge in the pack colour');
  assert.match(mail.htmlBody, /href="tel:\+32470123456"/);
  assert.match(mail.htmlBody, /href="https:\/\/wa\.me\/32470123456"/);
  assert.match(mail.body, /Page d’origine\u00a0: \/packs\//);
  assert.match(mail.body, /Téléphone\u00a0: 0470 12 34 56/);
});

test('contact: unknown pack and unsafe origin are dropped, bad phone refused', () => {
  const s = sandbox();
  s.post(contact({ pack: 'FREE_ALL', origin: 'https://evil.example.com/?email=a@b.c' }));
  assert.deepEqual(s.rows('Messages')[1].slice(9), ['', '']);
  assert.equal(s.post(contact({ email: 'p@example.com', phone: 'call me <b>' })).error, 'phone');
  assert.equal(s.ctx.phoneDigits_('+32 470 12 34 56'), '32470123456');
  assert.equal(s.ctx.phoneDigits_('0032 470 12 34 56'), '32470123456');
  assert.equal(s.ctx.phoneDigits_('0470/12.34.56'), '32470123456');
});

test('acknowledgment: sent to the visitor in their language, fixed content, never echoes the message', () => {
  const s = sandbox();
  s.post(contact({ pack: 'ELITE', message: 'Visit http://spam.example.com cheap pills now!!!' }));
  const ack = s.sent[1];
  assert.equal(ack.to, 'sami@example.com');
  assert.equal(ack.replyTo, 'owner@example.com', 'a reply reaches the owner');
  assert.equal(ack.subject, 'Votre demande a bien été reçue · FADEKIT');
  assert.ok(!ack.htmlBody.includes('spam.example.com') && !ack.body.includes('spam.example.com'), 'no echo of the visitor text');
  assert.match(ack.htmlBody, /Bonjour Sami,/);
  assert.match(ack.htmlBody, /Et maintenant\u00a0\?/, 'French typography: non-breaking space before ?');
  assert.match(ack.body, /Sujet\u00a0: Question sur le Studio/);
  assert.match(ack.htmlBody, /Elite Custom/);
  assert.match(ack.htmlBody, /href="https:\/\/rayanevanosselt\.github\.io\/Fadekit---Test-Buisness\/confidentialite\/"/);
  assert.match(ack.body, /L’équipe FADEKIT/);
  assert.doesNotMatch(ack.body, /\btu\b|\bton\b|\btes\b/, 'vouvoiement');

  const en = sandbox();
  en.post(contact({ lang: 'en', email: 'john@example.com', name: 'John' }));
  assert.equal(en.sent[1].subject, 'We have received your request · FADEKIT');
  assert.match(en.sent[1].htmlBody, /<html lang="en">/);
  assert.match(en.sent[1].htmlBody, /\/en\/privacy\//);
});

test('acknowledgment: once per address per 6 h, switchable off, owner keeps quota priority', () => {
  const s = sandbox();
  s.post(contact());
  s.post(contact({ message: 'Un deuxième message, juste après.' }));
  assert.deepEqual(s.sent.map((m) => m.to), ['owner@example.com', 'sami@example.com', 'owner@example.com']);

  const off = sandbox({ props: { OWNER_EMAIL: 'owner@example.com', SEND_ACK: 'false' } });
  off.post(contact());
  assert.deepEqual(off.sent.map((m) => m.to), ['owner@example.com']);

  const low = sandbox({ quota: 13 });
  low.post(contact());
  assert.deepEqual(low.sent.map((m) => m.to), ['owner@example.com'], 'the owner e-mail goes first, the acknowledgment waits for a fuller quota');

  const site = sandbox({ props: { OWNER_EMAIL: 'owner@example.com', SITE_URL: 'https://www.fadekit.be/' } });
  site.post(contact());
  assert.match(site.sent[1].htmlBody, /href="https:\/\/www\.fadekit\.be\/studio\/"/);
});

test('minimum delay: a form sent less than 2 s after display gets "ok" but nothing is kept', () => {
  const s = sandbox();
  assert.deepEqual(s.post(contact({ elapsed: 400 })), { ok: true });
  assert.equal(s.rows('Messages').length, 0);
  assert.equal(s.sent.length, 0);
  assert.deepEqual(s.post(contact({ elapsed: 2600 })), { ok: true });
  assert.equal(s.rows('Messages').length, 2);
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

test('Gmail quota nearly used: message still saved, no e-mail sent, reason logged', () => {
  const s = sandbox({ quota: 5 });
  assert.equal(s.post(contact()).ok, true);
  assert.equal(s.rows('Messages').length, 2);
  assert.equal(s.sent.length, 0);
  assert.match(s.rows('Erreurs')[1][2], /quota/);
});

test('menu "test e-mail" sends a real-looking sample and writes nothing', () => {
  const s = sandbox();
  s.ctx.menuTestEmail();
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0].subject, '[FADEKIT] TEST — Nouvelle demande · Growth Pro · Test');
  assert.match(s.sent[0].htmlBody, /href="tel:\+32470000000"/);
  assert.ok(s.sent[0].htmlBody.includes('Répondre à Test'));
  assert.equal(s.rows('Messages').length, 0);
  assert.match(s.alerts[0], /owner@example\.com/);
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
