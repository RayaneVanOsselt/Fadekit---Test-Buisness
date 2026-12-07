// FADEKIT Studio — editor UI. Uses the deterministic renderer for preview AND export.
// Premium template sources are fetched from the API only when the server confirms access;
// otherwise a watermarked preview image is shown. The browser is never the authority.
import { renderTemplate, ensureFonts, initialState, FORMATS, SAFE_ZONES, DISPLAY_FONTS, BODY_FONTS, contrastRatio } from './renderer.js';
import { readImageFile, ImportError, ACCEPT } from './image-import.js';
import { History } from './history.js';
import { loadDraft, saveDraft, clearDrafts } from '../lib/drafts.js';
import { toast, fmt } from '../lib/toast.js';
import { api, session } from '../lib/api.js';

const DATA = JSON.parse(document.getElementById('studio-data').textContent);
const T = DATA.i18n;
const LANG = DATA.lang;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const el = {
  root: $('[data-studio]'),
  libList: $('[data-lib-list]'),
  libFilters: $('[data-lib-filters]'),
  canvas: $('[data-canvas]'),
  artboard: $('[data-artboard]'),
  viewport: $('[data-viewport]'),
  loading: $('[data-loading]'),
  locked: $('[data-locked]'),
  lockedText: $('[data-locked-text]'),
  lockedCta: $('[data-locked-cta]'),
  messages: $('[data-messages]'),
  form: $('[data-form]'),
  panes: Object.fromEntries($$('[data-pane]').map((p) => [p.dataset.pane, p])),
  zoomReadout: $('[data-zoom-readout]'),
  draftStatus: $('[data-draft-status]'),
  backdrop: $('[data-sheet-backdrop]'),
};
const ctx = el.canvas.getContext('2d');

const PRESETS = [
  { bg: '#101110', fg: '#F5F4EE', accent: '#D9FA63' },
  { bg: '#EDEBE3', fg: '#131413', accent: '#D9FA63' },
  { bg: '#0E1A2B', fg: '#F2F4F7', accent: '#FFB547' },
  { bg: '#1A0F0D', fg: '#F7EDE2', accent: '#E8643A' },
  { bg: '#F7F7F5', fg: '#111111', accent: '#111111' },
  { bg: '#0F1F17', fg: '#EEF5EF', accent: '#9BE15D' },
];

const app = {
  catalog: [],
  templates: new Map(),
  ownedTiers: ['free'],
  tpl: null,
  state: null,
  locked: false,
  zoom: 'fit',
  scale: 1,
  showSafe: false,
  history: new History(),
  thumbs: {},
  filter: 'all',
};

/* ================================================================ loading */

async function init() {
  if (!el.root) return;
  try {
    const [catalog, free] = await Promise.all([fetch(DATA.urls.catalog).then((r) => r.json()), fetch(DATA.urls.free).then((r) => r.json())]);
    app.catalog = catalog;
    free.forEach((t) => app.templates.set(t.id, t));
  } catch {
    el.loading.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'small';
    p.textContent = T.loadError;
    el.loading.append(p);
    return;
  }

  // Premium tiers come from the server session (activation code -> device session); free otherwise.
  const me = session.get() ? await api('me') : null;
  if (me?.ok && Array.isArray(me.data?.tiers)) app.ownedTiers = me.data.tiers;

  buildFilters();
  buildLibrary();
  bindToolbar();
  bindSheets();
  bindTabs();
  bindDrafts();
  new ResizeObserver(() => app.zoom === 'fit' && fitZoom()).observe(el.viewport);

  const wanted = new URLSearchParams(location.search).get('t');
  const first = app.catalog.find((c) => c.id === wanted) ?? app.catalog.find((c) => c.tier === 'free');
  await selectTemplate(first.id, { initial: true });
  el.loading.hidden = true;
}

function canOpen(meta) {
  return app.ownedTiers.includes(meta.tier);
}

