// NetPack: enrutador de la SPA. Rutas con hash: #inicio, #rastreo/CODIGO, #login, #clave y las del personal.
import { $, $$, api, icons, toast, esc } from './js/core.js';
import { session } from './js/session.js';
import { renderHome, renderTrack, bindTrackForms, bindLogin, bindPassword } from './js/public.js';
import { renderPanel, renderRegistro, renderGuia, codeFrom } from './js/staff.js';
import { renderAgencia, renderEntregas, renderPagos, renderChofer } from './js/ops.js';
import { renderAdmin } from './js/admin.js';
import { renderProfile, avatar } from './js/profile.js';

const STAFF = {
  panel: { roles: ['admin', 'atencion'], render: el => renderPanel(el) },
  registro: { roles: ['admin', 'atencion'], render: el => renderRegistro(el) },
  agencia: { roles: ['admin', 'atencion'], render: el => renderAgencia(el) },
  entregas: { roles: ['admin', 'atencion'], render: (el, arg) => renderEntregas(el, arg) },
  pagos: { roles: ['admin', 'atencion'], render: (el, arg) => renderPagos(el, arg) },
  guia: { roles: ['admin', 'atencion'], render: (el, arg) => renderGuia(el, arg) },
  admin: { roles: ['admin'], render: el => renderAdmin(el) },
  chofer: { roles: ['chofer'], render: el => renderChofer(el) },
  perfil: { roles: ['admin', 'atencion', 'chofer'], render: el => renderProfile(el, { onChange: setWho }) },
};
const home = u => u.role === 'chofer' ? 'chofer' : 'panel';
const parse = () => { const [view, ...rest] = (location.hash || '#inicio').slice(1).split('/'); return { view: view || 'inicio', arg: rest.join('/') ? codeFrom(decodeURIComponent(rest.join('/'))) || decodeURIComponent(rest.join('/')) : null }; };

async function loadSession() {
  try { session.user = (await api('GET', '/api/auth/me')).user; }
  catch { session.user = null; }
  return session.user;
}

function setWho(u) {
  $$('[data-roles]').forEach(el => { el.hidden = !el.dataset.roles.split(' ').includes(u.role); });
  $('#who-name').textContent = u.name;
  $('#who-role').textContent = u.role === 'admin' ? `Administración${u.agency_name ? `, opera en ${u.agency_name}` : ''}` :
    u.role === 'atencion' ? `Atención, agencia ${u.agency_name}` : `Chofer, vehículo ${u.vehicle_plate}`;
  $('#who-av').innerHTML = String(avatar(u));
}

let last = null;
async function render() {
  const { view, arg } = parse();
  const staff = view in STAFF;
  const body = document.body;
  body.classList.toggle('staff', staff);
  body.classList.toggle('home', view === 'inicio');
  body.classList.toggle('en-rastreo', view === 'rastreo');
  body.classList.toggle('en-acceso', view === 'login' || view === 'clave');
  if (view !== 'inicio') $('#v-inicio').classList.add('seen');
  $$('.view').forEach(v => v.classList.remove('active'));

  if (!staff) {
    const id = { inicio: 'v-inicio', rastreo: 'v-rastreo', login: 'v-login', clave: 'v-clave' }[view] ?? 'v-inicio';
    $(`#${id}`).classList.add('active');
    if (view === 'rastreo') await renderTrack(arg);
    if (view === 'login') {
      if (session.user || await loadSession()) { location.replace(`#${session.user.must_change ? 'clave' : home(session.user)}`); return; }
      setTimeout(() => $('#u').focus(), 50);
    }
    if (view === 'clave') {
      if (!session.user && !await loadSession()) { location.replace('#login'); return; }
      $('#clave-intro').textContent = session.user.must_change ? 'Tu contraseña es temporal. Elige una nueva de al menos 8 caracteres.' : 'Elige una nueva contraseña de al menos 8 caracteres.';
    }
    if (view !== last) scrollTo(0, 0);
    last = view;
    icons();
    return;
  }

  if (!session.user && !await loadSession()) { location.replace('#login'); return; }
  const u = session.user;
  if (u.must_change) { location.replace('#clave'); return; }
  if (!STAFF[view].roles.includes(u.role)) { location.replace(`#${home(u)}`); return; }
  setWho(u);
  $('#v-staff').classList.add('active');
  $$('.sv').forEach(s => { s.style.display = s.id === `s-${view}` ? 'block' : 'none'; });
  $$('.side a[href]').forEach(a => a.classList.toggle('on', a.getAttribute('href') === `#${view}`));
  const el = $(`#s-${view}`);
  if (view !== last) { scrollTo(0, 0); el.innerHTML = '<p class="loading pad">Cargando…</p>'; }
  last = view;
  try { await STAFF[view].render(el, arg); }
  catch (e) {
    if (e.status === 401) return;
    el.innerHTML = `<div class="content"><div class="card card-b"><p class="form-err">${esc(e.message)}</p><p><a class="btn btn-ghost btn-sm" href="#${home(u)}">Volver al inicio</a></p></div></div>`;
  }
  icons();
}

// inicio ⇄ rastreo: la Tierra crece y se acomoda (View Transitions), como en el prototipo
let lastView = parse().view;
addEventListener('hashchange', () => {
  const next = parse().view;
  const pair = (lastView === 'inicio' && next === 'rastreo') || (lastView === 'rastreo' && next === 'inicio');
  lastView = next;
  if (pair && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(() => render());
  else render();
});

document.addEventListener('np:unauthorized', () => { session.user = null; toast('Tu sesión terminó. Vuelve a ingresar.', 'err'); location.hash = 'login'; });
document.addEventListener('np:must-change', () => { location.hash = 'clave'; });

function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('np-theme', t); } catch { /* modo privado */ }
}
// El nuevo tema se revela con un círculo que crece desde el botón hasta cubrir la pantalla.
function toggleTheme(e) {
  const root = document.documentElement;
  const t = root.dataset.theme === 'light' ? 'dark' : 'light';
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { applyTheme(t); return; }
  const r = e.currentTarget.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  root.style.setProperty('--sweep-x', `${x}px`);
  root.style.setProperty('--sweep-y', `${y}px`);
  root.style.setProperty('--sweep-r', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
  root.classList.add('theme-sweep');
  const vt = document.startViewTransition(() => applyTheme(t));
  vt.finished.finally(() => root.classList.remove('theme-sweep'));
}
$$('[data-theme-toggle]').forEach(b => b.addEventListener('click', toggleTheme));
$$('[data-logout]').forEach(b => b.addEventListener('click', async () => {
  await api('POST', '/api/auth/logout', {}).catch(() => {});
  session.user = null; session.catalog = null;
  location.hash = 'login';
}));

// "/" enfoca el cuadro de escaneo de la pantalla del personal
document.addEventListener('keydown', e => {
  if (e.key === '/' && document.body.classList.contains('staff') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
    const input = $('.sv[style*="block"] .scan input');
    if (input) { e.preventDefault(); input.focus(); }
  }
});

bindTrackForms();
bindLogin({ onLogin: user => { session.user = user; location.hash = user.must_change ? 'clave' : home(user); } });
bindPassword({ onDone: async () => { await loadSession(); toast('Contraseña guardada.'); location.hash = home(session.user); } });
renderHome();
// los scripts defer de íconos y QR ya corrieron: los módulos se ejecutan después de ellos
render();
