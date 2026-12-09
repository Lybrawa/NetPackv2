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
  const text = await req.text();
  // acciones como verificar o rechazar un pago se envían sin cuerpo (y sin content-type)
  if (!text) return {};
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'Se esperaba JSON.');
  if (text.length > MAX_BODY) throw new HttpError(413, 'Los datos enviados son demasiado grandes.');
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
