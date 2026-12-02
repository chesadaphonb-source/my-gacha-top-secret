'use strict';
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const TOKEN = 'test-only-key-not-a-real-secret-1234567890';
function receiver(properties = { SPREADSHEET_ID: 'test-book', SHEET_NAME: 'WishResults', API_TOKEN: TOKEN }) {
  const sheets = new Map(); let locked = false, lockAvailable = true, opens = 0;
  function makeSheet() {
    const sheet = { rows: [], capacity: 1000, columns: 26, getLastRow() { return this.rows.length; }, getMaxRows() { return this.capacity; }, getMaxColumns() { return this.columns; }, insertRowsAfter(index, count) { this.capacity += count; }, insertColumnsAfter(index, count) { this.columns += count; }, setFrozenRows() {} };
    sheet.getRange = (row, col, height, width) => ({
      setNumberFormat() { return this; },
      getValues() { return Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => sheet.rows[row - 1 + i]?.[col - 1 + j] ?? '')); },
      setValues(values) { for (let i = 0; i < height; i++) { const target = sheet.rows[row - 1 + i] ||= []; for (let j = 0; j < width; j++) target[col - 1 + j] = values[i][j]; } return this; }
    });
    return sheet;
  }
  const context = {
    console: { log() {}, error() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => properties[key] || null, setProperty: (key, value) => { properties[key] = value; } }) },
    Utilities: { getUuid: crypto.randomUUID, DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (algorithm, text) => [...crypto.createHash(algorithm).update(text).digest()].map(b => b > 127 ? b - 256 : b) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
    LockService: { getScriptLock: () => ({ tryLock() { if (!lockAvailable || locked) return false; locked = true; return true; }, waitLock() { if (!this.tryLock()) throw new Error('busy'); }, releaseLock() { locked = false; } }) },
    SpreadsheetApp: { flush() {}, openById(id) { opens++; if (id !== 'test-book') throw new Error('not found'); return { getSheetByName: name => sheets.get(name), insertSheet(name) { const sheet = makeSheet(); sheets.set(name, sheet); return sheet; } }; } }
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../apps-script/Code.gs'), 'utf8'), context);
  return {
    context, properties, sheets, get opens() { return opens; }, get locked() { return locked; },
    setLockAvailable(value) { lockAvailable = value; },
    post(payload) { return JSON.parse(context.doPost({ postData: { contents: JSON.stringify(payload) } }).text); }
  };
}
function payload(count = 2) {
  return { version: 1, action: 'appendWinners', token: TOKEN, sessionId: 'session-test-001', drawId: 'draw-test-001', drawnAt: '2026-12-01T07:00:00.000Z', prize: { id: 'prize-test-001', name: 'รางวัลดวงดาว' }, winners: Array.from({ length: count }, (_, i) => ({ id: String(i + 1).padStart(4, '0'), name: `ผู้โชคดี ${i + 1}`, details: [{ label: 'แผนก', value: 'ทีมสำรวจ' }] })) };
}
module.exports = { receiver, payload, TOKEN };
