// Personal: panel del día, registro de encomiendas y detalle de una guía.
import { $, $$, api, html, raw, esc, money, kg, when, time, longToday, limaHour, shortDay, normCode, badge, payBadge, METHOD,
  icons, toast, busy, qrSvg, trackUrl, debounce, openDialog } from './core.js';
import { road, allRoads, side } from './map.js';
import { session } from './session.js';

export const top = (title, ctx = '', extra = '') => html`<div class="top"><h2>${title}</h2><div class="ctx">${raw(String(ctx))}</div>${raw(String(extra))}</div>`;

export const scanBox = (placeholder = 'Escanear o escribir guía', id = 'top-scan') => html`
  <form class="scan" data-scan id="${id}"><i data-lucide="scan-line"></i><input placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off" spellcheck="false">
  ${raw(window.BarcodeDetector ? '<button type="button" class="cam" data-cam aria-label="Escanear con la cámara"><i data-lucide="camera"></i></button>' : '<kbd>/</kbd>')}</form>`;

// Extrae un código de guía de lo escaneado (el QR lleva la URL de rastreo).
export const codeFrom = text => normCode((String(text).match(/NPK[\s-]?\d{4}[\s-]?\d{1,6}/i) || [text])[0]);

// Conecta un cuadro de escaneo: Enter o cámara → onCode(código).
export function bindScan(form, onCode, opts = {}) {
  const input = form.querySelector('input');
  form.addEventListener('submit', e => {
    e.preventDefault();
    const code = codeFrom(input.value);
    if (!code) { toast('Eso no parece un código de guía (NPK-2026-0001).', 'err'); return; }
    input.value = '';
    onCode(code);
  });
  form.querySelector('[data-cam]')?.addEventListener('click', () => cameraScan(code => onCode(code), opts));
}

// Escaneo con la cámara (BarcodeDetector). Sin soporte, el campo de texto sigue funcionando.
export async function cameraScan(onCode, { keepOpen = false } = {}) {
  if (!window.BarcodeDetector) { toast('Este navegador no puede leer QR con la cámara; escribe el código.', 'err'); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }
  catch { toast('No se pudo abrir la cámara. Revisa el permiso del navegador.', 'err'); return; }
  const d = openDialog(html`<div class="cam-box"><video playsinline muted></video><p>Apunta al QR de la etiqueta</p>
    <button class="btn btn-ghost" data-close type="button">Terminar</button></div>`);
  const video = d.querySelector('video');
  video.srcObject = stream; await video.play().catch(() => {});
  const det = new BarcodeDetector({ formats: ['qr_code'] });
  let last = '', stop = false;
  const end = () => { stop = true; stream.getTracks().forEach(t => t.stop()); };
  d.addEventListener('close', end, { once: true });
  (async function loop() {
    while (!stop) {
      try {
        const [hit] = await det.detect(video);
        const code = hit && codeFrom(hit.rawValue);
        if (code && code !== last) {
          last = code;
          navigator.vibrate?.(60);
          if (!keepOpen) d.close();
          await onCode(code);
        }
      } catch { /* cuadro sin QR */ }
      await new Promise(r => setTimeout(r, 250));
    }
  })();
}

