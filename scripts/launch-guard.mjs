// Pre-launch guard: lists what is still missing before promoting the public site. Exit code 1 while
// anything is missing. It never changes anything.
//   npm run launch:check            (SITE_URL / FADEKIT_FORMS_URL as used by the GitHub Pages build)
// Paid packs: no payment solution is connected yet; opening sales will need its own checks.
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import site from '../src/config/site.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const blockers = [];
const L = site.legal;

for (const [k, label] of [['legalName', 'nom légal'], ['status', 'forme juridique'], ['address', 'adresse'], ['bce', 'numéro BCE'], ['vatRegime', 'régime TVA']]) if (!L[k]) blockers.push(`site.mjs: ${label} (legal.${k}) à compléter`);
if (!L.host.address) blockers.push('site.mjs: adresse de l’hébergeur GitHub (legal.host.address) à compléter');
if (!site.contactEmail) blockers.push('site.mjs: adresse e-mail de contact validée (contactEmail) à compléter');
if (/draft/i.test(site.legalVersion)) blockers.push(`site.mjs: legalVersion "${site.legalVersion}" est encore un brouillon (documents à faire valider)`);
if (!/^https:\/\//.test(process.env.SITE_URL ?? '')) blockers.push('SITE_URL (https) non défini (le workflow GitHub Pages le fournit automatiquement)');
if (!site.formsUrl) blockers.push('FADEKIT_FORMS_URL non défini : formulaires contact et liste d’attente désactivés (URL …/exec de l’Apps Script)');

const legalDir = path.join(root, 'src/views/legal');
for (const lang of ['fr', 'en']) {
  for (const f of await readdir(path.join(legalDir, lang))) {
    const txt = await readFile(path.join(legalDir, lang, f), 'utf8');
    const n = (txt.match(/class="todo"/g) ?? []).length;
    if (n) blockers.push(`legal/${lang}/${f}: ${n} mention(s) [À COMPLÉTER / À VÉRIFIER]`);
  }
}
if (!existsSync(path.join(root, 'content/premium/index.mjs'))) console.log('ℹ contenu premium privé absent de cette machine (content/premium/) : normal sur un clone public.\n');

console.log('FADEKIT — vérification avant promotion du site\n');
console.log('À confirmer hors code :');
console.log('  - pages légales relues (mentions légales, confidentialité, licence)');
console.log('  - formulaire de contact et liste d’attente testés sur le site en ligne (ligne dans la feuille + e-mail reçu)\n');
if (blockers.length) {
  console.error(`✗ ${blockers.length} point(s) à compléter :\n  - ${blockers.join('\n  - ')}`);
  process.exit(1);
}
console.log('✓ Aucun point bloquant détecté dans le code.');
