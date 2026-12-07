// Contact and waitlist forms -> Google Apps Script Web App (integrations/apps-script/Code.js),
// which writes them into the "FADEKIT — Pilotage" sheet and e-mails the owner.
// The endpoint comes from <body data-forms>. Not configured yet => the form is shown disabled with an
// honest notice. Client-side checks are for comfort only: the Apps Script validates everything again.
import { validate, setBusy, show, setFieldError } from './lib/form-ui.js';

const EN = document.documentElement.lang === 'en';
const MSG = {
  generic: EN ? 'Something went wrong. Please try again in a moment.' : 'Une erreur est survenue. Réessaie dans un instant.',
  rate: EN ? 'Too many attempts. Please wait a few minutes.' : 'Trop de tentatives. Patiente quelques minutes.',
  network: EN ? 'No connection. Check your network and try again.' : 'Pas de connexion. Vérifie ton réseau puis réessaie.',
};
const ENDPOINT = document.body.dataset.forms || '';

/** POST as text/plain: a "simple" CORS request (no preflight), the only kind Apps Script Web Apps answer. */
async function send(kind, body, timeout = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ ...body, kind }), credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow', signal: ctrl.signal });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.ok ? { ok: true } : { ok: false, error: data.error || 'server' };
  } catch {
    return { ok: false, error: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

for (const form of document.querySelectorAll('[data-api-form]')) init(form);

function init(form) {
  const kind = form.dataset.apiForm;
  const errBox = form.querySelector('[data-form-error]');
  const sent = form.querySelector('[data-form-sent]');
  const fields = () => [...form.querySelectorAll('input:not(.hp-field):not([type="hidden"]), textarea, select')].filter((n) => n.name);

  if (!ENDPOINT) {
    show(form.querySelector('[data-form-offline]'));
    form.querySelectorAll('input, textarea, select, button').forEach((n) => (n.disabled = true));
    return;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    show(errBox, false);
    if (!validate(fields())) return;
    const body = { lang: document.documentElement.lang === 'en' ? 'en' : 'fr', website: form.elements.website?.value ?? '' };
    for (const n of form.querySelectorAll('input[name], textarea[name], select[name]')) {
      if (n.classList.contains('hp-field')) continue;
      body[n.name] = n.type === 'checkbox' ? n.checked : n.value.trim();
    }
    const btn = form.querySelector('[type="submit"]');
    setBusy(btn, true);
    const res = await send(kind, body);
    setBusy(btn, false);
    if (res.ok) {
      form.querySelectorAll('.field, .check, p:has(> [type="submit"])').forEach((n) => show(n, false));
      show(sent);
      sent.setAttribute('tabindex', '-1');
      sent.focus();
      return;
    }
    const field = res.error === 'email' ? form.elements.email : res.error === 'consent' ? form.elements.consent : res.error === 'message' ? form.elements.message : null;
    if (field) {
      setFieldError(field, field.dataset.error || MSG.generic);
      field.focus();
      return;
    }
    errBox.textContent = MSG[res.error] ?? MSG.generic;
    show(errBox);
  });
}
