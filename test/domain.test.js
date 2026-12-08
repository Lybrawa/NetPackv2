import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quote, extraKg } from '../src/domain/pricing.js';
import * as v from '../src/domain/validate.js';
import { maskName } from '../src/domain/mask.js';
import { can, canSeeShipment } from '../src/domain/permissions.js';
import * as st from '../src/domain/status.js';
import { limaDay, limaDayStartUtc, limaYear } from '../src/domain/time.js';

const tariff = { base_cents: 1500, per_kg_cents: 350, fragile_cents: 500 };
const settings = { box_cents: '500', envelope_cents: '200', home_cents: '800' };

test('flete: hasta 1 kg paga solo el precio base', () => {
  assert.equal(quote({ tariff, weightG: 1000, settings }).total_cents, 1500);
  assert.equal(quote({ tariff, weightG: 300, settings }).total_cents, 1500);
});

test('flete: cada kg adicional o fracción suma', () => {
  assert.equal(extraKg(1001), 1);
  assert.equal(extraKg(4500), 4);
  const q = quote({ tariff, weightG: 4500, fragile: true, settings });
  assert.deepEqual(q, { base_cents: 1500, extra_cents: 1400, packaging_cents: 0, fragile_cents: 500, home_cents: 0, total_cents: 3400 });
});

test('flete: embalaje y domicilio', () => {
  const q = quote({ tariff, weightG: 800, packaging: 'caja', deliveryType: 'domicilio', settings });
  assert.equal(q.total_cents, 1500 + 500 + 800);
  assert.equal(quote({ tariff, weightG: 800, packaging: 'sobre', settings }).packaging_cents, 200);
});

test('flete: sin tarifa o peso inválido falla', () => {
  assert.throws(() => quote({ tariff: null, weightG: 1000, settings }), /tarifa/);
  assert.throws(() => quote({ tariff, weightG: 0, settings }), /peso/);
});

test('validación de documentos y teléfono', () => {
  assert.equal(v.doc('DNI', '45872193'), '45872193');
  assert.throws(() => v.doc('DNI', '7123'), /8 dígitos/);
  assert.equal(v.doc('RUC', '20123456789'), '20123456789');
  assert.throws(() => v.doc('RUC', '30123456789'));
  assert.equal(v.phone('966 214 870'), '966214870');
  assert.throws(() => v.phone('12345678'));
});

test('validación de peso y montos', () => {
  assert.equal(v.weightG('4,5'), 4500);
  assert.equal(v.weightG('0.4'), 400);
  assert.throws(() => v.weightG('0'));
  assert.throws(() => v.weightG('-2'));
  assert.equal(v.money('S/ 300.00'), 30000);
});

test('códigos de guía', () => {
  assert.equal(v.formatCode(2026, 152), 'NPK-2026-0152');
  assert.equal(v.normalizeCode('npk 2026 152'), 'NPK-2026-0152');
  assert.equal(v.normalizeCode('NPK-2026-0152'), 'NPK-2026-0152');
  assert.equal(v.normalizeCode('hola'), null);
});

test('enmascarado: solo iniciales, nunca el nombre completo', () => {
  assert.equal(maskName('Raúl Alarcón Mendoza'), 'R. A***** M.');
  assert.equal(maskName('Lucía Paredes'), 'L. P*****');
  assert.equal(maskName('María José Paredes Quispe'), 'M. P***** Q.');
  assert.ok(!maskName('Raúl Alarcón Mendoza').includes('Alarcón'));
});

test('permisos por rol', () => {
  const atn = { role: 'atencion', active: 1, agency_id: 1 };
  const drv = { role: 'chofer', active: 1, vehicle_id: 1 };
  const adm = { role: 'admin', active: 1 };
  assert.ok(can(atn, 'shipment:create'));
  assert.ok(!can(atn, 'admin:manage'));
  assert.ok(!can(drv, 'shipment:create'));
  assert.ok(!can(drv, 'admin:manage'));
  assert.ok(can(drv, 'driver:load'));
  assert.ok(!can(atn, 'driver:load'));
  assert.ok(can(adm, 'admin:manage'));
  assert.ok(!can({ ...adm, active: 0 }, 'admin:manage'));
  assert.ok(canSeeShipment(atn, [1, 2, 3]));
  assert.ok(!canSeeShipment(atn, [3, 4]));
  assert.ok(!canSeeShipment(drv, [1]));
});

