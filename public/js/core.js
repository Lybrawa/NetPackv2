// Utilidades del cliente: API, formato, escape de HTML, avisos, QR e imágenes.

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);

// Plantilla que escapa cada valor salvo los marcados con raw().
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Raw(s);
export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => {
    const part = Array.isArray(v) ? v.map(x => x instanceof Raw ? x.s : esc(x)).join('') : v instanceof Raw ? v.s : esc(v);
    out += part + strings[i + 1];
  });
  return raw(out);
}

export class ApiError extends Error {
  constructor(status, message, field) { super(message); this.status = status; this.field = field; }
}

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method, credentials: 'same-origin',
      headers: body !== undefined ? { 'content-type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Sin conexión. Revisa tu internet e intenta de nuevo.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new ApiError(res.status, data.error || 'Ocurrió un error inesperado.', data.field);
    if (res.status === 401 && !path.startsWith('/api/public') && !['/api/auth/login', '/api/auth/me', '/api/auth/logout'].includes(path)) document.dispatchEvent(new CustomEvent('np:unauthorized'));
    if (res.status === 403 && /contraseña temporal/.test(err.message)) document.dispatchEvent(new CustomEvent('np:must-change'));
    throw err;
  }
  return data;
}

const nf = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = cents => `S/ ${nf.format((cents ?? 0) / 100)}`;
export const kg = g => `${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(g / 1000)} kg`;

const TZ = 'America/Lima';
const fDay = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const fTime = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const fLong = new Intl.DateTimeFormat('es-PE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const strip = s => s.replace(/\./g, '');
export const when = iso => iso ? `${strip(fDay.format(new Date(iso)))}, ${fTime.format(new Date(iso))}` : '';
export const time = iso => iso ? fTime.format(new Date(iso)) : '';
export const longToday = () => fLong.format(new Date());
export const limaHour = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hour12: false }).format(new Date()));
export const shortDay = d => strip(new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${d}T12:00:00Z`)));

export const normCode = v => {
  const m = /^NPK(\d{4})(\d{1,6})$/.exec(String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
  return m ? `NPK-${m[1]}-${m[2].padStart(4, '0')}` : null;
};

export const STATUS = {
  registrada: { label: 'Registrada', cls: 'b-reg', icon: 'package-plus' },
  en_transito: { label: 'En tránsito', cls: 'b-tr', icon: 'truck' },
  en_parada: { label: 'En parada intermedia', cls: 'b-stop', icon: 'map-pin' },
  en_destino: { label: 'En agencia destino', cls: 'b-dest', icon: 'warehouse' },
  entregada: { label: 'Entregada', cls: 'b-ok', icon: 'package-check' },
};
export const badge = (status, small = true) => {
  const s = STATUS[status] ?? { label: status, cls: 'b-reg', icon: 'circle' };
  return html`<span class="badge ${s.cls}"${raw(small ? ' style="font-size:.78rem"' : '')}><i data-lucide="${s.icon}"></i>${s.label}</span>`;
};
export const PAY = { pendiente: ['Pendiente', 'b-warn'], por_verificar: ['Por verificar', 'b-tr'], pagado: ['Pagado', 'b-green'] };
export const payBadge = st => html`<span class="badge ${PAY[st]?.[1] ?? 'b-reg'}" style="font-size:.78rem">${PAY[st]?.[0] ?? st}</span>`;
export const METHOD = { efectivo: 'Efectivo', yape: 'Yape', plin: 'Plin', transferencia: 'Transferencia Interbank' };

export const icons = () => window.lucide?.createIcons();

let toastTimer;
export function toast(msg, kind = 'ok') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), kind === 'err' ? 6000 : 3500);
}

// Ejecuta una acción con el botón deshabilitado y muestra el error si falla.
export async function busy(btn, fn) {
  if (btn) btn.disabled = true;
  try { return await fn(); }
  catch (e) { toast(e.message, 'err'); return undefined; }
  finally { if (btn) btn.disabled = false; }
}

export function qrSvg(text) {
  if (!window.qrcode) return '';
  const q = window.qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

export const trackUrl = code => `${location.origin}/#rastreo/${code}`;

// Reduce una foto en el navegador para guardarla en D1 (≤ 300 KB).
export async function shrinkImage(file, { max = 1280, type = 'image/jpeg' } = {}) {
  if (!file) return null;
  if (!/^image\//.test(file.type)) throw new Error('El archivo no es una imagen.');
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d');
  if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.72, 0.6, 0.5, 0.4]) {
    const url = c.toDataURL(type, q);
    if (url.length <= 400_000) return url;
    if (type === 'image/png') break;
  }
  throw new Error('La imagen sigue pesando más de 300 KB; toma otra con menos resolución.');
}

export function debounce(fn, ms = 300) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Diálogo modal reutilizable. Devuelve el <dialog> ya abierto.
export function openDialog(content, { wide = false } = {}) {
  const d = $('#dlg');
  d.className = `dlg${wide ? ' wide' : ''}`;
  d.innerHTML = String(content);
  icons();
  d.showModal();
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
  return d;
}

export function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  }
  return o;
}

export function showFieldError(form, err) {
  form.querySelectorAll('.field.err').forEach(f => { f.classList.remove('err'); f.querySelector('small.e')?.remove(); });
  const box = form.querySelector('.form-err');
  if (err.field) {
    const el = form.querySelector(`[name="${err.field}"]`);
    const f = el?.closest('.field');
    if (f) { f.classList.add('err'); f.insertAdjacentHTML('beforeend', `<small class="e">${esc(err.message)}</small>`); el.focus(); return; }
  }
  if (box) { box.textContent = err.message; box.hidden = false; } else toast(err.message, 'err');
}
