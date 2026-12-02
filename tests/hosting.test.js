'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { publicOrigin, hostedConfig } = require('../hosting-config.js');
const { createServer } = require('../serve.js');
const { startHosted } = require('../hosted.js');
const { receiver, payload } = require('./helpers/apps-script.js');
const ORIGIN = 'https://forest-wish.onrender.com', CUSTOM = 'https://draw.example.com';
const TARGET = 'https://script.google.com/macros/s/test-deployment/exec';

test('hosted configuration uses the Render port and exact HTTPS origins, while rejecting incomplete setup', () => {
  assert.deepEqual(hostedConfig({ PORT: '12345', RENDER_EXTERNAL_URL: ORIGIN, PUBLIC_ORIGIN: CUSTOM + '/' }), { host: '0.0.0.0', port: 12345, publicOrigins: [ORIGIN, CUSTOM] });
  assert.deepEqual(hostedConfig({ PUBLIC_ORIGIN: CUSTOM }).publicOrigins, [CUSTOM]);
  assert.deepEqual(hostedConfig({ RENDER_EXTERNAL_URL: ORIGIN, PUBLIC_ORIGIN: ORIGIN }).publicOrigins, [ORIGIN]);
  assert.throws(() => hostedConfig({}), /PUBLIC_ORIGIN/);
  for (const PORT of ['0', '-1', '65536', 'abc', '10000oops']) assert.throws(() => hostedConfig({ PORT, PUBLIC_ORIGIN: CUSTOM }), /PORT/);
  for (const origin of ['http://draw.example.com', 'https://*.example.com', CUSTOM + '/control', CUSTOM + '?key=secret', CUSTOM + '#section', 'https://user:password@draw.example.com', '*', 'https://draw.example.com\n']) assert.throws(() => publicOrigin(origin));
  assert.equal(publicOrigin(CUSTOM + '/'), CUSTOM);
});

async function host(t) {
  const r = receiver(); let outgoing = 0;
  const server = createServer(async (url, options) => { outgoing++; assert.equal(url, TARGET); return new Response(JSON.stringify(r.post(JSON.parse(options.body)))); }, { publicOrigins: [ORIGIN, CUSTOM] });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const request = (method, path, headers = {}, body) => new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: server.address().port, method, path, headers: { host: new URL(ORIGIN).host, ...headers } }, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }); req.on('error', reject); req.end(body);
  });
  const send = (headers = {}, data = payload(2), endpoint = TARGET) => request('POST', '/api/apps-script', { origin: ORIGIN, 'content-type': 'application/json', 'x-cosmic-wish': '1', ...headers }, JSON.stringify({ endpoint, payload: data }));
  return { r, request, send, get outgoing() { return outgoing; } };
}

test('HTTPS proxy supports Render and a configured custom domain with idempotent receipts', async t => {
  const app = await host(t), first = await app.send();
  assert.equal(first.status, 200); assert.equal(JSON.parse(first.body).appended, 2); assert.equal(first.headers['cache-control'], 'no-store');
  const retry = await app.send({ host: new URL(CUSTOM).host, origin: CUSTOM });
  assert.equal(retry.status, 200); assert.equal(JSON.parse(retry.body).duplicates, 2);
  assert.equal(app.r.sheets.get('WishResults').rows.length, 3);
});

test('hosted proxy rejects cross-site origins, mismatched Host and forged forwarded headers before sending data', async t => {
  const app = await host(t);
  const invalid = [
    { origin: 'https://evil.example' }, { origin: ORIGIN + '.evil.example' }, { origin: ORIGIN.replace('https:', 'http:') },
    { origin: 'null' }, { origin: '' }, { origin: 'http://localhost:4173', host: 'localhost:4173' },
    { host: 'evil.example' }, { host: 'evil.example', 'x-forwarded-host': new URL(ORIGIN).host, 'x-forwarded-proto': 'https' },
    { 'x-cosmic-wish': '' }, { 'content-type': 'text/plain' }
  ];
  for (const headers of invalid) assert.equal((await app.send(headers)).status, 403);
  assert.equal(app.outgoing, 0);
  assert.equal((await app.send({}, payload(2), 'https://evil.example/exec')).status, 502); assert.equal(app.outgoing, 0);
});

test('public service hides private source and health details, and caches only image assets', async t => {
  const app = await host(t), health = await app.request('GET', '/__health');
  assert.deepEqual(JSON.parse(health.body), { ok: true, app: 'forest-cosmic-wish', version: 2 });
  assert.equal((await app.request('GET', '/')).headers['cache-control'], 'no-store');
  for (const file of ['/hosted.js', '/hosting-config.js', '/serve.js', '/sheet-proxy.js', '/.env', '/.env.example', '/package.json', '/render.yaml', '/apps-script/Code.gs']) assert.equal((await app.request('GET', file)).status, 404);
  const image = await app.request('GET', '/assets/forest-bats-extra-v1.png');
  assert.equal(image.status, 200); assert.match(image.headers['cache-control'], /max-age=3600/); assert.ok(image.headers.etag);
  const cached = await app.request('GET', '/assets/forest-bats-extra-v1.png', { 'if-none-match': image.headers.etag });
  assert.equal(cached.status, 304); assert.equal(cached.body.length, 0);
});

test('hosted entrypoint binds the configured public port and serves a health check', async t => {
  const probe = http.createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening'); const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const server = await startHosted({ env: { PORT: String(port), RENDER_EXTERNAL_URL: ORIGIN } });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  assert.equal(server.address().address, '0.0.0.0'); assert.equal(server.address().port, port);
  assert.equal((await (await fetch(`http://127.0.0.1:${port}/__health`)).json()).ok, true);
});
