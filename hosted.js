'use strict';
const { createServer } = require('./serve.js');
const { hostedConfig } = require('./hosting-config.js');
async function startHosted({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const config = hostedConfig(env);
  const server = createServer(fetchImpl, { publicOrigins: config.publicOrigins });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, () => { server.removeListener('error', reject); resolve(); });
  });
  return server;
}
if (require.main === module) {
  startHosted().then(server => {
    console.log(`Forest / Cosmic Wish listening on 0.0.0.0:${server.address().port}`);
    let shuttingDown = false;
    const stop = () => {
      if (shuttingDown) return; shuttingDown = true;
      server.close(() => process.exit(0)); server.closeIdleConnections?.();
      setTimeout(() => { server.closeAllConnections?.(); process.exit(1); }, 40000).unref();
    };
    process.on('SIGTERM', stop); process.on('SIGINT', stop);
  }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { startHosted };