async function getTemplate(meta) {
  if (app.templates.has(meta.id)) return app.templates.get(meta.id);
  if (meta.tier === 'free' || !canOpen(meta)) return null;
  const res = await api(`templates/${encodeURIComponent(meta.id)}`);
  if (res.ok && res.data && Array.isArray(res.data.layers)) {
    app.templates.set(meta.id, res.data);
    return res.data;
  }
  return null;
}

/* ================================================================ library */

function buildFilters() {
  const cats = ['all', ...new Set(app.catalog.map((c) => c.category))];
  el.libFilters.replaceChildren(
    ...cats.map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = T.categories[c] ?? c;
      b.setAttribute('aria-pressed', String(c === app.filter));
      b.addEventListener('click', () => {
        app.filter = c;
        $$('.chip', el.libFilters).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        $$('[data-tpl-item]', el.libList).forEach((li) => (li.hidden = c !== 'all' && li.dataset.cat !== c));
      });
      return b;
    }),
  );
}

function buildLibrary() {
  el.libList.setAttribute('aria-busy', 'false');
  el.libList.replaceChildren(
    ...app.catalog.map((meta) => {
      const li = document.createElement('li');
      li.dataset.tplItem = meta.id;
      li.dataset.cat = meta.category;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tpl-btn';
      btn.dataset.tpl = meta.id;
      const open = canOpen(meta);
      const label = `${meta.name[LANG]} — ${T.categories[meta.category] ?? ''}${open ? '' : ` (${T.lockedLabel})`}`;
      btn.setAttribute('aria-label', label);
      const box = document.createElement('span');
      box.className = 'tpl-btn__img';
      if (meta.preview) {
        const img = document.createElement('img');
        img.alt = '';
        img.width = 270;
        img.height = 270;
        img.loading = 'lazy';
        img.decoding = 'async';
        img.src = `${DATA.urls.previews}${meta.id}.webp`;
        img.addEventListener('error', () => img.remove(), { once: true });
        box.append(img);
      } else if (app.templates.has(meta.id)) {
        box.append(liveThumb(app.templates.get(meta.id)));
      }
      const badge = document.createElement('span');
      badge.className = `badge${meta.tier === 'free' ? ' badge--accent' : ''}`;
      badge.textContent = meta.tier === 'free' ? T.freeLabel : open ? '✓' : T.tiers[meta.tier];
      box.append(badge);
      if (!open) {
        const lock = document.createElement('span');
        lock.className = 'lock';
        lock.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-lock"/></svg>';
        box.append(lock);
      }
      const name = document.createElement('span');
      name.className = 'tpl-btn__name';
      name.textContent = meta.name[LANG];
      btn.append(box, name);
      btn.addEventListener('click', async () => {
        await selectTemplate(meta.id);
        closeSheets();
      });
      li.append(btn);
      return li;
    }),
  );
}

/** Thumbnail drawn by the real renderer (used when no preview image exists). */
function liveThumb(tpl) {
  const c = document.createElement('canvas');
  c.width = 270;
  c.height = 270;
  c.setAttribute('aria-hidden', 'true');
  const st = initialState(tpl, LANG, 'square');
  ensureFonts(tpl, st).then(() => {
    const big = document.createElement('canvas');
    big.width = 1080;
    big.height = 1080;
    renderTemplate(big.getContext('2d'), tpl, st, { placeholderLabel: T.photo.toUpperCase() });
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(big, 0, 0, 270, 270);
  });
  return c;
}

/* ================================================================ template selection */

