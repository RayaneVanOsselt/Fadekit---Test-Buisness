/* global document */
// Generates the downloadable PDFs with the brand typography (headless Chrome, A4):
//  - PUBLIC  : src/assets/downloads/fadekit-mini-guide-{fr,en}.pdf   (free lead magnet, committed)
//  - PRIVATE : content/premium/files/*.pdf                            (Pack Social, git-ignored)
// Usage: npm run content:build
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchBrowser } from './lib/browser.mjs';
import miniGuide from '../content/public/mini-guide.mjs';
import { frenchTypoDeep } from './lib/typo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONTS = path.join(root, 'src/assets/fonts');
const PUBLIC_OUT = path.join(root, 'src/assets/downloads');
const PRIVATE_DIR = path.join(root, 'content/premium');
const PRIVATE_OUT = path.join(PRIVATE_DIR, 'files');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const font = async (file) => `data:font/woff2;base64,${(await readFile(path.join(FONTS, file))).toString('base64')}`;

const css = `
@font-face{font-family:'Space Grotesk';src:url(${await font('space-grotesk-latin-wght-normal.woff2')}) format('woff2');font-weight:300 700}
@font-face{font-family:'Manrope';src:url(${await font('manrope-latin-wght-normal.woff2')}) format('woff2');font-weight:200 800}
@page{size:A4;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Manrope,Arial,sans-serif;color:#131413;font-size:10.5pt;line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cover{height:297mm;background:#101110;color:#F5F4EE;padding:26mm 22mm;display:flex;flex-direction:column;justify-content:space-between;page-break-after:always;position:relative;overflow:hidden}
.brand{font-family:'Space Grotesk';font-weight:700;letter-spacing:.02em;font-size:15pt;display:flex;align-items:center;gap:8px}
.brand i{display:inline-block;width:9px;height:9px;background:#D9FA63}
.bars{position:absolute;right:22mm;top:70mm;width:70mm;display:grid;gap:3.2mm}
.bars b{display:block;background:#D9FA63}
.cover h1{font-family:'Space Grotesk';font-weight:700;font-size:38pt;line-height:1.02;letter-spacing:-.02em;max-width:150mm}
.cover p{color:#A4A7A1;font-size:12pt;margin-top:8mm;max-width:140mm}
.kicker{display:inline-block;background:#D9FA63;color:#101110;font-weight:800;font-size:9pt;letter-spacing:.12em;text-transform:uppercase;padding:2mm 3.5mm;margin-bottom:8mm}
.foot{color:#A4A7A1;font-size:8.5pt}
.page{padding:20mm 22mm 24mm}
h2{font-family:'Space Grotesk';font-size:16pt;letter-spacing:-.01em;margin:9mm 0 3mm;display:flex;gap:3mm;align-items:baseline}
h2::before{content:'';display:inline-block;width:3mm;height:3mm;background:#D9FA63;flex:none;transform:translateY(-.5mm)}
.lead{font-size:12pt;color:#30332F;margin-bottom:4mm}
ul{list-style:none;display:grid;gap:2mm;margin-top:2mm}
li{padding-left:6mm;position:relative}
li::before{content:'';position:absolute;left:0;top:2.6mm;width:3mm;height:.6mm;background:#131413}
.section{break-inside:avoid}
table{width:100%;border-collapse:collapse;margin-top:3mm}
td{padding:3mm 0;border-bottom:.3mm solid #d8d6cf;vertical-align:top}
td:first-child{font-weight:800;width:38mm}
.box{background:#EDEBE3;padding:6mm 7mm;margin-top:8mm;break-inside:avoid}
.caption{break-inside:avoid;padding:3.5mm 0;border-bottom:.3mm solid #d8d6cf;display:grid;grid-template-columns:10mm 1fr;gap:3mm}
.caption .n{font-family:'Space Grotesk';font-weight:700;color:#7a7d76}
.cat{font-size:8pt;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#7a7d76;margin-bottom:1mm}
.end{margin-top:10mm;color:#7a7d76;font-size:8.5pt}
`;

const cover = (kicker, title, subtitle, footer) => `<section class="cover">
  <div class="brand"><span>FADEKIT</span><i></i></div>
  <div class="bars">${[4.4, 3.6, 2.9, 2.2, 1.6, 1.1, 0.7].map((h) => `<b style="height:${h}mm"></b>`).join('')}</div>
  <div><span class="kicker">${esc(kicker)}</span><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>
  <div class="foot">${esc(footer)}</div>
</section>`;
const list = (items) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
const doc = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;

