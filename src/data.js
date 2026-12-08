// Consultas compartidas entre módulos de la API.
import { HttpError, all, first, stmt } from './http.js';
import { legStops } from './domain/status.js';
import { canSeeShipment } from './domain/permissions.js';
import { nowIso } from './domain/time.js';

export async function settings(env) {
  const rows = await all(env, 'SELECT key, value FROM settings');
  return Object.fromEntries(rows.map(r => [r.key, r.value]));
}

// Todas las paradas de todas las rutas en una consulta: { route_id: [agency_id, ...] }
export async function allStops(env) {
  const rows = await all(env, 'SELECT route_id, agency_id FROM route_stops ORDER BY route_id, seq');
  const map = {};
  for (const r of rows) (map[r.route_id] ||= []).push(r.agency_id);
  return map;
}

export async function routeStops(env, routeId) {
  return (await all(env, 'SELECT agency_id FROM route_stops WHERE route_id = ? ORDER BY seq', routeId)).map(r => r.agency_id);
}

// Tarifas vigentes (la última con valid_from <= ahora para cada par origen-destino).
const CURRENT_TARIFFS = `
  SELECT t.*, o.name AS origin_name, d.name AS dest_name, r.name AS route_name
  FROM tariffs t
  JOIN agencies o ON o.id = t.origin_id JOIN agencies d ON d.id = t.dest_id JOIN routes r ON r.id = t.route_id
  WHERE t.id = (SELECT t2.id FROM tariffs t2 WHERE t2.origin_id = t.origin_id AND t2.dest_id = t.dest_id
                AND t2.valid_from <= ?1 ORDER BY t2.valid_from DESC, t2.id DESC LIMIT 1)
    AND o.active = 1 AND d.active = 1`;

export const currentTariffs = (env, originId = null) =>
  originId
    ? all(env, `${CURRENT_TARIFFS} AND t.origin_id = ?2 ORDER BY d.name`, nowIso(), originId)
    : all(env, `${CURRENT_TARIFFS} ORDER BY o.name, d.name`, nowIso());

export const currentTariff = (env, originId, destId) =>
  first(env, `${CURRENT_TARIFFS} AND t.origin_id = ?2 AND t.dest_id = ?3`, nowIso(), originId, destId);

export const SHIPMENT_SQL = `
  SELECT s.*, o.name AS origin_name, d.name AS dest_name, c.name AS current_name, ve.plate AS vehicle_plate
  FROM shipments s
  JOIN agencies o ON o.id = s.origin_id JOIN agencies d ON d.id = s.dest_id
  LEFT JOIN agencies c ON c.id = s.current_agency_id LEFT JOIN vehicles ve ON ve.id = s.vehicle_id`;

// Carga una guía con su tramo (paradas entre origen y destino) y verifica que el usuario pueda verla.
export async function loadShipment(env, user, code, { scope = true } = {}) {
  const s = await first(env, `${SHIPMENT_SQL} WHERE s.code = ?`, code);
  if (!s) throw new HttpError(404, `No encontramos la guía ${code}.`);
  s.legs = legStops(await routeStops(env, s.route_id), s.origin_id, s.dest_id);
  if (scope && user && !canSeeShipment(user, s.legs)) throw new HttpError(403, `La guía ${code} no pasa por tu agencia.`);
  return s;
}

// Sentencias para aplicar un cambio de estado y su evento inmutable (Principio IV).
export function changeStatements(env, s, change, { user, agencyId, vehicleId = null, note = null, at = nowIso() }) {
  const out = [];
  const fields = ['status', 'current_agency_id', 'vehicle_id', 'loaded', 'pay_status'].filter(k => k in change);
  const moves = ['status', 'current_agency_id', 'vehicle_id', 'loaded'].some(k => k in change);
  if (fields.length || moves) {
    const sets = fields.map(k => `${k} = ?`);
    if (moves) sets.push('last_move_at = ?');
    out.push(stmt(env, `UPDATE shipments SET ${sets.join(', ')} WHERE id = ?`, ...fields.map(k => change[k]), ...(moves ? [at] : []), s.id));
  }
  if (change.event) {
    out.push(stmt(env, 'INSERT INTO events (shipment_id, type, agency_id, user_id, vehicle_id, at, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
      s.id, change.event, agencyId, user.id, vehicleId, at, note));
  }
  return out;
}

export function needAgency(user) {
  if (!user.agency_id) throw new HttpError(403, 'Tu usuario no tiene una agencia asignada para operar ventanilla.');
  return user.agency_id;
}

export function codes(list, max = 20) {
  if (!Array.isArray(list) || !list.length) throw new HttpError(400, 'Escanea al menos una guía.');
  if (list.length > max) throw new HttpError(400, `Procesa hasta ${max} guías por vez.`);
  return list;
}
