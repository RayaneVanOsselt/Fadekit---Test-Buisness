// End-to-end tests on the real built site (served like GitHub Pages). The Apps Script endpoint is a
// fake URL intercepted by the tests (tests/e2e/site.spec.mjs). No account, no network.
import { defineConfig, devices } from '@playwright/test';

const SITE = 'http://localhost:4173';
const FORMS = 'https://script.google.com/macros/s/E2E_FAKE_DEPLOYMENT_ID/exec';
const channel = process.env.CI ? undefined : (process.env.FADEKIT_BROWSER_CHANNEL ?? 'chrome');

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: SITE, trace: 'retain-on-failure', channel },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel } },
  ],
  webServer: [{ command: 'node scripts/build.mjs && node scripts/serve.mjs', url: SITE, env: { PORT: '4173', FADEKIT_FORMS_URL: FORMS, SITE_URL: SITE }, reuseExistingServer: false, timeout: 60_000 }],
});
