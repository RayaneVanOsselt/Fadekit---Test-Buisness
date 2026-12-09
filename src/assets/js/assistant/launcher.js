// « Une question ? » — the only assistant code loaded with the page (about 2 KB). The panel, its styles and the
// knowledge file are fetched on the first hover, focus or click, so the assistant costs nothing to visitors who
// don't use it. Settings come from <script type="application/json" id="fk-assistant"> (built from src/i18n).
const dataNode = document.getElementById('fk-assistant');
const ui = dataNode ? JSON.parse(dataNode.textContent) : null;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');

if (ui) mount();

function mount() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fk-launcher';
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.setAttribute('aria-expanded', 'false');
  btn.title = ui.labels.open;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'fk-launcher__icon');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5Z');
  svg.append(path);
  const label = document.createElement('span');
  label.className = 'fk-launcher__label';
  label.textContent = ui.labels.launcher;
  btn.append(svg, label);
  document.body.append(btn);

  // Shrinks to a round button once the visitor scrolls, so it never hides content.
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      btn.classList.toggle('is-compact', scrollY > 280);
      ticking = false;
    });
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // One discreet pulse after 8 s, only if the assistant hasn't been opened.
  let opened = false;
  setTimeout(() => {
    if (opened || REDUCED.matches) return;
    btn.classList.add('is-pulse');
    btn.addEventListener('animationend', () => btn.classList.remove('is-pulse'), { once: true });
  }, 8000);

  let loading = null;
  const load = () =>
    (loading ??= new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = ui.css;
      link.onload = resolve;
      link.onerror = reject;
      document.head.append(link);
    })
      .then(() => import(new URL(ui.panel, location.href).href)) // page-relative, not module-relative
      .catch((err) => {
        loading = null;
        throw err;
      }));

  btn.addEventListener('pointerenter', () => load().catch(() => {}), { once: true });
  btn.addEventListener('focus', () => load().catch(() => {}), { once: true });
  btn.addEventListener('click', async () => {
    opened = true;
    btn.classList.remove('is-pulse');
    try {
      const panel = await load();
      panel.toggle(ui, btn);
    } catch {
      // Panel files unreachable (offline…): go to the FAQ rather than doing nothing.
      location.assign(ui.links.faq.href);
    }
  });
}
