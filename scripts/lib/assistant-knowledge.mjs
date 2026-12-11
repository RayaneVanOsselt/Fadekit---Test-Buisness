// Builds the assistant's knowledge file for one language from src/assistant/connaissances.json, the catalogue
// (prices, statuses) and the i18n dictionary (pack copy, FAQ answers). Output: assets/assistant/connaissances.<lang>.json.
// Fails the build on any broken reference, so the assistant can never show an unknown page or a missing answer.
import { normalize } from '../../src/assets/js/assistant/engine.js';

export const PACK_SLUGS = { SOCIAL: 'social', PRO: 'growth', ELITE: 'elite', CUSTOM: 'sur-mesure', ADVICE: 'conseil' };
const PACK_ROUTES = { SOCIAL: 'pack-social', PRO: 'pack-growth', ELITE: 'pack-elite', CUSTOM: 'pack-custom' };
const TODO = /\[(?:À COMPLÉTER|TO COMPLETE)[^\]]*\]/;

/**
 * @param {object} o
 * @param {object} o.src    parsed connaissances.json
 * @param {string} o.lang   'fr' | 'en'
 * @param {object} o.t      i18n dictionary of that language (after French typography for fr)
 * @param {object} o.products products with priceDisplay and status (as given to the templates)
 * @param {(id: string) => string} o.path  route id -> path from the site root ('' = home)
 */
export function buildKnowledge({ src, lang, t, products, path }) {
  const L = (v, where) => {
    const s = v && typeof v === 'object' ? v[lang] : v;
    if (typeof s !== 'string' || !s) throw new Error(`assistant: missing ${lang} text for ${where}`);
    return s;
  };
  const lookup = (ref) => {
    const v = ref.split('.').reduce((o, k) => o?.[k], t);
    if (typeof v !== 'string') throw new Error(`assistant: answerFrom "${ref}" not found in i18n (${lang})`);
    return v;
  };
  const href = (id) => {
    const [route, hash] = id.split('#');
    const p = path(route); // throws on unknown route
    return p + (hash ? `#${hash}` : '');
  };
  const m = src.messages;
  const statusOf = (sku) => (products[sku]?.status === 'preparing' ? L(m.statusPreparing, 'statusPreparing') : products[sku]?.status === 'phase2' ? L(m.statusPhase2, 'statusPhase2') : '');
  const sep = lang === 'fr' ? ' : ' : ': ';

  const pricelist = ['FREE', 'SOCIAL', 'PRO', 'ELITE']
    .map((sku) => {
      const st = statusOf(sku);
      return `- ${t.products[sku].name}${sep}${products[sku].priceDisplay}${st ? ` (${st})` : ''}`;
    })
    .concat(`- ${t.products.CUSTOM.name}${sep}${t.products.CUSTOM.priceLabel.toLowerCase()}`)
    .join('\n');

  const packs = {};
  for (const sku of ['SOCIAL', 'PRO', 'ELITE', 'CUSTOM']) {
    const c = t.products[sku];
    const price = sku === 'CUSTOM' ? c.priceLabel.toLowerCase() : `${products[sku].priceDisplay}, ${L(m.oneOff, 'oneOff')}`;
    const features = c.features.filter((f) => !TODO.test(f)).slice(0, 4);
    const lines = [`**${c.name}** — ${price}`, `${t.offer.idealFor} ${c.idealFor}`];
    if (c.includesPrev) lines.push(c.includesPrev);
    lines.push(...features.map((f) => `- ${f}`));
    if (c.note) lines.push(c.note);
    packs[sku] = {
      slug: PACK_SLUGS[sku],
      name: c.name,
      price,
      idealFor: c.idealFor,
      note: c.note ?? '',
      detail: lines.join('\n'),
      href: PACK_ROUTES[sku] ? href(PACK_ROUTES[sku]) : `${href('packs')}#plan-${PACK_SLUGS[sku]}`,
    };
  }

  const ids = new Set(src.intents.map((i) => i.id));
  const intents = src.intents.map((i) => {
    const kw = [...new Set((i.keywords?.[lang] ?? []).map(normalize).filter(Boolean))];
    if (!kw.length) throw new Error(`assistant: intent "${i.id}" has no ${lang} keywords`);
    for (const r of i.replies ?? []) if (!ids.has(r)) throw new Error(`assistant: intent "${i.id}" replies to unknown "${r}"`);
    const out = { id: i.id, label: L(i.label, `${i.id}.label`), kw };
    if (i.flow) out.flow = true;
    else if (i.pack) {
      if (!packs[i.pack]) throw new Error(`assistant: unknown pack ${i.pack}`);
      out.pack = i.pack;
    } else {
      let answer = i.answerFrom ? lookup(i.answerFrom) : L(i.answer, `${i.id}.answer`);
      answer = answer.replace('{pricelist}', pricelist);
      if (i.status) answer += `\n${L(m.unavailableStatus, 'unavailableStatus')}`;
      out.answer = answer;
      out.actions = (i.actions ?? []).map((a) => {
        const label = L(a.label, `${i.id}.actions`);
        if (a.route) return { label, href: href(a.route) };
        if (a.request) {
          if (!Object.values(PACK_SLUGS).includes(a.request)) throw new Error(`assistant: unknown request pack "${a.request}"`);
          return { label, request: a.request, summary: null };
        }
        throw new Error(`assistant: action of "${i.id}" needs route or request`);
      });
      out.replies = i.replies ?? [];
    }
    return out;
  });

  const flow = {};
  for (const [k, v] of Object.entries(src.flow)) {
    flow[k] = v.options ? { text: L(v.text, `flow.${k}`), options: v.options.map((o) => ({ id: o.id, label: L(o.label, `flow.${k}.${o.id}`) })) } : L(v, `flow.${k}`);
  }

  const kb = {
    v: 1,
    lang,
    messages: {
      welcome: L(m.welcome, 'welcome'),
      fallback: L(m.fallback, 'fallback'),
      offTopic: L(m.offTopic, 'offTopic'),
      notOffered: L(m.notOffered, 'notOffered'),
      unlisted: L(m.unlisted, 'unlisted'),
      injection: L(m.injection, 'injection'),
      sensitive: L(m.sensitive, 'sensitive'),
      nl: L(m.nl, 'nl'),
      nlContact: L(m.nlContact, 'nlContact'),
      restart: L(m.restart, 'restart'),
      status: L(m.unavailableStatus, 'unavailableStatus'),
      contactLabel: L(m.contactLabel, 'contactLabel'),
    },
    links: { contact: href('contact') },
    suggestions: src.suggestions.map((s) => {
      if (!ids.has(s.intent)) throw new Error(`assistant: suggestion to unknown intent "${s.intent}"`);
      return { intent: s.intent, label: L(s.label, `suggestion ${s.intent}`) };
    }),
    flow,
    packs,
    intents,
  };
  const leak = JSON.stringify(kb).match(TODO);
  if (leak) throw new Error(`assistant: "${leak[0]}" would be shown to visitors (${lang})`);
  return kb;
}
