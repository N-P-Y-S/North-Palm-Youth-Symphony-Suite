/**
 * NPYS Donation Tracker - Google Apps Script backend
 * Bound to the Google Sheet "NPYS GROK BOT OFFICE ADMINISTRATOR".
 * Tab: Donation Tracker (falls back to the first tab).
 * Columns A-I:
 * Timestamp | Date | Donor Name | Address | Phone | Email | Amount | Payment Type | Description
 *
 * Older copies of the app POST the donation fields with no action and still append a new row.
 * Newer copies can POST action=update to overwrite one existing row. Updates never guess:
 * the original timestamp plus the original donor details must match exactly one row.
 */

var COLUMNS = 9;
var TAB_NAME = "Donation Tracker";

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(TAB_NAME) || ss.getSheets()[0];
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function toText_(value) {
  if (value === null || value === undefined) return '';
  if (Object.prototype.toString.call(value) === '[object Date]') return value.toISOString();
  return String(value);
}

function trim_(value) {
  return String(value === null || value === undefined ? '' : value).trim();
}

function normalizeAmount_(value) {
  var raw = trim_(value).replace(/[$,\s]/g, '');
  if (!raw) return '';
  var n = Number(raw);
  if (!isFinite(n)) return raw;
  return n.toFixed(2);
}

function donationFromRow_(rowNumber, r) {
  return {
    id: rowNumber,
    timestamp: toText_(r[0]),
    date: r[1],
    donorName: r[2],
    address: r[3],
    phone: r[4],
    email: r[5],
    amount: r[6],
    paymentType: r[7],
    description: r[8]
  };
}

function readDonationRows_(sheet) {
  var lastRow = sheet.getLastRow();
  var donations = [];
  if (lastRow > 1) {
    var rows = sheet.getRange(2, 1, lastRow - 1, COLUMNS).getDisplayValues();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var empty = r.every(function (c) { return c === ''; });
      if (empty) continue;
      donations.push(donationFromRow_(i + 2, r));
    }
  }
  return donations;
}

function rowMatches_(row, match) {
  if (trim_(row.timestamp) !== trim_(match.timestamp)) return false;
  if (trim_(row.donorName) !== trim_(match.donorName)) return false;
  if (trim_(row.date) !== trim_(match.date)) return false;
  if (normalizeAmount_(row.amount) !== normalizeAmount_(match.amount)) return false;
  return true;
}

function findUniqueMatch_(sheet, match) {
  var timestamp = trim_(match && match.timestamp);
  var donorName = trim_(match && match.donorName);
  var date = trim_(match && match.date);
  var amount = trim_(match && match.amount);
  if (!timestamp || !donorName || !date || !amount) {
    return { ok: false, code: 'missing_match', error: 'The original donation details are incomplete, so the sheet was not changed.' };
  }
  var rows = readDonationRows_(sheet);
  var hits = [];
  for (var i = 0; i < rows.length; i++) {
    if (rowMatches_(rows[i], match)) hits.push(rows[i]);
  }
  if (hits.length === 1) return { ok: true, row: hits[0].id, donation: hits[0] };
  if (hits.length === 0) {
    return { ok: false, code: 'not_found', error: 'Could not find this donation in the sheet, so nothing was changed.' };
  }
  return { ok: false, code: 'ambiguous', error: 'More than one sheet row matches this donation, so nothing was changed.' };
}

function donationValues_(data, timestamp) {
  return [
    timestamp,
    data.date || '',
    data.donorName || '',
    data.address || '',
    data.phone || '',
    data.email || '',
    data.amount || '',
    data.paymentType || '',
    data.description || ''
  ];
}

function appendDonation_(sheet, data) {
  var timestamp = new Date().toISOString();
  sheet.appendRow(donationValues_(data, timestamp));
  SpreadsheetApp.flush();
  return { ok: true, row: sheet.getLastRow(), timestamp: timestamp, supportsUpdate: true };
}

function updateDonation_(sheet, data) {
  var found = findUniqueMatch_(sheet, {
    timestamp: data.matchTimestamp,
    donorName: data.matchDonorName,
    date: data.matchDate,
    amount: data.matchAmount
  });
  if (!found.ok) return found;
  var row = found.row;
  var timestamp = found.donation.timestamp;
  // Columns B-I only: keep the original timestamp and leave any extra columns untouched.
  sheet.getRange(row, 2, 1, COLUMNS - 1).setValues([[
    data.date || '',
    data.donorName || '',
    data.address || '',
    data.phone || '',
    data.email || '',
    data.amount || '',
    data.paymentType || '',
    data.description || ''
  ]]);
  SpreadsheetApp.flush();
  return {
    ok: true,
    updated: true,
    row: row,
    timestamp: timestamp,
    supportsUpdate: true
  };
}

function parsePostData_(e) {
  var data = {};
  if (e && e.postData && e.postData.contents) {
    data = JSON.parse(e.postData.contents);
  } else if (e && e.parameter) {
    data = e.parameter;
  }
  return data || {};
}

// SAVE a donation. The app sends JSON as text/plain to avoid CORS preflight.
// No action (older app) or action=save appends. action=update overwrites one matching row.
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000); // keeps two saves at the same moment from overwriting each other
  try {
    var data = parsePostData_(e);
    var sheet = getSheet_();
    var action = trim_(data.action).toLowerCase();
    if (!action || action === 'save' || action === 'append') {
      return json_(appendDonation_(sheet, data));
    }
    if (action === 'update') {
      return json_(updateDonation_(sheet, data));
    }
    return json_({ ok: false, code: 'unknown_action', error: 'Unknown save action. The sheet was not changed.' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

// LOAD donations, most recent first. Add ?limit=20 to get only the newest 20.
function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getSheet_();
    var donations = readDonationRows_(sheet);
    donations.reverse(); // most recent donations first
    var limit = e && e.parameter && parseInt(e.parameter.limit, 10);
    if (limit > 0) donations = donations.slice(0, limit);
    return json_({
      ok: true,
      sheetTitle: ss.getName(),
      tabName: sheet.getName(),
      supportsUpdate: true,
      donations: donations
    });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
