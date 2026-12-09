// Generates emails/*.html from the REAL Apps Script (integrations/apps-script/Code.js): the files show exactly
// what the owner and the visitors receive. Sample data is fictitious (example.com). Run: npm run emails:preview
import vm from 'node:vm';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('emails/', ROOT);
const CODE = await readFile(new URL('integrations/apps-script/Code.js', ROOT), 'utf8');
const DATE = new Date('2026-12-09T14:32:00+01:00');

/** Utilities.formatDate for the two patterns the script uses ("dd/MM/yyyy 'à' HH:mm" and the English one). */
function formatDate(d, tz, fmt) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('fr-BE', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  const word = fmt.includes("'at'") ? 'at' : 'à';
  return `${parts.day}/${parts.month}/${parts.year} ${word} ${parts.hour}:${parts.minute}`;
}

const ctx = {
  Date,
  JSON,
  Math,
  String,
  Number,
  Object,
  encodeURIComponent,
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
  Utilities: { formatDate },
};
vm.createContext(ctx);
vm.runInContext(CODE, ctx);

const visitor = {
  name: 'Sami',
  email: 'sami@example.com',
  salon: 'Barber Sami',
  phone: '0470 12 34 56',
  pack: 'PRO',
  origin: '/packs/',
  topic: 'Packs / lancement',
  topicEn: 'Packs / launch',
  message: 'Bonjour, je lance mon salon à Liège en janvier. Le pack Growth Pro convient-il pour annoncer l’ouverture et mes premiers créneaux ?',
  lang: 'fr',
  date: DATE,
  sheetUrl: 'https://docs.google.com/spreadsheets/d/EXEMPLE/edit',
};
const mails = {
  notification: ctx.contactMail_(visitor),
  'accuse-reception': ctx.ackMail_(visitor),
  'accuse-reception-en': ctx.ackMail_({ ...visitor, name: 'John', email: 'john@example.com', lang: 'en' }),
};

/** Forces the dark-mode rules on, for the side-by-side preview only. */
const dark = (html) => html.replace('@media (prefers-color-scheme: dark){', '@media all{');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

await mkdir(OUT, { recursive: true });
await writeFile(new URL('notification.html', OUT), mails.notification.html);
await writeFile(new URL('accuse-reception.html', OUT), mails['accuse-reception'].html);

const card = (title, m, mode) => `
  <section class="card">
    <h2>${esc(title)} <small>${mode === 'dark' ? 'mode sombre' : 'mode clair'}</small></h2>
    <p class="meta"><b>Objet :</b> ${esc(m.subject)}${m.replyTo ? `<br><b>Répondre à :</b> ${esc(m.replyTo)}` : ''}</p>
    <iframe title="${esc(title)}" srcdoc="${esc(mode === 'dark' ? dark(m.html) : m.html)}"></iframe>
    <details><summary>Version texte</summary><pre>${esc(m.body)}</pre></details>
  </section>`;

const page = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Aperçu des e-mails FADEKIT</title>
<style>
  body { margin: 0; font: 15px/1.5 system-ui, sans-serif; background: #e9e9e4; color: #101110; }
  header { padding: 24px; max-width: 1280px; margin: 0 auto; }
  h1 { margin: 0 0 6px; font-size: 22px; }
  header p { margin: 0; color: #55574f; }
  .bar { display: flex; gap: 8px; margin-top: 14px; }
  .bar button { font: inherit; padding: 8px 14px; border-radius: 999px; border: 1px solid #101110; background: #fff; cursor: pointer; }
  .bar button[aria-pressed='true'] { background: #101110; color: #d9fa63; }
  main { display: grid; gap: 20px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); padding: 0 24px 40px; max-width: 1280px; margin: 0 auto; }
  .card { background: #fff; border-radius: 14px; padding: 16px; }
  .card h2 { margin: 0 0 6px; font-size: 16px; }
  .card small { font-weight: 400; color: #6b6b6b; }
  .meta { margin: 0 0 10px; font-size: 13px; color: #55574f; overflow-wrap: anywhere; }
  iframe { width: 100%; height: 760px; border: 1px solid #ddd; border-radius: 8px; background: #fff; }
  body.mobile iframe { width: 375px; max-width: 100%; display: block; margin: 0 auto; }
  pre { white-space: pre-wrap; font-size: 12px; background: #f4f4f1; padding: 12px; border-radius: 8px; }
</style>
</head>
<body>
<header>
  <h1>Aperçu des e-mails FADEKIT</h1>
  <p>Généré par <code>npm run emails:preview</code> à partir du vrai script Apps Script (données fictives). Les e-mails réels utilisent les mêmes gabarits.</p>
  <div class="bar" role="group" aria-label="Largeur">
    <button type="button" aria-pressed="true" data-w="desktop">Ordinateur</button>
    <button type="button" aria-pressed="false" data-w="mobile">Mobile (375 px)</button>
  </div>
</header>
<main>
${card('Notification interne (pour vous)', mails.notification, 'light')}
${card('Notification interne (pour vous)', mails.notification, 'dark')}
${card('Accusé de réception — FR', mails['accuse-reception'], 'light')}
${card('Accusé de réception — FR', mails['accuse-reception'], 'dark')}
${card('Accusé de réception — EN', mails['accuse-reception-en'], 'light')}
</main>
<script>
  for (const b of document.querySelectorAll('[data-w]')) {
    b.addEventListener('click', () => {
      document.querySelectorAll('[data-w]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      document.body.classList.toggle('mobile', b.dataset.w === 'mobile');
    });
  }
</script>
</body>
</html>
`;
await writeFile(new URL('apercu.html', OUT), page);
console.log('✓ emails/notification.html, emails/accuse-reception.html, emails/apercu.html');
