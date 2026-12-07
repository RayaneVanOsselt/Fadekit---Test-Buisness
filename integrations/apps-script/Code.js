/**
 * FADEKIT — Pilotage (Google Apps Script lié à la Google Sheet « FADEKIT — Pilotage »).
 *
 * Rôle : petit « backend » gratuit du site statique (GitHub Pages), qui tourne sur les serveurs Google
 * (ordinateur éteint) :
 *   1. reçoit les formulaires du site — « Nous contacter » et « Préviens-moi au lancement » ;
 *   2. les écrit dans cette feuille (onglets Messages et Liste d’attente) ;
 *   3. t’envoie un e-mail pour chaque message de contact (bouton « Répondre » = l’adresse du visiteur)
 *      et pour chaque inscription (désactivable : propriété NOTIFY_WAITLIST = false).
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
 * l’injection de formules dans la feuille, aucun e-mail envoyé aux adresses saisies (pas de relais de spam).
 */

var VERSION = 4;

/** Faux si ce fichier a été collé avec un mauvais encodage : 'é' n’est alors plus le caractère U+00E9. */
var ENCODING_OK = 'é' === '\u00e9';
var TIME_ZONE = 'Europe/Brussels';

var SHEETS = {
  dashboard: 'Tableau de bord',
  messages: 'Messages',
  waitlist: 'Liste d’attente',
  errors: 'Erreurs',
};

var HEADERS = {
  messages: ['Date', 'Prénom', 'E-mail', 'Sujet', 'Message', 'Langue', 'Statut'],
  waitlist: ['Date', 'E-mail', 'Pack', 'Langue', 'Consentement', 'Statut'],
  errors: ['Date', 'Origine', 'Erreur'],
};

var TOPICS = { question: 'Question sur le Studio', packs: 'Packs / lancement', data: 'Données personnelles (RGPD)', other: 'Autre' };
var PACKS = { SOCIAL: 'SOCIAL', PRO: 'PRO', ANY: 'TOUS' };
var PACK_NAMES = { SOCIAL: 'Social Pack', PRO: 'Growth Pro', TOUS: 'tous les packs' };

var LIMITS = {
  bodyChars: 8000,
  perEmail: 3, // envois par adresse et par fenêtre
  global: 40, // envois tous visiteurs confondus par fenêtre (protège le quota Gmail)
  windowSeconds: 600,
  mailReserve: 10, // e-mails gardés en réserve sur le quota du jour
};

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
  if (!name) return { ok: false, error: 'name' };
  if (message.length < 10) return { ok: false, error: 'message' };
  var topicKey = Object.prototype.hasOwnProperty.call(TOPICS, data.topic) ? data.topic : 'other';
  var now = new Date();

  sheet_(ss, 'messages').appendRow([now, cell_(name), cell_(email), TOPICS[topicKey], cell_(message), lang, 'nouveau']);

  notifyOwner_('contact', contactMail_({ name: name, email: email, topic: TOPICS[topicKey], message: message, lang: lang, date: now, sheetUrl: sheetUrl_(ss) }));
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
  var off = String(PropertiesService.getScriptProperties().getProperty('NOTIFY_WAITLIST') || '').trim().toLowerCase();
  if (['false', 'non', 'no', '0', 'off'].indexOf(off) === -1) {
    notifyOwner_('waitlist', waitlistMail_({ email: email, pack: pack, lang: lang, date: now, total: sh.getLastRow() - 1, sheetUrl: sheetUrl_(ss) }));
  }
  return { ok: true };
}

/* ============================================================== e-mails au propriétaire */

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

function sendMail_(to, mail) {
  MailApp.sendEmail({ to: to, replyTo: mail.replyTo, name: 'FADEKIT — site', subject: mail.subject, body: mail.body, htmlBody: mail.html });
}

/** E-mail « nouveau message » : texte brut + version HTML (toutes les saisies du visiteur sont échappées). */
function contactMail_(m) {
  var en = m.lang === 'en';
  var langLabel = en ? 'anglais (EN) — réponds en anglais' : 'français (FR)';
  var date = dateFr_(m.date);
  var reply = mailto_(m.email, en ? 'Re: your message to FADEKIT' : 'Re: ton message à FADEKIT', (en ? 'Hi ' : 'Salut ') + m.name + ',\n\n');
  var body = [
    'Nouveau message depuis le formulaire de contact du site.',
    '',
    'Prénom : ' + m.name,
    'E-mail : ' + m.email,
    'Sujet : ' + m.topic,
    'Langue : ' + langLabel,
    'Reçu le : ' + date,
    '',
    m.message,
    '',
    '—',
    'Pour répondre : clique sur « Répondre » dans ta messagerie ; ta réponse part directement à ' + m.email + '.',
    'Enregistré dans la feuille « FADEKIT — Pilotage », onglet Messages' + (m.sheetUrl ? ' : ' + m.sheetUrl : '.'),
    'Après ta réponse, passe son statut à « traité ».',
  ].join('\n');
  var html =
    mailOpen_('Formulaire de contact', m.topic) +
    table_([
      ['Prénom', m.name],
      ['E-mail', m.email],
      ['Langue', langLabel],
      ['Reçu le', date],
    ]) +
    '<div style="background:#f4f4f1;border-left:4px solid #D9FA63;padding:14px 16px;margin:0 0 20px">' + esc_(m.message).replace(/\r?\n/g, '<br>') + '</div>' +
    button_(reply, 'Répondre à ' + m.name) +
    mailClose_('Tu peux aussi cliquer sur « Répondre » dans ta messagerie : la réponse part directement à ' + m.email + '. Après ta réponse, passe son statut à « traité » dans l’onglet Messages.', m.sheetUrl);
  return { subject: '[FADEKIT] Nouveau message de ' + m.name + ' — ' + m.topic, body: body, html: html, replyTo: m.email };
}

