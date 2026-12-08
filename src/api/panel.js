// Panel del día: tablero de cifras, red de vehículos, pendientes, gráfico de 14 días y últimas guías.
import { all, first } from '../http.js';
import { addDays, limaDay, limaDayStartUtc, nowIso } from '../domain/time.js';
import { STALE_HOURS } from '../domain/status.js';
import { scopeWhere, list as latestList } from './shipments.js';

export async function panel({ env, user, url }) {
  // admin puede mirar una agencia (?agency=) o todas; atención siempre la suya
  let ag = user.role === 'atencion' ? user.agency_id : Number(url.searchParams.get('agency')) || user.agency_id || null;
  const scopeUser = { ...user, agency_id: ag, role: ag ? 'atencion' : 'admin' };
  const today = limaDay(), t0 = limaDayStartUtc(today), y0 = limaDayStartUtc(addDays(today, -1));
  const d14 = limaDayStartUtc(addDays(today, -13));
  const stale = new Date(Date.now() - STALE_HOURS * 3600000).toISOString();
  const w = scopeWhere(scopeUser);
  const agWhere = (col) => ag ? `${col} = ?` : '1 = 1';
  const agB = ag ? [ag] : [];

  const [reg, moving, ready, cash, chart, attnPay, attnStale, attnReady, network, vehicles, agencies] = await Promise.all([
    first(env, `SELECT SUM(created_at >= ?) AS today, SUM(created_at < ?) AS yesterday FROM shipments WHERE ${agWhere('origin_id')} AND created_at >= ?`, t0, t0, ...agB, y0),
    first(env, `SELECT COUNT(*) AS n, SUM(last_move_at < ?) AS stale FROM shipments s WHERE s.status IN ('en_transito','en_parada') AND ${w.sql}`, stale, ...w.binds),
    first(env, `SELECT COUNT(*) AS n, SUM(pay_status <> 'pagado') AS unpaid FROM shipments WHERE status = 'en_destino' AND ${agWhere('current_agency_id')}`, ...agB),
    first(env, `SELECT COALESCE(SUM(CASE WHEN status = 'verificado' AND verified_at >= ? THEN amount_cents END), 0) AS cents,
                SUM(status = 'por_verificar') AS pending FROM payments WHERE ${agWhere('agency_id')}`, t0, ...agB),
    all(env, `SELECT date(created_at, '-5 hours') AS day, COUNT(*) AS n, SUM(total_cents) AS cents FROM shipments
              WHERE ${agWhere('origin_id')} AND created_at >= ? GROUP BY day ORDER BY day`, ...agB, d14),
    all(env, `SELECT p.id, p.method, p.amount_cents, s.code FROM payments p JOIN shipments s ON s.id = p.shipment_id
              WHERE p.status = 'por_verificar' AND ${agWhere('p.agency_id')} ORDER BY p.created_at LIMIT 4`, ...agB),
    all(env, `SELECT s.code, s.last_move_at, s.status, c.name AS current FROM shipments s LEFT JOIN agencies c ON c.id = s.current_agency_id
              WHERE s.status IN ('en_transito','en_parada') AND s.last_move_at < ? AND ${w.sql} ORDER BY s.last_move_at LIMIT 4`, stale, ...w.binds),
    all(env, `SELECT code, pay_status, total_cents FROM shipments WHERE status = 'en_destino' AND ${agWhere('current_agency_id')} ORDER BY last_move_at LIMIT 4`, ...agB),
    all(env, `SELECT a.id, a.name, a.map_x, a.map_y,
                (SELECT COUNT(*) FROM shipments s WHERE s.origin_id = a.id AND s.created_at >= ?) AS today,
                (SELECT COUNT(*) FROM shipments s WHERE s.current_agency_id = a.id AND s.status = 'en_parada') AS stop,
                (SELECT COUNT(*) FROM shipments s WHERE s.current_agency_id = a.id AND s.status = 'en_destino') AS ready,
                (SELECT COUNT(*) FROM shipments s WHERE s.current_agency_id = a.id AND s.status = 'registrada') AS waiting
              FROM agencies a WHERE a.active = 1 ORDER BY a.id`, t0),
    all(env, `SELECT ve.id, ve.plate, ve.model, u.name AS driver,
                (SELECT COUNT(*) FROM shipments s WHERE s.vehicle_id = ve.id AND s.status = 'en_transito') AS load,
                e.type AS last_type, e.at AS last_at, e.agency_id AS last_agency
              FROM vehicles ve
              LEFT JOIN users u ON u.vehicle_id = ve.id AND u.role = 'chofer' AND u.active = 1
              LEFT JOIN events e ON e.id = (SELECT id FROM events e2 WHERE e2.vehicle_id = ve.id ORDER BY e2.at DESC, e2.id DESC LIMIT 1)
              WHERE ve.active = 1 ORDER BY ve.plate`),
    all(env, 'SELECT id, name FROM agencies WHERE active = 1'),
  ]);

  // a dónde va cada vehículo en ruta: al siguiente destino de lo que lleva
  const next = await all(env, `SELECT s.vehicle_id, s.current_agency_id, s.route_id, s.origin_id, s.dest_id FROM shipments s WHERE s.status = 'en_transito' AND s.vehicle_id IS NOT NULL`);
  const stops = {};
  for (const r of await all(env, 'SELECT route_id, agency_id FROM route_stops ORDER BY route_id, seq')) (stops[r.route_id] ||= []).push(r.agency_id);
  const heading = {};
  for (const s of next) {
    const r = stops[s.route_id], i = r.indexOf(s.current_agency_id);
    if (i >= 0 && r[i + 1] && !heading[s.vehicle_id]) heading[s.vehicle_id] = { from: s.current_agency_id, to: r[i + 1] };
  }
  const name = Object.fromEntries(agencies.map(a => [a.id, a.name]));

  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(today, -i), row = chart.find(c => c.day === d);
    days.push({ day: d, n: row?.n ?? 0, cents: row?.cents ?? 0 });
  }

  const attention = [
    ...attnPay.map(p => ({ kind: 'pago', code: p.code, id: p.id, text: `Pago ${p.method} sin verificar`, amount_cents: p.amount_cents })),
    ...attnStale.map(s => ({ kind: 'demora', code: s.code, text: `${Math.floor((Date.parse(nowIso()) - Date.parse(s.last_move_at)) / 3600000)} h sin movimiento${s.current ? ` en ${s.current}` : ''}` })),
    ...attnReady.map(s => ({ kind: 'entrega', code: s.code, text: s.pay_status === 'pagado' ? 'Lista para entregar' : 'Lista para entregar, cobro pendiente', amount_cents: s.pay_status === 'pagado' ? null : s.total_cents })),
  ];

  return {
    agency_id: ag,
    agency_name: ag ? name[ag] : null,
    kpis: {
      registered_today: reg?.today ?? 0, registered_yesterday: reg?.yesterday ?? 0,
      moving: moving?.n ?? 0, stale: moving?.stale ?? 0,
      ready: ready?.n ?? 0, ready_unpaid: ready?.unpaid ?? 0,
      cash_today_cents: cash?.cents ?? 0, payments_pending: cash?.pending ?? 0,
    },
    days,
    attention,
    network: network,
    vehicles: vehicles.map(v => ({
      id: v.id, plate: v.plate, model: v.model, driver: v.driver, load: v.load,
      last_type: v.last_type, last_at: v.last_at, last_agency: v.last_agency ? name[v.last_agency] : null,
      last_agency_id: v.last_agency,
      moving: v.load > 0 && heading[v.id] ? { from: heading[v.id].from, to: heading[v.id].to, from_name: name[heading[v.id].from], to_name: name[heading[v.id].to] } : null,
    })),
    latest: await latestList({ env, user: scopeUser, url: new URL(`http://x/?limit=10&status=${encodeURIComponent(url.searchParams.get('status') || '')}`) }),
  };
}
