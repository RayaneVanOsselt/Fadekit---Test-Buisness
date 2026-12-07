// Contact & withdrawal forms. Offline (static host) => the form is shown but disabled,
// with an honest notice. Online => POST to the Worker, which validates, stores and queues e-mails.
import { api, getConfig } from './lib/api.js';
import { validate, setBusy, show } from './lib/form-ui.js';
import { fmt } from './lib/toast.js';

const GENERIC = document.documentElement.lang === 'en' ? 'Something went wrong. Please try again in a moment.' : 'Une erreur est survenue. Réessaie dans un instant.';
const RATE = document.documentElement.lang === 'en' ? 'Too many attempts. Please wait a minute.' : 'Trop de tentatives. Patiente une minute.';

for (const form of document.querySelectorAll('[data-api-form]')) init(form);

async function init(form) {
  const kind = form.dataset.apiForm;
  const cfg = await getConfig();
  const errBox = form.querySelector('[data-form-error]');
  const sent = form.querySelector('[data-form-sent]');
  const twoStep = form.hasAttribute('data-two-step');
  const steps = [...form.querySelectorAll('[data-step]')];

  if (!cfg.online) {
    show(form.querySelector('[data-form-offline]'));
    form.querySelectorAll('input, textarea, select, button').forEach((n) => (n.disabled = true));
    return;
  }

  const fields = (scope = form) => [...scope.querySelectorAll('input:not(.hp-field), textarea, select')].filter((n) => n.name);

  if (twoStep) {
    form.querySelector('[data-step-next]').addEventListener('click', () => {
      if (!validate(fields(steps[0]))) return;
      const p = form.querySelector('[data-confirm-text]');
      p.textContent = fmt(p.dataset.template, { order: form.elements.orderId.value.trim() });
      show(steps[0], false);
      show(steps[1]);
      steps[1].querySelector('[type="submit"]').focus();
    });
    form.querySelector('[data-step-back]').addEventListener('click', () => {
      show(steps[1], false);
      show(steps[0]);
      form.elements.name.focus();
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    show(errBox, false);
    if (!validate(fields())) {
      if (twoStep) {
        show(steps[1], false);
        show(steps[0]);
      }
      return;
    }
    const body = { lang: document.documentElement.lang };
    for (const n of fields()) body[n.name] = n.type === 'checkbox' ? n.checked : n.value.trim();
    body.website = form.elements.website?.value ?? '';
    const btn = form.querySelector('[type="submit"]');
    setBusy(btn, true);
    const res = await api(kind, { method: 'POST', body });
    setBusy(btn, false);
    if (res.ok) {
      steps.forEach((s) => show(s, false));
      form.querySelectorAll('.field, .check, p:has(> [type="submit"])').forEach((n) => show(n, false));
      show(sent);
      sent.setAttribute('tabindex', '-1');
      sent.focus();
      return;
    }
    errBox.textContent = res.status === 429 ? RATE : GENERIC;
    show(errBox);
  });
}
