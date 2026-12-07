// End-to-end tests: real site (built with the API URL) + local simulated backend (scripts/local-api.mjs:
// real API handler and SQL schema, simulated Mollie checkout and e-mail inbox). No account, no network.
import { defineConfig, devices } from '@playwright/test';

const API = 'http://localhost:8787/functions/v1/api';
const SITE = 'http://localhost:4173';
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
  webServer: [
    { command: 'node scripts/local-api.mjs', url: 'http://localhost:8787/', env: { PORT: '8787', SITE_URL: `${SITE}/` }, reuseExistingServer: false, timeout: 60_000 },
    { command: 'node scripts/build.mjs && node scripts/serve.mjs', url: SITE, env: { PORT: '4173', FADEKIT_API_URL: API, SITE_URL: SITE }, reuseExistingServer: false, timeout: 60_000 },
  ],
});
