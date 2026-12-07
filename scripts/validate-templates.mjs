// Static validation of every template (free + private premium when present):
// schema, fields ↔ layers, defaults (FR/EN, lengths), colour tokens, fonts, story safe zones,
// catalogue consistency. Rendering/overflow is checked separately by `npm run previews`.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import freeTemplates from '../templates/free/index.mjs';
import { premium as premiumMeta, categoryOrder } from '../templates/catalog.mjs';
import { loadPremium } from './lib/premium.mjs';
import { FORMATS, SAFE_ZONES, DISPLAY_FONTS, BODY_FONTS, FONT_STACKS, resolveBox, layerFor } from '../src/assets/js/studio/renderer.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warn = [];
const err = (id, msg) => errors.push(`${id}: ${msg}`);

const LAYER_TYPES = new Set(['rect', 'ellipse', 'line', 'text', 'list', 'image', 'fade', 'stripes', 'dots', 'stars', 'stamps']);
const FIELD_TYPES = new Set(['text', 'textarea', 'list', 'image']);
const TOKENS = new Set(['$bg', '$fg', '$accent', '$ink', '$muted', '$line', '$bg2', '$bg3', '$accentSoft', '$fgInk', 'none', 'transparent']);
const COLOR_PROPS = ['fill', 'stroke', 'color', 'bg', 'valueColor', 'numColor', 'chipFill', 'chipStroke'];
const TEXTUAL = new Set(['text', 'list']);
const HEX = /^#[0-9a-fA-F]{6}$/;
const FONTS = new Set([...Object.keys(FONT_STACKS), 'display', 'body']);

function checkColor(id, where, v) {
  if (v == null) return;
  if (typeof v !== 'string' || !(TOKENS.has(v) || HEX.test(v))) err(id, `${where}: invalid colour "${v}"`);
}

