// FADEKIT static site build.
// src/ (Nunjucks views + i18n + assets) -> dist/ (plain HTML/CSS/JS, deployed on GitHub Pages; any static host works).
// All internal links are relative, so the site works under a sub-path (https://<user>.github.io/<repo>/).
//
// Usage: npm run build
//   SITE_URL=https://<user>.github.io/<repo>     absolute URLs (canonical, hreflang, sitemap, OG) and 404 page paths
//   FADEKIT_FORMS_URL=https://script.google.com/macros/s/…/exec   Apps Script Web App receiving the forms
//   (without it, the contact and waitlist forms are shown disabled with an honest notice)
import { cp, mkdir, readFile, rm, writeFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import nunjucks from 'nunjucks';

import site from '../src/config/site.mjs';
import { routes, specialPages, legalOrder } from '../src/config/routes.mjs';
import fr from '../src/i18n/fr.mjs';
import { frenchTypoDeep } from './lib/typo.mjs';
import { buildKnowledge } from './lib/assistant-knowledge.mjs';
import testimonialsSrc from '../src/config/testimonials.mjs';
import en from '../src/i18n/en.mjs';
import { PRODUCTS, CURRENCY, formatPrice, isSellable } from '../shared/catalog.js';
import freeTemplates from '../templates/free/index.mjs';
import { premium as premiumMeta, categoryOrder } from '../templates/catalog.mjs';
import { loadPremium } from './lib/premium.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'src');
const DIST = path.join(root, 'dist');
const I18N = { fr: frenchTypoDeep(fr), en };

const CSS_BUNDLE = ['tokens.css', 'base.css', 'components.css', 'sections.css', 'intro.css'];

/* ------------------------------------------------------------ helpers */

function keyPaths(obj, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) out.push(...keyPaths(v, p));
    else out.push(p);
  }
  return out;
}

export function checkI18n() {
  const a = new Set(keyPaths(fr));
  const b = new Set(keyPaths(en));
  const missingEn = [...a].filter((k) => !b.has(k));
  const missingFr = [...b].filter((k) => !a.has(k));
  if (missingEn.length || missingFr.length) {
    throw new Error(`i18n keys mismatch.\n  missing in en: ${missingEn.join(', ') || '—'}\n  missing in fr: ${missingFr.join(', ') || '—'}`);
  }
}

const sha = (s) => createHash('sha256').update(s).digest();

/** Google Apps Script Web App URL receiving the forms, or '' when not configured yet. */
export function formsEndpoint(raw = site.formsUrl) {
  const v = (raw ?? '').trim();
  if (!v) return '';
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{10,}\/exec$/.test(v)) {
    throw new Error('FADEKIT_FORMS_URL must look like https://script.google.com/macros/s/<id>/exec (Apps Script › Deploy › Web app URL)');
  }
  return v;
}

/** Path of the site on its host ("/" locally, "/<repo>/" on GitHub Pages), used by root-level pages like 404.html. */
const basePath = () => new URL(site.siteUrl).pathname.replace(/\/?$/, '/');
const safeJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

function relPrefix(outPath) {
  // outPath like "packs/social/" or "" or "404.html"
  const dir = outPath.endsWith('/') ? outPath : path.posix.dirname(outPath) === '.' ? '' : path.posix.dirname(outPath) + '/';
  const depth = dir.split('/').filter(Boolean).length;
  return depth ? '../'.repeat(depth) : './';
}

