// Uploads the PRIVATE premium content (content/premium/, git-ignored) to Supabase:
//   - template sources  -> table premium_templates
//   - PDF deliverables  -> private bucket "premium" + table premium_files
// Run by the owner on their own computer:  npm run premium:upload
// Needs a local .env (git-ignored) with SUPABASE_URL and SUPABASE_SECRET_KEY (or the legacy
// service_role key). The key is read from the file and never printed.
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { loadPremium, premiumRows } from './lib/premium.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const url = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !key) {
  console.error('Missing or invalid SUPABASE_URL / SUPABASE_SECRET_KEY in .env (see .env.example and docs/OWNER_SETUP.md).');
  process.exit(1);
}

const premium = await loadPremium(root);
if (!premium.available) {
  console.error('content/premium/ not found: nothing to upload.');
  process.exit(1);
}
const { templates, files } = premiumRows(premium);

console.log(`Target project: ${new URL(url).hostname}`);
console.log(`About to upload ${templates.length} premium templates and ${files.length} files (private bucket "premium").`);
if (!process.argv.includes('--yes')) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ok = (await rl.question('Type "upload" to continue: ')).trim() === 'upload';
  rl.close();
  if (!ok) process.exit(1);
}

const headers = { apikey: key, ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}) };

async function call(path, init) {
  const res = await fetch(`${url}${path}`, { ...init, headers: { ...headers, ...init.headers } });
  if (!res.ok) throw new Error(`${init.method} ${path.split('?')[0]} -> ${res.status} ${(await res.text()).slice(0, 200)}`);
}

await call('/rest/v1/premium_templates?on_conflict=id', {
  method: 'POST',
  headers: { 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
  body: JSON.stringify(templates.map((t) => ({ ...t, updated_at: new Date().toISOString() }))),
});
console.log(`✓ ${templates.length} templates`);

for (const f of files) {
  await call(`/storage/v1/object/premium/${f.path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/pdf', 'x-upsert': 'true', 'cache-control': 'private, max-age=0' },
    body: Buffer.from(f.base64, 'base64'),
  });
  console.log(`✓ ${f.path}`);
}

await call('/rest/v1/premium_files?on_conflict=id,lang', {
  method: 'POST',
  headers: { 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
  body: JSON.stringify(files.map(({ base64: _b, ...f }) => f)),
});
console.log(`✓ ${files.length} file records — done.`);
