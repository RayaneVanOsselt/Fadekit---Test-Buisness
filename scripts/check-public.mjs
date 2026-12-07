// Safety net before anything is published. Fails (exit 1) if the public output or the git index
// could leak: premium sources/files, secrets, source maps, private env files, e-mail addresses.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PREMIUM_MARKER } from './lib/premium.mjs';
import { premium as premiumMeta } from '../templates/catalog.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(root, 'dist');
const problems = [];

const SECRET_PATTERNS = [
  // Mollie API keys are "live_"/"test_" + 30 characters (a run of one repeated character = test fixture)
  [/\b(live|test)_(?!([A-Za-z0-9])\2{29}\b)[A-Za-z0-9]{30}\b/, 'Mollie API key'],
  [/\baccess_[A-Za-z0-9]{40}\b/, 'Mollie access token'],
  [/sb_secret_[A-Za-z0-9_-]{16,}/, 'Supabase secret key'],
  [/\bsbp_[0-9a-f]{40}\b/, 'Supabase access token'],
  [/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'JWT (Supabase service key?)'],
  [/sk_(live|test)_[0-9A-Za-z]{8,}/, 'Stripe secret key'],
  [/rk_(live|test)_[0-9A-Za-z]{8,}/, 'Stripe restricted key'],
  [/whsec_[0-9A-Za-z]{8,}/, 'Stripe webhook secret'],
  [/AKIA[0-9A-Z]{16}/, 'AWS key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/ghp_[0-9A-Za-z]{30,}|github_pat_[0-9A-Za-z_]{30,}/, 'GitHub token'],
  [/AIza[0-9A-Za-z_-]{35}/, 'Google API key'],
  [/xox[baprs]-[0-9A-Za-z-]{10,}/, 'Slack token'],
];
const PRIVATE_NAMES = ['fadekit-guide-pack-social', 'fadekit-30-legendes', 'fadekit-30-captions', 'premium.generated'];
const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.xml', '.txt', '.webmanifest', '.svg', '.md', '']);
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const ALLOWED_EMAIL = /@(example\.(com|org|net)|fadekit\.invalid)$/i;

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

// 1) dist/
if (!existsSync(DIST)) {
  console.error('✗ dist/ missing: run npm run build first');
  process.exit(1);
}
const premiumIds = premiumMeta.map((m) => m.id);
for (const file of await walk(DIST)) {
  const rel = path.relative(root, file);
  const ext = path.extname(file);
  if (ext === '.map') problems.push(`${rel}: source map in public output`);
  if (/(^|\/)(\.env|\.dev\.vars)/.test(rel)) problems.push(`${rel}: env file in public output`);
  if (PRIVATE_NAMES.some((n) => rel.includes(n))) problems.push(`${rel}: private file name in public output`);
  if (!TEXT_EXT.has(ext)) continue;
  const txt = await readFile(file, 'utf8');
  if (txt.includes(PREMIUM_MARKER)) problems.push(`${rel}: contains the premium marker`);
  if (/sourceMappingURL=/.test(txt)) problems.push(`${rel}: sourceMappingURL reference`);
  for (const [re, label] of SECRET_PATTERNS) if (re.test(txt)) problems.push(`${rel}: looks like a ${label}`);
  for (const m of txt.match(EMAIL) ?? []) if (!ALLOWED_EMAIL.test(m) && !/\.(png|webp|jpg|svg|woff2)$/i.test(m)) problems.push(`${rel}: e-mail address published (${m.replace(/^(.).*@/, '$1…@')})`);
}

// 2) Public template JSON must only contain FREE sources
for (const f of ['assets/templates/free.json', 'assets/templates/catalog.json']) {
  const p = path.join(DIST, f);
  if (!existsSync(p)) continue;
  const data = JSON.parse(await readFile(p, 'utf8'));
  if (f.endsWith('free.json')) {
    for (const t of data) {
      if (t.tier !== 'free') problems.push(`${f}: non-free template ${t.id}`);
      if (premiumIds.includes(t.id)) problems.push(`${f}: premium id ${t.id}`);
    }
  } else {
    for (const t of data) if (t.layers || t.defaults || t.fields) problems.push(`${f}: catalogue entry ${t.id} carries template source`);
  }
}

// 3) Git index: nothing private may be tracked
try {
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const f of tracked) {
    if (/^(content\/premium|build|dist|node_modules)\//.test(f)) problems.push(`git: ${f} is tracked (must stay private/ignored)`);
    if (/(^|\/)(\.env(\..+)?|\.dev\.vars(\..+)?)$/.test(f) && !/\.example$/.test(f)) problems.push(`git: ${f} is tracked`);
  }
  const staged = execFileSync('git', ['ls-files', '-z', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const f of [...tracked, ...staged]) {
    if (!/\.(js|mjs|json|md|njk|html|css|yml|yaml|toml|jsonc|gs|txt|sql|csv|example|sh)$/.test(f)) continue;
    if (f === 'scripts/check-public.mjs') continue;
    const txt = await readFile(path.join(root, f), 'utf8').catch(() => '');
    if (txt.includes(PREMIUM_MARKER) && !/scripts\/lib\/premium\.mjs$|tests\//.test(f)) problems.push(`repo: ${f} contains the premium marker`);
    for (const [re, label] of SECRET_PATTERNS) if (re.test(txt)) problems.push(`repo: ${f} looks like it contains a ${label}`);
  }
} catch {
  console.warn('! git not available: repository checks skipped');
}

if (problems.length) {
  console.error(`✗ Public output check failed (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('✓ Public output clean: no premium source, private file, secret, source map or e-mail address.');
