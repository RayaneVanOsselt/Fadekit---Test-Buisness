// FADEKIT assistant panel, loaded on demand by launcher.js. Everything is built with the DOM API and textContent:
// nothing typed by the visitor or read from the knowledge file is ever inserted as HTML.
// The conversation lives in sessionStorage (this tab only) and is never sent anywhere.
import { respond, welcome, toBlocks, initialState } from './engine.js';

const STORE = 'fadekit:assistant:chat';
const REQUEST = 'fadekit:assistant:request'; // read once by forms.js on the contact page
const MAX_LOG = 40;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const COARSE = matchMedia('(pointer: coarse)');

let ui;
let launcher;
let kb = null;
let kbFailed = false;
let state = initialState();
let log = [];
let els = null;
let busy = false;

export async function toggle(settings, btn) {
  ui = settings;
  launcher = btn;
  if (els?.root.classList.contains('is-open')) close();
  else await open();
}

/* ------------------------------------------------------------------ state */

function restore() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE) || 'null');
    if (saved?.v === 1 && saved.lang === ui.lang && Array.isArray(saved.log)) {
      log = saved.log.slice(-MAX_LOG);
      state = saved.state ?? initialState();
    }
  } catch {
    /* storage unavailable: start fresh */
  }
}

function persist() {
  try {
    sessionStorage.setItem(STORE, JSON.stringify({ v: 1, lang: ui.lang, log: log.slice(-MAX_LOG), state }));
  } catch {
    /* storage full or blocked: the conversation simply won't survive a page change */
  }
}

async function loadKnowledge() {
  if (kb || kbFailed) return kb;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(ui.knowledge, { signal: ctrl.signal, credentials: 'same-origin' });
    if (!res.ok) throw new Error(String(res.status));
    kb = await res.json();
  } catch {
    kbFailed = true;
  } finally {
    clearTimeout(timer);
  }
  return kb;
}

/* ------------------------------------------------------------------ open / close */

async function open() {
  if (!els) {
    restore();
    build();
  }
  els.root.hidden = false;
  els.backdrop.hidden = false;
  requestAnimationFrame(() => {
    els.root.classList.add('is-open');
    els.backdrop.classList.add('is-open');
  });
  launcher.setAttribute('aria-expanded', 'true');
  launcher.classList.add('is-hidden');
  document.documentElement.classList.add('fk-assistant-open');
  document.addEventListener('keydown', onKey);

  if (!log.length) {
    await loadKnowledge();
    if (kb) addBot(welcome(kb), false);
    else fallbackMode();
  } else {
    loadKnowledge().then(() => kbFailed && fallbackMode());
  }
  renderAll();
  (COARSE.matches ? els.root : els.input).focus({ preventScroll: true });
}

function close() {
  if (!els) return;
  els.root.classList.remove('is-open');
  els.backdrop.classList.remove('is-open');
  launcher.setAttribute('aria-expanded', 'false');
  launcher.classList.remove('is-hidden');
  document.documentElement.classList.remove('fk-assistant-open');
  document.removeEventListener('keydown', onKey);
  const done = () => {
    if (!els.root.classList.contains('is-open')) {
      els.root.hidden = true;
      els.backdrop.hidden = true;
    }
  };
  if (REDUCED.matches) done();
  else setTimeout(done, 260);
  launcher.focus({ preventScroll: true });
}

