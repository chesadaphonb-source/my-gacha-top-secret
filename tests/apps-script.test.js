'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { receiver, payload } = require('./helpers/apps-script.js');

test('Apps Script setup creates output headers and a key without replacing existing rows', () => {
  const r = receiver({ SPREADSHEET_ID: 'test-book' });
  r.context.setup(); assert.equal(r.properties.API_TOKEN.length, 64); assert.equal(r.properties.SHEET_NAME, 'WishResults');
  const key = r.properties.API_TOKEN; r.context.setup(); assert.equal(r.properties.API_TOKEN, key); assert.equal(r.sheets.get('WishResults').rows.length, 1); assert.equal(r.locked, false);
});
test('Apps Script authenticates before accessing any spreadsheet', () => {
  const r = receiver(), input = payload(); input.token = 'incorrect';
  assert.equal(r.post(input).code, 'UNAUTHORIZED'); assert.equal(r.opens, 0); assert.equal(r.sheets.size, 0);
});
test('Apps Script appends Thai names and text IDs with all details', () => {
  const r = receiver(), receipt = r.post(payload());
  assert.equal(receipt.ok, true); assert.equal(receipt.appended, 2); assert.equal(receipt.duplicates, 0);
  const rows = r.sheets.get('WishResults').rows;
  assert.equal(rows.length, 3); assert.equal(rows[1][6], '0001'); assert.equal(rows[1][7], 'ผู้โชคดี 1'); assert.equal(rows[1][8], 'แผนก: ทีมสำรวจ'); assert.equal(r.locked, false);
});
test('retrying after a lost response acknowledges old rows without duplicates', () => {
  const r = receiver(), input = payload(); r.post(input);
  const receipt = r.post(input); assert.equal(receipt.ok, true); assert.equal(receipt.appended, 0); assert.equal(receipt.duplicates, 2); assert.equal(r.sheets.get('WishResults').rows.length, 3);
});
test('conflicting retries reject the entire batch, including new rows in the same request', () => {
  const r = receiver(), input = payload(); r.post(input);
  input.winners.unshift({ id: 'new-person', name: 'ใหม่', details: [] }); input.winners[1].name = 'เปลี่ยนผล';
  assert.equal(r.post(input).code, 'CONFLICT'); assert.equal(r.sheets.get('WishResults').rows.length, 3); assert.equal(r.locked, false);
});
test('invalid payloads and duplicate winner IDs never append rows', () => {
  for (const change of [p => { p.winners = []; }, p => { p.winners.push(p.winners[0]); }, p => { p.drawnAt = 'bad'; }, p => { p.version = 2; }, p => { p.sessionId = '=formula'; }]) {
    const r = receiver(), input = payload(); change(input); assert.equal(r.post(input).code, 'INVALID_REQUEST'); assert.equal(r.opens, 0);
  }
});
test('a busy sheet returns a retryable response without writing', () => {
  const r = receiver(); r.setLockAvailable(false); assert.equal(r.post(payload()).code, 'BUSY'); assert.equal(r.opens, 0);
});
test('existing unrelated sheet headers are preserved and rejected', () => {
  const r = receiver(); r.context.setup(); r.sheets.get('WishResults').rows[0][0] = 'Unrelated data';
  assert.equal(r.post(payload()).code, 'WRITE_FAILED'); assert.equal(r.sheets.get('WishResults').rows.length, 1);
});
test('spreadsheet formula strings are stored as text', () => {
  const r = receiver(), input = payload(1); input.winners[0].id = '=1+1'; input.winners[0].name = '+SUM(1,2)'; input.prize.name = '@formula';
  assert.equal(r.post(input).ok, true); const row = r.sheets.get('WishResults').rows[1];
  assert.equal(row[6], "'=1+1"); assert.equal(row[7], "'+SUM(1,2)"); assert.equal(row[5], "'@formula");
});
test('GET is a health check and exposes no credentials or winner data', () => {
  const r = receiver(), health = JSON.parse(r.context.doGet().text); assert.deepEqual(health, { ok: true, service: 'cosmic-wish', version: 1 }); assert.equal(r.opens, 0);
});