const greet = () => { const h = limaHour(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; };
const firstName = n => String(n || '').split(' ')[0];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/* ============================== PANEL ============================== */

let panelAgency = sessionStorage.getItem('np-panel-agency') || '';

export async function renderPanel(el) {
  const u = session.user;
  const q = u.role === 'admin' && panelAgency ? `?agency=${panelAgency}` : '';
  const p = await api('GET', `/api/panel${q}`);
  const agencyPicker = u.role === 'admin'
    ? `<select class="btn btn-ghost btn-sm" id="panel-ag" aria-label="Agencia">${[{ id: '', name: 'Todas las agencias' }, ...p.network].map(a => `<option value="${a.id}"${String(a.id) === String(panelAgency) ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select>`
    : `<span>${esc(`Agencia ${p.agency_name},`)}</span>`;
  el.innerHTML = String(top(`${greet()}, ${firstName(u.name)}`, `${agencyPicker}<span>${esc(longToday())}</span>`, scanBox())) + `<div class="content">
    ${network(p)}${kpis(p)}
    <div class="two">${chart(p.days)}${attention(p.attention)}</div>
    ${latest(p.latest)}</div>`;
  icons();
  bindScan($('#top-scan', el), code => { location.hash = `guia/${code}`; });
  $('#panel-ag', el)?.addEventListener('change', e => { panelAgency = e.target.value; sessionStorage.setItem('np-panel-agency', panelAgency); renderPanel(el); });
  $('#latest-filter', el).addEventListener('change', async e => {
    const rows = await api('GET', `/api/shipments?limit=10&status=${e.target.value}`).catch(err => { toast(err.message, 'err'); return null; });
    if (rows) { $('#latest-body', el).innerHTML = latestRows(rows); icons(); }
  });
}

function network(p) {
  const ag = Object.fromEntries(p.network.map(a => [a.id, { id: a.id, x: a.map_x, y: a.map_y, name: a.name }]));
  const stops = p.network.map(a => {
    const s = side(a.map_x), here = a.id === p.agency_id;
    const note = here ? `${a.today} registradas hoy` : a.stop ? `${a.stop} en parada` : a.ready ? `${a.ready} por entregar` : `${a.waiting} por salir`;
    return `<g class="net-stop${here ? ' here' : ''}" transform="translate(${a.map_x} ${a.map_y})"><circle r="${here ? 11 : 9}"/>
      <text x="${s.dx}" y="-8" text-anchor="${s.anchor}">${esc(a.name)}</text><text class="n" x="${s.dx}" y="16" text-anchor="${s.anchor}">${esc(note)}</text></g>`;
  }).join('');
  const veh = p.vehicles.map((v, i) => {
    if (v.moving && ag[v.moving.from] && ag[v.moving.to]) {
      return `<path id="vr-${v.id}" fill="none" d="${road(ag[v.moving.from], ag[v.moving.to])}"/>
        <g class="net-veh go"><rect x="-46" y="-16" width="92" height="30" rx="4"/><text y="5">${esc(v.plate)}</text>
        <animateMotion dur="${28 + i * 3}s" repeatCount="indefinite" keyPoints="0.15;0.85" keyTimes="0;1" calcMode="linear"><mpath href="#vr-${v.id}"/></animateMotion></g>`;
    }
    const a = ag[v.last_agency_id];
    return a ? `<g class="net-veh" transform="translate(${a.x} ${a.y - 48 - (i % 2) * 34})"><rect x="-46" y="-16" width="92" height="30" rx="4"/><text y="5">${esc(v.plate)}</text></g>` : '';
  }).join('');
  const list = p.vehicles.map(v => {
    const state = v.moving ? `De ${v.moving.from_name} a ${v.moving.to_name}` :
      v.last_agency ? `${v.last_type?.startsWith('llegada') ? 'Llegó a' : 'En'} ${v.last_agency} ${when(v.last_at)}` : 'Sin movimiento registrado';
    return html`<li><b>${v.plate}</b><span>${state}</span><small>${v.driver || 'Sin chofer asignado'} · ${v.load} ${v.load === 1 ? 'paquete' : 'paquetes'}</small></li>`;
  });
  return `<section class="net" aria-labelledby="net-h"><div class="net-map"><h3 id="net-h">La red ahora</h3>
    <svg class="pmap" viewBox="0 0 1000 598" role="img" aria-label="Mapa del Perú central con las agencias y los vehículos de NetPack">
      <use href="assets/peru-centro.svg#mapa"/>${allRoads().map(d => `<path class="net-road" d="${d}"/>`).join('')}${stops}${veh}</svg></div>
    <ul class="net-veh-list">${list.join('') || '<li><span>No hay vehículos activos.</span></li>'}</ul></section>`;
}

function kpis(p) {
  const k = p.kpis, diff = k.registered_today - k.registered_yesterday;
  const cmp = diff > 0 ? `+${diff} que ayer` : diff < 0 ? `${diff} que ayer` : 'Igual que ayer';
  return `<div class="kpis" role="group" aria-label="Tablero de hoy">
    <div class="card kpi"><span>Registradas hoy</span><strong>${k.registered_today}</strong><em>${cmp}</em></div>
    <div class="card kpi"><span>En camino</span><strong>${k.moving}</strong><em class="${k.stale ? 'down' : ''}">${k.stale} con más de 48 h</em></div>
    <div class="card kpi"><span>Por entregar${p.agency_id ? ' aquí' : ''}</span><strong>${k.ready}</strong><em>${k.ready_unpaid} por cobrar</em></div>
    <div class="card kpi"><span>Cobrado hoy</span><strong class="mono">${money(k.cash_today_cents)}</strong><em class="${k.payments_pending ? 'down' : ''}">${k.payments_pending} ${k.payments_pending === 1 ? 'pago' : 'pagos'} por verificar</em></div>
  </div>`;
}

function chart(days) {
  const maxN = Math.max(5, ...days.map(d => d.n)), maxC = Math.max(1, ...days.map(d => d.cents));
  const bars = days.map((d, i) => { const h = Math.round(d.n / maxN * 180); return `<rect class="bar${i === days.length - 1 ? ' today' : ''}" x="${10 + i * 40}" y="${200 - h}" width="22" height="${h}" rx="3"><title>${esc(shortDay(d.day))}: ${d.n} encomiendas, ${esc(money(d.cents))}</title></rect>`; }).join('');
  const line = days.map((d, i) => `${i ? 'L' : 'M'}${21 + i * 40} ${200 - Math.round(d.cents / maxC * 170)}`).join(' ');
  const total = days.reduce((s, d) => s + d.n, 0);
  return `<div class="card"><div class="card-h"><h3>Últimos 14 días</h3><span class="legend"><i class="lg-bar"></i>Encomiendas <i class="lg-line"></i>Fletes</span></div>
    <div class="card-b"><svg class="chart" viewBox="0 0 560 220" preserveAspectRatio="none" role="img" aria-label="${total} encomiendas registradas en los últimos 14 días">
      ${bars}<path class="rev" d="${line}"/><text class="axis" x="10" y="216">${esc(shortDay(days[0].day))}</text><text class="axis" x="530" y="216">hoy</text></svg></div></div>`;
}

function attention(items) {
  const rows = items.map(a => {
    const link = a.kind === 'pago' ? html`<a class="btn btn-ghost btn-sm" href="#pagos">Verificar</a>` :
      a.kind === 'entrega' ? html`<a class="btn btn-ghost btn-sm" href="#entregas/${a.code}">Entregar</a>` :
      html`<a class="badge b-warn" style="font-size:.78rem;text-decoration:none" href="#guia/${a.code}">Demorada</a>`;
    return html`<li class="a-${a.kind}"><div><a class="mono" href="#guia/${a.code}">${a.code}</a><small>${a.text}${a.amount_cents ? `, ${money(a.amount_cents)}` : ''}</small></div>${link}</li>`;
  });
  return `<div class="card"><div class="card-h"><h3>Requiere tu atención</h3></div><div class="card-b">
    ${rows.length ? `<ul class="list atn">${rows.join('')}</ul>` : '<p class="muted">Nada pendiente por ahora.</p>'}</div></div>`;
}

const latestRows = rows => rows.length ? rows.map(r => String(html`<tr data-href="#guia/${r.code}"><td class="mono"><a href="#guia/${r.code}">${r.code}</a></td><td>${badge(r.status)}</td>
  <td>${r.origin} a ${r.dest}</td><td class="mono">${r.plate || 'Sin asignar'}</td><td>${payBadge(r.pay_status)}</td><td class="right mono">${money(r.total_cents)}</td></tr>`)).join('')
  : '<tr><td colspan="6" class="muted">Aún no hay encomiendas con este filtro. Registra la primera desde “Registrar encomienda”.</td></tr>';

function latest(rows) {
  const opts = [['', 'Todos los estados'], ['registrada', 'Registrada'], ['en_transito', 'En tránsito'], ['en_parada', 'En parada intermedia'], ['en_destino', 'En agencia destino'], ['entregada', 'Entregada']];
  return `<div class="card"><div class="card-h"><h3>Últimas encomiendas</h3>
    <select class="btn btn-ghost btn-sm" id="latest-filter" aria-label="Filtrar por estado">${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>
    <div class="t-wrap"><table><thead><tr><th>Guía</th><th>Estado</th><th>Ruta</th><th>Vehículo</th><th>Pago</th><th class="right">Flete</th></tr></thead>
    <tbody id="latest-body">${latestRows(rows)}</tbody></table></div></div>`;
}

/* ============================== REGISTRO ============================== */

const STEPS = ['Remitente', 'Destinatario', 'Paquete', 'Destino y ruta', 'Cobro', 'Etiqueta'];
let reg = null;

const blank = () => ({
  step: 0, quote: null, result: null,
  data: { sender: { doc_type: 'DNI' }, recipient: { doc_type: 'DNI' }, packaging: 'propio', delivery_type: 'agencia', pay_mode: 'origen', method: 'yape', fragile: false },
});

export async function renderRegistro(el) {
  const u = session.user;
  if (!u.agency_id) {
    el.innerHTML = String(top('Registrar encomienda')) + '<div class="content"><div class="card card-b"><p>Para registrar encomiendas tu usuario necesita una agencia. Asígnala en Administración, Usuarios.</p></div></div>';
    return;
  }
  // el QR de cobro de la agencia se muestra en el paso Cobro, igual que en Pagos
  const [cat, payQr] = await Promise.all([api('GET', '/api/catalog'), api('GET', '/api/payments/qr').catch(() => null)]);
  session.catalog = cat;
  if (!reg) reg = blank();
  if (!reg.data.dest_id && cat.destinations[0]) reg.data.dest_id = String(cat.destinations[0].dest_id);
  el.innerHTML = String(top('Registrar encomienda', esc(`Agencia de origen: ${u.agency_name}`))) + `<div class="content">
    <div class="steps" role="tablist" id="steps">${STEPS.map((s, i) => `<button type="button" data-step="${i}"><b>${i + 1}</b>${s}</button>`).join('')}</div>
    <div class="wizard"><form class="card card-b" id="reg-form" novalidate>${panes(cat, payQr)}
      <div class="wiz-foot"><button class="btn btn-ghost" type="button" id="prev"><i data-lucide="arrow-left"></i>Anterior</button>
      <button class="btn btn-primary" type="submit" id="next">Siguiente<i data-lucide="arrow-right"></i></button></div></form>
    <aside class="card card-b summary" id="reg-summary"></aside></div></div>`;
  const f = $('#reg-form', el);
  fill(f);
  f.addEventListener('input', e => { read(f); if (e.target.name && /dest_id|weight_kg|packaging|fragile|delivery_type/.test(e.target.name)) requote(); summary(); toggles(f); });
  f.addEventListener('change', () => { read(f); requote(); summary(); toggles(f); });
  for (const who of ['sender', 'recipient']) {
    f.elements[`${who}.doc`].addEventListener('change', async e => {
      const doc = e.target.value.replace(/\s/g, '');
      if (doc.length < 8) return;
      const c = await api('GET', `/api/customers/${encodeURIComponent(doc)}`).catch(() => ({}));
      const hint = $(`#${who}-hint`, f);
      if (c.name) {
        if (!f.elements[`${who}.name`].value) f.elements[`${who}.name`].value = c.name;
        if (!f.elements[`${who}.phone`].value) f.elements[`${who}.phone`].value = c.phone;
        if (who === 'sender' && c.email && !f.elements['sender.email'].value) f.elements['sender.email'].value = c.email;
        hint.textContent = c.sent ? `Cliente frecuente: ${c.sent} ${c.sent === 1 ? 'envío' : 'envíos'}` : 'Ya recibió encomiendas';
        read(f);
      } else hint.textContent = '';
    });
  }
  $$('#steps button', el).forEach(b => b.addEventListener('click', () => { if (reg.result) return; if (+b.dataset.step < reg.step || validStep(f)) go(+b.dataset.step, el); }));
  $('#prev', el).addEventListener('click', () => go(reg.step - 1, el));
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (reg.step === 5) { reg = blank(); renderRegistro(el); return; }
    if (!validStep(f)) return;
    if (reg.step === 4) await submit(el); else go(reg.step + 1, el);
  });
  toggles(f); requote(); go(reg.step, el);
}

