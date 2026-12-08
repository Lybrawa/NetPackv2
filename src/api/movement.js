// Llegadas y salidas en la agencia del usuario.
import { HttpError, all, first, int } from '../http.js';
import * as st from '../domain/status.js';
import { normalizeCode } from '../domain/validate.js';
import { limaDay, limaDayStartUtc, nowIso } from '../domain/time.js';
import { allStops, changeStatements, codes, loadShipment, needAgency, SHIPMENT_SQL } from '../data.js';

const norm = c => { const n = normalizeCode(c); if (!n) throw new HttpError(400, `"${c}" no es un código de guía.`); return n; };

async function activeVehicle(env, id) {
  const ve = await first(env, 'SELECT * FROM vehicles WHERE id = ? AND active = 1', int(id, 'El vehículo'));
  if (!ve) throw new HttpError(400, 'Ese vehículo no existe o está inactivo.');
  return ve;
}

// Guías en esta agencia listas para salir y el siguiente tramo de cada una.
export async function outgoing({ env, user }) {
  const ag = needAgency(user);
  const [rows, stops, names] = await Promise.all([
    all(env, `${SHIPMENT_SQL} WHERE s.current_agency_id = ? AND s.status IN ('registrada','en_parada') ORDER BY s.created_at`, ag),
    allStops(env),
    all(env, 'SELECT id, name FROM agencies'),
  ]);
  const name = Object.fromEntries(names.map(a => [a.id, a.name]));
  return rows.map(s => {
    const legs = st.legStops(stops[s.route_id], s.origin_id, s.dest_id);
    const next = legs[legs.indexOf(ag) + 1];
    return { code: s.code, status: s.status, dest: s.dest_name, next: name[next] ?? s.dest_name, next_id: next, pay_status: s.pay_status, created_at: s.created_at };
  });
}

export async function dispatch({ env, user, body }) {
  const ag = needAgency(user);
  const ve = await activeVehicle(env, body.vehicle_id);
  const list = codes(body.codes).map(norm);
  const at = nowIso(), batch = [], done = [], errors = [];
  for (const code of list) {
    try {
      const s = await loadShipment(env, user, code);
      const c = st.dispatch(s, ag, ve.id);
      batch.push(...changeStatements(env, s, c, { user, agencyId: ag, vehicleId: ve.id, at }));
      done.push(code);
    } catch (e) { errors.push({ code, error: e.message }); }
  }
  if (batch.length) await env.DB.batch(batch);
  return { plate: ve.plate, done, errors };
}

// Vehículos con guías en tránsito que todavía deben pasar o llegar aquí, y lo que ya llegó hoy de cada uno.
export async function incoming({ env, user }) {
  const ag = needAgency(user);
  const [rows, stops, arrived] = await Promise.all([
    all(env, `${SHIPMENT_SQL} WHERE s.status = 'en_transito' AND s.vehicle_id IS NOT NULL`),
    allStops(env),
    all(env, `SELECT e.vehicle_id, e.at, e.type, s.code, d.name AS dest FROM events e JOIN shipments s ON s.id = e.shipment_id
      JOIN agencies d ON d.id = s.dest_id
      WHERE e.agency_id = ? AND e.type IN ('llegada_parada','llegada_destino','faltante') AND e.at >= ? ORDER BY e.at`, ag, limaDayStartUtc(limaDay())),
  ]);
  const vehicles = {};
  const veh = (id, plate) => (vehicles[id] ||= { id, plate, pending: [], arrived: [], missing: [] });
  for (const s of rows) {
    const legs = st.legStops(stops[s.route_id], s.origin_id, s.dest_id);
    const here = legs.indexOf(ag), from = legs.indexOf(s.current_agency_id);
    if (here > from) veh(s.vehicle_id, s.vehicle_plate).pending.push({ code: s.code, dest: s.dest_name, stays: s.dest_id === ag, loaded: !!s.loaded });
  }
  const plates = Object.fromEntries((await all(env, 'SELECT id, plate FROM vehicles')).map(x => [x.id, x.plate]));
  for (const e of arrived) {
    if (!e.vehicle_id) continue;
    const v = veh(e.vehicle_id, plates[e.vehicle_id]);
    if (e.type === 'faltante') { if (!v.missing.includes(e.code)) v.missing.push(e.code); }
    else v.arrived.push({ code: e.code, dest: e.dest, stays: e.type === 'llegada_destino', at: e.at });
  }
  return Object.values(vehicles).sort((a, b) => b.pending.length - a.pending.length);
}

export async function arrive({ env, user, body }) {
  const ag = needAgency(user);
  const code = norm(body.code);
  const s = await loadShipment(env, user, code, { scope: false });
  const c = st.arrive(s, s.legs, ag);
  await env.DB.batch(changeStatements(env, s, c, { user, agencyId: ag, vehicleId: s.vehicle_id, note: body.note ? String(body.note).slice(0, 200) : null }));
  return { code, status: c.status, dest: s.dest_name, stays: c.status === 'en_destino' };
}

export async function missing({ env, user, body }) {
  const ag = needAgency(user);
  const ve = await activeVehicle(env, body.vehicle_id);
  const list = codes(body.codes).map(norm);
  const note = body.note ? String(body.note).slice(0, 200) : null;
  const batch = [];
  for (const code of list) {
    const s = await loadShipment(env, user, code, { scope: false });
    const c = st.missing(s, ve.id);
    batch.push(...changeStatements(env, s, c, { user, agencyId: ag, vehicleId: ve.id, note }));
  }
  await env.DB.batch(batch);
  return { reported: list.length };
}
