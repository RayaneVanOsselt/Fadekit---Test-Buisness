// Visitor journeys on the real built site (desktop + mobile). The Google Apps Script Web App that
// receives the forms is simulated by intercepting its URL: no account, no network.
import { test, expect } from '@playwright/test';

const APPS_SCRIPT = 'https://script.google.com/macros/s/**';

/** Fakes the Apps Script answer and records what the browser sent. */
async function fakeAppsScript(page, answer = { ok: true }) {
  const calls = [];
  await page.route(APPS_SCRIPT, async (route) => {
    const req = route.request();
    calls.push({ method: req.method(), contentType: req.headers()['content-type'], body: JSON.parse(req.postData() || '{}') });
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(answer) });
  });
  return calls;
}

test('home intro: plays once per visit, skippable with Escape, gives focus back to the page', async ({ page }) => {
  await page.goto('/');
  const intro = page.locator('.intro');
  await expect(intro).toBeVisible();
  await expect(intro).toHaveAttribute('aria-hidden', 'true');
  await page.keyboard.press('Escape');
  await expect(intro).toHaveCount(0);
  await expect(page.locator('#main')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.className)).toBe('js'); // scroll unlocked
  await page.reload();
  await expect(page.locator('.intro')).toHaveCount(0); // already seen in this visit
  await expect(page.locator('h1')).toBeVisible();
});

test('home intro: removed by itself, never shown with reduced motion or a #link', async ({ page, browser }) => {
  await page.goto('/en/');
  await expect(page.locator('.intro')).toBeVisible();
  await expect(page.locator('.intro')).toHaveCount(0, { timeout: 4000 });

  const calm = await browser.newContext({ reducedMotion: 'reduce' });
  const p2 = await calm.newPage();
  await p2.goto(page.url().replace(/\/en\/$/, '/'));
  await expect(p2.locator('h1')).toBeVisible();
  expect(await p2.evaluate(() => document.documentElement.className)).toBe('js');
  await expect(p2.locator('.intro')).toHaveCount(0);
  await calm.close();

  const fresh = await browser.newContext();
  const p3 = await fresh.newPage();
  await p3.goto(page.url().replace(/\/en\/$/, '/#packs'));
  await expect(p3.locator('.intro')).toHaveCount(0);
  await fresh.close();
});

test('free templates work without any code; premium is locked and points to the waitlist', async ({ page }) => {
  await page.goto('/studio/');
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.goto('/studio/?t=soc-avis');
  await expect(page.locator('[data-locked]')).toBeVisible();
  await expect(page.locator('[data-locked-cta]')).toHaveAttribute('href', /packs\/social\/#waitlist$/);
});

test('contact form: sent to Apps Script as a simple text/plain POST, then the thank-you page', async ({ page }) => {
  const calls = await fakeAppsScript(page);
  await page.goto('/contact/');
  const form = page.locator('[data-api-form="contact"]');
  await form.locator('[type="submit"]').click();
  await expect(form.locator('[aria-invalid="true"]').first()).toBeVisible(); // empty form refused locally
  expect(calls).toHaveLength(0);

  await form.locator('#ct-name').fill('Sami');
  await form.locator('#ct-email').fill('sami@example.com');
  await form.locator('#ct-phone').fill('pas un numéro');
  await form.locator('#ct-phone').blur();
  await expect(form.locator('#ct-phone')).toHaveAttribute('aria-invalid', 'true'); // live validation
  await form.locator('#ct-phone').fill('0470 12 34 56');
  await expect(form.locator('#ct-phone')).not.toHaveAttribute('aria-invalid', 'true');
  await form.locator('#ct-topic').selectOption('packs');
  await form.locator('#ct-msg').fill('Bonjour, quand sort le Social Pack ?');
  await form.locator('input[name="consent"]').check();
  const submit = form.locator('[type="submit"]');
  await submit.click();
  await submit.click({ force: true, trial: false }).catch(() => {}); // double click: ignored
  await expect(page).toHaveURL(/\/merci\/$/);
  await expect(page.locator('h1')).toContainText('Merci');
  expect(calls).toHaveLength(1);
  expect(calls[0].method).toBe('POST');
  expect(calls[0].contentType).toMatch(/^text\/plain/);
  expect(calls[0].body).toMatchObject({ kind: 'contact', name: 'Sami', email: 'sami@example.com', phone: '0470 12 34 56', pack: 'NONE', topic: 'packs', consent: true, lang: 'fr', website: '' });
  expect(calls[0].body.elapsed).toBeGreaterThanOrEqual(2000); // minimum delay respected before sending
});

test('"Choisir ce pack" opens the request form with the pack already selected', async ({ page }) => {
  await page.goto('/packs/');
  await page.locator('a[data-choose-pack][href*="pack=growth"]').first().click();
  await expect(page).toHaveURL(/\/contact\/\?pack=growth#demande$/);
  await expect(page.locator('#ct-pack')).toHaveValue('PRO');
  await expect(page.locator('#ct-topic')).toHaveValue('packs');
});

test('contact form: server error shows a clear message and the form stays filled', async ({ page }) => {
  await fakeAppsScript(page, { ok: false, error: 'server' });
  await page.goto('/en/contact/?pack=sur-mesure');
  const form = page.locator('[data-api-form="contact"]');
  await expect(form.locator('#ct-pack')).toHaveValue('CUSTOM');
  await form.locator('#ct-name').fill('John');
  await form.locator('#ct-email').fill('john@example.com');
  await form.locator('#ct-msg').fill('Hello, I would like a custom quote.');
  await form.locator('input[name="consent"]').check();
  await form.locator('[type="submit"]').click();
  await expect(form.locator('[data-form-error]')).toHaveText(/Something went wrong/);
  await expect(form.locator('#ct-msg')).toHaveValue('Hello, I would like a custom quote.');
  await expect(page).toHaveURL(/\/en\/contact\//);
});

test('waitlist on a pack page: sign-up sent with the pack, rate-limit message shown', async ({ page }) => {
  const calls = await fakeAppsScript(page);
  await page.goto('/en/packs/social/');
  const form = page.locator('#waitlist');
  await expect(form).toBeVisible();
  await form.locator('input[name="email"]').fill('barber@example.com');
  await form.locator('input[name="consent"]').check();
  await form.locator('[type="submit"]').click();
  await expect(form.locator('[data-form-sent]')).toBeVisible();
  expect(calls[0].body).toMatchObject({ kind: 'waitlist', pack: 'SOCIAL', email: 'barber@example.com', consent: true, lang: 'en' });

  await page.unroute(APPS_SCRIPT);
  await fakeAppsScript(page, { ok: false, error: 'rate' });
  await page.goto('/packs/growth/');
  const f2 = page.locator('#waitlist');
  await f2.locator('input[name="email"]').fill('barber@example.com');
  await f2.locator('input[name="consent"]').check();
  await f2.locator('[type="submit"]').click();
  await expect(f2.locator('[data-form-error]')).toHaveText(/Trop de tentatives/);
});

test('no purchase pages anymore; pack page has no horizontal scroll', async ({ page }) => {
  for (const p of ['/checkout/', '/activation/', '/bibliotheque/', '/cgv/', '/retractation/']) {
    const res = await page.goto(p);
    expect(res.status(), p).toBe(404);
  }
  await page.goto('/packs/social/');
  await expect(page.locator('h1')).toHaveText('Social Pack');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
