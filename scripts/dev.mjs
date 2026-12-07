// Dev loop: build, serve dist/, rebuild on changes in src/, templates/, shared/.
import { watch } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';
import { startServer } from './serve.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await build();
startServer();

// Builds are serialised: a change during a build schedules exactly one more build.
let timer;
let running = false;
let again = false;
async function rebuild() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    await build({ quiet: false });
  } catch (e) {
    console.error('✗', e.message);
  } finally {
    running = false;
    if (again) {
      again = false;
      rebuild();
    }
  }
}
for (const dir of ['src', 'templates', 'shared']) {
  watch(path.join(root, dir), { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(rebuild, 150);
  });
}
console.log('… watching src/, templates/, shared/ (Ctrl+C to stop)');
