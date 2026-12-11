/**
 * FADEKIT — Pilotage (Google Apps Script lié à la Google Sheet « FADEKIT — Pilotage »).
 *
 * Rôle : petit « backend » gratuit du site statique (GitHub Pages), qui tourne sur les serveurs Google
 * (ordinateur éteint) :
 *   1. reçoit les formulaires du site — « Nous contacter » et « Préviens-moi au lancement » ;
 *   2. les écrit dans cette feuille (onglets Messages et Liste d’attente) ;
 *   3. t’envoie un e-mail pour chaque message de contact (bouton « Répondre » = l’adresse du visiteur)
 *      et pour chaque inscription (désactivable : propriété NOTIFY_WAITLIST = false) ;
 *   4. confirme au visiteur que sa demande de contact est bien reçue (désactivable : SEND_ACK = false).
 *   Si un e-mail ne peut pas partir (quota, autorisation…), le message reste enregistré et l’onglet Erreurs le signale.
 *
 * Copie : utilise `npm run apps-script:copy` (copie en UTF-8). Un copier-coller mal encodé abîme les accents
 * (« Données » devient « Donn√©es ») ; l’URL …/exec l’indique alors (encoding: "broken") et le menu
 * FADEKIT › Installer / vérifier répare la feuille une fois le bon code collé.
 *
 * Installation : docs/OWNER_SETUP.md. En bref : coller ce fichier + appsscript.json, propriété OWNER_EMAIL,
 * exécuter setup(), puis Déployer › Nouveau déploiement › Application Web (Exécuter en tant que : moi ;
 * Accès : tout le monde). L’URL …/exec obtenue est publique par nature : ce n’est pas un secret.
 *
 * Sécurité : champ piège anti-robots, validation stricte, limites d’envoi (CacheService), protection contre
 * l’injection de formules dans la feuille. L’accusé de réception a un contenu fixe (il ne recopie jamais le message)
 * et part au plus une fois par adresse et par 6 h : le formulaire ne peut pas servir de relais de spam.
 */

var VERSION = 6;

/** Faux si ce fichier a été collé avec un mauvais encodage : 'é' n’est alors plus le caractère U+00E9. */
var ENCODING_OK = 'é' === '\u00e9';
var TIME_ZONE = 'Europe/Brussels';
/** Adresse publique du site, pour les liens et le logo des e-mails (propriété SITE_URL pour la remplacer). */
var DEFAULT_SITE_URL = 'https://rayanevanosselt.github.io/Fadekit---Test-Buisness';

var SHEETS = {
  dashboard: 'Tableau de bord',
  messages: 'Messages',
  waitlist: 'Liste d’attente',
  errors: 'Erreurs',
};

var HEADERS = {
  messages: ['Date', 'Prénom', 'E-mail', 'Sujet', 'Message', 'Langue', 'Statut', 'Salon', 'Téléphone', 'Pack', 'Page d’origine'],
  waitlist: ['Date', 'E-mail', 'Pack', 'Langue', 'Consentement', 'Statut'],
  errors: ['Date', 'Origine', 'Erreur'],
};

var TOPICS = { question: 'Question sur le Studio', packs: 'Packs / lancement', data: 'Données personnelles (RGPD)', other: 'Autre' };
var TOPICS_EN = { question: 'Question about the Studio', packs: 'Packs / launch', data: 'Personal data (GDPR)', other: 'Other' };
/** Champ « Pack souhaité » du formulaire de contact (mêmes clés que contact.packs dans src/i18n). */
var CONTACT_PACKS = { NONE: '', SOCIAL: 'Social Pack', PRO: 'Growth Pro', ELITE: 'Elite Custom', CUSTOM: 'Sur mesure', ADVICE: 'Conseil demandé' };
var PACK_COLORS = { SOCIAL: '#5CC8F0', PRO: '#D9FA63', ELITE: '#FF5E5B', CUSTOM: '#E4E6DF', ADVICE: '#E4E6DF' };
var PACKS = { SOCIAL: 'SOCIAL', PRO: 'PRO', ELITE: 'ELITE', ANY: 'TOUS' };
var PACK_NAMES = { SOCIAL: 'Social Pack', PRO: 'Growth Pro', ELITE: 'Elite Custom', TOUS: 'tous les packs' };

var LIMITS = {
  bodyChars: 8000,
  perEmail: 3, // envois par adresse et par fenêtre
  global: 40, // envois tous visiteurs confondus par fenêtre (protège le quota Gmail)
  windowSeconds: 600,
  mailReserve: 10, // e-mails gardés en réserve sur le quota du jour
};

var PHONE_RE = /^\+?[0-9 ().-]{6,24}$/;
var EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[A-Za-z]{2,}$/;

/* ============================================================== entrées Web App */

/** Vérification rapide : ouvrir l’URL …/exec dans le navigateur affiche {"ok":true,…}. */
function doGet() {
  return json_({ ok: true, service: 'fadekit-forms', version: VERSION, encoding: ENCODING_OK ? 'ok' : 'broken' });
}