function panes(cat, qr) {
  const dests = cat.destinations;
  const s = session.catalog.settings;
  const docSel = who => `<select name="${who}.doc_type"><option value="DNI">DNI</option><option value="RUC">RUC</option><option value="CE">Carné de extranjería</option></select>`;
  return `
  <div class="pane"><h3>¿Quién envía?</h3><p>Busca por documento; si ya envió antes, sus datos se completan solos.</p>
    <div class="grid-3"><div class="field"><label>Tipo de documento</label>${docSel('sender')}</div>
      <div class="field"><label>Número</label><input class="mono" name="sender.doc" inputmode="numeric" autocomplete="off" required><small id="sender-hint"></small></div>
      <div class="field"><label>Teléfono</label><input class="mono" name="sender.phone" inputmode="tel" placeholder="9 dígitos" required></div></div>
    <div class="grid-2"><div class="field"><label>Nombres y apellidos</label><input name="sender.name" autocomplete="off" required></div>
      <div class="field"><label>Correo (opcional)</label><input name="sender.email" type="email" placeholder="para enviarle el comprobante"></div></div></div>
  <div class="pane"><h3>¿Quién recibe?</h3><p>El destinatario deberá mostrar este documento al recoger.</p>
    <div class="grid-3"><div class="field"><label>Tipo de documento</label>${docSel('recipient')}</div>
      <div class="field"><label>Número</label><input class="mono" name="recipient.doc" inputmode="numeric" autocomplete="off" required><small id="recipient-hint"></small></div>
      <div class="field"><label>Teléfono</label><input class="mono" name="recipient.phone" inputmode="tel" placeholder="9 dígitos" required></div></div>
    <div class="grid-2"><div class="field"><label>Nombres y apellidos</label><input name="recipient.name" autocomplete="off" required></div>
      <div class="field" id="addr-field"><label>Dirección (solo para entrega a domicilio)</label><input name="recipient.address" placeholder="Calle, número, distrito"></div></div></div>
  <div class="pane"><h3>¿Qué se envía?</h3><p>Pesa el paquete y elige el embalaje. Si NetPack lo embala, se suma al cobro.</p>
    <div class="field" style="margin-bottom:16px"><label>Descripción del contenido</label><input name="description" placeholder="Por ejemplo: ropa y documentos" required></div>
    <div class="grid-3"><div class="field"><label>Peso (kg)</label><input class="mono" name="weight_kg" inputmode="decimal" placeholder="4.5" required></div>
      <div class="field"><label>Medidas (cm, opcional)</label><input class="mono" name="dims" placeholder="40 × 30 × 25"></div>
      <div class="field"><label>Valor declarado (opcional)</label><input class="mono" name="declared" inputmode="decimal" placeholder="S/ 0.00"></div></div>
    <div class="opt" style="margin-bottom:16px">
      <label><input type="radio" name="packaging" value="propio"><strong>Trae su embalaje</strong><small>Sin costo</small></label>
      <label><input type="radio" name="packaging" value="caja"><strong>Caja NetPack</strong><small class="mono">+ ${money(s.box_cents)}</small></label>
      <label><input type="radio" name="packaging" value="sobre"><strong>Sobre o bolsa</strong><small class="mono">+ ${money(s.envelope_cents)}</small></label></div>
    <div style="display:flex;gap:24px;flex-wrap:wrap">
      <label class="check"><input type="checkbox" name="fragile">Frágil</label>
      <label class="check"><input type="checkbox" name="no_flip">No voltear</label>
      <label class="check"><input type="checkbox" name="liquids">Contiene líquidos</label></div></div>
  <div class="pane"><h3>¿A dónde va?</h3><p>La ruta y las paradas intermedias se toman de la tarifa de la ruta.</p>
    ${dests.length ? `<div class="grid-2"><div class="field"><label>Agencia de destino</label><select name="dest_id">${dests.map(d => `<option value="${d.dest_id}">${esc(d.dest_name)}</option>`).join('')}</select></div>
      <div class="field"><label>Tipo de entrega</label><select name="delivery_type"><option value="agencia">Recojo en agencia</option><option value="domicilio">Entrega a domicilio (+ ${money(s.home_cents)})</option></select></div></div>
      <div class="route-pick" aria-label="Ruta" id="route-pick"></div>` : '<p class="form-err">Esta agencia no tiene tarifas registradas. Pide a administración que las cree.</p>'}</div>
  <div class="pane"><h3>¿Cómo se cobra?</h3><p>Elige quién paga y con qué medio.</p>
    <div class="opt two-col" style="margin-bottom:16px">
      <label><input type="radio" name="pay_mode" value="origen"><strong>Paga quien envía</strong><small>Se cobra ahora</small></label>
      <label><input type="radio" name="pay_mode" value="contraentrega"><strong>Contraentrega</strong><small>Paga quien recibe al recoger</small></label></div>
    <div id="pay-now"><div class="opt four" style="margin-bottom:16px">
      <label><input type="radio" name="method" value="yape"><strong>Yape</strong><small>Por verificar</small></label>
      <label><input type="radio" name="method" value="plin"><strong>Plin</strong><small>Por verificar</small></label>
      <label><input type="radio" name="method" value="transferencia"><strong>Transferencia</strong><small>Interbank</small></label>
      <label><input type="radio" name="method" value="efectivo"><strong>Efectivo</strong><small>Entra a la caja del día</small></label></div>
      <div class="reg-qr" id="reg-qr">
        <div class="qr-big">${qr?.qr_image ? `<img src="${esc(qr.qr_image)}" alt="QR de cobro de la agencia ${esc(qr.name)}">` : '<p class="muted">Administración aún no cargó el QR de cobro de esta agencia.</p>'}</div>
        <div class="reg-qr-info"><small>Monto a cobrar</small><div class="amount" id="reg-qr-amount">S/ —</div>
          <p class="muted">El cliente escanea con su app y paga a ${esc(qr?.pay_holder || 'NetPack')}.</p>
          ${qr?.pay_account ? `<p class="mono small">Interbank ${esc(qr.pay_account)}${qr.pay_cci ? ` · CCI ${esc(qr.pay_cci)}` : ''}</p>` : ''}
          <div class="wallets"><span>Plin (Interbank)</span><span>Yape</span><span>Otras apps con QR</span></div></div></div>
      <div class="field" id="op-field"><label>Número de operación</label><input class="mono" name="op_number" autocomplete="off" placeholder="Lo ves en la constancia del cliente"><small>El pago quedará por verificar hasta confirmarlo en la cuenta de la empresa.</small></div></div></div>
  <div class="pane" id="label-pane"></div>`;
}

