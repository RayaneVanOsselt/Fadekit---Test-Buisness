/* global window, document */
// Renders every template (free + private premium) in real Chrome with the production renderer:
//  1. QA: each template × 3 formats × FR/EN with its default text → reports text overflow (fails on any).
//  2. Public previews: src/assets/previews/<id>.webp (square, 720 px). Premium previews are watermarked.
//  3. Contact sheets for human review: build/qa/*.png (git-ignored; may contain premium designs).
// Usage: npm run previews            (all)    |   npm run previews -- --qa-only
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './lib/browser.mjs';
import { loadPremium } from './lib/premium.mjs';
import freeTemplates from '../templates/free/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(root, 'src/assets');
const OUT = path.join(ASSETS, 'previews');
const QA = path.join(root, 'build/qa');
const qaOnly = process.argv.includes('--qa-only');
const ORIGIN = 'http://fadekit.qa';
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.html': 'text/html' };

const prem = await loadPremium(root);
const all = [...freeTemplates, ...prem.templates];
if (!prem.available) console.warn('! content/premium absent: only free templates rendered');

const fontCss = (await readFile(path.join(ASSETS, 'css/tokens.css'), 'utf8')).match(/@font-face\s*{[^}]+}/g).join('\n').replaceAll('../fonts/', `${ORIGIN}/assets/fonts/`);
const html = `<!doctype html><html><head><meta charset="utf-8"><style>${fontCss}</style></head><body>
<script type="module">import * as R from '${ORIGIN}/assets/js/studio/renderer.js'; window.R = R; window.ready = true;</script></body></html>`;

const browser = await launchBrowser();
const page = await browser.newPage();
await page.route(`${ORIGIN}/**`, async (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/') return route.fulfill({ body: html, contentType: 'text/html' });
  const file = path.join(root, 'src', path.normalize(u.pathname));
  if (!file.startsWith(ASSETS)) return route.fulfill({ status: 404 });
  try {
    return route.fulfill({ body: await readFile(file), contentType: TYPES[path.extname(file)] ?? 'application/octet-stream' });
  } catch {
    return route.fulfill({ status: 404 });
  }
});
await page.goto(`${ORIGIN}/`);
await page.waitForFunction(() => window.ready === true);

const problems = [];
await mkdir(OUT, { recursive: true });
await mkdir(QA, { recursive: true });

for (const tpl of all) {
  const res = await page.evaluate(
    async ({ tpl, qaOnly }) => {
      const { renderTemplate, initialState, ensureFonts, FORMATS } = window.R;
      const out = { reports: [], sheet: null, preview: null };
      const sheet = document.createElement('canvas');
      const thumbH = 640;
      const cols = [];
      for (const lang of ['fr', 'en']) {
        for (const format of ['story', 'portrait', 'square']) {
          const st = initialState(tpl, lang, format);
          await ensureFonts(tpl, st);
          await document.fonts.ready;
          const f = FORMATS[format];
          const c = document.createElement('canvas');
          c.width = f.w;
          c.height = f.h;
          const rep = renderTemplate(c.getContext('2d'), tpl, st, { placeholderLabel: lang === 'en' ? 'YOUR PHOTO' : 'TA PHOTO', showSafe: format === 'story' });
          out.reports.push({ lang, format, overflow: rep.overflow });
          cols.push({ c, w: Math.round((f.w / f.h) * thumbH) });
        }
      }
      sheet.width = cols.reduce((a, x) => a + x.w + 16, 16);
      sheet.height = thumbH + 32;
      const g = sheet.getContext('2d');
      g.fillStyle = '#2a2b2a';
      g.fillRect(0, 0, sheet.width, sheet.height);
      let x = 16;
      for (const col of cols) {
        g.drawImage(col.c, x, 16, col.w, thumbH);
        x += col.w + 16;
      }
      out.sheet = sheet.toDataURL('image/png');
      if (!qaOnly) {
        const st = initialState(tpl, 'fr', 'square');
        const big = document.createElement('canvas');
        big.width = 1080;
        big.height = 1080;
        renderTemplate(big.getContext('2d'), tpl, st, { placeholderLabel: 'TA PHOTO', watermark: tpl.tier === 'free' ? null : 'FADEKIT · APERÇU' });
        const small = document.createElement('canvas');
        small.width = 720;
        small.height = 720;
        const sg = small.getContext('2d');
        sg.imageSmoothingQuality = 'high';
        sg.drawImage(big, 0, 0, 720, 720);
        out.preview = small.toDataURL('image/webp', 0.82);
      }
      return out;
    },
    { tpl, qaOnly },
  );
  for (const r of res.reports) if (r.overflow.length) problems.push(`${tpl.id} [${r.lang}/${r.format}] overflow: ${r.overflow.join(', ')}`);
  const safeName = tpl.tier === 'free' ? tpl.id : `premium-${tpl.id}`;
  await writeFile(path.join(QA, `${safeName}.png`), Buffer.from(res.sheet.split(',')[1], 'base64'));
  if (res.preview) await writeFile(path.join(OUT, `${tpl.id}.webp`), Buffer.from(res.preview.split(',')[1], 'base64'));
  process.stdout.write(`${res.reports.some((r) => r.overflow.length) ? '✗' : '✓'} ${tpl.id}\n`);
}
await browser.close();

if (problems.length) {
  console.error(`\n✗ ${problems.length} overflow problem(s) with default text:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`\n✓ ${all.length} templates rendered without overflow (FR/EN × 3 formats). Contact sheets: build/qa/`);
