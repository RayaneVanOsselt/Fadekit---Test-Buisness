// French typography applied to every French string at build time, so the copy in src/i18n/fr.mjs can be
// written with ordinary spaces: non-breaking space (U+00A0) before « : ; ! ? », inside « … », and between a
// number and its unit (9,90 €, 16 h). Keeps the punctuation from being stranded at the start of a line.
const NBSP = ' ';

export function frenchTypo(s) {
  if (typeof s !== 'string') return s;
  return s
    .replace(/ ([:;!?»])/g, `${NBSP}$1`)
    .replace(/« /g, `«${NBSP}`)
    .replace(/(\d) (€|h\b|%|Mo\b|px\b)/g, `$1${NBSP}$2`);
}

/** Deep copy of a dictionary with frenchTypo applied to every string. */
export function frenchTypoDeep(v) {
  if (typeof v === 'string') return frenchTypo(v);
  if (Array.isArray(v)) return v.map(frenchTypoDeep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, frenchTypoDeep(x)]));
  return v;
}
