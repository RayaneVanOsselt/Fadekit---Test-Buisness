// Copies integrations/apps-script/Code.js to the macOS clipboard in UTF-8, then reads it back to prove the
// accents survived. A plain `pbcopy` in a terminal without a UTF-8 locale turns « é » into « √© ».
// Usage: npm run apps-script:copy
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const file = new URL('../integrations/apps-script/Code.js', import.meta.url);
const code = await readFile(file, 'utf8');
const env = { ...process.env, LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' };

if (process.platform !== 'darwin') {
  console.error('✗ This command uses the macOS clipboard (pbcopy). Open integrations/apps-script/Code.js and copy it by hand.');
  process.exit(1);
}
execFileSync('pbcopy', { input: code, env });
const back = execFileSync('pbpaste', { env, encoding: 'utf8' });
if (back !== code) {
  console.error('✗ The clipboard does not match Code.js. Open the file in an editor and copy it by hand.');
  process.exit(1);
}
const version = /var VERSION = (\d+);/.exec(code)?.[1];
console.log(`✓ Code.js (version ${version}, ${code.split('\n').length} lines) copied with its accents intact. Paste it into Code.gs.`);