async function walk(dir) {
  const out = [];
  for (const name of await readdir(dir)) {
    const p = path.join(dir, name);
    const s = await stat(p);
    if (s.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

/* ------------------------------------------------------------ build */

export async function build({ quiet = false } = {}) {
  const t0 = Date.now();
  checkI18n();
  await rm(DIST, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 });
  await mkdir(DIST, { recursive: true });

  // 1) Static assets (fonts, images, js, previews). CSS is bundled separately.
  await cp(path.join(SRC, 'assets'), path.join(DIST, 'assets'), {
    recursive: true,
    filter: (p) => !(p.includes(`${path.sep}css${path.sep}`) && !p.endsWith('studio.css') && !p.endsWith('assistant.css')),
  });
  const css = (await Promise.all(CSS_BUNDLE.map((f) => readFile(path.join(SRC, 'assets/css', f), 'utf8')))).join('\n');
  await writeFile(path.join(DIST, 'assets/css/site.css'), css);

  // 2) Templates: free sources (public) + public catalogue (metadata only)
  const previewsDir = path.join(SRC, 'assets/previews');
  const hasPreview = (id) => existsSync(path.join(previewsDir, `${id}.webp`));
  const freeMeta = freeTemplates.map(({ id, tier, category, name }) => ({ id, tier, category, name, preview: hasPreview(id) }));
  const premiumWithPreview = premiumMeta.filter((m) => hasPreview(m.id)).map((m) => ({ ...m, preview: true }));
  const catalog = [...freeMeta, ...premiumWithPreview];
  await mkdir(path.join(DIST, 'assets/templates'), { recursive: true });
  await writeFile(path.join(DIST, 'assets/templates/free.json'), JSON.stringify(freeTemplates));
  await writeFile(path.join(DIST, 'assets/templates/catalog.json'), JSON.stringify(catalog));

  // 3) Version hash for cache busting
  const assetFiles = await walk(path.join(DIST, 'assets'));
  const h = createHash('sha256');
  for (const f of assetFiles.sort()) h.update(await readFile(f));
  const version = h.digest('hex').slice(0, 10);

  // 4) Render pages
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(path.join(SRC, 'views')), {
    autoescape: true,
    trimBlocks: true,
    lstripBlocks: true,
  });
  env.addFilter('json', (v) => new nunjucks.runtime.SafeString(safeJson(v)));
  // Escapes the text, then highlights the [À COMPLÉTER] / [TO COMPLETE] markers so they stay visible until filled in.
  env.addFilter('todo', (v) => {
    const esc = nunjucks.lib.escape(String(v ?? ''));
    return new nunjucks.runtime.SafeString(esc.replace(/\[(À COMPLÉTER|TO COMPLETE)\]/g, '<span class="todo">[$1]</span>'));
  });

  // Turn the privacy-policy phrase of a consent sentence into the link (FR text after the NBSP pass).
  env.addFilter('privacyLink', (v, href) => {
    const esc = nunjucks.lib.escape(String(v ?? ''));
    const link = (m) => `<a href="${nunjucks.lib.escape(href)}">${m}</a>`;
    const out = esc.replace(/politique de confidentialité|privacy policy/, link);
    return new nunjucks.runtime.SafeString(out === esc ? `${esc} ${link(nunjucks.lib.escape(href.includes('/en/') ? 'Privacy' : 'Confidentialité'))}` : out);
  });

  // Also decides, before the first paint, whether the home intro plays (see assets/js/intro.js).
  const bootScript =
    "var d=document.documentElement;d.classList.replace('no-js','js');" +
    "try{if(d.dataset.intro&&!location.hash&&!sessionStorage.getItem('fadekit:intro')&&!matchMedia('(prefers-reduced-motion: reduce)').matches)d.classList.add('intro-on')}catch(e){}";
  const bootHash = sha(bootScript).toString('base64');
  // Forms endpoint (Apps Script Web App). Its POST answer is redirected to script.googleusercontent.com.
  const formsUrl = formsEndpoint();
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'sha256-${bootHash}'`,
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${formsUrl ? ' https://script.google.com https://script.googleusercontent.com' : ''}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join('; ');

  const routeById = Object.fromEntries(routes.map((r) => [r.id, r]));
  const absUrl = (p) => `${site.siteUrl}/${p}`;
  const categories = categoryOrder.filter((c) => catalog.some((t) => t.category === c));

  const productsFor = (lang) =>
    Object.fromEntries(
      Object.values(PRODUCTS).map((p) => [p.sku, { ...p, sellable: isSellable(p.sku), priceDisplay: p.priceCents ? formatPrice(p.priceCents, site.locales[lang]) : I18N[lang].products.FREE.priceLabel }]),
    );

  // Assistant knowledge, one file per language (src/assistant/connaissances.json + catalogue + i18n)
  const assistantSrc = JSON.parse(await readFile(path.join(SRC, 'assistant/connaissances.json'), 'utf8'));
  await mkdir(path.join(DIST, 'assets/assistant'), { recursive: true });
  for (const lang of site.languages) {
    const routePath = (id) => {
      if (!routeById[id]) throw new Error(`assistant: unknown route id "${id}"`);
      return routeById[id].path[lang];
    };
    const kb = buildKnowledge({ src: assistantSrc, lang, t: I18N[lang], products: productsFor(lang), path: routePath });
    await writeFile(path.join(DIST, `assets/assistant/connaissances.${lang}.json`), JSON.stringify(lang === 'fr' ? frenchTypoDeep(kb) : kb));
  }

  const pages = [];
  for (const r of routes) for (const lang of site.languages) pages.push({ route: r, lang, out: r.path[lang] });
  for (const sp of specialPages) pages.push({ route: { ...sp, path: { fr: sp.file, en: sp.file }, noindex: true }, lang: sp.lang, out: sp.file, special: true });

  for (const { route, lang, out, special } of pages) {
    const t = I18N[lang];
    // 404.html is served at any missing URL: it needs paths from the site root, not relative ones.
    const rel = special ? basePath() : relPrefix(out);
    const url = (id, l = lang) => {
      const target = routeById[id];
      if (!target) throw new Error(`Unknown route id "${id}" (from ${route.id})`);
      return rel + target.path[l] || './';
    };
    const asset = (p, versioned = true) => `${rel}assets/${p}${versioned ? `?v=${version}` : ''}`;
    const alt = Object.fromEntries(site.languages.map((l) => [l, special ? `${rel}${l === 'fr' ? '' : 'en/'}` : rel + route.path[l] || './']));
    const alternates = special
      ? []
      : [...site.languages.map((l) => ({ hreflang: l, href: absUrl(route.path[l]) })), { hreflang: 'x-default', href: absUrl(route.path[site.defaultLang]) }];

    const products = productsFor(lang);
    const showAssistant = site.assistant && !special && !route.studio;

    const { title, description } = pageMeta(route, t);
    const data = {
      lang,
      t,
      en,
      site,
      page: { id: route.id, data: route.data ?? {} },
      title,
      description,
      noindex: Boolean(route.noindex),
      canonical: special ? null : absUrl(route.path[lang]),
      alternates,
      alt,
      rel,
      url,
      asset,
      csp,
      formsUrl,
      bootScript,
      version,
      year: new Date().getFullYear(),
      legalOrder,
      products,
      showStatus: true,
      // Only real, consented testimonials are rendered (see src/config/testimonials.mjs)
      testimonials: testimonialsSrc.filter((x) => x.consent === true && x.quote?.[lang] && x.author),
      galleryTemplates: catalog,
      galleryCategories: categories,
      packTemplates: route.data?.sku === 'SOCIAL' ? catalog.filter((c) => c.tier === 'social' || c.tier === 'free') : [],
      jsonLd: safeJson(jsonLd(lang, t)),
      packsJsonLd: route.id === 'packs' ? safeJson(packsJsonLd(t, products, absUrl(route.path[lang]))) : '',
      faqJsonLd: safeJson({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: t.faq.items.map((i) => ({ '@type': 'Question', name: i.q, acceptedAnswer: { '@type': 'Answer', text: i.a } })),
      }),
      assistantData: showAssistant
        ? safeJson({
            lang,
            root: rel,
            knowledge: asset(`assistant/connaissances.${lang}.json`),
            css: asset('css/assistant.css'),
            panel: asset('js/assistant/panel.js'),
            labels: t.assistant,
            links: { faq: { href: url('faq'), label: t.nav.faq }, contact: { href: url('contact'), label: t.assistant.contact } },
          })
        : '',
      studioData: safeJson({
        lang,
        i18n: { ...t.studio, categories: t.categories, formats: t.formats, tiers: t.tiers, packs: { social: t.products.SOCIAL.name, pro: t.products.PRO.name } },
        urls: { social: url('pack-social'), pro: url('pack-growth'), free: asset('templates/free.json'), catalog: asset('templates/catalog.json'), previews: `${rel}assets/previews/` },
      }),
    };

    const html = env.render(route.view, data);
    const file = out.endsWith('.html') ? path.join(DIST, out) : path.join(DIST, out, 'index.html');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, html);
  }

  // 5) SEO + platform files
  const indexable = routes.filter((r) => !r.noindex);
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${indexable
  .flatMap((r) =>
    site.languages.map(
      (l) => `  <url>
    <loc>${absUrl(r.path[l])}</loc>
${site.languages.map((x) => `    <xhtml:link rel="alternate" hreflang="${x}" href="${absUrl(r.path[x])}"/>`).join('\n')}
    <priority>${(r.priority ?? 0.5).toFixed(1)}</priority>
  </url>`,
    ),
  )
  .join('\n')}
</urlset>
`;
  await writeFile(path.join(DIST, 'sitemap.xml'), sitemap);
  await writeFile(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${site.siteUrl}/sitemap.xml\n`);
  await writeFile(
    path.join(DIST, 'manifest.webmanifest'),
    JSON.stringify(
      {
        name: 'FADEKIT',
        short_name: 'FADEKIT',
        start_url: './',
        display: 'standalone',
        background_color: '#101110',
        theme_color: '#101110',
        icons: [
          { src: 'assets/img/brand/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'assets/img/brand/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'assets/img/brand/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      null,
      2,
    ),
  );
  await writeFile(path.join(DIST, '.nojekyll'), ''); // GitHub Pages: serve files as-is (no Jekyll)
  const prem = await loadPremium(root);

  if (!quiet) {
    console.log(`✓ Built ${pages.length} pages into dist/ in ${Date.now() - t0} ms (version ${version})`);
    console.log(`  forms: ${formsUrl ? 'connected to Apps Script' : 'not connected (FADEKIT_FORMS_URL empty)'} · base path ${basePath()}`);
    console.log(`  templates: ${freeTemplates.length} free, ${premiumWithPreview.length}/${premiumMeta.length} premium previews, premium sources ${prem.available ? `found (${prem.templates.length})` : 'absent (public build)'}`);
  }
  return { version, pages: pages.length };
}

function pageMeta(route, t) {
  const id = route.id;
  const map = {
    home: [t.home.title, t.meta.description],
    packs: [t.packs.title, t.packs.description],
    'pack-social': [t.pack.socialTitle, t.pack.socialDesc],
    'pack-growth': [t.pack.growthTitle, t.pack.growthDesc],
    'pack-elite': [t.pack.eliteTitle, t.pack.eliteDesc],
    'pack-custom': [t.pack.customTitle, t.pack.customDesc],
    studio: [t.studio.title, t.studio.description],
    faq: [t.faq.title, t.faq.description],
    contact: [t.contact.title, t.contact.description],
    thanks: [t.thanks.title, t.thanks.description],
    404: [t.notFound.title, t.notFound.text],
    500: [t.serverError.title, t.serverError.text],
  };
  if (map[id]) return { title: map[id][0], description: map[id][1] };
  if (route.legal) return { title: `${t.legalNav[id]} — FADEKIT`, description: t.lang === 'en' ? `${t.legalNav[id]} of FADEKIT, the visual studio for barbers: the document in force, its version and how to contact us.` : `${t.legalNav[id]} de FADEKIT, le studio visuel pour barbiers : document en vigueur, version et moyens de contact.` };
  return { title: 'FADEKIT', description: t.meta.description };
}

/** Packs page: one Product + Offer per priced pack (prices from the catalogue), the custom service, and the packs FAQ. */
function packsJsonLd(t, products, pageUrl) {
  const org = { '@id': `${site.siteUrl}/#org` };
  const product = (sku) => ({
    '@type': 'Product',
    name: `FADEKIT ${t.products[sku].name}`,
    description: t.products[sku].tagline,
    brand: org,
    offers: { '@type': 'Offer', price: (products[sku].priceCents / 100).toFixed(2), priceCurrency: CURRENCY, url: pageUrl },
  });
  return {
    '@context': 'https://schema.org',
    '@graph': [
      product('SOCIAL'),
      product('PRO'),
      product('ELITE'),
      { '@type': 'Service', name: `FADEKIT ${t.products.CUSTOM.name}`, description: t.products.CUSTOM.tagline, provider: org, areaServed: 'BE', url: pageUrl },
      { '@type': 'FAQPage', mainEntity: t.offer.faq.map((i) => ({ '@type': 'Question', name: i.q, acceptedAnswer: { '@type': 'Answer', text: i.a } })) },
    ],
  };
}

function jsonLd(lang, t) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${site.siteUrl}/#org`,
        name: 'FADEKIT',
        url: `${site.siteUrl}/`,
        logo: `${site.siteUrl}/assets/img/brand/icon-512.png`,
        description: t.meta.description,
        areaServed: { '@type': 'Country', name: 'BE' },
        knowsLanguage: ['fr', 'en'],
        ...(Object.values(site.social ?? {}).some(Boolean) ? { sameAs: Object.values(site.social).filter(Boolean) } : {}),
      },
      { '@type': 'WebSite', '@id': `${site.siteUrl}/#site`, name: 'FADEKIT', url: `${site.siteUrl}/`, inLanguage: lang, description: t.meta.description, publisher: { '@id': `${site.siteUrl}/#org` } },
    ],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  build().catch((err) => {
    console.error('✗ Build failed:', err.message);
    process.exit(1);
  });
}
