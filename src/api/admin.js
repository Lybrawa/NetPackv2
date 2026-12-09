// Administración: usuarios, agencias, vehículos, rutas, tarifas y ajustes.
import { HttpError, all, first, run, stmt, int } from '../http.js';
import { storeImage, dropImage } from '../media.js';
import * as v from '../domain/validate.js';
import { ROLES } from '../domain/permissions.js';
import { hashPassword } from '../auth.js';
import { allStops, currentTariffs, settings as readSettings } from '../data.js';
import { nowIso } from '../domain/time.js';

// ---- usuarios
export const users = ({ env }) => all(env, `SELECT u.id, u.username, u.name, u.role, u.agency_id, u.vehicle_id, u.active, u.must_change,
    u.pass_hash IS NOT NULL AS has_password, u.locked_until, a.name AS agency, ve.plate
  FROM users u LEFT JOIN agencies a ON a.id = u.agency_id LEFT JOIN vehicles ve ON ve.id = u.vehicle_id ORDER BY u.active DESC, u.name`);

function userFields(b) {
  const role = b.role;
  if (!ROLES.includes(role)) throw new HttpError(400, 'Elige un rol.');
  const agency = b.agency_id ? Number(b.agency_id) : null;
  const vehicle = b.vehicle_id ? Number(b.vehicle_id) : null;
  if (role === 'atencion' && !agency) throw new HttpError(400, 'Atención necesita una agencia.');
  if (role === 'chofer' && !vehicle) throw new HttpError(400, 'El chofer necesita un vehículo.');
  return {
    name: v.name(b.name), role,
    agency_id: role === 'chofer' ? null : agency,
    vehicle_id: role === 'chofer' ? vehicle : null,
  };
}

export async function createUser({ env, body: b }) {
  const username = String(b.username ?? '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new HttpError(400, 'El usuario admite de 3 a 40 letras, números, punto, guion o guion bajo.');
  const f = userFields(b);
  const h = await hashPassword(v.password(b.password));
  try {
    await run(env, 'INSERT INTO users (username, name, role, agency_id, vehicle_id, pass_hash, pass_salt, must_change) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
      username, f.name, f.role, f.agency_id, f.vehicle_id, h.hash, h.salt);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) throw new HttpError(409, 'Ese nombre de usuario ya existe.');
    throw e;
  }
  return { ok: true };
}

export async function updateUser({ env, user, params, body: b }) {
  const id = int(params.id, 'El usuario');
  const f = userFields(b);
  const active = b.active ? 1 : 0;
  if (id === user.id && (!active || f.role !== 'admin')) throw new HttpError(400, 'No puedes desactivarte ni quitarte el rol de administración.');
  const batch = [stmt(env, 'UPDATE users SET name = ?, role = ?, agency_id = ?, vehicle_id = ?, active = ? WHERE id = ?', f.name, f.role, f.agency_id, f.vehicle_id, active, id)];
  if (!active) batch.push(stmt(env, 'DELETE FROM sessions WHERE user_id = ?', id));
  await env.DB.batch(batch);
  return { ok: true };
}

export async function resetPassword({ env, params, body }) {
  const id = int(params.id, 'El usuario');
  const h = await hashPassword(v.password(body.password));
  await env.DB.batch([
    stmt(env, 'UPDATE users SET pass_hash = ?, pass_salt = ?, must_change = 1, failed = 0, locked_until = NULL WHERE id = ?', h.hash, h.salt, id),
    stmt(env, 'DELETE FROM sessions WHERE user_id = ?', id),
  ]);
  return { ok: true };
}

// ---- agencias
export const agencies = ({ env }) => all(env, `SELECT a.id, a.code, a.name, a.city, a.department, a.address, a.hours, a.map_x, a.map_y,
    a.pay_holder, a.pay_account, a.pay_cci, a.qr_image, a.active,
    (SELECT COUNT(*) FROM users u WHERE u.agency_id = a.id AND u.active = 1) AS staff
  FROM agencies a ORDER BY a.id`);

function agencyFields(b) {
  const num = (x, lo, hi, label) => { const n = Number(x); if (!Number.isFinite(n) || n < lo || n > hi) throw new HttpError(400, `${label} está fuera del mapa.`); return n; };
  return {
    code: String(b.code ?? '').trim().toUpperCase(),
    name: v.text(b.name, { min: 2, max: 60, label: 'El nombre' }),
    city: v.text(b.city, { min: 2, max: 60, label: 'La ciudad' }),
    department: v.text(b.department, { min: 2, max: 60, label: 'El departamento' }),
    address: v.text(b.address, { min: 5, max: 160, label: 'La dirección' }),
    hours: v.text(b.hours, { min: 3, max: 100, label: 'El horario' }),
    map_x: num(b.map_x, 0, 1000, 'La longitud'), map_y: num(b.map_y, 0, 598, 'La latitud'),
    pay_holder: v.text(b.pay_holder, { max: 80, label: 'El titular' }),
    pay_account: v.text(b.pay_account, { max: 40, label: 'La cuenta' }),
    pay_cci: v.text(b.pay_cci, { max: 40, label: 'El CCI' }),
    active: b.active === false ? 0 : 1,
  };
}

export async function createAgency({ env, body }) {
  const f = agencyFields(body);
  f.qr_image = await storeImage(env, body.qr_image, 'qr', { label: 'El QR de cobro' });
  if (!/^[A-Z]{3}$/.test(f.code)) throw new HttpError(400, 'El código de agencia son 3 letras.');
  const cols = Object.keys(f);
  try { await run(env, `INSERT INTO agencies (${cols}) VALUES (${cols.map(() => '?')})`, ...cols.map(k => f[k])); }
  catch (e) { if (String(e.message).includes('UNIQUE')) throw new HttpError(409, 'Ese código de agencia ya existe.'); throw e; }
  return { ok: true };
}

