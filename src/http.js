// Utilidades HTTP y de D1 compartidas por las rutas.

export class HttpError extends Error {
  constructor(status, message, field) { super(message); this.status = status; this.field = field; }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

const MAX_BODY = 1_500_000;

export async function readBody(req) {
  if (!['POST', 'PUT'].includes(req.method)) return {};
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'Se esperaba JSON.');
  const text = await req.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'Los datos enviados son demasiado grandes.');
  if (!text) return {};
  try { return JSON.parse(text); } catch { throw new HttpError(400, 'JSON no válido.'); }
}

// Las escrituras solo se aceptan desde el mismo origen (además de la cookie SameSite=Lax).
export function checkOrigin(req, url) {
  if (['GET', 'HEAD'].includes(req.method)) return;
  const origin = req.headers.get('origin');
  if (origin !== url.origin) throw new HttpError(403, 'Origen no permitido.');
}

export function getCookie(req, name) {
  const raw = req.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export const all = async (env, sql, ...binds) => (await env.DB.prepare(sql).bind(...binds).all()).results;
export const first = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).first();
export const run = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds).run();
export const stmt = (env, sql, ...binds) => env.DB.prepare(sql).bind(...binds);

export const int = (v, label = 'El valor') => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${label} no es válido.`);
  return n;
};

// Imagen en data URL (foto de entrega, constancia, QR de cobro). Máximo ~300 KB de imagen.
export function dataImage(v, label = 'La imagen') {
  if (v == null || v === '') return null;
  const s = String(v);
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) throw new HttpError(400, `${label} no es una imagen válida.`);
  if (s.length > 410_000) throw new HttpError(413, `${label} pesa más de 300 KB; toma otra con menos resolución.`);
  return s;
}
