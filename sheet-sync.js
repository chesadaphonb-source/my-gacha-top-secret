(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WishSheets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function endpoint(value) {
    let url;
    try { url = new URL(value); } catch { throw new Error('กรุณาใส่ URL Web app ของ Apps Script'); }
    if (url.protocol !== 'https:' || url.hostname !== 'script.google.com' || url.port || url.username || url.password || url.search || url.hash || !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname)) throw new Error('ใช้ URL https://script.google.com/macros/s/…/exec ที่ได้จาก Deploy');
    return url.href;
  }
  function isSent(draw, target) { return draw.sheetSync?.endpoint === target && draw.sheetSync?.count === draw.winners.length; }
  function pending(state, target) { return state.draws.filter(draw => !isSent(draw, target)); }
  async function sendDraw({ target, token, sessionId, draw, fetchImpl = globalThis.fetch }) {
    target = endpoint(target);
    if (typeof token !== 'string' || token.length < 32 || token.length > 256) throw new Error('คีย์เชื่อมต่อต้องมี 32–256 ตัวอักษร');
    let appended = 0, duplicates = 0;
    for (let i = 0; i < draw.winners.length; i += 100) {
      const winners = draw.winners.slice(i, i + 100);
      const payload = { version: 1, action: 'appendWinners', token, sessionId, drawId: draw.id, drawnAt: draw.at, prize: { id: draw.prize.id, name: draw.prize.name }, winners };
      const response = await fetchImpl('/api/apps-script', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cosmic-Wish': '1' }, body: JSON.stringify({ endpoint: target, payload }), signal: AbortSignal.timeout(45000) });
      let receipt;
      try { receipt = await response.json(); } catch { throw new Error('เซิร์ฟเวอร์ Local ตอบกลับไม่ถูกต้อง กรุณาเปิดด้วย start.cmd'); }
      if (!response.ok || !receipt?.ok) throw new Error(receipt?.message || 'ส่งผลเข้าชีตไม่สำเร็จ กรุณาลองใหม่');
      if (!Array.isArray(receipt.acceptedIds)) throw new Error('ใบยืนยันจาก Apps Script ไม่มีรายชื่อที่รับแล้ว กรุณาตรวจการ Deploy');
      const accepted = new Set(receipt.acceptedIds);
      if (receipt.sessionId !== sessionId || receipt.drawId !== draw.id || !Array.isArray(receipt.acceptedIds) || receipt.acceptedIds.length !== winners.length || accepted.size !== winners.length || winners.some(p => !accepted.has(p.id)) || !Number.isInteger(receipt.appended) || !Number.isInteger(receipt.duplicates) || receipt.appended < 0 || receipt.duplicates < 0 || receipt.appended + receipt.duplicates !== winners.length) throw new Error('ใบยืนยันจาก Apps Script ไม่ตรงกับผลที่ส่ง กรุณาตรวจการ Deploy');
      appended += receipt.appended; duplicates += receipt.duplicates;
    }
    return { endpoint: target, count: draw.winners.length, sentAt: new Date().toISOString(), appended, duplicates };
  }
  return { endpoint, isSent, pending, sendDraw };
});