export async function updateAgency({ env, params, body }) {
  const f = agencyFields(body);
  delete f.code;
  const id = int(params.id, 'La agencia');
  if (!body.keep_qr) {
    const old = await first(env, 'SELECT qr_image FROM agencies WHERE id = ?', id);
    f.qr_image = await storeImage(env, body.qr_image, 'qr', { label: 'El QR de cobro' });
    if (old?.qr_image && old.qr_image !== f.qr_image) await dropImage(env, old.qr_image);
  }
  const cols = Object.keys(f);
  await run(env, `UPDATE agencies SET ${cols.map(c => `${c} = ?`)} WHERE id = ?`, ...cols.map(k => f[k]), id);
  return { ok: true };
}

// ---- vehículos
export const vehicles = ({ env }) => all(env, `SELECT ve.id, ve.plate, ve.model, ve.route_id, ve.active, r.name AS route, u.name AS driver,
    (SELECT COUNT(*) FROM shipments s WHERE s.vehicle_id = ve.id AND s.status = 'en_transito') AS load
  FROM vehicles ve LEFT JOIN routes r ON r.id = ve.route_id
  LEFT JOIN users u ON u.vehicle_id = ve.id AND u.role = 'chofer' AND u.active = 1 ORDER BY ve.plate`);

function vehicleFields(b) {
  const plate = String(b.plate ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3}-?[A-Z0-9]{3}$/.test(plate)) throw new HttpError(400, 'La placa tiene el formato ABC-123.');
  return { plate, model: v.text(b.model, { min: 2, max: 60, label: 'El modelo' }), route_id: b.route_id ? Number(b.route_id) : null, active: b.active === false ? 0 : 1 };
}

export async function createVehicle({ env, body }) {
  const f = vehicleFields(body);
  try { await run(env, 'INSERT INTO vehicles (plate, model, route_id, active) VALUES (?, ?, ?, ?)', f.plate, f.model, f.route_id, f.active); }
  catch (e) { if (String(e.message).includes('UNIQUE')) throw new HttpError(409, 'Esa placa ya está registrada.'); throw e; }
  return { ok: true };
}

export async function updateVehicle({ env, params, body }) {
  const f = vehicleFields(body);
  await run(env, 'UPDATE vehicles SET plate = ?, model = ?, route_id = ?, active = ? WHERE id = ?', f.plate, f.model, f.route_id, f.active, int(params.id, 'El vehículo'));
  return { ok: true };
}

// ---- rutas
export async function routes({ env }) {
  const [rows, stops, names] = await Promise.all([all(env, 'SELECT id, name, active FROM routes ORDER BY id'), allStops(env), all(env, 'SELECT id, name FROM agencies')]);
  const n = Object.fromEntries(names.map(a => [a.id, a.name]));
  return rows.map(r => ({ ...r, stops: (stops[r.id] ?? []).map(id => ({ id, name: n[id] })) }));
}

export async function createRoute({ env, body }) {
  const stops = (body.stops ?? []).map(Number);
  if (stops.length < 2 || new Set(stops).size !== stops.length || stops.some(x => !x)) throw new HttpError(400, 'Una ruta necesita al menos dos agencias distintas, en orden.');
  const name = v.text(body.name, { min: 3, max: 80, label: 'El nombre de la ruta' });
  const { id } = await first(env, 'INSERT INTO routes (name) VALUES (?) RETURNING id', name);
  await env.DB.batch(stops.map((a, i) => stmt(env, 'INSERT INTO route_stops (route_id, seq, agency_id) VALUES (?, ?, ?)', id, i + 1, a)));
  return { id };
}

// ---- tarifas (no se editan: se crea una versión nueva que rige desde ahora)
export async function tariffs({ env }) {
  return (await currentTariffs(env)).map(t => ({ id: t.id, origin_id: t.origin_id, dest_id: t.dest_id, route_id: t.route_id, origin: t.origin_name, dest: t.dest_name, route: t.route_name,
    base_cents: t.base_cents, per_kg_cents: t.per_kg_cents, fragile_cents: t.fragile_cents, valid_from: t.valid_from }));
}

export async function createTariff({ env, user, body: b }) {
  const o = int(b.origin_id, 'El origen'), d = int(b.dest_id, 'El destino'), r = int(b.route_id, 'La ruta');
  const stops = (await allStops(env))[r] ?? [];
  if (stops.indexOf(o) < 0 || stops.indexOf(d) <= stops.indexOf(o)) throw new HttpError(400, 'La ruta elegida no va de ese origen a ese destino.');
  const m = (x, label) => { const c = v.money(x); if (c <= 0 && label !== 'frágil') throw new HttpError(400, `El precio ${label} debe ser mayor que 0.`); return c; };
  await run(env, 'INSERT INTO tariffs (origin_id, dest_id, route_id, base_cents, per_kg_cents, fragile_cents, valid_from, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    o, d, r, m(b.base, 'hasta 1 kg'), m(b.per_kg, 'por kg'), m(b.fragile, 'frágil'), nowIso(), user.id);
  return { ok: true };
}

// ---- ajustes
export const getSettings = ({ env }) => readSettings(env);
export async function putSettings({ env, body }) {
  const keys = ['box_cents', 'envelope_cents', 'home_cents'];
  await env.DB.batch(keys.map(k => stmt(env, 'UPDATE settings SET value = ? WHERE key = ?', String(v.money(body[k.replace('_cents', '')])), k)));
  return readSettings(env);
}