async function selectTemplate(id, { initial = false } = {}) {
  const meta = app.catalog.find((c) => c.id === id);
  if (!meta) return;
  el.artboard.classList.add('is-switching');
  $$('[data-tpl]', el.libList).forEach((b) => b.setAttribute('aria-current', String(b.dataset.tpl === id)));
  const keepFormat = app.state?.format;
  const tpl = await getTemplate(meta);

  if (!tpl) {
    showLocked(meta);
    el.artboard.classList.remove('is-switching');
    return;
  }
  app.locked = false;
  el.locked.hidden = true;
  setFormDisabled(false);
  app.tpl = tpl;
  const st = initialState(tpl, LANG, keepFormat ?? 'portrait');
  const draft = loadDraft(tpl.id);
  if (draft) {
    Object.assign(st.values, pick(draft.values, tpl.fields.map((f) => f.key)));
    if (draft.colors) Object.assign(st.colors, draft.colors);
    if (draft.fonts) Object.assign(st.fonts, draft.fonts);
    if (initial && FORMATS[draft.format]) st.format = draft.format;
  }
  app.state = st;
  app.thumbs = {};
  app.history.reset(snapshot());
  buildForm();
  syncFormats();
  updateHistoryButtons();
  if (!initial) history.replaceState(null, '', `?t=${encodeURIComponent(tpl.id)}`);
  await ensureFonts(tpl, st);
  fitZoom();
  render();
  el.artboard.classList.remove('is-switching');
}

function pick(obj = {}, keys) {
  const out = {};
  for (const k of keys) if (typeof obj[k] === 'string') out[k] = obj[k];
  return out;
}

function showLocked(meta) {
  app.locked = true;
  app.tpl = null;
  const packName = T.packs[meta.tier] ?? T.tiers[meta.tier];
  el.lockedText.textContent = fmt(T.lockedText, { pack: packName });
  el.lockedCta.href = meta.tier === 'pro' ? DATA.urls.pro : DATA.urls.social;
  el.locked.hidden = false;
  setFormDisabled(true);
  el.messages.replaceChildren();
  // Draw the watermarked preview (public image) on the canvas
  const img = new Image();
  img.onload = () => {
    el.canvas.width = 1080;
    el.canvas.height = 1080;
    ctx.drawImage(img, 0, 0, 1080, 1080);
    app.state = app.state ? { ...app.state, format: 'square' } : { format: 'square' };
    fitZoom();
  };
  img.src = `${DATA.urls.previews}${meta.id}.webp`;
}

function setFormDisabled(disabled) {
  el.form.inert = disabled;
  el.form.setAttribute('aria-disabled', String(disabled));
  $$('[data-action="export"], [data-action="reset"], [data-format]').forEach((b) => (b.disabled = disabled));
}

/* ================================================================ form */

function fieldId(key) {
  return `f-${key}`;
}