const get = (o, path) => path.split('.').reduce((a, k) => a?.[k], o);
const set = (o, path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ||= {}), o)[last] = v; };

function fill(f) {
  for (const el of f.elements) {
    if (!el.name) continue;
    const v = get(reg.data, el.name);
    if (el.type === 'checkbox') el.checked = !!v;
    else if (el.type === 'radio') el.checked = el.value === v;
    else if (v != null) el.value = v;
  }
}

function read(f) {
  for (const el of f.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') set(reg.data, el.name, el.checked);
    else if (el.type === 'radio') { if (el.checked) set(reg.data, el.name, el.value); }
    else set(reg.data, el.name, el.value);
  }
}

function toggles(f) {
  const d = reg.data;
  $('#pay-now', f).hidden = d.pay_mode !== 'origen';
  $('#op-field', f).hidden = d.method === 'efectivo';
  $('#reg-qr', f).hidden = d.method === 'efectivo';
  // obligatorios que dependen de lo elegido (la marca naranja y validStep leen `required`)
  f.elements.op_number.required = d.pay_mode === 'origen' && d.method !== 'efectivo';
  f.elements['recipient.address'].required = d.delivery_type === 'domicilio';
  $('#addr-field', f).style.opacity = d.delivery_type === 'domicilio' ? 1 : .55;
  const dest = session.catalog.destinations.find(x => String(x.dest_id) === String(d.dest_id));
  const rp = $('#route-pick', f);
  if (rp && dest) {
    const name = id => session.catalog.agencies.find(a => a.id === id)?.name ?? '';
    rp.innerHTML = dest.stops.map((id, i, a) => `<span class="stop${i === 0 ? ' start' : i === a.length - 1 ? ' end' : ''}"><i data-lucide="${i === 0 ? 'circle-dot' : i === a.length - 1 ? 'star' : 'map-pin'}"></i>${esc(name(id))}</span>`).join('<i data-lucide="chevron-right"></i>');
    icons();
  }
}

