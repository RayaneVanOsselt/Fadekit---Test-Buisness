// Shared headless-browser launcher for build-time rendering (brand PNGs, previews, PDFs).
// Uses the locally installed Google Chrome when available (no browser download needed),
// otherwise Playwright's bundled Chromium (CI installs it with `npx playwright install chromium`).
import { chromium } from '@playwright/test';

export async function launchBrowser() {
  const preferred = process.env.FADEKIT_BROWSER_CHANNEL ?? (process.env.CI ? '' : 'chrome');
  if (preferred) {
    try {
      return await chromium.launch({ channel: preferred });
    } catch {
      // fall through to bundled Chromium
    }
  }
  return chromium.launch();
}
