// NetPack: un solo Worker. /api/* es JSON; el resto lo sirve Static Assets.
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

// [método, ruta, acción requerida (null = público, 'session' = cualquier sesión), manejador]
const ROUTES = [
  ['GET', '/api/public/track/:code', null, pub.track],
  ['GET', '/api/public/info', null, pub.info],

  ['POST', '/api/auth/login', null, async ({ env, body }) => {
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
  ['GET', '/api/catalog', 'shipment:create', ship.catalog],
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

async function api(req, env, url) {
  const match = ROUTES.map(r => ({ r, m: r.re.exec(url.pathname) })).filter(x => x.m);
  if (!match.length) throw new HttpError(404, 'Ruta no encontrada.');
  const hit = match.find(x => x.r.method === req.method);
  if (!hit) throw new HttpError(405, 'Método no permitido.');
  const { r, m } = hit;

  checkOrigin(req, url);
  const ctx = { req, env, url, params: m.groups ?? {}, user: null, body: await readBody(req) };

  if (r.action) {
    ctx.user = await auth.currentUser(env, req);
    if (!ctx.user) throw new HttpError(401, 'Tu sesión terminó. Vuelve a ingresar.');
    // con contraseña temporal solo se permite cambiarla, ver la sesión o salir
    if (ctx.user.must_change && !url.pathname.startsWith('/api/auth/')) throw new HttpError(403, 'Cambia tu contraseña temporal para continuar.');
    if (r.action !== 'session' && !can(ctx.user, r.action)) throw new HttpError(403, 'Tu rol no tiene acceso a esta acción.');
  }

  const out = await r.handler(ctx);
  return out instanceof Response ? out : json(out);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      return await api(req, env, url);
    } catch (e) {
      if (e instanceof HttpError || e instanceof DomainError || e instanceof ValidationError) {
        return json({ error: e.message, field: e.field }, e.status);
      }
      console.error(e);
      return json({ error: 'Ocurrió un error inesperado. Intenta de nuevo.' }, 500);
    }
  },
};
