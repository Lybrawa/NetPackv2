// Verificación de Cloudflare Turnstile (el CAPTCHA de Cloudflare) para el ingreso del personal.
// Si el Worker no tiene el secreto TURNSTILE_SECRET la verificación está apagada.
import { HttpError } from './http.js';

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const LOGIN_ACTION = 'login';

export const turnstileOn = env => Boolean(env.TURNSTILE_SECRET);

export async function verifyTurnstile(env, token, ip) {
  if (!turnstileOn(env)) return;
  if (typeof token !== 'string' || !token || token.length > 2048) {
    throw new HttpError(400, 'Completa la verificación de seguridad.', 'captcha');
  }
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);

  let out;
  try {
    const res = await fetch(SITEVERIFY, { method: 'POST', body: form });
    out = await res.json();
  } catch {
    throw new HttpError(503, 'No se pudo comprobar la verificación de seguridad. Intenta de nuevo.');
  }
  if (!out?.success || (out.action && out.action !== LOGIN_ACTION)) {
    throw new HttpError(400, 'La verificación de seguridad falló o expiró. Vuelve a intentarlo.', 'captcha');
  }
}
