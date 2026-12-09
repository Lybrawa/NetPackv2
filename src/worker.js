// NetPack: un solo Worker. /api/* es JSON, /media/* sale de R2 y el resto lo sirve Static Assets.
import { HttpError, json, readBody, checkOrigin } from './http.js';
import { can } from './domain/permissions.js';
import { ValidationError } from './domain/validate.js';
import { DomainError } from './domain/status.js';
import * as auth from './auth.js';
import * as pub from './api/public.js';
import * as ship from './api/shipments.js';
import * as mov from './api/movement.js';
import * as del from './api/delivery.js';
import * as pay from './api/payments.js';
import * as drv from './api/driver.js';
import * as adm from './api/admin.js';
import { panel } from './api/panel.js';
import { serveMedia } from './media.js';
import { verifyTurnstile, turnstileOn } from './turnstile.js';
import { cachedJson, bumpCache, invalidates } from './cache.js';
import * as assistant from './assistant.js';
import { enforceTransport, withSecurityHeaders, rateLimit } from './security.js';

// Consultas frecuentes que se sirven desde la caché (ver src/cache.js).
const fromCache = {
  // portada: agencias y tarifas; cambia solo desde Administración
  info: c => cachedJson(c, { key: 'info', ttl: 600, versioned: true, browser: 60 }, () => pub.info(c)),
  // rastreo público: 30 s, para que un cambio de estado se vea casi de inmediato
  track: c => cachedJson(c, { key: `track:${String(c.params.code).toUpperCase()}`, ttl: 30, browser: 15 }, () => pub.track(c)),
  // catálogo del registro: igual para todo el personal de una agencia
  catalog: c => cachedJson(c, { key: `catalog:${c.user.agency_id ?? 0}`, ttl: 300, versioned: true, pub: false }, () => ship.catalog(c)),
};

// [método, ruta, acción requerida (null = público, 'session' = cualquier sesión), manejador]
const ROUTES = [
  ['GET', '/api/public/track/:code', null, fromCache.track],
  ['GET', '/api/public/info', null, fromCache.info],
  // asistente de rastreo (Workers AI): responde sobre una guía con sus datos públicos
  ['POST', '/api/public/ask', null, assistant.ask],

  ['GET', '/api/auth/config', null, ({ env }) => json({ turnstile: turnstileOn(env) && env.TURNSTILE_SITE_KEY ? env.TURNSTILE_SITE_KEY : null }, 200,
    { 'cache-control': 'public, max-age=600' })],
  ['POST', '/api/auth/login', null, async ({ req, env, body }) => {
    // el CAPTCHA se comprueba antes de mirar la contraseña, así no cuenta como intento fallido
    await verifyTurnstile(env, body.captcha, req.headers.get('cf-connecting-ip'));
    const { user, cookie } = await auth.login(env, body.username, body.password);
    return json({ user }, 200, { 'set-cookie': cookie });
  }],
  ['POST', '/api/auth/logout', 'session', async ({ env, user }) => {
    await auth.logout(env, user);
    return json({ ok: true }, 200, { 'set-cookie': auth.sessionCookie('', 0) });
  }],
  ['GET', '/api/auth/me', 'session', ({ user }) => ({ user: auth.publicUser(user) })],
  ['POST', '/api/auth/password', 'session', async ({ env, user, body }) => {
    await auth.changePassword(env, user, body.current, body.next);
    return { ok: true };
  }],
  ['PUT', '/api/profile', 'session', async ({ env, user, body }) => ({ user: await auth.updateProfile(env, user, body) })],

  ['GET', '/api/panel', 'panel:view', panel],
  ['GET', '/api/catalog', 'shipment:create', fromCache.catalog],
  ['POST', '/api/quote', 'shipment:create', ship.quote],
  ['POST', '/api/shipments', 'shipment:create', ship.create],
  ['GET', '/api/shipments', 'shipment:list', ship.list],
  ['GET', '/api/shipments/:code', 'shipment:view', ship.detail],
  ['GET', '/api/customers/:doc', 'shipment:create', ship.customer],

  ['GET', '/api/movement/outgoing', 'movement:dispatch', mov.outgoing],
  ['POST', '/api/movement/dispatch', 'movement:dispatch', mov.dispatch],
  ['GET', '/api/movement/incoming', 'movement:arrive', mov.incoming],
  ['POST', '/api/movement/arrive', 'movement:arrive', mov.arrive],
  ['POST', '/api/movement/missing', 'movement:missing', mov.missing],

  ['GET', '/api/delivery/:code', 'delivery:create', del.show],
  ['POST', '/api/delivery', 'delivery:create', del.deliver],

  ['GET', '/api/payments', 'payment:list', pay.list],
  ['GET', '/api/payments/qr', 'payment:create', pay.qr],
  ['GET', '/api/payments/:id/proof', 'payment:list', pay.proof],
  ['POST', '/api/payments', 'payment:create', pay.create],
  ['POST', '/api/payments/:id/verify', 'payment:verify', pay.verify],
  ['POST', '/api/payments/:id/reject', 'payment:verify', pay.reject],

  ['GET', '/api/driver', 'driver:view', drv.view],
  ['POST', '/api/driver/load', 'driver:load', drv.load],
  ['POST', '/api/driver/unload', 'driver:load', drv.unload],

  ['GET', '/api/admin/users', 'admin:manage', adm.users],
  ['POST', '/api/admin/users', 'admin:manage', adm.createUser],
  ['PUT', '/api/admin/users/:id', 'admin:manage', adm.updateUser],
  ['POST', '/api/admin/users/:id/password', 'admin:manage', adm.resetPassword],
  ['GET', '/api/admin/agencies', 'admin:manage', adm.agencies],
  ['POST', '/api/admin/agencies', 'admin:manage', adm.createAgency],
  ['PUT', '/api/admin/agencies/:id', 'admin:manage', adm.updateAgency],
  ['GET', '/api/admin/vehicles', 'admin:manage', adm.vehicles],
  ['POST', '/api/admin/vehicles', 'admin:manage', adm.createVehicle],
  ['PUT', '/api/admin/vehicles/:id', 'admin:manage', adm.updateVehicle],
  ['GET', '/api/admin/routes', 'admin:manage', adm.routes],
  ['POST', '/api/admin/routes', 'admin:manage', adm.createRoute],
  ['GET', '/api/admin/tariffs', 'admin:manage', adm.tariffs],
  ['POST', '/api/admin/tariffs', 'admin:manage', adm.createTariff],
  ['GET', '/api/admin/settings', 'admin:manage', adm.getSettings],
  ['PUT', '/api/admin/settings', 'admin:manage', adm.putSettings],
].map(([method, path, action, handler]) => ({
  method, action, handler,
  re: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'),
}));

