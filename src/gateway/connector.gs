// LabelMyLab sheet connector.
// Paste this whole script into your sheet: Extensions > Apps Script (replace what is there), then
// Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone > Deploy.
// Do not change the two keys below: they are what lets the app (and only the app) read and write this sheet.
var EDIT_KEY = '__EDIT_KEY__';
var VIEW_KEY = '__VIEW_KEY__';
var TABS = /*TABS*/{};

function doGet() {
  return ContentService.createTextOutput('LabelMyLab connector is running. Open your lab with the link from the app.');
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply_({ ok: false, reason: 'bad request' });
  }
  if (!req || typeof req !== 'object') return reply_({ ok: false, reason: 'bad request' });
  try {
    return reply_(handle_(req));
  } catch (err) {
    return reply_({ ok: false, reason: 'error', message: String((err && err.message) || err) });
  }
}

function reply_(out) {
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function has_(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function handle_(req) {
  if (EDIT_KEY.indexOf('__') === 0) return { ok: false, reason: 'setup', message: 'The keys were not filled in: copy the script again from the app.' };
  var role = req.key && req.key === EDIT_KEY ? 'edit' : req.key && req.key === VIEW_KEY ? 'view' : null;
  if (!role) return { ok: false, reason: 'auth' };
  var ss = SpreadsheetApp.getActive();
  if (!ss) return { ok: false, reason: 'setup', message: 'Open Apps Script from the sheet itself: Extensions > Apps Script.' };
  if (req.action === 'load') return load_(ss, role);
  if (req.action !== 'init' && req.action !== 'upsert') return { ok: false, reason: 'bad request' };
  if (role !== 'edit') return { ok: false, reason: 'readonly' };
  if (req.action === 'upsert') {
    var valid = has_(TABS, req.tab) && typeof req.id === 'string' && req.id !== '' && req.values && typeof req.values === 'object';
    if (!valid) return { ok: false, reason: 'bad request' };
  }
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    return { ok: false, reason: 'busy' };
  }
  try {
    return req.action === 'init' ? init_(ss) : upsert_(ss, req);
  } finally {
    lock.releaseLock();
  }
}

// A date typed into a cell by hand comes back as text: yyyy-MM-dd for a plain date, ISO when it has a time.
function text_(v) {
  if (Object.prototype.toString.call(v) !== '[object Date]') return v;
  var tz = Session.getScriptTimeZone();
  return Utilities.formatDate(v, tz, 'HH:mm:ss') === '00:00:00' ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v.toISOString();
}

function str_(v) {
  v = text_(v);
  return v === null || v === undefined ? '' : String(v);
}

function load_(ss, role) {
  var tabs = {};
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    tabs[name] = !sh ? null : sh.getLastRow() === 0 ? [] : sh.getDataRange().getValues().map(function (row) { return row.map(text_); });
  });
  var out = { ok: true, role: role, tabs: tabs };
  if (role === 'edit') out.viewKey = VIEW_KEY;
  return out;
}

// Create the missing tabs with their header rows, and make every cell plain text so that ids such as 00123456,
// numbers such as 1e5, dates, TRUE and anything starting with "=" are kept exactly as written.
function init_(ss) {
  var created = [];
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      created.push(name);
    }
    var header = TABS[name];
    sh.getRange(1, 1, sh.getMaxRows(), Math.max(header.length, sh.getLastColumn())).setNumberFormat('@');
    if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, header.length).setValues([header]);
  });
  return { ok: true, created: created };
}

function upsert_(ss, req) {
  var sh = ss.getSheetByName(req.tab);
  if (!sh || sh.getLastRow() === 0) return { ok: false, reason: 'setup', message: 'The ' + req.tab + ' tab has no header row yet.' };
  var values = sh.getDataRange().getValues();
  var header = values[0].map(function (h) { return String(h === null || h === undefined ? '' : h).trim(); });
  var idIdx = header.indexOf(req.tab === 'meta' ? 'key' : 'id');
  var updIdx = header.indexOf('updated_at');
  if (idIdx < 0 || updIdx < 0) return { ok: false, reason: 'setup', message: 'The ' + req.tab + ' tab needs an id and an updated_at column.' };

  var at = -1;
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][idIdx]) === req.id) { at = i; break; }
  }
  var base = req.base === null || req.base === undefined ? null : String(req.base);
  var incoming = has_(req.values, 'updated_at') ? String(req.values.updated_at) : null;
  var stored = at >= 0 ? values[at].map(text_) : null;
  if (stored) {
    // The same edit arriving twice (a retry after a lost reply) is already done.
    if (incoming !== null && String(stored[updIdx]) === incoming) return { ok: true };
    if (base === null || String(stored[updIdx]) !== base) return { ok: false, reason: 'conflict', header: header, cells: stored };
  } else if (base !== null) {
    return { ok: false, reason: 'conflict', header: header, cells: null }; // the row is gone
  }

  var row = header.map(function (h, c) {
    if (has_(req.values, h)) return str_(req.values[h]);
    return stored ? str_(stored[c]) : '';
  });
  var r = at >= 0 ? at + 1 : sh.getLastRow() + 1;
  if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 500);
  var range = sh.getRange(r, 1, 1, header.length);
  range.setNumberFormat('@');
  range.setValues([row]);
  return { ok: true };
}
