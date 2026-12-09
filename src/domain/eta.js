// Tiempo aproximado de llegada de una guía. Cada tramo usa el promedio real de los últimos viajes
// (si hay al menos 3) o, si no, una estimación por distancia en carretera entre las agencias.
// Es una referencia para el cliente, no un compromiso: el asistente siempre lo presenta como aproximado.

const ROAD_FACTOR = 1.45; // la carretera de sierra es ~45 % más larga que la línea recta
const KMH = 50;           // velocidad media de un vehículo de carga en esas rutas
const STOP_HOURS = 1;     // tiempo en cada parada intermedia (descarga, carga)

// Misma conversión que el mapa del panel (public/js/map.js): coordenadas del mapa → latitud/longitud.
export const mapToGeo = (x, y) => ({ lat: -10.9 - y * 3.5 / 598, lon: x * 6 / 1000 - 78.9 });

export function roadKm(a, b) {
  const p = mapToGeo(a.x, a.y), q = mapToGeo(b.x, b.y), rad = Math.PI / 180;
  const h = Math.sin((q.lat - p.lat) * rad / 2) ** 2 + Math.cos(p.lat * rad) * Math.cos(q.lat * rad) * Math.sin((q.lon - p.lon) * rad / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h)) * ROAD_FACTOR;
}

// history: { "idA-idB": horas promedio }
export function legHours(a, b, history = {}) {
  const real = history[`${a.id}-${b.id}`];
  if (real) return real;
  return Math.max(1, Math.round(roadKm(a, b) / KMH * 2) / 2);
}

const plural = h => { const n = Math.max(1, Math.round(h)); return `${n} ${n === 1 ? 'hora' : 'horas'}`; };
const lima = d => d.toLocaleString('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

// t: respuesta del rastreo público (route con id, name, x, y; events con type y at).
export function estimateArrival(t, history = {}, now = new Date()) {
  if (t.status === 'entregada') return { text: 'Ya fue entregada al destinatario.' };
  if (t.status === 'en_destino') return { text: `Ya llegó a ${t.dest} y está lista para recoger.` };
  const route = t.route;
  const idx = Math.max(0, route.findIndex(r => r.id === t.current_agency_id));
  const legs = route.slice(idx + 1).map((b, i) => legHours(route[idx + i], b, history));
  if (!legs.length) return { text: 'No hay un tramo pendiente para estimar.' };
  const hours = legs.reduce((s, h) => s + h, 0) + STOP_HOURS * (legs.length - 1);

  if (t.status === 'en_transito') {
    const left = [...t.events].reverse().find(e => e.type === 'salida');
    if (left) {
      const at = new Date(Date.parse(left.at) + hours * 3_600_000);
      if (at <= now) return { hours, text: `Según el tiempo habitual ya debería estar llegando a ${t.dest}; puede haber demoras en la carretera.` };
      return { hours, at: at.toISOString(), text: `Llegada aproximada a ${t.dest}: ${lima(at)} (unas ${plural(hours)} de viaje desde que salió de ${route[idx].name}).` };
    }
  }
  // registrada o en parada: todavía falta que salga el vehículo
  return { hours, text: `Aún no sale de ${route[idx].name}. Desde que salga, el viaje hasta ${t.dest} toma unas ${plural(hours)}${legs.length > 1 ? ', contando las paradas' : ''}.` };
}
