'use strict';
const { endpoint } = require('./sheet-sync.js');

async function readBody(req, limit = 2 * 1024 * 1024) {
  const chunks = []; let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > limit) throw new Error('ข้อมูลที่ส่งมีขนาดใหญ่เกิน 2 MB');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function readResponse(response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Apps Script ไม่ส่งคำตอบยืนยัน');
  const chunks = []; let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.length; if (bytes > 128 * 1024) throw new Error('คำตอบจาก Apps Script ใหญ่เกินกำหนด'); chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('Apps Script ไม่ตอบเป็น JSON กรุณาตรวจ URL /exec และสิทธิ์เข้าถึง Web app'); }
}
async function forward(target, payload, fetchImpl) {
  const signal = AbortSignal.timeout(35000);
  let url = endpoint(target);
  let options = { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'manual', signal };
  for (let hop = 0; hop < 4; hop++) {
    const response = await fetchImpl(url, options);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location'); await response.body?.cancel();
      const next = new URL(location || '', url);
      // ContentService redirects to this host. Never forward the secret in a redirected POST.
      if (![301, 302, 303].includes(response.status) || next.protocol !== 'https:' || next.hostname !== 'script.googleusercontent.com' || next.port || next.username || next.password) throw new Error('Apps Script เปลี่ยนปลายทางไม่ถูกต้อง กรุณา Deploy ให้เข้าถึงได้โดยไม่ต้องล็อกอิน');
      url = next.href; options = { method: 'GET', redirect: 'manual', signal }; continue;
    }
    if (!response.ok) { await response.body?.cancel(); throw new Error(`Apps Script ตอบ HTTP ${response.status} กรุณาตรวจการ Deploy`); }
    return readResponse(response);
  }
  throw new Error('Apps Script เปลี่ยนปลายทางหลายครั้งเกินไป');
}
function trustedOrigin(req, publicOrigins = []) {
  const host = req.headers.host || '', origin = req.headers.origin;
  if (publicOrigins.length) return publicOrigins.some(allowed => origin === allowed && host.toLowerCase() === new URL(allowed).host);
  return /^(localhost|127\.0\.0\.1):\d+$/.test(host) && origin === `http://${host}`;
}
async function handleSheetProxy(req, res, fetchImpl = globalThis.fetch, { publicOrigins = [] } = {}) {
  const reply = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
  if (req.method !== 'POST') { reply(405, { ok: false, message: 'ใช้ POST เท่านั้น' }); return; }
  if (!trustedOrigin(req, publicOrigins) || req.headers['x-cosmic-wish'] !== '1' || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) { reply(403, { ok: false, message: 'คำขอต้องมาจากหน้าเว็บของระบบนี้' }); return; }
  try {
    const body = await readBody(req);
    const target = endpoint(body.endpoint);
    if (!body.payload || typeof body.payload !== 'object' || Array.isArray(body.payload)) throw new Error('รูปแบบผลสุ่มไม่ถูกต้อง');
    const receipt = await forward(target, body.payload, fetchImpl);
    reply(200, receipt);
  } catch (error) {
    const message = error.name === 'TimeoutError' ? 'Apps Script ตอบช้าเกินไป ผลในเครื่องยังอยู่ สามารถส่งซ้ำได้' : error instanceof SyntaxError ? 'รูปแบบคำขอ JSON ไม่ถูกต้อง' : error.message === 'fetch failed' ? 'เชื่อมต่อ Google ไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วส่งซ้ำ' : error.message;
    reply(502, { ok: false, message });
  }
}
module.exports = { handleSheetProxy, forward, trustedOrigin };
