// Administración: usuarios, agencias, vehículos, rutas y tarifas, y precios de servicios.
import { $, $$, api, html, raw, esc, money, when, icons, toast, busy, openDialog, formData, showFieldError, shrinkImage } from './core.js';
import { top } from './staff.js';
import { geoToMap, mapToGeo } from './map.js';
import { session } from './session.js';

const TABS = [['users', 'Usuarios'], ['agencies', 'Agencias'], ['vehicles', 'Vehículos y choferes'], ['tariffs', 'Tarifas y rutas'], ['settings', 'Servicios']];
const ROLE = { admin: 'Administración', atencion: 'Atención', chofer: 'Chofer' };
let tab = 'users';
let cache = {};

export async function renderAdmin(el) {
  el.innerHTML = String(top('Administración', 'Todas las agencias')) + `<div class="content"><div class="card">
    <div class="tabs" role="tablist">${TABS.map(([k, t]) => `<button type="button" role="tab" data-t="${k}" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}">${t}</button>`).join('')}</div>
    <div id="adm-body"><p class="card-b muted">Cargando…</p></div></div></div>`;
  $$('[data-t]', el).forEach(b => b.addEventListener('click', () => { tab = b.dataset.t; renderAdmin(el); }));
  const [agencies, vehicles, routes] = await Promise.all([api('GET', '/api/admin/agencies'), api('GET', '/api/admin/vehicles'), api('GET', '/api/admin/routes')]);
  cache = { agencies, vehicles, routes };
  const body = $('#adm-body', el);
  const reload = () => renderAdmin(el);
  if (tab === 'users') await users(body, reload);
  if (tab === 'agencies') agenciesTab(body, reload);
  if (tab === 'vehicles') vehiclesTab(body, reload);
  if (tab === 'tariffs') await tariffsTab(body, reload);
  if (tab === 'settings') await settingsTab(body);
  icons();
}

const foot = (label = 'Agregar') => `<div class="card-b" style="border-top:1px solid var(--line)"><button class="btn btn-primary btn-sm" type="button" data-add><i data-lucide="plus"></i>${label}</button></div>`;
const active = a => a ? '<span class="badge b-green" style="font-size:.78rem">Activo</span>' : '<span class="badge b-reg" style="font-size:.78rem">Desactivado</span>';
const opts = (list, sel, label = x => x.name, empty = null) => (empty ? `<option value="">${esc(empty)}</option>` : '') + list.map(x => `<option value="${x.id}"${String(x.id) === String(sel ?? '') ? ' selected' : ''}>${esc(label(x))}</option>`).join('');

// Abre un formulario en el diálogo; onSubmit recibe los datos y devuelve una promesa.
function formDialog(title, fields, onSubmit, { after } = {}) {
  const d = openDialog(`<form class="dlg-form" novalidate><h3>${esc(title)}</h3>${fields}<p class="form-err" role="alert" hidden></p>
    <div class="dlg-foot"><button class="btn btn-ghost" type="button" data-close>Cancelar</button><button class="btn btn-primary" type="submit">Guardar</button></div></form>`, { wide: true });
  const f = d.querySelector('form');
  after?.(f);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    try { await onSubmit(formData(f), f); d.close(); }
    catch (ex) { showFieldError(f, ex); }
    finally { btn.disabled = false; }
  });
  return f;
}

/* ---------------- usuarios ---------------- */
async function users(body, reload) {
  const list = await api('GET', '/api/admin/users');
  body.innerHTML = `<div class="t-wrap"><table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Agencia o vehículo</th><th>Estado</th><th></th></tr></thead><tbody>
    ${list.map(u => String(html`<tr><td>${u.name}</td><td class="mono">${u.username}</td><td>${ROLE[u.role]}</td><td>${u.role === 'chofer' ? u.plate ?? '—' : u.agency ?? (u.role === 'admin' ? 'Todas' : '—')}</td>
      <td>${raw(active(u.active))}${raw(!u.has_password ? ' <span class="badge b-warn" style="font-size:.78rem">Sin contraseña</span>' : u.must_change ? ' <span class="badge b-tr" style="font-size:.78rem">Temporal</span>' : '')}</td>
      <td class="right nowrap"><button class="btn btn-ghost btn-sm" type="button" data-edit="${u.id}">Editar</button> <button class="btn btn-ghost btn-sm" type="button" data-pw="${u.id}">Contraseña</button></td></tr>`)).join('')}
    </tbody></table></div>${foot('Agregar usuario')}`;
  const form = (u = {}) => `<div class="grid-2">
      <div class="field"><label>Nombres y apellidos</label><input name="name" value="${esc(u.name ?? '')}" required></div>
      <div class="field"><label>Usuario</label><input name="username" class="mono" value="${esc(u.username ?? '')}" ${u.id ? 'disabled' : 'required'} autocapitalize="none" placeholder="rosa.quispe"></div></div>
    <div class="grid-3">
      <div class="field"><label>Rol</label><select name="role">${Object.entries(ROLE).map(([k, t]) => `<option value="${k}"${u.role === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="field" data-for="agency"><label>Agencia</label><select name="agency_id">${opts(cache.agencies.filter(a => a.active), u.agency_id, x => x.name, 'Sin agencia')}</select></div>
      <div class="field" data-for="vehicle"><label>Vehículo</label><select name="vehicle_id">${opts(cache.vehicles.filter(v => v.active), u.vehicle_id, x => `${x.plate} · ${x.model}`, 'Elige un vehículo')}</select></div></div>
    ${u.id ? `<label class="check"><input type="checkbox" name="active"${u.active ? ' checked' : ''}>Usuario activo</label>` : `<div class="field"><label>Contraseña temporal</label><input name="password" type="text" class="mono" minlength="8" required autocomplete="off"><small>Se le pedirá cambiarla en su primer ingreso.</small></div>`}`;
  const roleSync = f => {
    const sync = () => {
      const r = f.role.value;
      f.querySelector('[data-for=agency]').hidden = r === 'chofer'; f.querySelector('[data-for=vehicle]').hidden = r !== 'chofer';
      // atención necesita agencia y el chofer un vehículo (lo exige el servidor)
      f.agency_id.required = r === 'atencion'; f.vehicle_id.required = r === 'chofer';
    };
    f.role.addEventListener('change', sync); sync();
  };
  body.querySelector('[data-add]').addEventListener('click', () => formDialog('Nuevo usuario', form(), async d => { await api('POST', '/api/admin/users', d); toast('Usuario creado.'); reload(); }, { after: roleSync }));
  $$('[data-edit]', body).forEach(b => b.addEventListener('click', () => {
    const u = list.find(x => x.id === +b.dataset.edit);
    formDialog(`Editar a ${u.name}`, form(u), async d => { await api('PUT', `/api/admin/users/${u.id}`, d); toast('Usuario actualizado.'); reload(); }, { after: roleSync });
  }));
  $$('[data-pw]', body).forEach(b => b.addEventListener('click', () => {
    const u = list.find(x => x.id === +b.dataset.pw);
    formDialog(`Contraseña de ${u.name}`, `<p class="muted">Asigna una contraseña temporal y entrégasela en persona. Sus sesiones abiertas se cierran y deberá cambiarla al ingresar.</p>
      <div class="field"><label>Contraseña temporal</label><input name="password" type="text" class="mono" minlength="8" required autocomplete="off"></div>`,
      async d => { await api('POST', `/api/admin/users/${u.id}/password`, d); toast('Contraseña asignada.'); reload(); });
  }));
}

/* ---------------- agencias ---------------- */
function agenciesTab(body, reload) {
  const list = cache.agencies;
  body.innerHTML = `<div class="t-wrap"><table><thead><tr><th>Agencia</th><th>Dirección</th><th>Cobro</th><th class="right">Personal</th><th>Estado</th><th></th></tr></thead><tbody>
    ${list.map(a => String(html`<tr><td><b>${a.name}</b><br><small class="muted">${a.code} · ${a.department}</small></td><td>${a.address}<br><small class="muted">${a.hours}</small></td>
      <td>${raw(a.qr_image ? '<span class="badge b-green" style="font-size:.78rem">QR cargado</span>' : '<span class="badge b-warn" style="font-size:.78rem">Sin QR</span>')}</td>
      <td class="right mono">${a.staff}</td><td>${raw(active(a.active))}</td><td class="right"><button class="btn btn-ghost btn-sm" type="button" data-edit="${a.id}">Editar</button></td></tr>`)).join('')}
    </tbody></table></div>${foot('Agregar agencia')}`;
  const form = (a = {}) => {
    const g = a.id ? mapToGeo(a.map_x, a.map_y) : { lat: '', lon: '' };
    return `<div class="grid-3">
      <div class="field"><label>Código</label><input name="code" class="mono" maxlength="3" value="${esc(a.code ?? '')}" ${a.id ? 'disabled' : 'required'} placeholder="ICA"></div>
      <div class="field"><label>Nombre</label><input name="name" value="${esc(a.name ?? '')}" required></div>
      <div class="field"><label>Ciudad</label><input name="city" value="${esc(a.city ?? '')}" required></div></div>
    <div class="grid-3">
      <div class="field"><label>Departamento</label><input name="department" value="${esc(a.department ?? '')}" required></div>
      <div class="field"><label>Latitud</label><input name="lat" class="mono" value="${g.lat}" placeholder="-14.0678" required><small>Entre -10.9 y -14.4</small></div>
      <div class="field"><label>Longitud</label><input name="lon" class="mono" value="${g.lon}" placeholder="-75.7286" required><small>Entre -78.9 y -72.9</small></div></div>
    <div class="grid-2">
      <div class="field"><label>Dirección</label><input name="address" value="${esc(a.address ?? '')}" required></div>
      <div class="field"><label>Horario</label><input name="hours" value="${esc(a.hours ?? 'Lunes a sábado de 7:00 a 20:00')}" required></div></div>
    <div class="grid-3">
      <div class="field"><label>Titular de la cuenta</label><input name="pay_holder" value="${esc(a.pay_holder ?? 'NetPack E.I.R.L.')}"></div>
      <div class="field"><label>Cuenta Interbank</label><input name="pay_account" class="mono" value="${esc(a.pay_account ?? '')}"></div>
      <div class="field"><label>CCI</label><input name="pay_cci" class="mono" value="${esc(a.pay_cci ?? '')}"></div></div>
    <div class="grid-2">
      <div class="field"><label>QR de cobro (Plin o Yape)</label><input type="file" name="qr_file" accept="image/*"><small>${a.qr_image ? 'Deja vacío para conservar el QR actual.' : 'Imagen del QR que entrega el banco.'}</small></div>
      ${a.id ? `<label class="check" style="align-self:end"><input type="checkbox" name="active"${a.active ? ' checked' : ''}>Agencia activa</label>` : ''}</div>`;
  };
  const save = a => async (d, f) => {
    const lat = Number(d.lat), lon = Number(d.lon);
    if (!(lat <= -10.9 && lat >= -14.4 && lon >= -78.9 && lon <= -72.9)) throw Object.assign(new Error('La ubicación queda fuera del mapa del Perú central.'), { field: 'lat' });
    const p = geoToMap(lat, lon);
    const file = f.qr_file.files[0];
    const qr = file ? await shrinkImage(file, { max: 720, type: 'image/png' }) : null;
    const payload = { ...d, map_x: p.x, map_y: p.y, qr_image: qr ?? a.qr_image ?? null, keep_qr: !file && !!a.id, active: a.id ? d.active : true };
    if (a.id) await api('PUT', `/api/admin/agencies/${a.id}`, payload); else await api('POST', '/api/admin/agencies', payload);
    toast(a.id ? 'Agencia actualizada.' : 'Agencia creada. Ahora crea sus rutas y tarifas.'); reload();
  };
  body.querySelector('[data-add]').addEventListener('click', () => formDialog('Nueva agencia', form(), save({})));
  $$('[data-edit]', body).forEach(b => b.addEventListener('click', () => { const a = list.find(x => x.id === +b.dataset.edit); formDialog(`Editar ${a.name}`, form(a), save(a)); }));
}

/* ---------------- vehículos ---------------- */
function vehiclesTab(body, reload) {
  const list = cache.vehicles;
  body.innerHTML = `<div class="t-wrap"><table><thead><tr><th>Placa</th><th>Vehículo</th><th>Chofer asignado</th><th>Ruta habitual</th><th class="right">A bordo</th><th>Estado</th><th></th></tr></thead><tbody>
    ${list.map(v => String(html`<tr><td class="mono">${v.plate}</td><td>${v.model}</td><td>${v.driver ?? 'Sin chofer'}</td><td>${v.route ?? '—'}</td><td class="right mono">${v.load}</td><td>${raw(active(v.active))}</td>
      <td class="right"><button class="btn btn-ghost btn-sm" type="button" data-edit="${v.id}">Editar</button></td></tr>`)).join('')}
    </tbody></table></div><p class="card-b muted" style="padding-bottom:0">El chofer se asigna desde Usuarios, eligiendo el rol Chofer y su vehículo.</p>${foot('Agregar vehículo')}`;
  const form = (v = {}) => `<div class="grid-2">
      <div class="field"><label>Placa</label><input name="plate" class="mono" value="${esc(v.plate ?? '')}" placeholder="ABC-123" required></div>
      <div class="field"><label>Modelo</label><input name="model" value="${esc(v.model ?? '')}" placeholder="Toyota Hiace" required></div></div>
    <div class="field"><label>Ruta habitual</label><select name="route_id">${opts(cache.routes, v.route_id, x => x.name, 'Sin ruta fija')}</select></div>
    ${v.id ? `<label class="check"><input type="checkbox" name="active"${v.active ? ' checked' : ''}>Vehículo activo</label>` : ''}`;
  const save = v => async d => {
    const payload = { ...d, active: v.id ? d.active : true };
    if (v.id) await api('PUT', `/api/admin/vehicles/${v.id}`, payload); else await api('POST', '/api/admin/vehicles', payload);
    toast('Vehículo guardado.'); reload();
  };
  body.querySelector('[data-add]').addEventListener('click', () => formDialog('Nuevo vehículo', form(), save({})));
  $$('[data-edit]', body).forEach(b => b.addEventListener('click', () => { const v = list.find(x => x.id === +b.dataset.edit); formDialog(`Editar ${v.plate}`, form(v), save(v)); }));
}

/* ---------------- tarifas y rutas ---------------- */
async function tariffsTab(body, reload) {
  const tariffs = await api('GET', '/api/admin/tariffs');
  body.innerHTML = `<div class="t-wrap"><table><thead><tr><th>Origen y destino</th><th>Ruta</th><th class="right">Hasta 1 kg</th><th class="right">Kg adicional</th><th class="right">Recargo frágil</th><th>Vigente desde</th><th></th></tr></thead><tbody>
    ${tariffs.map(t => String(html`<tr><td>${t.origin} a ${t.dest}</td><td>${t.route}</td><td class="right mono">${money(t.base_cents)}</td><td class="right mono">${money(t.per_kg_cents)}</td>
      <td class="right mono">${money(t.fragile_cents)}</td><td>${when(t.valid_from)}</td><td class="right"><button class="btn btn-ghost btn-sm" type="button" data-edit="${t.id}">Cambiar precio</button></td></tr>`)).join('')}
    </tbody></table></div>
    <div class="card-b" style="border-top:1px solid var(--line)"><h3 style="margin-bottom:10px">Rutas</h3><ul class="list">
      ${cache.routes.map(r => String(html`<li><div><b>${r.name}</b><small>${r.stops.map(s => s.name).join(' → ')}</small></div></li>`)).join('')}</ul></div>
    <div class="card-b" style="border-top:1px solid var(--line);display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn btn-primary btn-sm" type="button" data-add><i data-lucide="plus"></i>Nueva tarifa</button>
      <button class="btn btn-ghost btn-sm" type="button" data-route><i data-lucide="route"></i>Nueva ruta</button></div>`;
  const ags = cache.agencies.filter(a => a.active);
  const form = (t = {}) => `<p class="muted">El precio nuevo rige para las guías que se registren desde ahora; las anteriores conservan el suyo.</p>
    <div class="grid-3">
      <div class="field"><label>Origen</label><select name="origin_id" ${t.id ? 'disabled' : ''}>${opts(ags, t.origin_id)}</select></div>
      <div class="field"><label>Destino</label><select name="dest_id" ${t.id ? 'disabled' : ''}>${opts(ags, t.dest_id)}</select></div>
      <div class="field"><label>Ruta</label><select name="route_id">${opts(cache.routes, t.route_id, x => x.name)}</select></div></div>
    <div class="grid-3">
      <div class="field"><label>Hasta 1 kg (S/)</label><input name="base" class="mono" inputmode="decimal" value="${t.base_cents ? (t.base_cents / 100).toFixed(2) : ''}" required></div>
      <div class="field"><label>Kg adicional (S/)</label><input name="per_kg" class="mono" inputmode="decimal" value="${t.per_kg_cents ? (t.per_kg_cents / 100).toFixed(2) : ''}" required></div>
      <div class="field"><label>Recargo frágil (S/)</label><input name="fragile" class="mono" inputmode="decimal" value="${t.fragile_cents != null ? (t.fragile_cents / 100).toFixed(2) : ''}"></div></div>`;
  const save = t => async d => {
    await api('POST', '/api/admin/tariffs', { ...d, origin_id: t.origin_id ?? d.origin_id, dest_id: t.dest_id ?? d.dest_id });
    toast('Tarifa guardada.'); reload();
  };
  body.querySelector('[data-add]').addEventListener('click', () => formDialog('Nueva tarifa', form(), save({})));
  $$('[data-edit]', body).forEach(b => b.addEventListener('click', () => { const t = tariffs.find(x => x.id === +b.dataset.edit); formDialog(`${t.origin} a ${t.dest}`, form(t), save(t)); }));
  body.querySelector('[data-route]').addEventListener('click', () => {
    const sel = i => `<div class="field"><label>Parada ${i + 1}${i > 1 ? ' (opcional)' : ''}</label><select name="s${i}">${opts(ags, null, x => x.name, i > 1 ? 'Ninguna' : null)}</select></div>`;
    formDialog('Nueva ruta', `<div class="field"><label>Nombre</label><input name="name" placeholder="Huamanga, Pisco, Lima Centro" required></div>
      <p class="muted">Elige las agencias en el orden en que el vehículo las recorre.</p><div class="grid-2">${[0, 1, 2, 3].map(sel).join('')}</div>`,
      async d => { await api('POST', '/api/admin/routes', { name: d.name, stops: [d.s0, d.s1, d.s2, d.s3].filter(Boolean) }); toast('Ruta creada.'); reload(); });
  });
}

/* ---------------- precios de servicios ---------------- */
async function settingsTab(body) {
  const s = await api('GET', '/api/admin/settings');
  body.innerHTML = `<form class="card-b" id="set-form" style="display:grid;gap:16px;max-width:640px" novalidate>
    <p class="muted">Se suman al flete cuando se eligen en el registro.</p>
    <div class="grid-3">
      <div class="field"><label>Caja NetPack (S/)</label><input name="box" class="mono" value="${(s.box_cents / 100).toFixed(2)}" required></div>
      <div class="field"><label>Sobre o bolsa (S/)</label><input name="envelope" class="mono" value="${(s.envelope_cents / 100).toFixed(2)}" required></div>
      <div class="field"><label>Entrega a domicilio (S/)</label><input name="home" class="mono" value="${(s.home_cents / 100).toFixed(2)}" required></div></div>
    <p class="form-err" hidden></p><div><button class="btn btn-primary" type="submit">Guardar precios</button></div></form>`;
  const f = $('#set-form', body);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (await busy(f.querySelector('button'), () => api('PUT', '/api/admin/settings', formData(f)))) toast('Precios guardados.');
  });
}