const requote = debounce(async () => {
  const d = reg.data;
  if (!d.dest_id || !(Number(String(d.weight_kg).replace(',', '.')) > 0)) { reg.quote = null; summary(); return; }
  try { reg.quote = await api('POST', '/api/quote', { dest_id: +d.dest_id, weight_kg: d.weight_kg, packaging: d.packaging, fragile: d.fragile, delivery_type: d.delivery_type }); }
  catch { reg.quote = null; }
  summary();
}, 250);

function summary() {
  const box = $('#reg-summary'); if (!box) return;
  const d = reg.data, q = reg.quote, cat = session.catalog;
  const amt = $('#reg-qr-amount'); if (amt) amt.textContent = q ? money(q.total_cents) : 'S/ —';
  const dest = cat.destinations.find(x => String(x.dest_id) === String(d.dest_id));
  const name = id => cat.agencies.find(a => a.id === id)?.name ?? '';
  const mid = dest ? dest.stops.slice(1, -1).map(name).join(', ') || 'Ninguna' : '—';
  const w = Number(String(d.weight_kg ?? '').replace(',', '.'));
  box.innerHTML = String(html`<div class="slip-h"><span>${reg.result ? 'Guía registrada' : 'Guía en preparación'}</span><b>${reg.result?.code ?? 'NPK-····-····'}</b></div>
    <dl class="kv"><dt>Ruta</dt><dd>${dest ? `${session.user.agency_name} a ${dest.dest_name}` : '—'}</dd><dt>Paradas</dt><dd>${mid}</dd>
      <dt>Peso</dt><dd class="mono">${w > 0 ? `${w} kg` : '—'}</dd>
      <dt>Hasta 1 kg</dt><dd class="mono">${q ? money(q.base_cents) : '—'}</dd>
      <dt>Kg adicionales</dt><dd class="mono">${q ? money(q.extra_cents) : '—'}</dd>
      ${raw(q?.packaging_cents ? `<dt>Embalaje</dt><dd class="mono">${money(q.packaging_cents)}</dd>` : '')}
      ${raw(q?.fragile_cents ? `<dt>Recargo frágil</dt><dd class="mono">${money(q.fragile_cents)}</dd>` : '')}
      ${raw(q?.home_cents ? `<dt>A domicilio</dt><dd class="mono">${money(q.home_cents)}</dd>` : '')}
      <dt>Cobro</dt><dd>${d.pay_mode === 'contraentrega' ? 'Contraentrega' : METHOD[d.method] ?? ''}</dd></dl>
    <div class="total"><span>Total</span><strong>${q ? money(q.total_cents) : 'S/ —'}</strong></div>`);
}

