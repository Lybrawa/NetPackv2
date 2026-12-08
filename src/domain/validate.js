// Validaciones de datos de ventanilla. Devuelven el valor limpio o lanzan un error con mensaje para el usuario.

export class ValidationError extends Error {
  constructor(message, field) { super(message); this.field = field; this.status = 400; }
}

const digits = s => String(s ?? '').replace(/\D/g, '');

export function doc(type, value, field = 'doc') {
  const v = String(value ?? '').trim().toUpperCase().replace(/\s/g, '');
  if (type === 'DNI') { if (!/^\d{8}$/.test(v)) throw new ValidationError('El DNI debe tener 8 dígitos.', field); }
  else if (type === 'RUC') { if (!/^(10|15|17|20)\d{9}$/.test(v)) throw new ValidationError('El RUC debe tener 11 dígitos y empezar en 10 o 20.', field); }
  else if (type === 'CE') { if (!/^[A-Z0-9]{8,12}$/.test(v)) throw new ValidationError('El carné de extranjería debe tener entre 8 y 12 caracteres.', field); }
  else throw new ValidationError('Tipo de documento no válido.', field);
  return v;
}

export function phone(value, field = 'phone') {
  const v = digits(value);
  if (!/^9\d{8}$/.test(v)) throw new ValidationError('El teléfono debe tener 9 dígitos y empezar en 9.', field);
  return v;
}

export function name(value, field = 'name') {
  const v = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (v.length < 3 || v.length > 120) throw new ValidationError('Escribe nombres y apellidos.', field);
  return v;
}

export function text(value, { field = 'text', min = 0, max = 200, label = 'El texto' } = {}) {
  const v = String(value ?? '').trim();
  if (v.length < min) throw new ValidationError(`${label} es obligatorio.`, field);
  if (v.length > max) throw new ValidationError(`${label} admite hasta ${max} caracteres.`, field);
  return v;
}

export function email(value, field = 'email') {
  const v = String(value ?? '').trim();
  if (!v) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || v.length > 120) throw new ValidationError('Correo no válido.', field);
  return v.toLowerCase();
}

// "4.5", "4,5" → 4500 g. Hasta 200 kg por guía.
export function weightG(value, field = 'weight') {
  const n = Number(String(value ?? '').replace(',', '.').trim());
  if (!Number.isFinite(n) || n <= 0) throw new ValidationError('El peso debe ser mayor que 0.', field);
  if (n > 200) throw new ValidationError('El peso máximo por guía es 200 kg.', field);
  return Math.round(n * 1000);
}

// "S/ 300.00", "300" → 30000 céntimos.
export function money(value, field = 'money') {
  if (value === '' || value == null) return 0;
  const n = Number(String(value).replace(/[^\d.,]/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) throw new ValidationError('Monto no válido.', field);
  return Math.round(n * 100);
}

export function opNumber(value, field = 'op_number') {
  const v = String(value ?? '').trim().toUpperCase().replace(/\s/g, '');
  if (!/^[A-Z0-9-]{4,30}$/.test(v)) throw new ValidationError('Escribe el número de operación que figura en la constancia.', field);
  return v;
}

export function password(value, field = 'password') {
  const v = String(value ?? '');
  if (v.length < 8 || v.length > 128) throw new ValidationError('La contraseña debe tener al menos 8 caracteres.', field);
  return v;
}

export function formatCode(year, n) {
  return `NPK-${year}-${String(n).padStart(4, '0')}`;
}

// Acepta "npk 2026 152", "NPK-2026-0152", "NPK20260152". Devuelve null si no parece una guía.
export function normalizeCode(value) {
  const v = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = /^NPK(\d{4})(\d{1,6})$/.exec(v);
  return m ? formatCode(m[1], Number(m[2])) : null;
}
