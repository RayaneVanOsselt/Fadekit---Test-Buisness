// Transactional e-mails (HTML + plain text), rendered server-side and sent by the Apps Script
// worker through the owner's Google account. Table layout + inline styles for e-mail clients.
// The licence e-mail doubles as the order confirmation on a durable medium (EU consumer law):
// it repeats the order details and the customer's choice about immediate access.

import { PRODUCTS } from '../../_shared/catalog.js';

const C = { bg: '#101110', surface: '#181A18', text: '#F5F4EE', muted: '#A4A7A1', accent: '#D9FA63', ink: '#101110', line: '#30332F' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const paths = {
  fr: { activation: 'activation/', terms: 'cgv/', license: 'licence/', withdrawal: 'retractation/', contact: 'contact/', privacy: 'confidentialite/' },
  en: { activation: 'en/activation/', terms: 'en/terms/', license: 'en/license/', withdrawal: 'en/withdrawal/', contact: 'en/contact/', privacy: 'en/privacy/' },
};

function money(cents, currency = 'EUR', lang = 'fr') {
  if (cents == null) return '';
  return new Intl.NumberFormat(lang === 'en' ? 'en-IE' : 'fr-BE', { style: 'currency', currency }).format(cents / 100);
}
function date(iso, lang = 'fr') {
  if (!iso) return '';
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'fr-BE', { dateStyle: 'long', timeZone: 'Europe/Brussels' }).format(new Date(iso));
}