function validate(t, expectedTier) {
  const id = t.id ?? '(no id)';
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.id ?? '')) err(id, 'invalid id');
  if (expectedTier && t.tier !== expectedTier) err(id, `tier must be ${expectedTier}`);
  if (!['free', 'social', 'pro'].includes(t.tier)) err(id, `unknown tier ${t.tier}`);
  if (!categoryOrder.includes(t.category)) err(id, `unknown category ${t.category}`);
  for (const l of ['fr', 'en']) if (!t.name?.[l]) err(id, `missing name.${l}`);
  for (const k of ['bg', 'fg', 'accent']) if (!HEX.test(t.colors?.[k] ?? '')) err(id, `colors.${k} must be #RRGGBB`);
  if (!DISPLAY_FONTS.includes(t.fonts?.display)) err(id, `fonts.display not allowed: ${t.fonts?.display}`);
  if (!BODY_FONTS.includes(t.fonts?.body)) err(id, `fonts.body not allowed: ${t.fonts?.body}`);

  const fields = new Map();
  for (const f of t.fields ?? []) {
    if (fields.has(f.key)) err(id, `duplicate field ${f.key}`);
    fields.set(f.key, f);
    if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(f.key)) err(id, `bad field key ${f.key}`);
    if (!FIELD_TYPES.has(f.type)) err(id, `field ${f.key}: unknown type ${f.type}`);
    if (f.type !== 'image' && !(Number.isInteger(f.max) && f.max > 0 && f.max <= 400)) err(id, `field ${f.key}: max must be 1..400`);
    if (f.type === 'list' && !(Number.isInteger(f.itemMax) && f.itemMax > 0)) err(id, `field ${f.key}: itemMax required`);
    for (const l of ['fr', 'en']) if (!f.label?.[l]) err(id, `field ${f.key}: missing label.${l}`);
  }

  for (const lang of ['fr', 'en']) {
    const d = t.defaults?.[lang];
    if (!d) {
      err(id, `missing defaults.${lang}`);
      continue;
    }
    for (const [k, v] of Object.entries(d)) {
      const f = fields.get(k);
      if (!f) err(id, `defaults.${lang}.${k}: no such field`);
      else if (f.type === 'image') err(id, `defaults.${lang}.${k}: images have no default`);
      else if (typeof v !== 'string') err(id, `defaults.${lang}.${k}: must be a string`);
      else {
        if (/https?:\/\/|<|>|javascript:/i.test(v)) err(id, `defaults.${lang}.${k}: links/markup not allowed in sample text`);
        if (f.type === 'list') {
          const items = v.split('\n').filter((x) => x.trim());
          if (items.length > f.max) err(id, `defaults.${lang}.${k}: ${items.length} items > max ${f.max}`);
          for (const it of items) if ([...it].length > f.itemMax) err(id, `defaults.${lang}.${k}: item "${it}" > itemMax ${f.itemMax}`);
        } else if ([...v].length > f.max) err(id, `defaults.${lang}.${k}: ${[...v].length} chars > max ${f.max}`);
      }
    }
    for (const f of fields.values()) if (f.type !== 'image' && !f.optional && !String(d[f.key] ?? '').trim()) err(id, `defaults.${lang}.${f.key}: required field is empty`);
  }

  const used = new Set();
  for (const [i, L] of (t.layers ?? []).entries()) {
    const where = `layer ${i} (${L.type}${L.field ? `:${L.field}` : ''})`;
    if (!LAYER_TYPES.has(L.type)) err(id, `${where}: unknown type`);
    if (L.field) {
      const f = fields.get(L.field);
      used.add(L.field);
      if (!f) err(id, `${where}: unknown field`);
      else if (L.type === 'image' && f.type !== 'image') err(id, `${where}: field must be an image`);
      else if (L.type === 'list' && f.type !== 'list') err(id, `${where}: field must be a list`);
      else if (L.type === 'text' && !['text', 'textarea'].includes(f.type)) err(id, `${where}: field must be text`);
    }
    if (L.giftField) used.add(L.giftField);
    if (L.type === 'text' && !L.field && L.text == null) err(id, `${where}: needs field or text`);
    if (L.font && !FONTS.has(L.font)) err(id, `${where}: unknown font ${L.font}`);
    for (const p of COLOR_PROPS) checkColor(id, `${where}.${p}`, L[p]);
    for (const c of L.colors ?? []) checkColor(id, `${where}.colors`, c);
    for (const k of Object.keys(L.at ?? {})) if (!FORMATS[k]) err(id, `${where}: override for unknown format ${k}`);
    // Story safe zones: key text must stay out of the areas covered by the app UI
    for (const fmt of Object.keys(FORMATS)) {
      const z = SAFE_ZONES[fmt];
      if (!z.top && !z.bottom) continue;
      const LL = layerFor(L, fmt);
      if (!TEXTUAL.has(LL.type) && LL.type !== 'stars' && LL.type !== 'stamps') continue;
      if (LL.only && !LL.only.includes(fmt)) continue;
      const bx = resolveBox(LL.box, FORMATS[fmt].w, FORMATS[fmt].h);
      if (bx.y < z.top - 0.5 || bx.y + bx.h > FORMATS[fmt].h - z.bottom + 0.5) err(id, `${where}: text in ${fmt} safe zone (y ${Math.round(bx.y)}–${Math.round(bx.y + bx.h)})`);
    }
    // Everything must stay on the canvas horizontally
    for (const fmt of Object.keys(FORMATS)) {
      const LL = layerFor(L, fmt);
      if (!TEXTUAL.has(LL.type)) continue;
      const bx = resolveBox(LL.box, FORMATS[fmt].w, FORMATS[fmt].h);
      if (bx.x < 0 || bx.x + bx.w > FORMATS[fmt].w + 0.5 || bx.w <= 0 || bx.h <= 0) err(id, `${where}: text box outside canvas in ${fmt}`);
    }
  }
  for (const k of fields.keys()) if (!used.has(k)) err(id, `field ${k} is never drawn`);
  if (t.category === 'reviews' && !/accord|consent/i.test(JSON.stringify(t.defaults))) warn.push(`${id}: review template should remind about consent`);
}

// ---- run
const ids = new Set();
for (const t of freeTemplates) {
  if (ids.has(t.id)) err(t.id, 'duplicate id');
  ids.add(t.id);
  validate(t, 'free');
}
const prem = await loadPremium(root);
const metaIds = new Set(premiumMeta.map((m) => m.id));
for (const m of premiumMeta) {
  if (ids.has(m.id)) err(m.id, 'duplicate id (catalogue)');
  if (!categoryOrder.includes(m.category)) err(m.id, `unknown category ${m.category}`);
}
if (prem.available) {
  const srcIds = new Set(prem.templates.map((t) => t.id));
  for (const t of prem.templates) {
    if (!metaIds.has(t.id)) err(t.id, 'premium source not listed in templates/catalog.mjs');
    const meta = premiumMeta.find((m) => m.id === t.id);
    if (meta && (meta.tier !== t.tier || meta.category !== t.category || meta.name.fr !== t.name.fr || meta.name.en !== t.name.en)) err(t.id, 'catalogue metadata differs from source');
    validate(t);
  }
  for (const m of premiumMeta) if (!srcIds.has(m.id)) err(m.id, 'listed in catalogue but no premium source');
}

for (const w of warn) console.warn(`! ${w}`);
if (errors.length) {
  console.error(`✗ ${errors.length} template error(s):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ Templates valid: ${freeTemplates.length} free${prem.available ? `, ${prem.templates.length} premium` : ', premium sources absent (public checkout: metadata only)'}`);
