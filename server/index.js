import { createServer } from 'node:http';
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { providerById } from '../shared/assistant-providers.js';
const DEV_ORIGINS = ['http://127.0.0.1:5173', 'http://localhost:5173'];
class RelayError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const fail = (status, code, message) => { throw new RelayError(status, code, message); };
const isJSON = value => /^application\/json(?:\s*;|$)/i.test(value || '');
function respond(res, status, body) {
  if (res.destroyed) return;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(body));
}
function readRequest(req, limit, signal) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    const cleanup = () => {
      req.off('data', onData); req.off('end', onEnd); req.off('error', onError);
      signal.removeEventListener('abort', onAbort);
    };
    const onError = error => { cleanup(); req.resume(); reject(error); };
    const onAbort = () => onError(signal.reason);
    const tooLarge = () => onError(new RelayError(413, 'request_too_large', 'The assistant request exceeds the size limit.'));
    const onData = chunk => {
      size += chunk.length;
      if (size > limit) { tooLarge(); return; }
      chunks.push(chunk);
    };
    const onEnd = () => { cleanup(); resolve(Buffer.concat(chunks)); };
    if (Number(req.headers['content-length']) > limit) { tooLarge(); return; }
    if (signal.aborted) { onAbort(); return; }
    req.on('data', onData); req.on('end', onEnd); req.on('error', onError);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
