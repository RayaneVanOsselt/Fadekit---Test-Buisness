// Accessible toast notifications (polite live region declared in the layout).
export function toast(message, { kind = 'info', duration = 3800 } = {}) {
  const region = document.querySelector('[data-toasts]');
  if (!region) return;
  const el = document.createElement('div');
  el.className = `toast${kind === 'error' ? ' toast--error' : ''}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.textContent = message;
  region.append(el);
  const leave = () => {
    el.classList.add('is-leaving');
    el.addEventListener('animationend', () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 600);
  };
  setTimeout(leave, duration);
  el.addEventListener('click', leave, { once: true });
}

/** Replace {placeholders} in a string. */
export function fmt(str, vars = {}) {
  return String(str).replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}
