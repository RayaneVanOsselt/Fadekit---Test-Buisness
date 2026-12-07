// FADEKIT — global interactions: header, mobile menu, reveals, magnetic buttons,
// pointer spotlight, gallery filters, commerce availability. Progressive enhancement only:
// every page is fully readable without JavaScript.
import { getConfig } from './lib/api.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

/* ---------------------------------------------------------- header */
function initHeader() {
  const header = document.querySelector('[data-header]');
  if (!header) return;
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
}

/* ---------------------------------------------------------- mobile menu */
function initMenu() {
  const toggle = document.querySelector('[data-menu-toggle]');
  const menu = document.querySelector('[data-mobile-menu]');
  if (!toggle || !menu) return;
  const label = toggle.querySelector('[data-menu-label]');
  let open = false;

  const set = (next) => {
    open = next;
    toggle.setAttribute('aria-expanded', String(open));
    if (label) label.textContent = open ? toggle.dataset.labelClose : toggle.dataset.labelOpen;
    document.body.classList.toggle('menu-open', open);
    if (open) {
      menu.hidden = false;
      requestAnimationFrame(() => menu.classList.add('is-open'));
      menu.querySelector('a')?.focus({ preventScroll: true });
    } else {
      menu.classList.remove('is-open');
      const done = () => {
        if (!open) menu.hidden = true;
      };
      reduceMotion.matches ? done() : setTimeout(done, 300);
    }
  };

  toggle.addEventListener('click', () => set(!open));
  menu.addEventListener('click', (e) => {
    if (e.target.closest('a')) set(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) {
      set(false);
      toggle.focus();
    }
  });
  window.matchMedia('(min-width: 960px)').addEventListener('change', (e) => e.matches && open && set(false));
}

/* ---------------------------------------------------------- reveal on scroll */
function initReveal() {
  const els = document.querySelectorAll('[data-reveal]');
  if (!els.length) return;
  if (reduceMotion.matches || !('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('is-in'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  els.forEach((el) => io.observe(el));
}

/* ---------------------------------------------------------- magnetic buttons */
function initMagnetic() {
  if (!finePointer.matches || reduceMotion.matches) return;
  const strength = 0.22;
  document.querySelectorAll('[data-magnetic]').forEach((el) => {
    let raf = 0;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) * strength;
      const y = (e.clientY - r.top - r.height / 2) * strength;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty('--mag-x', `${x.toFixed(1)}px`);
        el.style.setProperty('--mag-y', `${y.toFixed(1)}px`);
      });
    });
    el.addEventListener('pointerleave', () => {
      cancelAnimationFrame(raf);
      el.style.setProperty('--mag-x', '0px');
      el.style.setProperty('--mag-y', '0px');
    });
  });
}

/* ---------------------------------------------------------- pointer spotlight */
function initSpotlight() {
  if (!finePointer.matches) return;
  document.addEventListener(
    'pointermove',
    (e) => {
      const el = e.target.closest?.('.spotlight, .btn--secondary');
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`);
      el.style.setProperty('--my', `${e.clientY - r.top}px`);
    },
    { passive: true },
  );
}

/* ---------------------------------------------------------- gallery filters */
function initGallery() {
  document.querySelectorAll('[data-gallery]').forEach((root) => {
    const chips = root.querySelectorAll('[data-filter]');
    const items = root.querySelectorAll('.gallery > [data-cat]');
    const empty = root.querySelector('[data-gallery-empty]');
    chips.forEach((chip) =>
      chip.addEventListener('click', () => {
        const f = chip.dataset.filter;
        chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
        let shown = 0;
        items.forEach((it) => {
          const on = f === 'all' || it.dataset.cat === f;
          it.hidden = !on;
          if (on) shown++;
        });
        if (empty) empty.hidden = shown > 0;
      }),
    );
  });
}

/* ---------------------------------------------------------- commerce availability */
async function initCommerce() {
  const buy = document.querySelectorAll('[data-buy]');
  const cfg = await getConfig();
  if (cfg.commerceEnabled) {
    document.querySelector('.status-bar')?.setAttribute('hidden', '');
    buy.forEach((b) => {
      b.querySelectorAll('[data-buy-open]').forEach((el) => (el.hidden = false));
      b.querySelectorAll('[data-buy-closed]').forEach((el) => (el.hidden = true));
    });
  }
}

initHeader();
initMenu();
initReveal();
initMagnetic();
initSpotlight();
initGallery();
initCommerce();