function validStep(f) {
  const pane = $$('.pane', f)[reg.step];
  const req = $$('[required]', pane);
  for (const el of req) {
    if (!el.value.trim()) { el.focus(); toast('Completa los campos obligatorios.', 'err'); return false; }
  }
  const d = reg.data;
  const docOk = (t, v) => t === 'DNI' ? /^\d{8}$/.test(v) : t === 'RUC' ? /^\d{11}$/.test(v) : /^[A-Z0-9]{8,12}$/i.test(v);
  const check = (cond, name, msg) => { if (cond) return true; const el = f.elements[name]; el.focus(); el.closest('.field')?.classList.add('err'); toast(msg, 'err'); return false; };
  $$('.field.err', pane).forEach(x => x.classList.remove('err'));
  if (reg.step === 0) return check(docOk(d.sender.doc_type, String(d.sender.doc).trim()), 'sender.doc', d.sender.doc_type === 'DNI' ? 'El DNI debe tener 8 dígitos.' : 'Revisa el número de documento.')
    && check(/^9\d{8}$/.test(String(d.sender.phone).replace(/\D/g, '')), 'sender.phone', 'El teléfono debe tener 9 dígitos y empezar en 9.');
  if (reg.step === 1) return check(docOk(d.recipient.doc_type, String(d.recipient.doc).trim()), 'recipient.doc', d.recipient.doc_type === 'DNI' ? 'El DNI debe tener 8 dígitos.' : 'Revisa el número de documento.')
    && check(/^9\d{8}$/.test(String(d.recipient.phone).replace(/\D/g, '')), 'recipient.phone', 'El teléfono debe tener 9 dígitos y empezar en 9.');
  if (reg.step === 2) return check(Number(String(d.weight_kg).replace(',', '.')) > 0, 'weight_kg', 'El peso debe ser mayor que 0.');
  if (reg.step === 3) {
    if (!session.catalog.destinations.length) { toast('Esta agencia no tiene tarifas.', 'err'); return false; }
    return d.delivery_type !== 'domicilio' || check(String(d.recipient.address ?? '').trim().length >= 5, 'recipient.address', 'Para entrega a domicilio escribe la dirección en el paso Destinatario.');
  }
  if (reg.step === 4 && d.pay_mode === 'origen' && d.method !== 'efectivo') return check(String(d.op_number ?? '').trim().length >= 4, 'op_number', 'Escribe el número de operación.');
  return true;
}

function go(n, el) {
  reg.step = Math.max(0, Math.min(5, n));
  $$('.wizard .pane', el).forEach((p, i) => p.classList.toggle('on', i === reg.step));
  $$('#steps button', el).forEach((b, i) => { b.classList.toggle('on', i === reg.step); b.classList.toggle('done', i < reg.step || !!reg.result); });
  const next = $('#next', el);
  next.innerHTML = reg.step === 5 ? 'Registrar otra<i data-lucide="rotate-ccw"></i>' : reg.step === 4 ? 'Registrar y generar etiqueta<i data-lucide="check"></i>' : 'Siguiente<i data-lucide="arrow-right"></i>';
  $('#prev', el).hidden = reg.step === 0 || !!reg.result;
  if (reg.step === 5 && reg.result) {
    $('#label-pane', el).innerHTML = labelPane(reg.result.shipment);
    bindLabelActions($('#label-pane', el), reg.result.shipment);
  }
  summary();
  icons();
}

