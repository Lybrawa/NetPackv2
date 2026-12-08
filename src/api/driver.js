// Pantalla del chofer: su vehículo, su ruta y lo que lleva a bordo.
import { HttpError, all, first } from '../http.js';
import * as st from '../domain/status.js';
import { normalizeCode } from '../domain/validate.js';
import { limaDay, limaDayStartUtc } from '../domain/time.js';
import { changeStatements, loadShipment } from '../data.js';

function myVehicle(user) {
  if (!user.vehicle_id) throw new HttpError(403, 'Tu usuario no tiene un vehículo asignado. Pide a administración que te lo asigne.');
  return user.vehicle_id;
}

export async function view({ env, user }) {
  const vid = myVehicle(user);
  const ve = await first(env, 'SELECT id, plate, model, route_id FROM vehicles WHERE id = ?', vid);
  const route = await all(env, 'SELECT a.id, a.name FROM route_stops rs JOIN agencies a ON a.id = rs.agency_id WHERE rs.route_id = ? ORDER BY rs.seq', ve.route_id);
  const onboard = await all(env, `SELECT s.code, s.loaded, d.name AS dest, c.name AS from_agency FROM shipments s
      JOIN agencies d ON d.id = s.dest_id LEFT JOIN agencies c ON c.id = s.current_agency_id
      WHERE s.vehicle_id = ? AND s.status = 'en_transito' ORDER BY s.loaded DESC, s.last_move_at`, vid);
  const unloaded = await all(env, `SELECT s.code, a.name AS agency, e.at FROM events e JOIN shipments s ON s.id = e.shipment_id
      JOIN agencies a ON a.id = e.agency_id
      WHERE e.vehicle_id = ? AND e.type IN ('llegada_parada','llegada_destino') AND e.at >= ? ORDER BY e.at DESC LIMIT 30`, vid, limaDayStartUtc(limaDay()));
  return { vehicle: ve, route, onboard, unloaded };
}

async function act(env, user, body, fn) {
  const vid = myVehicle(user);
  const code = normalizeCode(body.code);
  if (!code) throw new HttpError(400, 'Escanea o escribe un código de guía válido.');
  const s = await loadShipment(env, user, code, { scope: false });
  const c = fn(s, vid);
  await env.DB.batch(changeStatements(env, s, c, { user, agencyId: s.current_agency_id, vehicleId: vid }));
  return { code, dest: s.dest_name, loaded: c.loaded };
}

export const load = ({ env, user, body }) => act(env, user, body, st.load);
export const unload = ({ env, user, body }) => act(env, user, body, st.unload);
