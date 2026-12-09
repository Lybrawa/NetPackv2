import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackingFacts, ask } from '../src/assistant.js';

const guia = (over = {}) => ({
  code: 'NPK-2026-0001', status: 'en_transito', origin: 'Huamanga', dest: 'Lima Centro',
  current_agency_id: 1, route: [{ id: 1, name: 'Huamanga' }, { id: 2, name: 'Pisco' }, { id: 3, name: 'Lima Centro' }],
  sender: 'R. A***** M.', recipient: 'L. P***** Q.', content: 'Embalaje propio, 4,5 kg', delivery: 'Recojo en agencia',
  pay: { ok: false, text: 'Por pagar al recoger', amount_cents: 3400 },
  pickup: { agency: 'Lima Centro', address: 'Av. Luna Pizarro 455', hours: 'Lunes a sábado de 7:00 a 20:00' },
  events: [{ type: 'registrada', at: '2026-12-07T19:17:00Z', agency: 'Huamanga', text: 'Registrada en agencia de origen' }],
  ...over,
});

test('los datos para el modelo describen dónde está, el pago y el recojo', () => {
  const f = trackingFacts(guia());
  assert.match(f, /Guía: NPK-2026-0001/);
  assert.match(f, /Estado: En tránsito/);
  assert.match(f, /En camino de Huamanga hacia Pisco/);
  assert.match(f, /Ruta: Huamanga → Pisco → Lima Centro/);
  assert.match(f, /monto S\/ 34\.00/);
  assert.match(f, /Para recoger: agencia Lima Centro/);
  assert.match(f, /Registrada en agencia de origen \(Huamanga\)/);
});

test('solo llegan los nombres enmascarados, nunca datos completos', () => {
  const f = trackingFacts(guia());
  assert.match(f, /R\. A\*\*\*\*\* M\./);
  assert.doesNotMatch(f, /DNI \d|9\d{8}/);
});

test('la llegada estimada y los datos de cobro llegan al modelo', () => {
  const pay = { agency: 'Lima Centro', holder: 'NetPack S.A.C.', account: '200-3001234567', cci: '00320000300123456789', amount_cents: 3400, qr: '/media/qr/lima.png' };
  const f = trackingFacts(guia(), { eta: { text: 'Llegada aproximada a Lima Centro: martes 8' }, pay });
  assert.match(f, /Llegada estimada \(APROXIMADA, dilo así\): Llegada aproximada a Lima Centro/);
  assert.match(f, /QR de cobro de la agencia Lima Centro/);
  assert.match(f, /Interbank 200-3001234567 \(CCI 00320000300123456789\)/);
  assert.match(trackingFacts(guia(), { pay: { pending: true } }), /verificando; no hace falta pagar de nuevo/);
});

test('una guía entregada no muestra instrucciones de recojo', () => {
  const f = trackingFacts(guia({ status: 'entregada', current_agency_id: 3, pay: { ok: true, text: 'Pagado' } }));
  assert.match(f, /Dónde está: Entregada en Lima Centro/);
  assert.doesNotMatch(f, /Para recoger/);
});

test('la pregunta vacía o demasiado larga se rechaza antes de consultar nada', async () => {
  const c = q => ({ env: { AI: {} }, req: new Request('https://x'), body: { code: 'NPK-2026-0001', question: q } });
  await assert.rejects(ask(c('   ')), { status: 400, field: 'question' });
  await assert.rejects(ask(c('a'.repeat(301))), { status: 400, field: 'question' });
});

test('sin Workers AI configurado responde 503', async () => {
  await assert.rejects(ask({ env: {}, req: new Request('https://x'), body: { code: 'NPK-2026-0001', question: '¿Dónde está?' } }), { status: 503 });
});