async function submit(el) {
  const d = reg.data, btn = $('#next', el);
  const body = { ...d, dest_id: +d.dest_id };
  const res = await busy(btn, () => api('POST', '/api/shipments', body));
  if (!res) return;
  const shipment = await api('GET', `/api/shipments/${res.code}`);
  reg.result = { code: res.code, shipment };
  toast(`Guía ${res.code} registrada.`);
  go(5, el);
}

/* ============================== ETIQUETA ============================== */

const maskName = full => { const p = String(full).trim().split(/\s+/); return p.length < 2 ? p[0] : `${p[0]} ${p.slice(1).map(w => w[0].toUpperCase() + '.').join(' ')}`; };

export function labelHtml(s) {
  const stops = s.route.map(r => r.name);
  const via = stops.slice(1, -1);
  const pkg = [kg(s.weight_g), s.dims, s.fragile && 'frágil', s.no_flip && 'no voltear', s.liquids && 'líquidos'].filter(Boolean).join(', ');
  return String(html`<div class="label">
    <div class="l-top"><strong>NetPack</strong><span class="l-code">${s.code}</span></div>
    <div class="l-row"><div>
      <small>Remite</small><p>${maskName(s.sender_name)}<br>${s.origin_name}</p>
      <small>Recibe</small><p>${maskName(s.rcpt_name)}<br>${s.rcpt_doc_type} ${s.rcpt_doc.slice(0, 4)}****</p>
      <small>Paquete</small><p>${pkg}</p>
      <small>Cobro</small><p>${s.pay_status === 'pagado' ? 'Pagado' : s.pay_mode === 'contraentrega' ? `Contraentrega ${money(s.total_cents)}` : 'Pago por verificar'}</p>
    </div><div class="l-qr">${raw(qrSvg(trackUrl(s.code)))}</div></div>
    <div class="l-dest"><span>${s.dest_name.toUpperCase()}</span><span>${via.length ? `vía ${via.join(', ')}` : 'directo'}</span></div></div>`);
}

function labelPane(s) {
  return `<h3>Etiqueta lista</h3><p>Pégala en la cara más grande del paquete. El QR es lo que escanean la agencia y el chofer.</p>
    <div style="display:flex;gap:26px;flex-wrap:wrap;align-items:flex-start">${labelHtml(s)}
      <div style="display:grid;gap:10px;align-content:start">
        <button type="button" class="btn btn-primary" data-print="label"><i data-lucide="printer"></i>Imprimir etiqueta</button>
        <button type="button" class="btn btn-ghost" data-print="receipt"><i data-lucide="file-text"></i>Imprimir comprobante</button>
        <a class="btn btn-ghost" target="_blank" rel="noopener" href="${esc(whatsApp(s))}"><i data-lucide="message-circle"></i>Enviar guía por WhatsApp</a>
      </div></div>`;
}

const whatsApp = s => `https://wa.me/51${s.sender_phone}?text=${encodeURIComponent(`NetPack: tu encomienda ${s.code} a ${s.dest_name} fue registrada. Síguela aquí: ${trackUrl(s.code)}`)}`;

export function receiptHtml(s) {
  const rows = [['Hasta 1 kg', s.base_cents], ['Kg adicionales', s.extra_cents], ['Embalaje', s.packaging_cents], ['Recargo frágil', s.fragile_cents], ['Entrega a domicilio', s.home_cents]].filter(r => r[1]);
  return String(html`<div class="receipt"><h2>NetPack Encomiendas</h2><p>Comprobante de envío · ${when(s.created_at)}</p>
    <h3>${s.code}</h3><p>${s.origin_name} a ${s.dest_name}</p>
    <p><b>Remite:</b> ${s.sender_name} (${s.sender_doc_type} ${s.sender_doc})<br><b>Recibe:</b> ${s.rcpt_name} (${s.rcpt_doc_type} ${s.rcpt_doc})</p>
    <p><b>Contenido:</b> ${s.description}, ${kg(s.weight_g)}</p>
    <table>${rows.map(([t, c]) => html`<tr><td>${t}</td><td>${money(c)}</td></tr>`)}<tr><th>Total</th><th>${money(s.total_cents)}</th></tr></table>
    <p>${s.pay_mode === 'contraentrega' ? 'Paga quien recibe al recoger.' : s.pay_status === 'pagado' ? 'Pagado.' : 'Pago registrado, por verificar.'}</p>
    <p>Rastrea tu envío en ${location.host} con el código de guía.</p></div>`);
}

export function printHtml(content) {
  let area = $('#print-area');
  if (!area) { area = document.createElement('div'); area.id = 'print-area'; document.body.append(area); }
  area.innerHTML = content;
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  print();
}

export function bindLabelActions(root, s) {
  root.querySelector('[data-print="label"]')?.addEventListener('click', () => printHtml(labelHtml(s)));
  root.querySelector('[data-print="receipt"]')?.addEventListener('click', () => printHtml(receiptHtml(s)));
}

/* ============================== DETALLE DE GUÍA ============================== */

const EVENT_TEXT = {
  registrada: 'Registrada en agencia de origen', salida: 'Salió en vehículo', cargada: 'Cargada en vehículo', descargada: 'Descargada del vehículo',
  llegada_parada: 'Llegó a parada intermedia', llegada_destino: 'Llegó a la agencia de destino', faltante: 'Reportada como faltante',
  pago_registrado: 'Pago registrado, por verificar', pago_verificado: 'Pago verificado', pago_rechazado: 'Pago rechazado', entregada: 'Entregada al destinatario',
};

