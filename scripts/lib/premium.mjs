// Loads PRIVATE premium content from content/premium/ (git-ignored).
// Returns empty data when the folder is absent (e.g. in CI or on a fresh clone of the public repo).
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const PREMIUM_MARKER = 'FADEKIT-PREMIUM-SOURCE';

export async function loadPremium(root) {
  const dir = path.join(root, 'content/premium');
  const entry = path.join(dir, 'index.mjs');
  if (!existsSync(entry)) return { available: false, templates: [], files: [] };
  const mod = await import(pathToFileURL(entry).href + `?t=${Date.now()}`);
  const templates = (mod.templates ?? []).map((t) => ({ ...t, _private: PREMIUM_MARKER }));
  const files = [];
  const filesDir = path.join(dir, 'files');
  if (existsSync(filesDir)) {
    for (const name of (await readdir(filesDir)).sort()) {
      if (name.startsWith('.')) continue;
      const buf = await readFile(path.join(filesDir, name));
      files.push({ name, size: buf.length, base64: buf.toString('base64') });
    }
  }
  return { available: true, templates, files, fileMeta: mod.files ?? {} };
}

/**
 * Rows to load into Supabase (table premium_templates, table premium_files + private bucket "premium").
 * Storage path: <sku>/<lang>/<file name>, e.g. social/fr/fadekit-guide-pack-social-fr.pdf
 */
export function premiumRows(premium) {
  const templates = premium.templates.map(({ _private, ...t }) => ({ id: t.id, tier: t.tier, data: t }));
  const files = [];
  for (const [id, meta] of Object.entries(premium.fileMeta ?? {})) {
    for (const lang of ['fr', 'en']) {
      const name = meta.file?.[lang];
      const f = premium.files.find((x) => x.name === name);
      if (!f) throw new Error(`premium file missing: ${name} (${id}/${lang}) — run npm run content:build`);
      files.push({ id, lang, sku: meta.sku, path: `${meta.sku.toLowerCase()}/${lang}/${name}`, name: meta.name[lang], size_bytes: f.size, base64: f.base64 });
    }
  }
  return { templates, files };
}