const base = { code: 'NPK-2026-0001', origin_id: 1, dest_id: 3, rcpt_doc: '41208876', pay_status: 'pagado' };
const legs = st.legStops([1, 2, 3], 1, 3);

test('estados: salida, parada intermedia, destino y entrega', () => {
  let s = { ...base, status: 'registrada', current_agency_id: 1, vehicle_id: null, loaded: 0 };
  let c = st.dispatch(s, 1, 7); assert.equal(c.status, 'en_transito'); s = { ...s, ...c };
  c = st.arrive(s, legs, 2); assert.equal(c.status, 'en_parada'); assert.equal(c.event, 'llegada_parada'); s = { ...s, ...c };
  c = st.dispatch(s, 2, 7); s = { ...s, ...c };
  c = st.arrive(s, legs, 3); assert.equal(c.status, 'en_destino'); s = { ...s, ...c };
  c = st.canDeliver(s, 3, '41208876'); assert.equal(c.status, 'entregada');
});

test('estados: una agencia fuera de la ruta no puede recibir', () => {
  const s = { ...base, status: 'en_transito', current_agency_id: 1, vehicle_id: 7 };
  assert.throws(() => st.arrive(s, legs, 4), /no pasa por esta agencia/);
  assert.throws(() => st.arrive(s, legs, 1), /no pasa por esta agencia/);
});

test('estados: no se despacha desde otra agencia ni sin vehículo', () => {
  const s = { ...base, status: 'registrada', current_agency_id: 1 };
  assert.throws(() => st.dispatch(s, 2, 7), /no está en esta agencia/);
  assert.throws(() => st.dispatch(s, 1, null), /vehículo/);
});

test('entrega: DNI distinto o pago pendiente lo impiden', () => {
  const s = { ...base, status: 'en_destino', current_agency_id: 3 };
  assert.throws(() => st.canDeliver(s, 3, '00000000'), /no coincide/);
  assert.throws(() => st.canDeliver({ ...s, pay_status: 'pendiente' }, 3, '41208876'), /cobrar/);
  assert.throws(() => st.canDeliver({ ...s, pay_status: 'por_verificar' }, 3, '41208876'), /verificar/);
  assert.throws(() => st.canDeliver(s, 2, '41208876'), /no está lista/);
  assert.throws(() => st.canDeliver({ ...s, status: 'entregada' }, 3, '41208876'), /ya fue entregada/);
});

test('chofer: solo carga guías despachadas a su vehículo', () => {
  const s = { ...base, status: 'en_transito', current_agency_id: 1, vehicle_id: 7, loaded: 0 };
  assert.equal(st.load(s, 7).event, 'cargada');
  assert.throws(() => st.load(s, 8), /tu vehículo/);
  assert.throws(() => st.load({ ...s, loaded: 1 }, 7), /a bordo/);
  assert.equal(st.unload({ ...s, loaded: 1 }, 7).event, 'descargada');
});

test('eventos públicos excluyen pagos y faltantes', () => {
  assert.ok(st.isPublicEvent('salida'));
  assert.ok(!st.isPublicEvent('faltante'));
  assert.ok(!st.isPublicEvent('pago_registrado'));
});

test('día de Lima', () => {
  assert.equal(limaDay('2026-12-08T03:00:00.000Z'), '2026-12-07');
  assert.equal(limaDay('2026-12-08T06:00:00.000Z'), '2026-12-08');
  assert.equal(limaDayStartUtc('2026-12-07'), '2026-12-07T05:00:00.000Z');
  assert.equal(limaYear('2027-01-01T04:59:00.000Z'), 2026);
});
