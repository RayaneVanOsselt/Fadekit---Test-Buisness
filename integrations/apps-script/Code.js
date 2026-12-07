/**
 * FADEKIT — Pilotage (Google Apps Script bound to the Google Sheet "FADEKIT — Pilotage").
 *
 * Role (runs every 5 minutes on Google's servers, even when your computer is off):
 *   1. Pulls pending jobs from the FADEKIT API (HMAC-signed request).
 *   2. Sends transactional e-mails with MailApp from the Google account that owns this script.
 *   3. Writes order / licence / message / error rows into this spreadsheet.
 *   4. Acknowledges each job. A failed or skipped job is retried later by the API: nothing is lost.
 * The owner menu "FADEKIT" finds orders, re-sends access, revokes, gifts licences, creates promo codes.
 *
 * Security: no activation code is ever written into the sheet. The only secret here is OPS_SECRET,
 * kept in Script Properties (Project settings > Script properties), never in this code or the sheet.
 *
 * Install: see docs/OWNER_SETUP.md (copy this file + appsscript.json, set the 3 properties, run setup()).
 */

var SHEETS = {
  dashboard: 'Tableau de bord',
  orders: 'Commandes',
  licenses: 'Licences',
  emails: 'E-mails',
  errors: 'Erreurs',
  messages: 'Messages',
};

var HEADERS = {
  orders: ['Réf. commande', 'Créée le', 'Payée le', 'E-mail client', 'Pack', 'Montant payé (€)', 'Prix catalogue (€)', 'Remise (€)', 'Statut paiement', 'Mode', 'Moyen', 'Frais estimés (€)', 'Net estimé (€)', 'Remboursé (€)', 'Acheteur', 'Entreprise', 'Accès immédiat', 'Accès à partir du', 'Licence', 'Statut licence', 'Activée le', 'Statut e-mail', 'Erreur', 'Mis à jour'],
  licenses: ['Licence', 'E-mail', 'Pack', 'Origine', 'Statut', 'Créée le', 'Activée le', 'Note', 'Mis à jour'],
  emails: ['Date', 'Destinataire', 'Type', 'Sujet', 'Réf.', 'Résultat'],
  errors: ['Date', 'Réf.', 'Erreur', 'Détails'],
  messages: ['Date', 'Type', 'E-mail', 'Commande', 'Sujet'],
};

var STATUS_FR = { created: 'créée', open: 'en attente de paiement', pending: 'paiement en cours', paid: 'payée', failed: 'échouée', canceled: 'annulée', expired: 'expirée', refunded: 'remboursée', partially_refunded: 'remboursée partiellement', charged_back: 'contestée (chargeback)' };

/* ============================================================== config */

function props_() {
  var p = PropertiesService.getScriptProperties();
  var cfg = { apiUrl: (p.getProperty('API_URL') || '').replace(/\/+$/, ''), secret: p.getProperty('OPS_SECRET') || '', owner: p.getProperty('OWNER_EMAIL') || '' };
  if (!/^https:\/\/.+\/functions\/v1\/api$/.test(cfg.apiUrl)) throw new Error('Script property API_URL manquante ou invalide (https://<ref>.supabase.co/functions/v1/api).');
  if (cfg.secret.length < 32) throw new Error('Script property OPS_SECRET manquante (32 caractères minimum, identique au secret FK_OPS_SECRET de Supabase).');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.owner)) throw new Error('Script property OWNER_EMAIL manquante (adresse qui reçoit les messages du formulaire de contact).');
  return cfg;
}

/* ============================================================== signed API calls */

function hex_(bytes) {
  return bytes
    .map(function (b) {
      return ('0' + (b & 0xff).toString(16)).slice(-2);
    })
    .join('');
}

function callOps_(action, body) {
  var cfg = props_();
  var path = '/ops/' + action;
  var text = JSON.stringify(body || {});
  var ts = String(Math.floor(Date.now() / 1000));
  var nonce = Utilities.getUuid().replace(/-/g, '');
  var sig = hex_(Utilities.computeHmacSha256Signature(ts + '.' + nonce + '.' + path + '.' + text, cfg.secret, Utilities.Charset.UTF_8));
  var res = UrlFetchApp.fetch(cfg.apiUrl + path, {
    method: 'post',
    contentType: 'application/json',
    payload: text,
    headers: { 'x-fk-ts': ts, 'x-fk-nonce': nonce, 'x-fk-sig': sig },
    muteHttpExceptions: true,
    followRedirects: false,
  });
  var code = res.getResponseCode();
  if (code !== 200) throw new Error('API ' + path + ' → HTTP ' + code);
  return JSON.parse(res.getContentText());
}

