// /activation — "Déverrouille ton pack".
// E-mail + activation code -> the SERVER checks the code (hash comparison, rate-limited) and opens
// a device session. Also handles the single-use access link (#r=TOKEN) and access recovery.
// The code typed here is sent once over HTTPS and never stored in the browser.
import { api, getConfig, session } from './lib/api.js';
import { fmt } from './lib/toast.js';
import { setFieldError, setBusy, show, readJson, EMAIL_RE } from './lib/form-ui.js';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const root = document.querySelector('[data-activation]');
if (root) init(root);

/** Same canonicalisation as the server (helps the user; the server re-checks). */
function canonical(input) {
  let s = input.toUpperCase().replace(/[\s\-_.]/g, '');
  if (s.length === 20 && s.startsWith('FADE')) s = s.slice(4);
  s = s.replace(/O/g, '0').replace(/[IL]/g, '1');
  return s.length === 16 && [...s].every((c) => ALPHABET.includes(c)) ? s : null;
}

/** Live formatting: FADE-XXXX-XXXX-XXXX-XXXX while typing or pasting. */
function formatCode(value) {
  let s = value.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (s.startsWith('FADE')) s = s.slice(4);
  s = s.slice(0, 16);
  const groups = s.match(/.{1,4}/g) ?? [];
  return groups.length ? `FADE-${groups.join('-')}` : '';
}

async function init(root) {
  const { lang, i18n: a, names } = readJson('activation-i18n');
  const views = Object.fromEntries([...root.querySelectorAll('[data-view]')].map((v) => [v.dataset.view, v]));
  const go = (name) => {
    for (const [k, v] of Object.entries(views)) show(v, k === name);
  };
  const form = root.querySelector('[data-activation-form]');
  const errBox = root.querySelector('[data-activation-error]');
  const recoverForm = root.querySelector('[data-recover-form]');
  const dateFmt = (iso) => new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'fr-BE', { dateStyle: 'long' }).format(new Date(iso));

  const cfg = await getConfig();
  if (!cfg.online) {
    show(root.querySelector('[data-activation-offline]'));
    for (const f of [form, recoverForm]) f.querySelectorAll('input, button').forEach((n) => (n.disabled = true));
    return;
  }

  function success(text, title = a.successTitle) {
    go('success');
    root.querySelector('[data-success-title]').textContent = title;
    root.querySelector('[data-success-text]').textContent = text;
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    views.success.focus({ preventScroll: true });
    document.documentElement.classList.add('is-unlocked');
  }

  /* ---------- single-use access link from the recovery e-mail ---------- */
  const m = location.hash.match(/^#r=([A-Za-z0-9_-]{40,60})$/);
  if (m) {
    const token = m[1];
    history.replaceState(null, '', location.pathname); // remove the token from the address bar & history
    go('link');
    root.querySelector('[data-link-consume]').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      setBusy(btn, true);
      const res = await api('recover/consume', { method: 'POST', body: { token }, auth: false });
      if (res.ok && res.data?.token) {
        session.set(res.data.token);
        success(a.successLink, a.successLinkTitle);
        setTimeout(() => location.assign(root.dataset.libraryUrl), 1600);
        return;
      }
      setBusy(btn, false);
      go('form');
      errBox.textContent = a.linkInvalid;
      show(errBox);
      root.querySelector('[data-recover]').open = true;
    });
  }

  /* ---------- code field comfort ---------- */
  const codeInput = form.elements.code;
  codeInput.addEventListener('input', () => {
    const before = codeInput.value;
    const atEnd = codeInput.selectionStart === before.length;
    const next = formatCode(before);
    if (next !== before && atEnd) codeInput.value = next;
    if (codeInput.getAttribute('aria-invalid') && canonical(codeInput.value)) setFieldError(codeInput, '');
  });
  codeInput.addEventListener('blur', () => (codeInput.value = formatCode(codeInput.value)));

  /* ---------- activation ---------- */
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    show(errBox, false);
    const email = form.elements.email.value.trim();
    const code = canonical(codeInput.value);
    setFieldError(form.elements.email, EMAIL_RE.test(email) ? '' : a.errors.email);
    setFieldError(codeInput, code ? '' : a.errors.code);
    if (!EMAIL_RE.test(email)) return form.elements.email.focus();
    if (!code) return codeInput.focus();

    const btn = root.querySelector('[data-activation-submit]');
    setBusy(btn, true);
    const res = await api('activate', { method: 'POST', body: { email, code }, auth: false });
    if (res.ok && res.data?.token) {
      session.set(res.data.token);
      codeInput.value = '';
      const pack = names[res.data.sku] ?? res.data.sku;
      const deferred = res.data.accessFrom && new Date(res.data.accessFrom) > new Date(Date.now() + 60_000);
      if (deferred) {
        success(fmt(a.successDeferred, { pack, date: dateFmt(res.data.accessFrom) }));
      } else {
        success(fmt(a.successText, { pack }));
        setTimeout(() => location.assign(root.dataset.libraryUrl), 2200);
      }
      return;
    }
    setBusy(btn, false);
    const err = res.data?.error;
    errBox.textContent = res.status === 429 ? a.errors.rate : err === 'revoked' ? a.errors.revoked : err === 'invalid' ? a.errors.invalid : a.errors.generic;
    show(errBox);
  });

  /* ---------- access recovery (lost code / new device) ---------- */
  const recErr = root.querySelector('[data-recover-error]');
  recoverForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    show(recErr, false);
    const input = recoverForm.elements.email;
    const email = input.value.trim();
    setFieldError(input, EMAIL_RE.test(email) ? '' : a.errors.email);
    if (!EMAIL_RE.test(email)) return input.focus();
    const btn = recoverForm.querySelector('[type="submit"]');
    setBusy(btn, true);
    const res = await api('recover/request', { method: 'POST', body: { email, website: recoverForm.elements.website.value }, auth: false });
    setBusy(btn, false);
    if (res.status === 202 || res.ok) {
      show(root.querySelector('[data-recover-sent]'));
      input.value = '';
      return;
    }
    recErr.textContent = res.status === 429 ? a.errors.rate : a.errors.generic;
    show(recErr);
  });
}
