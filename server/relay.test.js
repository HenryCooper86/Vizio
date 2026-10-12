import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { once } from 'node:events';
import { createRelayServer } from './index.js';

const origin = 'https://vizio.bionicloud.net';
const defaultHeaders = {
  host: 'vizio.bionicloud.net', origin,
  'content-type': 'application/json', 'x-vizio-client': '1',
  'x-vizio-provider': 'openai', authorization: 'Bearer test-only-key',
};
const payload = JSON.stringify({ model: 'example-model', messages: [{ role: 'user', content: 'test' }] });
const jsonResponse = (body = { choices: [{ message: { content: 'ok' } }] }, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
async function fixture(t, options = {}) {
  const calls = [];
  const server = createRelayServer({ publicOrigin: origin, fetchImpl: async (...args) => { calls.push(args); return jsonResponse(); }, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const port = server.address().port;
  const send = (headers = {}, body = payload, path = '/api/ai', method = 'POST') => new Promise((resolve, reject) => {
    const h = { ...defaultHeaders, ...headers };
    for (const [key, value] of Object.entries(h)) if (value === undefined) delete h[key];
    const req = request({ hostname: '127.0.0.1', port, path, method, headers: h }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject); req.end(method === 'POST' ? body : undefined);
  });
  return { calls, send, port };
}

test('health needs no credential and declares no server key', async t => {
  const { send, calls, port } = await fixture(t);
  const res = await send({ host: `127.0.0.1:${port}`, authorization: undefined, origin: undefined }, undefined, '/api/ai/health', 'GET');
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(res.text), { enabled: true, keyConfigured: false });
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(calls.length, 0);
});

test('forwards provider-specific credentials only to fixed HTTPS endpoints', async t => {
  const { send, calls } = await fixture(t);
  for (const [provider, endpoint] of [
    ['openai', 'https://api.openai.com/v1/chat/completions'],
    ['anthropic', 'https://api.anthropic.com/v1/messages'],
    ['openrouter', 'https://openrouter.ai/api/v1/chat/completions'],
    ['deepseek', 'https://api.deepseek.com/chat/completions'],
  ]) {
    const res = await send({ 'x-vizio-provider': provider, 'x-api-key': 'anthropic-test-key', 'anthropic-version': '2023-06-01', cookie: 'private=1', 'x-custom': 'private' });
    assert.equal(res.status, 200);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(JSON.parse(res.text).choices[0].message.content, 'ok');
    const [target, init] = calls.at(-1);
    assert.equal(target, endpoint); assert.equal(init.method, 'POST'); assert.equal(init.redirect, 'manual');
    assert.equal(init.body.toString(), payload);
    assert.equal(init.headers.get('cookie'), null); assert.equal(init.headers.get('x-custom'), null);
    assert.equal(init.headers.get('authorization'), provider === 'anthropic' ? null : 'Bearer test-only-key');
    assert.equal(init.headers.get('x-api-key'), provider === 'anthropic' ? 'anthropic-test-key' : null);
    assert.equal(init.headers.get('anthropic-version'), provider === 'anthropic' ? '2023-06-01' : null);
  }
});

test('rejects missing or hostile origin, host, client header, and provider before forwarding', async t => {
  const { send, calls } = await fixture(t);
  for (const [headers, status] of [
    [{ origin: undefined }, 403], [{ origin: 'null' }, 403], [{ origin: 'https://evil.test' }, 403],
    [{ origin: `${origin}/` }, 403], [{ host: 'evil.test' }, 421],
    [{ host: 'evil.test', 'x-forwarded-host': 'vizio.bionicloud.net' }, 421],
    [{ 'x-vizio-client': undefined }, 403], [{ 'x-vizio-client': '2' }, 403],
    [{ 'x-vizio-provider': 'https://127.0.0.1/admin' }, 400], [{ 'x-vizio-provider': 'constructor' }, 400],
    [{ authorization: undefined }, 401], [{ authorization: 'Basic secret' }, 401],
    [{ 'x-vizio-provider': 'anthropic', 'x-api-key': undefined }, 401],
    [{ 'x-vizio-provider': 'anthropic', 'x-api-key': 'test', 'anthropic-version': 'malicious' }, 400],
    [{ 'content-type': 'text/plain' }, 415],
  ]) assert.equal((await send(headers)).status, status, JSON.stringify(headers));
  assert.equal(calls.length, 0);
});

test('accepts only exact routes and POST JSON objects with nonstreaming bodies', async t => {
  const { send, calls } = await fixture(t);
  assert.equal((await send({}, payload, '/api/ai', 'GET')).status, 405);
  assert.equal((await send({}, payload, '/api/ai', 'OPTIONS')).status, 405);
  for (const path of ['/api/ai?target=https://evil.test', '/api/ai/other']) assert.equal((await send({}, payload, path)).status, 404);
  for (const body of ['broken', 'null', '[]', '{"stream":true}']) assert.equal((await send({}, body)).status, 400);
  assert.equal(calls.length, 0);
});

test('development accepts explicit local frontend origins but never arbitrary local ports', async t => {
  const { send, port, calls } = await fixture(t, { publicOrigin: '' });
  for (const localOrigin of ['http://localhost:5173', 'http://127.0.0.1:5173']) {
    assert.equal((await send({ host: `127.0.0.1:${port}`, origin: localOrigin })).status, 200);
  }
  assert.equal((await send({ host: `127.0.0.1:${port}`, origin: 'http://localhost:9000' })).status, 403);
  assert.equal(calls.length, 2);
});

test('bounds incoming bytes for declared and chunked requests', async t => {
  const { send, calls } = await fixture(t, { maxRequestBytes: 128 });
  const body = JSON.stringify({ content: 'x'.repeat(256) });
  assert.equal((await send({ 'content-length': Buffer.byteLength(body) }, body)).status, 413);
  assert.equal((await send({ 'transfer-encoding': 'chunked' }, body)).status, 413);
  assert.equal(calls.length, 0);
});

test('rejects oversize, invalid JSON, and non-JSON upstream responses without leaking content', async t => {
  for (const response of [
    new Response('sensitive'.repeat(100), { headers: { 'content-type': 'application/json' } }),
    new Response('sensitive', { headers: { 'content-type': 'application/json' } }),
    new Response('sensitive', { headers: { 'content-type': 'text/html' } }),
  ]) {
    const { send } = await fixture(t, { maxResponseBytes: 128, fetchImpl: async () => response });
    const res = await send(); assert.equal(res.status, 502); assert.ok(!res.text.includes('sensitive'));
  }
});

test('normalizes upstream errors and rejects redirects without forwarding locations', async t => {
  for (const status of [301, 302, 307, 401, 403, 429, 500]) {
    const { send } = await fixture(t, { fetchImpl: async () => new Response('{"error":"sensitive"}', { status, headers: { location: 'https://evil.test' } }) });
    const res = await send();
    assert.equal(res.status, [401, 403, 429].includes(status) ? status : 502);
    assert.ok(!res.text.includes('sensitive')); assert.equal(res.headers.location, undefined);
  }
});

const waitingFetch = onStart => (_target, { signal }) => new Promise((_resolve, reject) => {
  onStart?.(signal);
  signal.addEventListener('abort', () => reject(signal.reason), { once: true });
});
test('times out upstream and aborts its fetch', async t => {
  let signal;
  const { send } = await fixture(t, { timeoutMs: 25, fetchImpl: waitingFetch(s => { signal = s; }) });
  assert.equal((await send()).status, 504); assert.equal(signal.aborted, true);
});

test('caps concurrent work and releases slot after timeout', async t => {
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  const { send } = await fixture(t, { maxConcurrent: 1, timeoutMs: 60, fetchImpl: waitingFetch(started) });
  const first = send(); await ready;
  const busy = await send(); assert.equal(busy.status, 429); assert.equal(busy.headers['retry-after'], '5');
  assert.equal((await first).status, 504);
  assert.equal((await send()).status, 504);
});

test('disconnecting the browser aborts upstream work and frees capacity', async t => {
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  const { send, port } = await fixture(t, { maxConcurrent: 1, timeoutMs: 100, fetchImpl: waitingFetch(started) });
  const req = request({ hostname: '127.0.0.1', port, path: '/api/ai', method: 'POST', headers: defaultHeaders });
  req.on('error', () => {}); req.end(payload);
  const signal = await ready;
  const aborted = new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
  req.destroy(); await aborted;
  assert.equal(signal.aborted, true);
  assert.equal((await send()).status, 504);
});

test('timeout covers stalled request uploads before contacting a provider', async t => {
  const { port, calls } = await fixture(t, { timeoutMs: 25 });
  const result = await new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path: '/api/ai', method: 'POST', headers: { ...defaultHeaders, 'content-length': '500' } }, res => {
      res.resume(); res.on('end', () => { resolve(res.statusCode); req.destroy(); });
    });
    req.on('error', reject); req.write('{');
  });
  assert.equal(result, 504); assert.equal(calls.length, 0);
});