/* ============================================================== worker (time trigger) */

function tick() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return; // a previous run is still working
  try {
    var cfg = props_();
    var quota = MailApp.getRemainingDailyQuota();
    var pulled = callOps_('pull', { limit: 30 });
    var jobs = pulled.jobs || [];
    if (!jobs.length) return;
    var ss = SpreadsheetApp.getActive();
    var cache = {};
    var results = [];
    jobs.forEach(function (job) {
      try {
        if (job.type === 'email') {
          var to = job.to === '__owner__' ? cfg.owner : job.to;
          if (quota < 1) {
            results.push({ id: job.id, ok: false, deferred: true, error: 'daily e-mail quota reached' });
            return;
          }
          var opts = { to: to, subject: job.subject, htmlBody: job.html, body: job.text, name: 'FADEKIT' };
          if (job.replyTo) opts.replyTo = job.replyTo;
          MailApp.sendEmail(opts);
          quota -= 1;
          appendRow_(ss, 'emails', [new Date(), to, job.topic, job.subject, job.ref || '', 'envoyé']);
          results.push({ id: job.id, ok: true });
        } else {
          applySheetJob_(ss, job, cache);
          results.push({ id: job.id, ok: true });
        }
      } catch (e) {
        var msg = String((e && e.message) || e).slice(0, 280);
        if (job.type === 'email') appendRow_(ss, 'emails', [new Date(), job.to === '__owner__' ? 'propriétaire' : job.to, job.topic, job.subject, job.ref || '', 'échec : ' + msg]);
        results.push({ id: job.id, ok: false, error: msg });
      }
    });
    callOps_('ack', { results: results });
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================== sheet writing */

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

function appendRow_(ss, key, row) {
  sheet_(ss, key).appendRow(row);
}

function euros_(cents) {
  return cents == null ? '' : Math.round(cents) / 100;
}

function date_(iso) {
  return iso ? new Date(iso) : '';
}

/** Upsert by first-column key, with a per-run index cache. */
function upsert_(ss, key, id, row, cache) {
  var sh = sheet_(ss, key);
  if (!cache[key]) {
    var last = sh.getLastRow();
    var ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues() : [];
    cache[key] = {};
    ids.forEach(function (r, i) {
      cache[key][String(r[0])] = i + 2;
    });
  }
  var rowIndex = cache[key][id];
  if (rowIndex) {
    sh.getRange(rowIndex, 1, 1, row.length).setValues([row]);
  } else {
    sh.appendRow(row);
    cache[key][id] = sh.getLastRow();
  }
}

function applySheetJob_(ss, job, cache) {
  var d = job.payload || {};
  if (job.topic === 'order') {
    var fee = d.fee_estimate_cents;
    var net = d.amount_cents != null && fee != null ? d.amount_cents - fee - (d.refunded_cents || 0) : null;
    upsert_(
      ss,
      'orders',
      d.order_ref,
      [d.order_ref, date_(d.created_at), date_(d.paid_at), d.email, d.sku, euros_(d.amount_cents), euros_(d.list_price_cents), euros_(d.discount_cents), STATUS_FR[d.status] || d.status, d.mode || '', d.method || '', euros_(fee), euros_(net), euros_(d.refunded_cents), d.buyer_type === 'business' ? 'professionnel' : 'particulier', d.company || '', d.immediate_access ? 'oui' : 'non', date_(d.access_from), d.license_ref || '', d.license_status === 'revoked' ? 'révoquée' : d.license_status === 'active' ? 'active' : '', date_(d.activated_at), d.email_status || '', d.error || '', new Date()],
      cache,
    );
  } else if (job.topic === 'license') {
    upsert_(ss, 'licenses', d.license_ref, [d.license_ref, d.email || '', d.sku || '', d.source === 'gift' ? 'offerte' : 'achat', d.status === 'revoked' ? 'révoquée' : 'active', date_(d.created_at), date_(d.activated_at), d.note || '', new Date()], cache);
  } else if (job.topic === 'message') {
    appendRow_(ss, 'messages', [date_(d.created_at), d.kind === 'withdrawal' ? 'rétractation' : 'contact', d.email, d.order_ref || '', d.topic || '']);
  } else if (job.topic === 'error') {
    appendRow_(ss, 'errors', [new Date(), d.order_ref || d.license_ref || job.ref || '', d.error || '', JSON.stringify(d).slice(0, 500)]);
  }
}

/* ============================================================== setup & menu */

function setup() {
  props_(); // fails early with a clear message if a property is missing
  var ss = SpreadsheetApp.getActive();
  Object.keys(HEADERS).forEach(function (k) {
    sheet_(ss, k);
  });
  buildDashboard_(ss);
  installTrigger();
  var health = callOps_('admin', { action: 'health' });
  SpreadsheetApp.getUi().alert('FADEKIT est connecté.\n\nE-mails en attente : ' + health.pending_emails + '\nTâches en échec définitif : ' + health.dead_jobs + '\nCommandes payées : ' + health.orders_paid + '\n\nLa synchronisation tourne toutes les 5 minutes.');
}

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(5).create();
}

function uninstallTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(t);
  });
}

function buildDashboard_(ss) {
  var sh = ss.getSheetByName(SHEETS.dashboard) || ss.insertSheet(SHEETS.dashboard, 0);
  var o = "'" + SHEETS.orders + "'!";
  // Formulas set from Apps Script always use the en_US syntax (comma separators), whatever the sheet locale.
  // Column letters in "Commandes": F amount, I status, J mode, L fees, M net, N refunded, T licence status
  var rows = [
    ['FADEKIT — Pilotage', '', 'Données réelles (mode live) uniquement, sauf mention « test ».'],
    ['', '', ''],
    ['Indicateur', 'Valeur', 'Note'],
    ['Commandes payées (live)', '=COUNTIFS(' + o + 'I:I,"payée",' + o + 'J:J,"live")', ''],
    ['Chiffre d’affaires encaissé (€, live)', '=SUMIFS(' + o + 'F:F,' + o + 'I:I,"payée",' + o + 'J:J,"live")+SUMIFS(' + o + 'F:F,' + o + 'I:I,"remboursée partiellement",' + o + 'J:J,"live")', 'TTC/HT selon votre régime TVA'],
    ['Remboursements (€, live)', '=SUMIFS(' + o + 'N:N,' + o + 'J:J,"live")', ''],
    ['Frais Mollie estimés (€, live)', '=SUMIFS(' + o + 'L:L,' + o + 'J:J,"live")', 'Estimation d’après les tarifs publics ; le montant exact figure sur vos factures Mollie.'],
    ['Net estimé (€, live)', '=SUMIFS(' + o + 'M:M,' + o + 'J:J,"live")', ''],
    ['Licences actives', '=COUNTIF(' + o + 'T:T,"active")+COUNTIF(\'' + SHEETS.licenses + '\'!E:E,"active")', 'Achats + licences offertes'],
    ['Licences révoquées', '=COUNTIF(' + o + 'T:T,"révoquée")+COUNTIF(\'' + SHEETS.licenses + '\'!E:E,"révoquée")', ''],
    ['Paiements échoués / annulés / expirés', '=COUNTIF(' + o + 'I:I,"échouée")+COUNTIF(' + o + 'I:I,"annulée")+COUNTIF(' + o + 'I:I,"expirée")', ''],
    ['Commandes de test (mode test)', '=COUNTIFS(' + o + 'J:J,"test")', 'À ignorer dans la comptabilité'],
    ['Erreurs enregistrées', "=MAX(0,COUNTA('" + SHEETS.errors + "'!A:A)-1)", 'Voir l’onglet Erreurs'],
  ];
  sh.clear();
  sh.getRange(1, 1, rows.length, 3).setValues(rows);
  sh.getRange(1, 1).setFontSize(16).setFontWeight('bold');
  sh.getRange(3, 1, 1, 3).setFontWeight('bold').setBackground('#101110').setFontColor('#D9FA63');
  sh.setColumnWidth(1, 300);
  sh.setColumnWidth(2, 140);
  sh.setColumnWidth(3, 420);
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('FADEKIT')
    .addItem('Synchroniser maintenant', 'menuSync')
    .addItem('Rechercher une commande…', 'menuFind')
    .addSeparator()
    .addItem('Renvoyer l’accès (nouveau code)…', 'menuRotate')
    .addItem('Révoquer une licence…', 'menuRevoke')
    .addItem('Offrir une licence…', 'menuGift')
    .addItem('Créer un code promo…', 'menuPromo')
    .addSeparator()
    .addItem('État du système', 'menuHealth')
    .addItem('Installer / réparer la synchronisation', 'setup')
    .addToUi();
}

function ask_(title, prompt) {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt(title, prompt, ui.ButtonSet.OK_CANCEL);
  return r.getSelectedButton() === ui.Button.OK ? r.getResponseText().trim() : null;
}

function confirm_(title, text) {
  var ui = SpreadsheetApp.getUi();
  return ui.alert(title, text, ui.ButtonSet.YES_NO) === ui.Button.YES;
}

function say_(text) {
  SpreadsheetApp.getUi().alert(text);
}