function buildForm() {
  const tpl = app.tpl;
  const st = app.state;
  // ---- Content
  const content = [];
  if (tpl.category === 'reviews') content.push(noticeEl(T.reviewWarning, 'warning'));
  if (tpl.category === 'contest') content.push(noticeEl(T.contestWarning, 'warning'));
  for (const f of tpl.fields.filter((x) => x.type !== 'image')) {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const id = fieldId(f.key);
    const label = document.createElement('label');
    label.className = 'field__label';
    label.htmlFor = id;
    const lt = document.createElement('span');
    lt.textContent = f.label?.[LANG] ?? f.key;
    const counter = document.createElement('span');
    counter.className = 'counter';
    counter.dataset.counter = f.key;
    label.append(lt, counter);
    const isMulti = f.type === 'textarea' || f.type === 'list';
    const input = document.createElement(isMulti ? 'textarea' : 'input');
    input.className = isMulti ? 'textarea' : 'input';
    input.id = id;
    input.name = f.key;
    if (!isMulti) input.type = 'text';
    input.value = st.values[f.key] ?? '';
    input.maxLength = f.type === 'list' ? (f.max ?? 6) * ((f.itemMax ?? 30) + 1) : (f.max ?? 60);
    input.spellcheck = true;
    if (f.type === 'list') input.rows = Math.min(8, (f.max ?? 6) + 1);
    const hintId = `${id}-hint`;
    const errId = `${id}-err`;
    input.setAttribute('aria-describedby', `${hintId} ${errId}`);
    const hint = document.createElement('p');
    hint.className = 'field__hint';
    hint.id = hintId;
    hint.textContent = f.type === 'list' ? `${T.listHint} (max ${f.max ?? 6})` : fmt(T.fieldHint, { n: f.max ?? 60 });
    const err = document.createElement('p');
    err.className = 'field__error';
    err.id = errId;
    err.hidden = true;
    err.textContent = T.overflow;
    input.addEventListener('input', () => {
      let v = input.value;
      if (f.type === 'list') v = v.split('\n').slice(0, f.max ?? 6).map((l) => l.slice(0, (f.itemMax ?? 30) + 6)).join('\n');
      app.state.values[f.key] = v;
      updateCounter(f, v);
      commit();
    });
    wrap.append(label, input, hint, err);
    content.push(wrap);
    queueMicrotask(() => updateCounter(f, input.value));
  }
  el.panes.content.replaceChildren(...content);

  // ---- Style
  const style = [];
  const colors = group(T.colors);
  const row = document.createElement('div');
  row.className = 'swatch-row';
  for (const [key, lbl] of [
    ['bg', T.colorBg],
    ['fg', T.colorText],
    ['accent', T.colorAccent],
  ]) {
    const f = document.createElement('label');
    f.className = 'swatch-field';
    const sw = document.createElement('span');
    sw.className = 'swatch';
    sw.style.background = st.colors[key];
    const inp = document.createElement('input');
    inp.type = 'color';
    inp.value = toHex6(st.colors[key]);
    inp.dataset.color = key;
    inp.setAttribute('aria-label', lbl);
    const code = document.createElement('code');
    code.textContent = inp.value.toUpperCase();
    inp.addEventListener('input', () => {
      app.state.colors[key] = inp.value;
      sw.style.background = inp.value;
      code.textContent = inp.value.toUpperCase();
      commit();
    });
    sw.append(inp);
    const name = document.createElement('span');
    name.textContent = lbl;
    f.append(sw, name, code);
    row.append(f);
  }
  colors.append(row);
  const presets = document.createElement('div');
  presets.className = 'presets';
  PRESETS.forEach((p, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset';
    b.setAttribute('aria-label', `Palette ${i + 1}`);
    for (const k of ['bg', 'fg', 'accent']) {
      const s = document.createElement('span');
      s.style.background = p[k];
      b.append(s);
    }
    b.addEventListener('click', () => {
      Object.assign(app.state.colors, p);
      syncColorInputs();
      commit();
    });
    presets.append(b);
  });
  colors.append(presets);
  const contrast = document.createElement('div');
  contrast.dataset.contrast = '';
  colors.append(contrast);
  style.push(colors);

  const fonts = group(T.fonts);
  fonts.append(selectField('font-display', T.fontDisplay, DISPLAY_FONTS, st.fonts.display, (v) => (app.state.fonts.display = v)));
  fonts.append(selectField('font-body', T.fontBody, BODY_FONTS, st.fonts.body, (v) => (app.state.fonts.body = v)));
  style.push(fonts);
  el.panes.style.replaceChildren(...style);
  updateContrast();

  // ---- Images
  const images = tpl.fields.filter((x) => x.type === 'image');
  const imgEls = images.map((f) => imageField(f));
  if (!imgEls.length) {
    const p = document.createElement('p');
    p.className = 'muted small';
    p.textContent = '—';
    imgEls.push(p);
  }
  el.panes.images.replaceChildren(...imgEls);
  $('[data-tab="images"]').hidden = images.length === 0;
  if (images.length === 0 && $('[data-tab="images"]').getAttribute('aria-selected') === 'true') selectTab('content');
}

function group(title) {
  const g = document.createElement('div');
  g.className = 'pane__group';
  const h = document.createElement('p');
  h.className = 'pane__title';
  h.textContent = title;
  g.append(h);
  return g;
}

