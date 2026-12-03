'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const S = require('../sheet-sync.js');
const { forward } = require('../sheet-proxy.js');
const { createServer } = require('../serve.js');
const { receiver, payload, TOKEN } = require('./helpers/apps-script.js');
const TARGET = 'https://script.google.com/macros/s/test-deployment/exec';
const response = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
function clientDraw(input) { return { id: input.drawId, sessionId: input.sessionId, at: input.drawnAt, prize: input.prize, winners: input.winners }; }

test('connection URLs reject arbitrary hosts, credentials, query keys and dev URLs', () => {
  assert.equal(S.endpoint(TARGET), TARGET);
  for (const url of ['http://script.google.com/macros/s/test/exec', 'https://evil.test/macros/s/test/exec', TARGET + '?token=secret', TARGET.replace('/exec', '/dev'), 'https://user:pass@script.google.com/macros/s/test/exec', 'https://script.google.com.evil.test/macros/s/test/exec']) assert.throws(() => S.endpoint(url));
});
test('client sends batches, checks acknowledgements and retries partial uploads idempotently', async () => {
  const r = receiver(), input = payload(105), draw = clientDraw(input); let failSecond = true, calls = 0;
  const fetchImpl = async (url, options) => {
    assert.equal(url, '/api/apps-script'); assert.equal(options.headers['X-Cosmic-Wish'], '1');
    const body = JSON.parse(options.body); calls++;
    if (calls === 2 && failSecond) return response({ ok: false, message: 'offline' });
    return response(r.post(body.payload));
  };
  const original = JSON.stringify(draw);
  await assert.rejects(S.sendDraw({ target: TARGET, token: TOKEN, sessionId: input.sessionId, draw, fetchImpl }), /offline/);
  assert.equal(r.sheets.get('WishResults').rows.length, 101); assert.equal(JSON.stringify(draw), original);
  failSecond = false;
  const receipt = await S.sendDraw({ target: TARGET, token: TOKEN, sessionId: input.sessionId, draw, fetchImpl });
  assert.equal(receipt.appended, 5); assert.equal(receipt.duplicates, 100); assert.equal(receipt.count, 105); assert.equal(r.sheets.get('WishResults').rows.length, 106);
  assert.equal(S.pending({ draws: [{ ...draw, sheetSync: receipt }] }, TARGET).length, 0);
  assert.equal(S.pending({ draws: [{ ...draw, sheetSync: receipt }] }, TARGET.replace('test-deployment', 'other')).length, 1);
});
test('client rejects mismatched acknowledgement instead of claiming success', async () => {
  const input = payload(1), draw = clientDraw(input);
  await assert.rejects(S.sendDraw({ target: TARGET, token: TOKEN, sessionId: input.sessionId, draw, fetchImpl: async () => response({ ok: true, sessionId: input.sessionId, drawId: 'wrong', acceptedIds: ['0001'], appended: 1, duplicates: 0 }) }), /ไม่ตรง/);
});
test('proxy follows the ContentService redirect with GET and never forwards the token body', async () => {
  const calls = [];
  const result = await forward(TARGET, { token: TOKEN }, async (url, options) => {
    calls.push({ url, options });
    return calls.length === 1 ? new Response(null, { status: 302, headers: { location: 'https://script.googleusercontent.com/macros/echo?one-time=1' } }) : response({ ok: true });
  });
  assert.equal(result.ok, true); assert.equal(calls[0].options.method, 'POST'); assert.equal(calls[1].options.method, 'GET'); assert.equal(calls[1].options.body, undefined);
});
test('proxy refuses non-Google redirects and login redirects before following them', async () => {
  for (const location of ['https://accounts.google.com/login', 'https://evil.test', 'http://script.googleusercontent.com/test']) {
    let calls = 0;
    await assert.rejects(forward(TARGET, {}, async () => { calls++; return new Response(null, { status: 302, headers: { location } }); }), /ปลายทาง/);
    assert.equal(calls, 1);
  }
});
test('HTTP server integrates with receiver and blocks cross-origin requests and source downloads', async t => {
  const r = receiver(); let outgoing = 0;
  const server = createServer(async (url, options) => { outgoing++; assert.equal(url, TARGET); return response(r.post(JSON.parse(options.body))); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const input = payload(2);
  const send = (origin, target = TARGET) => fetch(base + '/api/apps-script', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Cosmic-Wish': '1' }, body: JSON.stringify({ endpoint: target, payload: input }) });
  assert.equal((await fetch(base)).status, 200); assert.equal((await fetch(base + '/sheet-sync.js')).status, 200); assert.equal((await fetch(base + '/space-scene.js')).status, 200); assert.equal((await fetch(base + '/apps-script/Code.gs')).status, 404);
  for (const file of ['/appearance.js', '/forest-habitat.js', '/forest-scene.js', '/forest-reveal.js']) assert.equal((await fetch(base + file)).status, 200);
  const health = await (await fetch(base + '/__health')).json(); assert.equal(health.app, 'cosmic-wish-local'); assert.equal(health.version, 2);
  for (const file of ['/assets/cockpit-frame-v1.png', '/assets/pilot-seat-v1.png', '/assets/forest-clearing-v1.png', '/assets/forest-animals-v2.png', '/assets/forest-ecosystem-v1.png', '/assets/forest-fox-hunt-v1.png', '/assets/forest-flee-v1.png', '/assets/forest-sleep-extra-v1.png', '/assets/forest-drinking-v1.png', '/assets/forest-foreground-v1.png', '/assets/forest-sunset-v1.png', '/assets/forest-night-v1.png', '/assets/forest-bats-v1.png', '/assets/forest-bats-extra-v1.png', '/assets/forest-sleep-v1.png']) {
    const image = await fetch(base + file); assert.equal(image.status, 200); assert.equal(image.headers.get('content-type'), 'image/png');
    const bytes = Buffer.from(await image.arrayBuffer()); assert.equal(bytes.subarray(1, 4).toString(), 'PNG'); assert.equal(bytes[25], file.includes('forest-clearing')||file.includes('forest-sunset')||file.includes('forest-night') ? 2 : 6);
  }
  assert.equal((await fetch(base + '/assets/image-prompts.json')).status, 404);
  assert.equal((await fetch(base + '/assets/forest-image-prompts.json')).status, 404);
  assert.equal((await fetch(base + '/assets/forest-moonlit-v1-prompts.json')).status, 404);
  for (const file of ['/serve.js', '/sheet-proxy.js', '/launch.js']) assert.equal((await fetch(base + file)).status, 404);
  assert.equal((await send('https://evil.test')).status, 403); assert.equal(outgoing, 0);
  assert.equal((await send(base, 'https://evil.test')).status, 502); assert.equal(outgoing, 0);
  const receipt = await (await send(base)).json(); assert.equal(receipt.ok, true); assert.equal(receipt.appended, 2); assert.equal(outgoing, 1);
  const retried = await (await send(base)).json(); assert.equal(retried.duplicates, 2); assert.equal(r.sheets.get('WishResults').rows.length, 3);
});
