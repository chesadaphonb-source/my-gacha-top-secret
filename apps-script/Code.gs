/** Cosmic Wish result receiver. Copy this file into Google Apps Script. */
var WISH_HEADERS = ['ReceivedAt', 'SessionId', 'DrawId', 'DrawnAt', 'PrizeId', 'Prize', 'ParticipantId', 'Name', 'Details', 'ReceiptKey', 'PayloadHash'];

/** Set SPREADSHEET_ID in Script Properties, then run setup once in the editor. */
function setup() {
  var properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty('SPREADSHEET_ID')) throw new Error('Set SPREADSHEET_ID in Project Settings > Script Properties first.');
  if (!properties.getProperty('API_TOKEN')) properties.setProperty('API_TOKEN', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  if (!properties.getProperty('SHEET_NAME')) properties.setProperty('SHEET_NAME', 'WishResults');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { wishSheet_(); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  console.log('Setup complete. Read API_TOKEN from Script Properties; do not publish it.');
}

/** A health check exposes no sheet contents or configuration. */
function doGet() { return wishJSON_({ ok: true, service: 'cosmic-wish', version: 1 }); }

function doPost(e) {
  try {
    var body = e && e.postData && e.postData.contents;
    if (typeof body !== 'string' || body.length > 1000000) return wishError_('INVALID_REQUEST', 'Invalid or oversized request.');
    var payload;
    try { payload = JSON.parse(body); } catch (error) { return wishError_('INVALID_REQUEST', 'Request must be JSON.'); }
    var token = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
    if (!token || token.length < 32) return wishError_('NOT_CONFIGURED', 'Run setup in the Apps Script editor first.');
    if (!payload || typeof payload.token !== 'string' || !wishEqual_(payload.token, token)) return wishError_('UNAUTHORIZED', 'Connection key is incorrect.');
    var input;
    try { input = wishValidate_(payload); } catch (error) { return wishError_('INVALID_REQUEST', error.message); }
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) return wishError_('BUSY', 'Sheet is busy. Retry the same draw.');
    try {
      var sheet = wishSheet_(), lastRow = sheet.getLastRow(), existing = Object.create(null);
      if (lastRow > 1) {
        sheet.getRange(2, 10, lastRow - 1, 2).getValues().forEach(function (row) { existing[String(row[0])] = String(row[1]); });
      }
      var rows = [], now = new Date().toISOString(), duplicates = 0;
      input.winners.forEach(function (person) {
        var key = wishDigest_(JSON.stringify([input.sessionId, input.drawId, person.id]));
        var hash = wishDigest_(JSON.stringify([input.prize.id, input.prize.name, input.drawnAt, person]));
        if (Object.prototype.hasOwnProperty.call(existing, key)) {
          if (existing[key] !== hash) throw new Error('CONFLICT');
          duplicates++; return;
        }
        rows.push([now, input.sessionId, input.drawId, input.drawnAt, input.prize.id, input.prize.name, person.id, person.name, person.details, key, hash].map(wishCell_));
      });
      // One range write per batch. Receipt hashes live in the same rows as results.
      if (rows.length) {
        var needed = lastRow + rows.length;
        if (needed > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), needed - sheet.getMaxRows());
        sheet.getRange(lastRow + 1, 1, rows.length, WISH_HEADERS.length).setNumberFormat('@').setValues(rows);
        SpreadsheetApp.flush();
      }
      return wishJSON_({ ok: true, version: 1, sessionId: input.sessionId, drawId: input.drawId, acceptedIds: input.winners.map(function (p) { return p.id; }), appended: rows.length, duplicates: duplicates });
    } catch (error) {
      if (error.message === 'CONFLICT') return wishError_('CONFLICT', 'An existing result has different data. Keep the original draw and contact the sheet owner.');
      console.error('Cosmic Wish: sheet write failed.');
      return wishError_('WRITE_FAILED', 'Could not write results. Check Script Properties, permissions and the result sheet headers.');
    } finally { lock.releaseLock(); }
  } catch (error) {
    return wishError_('SERVER_ERROR', 'Apps Script could not process this request. Check its execution log.');
  }
}

function wishValidate_(data) {
  if (data.version !== 1 || data.action !== 'appendWinners') throw new Error('Unsupported request version or action.');
  var identifier = function (value, field) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(value)) throw new Error(field + ' is invalid.');
    return value;
  };
  var text = function (value, field, max) {
    if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(field + ' is invalid.');
    return value;
  };
  var input = {
    sessionId: identifier(data.sessionId, 'sessionId'), drawId: identifier(data.drawId, 'drawId'),
    drawnAt: text(data.drawnAt, 'drawnAt', 40),
    prize: { id: identifier(data.prize && data.prize.id, 'prize.id'), name: text(data.prize && data.prize.name, 'prize.name', 100) }
  };
  if (!isFinite(Date.parse(input.drawnAt))) throw new Error('drawnAt is invalid.');
  if (!Array.isArray(data.winners) || !data.winners.length || data.winners.length > 100) throw new Error('Send 1–100 winners per batch.');
  var ids = Object.create(null);
  input.winners = data.winners.map(function (person) {
    if (!person) throw new Error('Winner is invalid.');
    var id = text(person.id, 'winner.id', 500), name = text(person.name, 'winner.name', 2000);
    if (Object.prototype.hasOwnProperty.call(ids, id)) throw new Error('Duplicate winner ID in request.');
    ids[id] = true;
    if (!Array.isArray(person.details) || person.details.length > 100) throw new Error('Winner details are invalid.');
    var details = person.details.map(function (detail) {
      if (!detail) throw new Error('Winner detail is invalid.');
      return text(detail.label, 'detail.label', 500) + ': ' + text(detail.value, 'detail.value', 10000);
    }).join(' | ');
    if (details.length > 45000) throw new Error('Winner details are too long.');
    return { id: id, name: name, details: details };
  });
  return input;
}

function wishSheet_() {
  var properties = PropertiesService.getScriptProperties(), id = properties.getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID is missing.');
  var book = SpreadsheetApp.openById(id), name = properties.getProperty('SHEET_NAME') || 'WishResults';
  var sheet = book.getSheetByName(name) || book.insertSheet(name);
  if (sheet.getMaxColumns() < WISH_HEADERS.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), WISH_HEADERS.length - sheet.getMaxColumns());
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, WISH_HEADERS.length).setValues([WISH_HEADERS]);
    sheet.setFrozenRows(1);
  } else {
    var header = sheet.getRange(1, 1, 1, WISH_HEADERS.length).getValues()[0];
    if (header.join('\u0000') !== WISH_HEADERS.join('\u0000')) throw new Error('Result sheet headers do not match. Use a new SHEET_NAME.');
  }
  return sheet;
}
function wishCell_(value) {
  var text = String(value);
  return /^[\s]*[=+\-@\t\r]/.test(text) ? "'" + text : text;
}
function wishDigest_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8).map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}
function wishEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0; for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function wishJSON_(data) { return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON); }
function wishError_(code, message) { return wishJSON_({ ok: false, code: code, message: message }); }