async function api(req, env, url, exec) {
  const match = ROUTES.map(r => ({ r, m: r.re.exec(url.pathname) })).filter(x => x.m);
  if (!match.length) throw new HttpError(404, 'Ruta no encontrada.');
  const hit = match.find(x => x.r.method === req.method);
  if (!hit) throw new HttpError(405, 'Método no permitido.');
  const { r, m } = hit;

  checkOrigin(req, url);
  await rateLimit(env, req, url);
  const ctx = { req, env, url, exec, params: m.groups ?? {}, user: null, body: await readBody(req) };

  if (r.action) {
    ctx.user = await auth.currentUser(env, req);
    if (!ctx.user) throw new HttpError(401, 'Tu sesión terminó. Vuelve a ingresar.');
    // con contraseña temporal solo se permite cambiarla, ver la sesión o salir
    if (ctx.user.must_change && !url.pathname.startsWith('/api/auth/')) throw new HttpError(403, 'Cambia tu contraseña temporal para continuar.');
    if (r.action !== 'session' && !can(ctx.user, r.action)) throw new HttpError(403, 'Tu rol no tiene acceso a esta acción.');
  }

  const out = await r.handler(ctx);
  if (invalidates(req.method, url.pathname)) await bumpCache(env);
  return out instanceof Response ? out : json(out);
}

async function handle(req, env, url, exec) {
  if (url.pathname.startsWith('/media/')) return serveMedia(req, env, url, exec);
  try {
    return await api(req, env, url, exec);
  } catch (e) {
    if (e instanceof HttpError || e instanceof DomainError || e instanceof ValidationError) {
      return json({ error: e.message, field: e.field }, e.status);
    }
    console.error(e);
    return json({ error: 'Ocurrió un error inesperado. Intenta de nuevo.' }, 500);
  }
}

export default {
  async fetch(req, env, exec) {
    const url = new URL(req.url);
    const blocked = enforceTransport(req, url);
    if (blocked) return blocked;
    // la página (y lo demás de public/) lleva sus cabeceras desde public/_headers
    if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/media/')) return env.ASSETS.fetch(req);
    return withSecurityHeaders(await handle(req, env, url, exec));
  },
};
