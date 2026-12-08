// Contraseñas con PBKDF2-SHA-256 (WebCrypto) y sesiones en D1. El token viaja en una cookie HttpOnly
// y en la base solo se guarda su hash.
import { HttpError, first, run, getCookie } from './http.js';
import * as v from './domain/validate.js';

const ITERATIONS = 100_000;
const SESSION_HOURS = 12;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
export const COOKIE = 'np_s';

const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

export async function hashPassword(password, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256);
  return { hash: b64(bits), salt: b64(salt) };
}

function safeEqual(a, b) {
  const x = enc.encode(a), y = enc.encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

export const publicUser = u => ({
  id: u.id, username: u.username, name: u.name, role: u.role,
  agency_id: u.agency_id, agency_name: u.agency_name ?? null,
  vehicle_id: u.vehicle_id, vehicle_plate: u.vehicle_plate ?? null,
  must_change: !!u.must_change,
  phone: u.phone ?? null, email: u.email ?? null, photo: u.photo ?? null,
});

const MAX_PHOTO = 140_000; // ~100 KB: la foto viaja en cada /api/auth/me

// Cada persona edita su propio nombre, foto y datos de contacto. Rol, agencia y vehículo los decide administración.
export async function updateProfile(env, user, body) {
  const name = v.name(body.name, 'name');
  const phone = body.phone ? v.phone(body.phone, 'phone') : null;
  const email = v.email(body.email, 'email');
  let photo = user.photo ?? null;
  if (body.photo === null || body.photo === '') photo = null;
  else if (body.photo !== undefined) {
    const s = String(body.photo);
    if (!/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(s)) throw new HttpError(400, 'La foto no es una imagen válida.', 'photo');
    if (s.length > MAX_PHOTO) throw new HttpError(413, 'La foto pesa demasiado; elige otra.', 'photo');
    photo = s;
  }
  await run(env, 'UPDATE users SET name = ?, phone = ?, email = ?, photo = ? WHERE id = ?', name, phone, email, photo, user.id);
  return publicUser({ ...user, name, phone, email, photo });
}

const USER_SQL = `SELECT u.*, a.name AS agency_name, ve.plate AS vehicle_plate
  FROM users u LEFT JOIN agencies a ON a.id = u.agency_id LEFT JOIN vehicles ve ON ve.id = u.vehicle_id`;

export async function login(env, username, password) {
  const bad = new HttpError(401, 'Usuario o contraseña incorrectos.');
  const name = String(username ?? '').trim();
  if (!name || !password) throw bad;
  const u = await first(env, `${USER_SQL} WHERE u.username = ?`, name);
  if (!u || !u.active) throw bad;
  const now = new Date();
  if (u.locked_until && Date.parse(u.locked_until) > now.getTime()) {
    throw new HttpError(429, 'Demasiados intentos fallidos. Espera 15 minutos o pide a administración que restablezca tu contraseña.');
  }

  let ok = false;
  if (u.pass_hash) {
    ok = safeEqual((await hashPassword(String(password), u.pass_salt)).hash, u.pass_hash);
  } else if (u.role === 'admin' && env.ADMIN_INITIAL_PASSWORD) {
    // primer ingreso de la cuenta de administración: la contraseña sale del secreto y se guarda su hash
    ok = safeEqual(String(password), env.ADMIN_INITIAL_PASSWORD);
    if (ok) {
      const h = await hashPassword(String(password));
      await run(env, 'UPDATE users SET pass_hash = ?, pass_salt = ?, must_change = 1 WHERE id = ?', h.hash, h.salt, u.id);
      u.must_change = 1;
    }
  }

  if (!ok) {
    const failed = u.failed + 1;
    if (failed >= MAX_FAILED) {
      await run(env, 'UPDATE users SET failed = 0, locked_until = ? WHERE id = ?', new Date(now.getTime() + LOCK_MINUTES * 60000).toISOString(), u.id);
    } else {
      await run(env, 'UPDATE users SET failed = ? WHERE id = ?', failed, u.id);
    }
    throw bad;
  }

  const token = b64(crypto.getRandomValues(new Uint8Array(32)).buffer).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' })[c]);
  const expires = new Date(now.getTime() + SESSION_HOURS * 3600000).toISOString();
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET failed = 0, locked_until = NULL WHERE id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(u.id, now.toISOString()),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), u.id, expires),
  ]);
  return { user: publicUser(u), cookie: sessionCookie(token, SESSION_HOURS * 3600) };
}

export function sessionCookie(token, maxAge) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export async function currentUser(env, req) {
  const token = getCookie(req, COOKIE);
  if (!token) return null;
  const u = await first(env,
    `${USER_SQL} JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
    await sha256(token), new Date().toISOString());
  if (u) u.token_hash = await sha256(token);
  return u;
}

export async function logout(env, user) {
  if (user?.token_hash) await run(env, 'DELETE FROM sessions WHERE token_hash = ?', user.token_hash);
}

export async function changePassword(env, user, current, next) {
  const pw = v.password(next, 'next');
  const u = await first(env, 'SELECT pass_hash, pass_salt FROM users WHERE id = ?', user.id);
  if (!u?.pass_hash || !safeEqual((await hashPassword(String(current ?? ''), u.pass_salt)).hash, u.pass_hash)) {
    throw new HttpError(400, 'La contraseña actual no es correcta. Es la misma con la que acabas de entrar.', 'current');
  }
  if (current === next) throw new HttpError(400, 'La nueva contraseña debe ser distinta de la actual.', 'next');
  const h = await hashPassword(pw);
  // cierra las demás sesiones del usuario
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pass_hash = ?, pass_salt = ?, must_change = 0 WHERE id = ?').bind(h.hash, h.salt, user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').bind(user.id, user.token_hash),
  ]);
}