function miniGuideHtml(g, lang) {
  return doc(`${cover(lang === 'en' ? 'Free mini guide' : 'Mini-guide gratuit', g.title, g.subtitle, g.footer)}
<main class="page">
  <p class="lead">${esc(g.intro)}</p>
  ${g.sections.map((s) => `<div class="section"><h2>${esc(s.h)}</h2><p>${esc(s.p)}</p>${list(s.list)}</div>`).join('')}
  <div class="section"><h2>${esc(g.routineTitle)}</h2><table>${g.routine.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table></div>
  <div class="section"><h2>${esc(g.checklistTitle)}</h2>${list(g.checklist)}</div>
  <div class="box"><h2>${esc(g.legalTitle)}</h2>${list(g.legal)}</div>
  <p class="end">${esc(g.outro)}<br/>${esc(g.footer)}</p>
</main>`);
}

function guideHtml(g) {
  return doc(`${cover('Pack Social', g.title, g.subtitle, g.footer)}
<main class="page">${g.sections.map((s) => `<div class="section"><h2>${esc(s.h)}</h2>${list(s.list)}</div>`).join('')}
<p class="end">${esc(g.footer)}</p></main>`);
}

function captionsHtml(items, lang, catNames) {
  const title = lang === 'en' ? '30 ready-to-adapt captions' : '30 légendes prêtes à adapter';
  const sub = lang === 'en' ? 'Replace the [brackets] with your own details. Keep it short, true and personal.' : 'Remplace les [crochets] par tes infos. Reste court, vrai et personnel.';
  const foot = lang === 'en' ? 'FADEKIT · Pack Social · For the buyer’s use only.' : 'FADEKIT · Pack Social · Document réservé à l’acheteur.';
  return doc(`${cover('Pack Social', title, sub, foot)}
<main class="page">${items
    .map((c, i) => `<div class="caption"><span class="n">${String(i + 1).padStart(2, '0')}</span><div><p class="cat">${esc(catNames[c.cat] ?? c.cat)}</p><p>${esc(c[lang])}</p></div></div>`)
    .join('')}<p class="end">${esc(foot)}</p></main>`);
}

const browser = await launchBrowser();
const page = await browser.newPage();
async function pdf(html, out) {
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true });
  console.log(`✓ ${path.relative(root, out)}`);
}

await mkdir(PUBLIC_OUT, { recursive: true });
// French copy gets non-breaking spaces before : ; ! ? and inside « » (same rule as the website).
for (const lang of ['fr', 'en']) await pdf(miniGuideHtml(lang === 'fr' ? frenchTypoDeep(miniGuide.fr) : miniGuide.en, lang), path.join(PUBLIC_OUT, `fadekit-mini-guide-${lang}.pdf`));

// --public-only: regenerate the free mini-guide without touching the private (premium) PDFs.
if (process.argv.includes('--public-only')) console.log('· --public-only: private PDFs left untouched');
else if (existsSync(path.join(PRIVATE_DIR, 'index.mjs'))) {
  const { files } = await import(pathToFileURL(path.join(PRIVATE_DIR, 'index.mjs')).href);
  const guide = (await import(pathToFileURL(path.join(PRIVATE_DIR, 'guide.mjs')).href)).default;
  const captions = (await import(pathToFileURL(path.join(PRIVATE_DIR, 'captions.mjs')).href)).default;
  if (captions.length !== 30) throw new Error(`expected 30 captions, got ${captions.length}`);
  const fr = (await import('../src/i18n/fr.mjs')).default.categories;
  const en = (await import('../src/i18n/en.mjs')).default.categories;
  await mkdir(PRIVATE_OUT, { recursive: true });
  for (const lang of ['fr', 'en']) {
    await pdf(guideHtml(guide[lang]), path.join(PRIVATE_OUT, files['guide-social'].file[lang]));
    await pdf(captionsHtml(captions, lang, lang === 'en' ? en : fr), path.join(PRIVATE_OUT, files['legendes-30'].file[lang]));
  }
} else {
  console.warn('! content/premium absent: private PDFs skipped');
}
await browser.close();
