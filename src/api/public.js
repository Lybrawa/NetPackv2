// Rastreo público y datos de la portada. Principio II: la respuesta se arma campo por campo, con iniciales.
import { HttpError, all, first } from '../http.js';
import { normalizeCode } from '../domain/validate.js';
import { maskName } from '../domain/mask.js';
import { legStops, eventText, isPublicEvent } from '../domain/status.js';
import { currentTariffs, routeStops, SHIPMENT_SQL } from '../data.js';

const PACK = { propio: 'Embalaje propio', caja: 'Caja NetPack', sobre: 'Sobre o bolsa' };

export async function track({ env, params }) {
  const code = normalizeCode(decodeURIComponent(params.code));
  const notFound = new HttpError(404, 'No encontramos esa guía. Revisa el código impreso en tu comprobante.');
  if (!code) throw notFound;
  const s = await first(env, `${SHIPMENT_SQL} WHERE s.code = ?`, code);
  if (!s) throw notFound;

  const legs = legStops(await routeStops(env, s.route_id), s.origin_id, s.dest_id);
  const agencies = await all(env, `SELECT id, name, address, hours, map_x, map_y FROM agencies WHERE id IN (${legs.map(() => '?').join(',')})`, ...legs);
  const byId = Object.fromEntries(agencies.map(a => [a.id, a]));
  const events = await all(env, `SELECT e.type, e.at, a.name AS agency, ve.plate FROM events e
      LEFT JOIN agencies a ON a.id = e.agency_id LEFT JOIN vehicles ve ON ve.id = e.vehicle_id
      WHERE e.shipment_id = ? ORDER BY e.at, e.id`, s.id);
  const dest = byId[s.dest_id];

  return {
    code: s.code,
    status: s.status,
    origin: s.origin_name,
    dest: s.dest_name,
    current_agency_id: s.current_agency_id,
    dest_id: s.dest_id,
    origin_id: s.origin_id,
    route: legs.map(id => ({ id, name: byId[id].name, x: byId[id].map_x, y: byId[id].map_y })),
    sender: maskName(s.sender_name),
    recipient: maskName(s.rcpt_name),
    content: `${PACK[s.packaging]}, ${(s.weight_g / 1000).toLocaleString('es-PE')} kg`,
    delivery: s.delivery_type === 'domicilio' ? 'Entrega a domicilio' : 'Recojo en agencia',
    pay: s.pay_status === 'pagado'
      ? { ok: true, text: s.pay_mode === 'origen' ? 'Pagado en origen' : 'Pagado' }
      : { ok: false, text: s.pay_mode === 'contraentrega' ? 'Por pagar al recoger' : 'Pago por confirmar', amount_cents: s.total_cents },
    pickup: { agency: dest.name, address: dest.address, hours: dest.hours },
    events: events.filter(e => isPublicEvent(e.type)).map(e => ({ type: e.type, at: e.at, agency: e.agency, text: eventText(e) })),
  };
}

export async function info({ env }) {
  const agencies = await all(env, 'SELECT id, code, name, city, department, address, hours, map_x, map_y FROM agencies WHERE active = 1 ORDER BY id');
  const tariffs = (await currentTariffs(env)).map(t => ({
    origin: t.origin_name, dest: t.dest_name, base_cents: t.base_cents, per_kg_cents: t.per_kg_cents,
  }));
  return { agencies, tariffs };
}