function noticeEl(text, kind = 'info') {
  const n = document.createElement('div');
  n.className = `notice notice--${kind}`;
  n.setAttribute('role', 'note');
  const ico = kind === 'warning' ? 'alert' : 'info';
  n.innerHTML = `<svg class="icon notice__icon" aria-hidden="true"><use href="#i-${ico}"/></svg>`;
  const span = document.createElement('div');
  span.textContent = text;
  n.append(span);
  return n;
}

function selectField(id, label, options, value, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const l = document.createElement('label');
  l.className = 'field__label';
  l.htmlFor = id;
  l.textContent = label;
  const s = document.createElement('select');
  s.className = 'select';
  s.id = id;
  for (const o of options) {
    const opt = document.createElement('option');
    opt.value = o;
    opt.textContent = o;
    opt.selected = o === value;
    s.append(opt);
  }
  s.addEventListener('change', async () => {
    onChange(s.value);
    await ensureFonts(app.tpl, app.state);
    commit();
  });
  wrap.append(l, s);
  return wrap;
}

function imageField(f) {
  const wrap = document.createElement('div');
  wrap.className = 'pane__group image-field';
  const title = document.createElement('p');
  title.className = 'pane__title';
  title.textContent = f.label?.[LANG] ?? f.key;
  const rowEl = document.createElement('div');
  rowEl.className = 'image-field__row';
  const thumb = document.createElement('img');
  thumb.className = 'image-thumb';
  thumb.alt = '';
  thumb.width = 56;
  thumb.height = 56;
  thumb.hidden = !app.thumbs[f.key];
  if (app.thumbs[f.key]) thumb.src = app.thumbs[f.key];
  const btnWrap = document.createElement('label');
  btnWrap.className = 'btn btn--secondary btn--sm file-btn';
  const span = document.createElement('span');
  span.className = 'btn__label';
  span.innerHTML = '<span></span>';
  span.firstChild.textContent = app.state.images[f.key] ? T.imageReplace : T.imageAdd;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = ACCEPT.join(',');
  input.setAttribute('aria-label', `${T.imageAdd} — ${title.textContent}`);
  btnWrap.append(span, input);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'btn btn--ghost btn--sm';
  remove.innerHTML = '<span class="btn__label"><span></span></span>';
  remove.querySelector('span span').textContent = T.imageRemove;
  remove.hidden = !app.state.images[f.key];
  const err = document.createElement('p');
  err.className = 'field__error';
  err.setAttribute('role', 'alert');
  err.hidden = true;
  rowEl.append(thumb, btnWrap, remove);
  const hint = document.createElement('p');
  hint.className = 'field__hint';
  hint.textContent = T.imageHint;
  wrap.append(title, rowEl, hint, err);

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    err.hidden = true;
    try {
      const res = await readImageFile(file);
      app.state.images[f.key] = res.image;
      app.state.crop[f.key] = { zoom: 1, x: 0.5, y: 0.5 };
      app.thumbs[f.key] = res.thumb;
      thumb.src = res.thumb;
      thumb.hidden = false;
      remove.hidden = false;
      span.firstChild.textContent = T.imageReplace;
      buildCrop();
      render();
    } catch (e) {
      const map = { type: T.imageErrorType, size: T.imageErrorSize, dims: T.imageErrorDims, read: T.imageErrorRead };
      err.textContent = e instanceof ImportError ? (map[e.code] ?? T.imageErrorRead) : T.imageErrorRead;
      err.hidden = false;
    }
  });
  remove.addEventListener('click', () => {
    delete app.state.images[f.key];
    delete app.state.crop[f.key];
    delete app.thumbs[f.key];
    thumb.hidden = true;
    remove.hidden = true;
    span.firstChild.textContent = T.imageAdd;
    buildCrop();
    render();
  });

  const crop = document.createElement('div');
  crop.className = 'stack';
  crop.dataset.crop = f.key;
  wrap.append(crop);
  queueMicrotask(buildCrop);
  return wrap;
}

