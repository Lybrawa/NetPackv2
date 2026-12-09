// Entrega al destinatario en la agencia de destino.
import { HttpError, first, stmt } from '../http.js';
import { storeImage } from '../media.js';
import * as st from '../domain/status.js';
import { normalizeCode } from '../domain/validate.js';
import { nowIso } from '../domain/time.js';
import { changeStatements, loadShipment, needAgency } from '../data.js';

const norm = c => { const n = normalizeCode(c); if (!n) throw new HttpError(400, 'Escribe un código de guía válido.'); return n; };

export async function show({ env, user, params }) {
  const ag = needAgency(user);
  const s = await loadShipment(env, user, norm(params.code));
  const arrived = await first(env, `SELECT at FROM events WHERE shipment_id = ? AND type = 'llegada_destino' ORDER BY at DESC LIMIT 1`, s.id);
  const pending = await first(env, `SELECT id, method, op_number, status FROM payments WHERE shipment_id = ? AND status = 'por_verificar' LIMIT 1`, s.id);
  const done = await first(env, 'SELECT at FROM deliveries WHERE shipment_id = ?', s.id);
  return {
    code: s.code, status: s.status, here: s.current_agency_id === ag, current: s.current_name, dest: s.dest_name,
    rcpt_name: s.rcpt_name, rcpt_doc_type: s.rcpt_doc_type, rcpt_doc: s.rcpt_doc, rcpt_phone: s.rcpt_phone,
    description: s.description, weight_g: s.weight_g, packaging: s.packaging, delivery_type: s.delivery_type, rcpt_address: s.rcpt_address,
    arrived_at: arrived?.at ?? null, pay_mode: s.pay_mode, pay_status: s.pay_status, total_cents: s.total_cents,
    pending_payment: pending, delivered_at: done?.at ?? null,
  };
}

export async function deliver({ env, user, body }) {
  const ag = needAgency(user);
  const s = await loadShipment(env, user, norm(body.code));
  const c = st.canDeliver(s, ag, body.dni);
  const at = nowIso();
  const photo = await storeImage(env, body.photo, 'entregas', { label: 'La foto de la entrega' });
  await env.DB.batch([
    ...changeStatements(env, s, c, { user, agencyId: ag, at }),
    stmt(env, 'INSERT INTO deliveries (shipment_id, receiver_doc, photo, user_id, agency_id, at) VALUES (?, ?, ?, ?, ?, ?)', s.id, s.rcpt_doc, photo, user.id, ag, at),
  ]);
  return { code: s.code, status: 'entregada', at };
}
