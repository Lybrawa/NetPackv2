// Principio III: qué rol puede hacer qué. El servidor llama a can() en cada ruta.

const RULES = {
  'panel:view':        ['admin', 'atencion'],
  'shipment:create':   ['admin', 'atencion'],
  'shipment:list':     ['admin', 'atencion'],
  'shipment:view':     ['admin', 'atencion'],
  'movement:dispatch': ['admin', 'atencion'],
  'movement:arrive':   ['admin', 'atencion'],
  'movement:missing':  ['admin', 'atencion'],
  'delivery:create':   ['admin', 'atencion'],
  'payment:create':    ['admin', 'atencion'],
  'payment:verify':    ['admin', 'atencion'],
  'payment:list':      ['admin', 'atencion'],
  'driver:view':       ['chofer'],
  'driver:load':       ['chofer'],
  'admin:manage':      ['admin'],
};

export function can(user, action) {
  if (!user || !user.active) return false;
  const roles = RULES[action];
  if (!roles) throw new Error(`Acción desconocida: ${action}`);
  return roles.includes(user.role);
}

// Operaciones de ventanilla: necesitan una agencia. Atención solo opera en la suya.
export function operatingAgency(user) {
  if (user.role === 'atencion' || user.role === 'admin') return user.agency_id ?? null;
  return null;
}

// Una guía es visible para atención si su ruta pasa por su agencia; admin ve todo.
export function canSeeShipment(user, routeAgencyIds) {
  if (user.role === 'admin') return true;
  if (user.role === 'atencion') return routeAgencyIds.includes(user.agency_id);
  return false;
}

export const ROLES = Object.freeze(['admin', 'atencion', 'chofer']);
