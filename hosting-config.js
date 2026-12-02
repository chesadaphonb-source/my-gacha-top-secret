'use strict';
function publicOrigin(value) {
  if (typeof value !== 'string' || /[\r\n\t]/.test(value)) throw new Error('Public origin must be an HTTPS URL');
  let url;
  try { url = new URL(value.trim()); } catch { throw new Error('Public origin must be an HTTPS URL'); }
  if (url.protocol !== 'https:' || !url.hostname || url.hostname.includes('*') || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Public origin must contain only an HTTPS hostname, with no path or credentials');
  return url.origin;
}
function hostedConfig(env = process.env) {
  const rawPort = env.PORT || '10000';
  if (!/^\d+$/.test(rawPort) || Number(rawPort) < 1 || Number(rawPort) > 65535) throw new Error('PORT must be between 1 and 65535');
  const values = [env.RENDER_EXTERNAL_URL, env.PUBLIC_ORIGIN].filter(value => typeof value === 'string' && value.trim());
  if (!values.length) throw new Error('Set PUBLIC_ORIGIN to the HTTPS website URL, or deploy on Render where RENDER_EXTERNAL_URL is provided automatically');
  return { host: '0.0.0.0', port: Number(rawPort), publicOrigins: [...new Set(values.map(publicOrigin))] };
}
module.exports = { publicOrigin, hostedConfig };
