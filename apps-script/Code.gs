// BJ Tracker — server side.
// Stores entries in the "Log" tab of the BJ Tracker spreadsheet.

var SPREADSHEET_ID = '1AwTdqhMRbMbEguA-9auxmKRELgvUa-Yl987v6PyC6cY';
var TAB = 'Log';

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('BJ Tracker')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function getSheet_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sh = ss.getSheetByName(TAB);
  if (!sh) {
    sh = ss.insertSheet(TAB);
    sh.appendRow(['id', 'date', 'massage', 'into', 'bj']);
  }
  return sh;
}

function normDate_(v, tz) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  }
  return String(v);
}

function getEntries() {
  var sh = getSheet_();
  var tz = sh.getParent().getSpreadsheetTimeZone();
  var vals = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    var r = vals[i];
    if (!r[0]) continue;
    out.push({
      id: String(r[0]),
      date: normDate_(r[1], tz),
      massage: r[2] === true,
      into: r[3] === true,
      bj: r[4] === true
    });
  }
  return out;
}

function addEntry(entry) {
  var sh = getSheet_();
  sh.appendRow([
    String(entry.id),
    String(entry.date),
    entry.massage === true,
    entry.into === true,
    entry.bj === true
  ]);
  return getEntries();
}

function findRow_(sh, id) {
  var ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

function setField(id, field, value) {
  var cols = { massage: 3, into: 4, bj: 5 };
  if (!cols[field]) throw new Error('Unknown field');
  var sh = getSheet_();
  var row = findRow_(sh, id);
  if (row > 0) sh.getRange(row, cols[field]).setValue(value === true);
  return getEntries();
}

function removeEntry(id) {
  var sh = getSheet_();
  var row = findRow_(sh, id);
  if (row > 0) sh.deleteRow(row);
  return getEntries();
}
