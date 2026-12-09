import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { memo, cachedJson, bumpCache, clearMemory, invalidates } from '../src/cache.js';

// D1 mínimo: solo la tabla cache_version
function fakeEnv() {
  const state = { v: 0, reads: 0 };
  const DB = {
    prepare(sql) {
      return {
        first: async () => { state.reads++; return { v: state.v }; },
        run: async () => { if (/UPDATE cache_version/.test(sql)) state.v++; return {}; },
      };
    },
  };
  return { env: { DB }, state };
}
const ctxOf = env => ({ env, url: new URL('https://netpack.test/api/x') });

beforeEach(() => clearMemory());

test('memo reutiliza el resultado mientras dura y lo recalcula al vencer', async () => {
  let calls = 0;
  const fn = () => ++calls;
  assert.equal(await memo('k', 1000, fn, 0), 1);
  assert.equal(await memo('k', 1000, fn, 500), 1);
  assert.equal(await memo('k', 1000, fn, 1500), 2);
});

test('un error no se guarda: la siguiente consulta vuelve a intentar', async () => {
  let calls = 0;
  await assert.rejects(memo('e', 1000, () => { calls++; throw new Error('x'); }));
  assert.equal(await memo('e', 1000, () => { calls++; return 'ok'; }), 'ok');
  assert.equal(calls, 2);
});

test('la segunda consulta igual sale de la caché sin tocar la base', async () => {
  const { env } = fakeEnv();
  let calls = 0;
  const opts = { key: 'info', ttl: 600, versioned: true, browser: 60 };
  const r1 = await cachedJson(ctxOf(env), opts, () => ({ n: ++calls }));
  const r2 = await cachedJson(ctxOf(env), opts, () => ({ n: ++calls }));
  assert.equal(calls, 1);
  assert.deepEqual(await r2.json(), { n: 1 });
  assert.equal(r1.headers.get('x-netpack-cache'), 'miss');
  assert.equal(r2.headers.get('x-netpack-cache'), 'memoria');
});

test('un cambio en Administración invalida lo guardado', async () => {
  const { env } = fakeEnv();
  let calls = 0;
  const opts = { key: 'catalog:1', ttl: 300, versioned: true, pub: false };
  await cachedJson(ctxOf(env), opts, () => ({ n: ++calls }));
  await bumpCache(env);
  const r = await cachedJson(ctxOf(env), opts, () => ({ n: ++calls }));
  assert.deepEqual(await r.json(), { n: 2 });
});

test('lo público se puede cachear en Cloudflare; lo del personal solo en el navegador de quien lo pidió', async () => {
  const { env } = fakeEnv();
  const pubRes = await cachedJson(ctxOf(env), { key: 'a', ttl: 30, browser: 15 }, () => ({}));
  const privRes = await cachedJson(ctxOf(env), { key: 'b', ttl: 300, pub: false }, () => ({}));
  assert.equal(pubRes.headers.get('cache-control'), 'public, max-age=15, s-maxage=30');
  assert.equal(privRes.headers.get('cache-control'), 'private, max-age=0');
});

test('solo las escrituras de Administración y del perfil invalidan la caché', () => {
  assert.ok(invalidates('POST', '/api/admin/tariffs'));
  assert.ok(invalidates('PUT', '/api/admin/agencies/2'));
  assert.ok(invalidates('PUT', '/api/profile'));
  assert.ok(!invalidates('GET', '/api/admin/tariffs'));
  assert.ok(!invalidates('POST', '/api/shipments'));
});
