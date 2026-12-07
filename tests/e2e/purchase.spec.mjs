// Full customer journey on the real site against the local simulated backend:
// checkout -> simulated Mollie payment -> confirmation -> e-mail with code -> activation -> library -> Studio.
import { test, expect } from '@playwright/test';

const INBOX = 'http://localhost:8787/__mail.json';
const CODE_RE = /FADE-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}/;

async function waitForCode(request, email) {
  for (let i = 0; i < 30; i++) {
    const mails = await (await request.get(INBOX)).json();
    const m = mails.find((x) => x.topic === 'license' && x.to === email);
    if (m) return m.text.match(CODE_RE)[0];
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('licence e-mail not received');
}

test('free templates work without any code; premium stays locked', async ({ page }) => {
  await page.goto('/studio/');
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.goto('/studio/?t=soc-avis');
  await expect(page.locator('[data-locked]')).toBeVisible();
});

test('buy, receive the code, activate, download, open premium in the Studio', async ({ page, request }, info) => {
  const email = `e2e-${info.project.name}-${Date.now()}@example.com`;
  await page.goto('/checkout/?sku=SOCIAL');
  const form = page.locator('[data-checkout-form]');
  await expect(form).toBeVisible();
  await expect(page.locator('[data-test-mode]')).toBeVisible();
  await form.locator('input[name=email]').fill(email);
  await form.locator('input[name=acceptTerms]').check();
  await form.locator('input[name=immediateAccess]').check();
  await form.locator('[data-checkout-submit]').click();

  // simulated Mollie hosted page
  await expect(page).toHaveURL(/localhost:8787\/__mollie\/checkout\//);
  await expect(page.getByText('9.90 EUR')).toBeVisible();
  await page.locator('[data-test=pay]').click();

  // back on the shop: confirmation is verified server-side
  await expect(page).toHaveURL(/\/commande\/succes\/$/);
  await expect(page.locator('[data-order-title]')).toHaveText('Paiement confirmé');

  // activation with the e-mailed code (typed sloppily), wrong code first
  const code = await waitForCode(request, email);
  await page.goto('/activation/');
  await page.locator('#ac-email').fill(email);
  await page.locator('#ac-code').fill('FADE-0000-0000-0000-0000');
  await page.locator('[data-activation-submit]').click();
  await expect(page.locator('[data-activation-error]')).toContainText('ne correspond pas');
  await page.locator('#ac-code').fill(code.toLowerCase().replace(/-/g, ' '));
  await page.locator('[data-activation-submit]').click();
  await expect(page.locator('[data-view=success]')).toBeVisible();
  await expect(page).toHaveURL(/\/bibliotheque\/$/, { timeout: 10_000 });

  // library: pack + files; the code is not stored in the browser
  await expect(page.locator('.library-item h2').first()).toHaveText('Social Pack');
  await expect(page.locator('.library-download')).toHaveCount(2);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain(code.slice(5));

  // premium template opens in the Studio
  await page.goto('/studio/?t=soc-avis');
  await expect(page.locator('[data-locked]')).toBeHidden();
});

test('cancelled payment: nothing unlocked', async ({ page }) => {
  await page.goto('/checkout/?sku=SOCIAL');
  const form = page.locator('[data-checkout-form]');
  await form.locator('input[name=email]').fill(`cancel-${Date.now()}@example.com`);
  await form.locator('input[name=acceptTerms]').check();
  await form.locator('[data-checkout-submit]').click();
  await page.locator('[data-test=cancel]').click();
  await expect(page).toHaveURL(/\/commande\/annulee\/$/);
  await expect(page.locator('h1')).toHaveText('Paiement annulé');
});

test('activation page is usable and has no horizontal scroll', async ({ page }) => {
  await page.goto('/en/activation/');
  await expect(page.locator('h1')).toHaveText('Unlock your pack');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