function layout({ lang, preheader, body, footer }) {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>FADEKIT</title></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:Manrope,Helvetica,Arial,sans-serif;color:${C.text};">
<tr><td style="padding:0 0 28px;font-family:'Space Grotesk',Helvetica,Arial,sans-serif;font-weight:700;font-size:22px;letter-spacing:.02em;">FADEKIT<span style="display:inline-block;width:8px;height:8px;background:${C.accent};margin-left:4px;"></span></td></tr>
<tr><td style="background:${C.surface};border:1px solid ${C.line};border-radius:14px;padding:32px 28px;font-size:15px;line-height:1.6;">${body}</td></tr>
<tr><td style="padding:24px 4px 0;font-size:12px;line-height:1.6;color:${C.muted};">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

const button = (href, label) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;"><tr><td style="background:${C.accent};border-radius:999px;"><a href="${esc(href)}" style="display:inline-block;padding:14px 26px;font-weight:800;font-size:15px;color:${C.ink};text-decoration:none;">${esc(label)}</a></td></tr></table>`;

const row = (k, v) => (v ? `<tr><td style="padding:6px 0;color:${C.muted};font-size:13px;">${esc(k)}</td><td style="padding:6px 0;text-align:right;font-size:13px;">${esc(v)}</td></tr>` : '');

function legalFooter(env, lang, site) {
  const p = paths[lang];
  const seller = env.FK_SELLER_LINE || (lang === 'en' ? '[Seller identity to complete]' : '[Identité du vendeur à compléter]');
  const l = (href, t) => `<a href="${esc(site + href)}" style="color:${C.muted};">${esc(t)}</a>`;
  return lang === 'en'
    ? `${esc(seller)}<br>${l(p.terms, 'Terms of sale')} · ${l(p.license, 'Licence')} · ${l(p.withdrawal, 'Withdrawal')} · ${l(p.privacy, 'Privacy')} · ${l(p.contact, 'Contact')}<br>This is a transactional e-mail about your purchase. Never share your activation code.`
    : `${esc(seller)}<br>${l(p.terms, 'CGV')} · ${l(p.license, 'Licence')} · ${l(p.withdrawal, 'Rétractation')} · ${l(p.privacy, 'Confidentialité')} · ${l(p.contact, 'Contact')}<br>E-mail transactionnel lié à ton achat. Ne partage jamais ton code d’activation.`;
}

/** "Ton pack FADEKIT est prêt !" — the activation code e-mail. */
export function licenseEmail({ env, payload: d, code }) {
  const lang = d.lang === 'en' ? 'en' : 'fr';
  const site = env.SITE_URL.replace(/\/?$/, '/');
  const pack = PRODUCTS[d.sku]?.name ?? d.sku;
  const url = `${site}${paths[lang].activation}`;
  const deferred = d.access_from && new Date(d.access_from) > new Date(Date.now() + 60_000);
  const T =
    lang === 'en'
      ? {
          subject: d.resend ? 'Your new FADEKIT activation code' : 'Your FADEKIT pack is ready!',
          hi: 'Hi,',
          thanks: d.gift ? 'You have received a FADEKIT pack. Welcome!' : 'Thanks for your purchase and welcome to FADEKIT.',
          ready: deferred ? `Your pack will open on ${date(d.access_from, lang)}, at the end of the withdrawal period, as you chose at checkout.` : 'Your pack is now available.',
          resend: 'This code replaces the previous one, which no longer works.',
          codeL: 'Your activation code',
          packL: 'Your pack',
          how: 'To access your resources, click the button below and enter your code.',
          cta: 'ACTIVATE MY PACK',
          order: 'Order details',
          ref: 'Order number',
          date: 'Date',
          amount: 'Amount paid',
          vat: env.FK_VAT_NOTE || 'VAT information to be completed',
          imm: d.immediate_access ? 'You asked for immediate access to the digital content and acknowledged that you lose your right of withdrawal once access begins.' : 'You did not ask for immediate access: you can withdraw within 14 days of the purchase.',
          sign: 'Clean cuts. An even cleaner image.<br>The FADEKIT team',
          keep: 'Keep this e-mail: it is your order confirmation.',
        }
      : {
          subject: d.resend ? 'Ton nouveau code d’activation FADEKIT' : 'Ton pack FADEKIT est prêt !',
          hi: 'Salut,',
          thanks: d.gift ? 'Tu as reçu un pack FADEKIT. Bienvenue !' : 'Merci pour ton achat et bienvenue chez FADEKIT.',
          ready: deferred ? `Ton pack s’ouvrira le ${date(d.access_from, lang)}, à la fin du délai de rétractation, comme tu l’as choisi lors de la commande.` : 'Ton pack est maintenant disponible.',
          resend: 'Ce code remplace le précédent, qui ne fonctionne plus.',
          codeL: 'Ton code d’activation',
          packL: 'Ton pack',
          how: 'Pour accéder à tes ressources, clique sur le bouton ci-dessous et saisis ton code.',
          cta: 'ACTIVER MON PACK',
          order: 'Détails de la commande',
          ref: 'Numéro de commande',
          date: 'Date',
          amount: 'Montant payé',
          vat: env.FK_VAT_NOTE || 'Mention TVA à compléter',
          imm: d.immediate_access ? 'Tu as demandé l’accès immédiat au contenu numérique et reconnu perdre ton droit de rétractation dès le début de l’accès.' : 'Tu n’as pas demandé l’accès immédiat : tu peux te rétracter dans les 14 jours suivant l’achat.',
          sign: 'Des coupes propres. Une image encore plus propre.<br>L’équipe FADEKIT.',
          keep: 'Conserve cet e-mail : il vaut confirmation de commande.',
        };

  const orderTable = d.order_ref
    ? `<p style="margin:28px 0 6px;font-weight:800;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:${C.muted};">${T.order}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${C.line};">${row(T.ref, d.order_ref)}${row(T.date, date(d.paid_at, lang))}${row(T.packL, pack)}${row(T.amount, money(d.amount_cents, d.currency, lang))}${d.company ? row(lang === 'en' ? 'Company' : 'Entreprise', d.company) : ''}</table>
<p style="margin:10px 0 0;font-size:12px;color:${C.muted};">${esc(T.vat)}<br>${esc(T.imm)}<br>${lang === 'en' ? 'Terms version' : 'Version des CGV'} : ${esc(d.terms_version ?? '')}</p>`
    : '';

  const body = `<p style="margin:0 0 14px;">${T.hi}</p>
<p style="margin:0 0 14px;">${esc(T.thanks)}<br>${esc(T.ready)}</p>
${d.resend ? `<p style="margin:0 0 14px;color:${C.muted};">${esc(T.resend)}</p>` : ''}
<p style="margin:22px 0 6px;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:${C.muted};">${T.codeL}</p>
<p style="margin:0;padding:16px 18px;background:${C.bg};border:1px dashed ${C.accent};border-radius:10px;font-family:'Space Grotesk',Menlo,Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:.06em;color:${C.accent};text-align:center;">${esc(code)}</p>
<p style="margin:14px 0 0;">${T.packL} : <strong>${esc(pack)}</strong></p>
<p style="margin:14px 0 0;">${esc(T.how)}</p>
${button(url, T.cta)}
${orderTable}
<p style="margin:28px 0 0;">${T.sign}</p>`;

  const text = [
    T.hi,
    '',
    T.thanks,
    T.ready,
    d.resend ? T.resend : '',
    '',
    `${T.codeL} : ${code}`,
    `${T.packL} : ${pack}`,
    '',
    T.how,
    `${T.cta} : ${url}`,
    '',
    d.order_ref ? `${T.ref} : ${d.order_ref}\n${T.date} : ${date(d.paid_at, lang)}\n${T.amount} : ${money(d.amount_cents, d.currency, lang)}\n${T.vat}\n${T.imm}` : '',
    '',
    T.sign.replace('<br>', '\n'),
    '',
    T.keep,
    env.FK_SELLER_LINE ?? '',
  ]
    .filter((x) => x !== null)
    .join('\n');

  return { subject: T.subject, html: layout({ lang, preheader: `${T.codeL} · ${pack}`, body, footer: `${T.keep}<br>${legalFooter(env, lang, site)}` }), text };
}

export function recoveryEmail({ env, payload: d, token }) {
  const lang = d.lang === 'en' ? 'en' : 'fr';
  const site = env.SITE_URL.replace(/\/?$/, '/');
  const url = `${site}${paths[lang].activation}#r=${token}`;
  const T =
    lang === 'en'
      ? { subject: 'Your FADEKIT access link', p1: 'Someone (hopefully you) asked to access your FADEKIT library on a new device.', p2: `This link works once and expires in ${d.ttl_minutes} minutes.`, cta: 'OPEN MY LIBRARY', p3: 'If you did not ask for this, ignore this e-mail: nothing changes.' }
      : { subject: 'Ton lien d’accès FADEKIT', p1: 'Quelqu’un (toi, normalement) a demandé à ouvrir ta bibliothèque FADEKIT sur un nouvel appareil.', p2: `Ce lien fonctionne une seule fois et expire dans ${d.ttl_minutes} minutes.`, cta: 'OUVRIR MA BIBLIOTHÈQUE', p3: 'Si tu n’es pas à l’origine de cette demande, ignore cet e-mail : rien ne change.' };
  const body = `<p style="margin:0 0 14px;">${esc(T.p1)}</p><p style="margin:0 0 14px;">${esc(T.p2)}</p>${button(url, T.cta)}<p style="margin:18px 0 0;color:${C.muted};font-size:13px;">${esc(T.p3)}</p>`;
  return { subject: T.subject, html: layout({ lang, preheader: T.subject, body, footer: legalFooter(env, lang, site) }), text: `${T.p1}\n${T.p2}\n\n${T.cta} : ${url}\n\n${T.p3}` };
}

export function withdrawalAckEmail({ env, payload: d }) {
  const lang = d.lang === 'en' ? 'en' : 'fr';
  const site = env.SITE_URL.replace(/\/?$/, '/');
  const when = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'fr-BE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Brussels' }).format(new Date(d.received_at));
  const T =
    lang === 'en'
      ? { subject: `Withdrawal request received — ${d.order_ref}`, p: `We received your withdrawal request for order ${d.order_ref} on ${when}. If it is valid, you will be refunded with the same payment method within 14 days at the latest.` }
      : { subject: `Demande de rétractation reçue — ${d.order_ref}`, p: `Nous avons bien reçu ta demande de rétractation pour la commande ${d.order_ref} le ${when}. Si elle est valable, tu seras remboursé par le même moyen de paiement au plus tard dans les 14 jours.` };
  return { subject: T.subject, html: layout({ lang, preheader: T.subject, body: `<p style="margin:0;">${esc(T.p)}</p>`, footer: legalFooter(env, lang, site) }), text: T.p };
}

/** Internal notification to the owner (contact form / withdrawal). */
export function ownerEmail({ topic, payload: d }) {
  const subject = `[FADEKIT] ${topic === 'withdrawal' ? 'Rétractation' : 'Contact'}${d.order_ref ? ` — ${d.order_ref}` : ''}`;
  const text = `Type : ${topic}\nDe : ${d.name ?? ''} <${d.reply_to}>\nCommande : ${d.order_ref ?? '-'}\nSujet : ${d.topic ?? '-'}\nReçu : ${d.created_at}\n\n${d.body ?? ''}`;
  return { subject, html: `<pre style="font-family:Menlo,Consolas,monospace;white-space:pre-wrap">${esc(text)}</pre>`, text };
}
