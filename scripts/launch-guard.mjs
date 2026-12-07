// Pre-launch guard: lists what still blocks REAL sales. Exit code 1 while anything is missing.
// Run before switching the Supabase secrets to a live Mollie key + ALLOW_LIVE_PAYMENTS=true:
//   npm run launch:check
// It never changes anything; going live stays a manual decision of the owner.
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import site from '../src/config/site.mjs';
import { PRODUCTS, isSellable } from '../shared/catalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const blockers = [];
const L = site.legal;

for (const [k, label] of [['legalName', 'nom légal'], ['status', 'forme juridique'], ['address', 'adresse'], ['bce', 'numéro BCE'], ['vatRegime', 'régime TVA']]) if (!L[k]) blockers.push(`site.mjs: ${label} (legal.${k}) à compléter`);
if (!L.host.address) blockers.push('site.mjs: adresse de l’hébergeur (legal.host.address) à compléter');
if (!site.contactEmail) blockers.push('site.mjs: adresse e-mail de contact validée (contactEmail) à compléter');
if (/draft/i.test(site.legalVersion)) blockers.push(`site.mjs: legalVersion "${site.legalVersion}" est encore un brouillon (documents à faire valider)`);
if (!/^https:\/\//.test(process.env.SITE_URL ?? '')) blockers.push('SITE_URL (https) non défini pour le build de production');
if (!/^https:\/\/.+\/functions\/v1\/api\/?$/.test(process.env.FADEKIT_API_URL ?? '')) blockers.push('FADEKIT_API_URL non défini pour le build de production');
if (!Object.keys(PRODUCTS).some(isSellable)) blockers.push('aucun pack au statut "ready" dans le catalogue');

const legalDir = path.join(root, 'src/views/legal');
for (const lang of ['fr', 'en']) {
  for (const f of await readdir(path.join(legalDir, lang))) {
    const txt = await readFile(path.join(legalDir, lang, f), 'utf8');
    const n = (txt.match(/class="todo"/g) ?? []).length;
    if (n) blockers.push(`legal/${lang}/${f}: ${n} mention(s) [À COMPLÉTER / À VÉRIFIER]`);
  }
}
if (!existsSync(path.join(root, 'content/premium/index.mjs'))) blockers.push('contenu premium privé absent de cette machine (content/premium/)');

console.log('FADEKIT — vérification avant ouverture des ventes réelles\n');
console.log('À confirmer hors code (non vérifiable ici) :');
console.log('  - compte Mollie vérifié (KYC) et profil de site approuvé ; méthodes Bancontact + cartes activées');
console.log('  - avis du comptable : statut TVA, mentions de prix, facturation, conservation');
console.log('  - CGV, licence, confidentialité relues par un professionnel');
console.log('  - test réel de bout en bout en mode test Mollie sur le site déployé (paiement, e-mail, activation, remboursement)\n');
if (blockers.length) {
  console.error(`✗ ${blockers.length} point(s) bloquant(s) :\n  - ${blockers.join('\n  - ')}`);
  process.exit(1);
}
console.log('✓ Aucun bloquant détecté dans le code. La décision de passer en paiements réels reste au propriétaire.');
