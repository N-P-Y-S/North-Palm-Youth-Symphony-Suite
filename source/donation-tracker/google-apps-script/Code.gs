/**
 * NPYS Donation Tracker - Google Apps Script backend
 * Bound to the Google Sheet "NPYS GROK BOT OFFICE ADMINISTRATOR".
 * Tab: Donation Tracker (falls back to the first tab).
 *
 * Columns are mapped by header name, so both of these layouts work:
 * Current: Timestamp | Date | Donor Name | Address | Phone | Email | Amount | Payment Type | Description
 * Target:  Timestamp | Date | Donor Name | Address | Phone 1 | Phone 2 | Email 1 | Email 2 | Amount | Payment Type | Description
 * "Phone" / "Email" are treated as Phone 1 / Email 1. Missing Phone 2 / Email 2 columns are skipped.
 *
 * Older copies of the app POST the donation fields with no action and still append a new row.
 * Newer copies can POST action=update to overwrite one existing row. Updates never guess:
 * the original timestamp plus the original donor details must match exactly one row.
 */

var TAB_NAME = "Donation Tracker";

var HEADER_ALIASES = {
  timestamp: ["timestamp"],
  date: ["date"],
  donorName: ["donor name"],
  address: ["address"],
  phone: ["phone 1", "phone"],
  phone2: ["phone 2"],
  email: ["email 1", "email"],
  email2: ["email 2"],
  amount: ["amount"],
  paymentType: ["payment type"],
  description: ["description"]
};

var FALLBACK_INDEX = {
  timestamp: 0,
  date: 1,
  donorName: 2,
  address: 3,
  phone: 4,
  email: 5,
  amount: 6,
  paymentType: 7,
  description: 8
};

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

function normalizeHeader_(value) {
  return trim_(value).toLowerCase().replace(/\s+/g, ' ');
}

function normalizeAmount_(value) {
  var raw = trim_(value).replace(/[$,\s]/g, '');
  if (!raw) return '';
  var n = Number(raw);
  if (!isFinite(n)) return raw;
  return n.toFixed(2);
}

function headerMap_(sheet) {
  var lastCol = Math.max(sheet.getLastColumn(), 9);
  var headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var index = {};
  var found = 0;
  for (var key in HEADER_ALIASES) {
    if (!HEADER_ALIASES.hasOwnProperty(key)) continue;
    var aliases = HEADER_ALIASES[key];
    for (var a = 0; a < aliases.length; a++) {
      var hit = -1;
      for (var c = 0; c < headers.length; c++) {
        if (normalizeHeader_(headers[c]) === aliases[a]) {
          hit = c;
          break;
        }
      }
      if (hit >= 0) {
        index[key] = hit;
        found++;
        break;
      }
    }
  }
  if (!found) {
    for (var fallbackKey in FALLBACK_INDEX) {
      if (FALLBACK_INDEX.hasOwnProperty(fallbackKey)) index[fallbackKey] = FALLBACK_INDEX[fallbackKey];
    }
  }
  return { index: index, width: lastCol };
}

function cell_(row, map, key) {
  var idx = map.index[key];
  if (idx === undefined || idx < 0 || idx >= row.length) return '';
  return row[idx];
}

function donationFromRow_(rowNumber, r, map) {
  var phone = cell_(r, map, 'phone');
  var email = cell_(r, map, 'email');
  var phone2 = cell_(r, map, 'phone2');
  var email2 = cell_(r, map, 'email2');
  return {
    id: rowNumber,
    timestamp: toText_(cell_(r, map, 'timestamp')),
    date: cell_(r, map, 'date'),
    donorName: cell_(r, map, 'donorName'),
    address: cell_(r, map, 'address'),
    phone: phone,
    phone1: phone,
    phone2: phone2,
    email: email,
    email1: email,
    email2: email2,
    amount: cell_(r, map, 'amount'),
    paymentType: cell_(r, map, 'paymentType'),
    description: cell_(r, map, 'description')
  };
}

function readDonationRows_(sheet) {
  var lastRow = sheet.getLastRow();
  var donations = [];
  if (lastRow > 1) {
    var map = headerMap_(sheet);
    var rows = sheet.getRange(2, 1, lastRow - 1, map.width).getDisplayValues();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var empty = r.every(function (c) { return c === ''; });
      if (empty) continue;
      donations.push(donationFromRow_(i + 2, r, map));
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

function fieldValue_(data, key) {
  if (key === 'phone') return data.phone || data.phone1 || '';
  if (key === 'email') return data.email || data.email1 || '';
  return data[key] || '';
}

function donationRowValues_(sheet, data, timestamp, existingRow) {
  var map = headerMap_(sheet);
  var values = existingRow ? existingRow.slice() : [];
  while (values.length < map.width) values.push('');
  function set(key, value) {
    var idx = map.index[key];
    if (idx === undefined || idx < 0) return;
    while (values.length <= idx) values.push('');
    values[idx] = value;
  }
  if (timestamp !== null && timestamp !== undefined) set('timestamp', timestamp);
  set('date', fieldValue_(data, 'date'));
  set('donorName', fieldValue_(data, 'donorName'));
  set('address', fieldValue_(data, 'address'));
  set('phone', fieldValue_(data, 'phone'));
  set('phone2', fieldValue_(data, 'phone2'));
  set('email', fieldValue_(data, 'email'));
  set('email2', fieldValue_(data, 'email2'));
  set('amount', fieldValue_(data, 'amount'));
  set('paymentType', fieldValue_(data, 'paymentType'));
  set('description', fieldValue_(data, 'description'));
  return values;
}

function appendDonation_(sheet, data) {
  var timestamp = new Date().toISOString();
  sheet.appendRow(donationRowValues_(sheet, data, timestamp, null));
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
  var map = headerMap_(sheet);
  // Keep the original timestamp and leave any extra columns untouched.
  var existing = sheet.getRange(row, 1, 1, map.width).getValues()[0];
  var values = donationRowValues_(sheet, data, null, existing);
  sheet.getRange(row, 1, 1, values.length).setValues([values]);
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