function buildCrop() {
  $$('[data-crop]', el.panes.images).forEach((box) => {
    const key = box.dataset.crop;
    const c = app.state.crop[key];
    if (!app.state.images[key] || !c) {
      box.replaceChildren();
      return;
    }
    const sliders = [
      ['zoom', T.photoZoom, 1, 3, 0.01],
      ['x', T.photoX, 0, 1, 0.01],
      ['y', T.photoY, 0, 1, 0.01],
    ].map(([prop, label, min, max, step]) => {
      const w = document.createElement('label');
      w.className = 'field';
      const l = document.createElement('span');
      l.className = 'field__label';
      l.textContent = label;
      const r = document.createElement('input');
      r.type = 'range';
      r.className = 'range';
      r.min = min;
      r.max = max;
      r.step = step;
      r.value = c[prop];
      r.addEventListener('input', () => {
        app.state.crop[key][prop] = Number(r.value);
        render();
      });
      w.append(l, r);
      return w;
    });
    box.replaceChildren(...sliders);
  });
}

function updateCounter(f, v) {
  const c = el.panes.content.querySelector(`[data-counter="${f.key}"]`);
  if (!c) return;
  if (f.type === 'list') {
    const n = v.split('\n').filter((x) => x.trim()).length;
    c.textContent = `${n}/${f.max ?? 6}`;
    c.classList.toggle('is-over', n > (f.max ?? 6));
  } else {
    c.textContent = `${[...v].length}/${f.max ?? 60}`;
    c.classList.toggle('is-over', [...v].length >= (f.max ?? 60));
  }
}

function syncColorInputs() {
  $$('[data-color]', el.panes.style).forEach((inp) => {
    const v = toHex6(app.state.colors[inp.dataset.color]);
    inp.value = v;
    inp.parentElement.style.background = v;
    inp.closest('.swatch-field').querySelector('code').textContent = v.toUpperCase();
  });
}

function updateContrast() {
  const box = $('[data-contrast]', el.panes.style);
  if (!box) return;
  const r = contrastRatio(app.state.colors.fg, app.state.colors.bg);
  box.replaceChildren();
  if (r < 4.5) {
    box.append(noticeEl(LANG === 'en' ? `Low text/background contrast (${r.toFixed(1)}:1). Aim for 4.5:1 or more.` : `Contraste texte/fond faible (${r.toFixed(1)}:1). Vise 4,5:1 ou plus.`, 'warning'));
  }
}

function toHex6(c) {
  const s = String(c || '#000000').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return `#${[...s.slice(1)].map((x) => x + x).join('')}`.toLowerCase();
  return '#000000';
}

/* ================================================================ state changes */

function snapshot() {
  const s = app.state;
  return { values: s.values, colors: s.colors, fonts: s.fonts, format: s.format, crop: s.crop };
}

let commitTimer;
let draftTimer;
function commit() {
  render();
  updateContrast();
  clearTimeout(commitTimer);
  commitTimer = setTimeout(() => {
    app.history.push(snapshot());
    updateHistoryButtons();
  }, 350);
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    if (app.tpl && saveDraft(app.tpl.id, app.state)) el.draftStatus.textContent = T.draftSaved;
  }, 600);
}

function applySnapshot(s) {
  if (!s) return;
  Object.assign(app.state, { values: s.values, colors: s.colors, fonts: s.fonts, format: s.format });
  for (const k of Object.keys(s.crop || {})) if (app.state.images[k]) app.state.crop[k] = s.crop[k];
  buildForm();
  syncFormats();
  fitZoom();
  ensureFonts(app.tpl, app.state).then(render);
  updateHistoryButtons();
  saveDraft(app.tpl.id, app.state);
}

