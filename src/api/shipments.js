// Registro de encomiendas, cotización, listado y detalle.
import { HttpError, all, first, stmt } from '../http.js';
import * as v from '../domain/validate.js';
import { quote as price } from '../domain/pricing.js';
import { legStops } from '../domain/status.js';
import { limaYear, nowIso } from '../domain/time.js';
import { settings, currentTariffs, currentTariff, routeStops, loadShipment, needAgency, SHIPMENT_SQL, allStops } from '../data.js';

export async function catalog({ env, user }) {
  const [agencies, vehicles, conf, stops] = await Promise.all([
    all(env, 'SELECT id, code, name, city, address, hours, map_x, map_y, pay_holder, pay_account, pay_cci, qr_image IS NOT NULL AS has_qr FROM agencies WHERE active = 1 ORDER BY id'),
    all(env, `SELECT ve.id, ve.plate, ve.model, ve.route_id, u.name AS driver FROM vehicles ve
              LEFT JOIN users u ON u.vehicle_id = ve.id AND u.active = 1 AND u.role = 'chofer'
              WHERE ve.active = 1 ORDER BY ve.plate`),
    settings(env),
    allStops(env),
  ]);
  const dests = user.agency_id ? await currentTariffs(env, user.agency_id) : [];
  return {
    agencies, vehicles: vehicles.map(x => ({ ...x, stops: stops[x.route_id] ?? [] })), settings: conf,
    destinations: dests.map(t => ({
      dest_id: t.dest_id, dest_name: t.dest_name, route_id: t.route_id,
      stops: legStops(stops[t.route_id], t.origin_id, t.dest_id),
      base_cents: t.base_cents, per_kg_cents: t.per_kg_cents, fragile_cents: t.fragile_cents,
    })),
  };
}

async function priced(env, agencyId, b) {
  const destId = Number(b.dest_id);
  if (!destId || destId === agencyId) throw new HttpError(400, 'Elige una agencia de destino distinta de la de origen.');
  const tariff = await currentTariff(env, agencyId, destId);
  if (!tariff) throw new HttpError(400, 'Esta ruta no tiene tarifa; pide a administración que la registre.');
  const weightG = v.weightG(b.weight_kg, 'weight_kg');
  const q = price({ tariff, weightG, packaging: b.packaging, fragile: !!b.fragile, deliveryType: b.delivery_type, settings: await settings(env) });
  return { tariff, weightG, q };
}

export async function quote({ env, user, body }) {
  const { q } = await priced(env, needAgency(user), body);
  return q;
}

const METHODS = ['efectivo', 'yape', 'plin', 'transferencia'];

export async function create({ env, user, body: b }) {
  const agencyId = needAgency(user);
  const sender = b.sender ?? {}, rcpt = b.recipient ?? {};
  const data = {
    sender_doc_type: sender.doc_type, sender_doc: v.doc(sender.doc_type, sender.doc, 'sender.doc'),
    sender_name: v.name(sender.name, 'sender.name'), sender_phone: v.phone(sender.phone, 'sender.phone'),
    sender_email: v.email(sender.email, 'sender.email'),
    rcpt_doc_type: rcpt.doc_type, rcpt_doc: v.doc(rcpt.doc_type, rcpt.doc, 'recipient.doc'),
    rcpt_name: v.name(rcpt.name, 'recipient.name'), rcpt_phone: v.phone(rcpt.phone, 'recipient.phone'),
    rcpt_address: b.delivery_type === 'domicilio' ? v.text(rcpt.address, { field: 'recipient.address', min: 5, max: 160, label: 'La dirección de entrega' }) : null,
    description: v.text(b.description, { field: 'description', min: 3, max: 160, label: 'La descripción del contenido' }),
    dims: v.text(b.dims, { field: 'dims', max: 40, label: 'Las medidas' }) || null,
    declared_cents: v.money(b.declared, 'declared'),
    no_flip: b.no_flip ? 1 : 0, liquids: b.liquids ? 1 : 0,
  };
  const { tariff, weightG, q } = await priced(env, agencyId, b);

  const payMode = b.pay_mode === 'contraentrega' ? 'contraentrega' : 'origen';
  let method = null, op = null;
  if (payMode === 'origen') {
    method = b.method;
    if (!METHODS.includes(method)) throw new HttpError(400, 'Elige el medio de pago.');
    if (method !== 'efectivo') {
      op = v.opNumber(b.op_number);
      if (await first(env, 'SELECT 1 FROM payments WHERE method = ? AND op_number = ?', method, op)) {
        throw new HttpError(409, 'Ese número de operación ya fue registrado.');
      }
    }
  }
  const payStatus = payMode === 'contraentrega' ? 'pendiente' : method === 'efectivo' ? 'pagado' : 'por_verificar';

  const at = nowIso();
  const year = limaYear(at);
  const { last } = await first(env, 'INSERT INTO counters (year, last) VALUES (?, 1) ON CONFLICT(year) DO UPDATE SET last = last + 1 RETURNING last', year);
  const code = v.formatCode(year, last);

  const row = {
    code, created_at: at, created_by: user.id, origin_id: agencyId, dest_id: tariff.dest_id, route_id: tariff.route_id, tariff_id: tariff.id,
    ...data, weight_g: weightG, packaging: b.packaging || 'propio', fragile: b.fragile ? 1 : 0,
    delivery_type: b.delivery_type === 'domicilio' ? 'domicilio' : 'agencia', ...q,
    pay_mode: payMode, pay_status: payStatus, status: 'registrada', current_agency_id: agencyId, last_move_at: at,
  };
  const cols = Object.keys(row);
  const sid = '(SELECT id FROM shipments WHERE code = ?)';
  const batch = [
    stmt(env, `INSERT INTO shipments (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...cols.map(k => row[k])),
    stmt(env, `INSERT INTO events (shipment_id, type, agency_id, user_id, at) VALUES (${sid}, 'registrada', ?, ?, ?)`, code, agencyId, user.id, at),
  ];
  if (method) {
    const verified = method === 'efectivo';
    batch.push(stmt(env, `INSERT INTO payments (shipment_id, method, amount_cents, op_number, status, agency_id, created_by, created_at, verified_by, verified_at)
      VALUES (${sid}, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, code, method, q.total_cents, op, verified ? 'verificado' : 'por_verificar', agencyId, user.id, at, verified ? user.id : null, verified ? at : null));
    batch.push(stmt(env, `INSERT INTO events (shipment_id, type, agency_id, user_id, at, note) VALUES (${sid}, ?, ?, ?, ?, ?)`,
      code, verified ? 'pago_verificado' : 'pago_registrado', agencyId, user.id, at, method));
  }
  try { await env.DB.batch(batch); }
  catch (e) {
    if (String(e.message).includes('UNIQUE') && String(e.message).includes('op_number')) throw new HttpError(409, 'Ese número de operación ya fue registrado.');
    throw e;
  }
  return { code, ...q, pay_status: payStatus };
}

