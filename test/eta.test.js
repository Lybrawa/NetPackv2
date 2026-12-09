import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateArrival, legHours, roadKm } from '../src/domain/eta.js';

const A = { id: 1, name: 'Huamanga', x: 600, y: 500 };
const B = { id: 2, name: 'Pisco', x: 300, y: 450 };
const C = { id: 3, name: 'Lima Centro', x: 150, y: 250 };
const guia = (over = {}) => ({ status: 'registrada', dest: 'Lima Centro', current_agency_id: 1, route: [A, B, C], events: [], ...over });

test('la distancia en carretera crece con la separación en el mapa', () => {
  assert.ok(roadKm(A, B) > 0);
  assert.ok(roadKm(A, C) > roadKm(A, B));
});

test('un tramo usa el promedio real si existe y, si no, la distancia', () => {
  assert.equal(legHours(A, B, { '1-2': 7.5 }), 7.5);
  assert.ok(legHours(A, B) >= 1);
});

test('antes de salir dice cuánto dura el viaje, contando las paradas', () => {
  const e = estimateArrival(guia(), { '1-2': 5, '2-3': 4 });
  assert.equal(e.hours, 10); // 5 + 4 + 1 h de parada
  assert.match(e.text, /Aún no sale de Huamanga.*unas 10 horas, contando las paradas/);
});

test('en tránsito calcula la hora de llegada desde la salida', () => {
  const t = guia({ status: 'en_transito', current_agency_id: 2, events: [{ type: 'salida', at: '2026-12-08T13:00:00Z' }] });
  const e = estimateArrival(t, { '2-3': 4 }, new Date('2026-12-08T14:00:00Z'));
  assert.equal(e.at, '2026-12-08T17:00:00.000Z');
  assert.match(e.text, /Llegada aproximada a Lima Centro/);
});

test('si ya pasó la hora estimada avisa de posibles demoras', () => {
  const t = guia({ status: 'en_transito', current_agency_id: 2, events: [{ type: 'salida', at: '2026-12-08T13:00:00Z' }] });
  assert.match(estimateArrival(t, { '2-3': 4 }, new Date('2026-12-08T20:00:00Z')).text, /ya debería estar llegando/);
});

test('entregada o en destino no estima nada', () => {
  assert.match(estimateArrival(guia({ status: 'entregada' })).text, /entregada/);
  assert.match(estimateArrival(guia({ status: 'en_destino' })).text, /lista para recoger/);
});