function updateHistoryButtons() {
  $('[data-action="undo"]').disabled = !app.history.canUndo;
  $('[data-action="redo"]').disabled = !app.history.canRedo;
}

/* ================================================================ render */

let raf = 0;
function render() {
  if (!app.tpl || app.locked) return;
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    const f = FORMATS[app.state.format];
    if (el.canvas.width !== f.w || el.canvas.height !== f.h) {
      el.canvas.width = f.w;
      el.canvas.height = f.h;
      applyZoom();
    }
    const report = renderTemplate(ctx, app.tpl, app.state, { showSafe: app.showSafe, placeholderLabel: T.photo.toUpperCase() });
    showReport(report);
  });
}

function showReport(report) {
  const msgs = [];
  $$('.field__error', el.panes.content).forEach((e) => (e.hidden = true));
  $$('[aria-invalid]', el.panes.content).forEach((e) => e.removeAttribute('aria-invalid'));
  if (report.overflow.length) {
    msgs.push(noticeEl(T.overflow, 'warning'));
    for (const key of report.overflow) {
      const input = document.getElementById(fieldId(key));
      if (input) {
        input.setAttribute('aria-invalid', 'true');
        document.getElementById(`${fieldId(key)}-err`).hidden = false;
      }
    }
  }
  const required = app.tpl.fields.filter((f) => f.type === 'image' && !f.optional).map((f) => f.key);
  if (report.missingImages.some((k) => required.includes(k))) msgs.push(noticeEl(T.emptyPhoto, 'info'));
  if (app.showSafe && SAFE_ZONES[app.state.format]?.top) msgs.push(noticeEl(T.safeHint, 'info'));
  el.messages.replaceChildren(...msgs);
}

/* ================================================================ zoom & formats */

function fitZoom() {
  app.zoom = 'fit';
  applyZoom();
}

function applyZoom() {
  const cs = getComputedStyle(el.viewport);
  const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 8;
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + 8;
  const vw = el.viewport.clientWidth - padX;
  const vh = el.viewport.clientHeight - padY;
  const W = el.canvas.width;
  const H = el.canvas.height;
  const fit = Math.max(0.05, Math.min(vw / W, (vh > 120 ? vh : vw * 1.4) / H));
  app.scale = app.zoom === 'fit' ? fit : app.zoom;
  el.canvas.style.setProperty('--art-w', `${Math.round(W * app.scale)}px`);
  el.canvas.style.setProperty('--art-h', `${Math.round(H * app.scale)}px`);
  el.zoomReadout.textContent = `${Math.round(app.scale * 100)}%`;
}

function setZoom(factor) {
  app.zoom = Math.min(2, Math.max(0.1, app.scale * factor));
  applyZoom();
}

function syncFormats() {
  $$('[data-format]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.format === app.state?.format)));
}

/* ================================================================ toolbar */

function bindToolbar() {
  $$('[data-format]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!app.tpl) return;
      app.state.format = b.dataset.format;
      syncFormats();
      const f = FORMATS[app.state.format];
      el.canvas.width = f.w;
      el.canvas.height = f.h;
      fitZoom();
      commit();
    }),
  );
  el.root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (!b || b.disabled) return;
    const a = b.dataset.action;
    if (a === 'zoom-in') setZoom(1.2);
    else if (a === 'zoom-out') setZoom(1 / 1.2);
    else if (a === 'zoom-fit') fitZoom();
    else if (a === 'safe') {
      app.showSafe = !app.showSafe;
      b.setAttribute('aria-pressed', String(app.showSafe));
      render();
    } else if (a === 'undo') applySnapshot(app.history.undo());
    else if (a === 'redo') applySnapshot(app.history.redo());
    else if (a === 'reset') resetTemplate();
    else if (a === 'export') exportPng(b);
  });
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
    if (typing || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
    e.preventDefault();
    applySnapshot(e.shiftKey ? app.history.redo() : app.history.undo());
  });
}