// Guías que tocan la agencia del usuario (origen, destino o donde están ahora). Admin sin agencia ve todas.
export function scopeWhere(user, alias = 's') {
  if (user.role === 'admin' && !user.agency_id) return { sql: '1 = 1', binds: [] };
  const a = user.agency_id;
  return { sql: `(${alias}.origin_id = ? OR ${alias}.dest_id = ? OR ${alias}.current_agency_id = ?)`, binds: [a, a, a] };
}

const STATUSES = ['registrada', 'en_transito', 'en_parada', 'en_destino', 'entregada'];

export async function list({ env, user, url }) {
  const status = url.searchParams.get('status');
  const limit = Math.min(50, Number(url.searchParams.get('limit')) || 10);
  const w = scopeWhere(user);
  const binds = [...w.binds];
  let sql = `${SHIPMENT_SQL} WHERE ${w.sql}`;
  if (STATUSES.includes(status)) { sql += ' AND s.status = ?'; binds.push(status); }
  sql += ' ORDER BY s.created_at DESC LIMIT ?';
  const rows = await all(env, sql, ...binds, limit);
  return rows.map(r => ({ code: r.code, status: r.status, origin: r.origin_name, dest: r.dest_name, plate: r.vehicle_plate, total_cents: r.total_cents, pay_status: r.pay_status, created_at: r.created_at }));
}

export async function detail({ env, user, params }) {
  const code = v.normalizeCode(params.code);
  if (!code) throw new HttpError(404, 'Código de guía no válido.');
  const s = await loadShipment(env, user, code);
  const [events, payments, delivery, names] = await Promise.all([
    all(env, `SELECT e.type, e.at, e.note, a.name AS agency, u.name AS user, ve.plate FROM events e
      LEFT JOIN agencies a ON a.id = e.agency_id LEFT JOIN users u ON u.id = e.user_id LEFT JOIN vehicles ve ON ve.id = e.vehicle_id
      WHERE e.shipment_id = ? ORDER BY e.at, e.id`, s.id),
    all(env, `SELECT p.id, p.method, p.amount_cents, p.op_number, p.status, p.created_at, p.verified_at, a.name AS agency
      FROM payments p JOIN agencies a ON a.id = p.agency_id WHERE p.shipment_id = ? ORDER BY p.id`, s.id),
    first(env, 'SELECT d.receiver_doc, d.photo, d.at, u.name AS user FROM deliveries d JOIN users u ON u.id = d.user_id WHERE d.shipment_id = ?', s.id),
    all(env, `SELECT id, name, map_x, map_y FROM agencies WHERE id IN (${s.legs.map(() => '?').join(',')})`, ...s.legs),
  ]);
  const byId = Object.fromEntries(names.map(a => [a.id, a]));
  return { ...s, route: s.legs.map(id => ({ id, name: byId[id].name, x: byId[id].map_x, y: byId[id].map_y })), events, payments, delivery };
}

// Autocompletar en ventanilla: últimos datos conocidos de un documento (como remitente o destinatario).
export async function customer({ env, params }) {
  const doc = String(params.doc ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (doc.length < 8) return {};
  const asSender = await first(env, `SELECT sender_name AS name, sender_phone AS phone, sender_email AS email,
      (SELECT COUNT(*) FROM shipments WHERE sender_doc = ?1) AS sent
    FROM shipments WHERE sender_doc = ?1 ORDER BY created_at DESC LIMIT 1`, doc);
  if (asSender) return asSender;
  return (await first(env, 'SELECT rcpt_name AS name, rcpt_phone AS phone, 0 AS sent FROM shipments WHERE rcpt_doc = ? ORDER BY created_at DESC LIMIT 1', doc)) ?? {};
}

export { routeStops };
