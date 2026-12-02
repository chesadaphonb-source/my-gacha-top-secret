'use strict';
// Local UI and optional Apps Script proxy. Activity data stays in browser IndexedDB.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { handleSheetProxy } = require('./sheet-proxy.js');
const { publicOrigin } = require('./hosting-config.js');
const projectId = crypto.createHash('sha256').update(process.platform === 'win32' ? __dirname.toLowerCase() : __dirname).digest('hex');
const buildId = crypto.createHash('sha256').update(['serve.js', 'sheet-proxy.js', 'sheet-sync.js', 'hosting-config.js'].map(name => fs.readFileSync(path.join(__dirname, name), 'utf8')).join('\n')).digest('hex');
function publicFiles() {
  const files = new Map([['/', ['index.html', 'text/html; charset=utf-8']], ['/index.html', ['index.html', 'text/html; charset=utf-8']]]);
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  // Read the page's asset list on each request: new UI files do not need a server restart.
  const types = { js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg' };
  for (const match of html.matchAll(/(?:src|href)="((?:assets\/)?[a-zA-Z0-9_-]+\.(js|css|png|webp|jpg))"/g)) {
    if (['serve.js', 'sheet-proxy.js', 'launch.js', 'hosted.js', 'hosting-config.js'].includes(match[1])) continue;
    if (match[1].startsWith('assets/') && ['js', 'css'].includes(match[2])) continue;
    files.set('/' + match[1], [match[1], types[match[2]]]);
  }
  return files;
}
function createServer(fetchImpl = globalThis.fetch, options = {}) {
const publicOrigins = (options.publicOrigins || []).map(publicOrigin);
const hosted = publicOrigins.length > 0;
return http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  let pathname;
  try { pathname = new URL(req.url, 'http://localhost').pathname; }
  catch { res.writeHead(400); res.end('Invalid URL'); return; }
  if (pathname === '/__health' && (req.method === 'GET' || req.method === 'HEAD')) {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify(hosted ? { ok: true, app: 'forest-cosmic-wish', version: 2 } : { app: 'cosmic-wish-local', version: 2, pid: process.pid, projectId, buildId })); return;
  }
  if (pathname === '/api/apps-script') { handleSheetProxy(req, res, fetchImpl, { publicOrigins }); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
  let file;
  try { file = publicFiles().get(pathname); } catch { res.writeHead(500); res.end('Could not read application files'); return; }
  if (!file) { res.writeHead(404); res.end('Not found'); return; }
  fs.readFile(path.join(__dirname, file[0]), (error, data) => {
    if (error) { res.writeHead(500); res.end('Could not read application file'); return; }
    if (hosted && file[1].startsWith('image/')) {
      const etag = '"' + crypto.createHash('sha256').update(data).digest('hex') + '"';
      res.setHeader('Cache-Control', 'public, max-age=3600'); res.setHeader('ETag', etag);
      if (req.headers['if-none-match'] === etag) { res.writeHead(304); res.end(); return; }
    }
    res.writeHead(200, { 'Content-Type': file[1] }); res.end(req.method === 'HEAD' ? undefined : data);
  });
});
}
if (require.main === module) {
const server = createServer();
server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? 'Port 4173 is in use. Close the previous Cosmic Wish server, or open http://localhost:4173' : error.message); process.exitCode = 1; });
server.listen(4173, '127.0.0.1', () => {
  console.log('Cosmic Wish ready: http://localhost:4173\nKeep this terminal open while using the app. Press Ctrl+C to stop.');
  if (process.argv.includes('--open') && process.platform === 'win32') {
    require('node:child_process').execFile('cmd.exe', ['/d', '/c', 'start', '', 'http://localhost:4173'], { windowsHide: true }, () => {});
  }
});
}
module.exports = { createServer, projectId, buildId };