function menuSync() {
  tick();
  say_('Synchronisation terminée.');
}

function menuFind() {
  var q = ask_('Rechercher une commande', 'Numéro de commande (FK-…) ou adresse e-mail du client :');
  if (!q) return;
  var r = callOps_('admin', { action: 'find', query: q });
  if (!r.orders || !r.orders.length) return say_('Aucune commande trouvée.');
  say_(
    r.orders
      .slice(0, 8)
      .map(function (o) {
        return o.order_ref + ' · ' + o.sku + ' · ' + euros_(o.amount_cents) + ' € · ' + (STATUS_FR[o.status] || o.status) + ' (' + (o.mode || '-') + ')\n  Licence : ' + (o.license_ref || '—') + ' ' + (o.license_status || '') + ' · e-mail : ' + (o.email_status || '—');
      })
      .join('\n\n'),
  );
}

function menuRotate() {
  var ref = ask_('Renvoyer l’accès', 'Référence de la licence (LIC-…), visible dans l’onglet Commandes :');
  if (!ref) return;
  if (!confirm_('Confirmer', 'Un NOUVEAU code va être créé pour ' + ref + ' et envoyé au client. L’ancien code cessera de fonctionner. Continuer ?')) return;
  var r = callOps_('admin', { action: 'rotate', licenseRef: ref, sendEmail: true });
  if (!r.ok) return say_('Impossible : ' + r.error);
  tick();
  say_('Nouveau code envoyé à ' + r.email + '.\n\nCode (affiché une seule fois, enregistré nulle part) :\n' + r.code);
}

function menuRevoke() {
  var ref = ask_('Révoquer une licence', 'Référence de la licence (LIC-…) :');
  if (!ref) return;
  var reason = ask_('Motif', 'Motif (ex. remboursement manuel, fraude, partage du code) :');
  if (reason === null) return;
  if (!confirm_('Confirmer', 'La licence ' + ref + ' sera désactivée immédiatement sur tous les appareils. Continuer ?')) return;
  var r = callOps_('admin', { action: 'revoke', licenseRef: ref, reason: reason || 'propriétaire' });
  tick();
  say_(r.ok ? 'Licence révoquée.' : 'Impossible : ' + r.error);
}

function menuGift() {
  var email = ask_('Offrir une licence', 'Adresse e-mail du bénéficiaire :');
  if (!email) return;
  var sku = (ask_('Pack', 'Pack à offrir : SOCIAL ou PRO') || '').toUpperCase();
  if (sku !== 'SOCIAL' && sku !== 'PRO') return say_('Pack invalide.');
  var note = ask_('Note interne', 'Note (ex. partenariat, geste commercial) :') || '';
  if (!confirm_('Confirmer', 'Offrir ' + sku + ' à ' + email + ' et lui envoyer son code par e-mail ?')) return;
  var r = callOps_('admin', { action: 'gift', email: email, sku: sku, note: note, sendEmail: true, lang: 'fr' });
  if (!r.ok) return say_('Impossible : ' + r.error);
  tick();
  say_('Licence ' + r.license_ref + ' offerte et envoyée.\n\nCode (affiché une seule fois) :\n' + r.code);
}

function menuPromo() {
  var code = ask_('Code promo', 'Code souhaité (lettres, chiffres, tirets) — laisser vide pour un code aléatoire :');
  if (code === null) return;
  var pct = Number(ask_('Réduction', 'Pourcentage de réduction (1 à 90) :'));
  if (!(pct >= 1 && pct <= 90)) return say_('Pourcentage invalide.');
  var uses = Number(ask_('Utilisations', 'Nombre maximum d’utilisations (paiements confirmés) :') || 1);
  var sku = (ask_('Pack', 'Limiter à un pack ? SOCIAL, PRO, ou vide pour tous') || '').toUpperCase();
  var r = callOps_('admin', { action: 'promo', code: code, percentOff: pct, maxUses: uses, sku: sku || null, label: (code || 'promo').slice(0, 3) + '…' });
  say_(r.ok ? 'Code promo créé : ' + r.code + ' (−' + pct + ' %, ' + uses + ' utilisation(s)).\nIl n’est stocké que sous forme chiffrée : note-le maintenant.' : 'Impossible : ' + r.error);
}

function menuHealth() {
  var h = callOps_('admin', { action: 'health' });
  say_('API joignable.\n\nE-mails en attente : ' + h.pending_emails + '\nTâches en échec définitif : ' + h.dead_jobs + '\nCommandes payées : ' + h.orders_paid + '\nQuota d’e-mails restant aujourd’hui : ' + MailApp.getRemainingDailyQuota());
}
