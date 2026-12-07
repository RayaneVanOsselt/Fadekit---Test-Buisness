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