/** Reçu du site : POST text/plain contenant du JSON (requête « simple », sans pré-vérification CORS). */
function doPost(e) {
  var data;
  try {
    var raw = (e && e.postData && e.postData.contents) || '';
    if (!raw || raw.length > LIMITS.bodyChars) return json_({ ok: false, error: 'bad_request' });
    data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return json_({ ok: false, error: 'bad_request' });
  } catch (_err) {
    return json_({ ok: false, error: 'bad_request' });
  }

  // Champ piège invisible : un humain le laisse vide. On répond « ok » sans rien enregistrer.
  if (str_(data.website, 200)) return json_({ ok: true });
  // Délai minimum : un formulaire rempli en moins de 2 s ne vient pas d’un humain (même réponse, rien n’est gardé).
  if (typeof data.elapsed === 'number' && data.elapsed >= 0 && data.elapsed < 2000) return json_({ ok: true });

  var kind = data.kind === 'waitlist' ? 'waitlist' : data.kind === 'contact' ? 'contact' : '';
  if (!kind) return json_({ ok: false, error: 'bad_request' });

  var email = str_(data.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) return json_({ ok: false, error: 'email' });
  if (data.consent !== true) return json_({ ok: false, error: 'consent' });
  var lang = data.lang === 'en' ? 'en' : 'fr';

  if (!allow_(kind, email)) return json_({ ok: false, error: 'rate' });

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var ss = SpreadsheetApp.getActive();
    if (kind === 'contact') return json_(saveContact_(ss, data, email, lang));
    return json_(saveWaitlist_(ss, data, email, lang));
  } catch (err) {
    logError_(kind, err);
    return json_({ ok: false, error: 'server' });
  } finally {
    try {
      lock.releaseLock();
    } catch (_e) {
      /* verrou non obtenu */
    }
  }
}

/* ============================================================== traitements */

function saveContact_(ss, data, email, lang) {
  var name = str_(data.name, 80).replace(/\s+/g, ' ');
  var message = str_(data.message, 3000);
  var salon = str_(data.salon, 80).replace(/\s+/g, ' ');
  var phone = str_(data.phone, 24);
  if (!name) return { ok: false, error: 'name' };
  if (message.length < 10) return { ok: false, error: 'message' };
  if (phone && !PHONE_RE.test(phone)) return { ok: false, error: 'phone' };
  var topicKey = Object.prototype.hasOwnProperty.call(TOPICS, data.topic) ? data.topic : 'other';
  var pack = Object.prototype.hasOwnProperty.call(CONTACT_PACKS, data.pack) ? data.pack : 'NONE';
  var origin = /^\/[A-Za-z0-9\-._~/]{0,119}$/.test(String(data.origin || '')) ? data.origin : '';
  var now = new Date();

  sheet_(ss, 'messages').appendRow([now, cell_(name), cell_(email), TOPICS[topicKey], cell_(message), lang, 'nouveau', cell_(salon), cell_(phone), CONTACT_PACKS[pack], origin]);

  var m = { name: name, email: email, salon: salon, phone: phone, pack: pack, origin: origin, topic: TOPICS[topicKey], topicEn: TOPICS_EN[topicKey], message: message, lang: lang, date: now, sheetUrl: sheetUrl_(ss) };
  notifyOwner_('contact', contactMail_(m));
  sendAck_(m);
  return { ok: true };
}

function saveWaitlist_(ss, data, email, lang) {
  var pack = Object.prototype.hasOwnProperty.call(PACKS, data.pack) ? PACKS[data.pack] : PACKS.ANY;
  var sh = sheet_(ss, 'waitlist');
  var last = sh.getLastRow();
  if (last > 1) {
    var rows = sh.getRange(2, 2, last - 1, 2).getValues(); // colonnes E-mail, Pack
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).toLowerCase() === email && rows[i][1] === pack) return { ok: true, already: true };
    }
  }
  var now = new Date();
  sh.appendRow([now, cell_(email), pack, lang, 'oui — formulaire du site', 'inscrit']);
  if (!isOff_('NOTIFY_WAITLIST')) {
    notifyOwner_('waitlist', waitlistMail_({ email: email, pack: pack, lang: lang, date: now, total: sh.getLastRow() - 1, sheetUrl: sheetUrl_(ss) }));
  }
  return { ok: true };
}

/* ============================================================== e-mails */

/** Envoie l’e-mail au propriétaire. Un échec n’annule jamais l’enregistrement : il est noté dans l’onglet Erreurs. */
function notifyOwner_(origin, mail) {
  var owner = ownerEmail_();
  if (!owner) {
    logError_(origin, 'E-mail non envoyé : propriété OWNER_EMAIL manquante (le message est bien dans la feuille).');
    return false;
  }
  if (MailApp.getRemainingDailyQuota() <= LIMITS.mailReserve) {
    logError_(origin, 'E-mail non envoyé : quota Gmail du jour presque épuisé (le message est bien dans la feuille).');
    return false;
  }
  try {
    sendMail_(owner, mail);
    return true;
  } catch (err) {
    logError_(origin, 'E-mail non envoyé (le message est bien dans la feuille) : ' + ((err && err.message) || err));
    return false;
  }
}

/**
 * Accusé de réception au visiteur (formulaire de contact uniquement). Contenu fixe : il ne recopie jamais le message
 * du visiteur, pour que le formulaire ne puisse pas servir à envoyer du spam à des inconnus. Une fois par adresse et
 * par 6 h au plus, jamais sur la réserve du quota, désactivable avec la propriété SEND_ACK = false.
 */
