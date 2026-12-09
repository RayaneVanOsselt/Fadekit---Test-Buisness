// Shared form helpers: accessible inline errors, busy state, simple validators.
// Client-side checks are for comfort only; the server validates everything again.

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{2,}$/;

/** Show or clear the error attached to an input (creates the error node if needed). */
export function setFieldError(input, message) {
  const wrap = input.closest('.field, .check') ?? input.parentElement;
  let err = input.getAttribute('aria-describedby')?.split(' ').map((id) => document.getElementById(id)).find((n) => n?.classList.contains('field__error'));
  if (!err && message) {
    err = document.createElement('p');
    err.className = 'field__error';
    err.id = `${input.id || input.name}-err`;
    wrap.after(err);
    input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), err.id].filter(Boolean).join(' '));
  }
  if (message) {
    err.textContent = message;
    err.hidden = false;
    input.setAttribute('aria-invalid', 'true');
  } else {
    if (err) err.hidden = true;
    input.removeAttribute('aria-invalid');
  }
}

/** Validate inputs carrying `required`, `type=email`, `minlength`, `pattern`; message from data-error.
 *  `focus`: move focus to the first invalid field (on submit; not during live validation). */
export function validate(inputs, focus = true) {
  let first = null;
  for (const input of inputs) {
    const v = input.type === 'checkbox' ? input.checked : input.value.trim();
    let bad = false;
    if (input.required && !v) bad = true;
    else if (input.type === 'email' && v && !EMAIL_RE.test(v)) bad = true;
    else if (input.minLength > 0 && typeof v === 'string' && v && v.length < input.minLength) bad = true;
    else if (input.pattern && v && !new RegExp(`^(?:${input.pattern})$`).test(v)) bad = true;
    setFieldError(input, bad ? input.dataset.error || '' : '');
    if (bad && !first) first = input;
  }
  if (focus) first?.focus();
  return !first;
}

export function setBusy(button, busy) {
  if (!button) return;
  button.disabled = busy;
  button.classList.toggle('is-loading', busy);
  if (busy) button.setAttribute('aria-busy', 'true');
  else button.removeAttribute('aria-busy');
}

export function show(node, on = true) {
  if (node) node.hidden = !on;
}

export function readJson(id) {
  const n = document.getElementById(id);
  return n ? JSON.parse(n.textContent) : null;
}
