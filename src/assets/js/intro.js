// Intro « Révélation signature » (home page). The boot script in <head> decides whether it plays (first visit of
// the session, no reduced motion, no #anchor) and adds .intro-on so a plain cover is painted before anything else.
// This module mounts the animated overlay, then removes it after 2.2 s (4 s at the very latest).
// Skippable with the « Passer » button, a click or tap, any key, the mouse wheel or a swipe.
const root = document.documentElement;
const KEY = 'fadekit:intro';
const DURATION = 2200;
const EXIT_AT = 1500;
const FAILSAFE = 4000;


function play() {
  try {
    sessionStorage.setItem(KEY, '1');
  } catch {
    /* storage unavailable: the intro may play again, harmless */
  }
  const overlay = build(root.dataset.intro || '', root.dataset.introSkip || '');
  aimAtLogo(overlay);
  document.body.append(overlay);
  root.classList.add('intro-lock', 'intro-hold');
  root.classList.remove('intro-on'); // the overlay now covers the page

  const timers = [];
  let done = false;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  function cleanup() {
    if (done) return;
    done = true;
    timers.forEach(clearTimeout);
    off();
    overlay.remove();
    root.classList.remove('intro-lock', 'intro-hold');
  }

  function skip(e) {
    if (done) return;
    root.classList.remove('intro-hold');
    overlay.classList.add('intro--skip');
    if (e?.type === 'keydown') {
      if (e.metaKey || e.ctrlKey || e.altKey) return cleanup(); // browser shortcuts (reload…) keep working
      if (['Escape', 'Enter', ' ', 'Tab'].includes(e.key)) e.preventDefault();
      document.getElementById('main')?.focus({ preventScroll: true }); // keyboard users land in the content
    }
    later(cleanup, 220);
    off();
  }

  const events = [
    [overlay, 'pointerdown', skip],
    [window, 'keydown', skip],
    [window, 'wheel', skip],
    [window, 'touchmove', skip],
  ];
  events.forEach(([t, type, fn]) => t.addEventListener(type, fn, { passive: type !== 'keydown' }));
  function off() {
    events.forEach(([t, type, fn]) => t.removeEventListener(type, fn));
  }

  later(() => {
    root.classList.remove('intro-hold'); // hero headline rises while the cover closes
    overlay.classList.add('intro--out');
  }, EXIT_AT);
  later(cleanup, DURATION);
  setTimeout(cleanup, FAILSAFE);
}

/** Centre of the closing circle: the FADEKIT mark of the header logo (falls back to the centre). */
function aimAtLogo(overlay) {
  const logo = document.querySelector('.brand-link img');
  const r = logo?.getBoundingClientRect();
  if (!r || !r.width) return;
  overlay.style.setProperty('--ix', `${Math.round(r.left + r.height / 2)}px`);
  overlay.style.setProperty('--iy', `${Math.round(r.top + r.height / 2)}px`);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(name, attrs) {
  const n = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

function el(name, cls, text) {
  const n = document.createElement(name);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

function build(tagline, skipLabel) {
  const overlay = el('div', 'intro');
  overlay.setAttribute('aria-hidden', 'true'); // decorative: screen readers go straight to the page
  const stage = el('div', 'intro__stage');

  // The FADEKIT mark (same geometry as assets/img/brand/fadekit-mark.svg)
  const svg = svgEl('svg', { class: 'intro__mark', viewBox: '0 0 36 36', width: '104', height: '104' });
  svg.append(
    svgEl('path', { class: 'intro__stroke', d: 'M0 0H32V8H9V14H26V21H9V22H0Z', pathLength: '1' }),
    svgEl('rect', { class: 'intro__bar', x: '0', y: '24.5', width: '9', height: '3.5' }),
    svgEl('rect', { class: 'intro__bar', x: '0', y: '30', width: '9', height: '2.5' }),
    svgEl('rect', { class: 'intro__bar', x: '0', y: '34.5', width: '9', height: '1.5' }),
    svgEl('rect', { class: 'intro__dot', x: '27', y: '28', width: '8', height: '8' }),
  );

  const name = el('p', 'intro__name');
  [...'FADEKIT'].forEach((ch, i) => {
    const outer = el('span');
    const inner = el('span', '', ch);
    inner.style.setProperty('--i', String(i));
    outer.append(inner);
    name.append(outer);
  });

  stage.append(svg, name);
  if (tagline) stage.append(el('p', 'intro__tag', tagline));
  overlay.append(stage);

  const btn = el('button', 'intro__skip', skipLabel || 'Skip');
  btn.type = 'button';
  btn.tabIndex = -1; // any key skips anyway
  overlay.append(btn);
  return overlay;
}

if (root.classList.contains('intro-on')) play();
