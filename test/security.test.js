import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enforceTransport, withSecurityHeaders, rateLimit } from '../src/security.js';

const go = (href, init = {}, cf) => { const r = new Request(href, init); if (cf) Object.defineProperty(r, 'cf', { value: cf }); return [r, new URL(href)]; };

test('HTTP se redirige a HTTPS con 301 conservando ruta y consulta', () => {
  const res = enforceTransport(...go('http://netpack.test/api/public/info?x=1'));
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://netpack.test/api/public/info?x=1');
});

test('un POST por HTTP se rechaza en vez de reenviarse', () => {
  assert.equal(enforceTransport(...go('http://netpack.test/api/auth/login', { method: 'POST' })).status, 403);
});

test('localhost (wrangler dev) no se redirige', () => {
  assert.equal(enforceTransport(...go('http://localhost:8787/')), null);
});

test('TLS 1.0 y 1.1 se rechazan; 1.2 y 1.3 pasan', () => {
  assert.equal(enforceTransport(...go('https://netpack.test/', {}, { tlsVersion: 'TLSv1' })).status, 426);
  assert.equal(enforceTransport(...go('https://netpack.test/', {}, { tlsVersion: 'TLSv1.1' })).status, 426);
  assert.equal(enforceTransport(...go('https://netpack.test/', {}, { tlsVersion: 'TLSv1.2' })), null);
  assert.equal(enforceTransport(...go('https://netpack.test/', {}, { tlsVersion: 'TLSv1.3' })), null);
});

test('las respuestas de la API llevan HSTS, nosniff y CSP sin tocar las que ya traen', () => {
  const res = withSecurityHeaders(new Response('{}', { headers: { 'cache-control': 'no-store', 'referrer-policy': 'origin' } }));
  assert.match(res.headers.get('strict-transport-security'), /max-age=31536000/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(res.headers.get('referrer-policy'), 'origin');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

const limiter = ok => ({ calls: [], async limit(o) { this.calls.push(o.key); return { success: ok }; } });

test('el login usa su propio límite por IP y responde 429 al pasarse', async () => {
  const env = { RL_LOGIN: limiter(false), RL_API: limiter(true) };
  const [req, url] = go('https://netpack.test/api/auth/login', { method: 'POST', headers: { 'cf-connecting-ip': '1.2.3.4' } });
  await assert.rejects(rateLimit(env, req, url), { status: 429 });
  assert.deepEqual(env.RL_LOGIN.calls, ['RL_LOGIN:1.2.3.4']);
  assert.deepEqual(env.RL_API.calls, []);
});

test('el asistente de IA tiene su propio límite', async () => {
  const env = { RL_AI: limiter(true), RL_API: limiter(true) };
  await rateLimit(env, ...go('https://netpack.test/api/public/ask', { method: 'POST' }));
  assert.equal(env.RL_AI.calls.length, 1);
  assert.equal(env.RL_API.calls.length, 0);
});

test('sin bindings o con el limitador caído no se bloquea a nadie', async () => {
  await rateLimit({}, ...go('https://netpack.test/api/panel'));
  await rateLimit({ RL_API: { limit: async () => { throw new Error('x'); } } }, ...go('https://netpack.test/api/panel'));
});
