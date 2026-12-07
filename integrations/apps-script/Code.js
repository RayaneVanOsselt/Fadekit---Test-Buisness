/**
 * FADEKIT — Pilotage (Google Apps Script lié à la Google Sheet « FADEKIT — Pilotage »).
 *
 * Rôle : petit « backend » gratuit du site statique (GitHub Pages), qui tourne sur les serveurs Google
 * (ordinateur éteint) :
 *   1. reçoit les formulaires du site — « Nous contacter » et « Préviens-moi au lancement » ;
 *   2. les écrit dans cette feuille (onglets Messages et Liste d’attente) ;
 *   3. t’envoie un e-mail pour chaque message de contact (bouton « Répondre » = l’adresse du visiteur).
 *
 * Installation : docs/OWNER_SETUP.md. En bref : coller ce fichier + appsscript.json, propriété OWNER_EMAIL,
 * exécuter setup(), puis Déployer › Nouveau déploiement › Application Web (Exécuter en tant que : moi ;
 * Accès : tout le monde). L’URL …/exec obtenue est publique par nature : ce n’est pas un secret.
 *
 * Sécurité : champ piège anti-robots, validation stricte, limites d’envoi (CacheService), protection contre
 * l’injection de formules dans la feuille, aucun e-mail envoyé aux adresses saisies (pas de relais de spam).
 */

var VERSION = 2;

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
  return json_({ ok: true, service: 'fadekit-forms', version: VERSION });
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
  var name = str_(data.name, 80);
  var message = str_(data.message, 3000);
  if (!name) return { ok: false, error: 'name' };
  if (message.length < 10) return { ok: false, error: 'message' };
  var topicKey = Object.prototype.hasOwnProperty.call(TOPICS, data.topic) ? data.topic : 'other';
  var now = new Date();

  sheet_(ss, 'messages').appendRow([now, cell_(name), cell_(email), TOPICS[topicKey], cell_(message), lang, 'nouveau']);

  var owner = ownerEmail_();
  if (owner && MailApp.getRemainingDailyQuota() > LIMITS.mailReserve) {
    MailApp.sendEmail({
      to: owner,
      replyTo: email,
      name: 'FADEKIT — site',
      subject: '[FADEKIT] ' + TOPICS[topicKey] + ' — ' + name,
      body: ['Nouveau message depuis le formulaire de contact du site.', '', 'Prénom : ' + name, 'E-mail : ' + email, 'Sujet : ' + TOPICS[topicKey], 'Langue : ' + lang, 'Date : ' + now.toISOString(), '', message, '', '—', 'Réponds directement à cet e-mail pour répondre au visiteur.', 'Ce message est aussi enregistré dans la feuille « FADEKIT — Pilotage », onglet Messages.'].join('\n'),
    });
  }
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
  sh.appendRow([new Date(), cell_(email), pack, lang, 'oui — formulaire du site', 'inscrit']);
  var notify = (PropertiesService.getScriptProperties().getProperty('NOTIFY_WAITLIST') || '') === 'true';
  var owner = ownerEmail_();
  if (notify && owner && MailApp.getRemainingDailyQuota() > LIMITS.mailReserve) {
    MailApp.sendEmail({ to: owner, name: 'FADEKIT — site', subject: '[FADEKIT] Nouvelle inscription — ' + pack, body: email + ' veut être prévenu(e) du lancement (' + pack + ', ' + lang + ').' });
  }
  return { ok: true };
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
    if (HEADERS[key]) {
      sh.getRange(1, 1, 1, HEADERS[key].length).setValues([HEADERS[key]]).setFontWeight('bold').setBackground('#101110').setFontColor('#D9FA63');
      sh.setFrozenRows(1);
    }
  }
  return sh;
}

/* ============================================================== installation & menu */

function setup() {
  if (!ownerEmail_()) throw new Error('Ajoute la propriété OWNER_EMAIL (Paramètres du projet › Propriétés du script) : l’adresse qui reçoit les messages du site.');
  var ss = SpreadsheetApp.getActive();
  Object.keys(HEADERS).forEach(function (k) {
    sheet_(ss, k);
  });
  buildDashboard_(ss);
  say_('FADEKIT est prêt.\n\nOnglets créés : Messages, Liste d’attente, Erreurs, Tableau de bord.\n\nÉtape suivante : Déployer › Nouveau déploiement › Application Web\n(Exécuter en tant que : moi · Accès : tout le monde), puis copie l’URL qui finit par /exec.');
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

function menuTestEmail() {
  var owner = ownerEmail_();
  if (!owner) return say_('Propriété OWNER_EMAIL manquante.');
  MailApp.sendEmail({ to: owner, name: 'FADEKIT — site', subject: '[FADEKIT] E-mail de test', body: 'Si tu lis ceci, les notifications du site fonctionnent.' });
  say_('E-mail de test envoyé à ' + owner + '.');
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