function sendAck_(m) {
  var owner = ownerEmail_();
  if (!owner || isOff_('SEND_ACK')) return false;
  if (MailApp.getRemainingDailyQuota() <= LIMITS.mailReserve + 5) return false;
  var cache = CacheService.getScriptCache();
  var key = 'ack:' + hash_(m.email);
  if (cache.get(key)) return false;
  try {
    var mail = ackMail_(m);
    MailApp.sendEmail({ to: m.email, replyTo: owner, name: 'FADEKIT', subject: mail.subject, body: mail.body, htmlBody: mail.html });
    cache.put(key, '1', 21600);
    return true;
  } catch (err) {
    logError_('accusé', 'Accusé de réception non envoyé : ' + ((err && err.message) || err));
    return false;
  }
}

function sendMail_(to, mail) {
  MailApp.sendEmail({ to: to, replyTo: mail.replyTo, name: 'FADEKIT — site', subject: mail.subject, body: mail.body, htmlBody: mail.html });
}

/** E-mail « nouvelle demande » pour le propriétaire (tutoiement : c’est un e-mail interne). */
function contactMail_(m) {
  var en = m.lang === 'en';
  var packName = CONTACT_PACKS[m.pack] || '';
  var langLabel = en ? 'anglais (EN) — réponds en anglais' : 'français (FR)';
  var date = dateFr_(m.date);
  var reply = mailto_(m.email, en ? 'Re: your message to FADEKIT' : 'Re: votre message à FADEKIT', (en ? 'Hello ' : 'Bonjour ') + m.name + ',\n\n');
  var digits = phoneDigits_(m.phone);
  var rows = [
    ['Prénom', m.name],
    ['E-mail', m.email],
  ];
  if (m.phone) rows.push(['Téléphone', m.phone]);
  if (m.salon) rows.push(['Salon', m.salon]);
  if (packName) rows.push(['Pack', packName]);
  rows.push(['Sujet', m.topic], ['Langue', langLabel]);
  if (m.origin) rows.push(['Page d’origine', m.origin]);
  rows.push(['Reçu le', date]);

  var body = ['Nouvelle demande depuis le formulaire de contact du site.', ''].concat(
    rows.map(function (r) {
      return r[0] + ' : ' + r[1];
    }),
    ['', m.message, '', '—', 'Pour répondre : clique sur « Répondre » ; ta réponse part directement à ' + m.email + '.', 'Enregistré dans la feuille « FADEKIT — Pilotage », onglet Messages' + (m.sheetUrl ? ' : ' + m.sheetUrl : '.'), 'Après ta réponse, passe son statut à « traité ».'],
  );
  var buttons = [button_(reply, 'Répondre à ' + m.name, 'dark')];
  if (digits) {
    buttons.push(button_('tel:+' + digits, 'Appeler', 'light'));
    buttons.push(button_('https://wa.me/' + digits, 'WhatsApp', 'light'));
  }
  var content =
    kicker_('Nouvelle demande') +
    (packName ? badge_(packName, PACK_COLORS[m.pack] || '#D9FA63') : '') +
    h1_(m.topic) +
    table_(rows) +
    quote_(m.message) +
    buttonRow_(buttons) +
    note_('Tu peux aussi cliquer sur « Répondre » dans ta messagerie : la réponse part directement à ' + m.email + '. Après ta réponse, passe son statut à « traité » dans l’onglet Messages.', m.sheetUrl ? ['Ouvrir la feuille FADEKIT — Pilotage', m.sheetUrl] : null);
  var subject = packName ? '[FADEKIT] Nouvelle demande · ' + packName + ' · ' + m.name : '[FADEKIT] Nouveau message de ' + m.name + ' — ' + m.topic;
  return { subject: subject, body: nb_(body.join('\n')), html: layout_({ lang: 'fr', preheader: (packName ? packName + ' · ' : '') + m.name + ' : ' + m.message.slice(0, 90), content: content }), replyTo: m.email };
}