function onKey(e) {
  if (e.key === 'Escape') {
    e.preventDefault();
    close();
    return;
  }
  if (e.key !== 'Tab') return;
  // Focus stays inside the dialog while it is open.
  const items = [...els.root.querySelectorAll('button:not([disabled]), a[href], input:not([disabled])')].filter((n) => n.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items.at(-1);
  if (e.shiftKey && (document.activeElement === first || document.activeElement === els.root)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

/* ------------------------------------------------------------------ conversation */

function addBot(msg, save = true) {
  log.push({ from: 'bot', text: msg.text, actions: msg.actions ?? [], replies: msg.replies ?? [], options: msg.options ?? [] });
  if (save) persist();
}

async function send(input, echo) {
  if (busy || !kb) return;
  busy = true;
  if (echo) {
    log.push({ from: 'me', text: echo });
    appendMessage(log.at(-1));
  }
  clearChips();
  const { messages, state: next } = respond(kb, state, input);
  state = next;
  persist();
  for (const m of messages) {
    await typing(m.text);
    addBot(m);
    appendMessage(log.at(-1), true);
  }
  busy = false;
  scrollToEnd();
}

function typing(text) {
  const ms = REDUCED.matches ? 120 : Math.min(900, 260 + String(text).length * 3);
  els.typing.hidden = false;
  scrollToEnd();
  return new Promise((r) =>
    setTimeout(() => {
      els.typing.hidden = true;
      r();
    }, ms),
  );
}

function fallbackMode() {
  if (els.root.classList.contains('is-fallback')) return;
  els.root.classList.add('is-fallback');
  els.input.disabled = true;
  els.sendBtn.disabled = true;
  const msg = { from: 'bot', text: ui.labels.unavailable, actions: [{ label: ui.links.faq.label, href: ui.links.faq.href, local: true }, { label: ui.links.contact.label, href: ui.links.contact.href, local: true }], replies: [], options: [] };
  if (!log.some((m) => m.text === msg.text)) log.push(msg);
}

function reset() {
  log = [];
  state = initialState();
  try {
    sessionStorage.removeItem(STORE);
  } catch {
    /* ignore */
  }
  if (kb) addBot(welcome(kb));
  else fallbackMode();
  renderAll();
  els.input.focus({ preventScroll: true });
}

/** Opens the contact form with the pack selected and, from a recommendation, a summary to review. */
function request(action) {
  try {
    sessionStorage.setItem(REQUEST, JSON.stringify({ pack: action.request, summary: action.summary || '' }));
  } catch {
    /* the ?pack= parameter still selects the pack */
  }
  const url = new URL(ui.links.contact.href, location.href);
  url.search = `?pack=${encodeURIComponent(action.request)}`;
  url.hash = 'demande';
  location.assign(url.href);
}

/* ------------------------------------------------------------------ DOM */

function el(name, cls, text) {
  const n = document.createElement(name);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function svg(d, cls) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', cls || 'fk-ico');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', d);
  s.append(p);
  return s;
}

const ICONS = {
  close: 'M6 6l12 12M18 6L6 18',
  reset: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5',
  send: 'M4 12h14M13 6l6 6-6 6',
};

function build() {
  const root = el('section', 'fk-assistant');
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'fk-assistant-title');
  root.setAttribute('aria-describedby', 'fk-assistant-note');
  root.tabIndex = -1;

  const head = el('header', 'fk-assistant__head');
  const avatar = el('span', 'fk-assistant__avatar');
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = 'F';
  const who = el('div', 'fk-assistant__who');
  const title = el('h2', 'fk-assistant__name', ui.labels.name);
  title.id = 'fk-assistant-title';
  title.append(el('span', 'fk-assistant__tag', ui.labels.role));
  const role = el('p', 'fk-assistant__role');
  role.append(el('span', 'fk-assistant__dot'), document.createTextNode(ui.labels.status));
  who.append(title, role);
  const resetBtn = el('button', 'fk-assistant__icon-btn');
  resetBtn.type = 'button';
  resetBtn.title = ui.labels.reset;
  resetBtn.setAttribute('aria-label', ui.labels.reset);
  resetBtn.append(svg(ICONS.reset));
  resetBtn.addEventListener('click', reset);
  const closeBtn = el('button', 'fk-assistant__icon-btn');
  closeBtn.type = 'button';
  closeBtn.title = ui.labels.close;
  closeBtn.setAttribute('aria-label', ui.labels.close);
  closeBtn.append(svg(ICONS.close));
  closeBtn.addEventListener('click', close);
  head.append(avatar, who, resetBtn, closeBtn);

  const body = el('div', 'fk-assistant__body');
  const logEl = el('div', 'fk-assistant__log');
  logEl.setAttribute('role', 'log');
  logEl.setAttribute('aria-live', 'polite');
  const typingEl = el('div', 'fk-assistant__typing');
  typingEl.hidden = true;
  const dots = el('span', 'fk-assistant__dots');
  dots.setAttribute('aria-hidden', 'true');
  dots.append(el('i'), el('i'), el('i'));
  typingEl.append(dots, el('span', 'visually-hidden', ui.labels.typing));
  body.append(logEl, typingEl);

  const form = el('form', 'fk-assistant__form');
  form.noValidate = true;
  const inputLabel = el('label', 'visually-hidden', ui.labels.placeholder);
  inputLabel.htmlFor = 'fk-assistant-input';
  const input = el('input', 'fk-assistant__input');
  input.id = 'fk-assistant-input';
  input.type = 'text';
  input.maxLength = 300;
  input.autocomplete = 'off';
  input.placeholder = ui.labels.placeholder;
  input.setAttribute('enterkeyhint', 'send');
  const sendBtn = el('button', 'fk-assistant__send');
  sendBtn.type = 'submit';
  sendBtn.setAttribute('aria-label', ui.labels.send);
  sendBtn.title = ui.labels.send;
  sendBtn.append(svg(ICONS.send));
  form.append(inputLabel, input, sendBtn);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    send({ text }, text);
  });

  const note = el('p', 'fk-assistant__note', ui.labels.disclaimer);
  note.id = 'fk-assistant-note';

  root.append(head, body, form, note);
  const backdrop = el('div', 'fk-assistant-backdrop');
  backdrop.hidden = true;
  backdrop.addEventListener('click', close);
  document.body.append(backdrop, root);
  els = { root, backdrop, log: logEl, body, typing: typingEl, input, sendBtn };
}

