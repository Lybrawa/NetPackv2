// Medidas de seguridad del transporte y de las respuestas. NetPack vive en workers.dev, donde no hay
// ajustes de zona (Always Use HTTPS, TLS mínimo, HSTS del panel), así que se aplican aquí:
//  - HTTP se redirige a HTTPS y se rechaza TLS 1.0/1.1
//  - cabeceras de seguridad en la API y en /media (las páginas las ponen public/_headers)
//  - límites de peticiones por IP con el binding de Rate Limiting (plan gratuito)
import { HttpError } from './http.js';

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);
const OLD_TLS = new Set(['TLSv1', 'TLSv1.1', 'TLSv1.0']);

// Devuelve una respuesta si la petición no debe seguir (HTTP plano o TLS viejo); si no, null.
export function enforceTransport(req, url) {
  if (LOCAL.has(url.hostname)) return null; // `wrangler dev` corre en http://localhost
  if (url.protocol === 'http:') {
    if (!['GET', 'HEAD'].includes(req.method)) {
      // un formulario o fetch por HTTP ya expuso sus datos: no se reenvía, se rechaza
      return new Response('Usa https://', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    url.protocol = 'https:';
    return Response.redirect(url.toString(), 301);
  }
  const tls = req.cf?.tlsVersion;
  if (tls && OLD_TLS.has(tls)) {
    return new Response('Tu navegador usa una versión de TLS insegura. Actualízalo para entrar a NetPack.', {
      status: 426, headers: { 'content-type': 'text/plain; charset=utf-8', upgrade: 'TLS/1.2' },
    });
  }
  return null;
}

export const HSTS = 'max-age=31536000; includeSubDomains';

// Cabeceras para respuestas que no son páginas (JSON de la API y archivos de R2).
const API_HEADERS = {
  'strict-transport-security': HSTS,
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
  'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
};

export function withSecurityHeaders(res) {
  const out = new Response(res.body, res); // las respuestas de fetch/caché tienen cabeceras inmutables
  for (const [k, v] of Object.entries(API_HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
  return out;
}

// [método, prefijo de ruta, binding]. La primera coincidencia gana.
const LIMITS = [
  ['POST', '/api/auth/login', 'RL_LOGIN'],     // fuerza bruta (además del bloqueo por cuenta)
  ['POST', '/api/public/ask', 'RL_AI'],        // asistente de IA: protege la cuota de Workers AI
  ['GET', '/api/public/track/', 'RL_TRACK'],   // evita recorrer códigos de guía
  [null, '/api/', 'RL_API'],                   // todo lo demás de la API
];

// Lanza 429 si la IP superó su límite. Sin binding (pruebas, dev sin configurar) no limita.
export async function rateLimit(env, req, url) {
  const hit = LIMITS.find(([m, p]) => (!m || m === req.method) && url.pathname.startsWith(p));
  const limiter = hit && env[hit[2]];
  if (!limiter?.limit) return;
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  let ok = true;
  try {
    ({ success: ok } = await limiter.limit({ key: `${hit[2]}:${ip}` }));
  } catch (e) {
    console.error('rate limit', e); // si el limitador falla, no se bloquea a nadie
  }
  if (!ok) throw new HttpError(429, 'Demasiadas solicitudes seguidas. Espera un minuto e inténtalo de nuevo.');
}