/** E-mail « nouvelle inscription » à la liste « Préviens-moi au lancement ». */
function waitlistMail_(m) {
  var packName = PACK_NAMES[m.pack] || m.pack;
  var langLabel = m.lang === 'en' ? 'anglais (EN)' : 'français (FR)';
  var date = dateFr_(m.date);
  var body = [
    m.email + ' veut être prévenu(e) du lancement.',
    '',
    'Pack : ' + packName,
    'Langue : ' + langLabel,
    'Inscrit le : ' + date,
    'Inscrits au total : ' + m.total,
    '',
    '—',
    'Liste complète : feuille « FADEKIT — Pilotage », onglet Liste d’attente' + (m.sheetUrl ? ' : ' + m.sheetUrl : '.'),
    'Pour ne plus recevoir ces e-mails : propriété du script NOTIFY_WAITLIST = false.',
  ].join('\n');
  var html =
    mailOpen_('Liste « Préviens-moi au lancement »', 'Nouvelle inscription — ' + packName) +
    table_([
      ['E-mail', m.email],
      ['Pack', packName],
      ['Langue', langLabel],
      ['Inscrit le', date],
      ['Inscrits au total', String(m.total)],
    ]) +
    mailClose_('Pour ne plus recevoir ces e-mails : propriété du script NOTIFY_WAITLIST = false.', m.sheetUrl);
  return { subject: '[FADEKIT] Nouvelle inscription — ' + packName + ' (' + m.total + ' au total)', body: body, html: html, replyTo: m.email };
}

function mailOpen_(kicker, title) {
  return (
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#101110;max-width:560px">' +
    '<p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6b6b6b">FADEKIT · ' + esc_(kicker) + '</p>' +
    '<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3">' + esc_(title) + '</h1>'
  );
}

function table_(rows) {
  return (
    '<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 16px">' +
    rows
      .map(function (r) {
        return '<tr><td style="padding:3px 14px 3px 0;color:#6b6b6b;white-space:nowrap;vertical-align:top">' + esc_(r[0]) + '</td><td style="padding:3px 0;word-break:break-word;overflow-wrap:anywhere">' + esc_(r[1]) + '</td></tr>';
      })
      .join('') +
    '</table>'
  );
}

function button_(href, label) {
  return '<p style="margin:0 0 20px"><a href="' + esc_(href) + '" style="display:inline-block;background:#101110;color:#D9FA63;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:999px">' + esc_(label) + '</a></p>';
}

function mailClose_(note, sheetUrl) {
  var link = /^https:\/\/docs\.google\.com\//.test(sheetUrl || '') ? ' <a href="' + esc_(sheetUrl) + '" style="color:#101110">Ouvrir la feuille FADEKIT — Pilotage</a>' : '';
  return '<p style="margin:0;font-size:13px;color:#6b6b6b">' + esc_(note) + link + '</p></div>';
}

function mailto_(email, subject, body) {
  return 'mailto:' + encodeURIComponent(email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
}

function esc_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function dateFr_(d) {
  return Utilities.formatDate(d, TIME_ZONE, "dd/MM/yyyy 'à' HH:mm");
}

function sheetUrl_(ss) {
  try {
    return ss.getUrl() || '';
  } catch (_e) {
    return '';
  }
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
    topic: TOPICS.question,
    message: 'Ceci est un exemple : voici exactement l’e-mail que tu recevras quand un visiteur t’écrira depuis le site.\nRien n’a été ajouté dans la feuille.',
    lang: 'fr',
    date: new Date(),
    sheetUrl: sheetUrl_(SpreadsheetApp.getActive()),
  });
  mail.subject = '[FADEKIT] TEST — ' + mail.subject.replace('[FADEKIT] ', '');
  sendMail_(owner, mail);
  say_('E-mail de test envoyé à ' + owner + '.\n\nRegarde ta boîte de réception (et le dossier Spam la première fois).');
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
