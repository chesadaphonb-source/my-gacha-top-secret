'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
function activity(people = 8, prizes = [3, 2]) {
  const s = C.createState();
  s.prizes = s.prizes.slice(0, prizes.length).map((p, i) => ({ ...p, count: prizes[i] }));
  s.selectedPrizeId = s.prizes[0].id;
  s.participants = C.parseCSV('id,name,dept\n' + Array.from({ length: people }, (_, i) => `${String(i + 1).padStart(3, '0')},คนที่ ${i + 1},IT`).join('\n')).participants;
  s.total = people; s.importedAt = new Date().toISOString(); return s;
}
test('CSV preserves leading zero IDs, Thai, quoted commas, escaped quotes and multiline cells', () => {
  const result = C.parseCSV('\uFEFFรหัส,ชื่อ,หมายเหตุ\r\n001,"สมชาย, ใจดี","ทีม ""A""\nชั้น 2"\r\n002,สมหญิง,ฝ่ายบัญชี\r\n');
  assert.equal(result.participants[0].id, '001');
  assert.equal(result.participants[0].name, 'สมชาย, ใจดี');
  assert.equal(result.participants[0].details[0].value, 'ทีม "A"\nชั้น 2');
  assert.equal(result.participants.length, 2);
});
test('CSV rejects duplicate IDs, missing fields, invalid quotes and duplicate headers', () => {
  for (const text of ['id,name\n1,A\n1,B', 'id,name\n,A', 'id,name\n1,', 'id,name,x\n1,A', 'id,name\n1,"A', 'id,id\n1,A', 'id,name\n1,"A"oops']) assert.throws(() => C.parseCSV(text));
});
test('CSV review counts the sheet rows, keeps one ticket per exact ID and reports the original rows', () => {
  const ids = Array.from({length:646}, (_,i)=>i+2);
  for (const [first,second] of [[3,8],[45,68],[61,568],[122,620],[35,647]]) ids[second-2] = first;
  const data = ['ID,Name', ...ids.map(id=>'00'+id+',Test '+id)].join('\r\n');
  assert.throws(()=>C.parseCSV(data),/รหัสซ้ำ/);
  const review = C.parseCSV(data,{reviewDuplicates:true});
  assert.equal(review.rowCount,646);
  assert.equal(review.participants.length,641);
  assert.equal(new Set(review.participants.map(p=>p.id)).size,641);
  assert.equal(review.duplicates.length,5);
  assert.deepEqual(review.duplicates.at(-1),{original:35,repeated:647});
  assert.equal(review.participants[0].id,'002');
});

test('duplicate review compares every field and preserves separate IDs with the same name', () => {
  const options={reviewDuplicates:true};
  const data='\uFEFFid,name,note\n\n01,คนแรก,"a\nb"\n02,คนแรก,-\n01, คนแรก ,"a\nb"\n01,คนแรก,"a\nb"\n';
  const review=C.parseCSV(data,options);
  assert.equal(review.rowCount,4);
  assert.equal(review.participants.length,2);
  assert.deepEqual(review.duplicates,[{original:3,repeated:5},{original:3,repeated:6}]);
  for (const value of ['01,ชื่ออื่น,"a\nb"','01,คนแรก,b']) {
    assert.throws(()=>C.parseCSV(data+value,options), /3 และ 7/);
  }
  assert.throws(()=>C.parseCSV('id,name,x\n1,A,-\n1,A,',options), /ต่างกัน/);
});

test('sheet import preserves published tab fragments and requests one header row',()=>{
  const published=new URL(C.normalizeSheetURL('https://docs.google.com/spreadsheets/d/e/abc/pubhtml#gid=62'));
  assert.equal(published.searchParams.get('gid'),'62');
  assert.equal(published.searchParams.get('output'),'csv');
  const normal=new URL(C.normalizeSheetURL('https://docs.google.com/spreadsheets/d/abc/edit#gid=12'));
  assert.equal(normal.searchParams.get('headers'),'1');
});