async function readResponse(upstream, limit, signal) {
  const reader = upstream.body?.getReader();
  if (!reader) fail(502, 'invalid_response', 'The provider returned an invalid response.');
  const onAbort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', onAbort, { once: true });
  const chunks = [];
  let size = 0;
  try {
    if (Number(upstream.headers.get('content-length')) > limit) fail(502, 'response_too_large', 'The provider response exceeds the size limit.');
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > limit) fail(502, 'response_too_large', 'The provider response exceeds the size limit.');
      chunks.push(Buffer.from(value));
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { fail(502, 'invalid_response', 'The provider returned an invalid response.'); }
  } finally {
    signal.removeEventListener('abort', onAbort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function normalizeBase(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[%\\\s]/.test(value)) fail(400, 'invalid_base', 'Choose an approved provider Base URL.');
  let url;
  try { url = new URL(value); } catch { fail(400, 'invalid_base', 'Choose an approved provider Base URL.'); }
  const base = value.replace(/\/+$/, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.href.replace(/\/+$/, '') !== base)
    fail(400, 'invalid_base', 'Choose an approved provider Base URL.');
  return base;
}

/** Browser-owned keys are used only for this request. No credential state or logging. */
export function createRelayServer({
  baseUrls = [], publicOrigin = '', fetchImpl = globalThis.fetch, maxRequestBytes = 1024 * 1024,
  maxResponseBytes = 2 * 1024 * 1024, maxConcurrent = 8, timeoutMs = 90_000,
} = {}) {
  let publicURL;
  if (publicOrigin) {
    publicURL = new URL(publicOrigin);
    if (publicURL.protocol !== 'https:' || publicURL.origin !== publicOrigin) throw new Error('PUBLIC_ORIGIN must be an exact HTTPS origin.');
  }
  const customBases = new Set(baseUrls.map(normalizeBase));
  let active = 0;
  const server = createServer({ maxHeaderSize: 16 * 1024 }, async (req, res) => {
    try {
      const health = req.url === '/api/ai/health';
      const localHosts = [`127.0.0.1:${req.socket.localPort}`, `localhost:${req.socket.localPort}`];
      const allowedHosts = publicURL ? [publicURL.host, ...(health ? localHosts : [])] : [...localHosts, 'localhost:5173', '127.0.0.1:5173'];
      if (!allowedHosts.includes(req.headers.host)) fail(421, 'invalid_host', 'This host is not configured.');
      if (health && req.method === 'GET') { respond(res, 200, { enabled: true, keyConfigured: false }); return; }
      const models = req.url === '/api/ai/models';
      if (req.url !== '/api/ai' && !models) fail(404, 'not_found', 'Not found.');
      const method = models ? 'GET' : 'POST';
      if (req.method !== method) { res.setHeader('allow', method); fail(405, 'method_not_allowed', 'Use the supported request method.'); }
      const allowedOrigins = publicURL ? [publicOrigin] : DEV_ORIGINS;
      if (!allowedOrigins.includes(req.headers.origin) || req.headers['x-vizio-client'] !== '1') fail(403, 'vizio_policy', 'Use the assistant from this website.');
      if (!isJSON(req.headers['content-type']) || (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity')) fail(415, 'invalid_content_type', 'Use uncompressed application/json.');
      const provider = req.headers['x-vizio-provider'];
      const spec = providerById(provider);
      if (!spec) fail(400, 'invalid_provider', 'Choose a supported provider.');
      if (models && !spec.modelList) fail(400, 'models_unsupported', 'Enter a model ID manually for this provider.');
      const base = normalizeBase(req.headers['x-vizio-base-url'] ?? spec.baseUrl);
      if (![spec.baseUrl, ...spec.baseUrls].includes(base) && !customBases.has(base)) fail(400, 'invalid_base', 'This Base URL is not enabled by the server operator.');
      const target = base + (models ? (spec.adapter === 'anthropic' ? '/v1/models' : '/models') : spec.adapter === 'anthropic' ? '/v1/messages' : '/chat/completions');
      const headers = new Headers({ 'content-type': 'application/json', accept: 'application/json' });
      headers.set('user-agent', 'Vizio/0.2');
      if (spec.adapter === 'anthropic') {
        const key = req.headers['x-api-key'];
        if (!key || !/^[\x21-\x7e]{1,4096}$/.test(key)) fail(401, 'missing_key', 'Enter your provider API key in assistant settings.');
        if (req.headers['anthropic-version'] !== '2023-06-01') fail(400, 'invalid_version', 'Use the supported Anthropic API version.');
        headers.set('x-api-key', key); headers.set('anthropic-version', '2023-06-01');
      } else {
        const credential = req.headers.authorization;
        if (!credential || !/^Bearer [\x21-\x7e]{1,4096}$/.test(credential)) fail(401, 'missing_key', 'Enter your provider API key in assistant settings.');
        headers.set('authorization', credential);
      }
      if (active >= maxConcurrent) { res.setHeader('retry-after', '5'); fail(429, 'relay_busy', 'The assistant server is busy. Try again shortly.'); }
      active++;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new RelayError(504, 'provider_timeout', 'The assistant request timed out. Try again.')), timeoutMs);
      const disconnected = () => controller.abort(new Error('Client disconnected'));
      req.on('aborted', disconnected); res.on('close', disconnected);
      try {
        const body = await readRequest(req, maxRequestBytes, controller.signal);
        let parsed;
        if (!models) {
        try { parsed = JSON.parse(body.toString('utf8')); }
        catch { fail(400, 'invalid_json', 'The request must contain valid JSON.'); }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || (parsed.stream !== undefined && parsed.stream !== false)) fail(400, 'invalid_request', 'Use a JSON object with streaming disabled.');
        } else if (body.length) fail(400, 'invalid_request', 'Model discovery does not accept a body.');
        const upstream = await fetchImpl(target, { method, headers, ...(models ? {} : {body}), redirect: 'manual', signal: controller.signal });
        if (!upstream.ok || !isJSON(upstream.headers.get('content-type'))) {
          await upstream.body?.cancel();
          if (upstream.status === 401 || upstream.status === 403) fail(upstream.status, 'provider_auth', 'The provider rejected this API key or its permissions.');
          if (upstream.status === 429) fail(429, 'provider_limit', 'The provider rate or usage limit was reached.');
          fail(502, 'provider_error', 'The provider could not complete the request. Check your model and provider settings.');
        }
        const result = await readResponse(upstream, maxResponseBytes, controller.signal);
        respond(res, 200, result);
      } catch (error) {
        if (controller.signal.aborted) throw controller.signal.reason;
        throw error;
      } finally {
        clearTimeout(timer); req.off('aborted', disconnected); res.off('close', disconnected); active--;
      }
    } catch (error) {
      // Never include provider response bodies, request bodies, URLs, or credentials in errors/logs.
      const safe = error instanceof RelayError ? error : new RelayError(502, 'provider_unavailable', 'The provider is unavailable. Try again later.');
      req.resume();
      respond(res, safe.status, { error: { code: safe.code, message: safe.message } });
    }
  });
  server.requestTimeout = timeoutMs + 5_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('Vizio AI relay requires Node.js 20 or newer.');
  const publicOrigin = process.env.PUBLIC_ORIGIN || '';
  if (process.env.NODE_ENV === 'production' && !publicOrigin) throw new Error('PUBLIC_ORIGIN is required in production.');
  const baseUrls = (process.env.AI_BASE_URLS || '').split(',').map(value => value.trim()).filter(Boolean);
  const server = createRelayServer({ publicOrigin, baseUrls });
  server.listen(3001, '127.0.0.1', () => console.log('Vizio AI relay listening on 127.0.0.1:3001 (no server keys).'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
    server.close();
    server.closeAllConnections();
  });
}
