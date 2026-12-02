'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, execFile } = require('node:child_process');
const { createServer, projectId, buildId } = require('./serve.js');
const URL_BASE = 'http://localhost:4173';

async function inspectServer(fetchImpl = globalThis.fetch) {
  try {
    const response = await fetchImpl(URL_BASE + '/__health', { signal: AbortSignal.timeout(2000) });
    if (response.ok) {
      const health = await response.json();
      if (health.app === 'cosmic-wish-local' && health.projectId !== projectId) return { kind: 'other' };
      if (health.app === 'cosmic-wish-local' && health.projectId === projectId && Number.isInteger(health.pid)) return { kind: health.buildId === buildId ? 'current' : 'outdated', pid: health.pid };
    }
    // Older releases have no health endpoint. Verify both their page and core file.
    const page = await fetchImpl(URL_BASE, { signal: AbortSignal.timeout(2000) });
    const html = await page.text();
    if (!page.ok || !/<title>(?:Cosmic|Forest) Wish/.test(html)) return { kind: 'other' };
    const core = await fetchImpl(URL_BASE + '/core.js', { signal: AbortSignal.timeout(2000) });
    if (!core.ok || await core.text() !== fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8')) return { kind: 'other' };
    return { kind: 'legacy' };
  } catch { return { kind: 'offline' }; }
}
function windowsListenerPID() {
  const output = execFileSync('netstat.exe', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
  const match = output.match(/^\s*TCP\s+127\.0\.0\.1:4173\s+\S+\s+LISTENING\s+(\d+)\s*$/mi);
  return match ? Number(match[1]) : null;
}
function openBrowser() {
  if (process.platform === 'win32') execFile('cmd.exe', ['/d', '/c', 'start', '', URL_BASE], { windowsHide: true }, error => { if (error) console.log('Open in your browser: ' + URL_BASE); });
}
async function start({ open = true } = {}) {
  const existing = await inspectServer();
  if (existing.kind === 'current') { console.log('Cosmic Wish is already running: ' + URL_BASE); if (open) openBrowser(); return null; }
  if (existing.kind === 'other') throw new Error('Port 4173 is being used by another application. It has not been stopped.');
  if (existing.kind === 'outdated' || existing.kind === 'legacy') {
    const pid = existing.pid || (process.platform === 'win32' ? windowsListenerPID() : null);
    if (!pid || pid === process.pid) throw new Error('Close the previous Cosmic Wish terminal, then open start.cmd again.');
    const checkedAgain = await inspectServer();
    if (!['legacy', 'outdated'].includes(checkedAgain.kind) || (checkedAgain.pid && checkedAgain.pid !== pid)) throw new Error('The running server changed. Please run start.cmd again.');
    console.log('Restarting the older Cosmic Wish server. Browser activity data will be preserved.');
    try { process.kill(pid); } catch { throw new Error('Could not restart the older server. Close its terminal window and open start.cmd again.'); }
  }
  let server;
  for (let attempt = 0; attempt < 20; attempt++) {
    server = createServer();
    try { await new Promise((resolve, reject) => { server.once('error', reject); server.listen(4173, '127.0.0.1', resolve); }); break; }
    catch (error) {
      if (error.code !== 'EADDRINUSE' || !['legacy', 'outdated'].includes(existing.kind) || attempt === 19) throw error;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
  console.log('Cosmic Wish ready: ' + URL_BASE + '\nKeep this window open while using Cosmic Wish. Press Ctrl+C to stop.');
  if (open) openBrowser();
  return server;
}
if (require.main === module) start({ open: !process.argv.includes('--no-open') }).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { inspectServer, start };