export async function renderGuia(el, code) {
  const s = await api('GET', `/api/shipments/${encodeURIComponent(code)}`);
  const u = session.user;
  const canDeliver = s.status === 'en_destino' && s.current_agency_id === u.agency_id;
  const canPay = s.pay_status === 'pendiente' && [s.origin_id, s.current_agency_id].includes(u.agency_id);
  const curIdx = Math.max(0, s.route.findIndex(r => r.id === s.current_agency_id));
  el.innerHTML = String(top(s.code, `${badge(s.status)} ${payBadge(s.pay_status)}`, scanBox())) + String(html`<div class="content">
    <div class="two wide-left">
      <div class="card card-b">
        <svg class="pmap" viewBox="0 0 1000 598" role="img" aria-label="Ruta de la guía">
          <use href="assets/peru-centro.svg#mapa"/>${raw(allRoads().map(d => `<path class="pm-road" d="${d}"/>`).join(''))}
          ${raw(s.route.slice(1).map((b, i) => `<path class="pm-trip${i + 1 <= curIdx ? '' : ' next'}" d="${road(s.route[i], b)}"/>`).join(''))}
          ${raw(s.route.map((r, i) => { const sd = side(r.x), here = i === curIdx; return `<g class="pm-city" transform="translate(${r.x} ${r.y})">${here ? '<circle class="c-halo" r="24"/>' : ''}<circle class="c-star${i === s.route.length - 1 ? ' gold' : ''}" r="${here ? 11 : 9}"/><text x="${sd.dx}" y="-10" text-anchor="${sd.anchor}">${esc(r.name)}</text></g>`; }).join(''))}
        </svg>
        <ol class="timeline">${s.events.map((e, i) => html`<li class="done${i === s.events.length - 1 ? ' now' : ''}"><span class="dot"></span>
          <h4>${EVENT_TEXT[e.type] ?? e.type}${e.plate ? ` ${e.plate}` : ''}</h4><p class="meta">${[e.agency, when(e.at), e.user].filter(Boolean).join(' · ')}${e.note ? ` · ${e.note}` : ''}</p></li>`)}</ol>
      </div>
      <div style="display:grid;gap:22px;align-content:start">
        <div class="card card-b"><dl class="kv">
          <dt>Ruta</dt><dd>${s.route.map(r => r.name).join(', ')}</dd>
          <dt>Remitente</dt><dd>${s.sender_name}<br><span class="mono">${s.sender_doc_type} ${s.sender_doc} · ${s.sender_phone}</span></dd>
          <dt>Destinatario</dt><dd>${s.rcpt_name}<br><span class="mono">${s.rcpt_doc_type} ${s.rcpt_doc} · ${s.rcpt_phone}</span></dd>
          ${raw(s.rcpt_address ? String(html`<dt>Dirección</dt><dd>${s.rcpt_address}</dd>`) : '')}
          <dt>Contenido</dt><dd>${s.description}, ${kg(s.weight_g)}${s.dims ? `, ${s.dims}` : ''}</dd>
          <dt>Vehículo</dt><dd class="mono">${s.vehicle_plate ?? '—'}</dd>
          <dt>Flete</dt><dd class="mono">${money(s.total_cents)}</dd>
          <dt>Cobro</dt><dd>${s.pay_mode === 'contraentrega' ? 'Contraentrega' : 'En origen'}</dd>
        </dl></div>
        ${raw(s.payments.length ? String(html`<div class="card"><div class="card-h"><h3>Pagos</h3></div><div class="t-wrap"><table><tbody>
          ${s.payments.map(p => html`<tr><td>${METHOD[p.method]}</td><td class="mono">${p.op_number ?? ''}</td><td>${p.status.replace('_', ' ')}</td><td class="right mono">${money(p.amount_cents)}</td></tr>`)}</tbody></table></div></div>`) : '')}
        ${raw(s.delivery ? String(html`<div class="card card-b"><h3 style="margin-bottom:8px">Entrega</h3><p>${when(s.delivery.at)} · ${s.delivery.user} · DNI ${s.delivery.receiver_doc}</p>${raw(s.delivery.photo ? `<img class="proof" src="${esc(s.delivery.photo)}" alt="Foto de la entrega de ${esc(s.code)}">` : '')}</div>`) : '')}
        <div class="card card-b actions">
          <button class="btn btn-ghost" type="button" data-print="label"><i data-lucide="printer"></i>Reimprimir etiqueta</button>
          <button class="btn btn-ghost" type="button" data-print="receipt"><i data-lucide="file-text"></i>Comprobante</button>
          ${raw(canPay ? `<a class="btn btn-gold" href="#pagos/${esc(s.code)}"><i data-lucide="wallet"></i>Cobrar ${money(s.total_cents)}</a>` : '')}
          ${raw(canDeliver ? `<a class="btn btn-primary" href="#entregas/${esc(s.code)}"><i data-lucide="package-check"></i>Entregar</a>` : '')}
        </div>
      </div></div></div>`);
  icons();
  bindLabelActions(el, s);
  bindScan($('#top-scan', el), c => { location.hash = `guia/${c}`; });
}