function resetTemplate() {
  if (!app.tpl) return;
  if (!window.confirm(T.resetConfirm)) return;
  const fresh = initialState(app.tpl, LANG, app.state.format);
  app.state.values = fresh.values;
  app.state.colors = fresh.colors;
  app.state.fonts = fresh.fonts;
  for (const k of Object.keys(app.state.crop)) app.state.crop[k] = { zoom: 1, x: 0.5, y: 0.5 };
  buildForm();
  ensureFonts(app.tpl, app.state).then(render);
  app.history.push(snapshot());
  updateHistoryButtons();
  saveDraft(app.tpl.id, app.state);
}

/* ================================================================ export */

async function exportPng(btn) {
  if (!app.tpl || app.locked) return;
  const labels = $$('.btn__label > span, span', btn).filter((s) => !s.children.length);
  btn.classList.add('is-loading');
  btn.setAttribute('aria-busy', 'true');
  try {
    await ensureFonts(app.tpl, app.state);
    await document.fonts?.ready;
    const f = FORMATS[app.state.format];
    const out = document.createElement('canvas');
    out.width = f.w;
    out.height = f.h;
    renderTemplate(out.getContext('2d'), app.tpl, app.state, {});
    const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
    if (!blob) throw new Error('blob');
    const name = `fadekit-${app.tpl.id}-${app.state.format}-${f.w}x${f.h}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    if (coarse && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (e) {
        if (e?.name !== 'AbortError') downloadBlob(blob, name);
      }
    } else {
      downloadBlob(blob, name);
    }
    toast(fmt(T.exported, { w: f.w, h: f.h }));
  } catch {
    toast(T.exportError, { kind: 'error' });
  } finally {
    btn.classList.remove('is-loading');
    btn.removeAttribute('aria-busy');
    void labels;
  }
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ================================================================ drafts */

function bindDrafts() {
  $('[data-draft-clear]')?.addEventListener('click', () => {
    clearDrafts();
    el.draftStatus.textContent = '';
    toast(T.draftCleared);
  });
}

/* ================================================================ tabs */

function selectTab(name) {
  $$('[data-tab]').forEach((t) => {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  });
  Object.entries(el.panes).forEach(([k, p]) => (p.hidden = k !== name));
}

function bindTabs() {
  const tabs = $$('[data-tab]');
  tabs.forEach((t) => {
    t.addEventListener('click', () => selectTab(t.dataset.tab));
    t.addEventListener('keydown', (e) => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const visible = tabs.filter((x) => !x.hidden);
      const i = visible.indexOf(t);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? visible.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + visible.length) % visible.length;
      visible[next].focus();
      selectTab(visible[next].dataset.tab);
    });
  });
}

/* ================================================================ mobile sheets */

let lastOpener = null;
function openSheet(name, opener) {
  closeSheets(false);
  const sheet = $(`[data-sheet="${name}"]`);
  if (!sheet) return;
  lastOpener = opener ?? null;
  sheet.classList.add('is-open');
  document.documentElement.classList.add('has-sheet');
  el.backdrop.hidden = false;
  opener?.setAttribute('aria-expanded', 'true');
  sheet.querySelector('button, input, textarea, select')?.focus({ preventScroll: true });
}

function closeSheets(restoreFocus = true) {
  const wasOpen = $$('.sheet.is-open').length > 0;
  $$('.sheet').forEach((s) => s.classList.remove('is-open'));
  document.documentElement.classList.remove('has-sheet');
  $$('[data-open-sheet]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  if (el.backdrop) el.backdrop.hidden = true;
  if (wasOpen && restoreFocus) lastOpener?.focus({ preventScroll: true });
}

function bindSheets() {
  $$('[data-open-sheet]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.openSheet, b)));
  $$('[data-sheet-close]').forEach((b) => b.addEventListener('click', () => closeSheets()));
  el.backdrop?.addEventListener('click', () => closeSheets());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeSheets());
}

init();