test('timeout cancels a stalled upstream response body', async t => {
  let cancelled = false;
  const { send } = await fixture(t, { timeoutMs: 25, fetchImpl: async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode('{')); },
    cancel() { cancelled = true; },
  }), { headers: { 'content-type': 'application/json' } }) });
  assert.equal((await send()).status, 504); assert.equal(cancelled, true);
});

test('aborting an unfinished upload does not crash or consume relay capacity', async t => {
  const { port, send, calls } = await fixture(t, { timeoutMs: 100, maxConcurrent: 1 });
  const req = request({ hostname: '127.0.0.1', port, path: '/api/ai', method: 'POST', headers: { ...defaultHeaders, 'content-length': '500' } });
  req.on('error', () => {}); req.write('{');
  await new Promise(resolve => setTimeout(resolve, 10));
  req.destroy();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal((await send()).status, 200); assert.equal(calls.length, 1);
});

test('CLI entry starts when deployment current directory is a symlink', async t => {
  const { mkdtemp, symlink, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { spawn } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const directory = await mkdtemp(`${tmpdir()}/vizio-cli-`);
  t.after(() => rm(directory, { recursive: true, force: true }));
  await symlink(fileURLToPath(new URL('.', import.meta.url)), `${directory}/current`);
  // Keep the CLI test independent of an already-running dev relay, while
  // checking that production requested the mandated loopback address/port.
  const socketHook = `import { Server } from 'node:http'; import assert from 'node:assert/strict';
    const listen = Server.prototype.listen;
    Server.prototype.listen = function(port, host, ...args) {
      assert.equal(port, 3001); assert.equal(host, '127.0.0.1');
      return listen.call(this, 0, host, ...args);
    };`;
  const child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(socketHook)}`, `${directory}/current/index.js`], { env: { PATH: process.env.PATH }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => child.kill());
  let output = '';
  let errors = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { errors += chunk; });
  const status = await Promise.race([
    once(child, 'exit').then(([code]) => `exit:${code}`),
    once(child.stdout, 'data').then(() => 'started'),
  ]);
  assert.equal(status, 'started', errors);
  assert.match(output, /listening on 127\.0\.0\.1:3001/);
});

const presetRoutes = [
  ['anthropic','https://api.anthropic.com','/v1/messages'],
  ['openai','https://api.openai.com/v1','/chat/completions'],
  ['openrouter','https://openrouter.ai/api/v1','/chat/completions'],
  ['zai','https://api.z.ai/api/paas/v4','/chat/completions'],
  ['kimi','https://api.moonshot.ai/v1','/chat/completions'],
  ['deepseek','https://api.deepseek.com','/chat/completions'],
  ['bigmodel','https://open.bigmodel.cn/api/paas/v4','/chat/completions'],
  ['bigmodel-coding','https://open.bigmodel.cn/api/coding/paas/v4','/chat/completions'],
  ['zai-coding','https://api.z.ai/api/coding/paas/v4','/chat/completions'],
  ['kimi-code','https://api.kimi.com/coding/v1','/chat/completions'],
  ['minimax','https://api.minimax.io/v1','/chat/completions'],
  ['minimax-token','https://api.minimax.io/v1','/chat/completions'],
  ['qwen','https://dashscope-intl.aliyuncs.com/compatible-mode/v1','/chat/completions'],
  ['gemini','https://generativelanguage.googleapis.com/v1beta/openai','/chat/completions'],
  ['groq','https://api.groq.com/openai/v1','/chat/completions'],
  ['mistral','https://api.mistral.ai/v1','/chat/completions'],
];
test('routes each preset explicitly and preserves its credential protocol', async t=>{
  const {send,calls}=await fixture(t);
  for (const [provider,base,path] of presetRoutes) {
    const res=await send({'x-vizio-provider':provider,'x-vizio-base-url':base,'x-api-key':'anthropic-test-key','anthropic-version':'2023-06-01'});
    assert.equal(res.status,200,provider);
    const [target,init]=calls.at(-1);
    assert.equal(target,base+path);
    assert.equal(init.headers.get(provider==='anthropic'?'x-api-key':'authorization'),provider==='anthropic'?'anthropic-test-key':'Bearer test-only-key');
    assert.equal(init.headers.get('user-agent'),'Vizio/0.2');
  }
});
test('discovers models with GET, auth, no body and derived paths', async t=>{
  const {send,calls}=await fixture(t);
  for (const provider of ['anthropic','openai','openrouter','kimi','deepseek','kimi-code','qwen','gemini','groq','mistral']) {
    const [_,base]=presetRoutes.find(([id])=>id===provider);
    const res=await send({'x-vizio-provider':provider,'x-vizio-base-url':base,'x-api-key':'anthropic-test-key','anthropic-version':'2023-06-01'},'', '/api/ai/models','GET');
    assert.equal(res.status,200,provider);
    assert.equal(calls.at(-1)[0],base+(provider==='anthropic'?'/v1/models':'/models'));
    assert.equal(calls.at(-1)[1].method,'GET'); assert.equal(calls.at(-1)[1].body,undefined);
  }
  assert.equal((await send({'x-vizio-provider':'bigmodel'},'', '/api/ai/models','GET')).status,400);
  assert.equal((await send({},payload,'/api/ai/models','POST')).status,405);
});
test('uses approved regional bases and exact operator-configured bases only',async t=>{
  const {send,calls}=await fixture(t,{baseUrls:['https://compatible.example/v1']});
  for (const [provider,base] of [['kimi-code','https://api.kimi.ai/coding/v1'],['minimax-token','https://api.minimaxi.com/v1'],['qwen','https://dashscope-us.aliyuncs.com/compatible-mode/v1'],['openai','https://compatible.example/v1']]) {
    assert.equal((await send({'x-vizio-provider':provider,'x-vizio-base-url':base})).status,200);
    assert.equal(calls.at(-1)[0],base+'/chat/completions');
  }
  const before=calls.length;
  for(const base of ['https://api.openai.com.evil.test/v1','https://secret@api.openai.com/v1','https://api.openai.com/v1?key=secret','https://api.openai.com/v1#x','https://api.openai.com/v1/chat/completions','https://compatible.example/other','https://api.openai.com/v1/../v1','https://api.openai.com/v1%2f']) {
    const res=await send({'x-vizio-base-url':base}); assert.equal(res.status,400,base); assert.ok(!res.text.includes('secret'));
  }
  assert.equal(calls.length,before);
});
test('model discovery preserves limits, sanitized auth errors, redirects and timeouts',async t=>{
  for (const status of [301,401,403,429]) {
    const {send}=await fixture(t,{fetchImpl:async()=>new Response('private-key',{status,headers:{location:'https://evil.test'}})});
    const res=await send({},'', '/api/ai/models','GET'); assert.equal(res.status,status===301?502:status); assert.ok(!res.text.includes('private-key'));
  }
  const {send}=await fixture(t,{timeoutMs:25,fetchImpl:waitingFetch()});
  assert.equal((await send({},'', '/api/ai/models','GET')).status,504);
});
