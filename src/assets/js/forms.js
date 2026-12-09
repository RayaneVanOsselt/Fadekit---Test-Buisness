// Contact and waitlist forms -> Google Apps Script Web App (integrations/apps-script/Code.js),
// which writes them into the "FADEKIT — Pilotage" sheet, e-mails the owner and (contact) confirms to the visitor.
// The endpoint comes from <body data-forms>. Not configured yet => the form is shown disabled with an
// honest notice. Client-side checks are for comfort only: the Apps Script validates everything again.
import { validate, setBusy, show, setFieldError } from './lib/form-ui.js';

const EN = document.documentElement.lang === 'en';
const MSG = {
  generic: EN ? 'Something went wrong. Please try again in a moment.' : 'Une erreur est survenue. Réessayez dans un instant.',
  rate: EN ? 'Too many attempts. Please wait a few minutes.' : 'Trop de tentatives. Patientez quelques minutes.',
  network: EN ? 'No connection. Check your network and try again.' : 'Pas de connexion. Vérifiez votre réseau puis réessayez.',
};
const ENDPOINT = document.body.dataset.forms || '';
/** ?pack=<slug> (pack cards, assistant) -> value of the "Pack souhaité" field. */
const PACK_FROM_SLUG = { social: 'SOCIAL', growth: 'PRO', elite: 'ELITE', 'sur-mesure': 'CUSTOM', conseil: 'ADVICE' };
/** Written by the assistant before it opens the form; read once. Kept in sessionStorage, never in the URL. */
const ASSISTANT_KEY = 'fadekit:assistant:request';
/** The Apps Script ignores forms sent less than 2 s after display (robots). A human that fast just waits a moment. */
const MIN_FILL_MS = 2500;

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

/** Same-origin page the visitor came from (path only, never a query string), for the owner's e-mail. */
function originPage() {
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    return ref && ref.origin === location.origin ? ref.pathname.slice(0, 120) : '';
  } catch {
    return '';
  }
}

function prefill(form) {
  const pack = form.elements.pack;
  if (!pack) return;
  const slug = new URLSearchParams(location.search).get('pack');
  let fromAssistant = null;
  try {
    fromAssistant = JSON.parse(sessionStorage.getItem(ASSISTANT_KEY) || 'null');
    sessionStorage.removeItem(ASSISTANT_KEY);
  } catch {
    /* storage unavailable */
  }
  const value = PACK_FROM_SLUG[fromAssistant?.pack] || PACK_FROM_SLUG[slug];
  if (value && [...pack.options].some((o) => o.value === value)) {
    pack.value = value;
    if (form.elements.topic) form.elements.topic.value = 'packs';
  }
  if (fromAssistant?.summary && form.elements.message && !form.elements.message.value) {
    form.elements.message.value = String(fromAssistant.summary).slice(0, 2800);
  }
}

for (const form of document.querySelectorAll('[data-api-form]')) init(form);

function init(form) {
  const kind = form.dataset.apiForm;
  const errBox = form.querySelector('[data-form-error]');
  const fallback = form.querySelector('[data-form-fallback]');
  const sent = form.querySelector('[data-form-sent]');
  const fields = () => [...form.querySelectorAll('input:not(.hp-field):not([type="hidden"]), textarea, select')].filter((n) => n.name);
  const shownAt = Date.now();
  let sending = false;

  if (!ENDPOINT) {
    show(form.querySelector('[data-form-offline]'));
    form.querySelectorAll('input, textarea, select, button').forEach((n) => (n.disabled = true));
    return;
  }
  prefill(form);

  // Live validation: a field is checked when it loses focus, then on every keystroke once it has shown an error.
  for (const n of fields()) {
    n.addEventListener('blur', () => n.value && validate([n], false));
    n.addEventListener('input', () => n.getAttribute('aria-invalid') === 'true' && validate([n], false));
    n.addEventListener('change', () => n.type === 'checkbox' && n.getAttribute('aria-invalid') === 'true' && validate([n], false));
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return; // double click / double submit
    show(errBox, false);
    show(fallback, false);
    if (!validate(fields())) return;
    const body = { lang: EN ? 'en' : 'fr', website: form.elements.website?.value ?? '', origin: originPage() };
    for (const n of form.querySelectorAll('input[name], textarea[name], select[name]')) {
      if (n.classList.contains('hp-field')) continue;
      body[n.name] = n.type === 'checkbox' ? n.checked : n.value.trim();
    }
    const btn = form.querySelector('[type="submit"]');
    const labels = btn ? [...btn.querySelectorAll('.btn__label > span')] : []; // visible + rolling copy
    const idle = labels[0]?.textContent;
    sending = true;
    setBusy(btn, true);
    if (btn?.dataset.sending) labels.forEach((s) => (s.textContent = btn.dataset.sending));
    const early = MIN_FILL_MS - (Date.now() - shownAt);
    if (early > 0) await new Promise((r) => setTimeout(r, early));
    body.elapsed = Date.now() - shownAt;
    const res = await send(kind, body);
    sending = false;
    setBusy(btn, false);
    if (idle) labels.forEach((s) => (s.textContent = idle));
    if (res.ok) {
      if (form.dataset.thanks) {
        location.assign(form.dataset.thanks);
        return;
      }
      form.querySelectorAll('.field, .form-row, .check, p:has(> [type="submit"])').forEach((n) => show(n, false));
      show(sent);
      sent.setAttribute('tabindex', '-1');
      sent.focus();
      return;
    }
    const field = res.error === 'email' ? form.elements.email : res.error === 'consent' ? form.elements.consent : res.error === 'message' ? form.elements.message : res.error === 'phone' ? form.elements.phone : null;
    if (field) {
      setFieldError(field, field.dataset.error || MSG.generic);
      field.focus();
      return;
    }
    errBox.textContent = MSG[res.error] ?? MSG.generic;
    show(errBox);
    if (res.error !== 'rate') show(fallback);
  });
}
