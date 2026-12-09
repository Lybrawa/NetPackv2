import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { verifyTurnstile } from '../src/turnstile.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const reply = (data, seen = {}) => { globalThis.fetch = async (url, init) => { seen.url = url; seen.body = init.body; return { json: async () => data }; }; };
const env = { TURNSTILE_SECRET: 'secreto' };

test('sin secreto la verificación está apagada', async () => {
  globalThis.fetch = () => assert.fail('no debe llamar a Cloudflare');
  await verifyTurnstile({}, undefined);
});

test('sin token se rechaza sin llamar a Cloudflare', async () => {
  globalThis.fetch = () => assert.fail('no debe llamar a Cloudflare');
  await assert.rejects(verifyTurnstile(env, ''), { status: 400, field: 'captcha' });
});

test('token válido pasa y envía secreto, token e IP', async () => {
  const seen = {};
  reply({ success: true, action: 'login' }, seen);
  await verifyTurnstile(env, 'tok', '1.2.3.4');
  assert.match(seen.url, /siteverify$/);
  assert.equal(seen.body.get('secret'), 'secreto');
  assert.equal(seen.body.get('response'), 'tok');
  assert.equal(seen.body.get('remoteip'), '1.2.3.4');
});

test('token inválido o de otra acción se rechaza', async () => {
  reply({ success: false, 'error-codes': ['invalid-input-response'] });
  await assert.rejects(verifyTurnstile(env, 'tok'), { status: 400 });
  reply({ success: true, action: 'otra' });
  await assert.rejects(verifyTurnstile(env, 'tok'), { status: 400 });
});

test('si Cloudflare no responde se devuelve 503', async () => {
  globalThis.fetch = async () => { throw new Error('red'); };
  await assert.rejects(verifyTurnstile(env, 'tok'), { status: 503 });
});
