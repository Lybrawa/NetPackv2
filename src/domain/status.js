// Máquina de estados de una guía. Funciones puras: reciben la guía y la ruta, devuelven el cambio o lanzan error.

export class DomainError extends Error {
  constructor(message, status = 409) { super(message); this.status = status; }
}

export const STATUS_LABEL = {
  registrada: 'Registrada',
  en_transito: 'En tránsito',
  en_parada: 'En parada intermedia',
  en_destino: 'En agencia destino',
  entregada: 'Entregada',
};

// stops: ids de agencia en orden de la ruta. La guía recorre desde origin_id hasta dest_id.
export function legStops(stops, originId, destId) {
  const a = stops.indexOf(originId), b = stops.indexOf(destId);
  if (a < 0 || b < 0 || a >= b) throw new DomainError('La ruta no une ese origen con ese destino.', 400);
  return stops.slice(a, b + 1);
}

export function dispatch(s, agencyId, vehicleId) {
  if (!vehicleId) throw new DomainError('Elige el vehículo de salida.', 400);
  if (s.status === 'entregada') throw new DomainError(`${s.code} ya fue entregada.`);
  if (!['registrada', 'en_parada'].includes(s.status)) throw new DomainError(`${s.code} no está en una agencia (${STATUS_LABEL[s.status].toLowerCase()}).`);
  if (s.current_agency_id !== agencyId) throw new DomainError(`${s.code} no está en esta agencia.`);
  return { status: 'en_transito', current_agency_id: agencyId, vehicle_id: vehicleId, loaded: 0, event: 'salida' };
}

// Llegada a agencyId: válida si la agencia está más adelante en la ruta que la última agencia de la guía.
export function arrive(s, legs, agencyId) {
  if (s.status !== 'en_transito') {
    if (s.status === 'entregada') throw new DomainError(`${s.code} ya fue entregada.`);
    if (s.current_agency_id === agencyId) throw new DomainError(`${s.code} ya figura en esta agencia.`);
    throw new DomainError(`${s.code} no está en tránsito; primero debe registrarse su salida.`);
  }
  const here = legs.indexOf(agencyId), from = legs.indexOf(s.current_agency_id);
  if (here < 0 || here <= from) throw new DomainError(`${s.code} no pasa por esta agencia.`, 403);
  const atDest = agencyId === s.dest_id;
  return {
    status: atDest ? 'en_destino' : 'en_parada',
    current_agency_id: agencyId,
    vehicle_id: null,
    loaded: 0,
    event: atDest ? 'llegada_destino' : 'llegada_parada',
  };
}

export function missing(s, vehicleId) {
  if (s.status !== 'en_transito' || s.vehicle_id !== vehicleId) throw new DomainError(`${s.code} no viaja en ese vehículo.`);
  return { event: 'faltante' };
}

export function load(s, vehicleId) {
  if (s.status !== 'en_transito' || s.vehicle_id !== vehicleId) throw new DomainError(`${s.code} no está despachada a tu vehículo.`, 403);
  if (s.loaded) throw new DomainError(`${s.code} ya está a bordo.`);
  return { loaded: 1, event: 'cargada' };
}

export function unload(s, vehicleId) {
  if (s.status !== 'en_transito' || s.vehicle_id !== vehicleId) throw new DomainError(`${s.code} no está en tu vehículo.`, 403);
  if (!s.loaded) throw new DomainError(`${s.code} no figura a bordo.`);
  return { loaded: 0, event: 'descargada' };
}

export function canDeliver(s, agencyId, dni) {
  if (s.status === 'entregada') throw new DomainError(`${s.code} ya fue entregada.`);
  if (s.status !== 'en_destino' || s.current_agency_id !== agencyId) throw new DomainError(`${s.code} no está lista para entregar en esta agencia.`);
  if (String(dni ?? '').trim() !== s.rcpt_doc) throw new DomainError('El documento no coincide con el del destinatario.', 403);
  if (s.pay_status !== 'pagado') throw new DomainError(s.pay_status === 'por_verificar' ? 'El pago está por verificar; confírmalo antes de entregar.' : 'Falta cobrar la guía antes de entregarla.');
  return { status: 'entregada', current_agency_id: agencyId, event: 'entregada' };
}

// Texto de cada evento para la línea de tiempo. public = sin eventos internos.
const EVENT_TEXT = {
  registrada: () => 'Registrada en agencia de origen',
  salida: e => `Salió en vehículo ${e.plate ?? ''}`.trim(),
  cargada: e => `Cargada en vehículo ${e.plate ?? ''}`.trim(),
  descargada: e => `Descargada del vehículo ${e.plate ?? ''}`.trim(),
  llegada_parada: () => 'Llegó a parada intermedia',
  llegada_destino: () => 'Llegó a la agencia de destino',
  faltante: () => 'Reportada como faltante',
  pago_registrado: () => 'Pago registrado, por verificar',
  pago_verificado: () => 'Pago verificado',
  pago_rechazado: () => 'Pago rechazado',
  entregada: () => 'Entregada al destinatario',
};
const PUBLIC_EVENTS = new Set(['registrada', 'salida', 'llegada_parada', 'llegada_destino', 'entregada']);

export const eventText = e => (EVENT_TEXT[e.type] ?? (() => e.type))(e);
export const isPublicEvent = type => PUBLIC_EVENTS.has(type);

export const STALE_HOURS = 48;
