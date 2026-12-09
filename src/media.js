// Archivos en R2 (binding MEDIA). La base solo guarda la ruta "/media/<carpeta>/<nombre>".
//  - sitio/       fotos y videos de la web, públicos (se suben con `npm run media:remote`)
//  - qr/          QR de cobro de cada agencia, público: el asistente se lo muestra al cliente para pagar
//  - perfiles/    fotos de perfil del personal        ┐
//  - entregas/    fotos de la entrega                 ├ solo con sesión iniciada
//  - constancias/ capturas de pago                    ┘
import { HttpError } from './http.js';
import { currentUser } from './auth.js';

const TYPES = { jpeg: 'jpg', png: 'png', webp: 'webp' };
const DATA_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const PRIVATE = ['perfiles', 'entregas', 'constancias'];
const PATH_RE = /^\/media\/(sitio|perfiles|entregas|constancias|qr)\/[A-Za-z0-9._-]+$/;

export const isMediaPath = (v, folder) => typeof v === 'string' && PATH_RE.test(v) && v.startsWith(`/media/${folder}/`);

// Recibe la imagen como data URL (ya reducida en el navegador), la guarda en R2 y devuelve su ruta.
// Una ruta /media/<folder>/… ya guardada se acepta tal cual (p. ej. al reenviar el mismo QR).
export async function storeImage(env, v, folder, { label = 'La imagen', maxBytes = 300_000, field } = {}) {
  if (v == null || v === '') return null;
  if (isMediaPath(v, folder)) return v;
  const m = DATA_RE.exec(String(v));
  if (!m) throw new HttpError(400, `${label} no es una imagen válida.`, field);
  const bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
  if (bytes.length > maxBytes) throw new HttpError(413, `${label} pesa más de ${Math.round(maxBytes / 1000)} KB; elige otra con menos resolución.`, field);
  const key = `${folder}/${crypto.randomUUID()}.${TYPES[m[1]]}`;
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: `image/${m[1]}` } });
  return `/media/${key}`;
}

// Borra un archivo reemplazado (si era de R2); los data URL antiguos no ocupan R2.
export async function dropImage(env, path) {
  if (typeof path === 'string' && PATH_RE.test(path)) await env.MEDIA.delete(path.slice('/media/'.length));
}

export async function serveMedia(req, env, url, exec) {
  if (!['GET', 'HEAD'].includes(req.method)) return new Response('Método no permitido.', { status: 405 });
  if (!PATH_RE.test(url.pathname)) return new Response('No encontrado.', { status: 404 });
  const key = decodeURIComponent(url.pathname.slice('/media/'.length));
  const folder = key.split('/')[0];
  if (PRIVATE.includes(folder) && !(await currentUser(env, req))) return new Response('Inicia sesión.', { status: 401 });

  // Las públicas (fondos, fotos, videos de la web) completas se guardan en la caché de Cloudflare y no se
  // vuelven a leer de R2. Los pedidos por partes (videos) van a R2, que responde el rango exacto.
  const cache = folder === 'sitio' && req.method === 'GET' && !req.headers.has('range')
    && typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = cache && new Request(url.toString());
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  const obj = await env.MEDIA.get(key, { range: req.headers, onlyIf: req.headers });
  if (!obj) return new Response('No encontrado.', { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('accept-ranges', 'bytes');
  // las privadas tienen nombre único e inmutable, pero no deben quedar en cachés compartidas
  headers.set('cache-control', PRIVATE.includes(folder) ? 'private, max-age=86400, immutable' : 'public, max-age=604800');
  if (!('body' in obj)) return new Response(null, { status: 304, headers });
  if (obj.range && req.headers.has('range')) {
    const { offset = 0, length = obj.size - offset } = obj.range;
    headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    headers.set('content-length', String(length));
    return new Response(req.method === 'HEAD' ? null : obj.body, { status: 206, headers });
  }
  headers.set('content-length', String(obj.size));
  const res = new Response(req.method === 'HEAD' ? null : obj.body, { headers });
  if (cache) {
    const put = cache.put(cacheKey, res.clone());
    exec?.waitUntil ? exec.waitUntil(put) : await put;
  }
  return res;
}
