/* global document */
// Exports the FADEKIT brand kit to PNG (logos, social avatar, covers, OG image).
// Sources: brand/svg/*.svg  ->  brand/png/*.png  (+ site copies in src/assets/img/brand/)
// Usage: npm run brand:export
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { launchBrowser } from './lib/browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svgDir = path.join(root, 'brand/svg');
const outDir = path.join(root, 'brand/png');
const siteBrand = path.join(root, 'src/assets/img/brand');
const fontDir = path.join(root, 'src/assets/fonts');

const svg = async (name) => readFile(path.join(svgDir, name), 'utf8');
const fontFace = async () => {
  const sg = (await readFile(path.join(fontDir, 'space-grotesk-latin-wght-normal.woff2'))).toString('base64');
  const mr = (await readFile(path.join(fontDir, 'manrope-latin-wght-normal.woff2'))).toString('base64');
  return `@font-face{font-family:"Space Grotesk";src:url(data:font/woff2;base64,${sg}) format("woff2");font-weight:300 700}
@font-face{font-family:"Manrope";src:url(data:font/woff2;base64,${mr}) format("woff2");font-weight:200 800}`;
};

const page = (w, h, body, extraCss = '') => `<!doctype html><html><head><meta charset="utf-8"><style>
${extraCss}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${w}px;height:${h}px;overflow:hidden}
body{background:transparent}
.stage{width:${w}px;height:${h}px;display:grid;place-items:center;position:relative;overflow:hidden}
.stage svg{display:block}
</style></head><body><div class="stage">${body}</div></body></html>`;

async function main() {
  await mkdir(outDir, { recursive: true });
  const fonts = await fontFace();
  const [mark, square, word, horiz] = await Promise.all([
    svg('fadekit-mark.svg'),
    svg('fadekit-square.svg'),
    svg('fadekit-wordmark.svg'),
    svg('fadekit-horizontal.svg'),
  ]);
  const wordDark = await svg('fadekit-wordmark-dark.svg');
  const sized = (s, w, h) => s.replace('<svg ', `<svg width="${w}" height="${h}" `);
  const fadeBars = (n, color = '#D9FA63') =>
    Array.from({ length: n }, (_, i) => `<i style="height:${Math.max(2, 22 - i * 2.2)}px;background:${color};opacity:${1 - i * 0.07}"></i>`).join('');

  const jobs = [
    // Logos (transparent background, high resolution)
    { file: 'fadekit-mark-1024.png', w: 1024, h: 1024, html: sized(mark, 820, 820), transparent: true },
    { file: 'fadekit-square-1024.png', w: 1024, h: 1024, html: sized(square, 1024, 1024), transparent: true },
    { file: 'fadekit-wordmark-2400.png', w: 2400, h: 520, html: sized(word, 2200, 373), transparent: true },
    { file: 'fadekit-wordmark-dark-2400.png', w: 2400, h: 520, html: sized(wordDark, 2200, 373), transparent: true },
    { file: 'fadekit-horizontal-2400.png', w: 2400, h: 400, html: sized(horiz, 2250, 300), transparent: true },
    // Favicons / app icons
    { file: 'apple-touch-icon.png', w: 180, h: 180, html: sized(square, 180, 180), site: true },
    { file: 'icon-192.png', w: 192, h: 192, html: sized(square, 192, 192), site: true },
    { file: 'icon-512.png', w: 512, h: 512, html: sized(square, 512, 512), site: true },
    // Social avatar (Instagram/TikTok crop to a circle: keep the mark centred)
    {
      file: 'social-avatar-1080.png',
      w: 1080,
      h: 1080,
      html: `<div style="position:absolute;inset:0;background:#101110"></div>${sized(mark, 560, 560).replace('<svg ', '<svg style="position:relative" ')}`,
    },
    // Covers
    {
      file: 'cover-1500x500.png',
      w: 1500,
      h: 500,
      html: `<div style="position:absolute;inset:0;background:#101110"></div>
      <div style="position:absolute;left:96px;top:120px;display:flex;flex-direction:column;gap:28px">${sized(word, 620, 105)}
      <p style="font:500 34px/1.25 Manrope;color:#A4A7A1;max-width:760px">Des coupes propres. <span style="color:#F5F4EE">Une image encore plus propre.</span></p></div>
      <div style="position:absolute;right:96px;top:120px;bottom:120px;width:340px;display:flex;flex-direction:column;justify-content:space-between">${fadeBars(10)}</div>`,
      css: '.stage i{display:block;width:100%;border-radius:2px}',
    },
    {
      file: 'og-image-1200x630.png',
      w: 1200,
      h: 630,
      site: true,
      html: `<div style="position:absolute;inset:0;background:#101110"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(60% 80% at 85% 20%,rgba(217,250,99,.16),transparent 60%)"></div>
      <div style="position:absolute;left:80px;top:80px">${sized(horiz, 420, 56)}</div>
      <h1 style="position:absolute;left:80px;top:210px;right:380px;font:700 68px/1.02 'Space Grotesk';letter-spacing:-.02em;color:#F5F4EE">Ton talent mérite une image à la hauteur.</h1>
      <p style="position:absolute;left:80px;bottom:80px;font:600 26px/1.3 Manrope;color:#A4A7A1">Visuels barber prêts pour Instagram — en quelques minutes.</p>
      <div style="position:absolute;right:80px;top:150px;bottom:150px;width:240px;display:flex;flex-direction:column;justify-content:space-between">${fadeBars(9)}</div>`,
      css: '.stage i{display:block;width:100%;border-radius:2px}',
    },
  ];

  const browser = await launchBrowser();
  for (const job of jobs) {
    const ctx = await browser.newContext({ deviceScaleFactor: 1, viewport: { width: job.w, height: job.h } });
    const p = await ctx.newPage();
    await p.setContent(page(job.w, job.h, job.html, fonts + (job.css ?? '')), { waitUntil: 'load' });
    await p.evaluate(() => document.fonts.ready);
    const target = path.join(outDir, job.file);
    await p.screenshot({ path: target, omitBackground: Boolean(job.transparent), type: 'png' });
    await ctx.close();
    if (job.site) await copyFile(target, path.join(siteBrand, job.file));
    console.log('✓', job.file, `${job.w}×${job.h}`);
  }
  await browser.close();
  await writeFile(path.join(outDir, 'README.md'), '# Exports PNG\n\nGénérés par `npm run brand:export` à partir de `brand/svg/`. Ne pas modifier à la main.\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
