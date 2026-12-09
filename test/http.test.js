import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBody } from '../src/http.js';

const req = (method, body, type) => new Request('https://netpack.test/api/x', {
  method, body, headers: type ? { 'content-type': type } : {},
});

test('POST sin cuerpo ni content-type (verificar o rechazar un pago) se acepta como vacío', async () => {
  assert.deepEqual(await readBody(req('POST')), {});
});

test('POST con JSON se lee', async () => {
  assert.deepEqual(await readBody(req('POST', '{"a":1}', 'application/json')), { a: 1 });
});

test('POST con cuerpo que no es JSON se rechaza con 415', async () => {
  await assert.rejects(readBody(req('POST', 'a=1', 'application/x-www-form-urlencoded')), { status: 415 });
  await assert.rejects(readBody(req('POST', '{"a":1}', 'text/plain')), { status: 415 });
});

test('JSON mal formado se rechaza con 400', async () => {
  await assert.rejects(readBody(req('POST', '{', 'application/json')), { status: 400 });
});