/** Accusé de réception pour le visiteur, dans sa langue (vouvoiement). */
function ackMail_(m) {
  var en = m.lang === 'en';
  var site = siteUrl_();
  var packName = CONTACT_PACKS[m.pack] || '';
  var delay = prop_('REPLY_DELAY'); // ex. « sous 48 h ouvrables » ; vide = aucun délai promis
  var T = en
    ? {
        subject: 'We have received your request · FADEKIT',
        pre: 'Thank you for your message. Here is what happens next.',
        hello: 'Hello ' + m.name + ',',
        intro: 'Thank you for contacting FADEKIT. Your request has arrived and will be read personally.',
        recap: [['Subject', m.topicEn], ['Pack', packName], ['Sent on', dateEn_(m.date)]],
        next: 'What happens next?',
        steps: [
          ['We read your request', 'Every message is read by a person, never by a bot.'],
          ['We reply by e-mail', delay ? 'A personal reply ' + delay + ', to this address.' : 'A personal reply, to this address.'],
          ['You decide what comes next', 'Advice, a custom quote or a launch alert: no commitment.'],
        ],
        studio: 'Open the free Studio',
        packs: 'See the packs',
        sign: 'The FADEKIT team',
        why: 'You are receiving this e-mail because you sent a request through the contact form on the FADEKIT website. If it was not you, simply ignore it.',
        privacy: 'Privacy policy',
        privacyUrl: site + '/en/privacy/',
        studioUrl: site + '/en/studio/',
        packsUrl: site + '/en/packs/',
      }
    : {
        subject: 'Votre demande a bien été reçue · FADEKIT',
        pre: 'Merci pour votre message. Voici la suite.',
        hello: 'Bonjour ' + m.name + ',',
        intro: 'Merci d’avoir contacté FADEKIT. Votre demande est bien arrivée et sera lue personnellement.',
        recap: [['Sujet', m.topic], ['Pack', packName], ['Envoyée le', dateFr_(m.date)]],
        next: 'Et maintenant ?',
        steps: [
          ['Nous lisons votre demande', 'Chaque message est lu personnellement, jamais par un robot.'],
          ['Nous vous répondons par e-mail', delay ? 'Une réponse personnelle ' + delay + ', à cette adresse.' : 'Une réponse personnelle, à cette adresse.'],
          ['Vous décidez de la suite', 'Conseil, devis sur mesure ou alerte au lancement : sans engagement.'],
        ],
        studio: 'Ouvrir le Studio gratuit',
        packs: 'Voir les packs',
        sign: 'L’équipe FADEKIT',
        why: 'Vous recevez cet e-mail parce que vous avez envoyé une demande via le formulaire de contact du site FADEKIT. Si ce n’est pas vous, ignorez-le simplement.',
        privacy: 'Politique de confidentialité',
        privacyUrl: site + '/confidentialite/',
        studioUrl: site + '/studio/',
        packsUrl: site + '/packs/',
      };
  var recap = T.recap.filter(function (r) {
    return r[1];
  });
  var signature = [prop_('SIGNATURE_NAME') || T.sign, prop_('SIGNATURE_PHONE'), site.replace(/^https?:\/\//, ''), prop_('INSTAGRAM_URL')].filter(Boolean);
  var content =
    h1_(T.hello) +
    p_(T.intro) +
    table_(recap) +
    h2_(T.next) +
    steps_(T.steps) +
    buttonRow_([button_(T.studioUrl, T.studio, 'dark'), button_(T.packsUrl, T.packs, 'light')]) +
    signature_(signature) +
    note_(T.why, [T.privacy, T.privacyUrl]);
  var body = [T.hello, '', T.intro, ''].concat(
    recap.map(function (r) {
      return r[0] + ' : ' + r[1];
    }),
    ['', T.next],
    T.steps.map(function (s, i) {
      return i + 1 + '. ' + s[0] + ' — ' + s[1];
    }),
    ['', T.studio + ' : ' + T.studioUrl, T.packs + ' : ' + T.packsUrl, '', signature.join('\n'), '', '—', T.why, T.privacy + ' : ' + T.privacyUrl],
  );
  return { subject: T.subject, body: en ? body.join('\n') : nb_(body.join('\n')), html: layout_({ lang: en ? 'en' : 'fr', preheader: T.pre, content: content }) };
}

/** E-mail « nouvelle inscription » à la liste « Préviens-moi au lancement » (propriétaire). */
function waitlistMail_(m) {
  var packName = PACK_NAMES[m.pack] || m.pack;
  var langLabel = m.lang === 'en' ? 'anglais (EN)' : 'français (FR)';
  var date = dateFr_(m.date);
  var rows = [
    ['E-mail', m.email],
    ['Pack', packName],
    ['Langue', langLabel],
    ['Inscrit le', date],
    ['Inscrits au total', String(m.total)],
  ];
  var body = [m.email + ' veut être prévenu(e) du lancement.', ''].concat(
    rows.slice(1).map(function (r) {
      return r[0] + ' : ' + r[1];
    }),
    ['', '—', 'Liste complète : feuille « FADEKIT — Pilotage », onglet Liste d’attente' + (m.sheetUrl ? ' : ' + m.sheetUrl : '.'), 'Pour ne plus recevoir ces e-mails : propriété du script NOTIFY_WAITLIST = false.'],
  );
  var content = kicker_('Liste « Préviens-moi au lancement »') + h1_('Nouvelle inscription — ' + packName) + table_(rows) + note_('Pour ne plus recevoir ces e-mails : propriété du script NOTIFY_WAITLIST = false.', m.sheetUrl ? ['Ouvrir la feuille FADEKIT — Pilotage', m.sheetUrl] : null);
  return { subject: '[FADEKIT] Nouvelle inscription — ' + packName + ' (' + m.total + ' au total)', body: nb_(body.join('\n')), html: layout_({ lang: 'fr', preheader: m.email + ' · ' + packName, content: content }), replyTo: m.email };
}

/* ----- mise en page des e-mails : tableaux, styles en ligne, 600 px max, aucun script ni CSS externe ----- */

var FONT = 'font-family:Arial,Helvetica,sans-serif;';
/** Mode sombre (Apple Mail, Outlook, certaines applis) : les styles en ligne restent la base, ceci ne fait qu’ajuster. */
var DARK_CSS =
  ':root{color-scheme:light dark;supported-color-schemes:light dark}' +
  '@media (prefers-color-scheme: dark){' +
  '.fk-page{background:#0b0c0b!important}.fk-card{background:#171917!important}' +
  '.fk-text,.fk-text h1,.fk-text h2,.fk-text strong,.fk-text td{color:#f2f2ee!important}' +
  '.fk-text .fk-muted{color:#a9aba3!important}.fk-quote{background:#222522!important}' +
  '.fk-note{border-top-color:#2c2f2c!important}.fk-note a{color:#D9FA63!important}' +
  'a.fk-btn-light{background:#171917!important;color:#f2f2ee!important;border-color:#f2f2ee!important}' +
  'a.fk-btn-dark,.fk-step{background:#D9FA63!important;color:#101110!important;border-color:#D9FA63!important}}';

function layout_(o) {
  var site = siteUrl_();
  return (
    '<!DOCTYPE html><html lang="' + o.lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>FADEKIT</title>' +
    '<style>' + DARK_CSS + '</style></head>' +
    '<body class="fk-page" style="margin:0;padding:0;background:#f2f2ee;">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">' + esc_(o.preheader) + '&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>' +
    '<table class="fk-page" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f2f2ee;"><tr><td align="center" style="padding:24px 12px;">' +
    '<table class="fk-card" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;">' +
    // En-tête sombre : le logo reste lisible en mode clair comme en mode sombre.
    '<tr><td style="background:#101110;padding:18px 28px;">' +
    '<a href="' + esc_(site + '/') + '" style="text-decoration:none;"><img src="' + esc_(site + '/assets/img/brand/icon-192.png') + '" width="36" height="36" alt="FADEKIT" style="display:inline-block;vertical-align:middle;border:0;border-radius:8px;">' +
    '<span style="' + FONT + 'display:inline-block;vertical-align:middle;margin-left:10px;color:#f5f4ee;font-size:16px;font-weight:bold;letter-spacing:.12em;">FADEKIT</span></a></td></tr>' +
    '<tr><td class="fk-text" style="padding:28px 28px 8px;' + FONT + 'font-size:15px;line-height:1.55;color:#101110;">' + o.content + '</td></tr>' +
    '</table></td></tr></table></body></html>'
  );
}

/** Typographie française : espace insécable avant : ; ! ? » et après « (textes de l’e-mail, pas les saisies). */
function nb_(s) {
  return String(s).replace(/ ([:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
}

function kicker_(text) {
  return '<p class="fk-muted" style="margin:0 0 6px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b6b6b;">' + esc_(nb_(text)) + '</p>';
}

function badge_(text, color) {
  return '<p style="margin:0 0 10px;"><span style="display:inline-block;padding:4px 12px;border-radius:999px;background:' + color + ';color:#101110;font-size:12px;font-weight:bold;">' + esc_(text) + '</span></p>';
}

function h1_(text) {
  return '<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#101110;">' + esc_(nb_(text)) + '</h1>';
}

function h2_(text) {
  return '<h2 style="margin:24px 0 12px;font-size:17px;line-height:1.3;color:#101110;">' + esc_(nb_(text)) + '</h2>';
}

function p_(text) {
  return '<p style="margin:0 0 16px;">' + esc_(nb_(text)) + '</p>';
}

function table_(rows) {
  return (
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:0 0 18px;width:100%;">' +
    rows
      .map(function (r) {
        return '<tr><td class="fk-muted" style="padding:5px 14px 5px 0;color:#6b6b6b;white-space:nowrap;vertical-align:top;width:1%;">' + esc_(r[0]) + '</td><td style="padding:5px 0;word-break:break-word;overflow-wrap:anywhere;">' + esc_(r[1]) + '</td></tr>';
      })
      .join('') +
    '</table>'
  );
}

function quote_(text) {
  return '<div class="fk-quote" style="background:#f4f4f1;border-left:4px solid #D9FA63;padding:14px 16px;margin:0 0 22px;">' + esc_(text).replace(/\r?\n/g, '<br>') + '</div>';
}

function steps_(steps) {
  return (
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;width:100%;">' +
    steps
      .map(function (s, i) {
        return '<tr><td style="vertical-align:top;padding:0 12px 12px 0;width:32px;"><span class="fk-step" style="display:inline-block;width:28px;height:28px;line-height:28px;text-align:center;border-radius:50%;background:#101110;color:#D9FA63;font-weight:bold;font-size:13px;">' + (i + 1) + '</span></td><td style="vertical-align:top;padding:2px 0 12px;"><strong>' + esc_(nb_(s[0])) + '</strong><br><span class="fk-muted" style="color:#55574f;">' + esc_(nb_(s[1])) + '</span></td></tr>';
      })
      .join('') +
    '</table>'
  );
}

/** Bouton « à l’épreuve des balles » : VML pour Outlook, lien stylé ailleurs (passe à la ligne sur mobile). */
function button_(href, label, kind) {
  var dark = kind !== 'light';
  var bg = dark ? '#101110' : '#ffffff';
  var fg = dark ? '#D9FA63' : '#101110';
  var width = Math.max(140, label.length * 9 + 48);
  var h = esc_(href);
  var l = esc_(label);
  return (
    '<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' + h + '" style="height:44px;v-text-anchor:middle;width:' + width + 'px;" arcsize="50%" strokecolor="#101110" fillcolor="' + bg + '"><w:anchorlock/><center style="color:' + fg + ';font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">' + l + '</center></v:roundrect>&nbsp;<![endif]-->' +
    '<!--[if !mso]><!--><span style="display:inline-block;margin:0 8px 10px 0;"><a class="' + (dark ? 'fk-btn-dark' : 'fk-btn-light') + '" href="' + h + '" style="display:inline-block;padding:12px 22px;' + FONT + 'font-size:15px;font-weight:bold;line-height:20px;white-space:nowrap;color:' + fg + ';background:' + bg + ';border:1px solid #101110;border-radius:999px;text-decoration:none;">' + l + '</a></span><!--<![endif]-->'
  );
}

function buttonRow_(buttons) {
  return '<div style="margin:0 0 18px;">' + buttons.join('') + '</div>';
}

function signature_(lines) {
  return '<p style="margin:8px 0 20px;">' + lines.map(esc_).join('<br>') + '</p>';
}

function note_(text, link) {
  var a = link && /^https:\/\//.test(link[1] || '') ? ' <a href="' + esc_(link[1]) + '" style="color:#101110;">' + esc_(link[0]) + '</a>' : '';
  return '<p class="fk-note fk-muted" style="margin:0 0 24px;padding-top:14px;border-top:1px solid #e6e6e0;font-size:12px;line-height:1.5;color:#6b6b6b;">' + esc_(nb_(text)) + a + '</p>';
}

function mailto_(email, subject, body) {
  return 'mailto:' + encodeURIComponent(email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
}

/** Chiffres du numéro au format international, pour tel: et WhatsApp (0470… belge -> 32470…). */
function phoneDigits_(phone) {
  var raw = String(phone || '').trim();
  if (!raw) return '';
  var d = raw.replace(/[^\d]/g, '');
  if (raw.charAt(0) === '+') return d;
  if (d.indexOf('00') === 0) return d.slice(2);
  if (d.charAt(0) === '0') return '32' + d.slice(1);
  return d;
}

function esc_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function dateFr_(d) {
  return Utilities.formatDate(d, TIME_ZONE, "dd/MM/yyyy 'à' HH:mm");
}

function dateEn_(d) {
  return Utilities.formatDate(d, TIME_ZONE, "dd/MM/yyyy 'at' HH:mm");
}

function sheetUrl_(ss) {
  try {
    return ss.getUrl() || '';
  } catch (_e) {
    return '';
  }
}

function prop_(name) {
  return String(PropertiesService.getScriptProperties().getProperty(name) || '').trim();
}

function isOff_(name) {
  return ['false', 'non', 'no', '0', 'off'].indexOf(prop_(name).toLowerCase()) >= 0;
}

/** Adresse du site (liens et logo des e-mails). Propriété SITE_URL pour un nom de domaine. */
function siteUrl_() {
  var v = prop_('SITE_URL') || DEFAULT_SITE_URL;
  return /^https:\/\/[^\s"'<>]+$/.test(v) ? v.replace(/\/+$/, '') : DEFAULT_SITE_URL;
}

/* ============================================================== outils */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function str_(v, max) {
  return typeof v === 'string' ? v.split(String.fromCharCode(0)).join('').trim().slice(0, max) : '';
}

/** Empêche une saisie commençant par = + - @ d’être interprétée comme une formule dans la feuille. */
function cell_(v) {
  var s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function hash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) {
      return ('0' + (b & 0xff).toString(16)).slice(-2);
    })
    .join('');
}

/** Limite d’envois : par adresse et au total, sur une fenêtre glissante. */
function allow_(kind, email) {
  var cache = CacheService.getScriptCache();
  var keys = ['e:' + kind + ':' + hash_(email), 'g:' + kind];
  var max = [LIMITS.perEmail, LIMITS.global];
  var counts = keys.map(function (k) {
    return Number(cache.get(k) || 0);
  });
  for (var i = 0; i < keys.length; i++) if (counts[i] >= max[i]) return false;
  keys.forEach(function (k, j) {
    cache.put(k, String(counts[j] + 1), LIMITS.windowSeconds);
  });
  return true;
}

function ownerEmail_() {
  var v = (PropertiesService.getScriptProperties().getProperty('OWNER_EMAIL') || '').trim();
  return EMAIL_RE.test(v) ? v : '';
}

function logError_(origin, err) {
  try {
    sheet_(SpreadsheetApp.getActive(), 'errors').appendRow([new Date(), origin, String((err && err.message) || err).slice(0, 300)]);
  } catch (_e) {
    console.error(err);
  }
}

function sheet_(ss, key) {
  var name = SHEETS[key];
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    writeHeaders_(sh, key);
  }
  return sh;
}

function writeHeaders_(sh, key) {
  if (!HEADERS[key]) return;
  sh.getRange(1, 1, 1, HEADERS[key].length).setValues([HEADERS[key]]).setFontWeight('bold').setBackground('#101110').setFontColor('#D9FA63');
  sh.setFrozenRows(1);
}

/* ============================================================== installation & menu */

function setup() {
  if (!ENCODING_OK) throw new Error('Code mal copie (accents abimes). Recopie Code.js avec : npm run apps-script:copy, colle-le, enregistre, puis relance.');
  if (!ownerEmail_()) throw new Error('Ajoute la propriété OWNER_EMAIL (Paramètres du projet › Propriétés du script) : l’adresse qui reçoit les messages du site.');
  var ss = SpreadsheetApp.getActive();
  var repaired = repairEncoding_(ss);
  Object.keys(HEADERS).forEach(function (k) {
    var existed = !!ss.getSheetByName(SHEETS[k]);
    var sh = sheet_(ss, k);
    if (existed) writeHeaders_(sh, k);
  });
  buildDashboard_(ss);
  say_(
    'FADEKIT est prêt.\n\nOnglets : Messages, Liste d’attente, Erreurs, Tableau de bord.' +
      (repaired ? '\n\nAccents réparés : ' + repaired + ' élément(s) (noms d’onglets, en-têtes, textes du script).' : '') +
      '\n\nSi ce n’est pas déjà fait : Déployer › Gérer les déploiements › ✏️ › Nouvelle version › Déployer.'
  );
}

/* ============================================================== réparation d’un ancien copier-coller mal encodé */

/** Les 128 caractères Mac Roman des octets 0x80 à 0xFF (écrits en \\u pour résister à tout copier-coller). */
var MAC_ROMAN_HIGH = '\u00C4\u00C5\u00C7\u00C9\u00D1\u00D6\u00DC\u00E1\u00E0\u00E2\u00E4\u00E3\u00E5\u00E7\u00E9\u00E8\u00EA\u00EB\u00ED\u00EC\u00EE\u00EF\u00F1\u00F3\u00F2\u00F4\u00F6\u00F5\u00FA\u00F9\u00FB\u00FC\u2020\u00B0\u00A2\u00A3\u00A7\u2022\u00B6\u00DF\u00AE\u00A9\u2122\u00B4\u00A8\u2260\u00C6\u00D8\u221E\u00B1\u2264\u2265\u00A5\u00B5\u2202\u2211\u220F\u03C0\u222B\u00AA\u00BA\u03A9\u00E6\u00F8\u00BF\u00A1\u00AC\u221A\u0192\u2248\u2206\u00AB\u00BB\u2026\u00A0\u00C0\u00C3\u00D5\u0152\u0153\u2013\u2014\u201C\u201D\u2018\u2019\u00F7\u25CA\u00FF\u0178\u2044\u20AC\u2039\u203A\uFB01\uFB02\u2021\u00B7\u201A\u201E\u2030\u00C2\u00CA\u00C1\u00CB\u00C8\u00CD\u00CE\u00CF\u00CC\u00D3\u00D4\uF8FF\u00D2\u00DA\u00DB\u00D9\u0131\u02C6\u02DC\u00AF\u02D8\u02D9\u02DA\u00B8\u02DD\u02DB\u02C7';

/** Colonnes remplies par le script lui-même (jamais les saisies des visiteurs, qui ne sont pas abîmées). */
var CODE_COLUMNS = { messages: [4], waitlist: [5], errors: [3] };

/** « Donn√©es » → « Données ». Ne change rien si le texte n’est pas un texte UTF-8 lu en Mac Roman. */
function unmangle_(s) {
  if (typeof s !== 'string' || !/[\u0080-\uFFFF]/.test(s)) return s;
  var bytes = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
      continue;
    }
    var k = MAC_ROMAN_HIGH.indexOf(s.charAt(i));
    if (k < 0) return s;
    bytes.push(k + 0x80 - 256); // octets signés, comme les attend Apps Script
  }
  var out = Utilities.newBlob(bytes).getDataAsString('UTF-8');
  return out.indexOf('\uFFFD') === -1 ? out : s;
}

/** Renomme les onglets abîmés (ou fusionne s’ils existent déjà en double) et répare les textes écrits par le script. */
function repairEncoding_(ss) {
  var fixed = 0;
  var keyOf = {};
  Object.keys(SHEETS).forEach(function (k) {
    keyOf[SHEETS[k]] = k;
  });
  var fixRow = function (key, row) {
    return row.map(function (v, j) {
      if (typeof v !== 'string') return v;
      var good = (CODE_COLUMNS[key] || []).indexOf(j + 1) >= 0 ? unmangle_(v) : v;
      return cell_(good);
    });
  };
  ss.getSheets().forEach(function (sh) {
    var name = sh.getName();
    var good = unmangle_(name);
    if (good === name || !keyOf[good]) return;
    var target = ss.getSheetByName(good);
    if (!target) {
      sh.setName(good);
      fixed++;
      return;
    }
    // Onglet en double (abîmé + correct) : on déplace ses lignes dans le bon onglet, puis on le supprime.
    var last = sh.getLastRow();
    if (last > 1) {
      sh.getRange(2, 1, last - 1, sh.getLastColumn())
        .getValues()
        .forEach(function (row) {
          target.appendRow(fixRow(keyOf[good], row));
        });
    }
    ss.deleteSheet(sh);
    fixed++;
  });
  Object.keys(CODE_COLUMNS).forEach(function (key) {
    var sh = ss.getSheetByName(SHEETS[key]);
    if (!sh || sh.getLastRow() < 2) return;
    CODE_COLUMNS[key].forEach(function (col) {
      var values = sh.getRange(2, col, sh.getLastRow() - 1, 1).getValues();
      values.forEach(function (r, i) {
        var good = unmangle_(r[0]);
        if (good !== r[0]) {
          sh.getRange(i + 2, col).setValue(cell_(good));
          fixed++;
        }
      });
    });
  });
  return fixed;
}

function buildDashboard_(ss) {
  var sh = ss.getSheetByName(SHEETS.dashboard) || ss.insertSheet(SHEETS.dashboard, 0);
  var m = "'" + SHEETS.messages + "'!";
  var w = "'" + SHEETS.waitlist + "'!";
  // Les formules posées depuis Apps Script utilisent toujours la syntaxe en_US (virgules), quelle que soit la langue.
  var rows = [
    ['FADEKIT — Pilotage', '', 'Formulaires du site (contact et liste d’attente). Aucune vente n’est ouverte.'],
    ['', '', ''],
    ['Indicateur', 'Valeur', 'Note'],
    ['Messages reçus', '=MAX(0,COUNTA(' + m + 'A:A)-1)', 'Onglet Messages'],
    ['Messages à traiter', '=COUNTIF(' + m + 'G:G,"nouveau")', 'Passe la colonne Statut à « traité » après ta réponse'],
    ['Inscrits liste d’attente', '=MAX(0,COUNTA(' + w + 'A:A)-1)', 'Personnes à prévenir au lancement'],
    ['… intéressés par le Social Pack', '=COUNTIF(' + w + 'C:C,"SOCIAL")', ''],
    ['… intéressés par Growth Pro', '=COUNTIF(' + w + 'C:C,"PRO")', ''],
    ['Désinscrits', '=COUNTIF(' + w + 'F:F,"désinscrit")', 'Ne plus les contacter'],
    ['Erreurs enregistrées', "=MAX(0,COUNTA('" + SHEETS.errors + "'!A:A)-1)", 'Voir l’onglet Erreurs'],
  ];
  sh.clear();
  sh.getRange(1, 1, rows.length, 3).setValues(rows);
  sh.getRange(1, 1).setFontSize(16).setFontWeight('bold');
  sh.getRange(3, 1, 1, 3).setFontWeight('bold').setBackground('#101110').setFontColor('#D9FA63');
  sh.setColumnWidth(1, 300);
  sh.setColumnWidth(2, 120);
  sh.setColumnWidth(3, 420);
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('FADEKIT')
    .addItem('Installer / vérifier', 'setup')
    .addItem('M’envoyer un e-mail de test', 'menuTestEmail')
    .addItem('M’envoyer un exemple d’accusé de réception', 'menuTestAck')
    .addItem('Quota d’e-mails restant aujourd’hui', 'menuQuota')
    .addSeparator()
    .addItem('Effacer les données d’une adresse (RGPD)…', 'menuForget')
    .addToUi();
}

function say_(text) {
  SpreadsheetApp.getUi().alert(text);
}

/** Envoie un exemple d’e-mail « nouveau message », identique à un vrai, sans rien écrire dans la feuille. */
function menuTestEmail() {
  var owner = ownerEmail_();
  if (!owner) return say_('Propriété OWNER_EMAIL manquante : Paramètres du projet › Propriétés du script.');
  var mail = contactMail_({
    name: 'Test',
    email: owner,
    salon: 'Salon de test',
    phone: '+32 470 00 00 00',
    pack: 'PRO',
    origin: '/packs/',
    topic: TOPICS.packs,
    message: 'Ceci est un exemple : voici exactement l’e-mail que tu recevras quand un visiteur t’écrira depuis le site.\nRien n’a été ajouté dans la feuille.',
    lang: 'fr',
    date: new Date(),
    sheetUrl: sheetUrl_(SpreadsheetApp.getActive()),
  });
  mail.subject = '[FADEKIT] TEST — ' + mail.subject.replace('[FADEKIT] ', '');
  sendMail_(owner, mail);
  say_('E-mail de test envoyé à ' + owner + '.\n\nRegarde ta boîte de réception (et le dossier Spam la première fois).');
}

/** Envoie au propriétaire l’accusé de réception tel qu’un visiteur le reçoit (FR), sans rien écrire dans la feuille. */
function menuTestAck() {
  var owner = ownerEmail_();
  if (!owner) return say_('Propriété OWNER_EMAIL manquante : Paramètres du projet › Propriétés du script.');
  var mail = ackMail_({ name: 'Test', email: owner, pack: 'PRO', topic: TOPICS.packs, topicEn: TOPICS_EN.packs, lang: 'fr', date: new Date() });
  MailApp.sendEmail({ to: owner, name: 'FADEKIT', subject: '[TEST] ' + mail.subject, body: mail.body, htmlBody: mail.html });
  say_('Exemple d’accusé de réception envoyé à ' + owner + '.');
}

function menuQuota() {
  say_('E-mails encore disponibles aujourd’hui : ' + MailApp.getRemainingDailyQuota() + '\n(compte Gmail gratuit : 100 par jour).');
}

/** Droit à l’effacement : supprime toutes les lignes d’une adresse dans Messages et Liste d’attente. */
function menuForget() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Effacer une adresse', 'Adresse e-mail dont toutes les lignes doivent être supprimées :', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var email = r.getResponseText().trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return say_('Adresse invalide.');
  if (ui.alert('Confirmer', 'Supprimer définitivement toutes les lignes de ' + email + ' ?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var n = forget_(SpreadsheetApp.getActive(), email);
  say_(n + ' ligne(s) supprimée(s).');
}

function forget_(ss, email) {
  var removed = 0;
  [
    ['messages', 3],
    ['waitlist', 2],
  ].forEach(function (pair) {
    var sh = ss.getSheetByName(SHEETS[pair[0]]);
    if (!sh) return;
    for (var row = sh.getLastRow(); row >= 2; row--) {
      var v = String(sh.getRange(row, pair[1]).getValues()[0][0]).replace(/^'/, '').toLowerCase();
      if (v === email) {
        sh.deleteRow(row);
        removed++;
      }
    }
  });
  return removed;
}
