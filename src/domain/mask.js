// Principio II: en público solo iniciales. "Raúl Alarcón Mendoza" → "R. A***** M."

export function maskName(full) {
  const parts = String(full ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  const ini = w => w[0].toUpperCase();
  const first = `${ini(parts[0])}.`;
  if (parts.length === 1) return first;
  // con 3 o más palabras, la penúltima es el primer apellido y la última el segundo
  const surnames = parts.length >= 3 ? parts.slice(-2) : parts.slice(-1);
  const masked = surnames.map((w, i) => i === 0 ? `${ini(w)}*****` : `${ini(w)}.`);
  return [first, ...masked].join(' ');
}