function renderAll() {
  els.log.replaceChildren();
  log.forEach((m, i) => appendMessage(m, i === log.length - 1));
  scrollToEnd();
}

function clearChips() {
  els.log.querySelectorAll('.fk-chips').forEach((n) => n.remove());
}

function appendMessage(m, interactive = false) {
  const wrap = el('div', `fk-msg fk-msg--${m.from}`);
  const bubble = el('div', 'fk-msg__bubble');
  bubble.append(el('span', 'visually-hidden', `${m.from === 'me' ? ui.labels.me : ui.labels.name}${ui.lang === 'fr' ? '\u00a0: ' : ': '}`));
  for (const b of toBlocks(m.text)) {
    if (b.type === 'p') bubble.append(runs(el('p'), b.runs));
    else {
      const ul = el('ul');
      for (const item of b.items) ul.append(runs(el('li'), item));
      bubble.append(ul);
    }
  }
  wrap.append(bubble);

  if (m.actions?.length) {
    const acts = el('div', 'fk-msg__actions');
    for (const a of m.actions) acts.append(actionNode(a));
    wrap.append(acts);
  }
  if (interactive && (m.options?.length || m.replies?.length)) {
    const chips = el('div', 'fk-chips');
    for (const o of m.options ?? []) chips.append(chip(o.label, () => send({ option: o.id }, o.label)));
    for (const r of m.replies ?? []) chips.append(chip(r.label, () => send({ intent: r.intent }, r.label)));
    wrap.append(chips);
  }
  els.log.append(wrap);
}

function runs(node, list) {
  for (const r of list) node.append(r.bold ? el('strong', '', r.text) : document.createTextNode(r.text));
  return node;
}

function chip(label, fn) {
  const b = el('button', 'fk-chip', label);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}

function actionNode(a) {
  if (a.request) {
    const b = el('button', 'fk-action fk-action--primary', a.label);
    b.type = 'button';
    b.addEventListener('click', () => request(a));
    return b;
  }
  const link = el('a', 'fk-action', a.label);
  // Knowledge links are paths from the site root; fallback links are already relative to this page.
  link.href = a.local ? a.href : ui.root + a.href || './';
  return link;
}

function scrollToEnd() {
  els.body.scrollTop = els.body.scrollHeight;
}
