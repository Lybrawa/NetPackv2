// Las horas se guardan en UTC; el "día" de los tableros es el de Lima (UTC−5, sin horario de verano).
const LIMA_OFFSET_MS = 5 * 3600 * 1000;

export const nowIso = () => new Date().toISOString();

export function limaDay(iso = nowIso()) {
  return new Date(Date.parse(iso) - LIMA_OFFSET_MS).toISOString().slice(0, 10);
}

// Inicio del día de Lima (YYYY-MM-DD) expresado en UTC ISO.
export function limaDayStartUtc(day) {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + LIMA_OFFSET_MS).toISOString();
}

export function addDays(day, n) {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + n * 86400000).toISOString().slice(0, 10);
}

export function limaYear(iso = nowIso()) {
  return Number(limaDay(iso).slice(0, 4));
}

export const hoursSince = (iso, now = nowIso()) => (Date.parse(now) - Date.parse(iso)) / 3600000;
