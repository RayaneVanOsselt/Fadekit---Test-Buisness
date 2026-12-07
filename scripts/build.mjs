// FADEKIT static site build.
// src/ (Nunjucks views + i18n + assets) -> dist/ (plain HTML/CSS/JS, deployed on Netlify; any static host works).
//
// Usage: npm run build
//   SITE_URL=https://example.netlify.app           absolute URLs (canonical, hreflang, sitemap, OG)
//   FADEKIT_API_URL=https://<ref>.supabase.co/functions/v1/api   connects the site to the API
//   (without FADEKIT_API_URL the site is a static demo: Studio works, sales/activation show "not connected")
import { cp, mkdir, readFile, rm, writeFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import nunjucks from 'nunjucks';

import site from '../src/config/site.mjs';
import { routes, specialPages, legalOrder } from '../src/config/routes.mjs';
import fr from '../src/i18n/fr.mjs';
import en from '../src/i18n/en.mjs';
import { PRODUCTS, formatPrice, isSellable } from '../shared/catalog.js';
import freeTemplates from '../templates/free/index.mjs';
import { premium as premiumMeta, categoryOrder } from '../templates/catalog.mjs';
import { loadPremium } from './lib/premium.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'src');
const DIST = path.join(root, 'dist');
const I18N = { fr, en };

const CSS_BUNDLE = ['tokens.css', 'base.css', 'components.css', 'sections.css'];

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

/** Public API base URL (always ends with "/"), or '' for the static demo build. */
function apiBase() {
  const raw = (process.env.FADEKIT_API_URL ?? '').trim();
  if (!raw) return '';
  const u = new URL(raw);
  const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw new Error('FADEKIT_API_URL must use https');
  return u.toString().replace(/\/?$/, '/');
}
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
    filter: (p) => !(p.includes(`${path.sep}css${path.sep}`) && !p.endsWith('studio.css')),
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

  const bootScript = "document.documentElement.classList.replace('no-js','js');";
  const bootHash = sha(bootScript).toString('base64');
  // API (Supabase Edge Function) URL, injected at build time. Empty = static demo mode.
  const apiUrl = apiBase();
  const apiOrigin = apiUrl ? new URL(apiUrl).origin : '';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'sha256-${bootHash}'`,
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${apiOrigin ? ` ${apiOrigin}` : ''}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join('; ');

  const routeById = Object.fromEntries(routes.map((r) => [r.id, r]));
  const absUrl = (p) => `${site.siteUrl}/${p}`;
  const categories = categoryOrder.filter((c) => catalog.some((t) => t.category === c));

  const pages = [];
  for (const r of routes) for (const lang of site.languages) pages.push({ route: r, lang, out: r.path[lang] });
  for (const sp of specialPages) pages.push({ route: { ...sp, path: { fr: sp.file, en: sp.file }, noindex: true }, lang: sp.lang, out: sp.file, special: true });

  for (const { route, lang, out, special } of pages) {
    const t = I18N[lang];
    const rel = relPrefix(out);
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

    const products = Object.fromEntries(
      Object.values(PRODUCTS).map((p) => [p.sku, { ...p, sellable: isSellable(p.sku), priceDisplay: p.priceCents ? formatPrice(p.priceCents, site.locales[lang]) : t.products.FREE.priceLabel }]),
    );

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
      apiUrl,
      bootScript,
      version,
      year: new Date().getFullYear(),
      legalOrder,
      products,
      showStatus: true,
      strictReferrer: route.id === 'activation' || route.id === 'library',
      galleryTemplates: catalog,
      galleryCategories: categories,
      packTemplates: route.data?.sku === 'SOCIAL' ? catalog.filter((c) => c.tier === 'social' || c.tier === 'free') : [],
      jsonLd: safeJson(jsonLd(lang, t)),
      faqJsonLd: safeJson({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: t.faq.items.map((i) => ({ '@type': 'Question', name: i.q, acceptedAnswer: { '@type': 'Answer', text: i.a } })),
      }),
      studioData: safeJson({
        lang,
        i18n: { ...t.studio, categories: t.categories, formats: t.formats, tiers: t.tiers, packs: { social: t.products.SOCIAL.name, pro: t.products.PRO.name } },
        urls: { social: url('pack-social'), pro: url('pack-growth'), free: asset('templates/free.json'), catalog: asset('templates/catalog.json'), previews: `${rel}assets/previews/` },
      }),
      checkoutData: safeJson({
        lang,
        products: Object.fromEntries(Object.values(products).map((p) => [p.sku, { priceDisplay: p.priceDisplay, sellable: p.sellable, name: t.products[p.sku].name }])),
        i18n: { errors: t.checkout.errors, pay: t.checkout.pay, redirecting: t.checkout.redirecting, notSellable: t.checkout.notSellable },
        urls: { success: url('order-success'), cancelled: url('order-cancelled'), pending: url('order-pending') },
      }),
      orderI18n: safeJson({ lang, i18n: t.order }),
      libraryI18n: safeJson({ lang, i18n: t.library, names: Object.fromEntries(Object.keys(PRODUCTS).map((s) => [s, t.products[s].name])) }),
      activationI18n: safeJson({ lang, i18n: t.activation, names: Object.fromEntries(Object.keys(PRODUCTS).map((s) => [s, t.products[s].name])) }),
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
  const noindexPaths = routes.filter((r) => r.noindex).flatMap((r) => site.languages.map((l) => `/${r.path[l]}`));
  await writeFile(
    path.join(DIST, 'robots.txt'),
    `User-agent: *\nAllow: /\n${noindexPaths.map((p) => `Disallow: ${p}`).join('\n')}\nDisallow: /api/\n\nSitemap: ${site.siteUrl}/sitemap.xml\n`,
  );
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
  await writeFile(path.join(DIST, '.nojekyll'), '');
  await writeFile(path.join(DIST, '_headers'), headersFile(csp));
  await writeFile(path.join(DIST, '_redirects'), redirectsFile());
  const prem = await loadPremium(root);

  if (!quiet) {
    console.log(`✓ Built ${pages.length} pages into dist/ in ${Date.now() - t0} ms (version ${version})`);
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
    studio: [t.studio.title, t.studio.description],
    checkout: [t.checkout.title, t.meta.description],
    'order-success': [t.order.titles.success, t.meta.description],
    'order-cancelled': [t.order.titles.cancelled, t.meta.description],
    'order-pending': [t.order.titles.pending, t.meta.description],
    library: [t.library.title, t.meta.description],
    activation: [t.activation.title, t.activation.lead],
    faq: [t.faq.title, t.faq.description],
    contact: [t.contact.title, t.contact.description],
    withdrawal: [t.withdrawal.title, t.withdrawal.description],
    404: [t.notFound.title, t.notFound.text],
    500: [t.serverError.title, t.serverError.text],
  };
  if (map[id]) return { title: map[id][0], description: map[id][1] };
  if (route.legal) return { title: `${t.legalNav[id]} — FADEKIT`, description: t.lang === 'en' ? `${t.legalNav[id]} of FADEKIT, the visual studio for barbers: the document in force, its version and how to contact us.` : `${t.legalNav[id]} de FADEKIT, le studio visuel pour barbiers : document en vigueur, version et moyens de contact.` };
  return { title: 'FADEKIT', description: t.meta.description };
}

function jsonLd(lang, t) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${site.siteUrl}/#org`, name: 'FADEKIT', url: `${site.siteUrl}/`, logo: `${site.siteUrl}/assets/img/brand/icon-512.png` },
      { '@type': 'WebSite', '@id': `${site.siteUrl}/#site`, name: 'FADEKIT', url: `${site.siteUrl}/`, inLanguage: lang, description: t.meta.description, publisher: { '@id': `${site.siteUrl}/#org` } },
    ],
  };
}

function headersFile(csp) {
  // Netlify custom headers (https://docs.netlify.com/manage/routing/headers/). The <meta> CSP in
  // each page is the fallback on hosts that ignore this file.
  return `/*
  Content-Security-Policy: ${csp}; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000; includeSubDomains

/assets/*
  Cache-Control: public, max-age=604800

/activation/*
  Referrer-Policy: no-referrer
  Cache-Control: no-store

/en/activation/*
  Referrer-Policy: no-referrer
  Cache-Control: no-store

/bibliotheque/*
  Referrer-Policy: no-referrer
  Cache-Control: no-store

/en/library/*
  Referrer-Policy: no-referrer
  Cache-Control: no-store

/commande/*
  Cache-Control: no-store

/en/order/*
  Cache-Control: no-store
`;
}

function redirectsFile() {
  // Netlify redirects: old access URLs -> activation; unknown paths -> 404 page.
  return `/acces/*       /activation/     301
/en/access/*   /en/activation/  301
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  build().catch((err) => {
    console.error('✗ Build failed:', err.message);
    process.exit(1);
  });
}