test('Google Sheet links preserve gid and normalize published HTML to CSV', () => {
  const normal = new URL(C.normalizeSheetURL('https://docs.google.com/spreadsheets/d/abc/edit#gid=123'));
  assert.equal(normal.pathname, '/spreadsheets/d/abc/gviz/tq'); assert.equal(normal.searchParams.get('gid'), '123');
  const published = new URL(C.normalizeSheetURL('https://docs.google.com/spreadsheets/d/e/xyz/pubhtml?gid=5&single=true'));
  assert.equal(published.pathname, '/spreadsheets/d/e/xyz/pub'); assert.equal(published.searchParams.get('output'), 'csv'); assert.equal(published.searchParams.get('gid'), '5');
  assert.throws(() => C.normalizeSheetURL('javascript:alert(1)'));
});
test('draw does not mutate the original state and consumes exactly the prize quota', () => {
  const original = activity(), snapshot = JSON.stringify(original);
  const { next, draw } = C.makeDraw(original, original.prizes[0].id, () => 0);
  assert.equal(JSON.stringify(original), snapshot); assert.equal(next.participants.length, 5); assert.equal(draw.winners.length, 3);
  assert.equal(C.awarded(next, original.prizes[0].id), 3);
  assert.throws(() => C.makeDraw(next, original.prizes[0].id), /ครบแล้ว/);
});
test('winner IDs never repeat across prize categories', () => {
  let s = activity(103, [50, 30, 15, 5, 3]);
  // activity creates up to five default categories.
  for (const p of s.prizes) s = C.makeDraw(s, p.id).next;
  const winners = s.draws.flatMap(d => d.winners);
  assert.equal(winners.length, 103); assert.equal(new Set(winners.map(p => p.id)).size, 103); assert.equal(s.participants.length, 0);
  C.validateBackup(s);
});
test('insufficient participants fails without consuming anyone', () => {
  const s = activity(2, [3]), snapshot = JSON.stringify(s);
  assert.throws(() => C.makeDraw(s, s.prizes[0].id), /ผู้มีสิทธิ์/); assert.equal(JSON.stringify(s), snapshot);
});
test('increasing a completed prize draws only the additional quota', () => {
  let s = activity(); s = C.makeDraw(s, s.prizes[0].id).next;
  s.prizes[0].count = 5;
  const result = C.makeDraw(s, s.prizes[0].id); assert.equal(result.draw.winners.length, 2); assert.equal(result.next.participants.length, 3);
  assert.throws(() => C.validatePrize({ ...s.prizes[0], count: 2 }, 3), /ไม่น้อยกว่า/);
});
test('backup round trip preserves pool and winners, rejects duplicate winners and quota tampering', () => {
  const s = activity(), drawn = C.makeDraw(s, s.prizes[0].id).next;
  assert.deepEqual(C.validateBackup(JSON.parse(JSON.stringify(drawn))), drawn);
  const duplicate = structuredClone(drawn); duplicate.participants[0] = duplicate.draws[0].winners[0];
  assert.throws(() => C.validateBackup(duplicate), /ซ้ำ/);
  const tampered = structuredClone(drawn); tampered.prizes[0].count = 1;
  assert.throws(() => C.validateBackup(tampered), /เกิน/);
  assert.throws(() => C.validateBackup({ version: 1 }));
});
test('export escapes quotes and protects spreadsheet formula cells', () => {
  const s = activity(1, [1]); s.participants[0].name = '=HYPERLINK("evil")';
  const { next } = C.makeDraw(s, s.prizes[0].id);
  const exported = C.exportCSV(next); assert.ok(exported.startsWith('\uFEFF')); assert.ok(exported.includes("'=") ); assert.ok(exported.includes('""evil""'));
});
test('crypto random index remains inside the requested pool', () => {
  for (const max of [1, 2, 103, 20000]) for (let i = 0; i < 50; i++) { const n = C.randomIndex(max); assert.ok(n >= 0 && n < max); }
  assert.throws(() => C.randomIndex(0)); assert.throws(() => C.randomIndex(20001));
});
