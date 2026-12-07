// Home page live demo: the REAL Studio renderer drawing a free template.
import { renderTemplate, ensureFonts, initialState, FORMATS } from './studio/renderer.js';
import { saveDraft, loadDraft } from './lib/drafts.js';

const root = document.querySelector('[data-hero-demo]');

async function init() {
  if (!root) return;
  const canvas = root.querySelector('[data-demo-canvas]');
  const input = root.querySelector('[data-demo-salon]');
  const ctx = canvas.getContext('2d');
  const lang = document.documentElement.lang === 'en' ? 'en' : 'fr';
  const id = root.dataset.template;

  let template;
  try {
    const list = await fetch(root.dataset.src).then((r) => r.json());
    template = list.find((t) => t.id === id) ?? list[0];
  } catch {
    return;
  }

  const state = initialState(template, lang, 'portrait');
  const draft = loadDraft(template.id);
  if (draft?.values?.salon) state.values.salon = draft.values.salon;
  if (draft?.colors?.accent) state.colors.accent = draft.colors.accent;
  input.value = state.values.salon ?? '';

  let raf = 0;
  const draw = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const f = FORMATS[state.format];
      if (canvas.width !== f.w || canvas.height !== f.h) {
        canvas.width = f.w;
        canvas.height = f.h;
      }
      renderTemplate(ctx, template, state);
    });
  };

  await ensureFonts(template, state);
  draw();

  input.addEventListener('input', () => {
    state.values.salon = input.value.slice(0, 24) || root.dataset.defaultSalon;
    draw();
  });

  root.querySelectorAll('[data-demo-format]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.format = btn.dataset.demoFormat;
      root.querySelectorAll('[data-demo-format]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      canvas.classList.add('is-busy');
      draw();
      setTimeout(() => canvas.classList.remove('is-busy'), 180);
    }),
  );

  root.querySelectorAll('[data-demo-accent]').forEach((btn) => {
    btn.style.setProperty('--sw', btn.dataset.demoAccent);
    btn.addEventListener('click', () => {
      state.colors.accent = btn.dataset.demoAccent;
      root.querySelectorAll('[data-demo-accent]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      draw();
    });
  });

  // Hand over to the Studio through a local draft (no personal data in the URL).
  root.querySelector('[data-demo-open]')?.addEventListener('click', () => saveDraft(template.id, state));
}

init();
