/* DOM-free rules, shared with the Node test suite. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WishCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const MAX_PEOPLE = 20000;
  const defaults = [
    ['Rank 5 (General)', 50, '#70d9da'], ['Rank 4 (Rare)', 30, '#8c9bff'],
    ['Rank 3 (Epic)', 15, '#c398ff'], ['Rank 2 (Vice)', 5, '#f2c879'], ['Rank 1 (Grand)', 3, '#f4d7a0']
  ];
  const uid = () => globalThis.crypto.randomUUID();
  function createState() {
    const prizes = defaults.map(([name, count, color]) => ({ id: uid(), name, count, color }));
    return { version: 1, revision: 0, sessionId: uid(), total: 0, participants: [], prizes, draws: [], selectedPrizeId: prizes[0].id, source: '', importedAt: null, pin: null };
  }
  function parseCSV(text, { reviewDuplicates = false } = {}) {
    text = text.replace(/^\uFEFF/, '');
    const rows = [], rowNumbers = [];
    let sheetRow = 1;
    let row = [], cell = '', quoted = false, closed = false;
    const pushCell = () => { row.push(cell.trim()); cell = ''; closed = false; };
    const pushRow = () => {
      pushCell();
      if (row.some(value => value !== '')) { rows.push(row); rowNumbers.push(sheetRow); }
      row = []; sheetRow++;
    };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') { quoted = false; closed = true; }
        else cell += ch;
      } else if (ch === ',') pushCell();
      else if (ch === '\r' || ch === '\n') { if (ch === '\r' && text[i + 1] === '\n') i++; pushRow(); }
      else if (ch === '"' && cell.trim() === '' && !closed) { cell = ''; quoted = true; }
      else if (closed && /\s/.test(ch)) continue;
      else if (closed || ch === '"') throw new Error('รูปแบบเครื่องหมายคำพูดใน CSV ไม่ถูกต้อง');
      else cell += ch;
    }
    if (quoted) throw new Error('CSV มีเครื่องหมายคำพูดที่ยังไม่ปิด');
    pushRow();
    if (rows.length < 2) throw new Error('CSV ต้องมีหัวตารางและรายชื่ออย่างน้อย 1 คน');
    const headers = rows.shift();
    rowNumbers.shift();
    if (headers.length < 2) throw new Error('ต้องมีอย่างน้อย 2 คอลัมน์: รหัส และชื่อ');
    if (headers.some(h => !h) || new Set(headers).size !== headers.length) throw new Error('หัวคอลัมน์ต้องไม่ว่างและไม่ซ้ำกัน');
    if (rows.length > MAX_PEOPLE) throw new Error('รองรับผู้เข้าร่วมสูงสุด 20,000 คนต่อกิจกรรม');
    const ids = new Map(), participants = [], duplicates = [];
    rows.forEach((values, index) => {
      const number = rowNumbers[index];
      if (values.length !== headers.length) throw new Error(`แถวที่ ${number} มี ${values.length} คอลัมน์ หัวตารางมี ${headers.length} คอลัมน์`);
      const [id, name] = values;
      if (!id || !name) throw new Error(`แถวที่ ${number} กรุณากรอกรหัสและชื่อให้ครบ`);
      const first = ids.get(id);
      if (first !== undefined) {
        const original = rowNumbers[first];
        if (!values.every((value, i) => value === rows[first][i])) {
          throw new Error(`แถวที่ ${original} และ ${number} ใช้รหัสเดียวกัน แต่ชื่อหรือรายละเอียดต่างกัน กรุณาตรวจสองแถวนี้ก่อนนำเข้า`);
        }
        if (!reviewDuplicates) throw new Error(`พบรหัสซ้ำในแถวที่ ${original} และ ${number} กรุณาตรวจรายชื่อก่อนโหลด`);
        duplicates.push({ original, repeated: number });
        return;
      }
      ids.set(id, index);
      participants.push({ id, name, details: values.slice(2).map((value, i) => ({ label: headers[i + 2], value })).filter(d => d.value && d.value !== '-') });
    });
    const result = { headers, participants };
    return reviewDuplicates ? { ...result, rowCount: rows.length, duplicates } : result;
  }
  function normalizeSheetURL(value) {
    let url;
    try { url = new URL(value); } catch { throw new Error('กรุณาใส่ลิงก์ CSV ที่ถูกต้อง'); }
    if (url.protocol !== 'https:') throw new Error('ลิงก์ CSV ต้องเริ่มต้นด้วย https://');
    if (url.hostname === 'docs.google.com') {
      if (/\/pub(?:html)?\/?$/.test(url.pathname)) {
        const tab = new URLSearchParams(url.hash.slice(1)).get('gid');
        if (tab && !url.searchParams.has('gid')) url.searchParams.set('gid', tab);
        url.hash = '';
        url.pathname = url.pathname.replace(/pubhtml\/?$/, 'pub'); url.searchParams.set('output', 'csv');
      } else {
        const match = url.pathname.match(/^\/spreadsheets\/d\/([^/]+)(?:\/|$)/);
        if (match && match[1] !== 'e') {
          const gid = url.searchParams.get('gid') || new URLSearchParams(url.hash.slice(1)).get('gid') || '0';
          url = new URL(`https://docs.google.com/spreadsheets/d/${match[1]}/gviz/tq`);
          url.searchParams.set('tqx', 'out:csv'); url.searchParams.set('gid', gid);
          url.searchParams.set('headers', '1');
        }
      }
    }
    return url.href;
  }
  function awarded(state, prizeId) { return state.draws.filter(d => d.prize.id === prizeId).reduce((sum, d) => sum + d.winners.length, 0); }
  function remaining(state, prize) { return Math.max(0, prize.count - awarded(state, prize.id)); }
  function randomIndex(max) {
    if (!Number.isInteger(max) || max < 1 || max > MAX_PEOPLE) throw new Error('ขนาดกลุ่มสุ่มไม่ถูกต้อง');
    const buffer = new Uint32Array(1), limit = Math.floor(0x100000000 / max) * max;
    do { globalThis.crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
    return buffer[0] % max;
  }
  function makeDraw(state, prizeId, pick = randomIndex) {
    const prize = state.prizes.find(p => p.id === prizeId);
    if (!prize) throw new Error('ไม่พบรางวัลที่เลือก');
    const count = remaining(state, prize);
    if (!count) throw new Error('รางวัลนี้สุ่มครบแล้ว');
    if (state.participants.length < count) throw new Error(`ผู้มีสิทธิ์เหลือ ${state.participants.length} คน แต่ต้องใช้ ${count} คน กรุณาปรับจำนวนรางวัลก่อน`);
    const pool = state.participants.slice(), winners = [];
    for (let i = 0; i < count; i++) {
      const index = pick(pool.length);
      if (!Number.isInteger(index) || index < 0 || index >= pool.length) throw new Error('ค่าการสุ่มไม่ถูกต้อง');
      winners.push(pool[index]); pool[index] = pool[pool.length - 1]; pool.pop();
    }
    const draw = { id: uid(), sessionId: state.sessionId, at: new Date().toISOString(), prize: { ...prize }, winners };
    return { next: { ...state, participants: pool, draws: [...state.draws, draw] }, draw };
  }
  function validatePrize(prize, minimum = 0) {
    if (typeof prize.name !== 'string' || !prize.name.trim() || prize.name.length > 100) throw new Error('ชื่อรางวัลต้องมี 1–100 ตัวอักษร');
    if (!Number.isInteger(prize.count) || prize.count < 1 || prize.count > MAX_PEOPLE) throw new Error('จำนวนรางวัลต้องเป็นจำนวนเต็ม 1–20,000');
    if (prize.count < minimum) throw new Error(`จำนวนต้องไม่น้อยกว่าที่แจกแล้ว ${minimum} รางวัล`);
    if (!/^#[0-9a-f]{6}$/i.test(prize.color)) throw new Error('สีรางวัลไม่ถูกต้อง');
  }
  function validateBackup(state) {
    if (!state || state.version !== 1 || !Array.isArray(state.prizes) || !state.prizes.length || state.prizes.length > 200 || !Array.isArray(state.draws) || !Array.isArray(state.participants) || !Number.isInteger(state.total) || state.total < 0 || state.total > MAX_PEOPLE) throw new Error('ไฟล์สำรองกิจกรรมไม่ถูกต้อง');
    const ids = new Set(), prizeIds = new Set(), drawIds = new Set();
    state.prizes.forEach(p => { validatePrize(p); if (typeof p.id !== 'string' || !p.id || prizeIds.has(p.id)) throw new Error('รหัสรางวัลในไฟล์สำรองไม่ถูกต้อง'); prizeIds.add(p.id); });
    const checkPerson = p => {
      if (!p || typeof p.id !== 'string' || !p.id || typeof p.name !== 'string' || !p.name || !Array.isArray(p.details) || p.details.some(d => !d || typeof d.label !== 'string' || typeof d.value !== 'string') || ids.has(p.id)) throw new Error('รายชื่อในไฟล์สำรองไม่ถูกต้องหรือมีรหัสซ้ำ');
      ids.add(p.id);
    };
    state.participants.forEach(checkPerson);
    state.draws.forEach(d => {
      if (!d || typeof d.id !== 'string' || !d.id || drawIds.has(d.id) || !d.prize || !prizeIds.has(d.prize.id) || !Array.isArray(d.winners) || !d.winners.length || typeof d.at !== 'string' || !Number.isFinite(Date.parse(d.at))) throw new Error('ประวัติการสุ่มในไฟล์สำรองไม่ถูกต้อง');
      drawIds.add(d.id); validatePrize(d.prize); d.winners.forEach(checkPerson);
    });
    if (ids.size !== state.total) throw new Error('จำนวนผู้เข้าร่วมในไฟล์สำรองไม่ตรงกัน');
    state.prizes.forEach(p => { if (awarded(state, p.id) > p.count) throw new Error('จำนวนผู้ชนะเกินจำนวนรางวัล'); });
    return state;
  }
  function csvCell(value) {
    let text = String(value ?? '');
    if (/^[\s]*[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }
  function exportCSV(state) {
    const rows = [['รางวัล', 'รหัส', 'ชื่อ', 'รายละเอียด', 'เวลาสุ่ม']];
    state.draws.forEach(d => d.winners.forEach(p => rows.push([d.prize.name, p.id, p.name, p.details.map(x => `${x.label}: ${x.value}`).join(' | '), d.at])));
    return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
  }
  return { createState, parseCSV, normalizeSheetURL, awarded, remaining, randomIndex, makeDraw, validatePrize, validateBackup, exportCSV };
});
