// Secure-by-default adapter. If the target portal already has Pleroma-style
// authentication, keep portal-auth-common.cjs beside this file. Otherwise,
// replace isAuthorisedImageRequest with the portal's own server-side session
// check. Never put a secret token in public browser JavaScript.
let portalAuth = null;
try {
  portalAuth = require('./portal-auth-common.cjs');
} catch (error) {
  if (error?.code !== 'MODULE_NOT_FOUND') throw error;
}

function getBearerToken(event) {
  const value = event?.headers?.authorization || event?.headers?.Authorization || '';
  return value.startsWith('Bearer ') ? value.slice(7).trim() : '';
}

function isLocalDevelopmentRequest(event) {
  const host = String(event?.headers?.host || event?.headers?.Host || '');
  const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host);
  return localHost && getBearerToken(event) === 'local-dev-bypass';
}

function isAuthorisedImageRequest(event) {
  if (portalAuth?.isAuthorisedPortalRequest) return portalAuth.isAuthorisedPortalRequest(event);
  return isLocalDevelopmentRequest(event);
}

function jsonResponse(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
    body: JSON.stringify(body)
  };
}

function unauthorizedResponse() {
  return jsonResponse(401, { error: 'Image upload authentication is not configured' }, { 'WWW-Authenticate': 'Bearer' });
}

module.exports = { isAuthorisedImageRequest, isLocalDevelopmentRequest, jsonResponse, unauthorizedResponse };
