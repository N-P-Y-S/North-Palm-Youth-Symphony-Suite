/**
 * NPYS Donation Tracker — Google Apps Script Web App
 *
 * Setup:
 * 1. Use the Google Sheet named: NPYS GROK BOT OFFICE ADMINISTRATOR
 *    The donations tab should be named: Donation Tracker
 * 2. Extensions → Apps Script, paste this file, save.
 * 3. Deploy → New deployment → Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Copy the /exec URL into the NPYS Donation Tracker Settings screen.
 */

const SHEET_TITLE = "NPYS GROK BOT OFFICE ADMINISTRATOR";
const HEADERS = [
  "id",
  "timestamp",
  "date",
  "donorName",
  "address",
  "phone",
  "email",
  "amount",
  "paymentType",
  "description",
];

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Donation Tracker") || ss.getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  } else {
    const first = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
    if (String(first[0]).toLowerCase() !== "id") {
      sheet.insertRowBefore(1);
      sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    }
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function formatDate_(value) {
  if (!value) return "";
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value)) {
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return m + "/" + d + "/" + value.getFullYear();
  }
  return String(value);
}

function doGet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getSheet_();
  const values = sheet.getDataRange().getValues();
  const donations = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (!row[0] && !row[3]) continue;
    donations.push({
      id: String(row[0] || i),
      timestamp: row[1] ? new Date(row[1]).toISOString() : "",
      date: formatDate_(row[2]),
      donorName: String(row[3] || ""),
      address: String(row[4] || ""),
      phone: String(row[5] || ""),
      email: String(row[6] || ""),
      amount: String(row[7] || ""),
      paymentType: String(row[8] || ""),
      description: String(row[9] || ""),
    });
  }
  donations.sort(function (a, b) {
    return String(b.timestamp || b.date).localeCompare(String(a.timestamp || a.date));
  });
  return json_({
    ok: true,
    name: SHEET_TITLE,
    sheetTitle: ss.getName() || SHEET_TITLE,
    tabName: sheet.getName(),
    donations: donations,
  });
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const sheet = getSheet_();
    const id = Utilities.getUuid();
    const timestamp = new Date();
    sheet.appendRow([
      id,
      timestamp,
      data.date || "",
      data.donorName || "",
      data.address || "",
      data.phone || "",
      data.email || "",
      data.amount || "",
      data.paymentType || "",
      data.description || "",
    ]);
    return json_({
      ok: true,
      id: id,
      name: SHEET_TITLE,
      sheetTitle: SpreadsheetApp.getActiveSpreadsheet().getName() || SHEET_TITLE,
      tabName: sheet.getName(),
    });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}
