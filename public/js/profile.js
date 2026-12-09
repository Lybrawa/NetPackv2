// Mi perfil: cada persona cambia su foto, nombre, teléfono, correo y contraseña.
import { $, api, html, esc, toast, formData, showFieldError, shrinkImage } from './core.js';
import { top } from './staff.js';
import { session } from './session.js';

const ROLE = { admin: 'Administración', atencion: 'Atención', chofer: 'Chofer' };
export const initials = name => String(name ?? '').split(' ').filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();
export const avatar = (u, cls = '') => u.photo
  ? html`<img class="avatar ${cls}" src="${u.photo}" alt="">`
  : html`<span class="avatar ${cls}" aria-hidden="true">${initials(u.name)}</span>`;

const place = u => u.role === 'chofer' ? `Vehículo ${u.vehicle_plate ?? 'sin asignar'}`
  : u.agency_name ? `Agencia ${u.agency_name}` : 'Todas las agencias';

export function renderProfile(el, { onChange }) {
  const u = session.user;
  let photo; // undefined = sin cambios, null = quitar, string = nueva
  el.innerHTML = String(top('Mi perfil', esc(`${ROLE[u.role]}, ${place(u)}`))) + String(html`<div class="content profile">
    <form class="card" id="pf-form" novalidate>
      <div class="card-h"><h3>Datos personales</h3></div>
      <div class="card-b pf-grid">
        <div class="pf-photo">
          <div id="pf-av">${avatar(u, 'xl')}</div>
          <label class="btn btn-ghost btn-sm" for="pf-file"><i data-lucide="camera"></i>Cambiar foto</label>
          <input id="pf-file" name="photo" type="file" accept="image/*" hidden>
          <button class="btn btn-ghost btn-sm" type="button" id="pf-rm" ${u.photo ? '' : 'hidden'}>Quitar foto</button>
          <p class="muted small">Se ve en tu cabecera. JPG o PNG; la reducimos al subirla.</p>
        </div>
        <div class="pf-fields">
          <div class="field"><label for="pf-name">Nombres y apellidos</label><input id="pf-name" name="name" value="${u.name}" autocomplete="name" required></div>
          <div class="grid-2">
            <div class="field"><label for="pf-phone">Celular</label><input id="pf-phone" name="phone" value="${u.phone ?? ''}" inputmode="numeric" autocomplete="tel" placeholder="9XXXXXXXX"></div>
            <div class="field"><label for="pf-email">Correo</label><input id="pf-email" name="email" type="email" value="${u.email ?? ''}" autocomplete="email" placeholder="nombre@correo.com"></div>
          </div>
          <div class="grid-2 pf-fixed">
            <div class="field"><label>Usuario</label><input class="mono" value="${u.username}" disabled></div>
            <div class="field"><label>Rol y lugar</label><input value="${`${ROLE[u.role]}, ${place(u)}`}" disabled></div>
          </div>
          <p class="muted small">El rol, la agencia y el vehículo los asigna administración.</p>
          <p class="form-err" role="alert" hidden></p>
          <div><button class="btn btn-primary" type="submit"><i data-lucide="check"></i>Guardar cambios</button></div>
        </div>
      </div>
    </form>
    <form class="card" id="pw-form" novalidate>
      <div class="card-h"><h3>Contraseña</h3></div>
      <div class="card-b">
        <div class="grid-3">
          <div class="field"><label for="pw0">Contraseña actual</label><input id="pw0" name="current" type="password" autocomplete="current-password" required></div>
          <div class="field"><label for="pw1">Nueva contraseña</label><input id="pw1" name="next" type="password" autocomplete="new-password" minlength="8" required></div>
          <div class="field"><label for="pw2">Repite la nueva</label><input id="pw2" name="next2" type="password" autocomplete="new-password" required></div>
        </div>
        <p class="muted small">Al cambiarla se cierran tus sesiones en otros equipos.</p>
        <p class="form-err" role="alert" hidden></p>
        <div><button class="btn btn-ghost" type="submit"><i data-lucide="key-round"></i>Cambiar contraseña</button></div>
      </div>
    </form>
  </div>`);

  const f = $('#pf-form', el);
  const showAv = () => { $('#pf-av', el).innerHTML = String(avatar({ name: $('#pf-name', el).value || u.name, photo: photo === undefined ? u.photo : photo }, 'xl')); $('#pf-rm', el).hidden = !(photo ?? (photo === undefined && u.photo)); };
  $('#pf-file', el).addEventListener('change', async e => {
    try { photo = await shrinkImage(e.target.files[0], { max: 320 }); showAv(); }
    catch (ex) { showFieldError(f, ex); }
    e.target.value = '';
  });
  $('#pf-rm', el).addEventListener('click', () => { photo = null; showAv(); });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    f.querySelector('.form-err').hidden = true;
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const { name, phone, email } = formData(f);
      const body = { name, phone, email };
      if (photo !== undefined) body.photo = photo;
      session.user = { ...session.user, ...(await api('PUT', '/api/profile', body)).user };
      photo = undefined;
      onChange?.(session.user);
      toast('Perfil guardado.');
    } catch (ex) { showFieldError(f, ex); }
    finally { btn.disabled = false; }
  });

  const p = $('#pw-form', el);
  p.addEventListener('submit', async e => {
    e.preventDefault();
    p.querySelector('.form-err').hidden = true;
    const { current, next, next2 } = formData(p);
    if (next !== next2) { showFieldError(p, { message: 'Las contraseñas nuevas no coinciden.', field: 'next2' }); return; }
    const btn = p.querySelector('[type=submit]'); btn.disabled = true;
    try { await api('POST', '/api/auth/password', { current, next }); p.reset(); toast('Contraseña cambiada.'); }
    catch (ex) { showFieldError(p, ex); }
    finally { btn.disabled = false; }
  });
}

