// Caché de consultas frecuentes, en dos capas:
//  1. Memoria del Worker (cada instancia guarda lo que ya calculó; funciona también en workers.dev).
//  2. Caché de Cloudflare (Cache API) del centro de datos que atiende la consulta.
// Lo que depende de agencias, rutas, tarifas, vehículos o ajustes se guarda junto a una "versión" que vive en D1:
// cada cambio hecho desde Administración sube la versión y todas las instancias dejan de usar lo anterior.
import { json } from './http.js';

const mem = new Map(); // clave → { exp, data }
const VERSION_TTL = 5_000; // cada instancia relee la versión como mucho cada 5 s
let version = { exp: 0, v: null };

export async function memo(key, ttlMs, fn, now = Date.now()) {
  const hit = mem.get(key);
  if (hit && hit.exp > now) return hit.data;
  const data = await fn(); // si falla, no se guarda nada
  mem.set(key, { exp: now + ttlMs, data });
  if (mem.size > 500) mem.delete(mem.keys().next().value); // tope: se va lo más antiguo
  return data;
}

export function clearMemory() { mem.clear(); version = { exp: 0, v: null }; }

export async function cacheVersion(env, now = Date.now()) {
  if (version.v !== null && version.exp > now) return version.v;
  const row = await env.DB.prepare('SELECT v FROM cache_version WHERE id = 1').first();
  version = { exp: now + VERSION_TTL, v: row ? row.v : 0 };
  return version.v;
}

// Después de un cambio en Administración: todas las instancias verán la versión nueva en ≤ 5 s;
// esta, de inmediato.
export async function bumpCache(env) {
  await env.DB.prepare('UPDATE cache_version SET v = v + 1 WHERE id = 1').run();
  clearMemory();
}

// Escrituras que cambian agencias, rutas, tarifas, vehículos, choferes o ajustes: invalidan la caché.
export const invalidates = (method, path) =>
  !['GET', 'HEAD'].includes(method) && (path.startsWith('/api/admin/') || path === '/api/profile');

const edge = () => (typeof caches !== 'undefined' && caches.default) || null;

/**
 * Respuesta JSON cacheada. `key` identifica el contenido; `ttl` en segundos;
 * `versioned` = depende de datos que Administración puede cambiar.
 * `browser` = segundos que el navegador puede reutilizarla (0 = siempre pregunta).
 * `pub` = la respuesta es pública (portada, rastreo); si es del personal, el navegador la guarda solo para sí
 * y la caché de Cloudflare se usa únicamente por dentro del Worker, con una clave que no es una URL visitable.
 */
export async function cachedJson({ env, exec, url }, { key, ttl, versioned = false, browser = 0, pub = true }, fn) {
  const v = versioned ? await cacheVersion(env) : 0;
  const k = `${key}|v${v}`;
  const headers = {
    'cache-control': pub ? `public, max-age=${browser}, s-maxage=${ttl}` : `private, max-age=${browser}`,
    'x-netpack-cache': 'miss',
  };

  const cache = edge();
  const edgeKey = cache && new Request(`${url.origin}/__cache/${encodeURIComponent(k)}`);
  let layer = 'memoria';
  const data = await memo(k, ttl * 1000, async () => {
    if (cache) {
      const hit = await cache.match(edgeKey);
      if (hit) { layer = 'cloudflare'; return hit.json(); }
    }
    layer = 'miss';
    const fresh = await fn();
    if (cache) {
      const put = cache.put(edgeKey, json(fresh, 200, { 'cache-control': `public, s-maxage=${ttl}` }));
      exec?.waitUntil ? exec.waitUntil(put) : await put;
    }
    return fresh;
  });
  headers['x-netpack-cache'] = layer;
  return json(data, 200, headers);
}
