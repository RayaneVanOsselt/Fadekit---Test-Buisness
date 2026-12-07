// Crawls dist/ and checks every internal link/asset resolves, plus basic SEO invariants per page:
// lang attribute, one <h1>, <title>, meta description, canonical, hreflang targets.
import { existsSync, statSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import site from '../src/config/site.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(root, 'dist');
const problems = [];
// Root-level pages (404.html) use paths from the site root, e.g. /<repo>/assets/… on GitHub Pages.
const BASE = new URL(site.siteUrl).pathname.replace(/\/?$/, '/');

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

function resolves(fromFile, ref) {
  const clean = ref.split('#')[0].split('?')[0];
  if (!clean) return true;
  if (clean.startsWith('/') && !clean.startsWith(BASE)) return false;
  const target = clean.startsWith('/') ? path.join(DIST, decodeURIComponent(clean.slice(BASE.length))) : path.resolve(path.dirname(fromFile), decodeURIComponent(clean));
  if (!target.startsWith(DIST)) return false;
  if (existsSync(target) && statSync(target).isFile()) return true;
  return existsSync(path.join(target, 'index.html'));
}

const pages = await walk(DIST);
for (const file of pages) {
  const rel = path.relative(DIST, file);
  const html = await readFile(file, 'utf8');
  const refs = [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  for (const ref of refs) {
    if (/^(https?:|mailto:|tel:|data:|#|javascript:)/.test(ref)) continue;
    if (/(^|\/)api\//.test(ref) && !ref.endsWith('config.json')) continue; // dynamic API (Worker)
    if (!resolves(file, ref)) problems.push(`${rel}: broken link → ${ref}`);
  }
  if (!/<html lang="(fr|en)"/.test(html)) problems.push(`${rel}: missing lang attribute`);
  const h1 = (html.match(/<h1[\s>]/g) ?? []).length;
  if (h1 !== 1) problems.push(`${rel}: ${h1} <h1> (expected 1)`);
  if (!/<title>[^<]{10,}<\/title>/.test(html)) problems.push(`${rel}: missing/short <title>`);
  if (!/<meta name="description" content="[^"]{30,}"/.test(html)) problems.push(`${rel}: missing/short meta description`);
  if (!/noindex/.test(html) && !/<link rel="canonical" href="[^"]+"/.test(html)) problems.push(`${rel}: missing canonical`);
}

if (problems.length) {
  console.error(`✗ ${problems.length} link/SEO problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ ${pages.length} pages: internal links, assets and SEO basics OK`);
