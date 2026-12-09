// Cobros con efectivo, Yape, Plin o transferencia Interbank y su verificación.
import { HttpError, all, first, stmt, int } from '../http.js';
import { storeImage } from '../media.js';
import * as v from '../domain/validate.js';
import { limaDay, limaDayStartUtc, nowIso } from '../domain/time.js';
import { loadShipment, needAgency } from '../data.js';

const METHODS = ['efectivo', 'yape', 'plin', 'transferencia'];

export async function list({ env, user, url }) {
  const status = url.searchParams.get('status') || 'por_verificar';
  const scoped = user.role !== 'admin' || user.agency_id;
  const where = [], binds = [];
  if (scoped) { where.push('p.agency_id = ?'); binds.push(user.agency_id); }
  if (status === 'verificado') { where.push(`p.status = 'verificado' AND p.verified_at >= ?`); binds.push(limaDayStartUtc(limaDay())); }
  else if (status === 'rechazado') where.push(`p.status = 'rechazado'`);
  else where.push(`p.status = 'por_verificar'`);
  const rows = await all(env, `SELECT p.id, p.method, p.amount_cents, p.op_number, p.status, p.created_at, p.verified_at, p.proof IS NOT NULL AS has_proof,
      s.code, a.name AS agency, u.name AS created_by, w.name AS verified_by
    FROM payments p JOIN shipments s ON s.id = p.shipment_id JOIN agencies a ON a.id = p.agency_id
    JOIN users u ON u.id = p.created_by LEFT JOIN users w ON w.id = p.verified_by
    WHERE ${where.join(' AND ')} ORDER BY p.created_at DESC LIMIT 50`, ...binds);
  const counts = await first(env, `SELECT COUNT(*) AS n FROM payments p WHERE p.status = 'por_verificar'${scoped ? ' AND p.agency_id = ?' : ''}`, ...(scoped ? [user.agency_id] : []));
  return { items: rows, pending: counts.n };
}

export async function proof({ env, user, params }) {
  const p = await first(env, 'SELECT proof, agency_id FROM payments WHERE id = ?', int(params.id, 'El pago'));
  if (!p) throw new HttpError(404, 'Pago no encontrado.');
  if (user.role !== 'admin' && p.agency_id !== user.agency_id) throw new HttpError(403, 'Ese pago es de otra agencia.');
  return { proof: p.proof };
}

export async function create({ env, user, body }) {
  const ag = needAgency(user);
  const s = await loadShipment(env, user, v.normalizeCode(body.code) ?? '—');
  if (s.pay_status === 'pagado') throw new HttpError(409, `${s.code} ya está pagada.`);
  if (s.pay_status === 'por_verificar') throw new HttpError(409, `${s.code} ya tiene un pago por verificar.`);
  if (![s.origin_id, s.current_agency_id].includes(ag)) throw new HttpError(403, 'El cobro se registra en la agencia de origen o donde está la encomienda.');
  const method = body.method;
  if (!METHODS.includes(method)) throw new HttpError(400, 'Elige el medio de pago.');
  const op = method === 'efectivo' ? null : v.opNumber(body.op_number);
  if (op && await first(env, 'SELECT 1 FROM payments WHERE method = ? AND op_number = ?', method, op)) {
    throw new HttpError(409, 'Ese número de operación ya fue registrado.');
  }
  const proofImg = await storeImage(env, body.proof, 'constancias', { label: 'La captura de la constancia' });
  const at = nowIso(), cash = method === 'efectivo';
  await env.DB.batch([
    stmt(env, `INSERT INTO payments (shipment_id, method, amount_cents, op_number, proof, status, agency_id, created_by, created_at, verified_by, verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, s.id, method, s.total_cents, op, proofImg, cash ? 'verificado' : 'por_verificar', ag, user.id, at, cash ? user.id : null, cash ? at : null),
    stmt(env, 'UPDATE shipments SET pay_status = ? WHERE id = ?', cash ? 'pagado' : 'por_verificar', s.id),
    stmt(env, 'INSERT INTO events (shipment_id, type, agency_id, user_id, at, note) VALUES (?, ?, ?, ?, ?, ?)', s.id, cash ? 'pago_verificado' : 'pago_registrado', ag, user.id, at, method),
  ]);
  return { code: s.code, pay_status: cash ? 'pagado' : 'por_verificar', amount_cents: s.total_cents };
}

async function decide(env, user, id, ok) {
  const p = await first(env, 'SELECT * FROM payments WHERE id = ?', int(id, 'El pago'));
  if (!p) throw new HttpError(404, 'Pago no encontrado.');
  if (user.role !== 'admin' && p.agency_id !== user.agency_id) throw new HttpError(403, 'Ese pago es de otra agencia.');
  if (p.status !== 'por_verificar') throw new HttpError(409, 'Ese pago ya fue revisado.');
  const at = nowIso();
  await env.DB.batch([
    stmt(env, `UPDATE payments SET status = ?, verified_by = ?, verified_at = ? WHERE id = ? AND status = 'por_verificar'`, ok ? 'verificado' : 'rechazado', user.id, at, p.id),
    stmt(env, 'UPDATE shipments SET pay_status = ? WHERE id = ?', ok ? 'pagado' : 'pendiente', p.shipment_id),
    stmt(env, 'INSERT INTO events (shipment_id, type, agency_id, user_id, at, note) VALUES (?, ?, ?, ?, ?, ?)', p.shipment_id, ok ? 'pago_verificado' : 'pago_rechazado', p.agency_id, user.id, at, p.op_number),
  ]);
  return { id: p.id, status: ok ? 'verificado' : 'rechazado' };
}

export const verify = ({ env, user, params }) => decide(env, user, params.id, true);
export const reject = ({ env, user, params }) => decide(env, user, params.id, false);

export async function qr({ env, user }) {
  const ag = needAgency(user);
  return first(env, 'SELECT name, pay_holder, pay_account, pay_cci, qr_image FROM agencies WHERE id = ?', ag);
}
