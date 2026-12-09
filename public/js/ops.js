// Personal: llegadas y salidas, entregas, pagos y pantalla del chofer.
import { $, $$, api, html, raw, esc, money, kg, when, time, longToday, badge, payBadge, METHOD, icons, toast, busy, shrinkImage, openDialog } from './core.js';
import { top, scanBox, bindScan, cameraScan } from './staff.js';
import { session } from './session.js';

const needAgency = (el, title) => {
  if (session.user.agency_id) return false;
  el.innerHTML = String(top(title)) + '<div class="content"><div class="card card-b"><p>Tu usuario necesita una agencia para esta pantalla. Asígnala en Administración, Usuarios.</p></div></div>';
  return true;
};

/* ============================== LLEGADAS Y SALIDAS ============================== */

let movMode = 'llegada', movVehicle = null;

export async function renderAgencia(el) {
  if (needAgency(el, 'Llegadas y salidas')) return;
  el.innerHTML = String(top('Llegadas y salidas', esc(`Agencia ${session.user.agency_name}`))) + `<div class="content">
    <div class="card card-b mov-bar">${String(scanBox('Escanea el QR de cada paquete', 'mov-scan'))}
      <div class="opt" role="radiogroup" aria-label="Movimiento">
        <label><input type="radio" name="mov" value="llegada"${movMode === 'llegada' ? ' checked' : ''}><strong>Registrar llegada</strong></label>
        <label><input type="radio" name="mov" value="salida"${movMode === 'salida' ? ' checked' : ''}><strong>Registrar salida</strong></label></div></div>
    <div id="mov-body"></div></div>`;
  icons();
  $$('input[name=mov]', el).forEach(r => r.addEventListener('change', () => { movMode = r.value; draw(); }));
  const scan = $('#mov-scan', el);
  bindScan(scan, onScan, { keepOpen: true });
  scan.querySelector('input').focus();

  let incoming = [], outgoing = [], vehicles = [];
  const picked = new Set();

  async function load() {
    if (movMode === 'llegada') incoming = await api('GET', '/api/movement/incoming');
    else {
      [outgoing, { vehicles }] = await Promise.all([api('GET', '/api/movement/outgoing'), session.catalog ? Promise.resolve(session.catalog) : api('GET', '/api/catalog')]);
      for (const c of [...picked]) if (!outgoing.some(o => o.code === c)) picked.delete(c);
    }
  }

  async function onScan(code) {
    if (movMode === 'llegada') {
      const r = await busy(null, () => api('POST', '/api/movement/arrive', { code }));
      if (r) { toast(r.stays ? `${code} llegó a destino: se queda aquí.` : `${code} en parada intermedia: sigue a ${r.dest}.`); await draw(); }
    } else {
      if (!outgoing.some(o => o.code === code)) { toast(`${code} no está lista para salir de esta agencia.`, 'err'); return; }
      picked.add(code); paintOut();
    }
  }

  async function draw() {
    const body = $('#mov-body', el);
    try { await load(); } catch (e) { body.innerHTML = `<div class="card card-b"><p class="form-err">${esc(e.message)}</p></div>`; return; }
    if (movMode === 'llegada') paintIn(); else paintOut();
  }

  function paintIn() {
    const body = $('#mov-body', el);
    if (!incoming.length) { body.innerHTML = '<div class="card card-b"><p class="muted">No hay vehículos con encomiendas que pasen o lleguen a esta agencia. Las salidas se registran en la agencia de origen.</p></div>'; return; }
    if (!incoming.some(v => v.id === movVehicle)) movVehicle = incoming[0].id;
    const v = incoming.find(x => x.id === movVehicle);
    const total = v.pending.length + v.arrived.length;
    body.innerHTML = String(html`<div class="veh-tabs" role="tablist">${incoming.map(x => html`<button type="button" role="tab" aria-selected="${x.id === v.id}" class="${x.id === v.id ? 'on' : ''}" data-veh="${x.id}"><b>${x.plate}</b><small>${x.pending.length} por recibir</small></button>`)}</div>
      <div class="two"><div class="card"><div class="card-h"><h3>Vehículo ${v.plate}</h3><span class="badge b-tr" style="font-size:.78rem">${v.arrived.length} de ${total} escaneados</span></div>
        <div class="t-wrap"><table><thead><tr><th>Guía</th><th>Destino final</th><th>Aquí</th><th class="right">Escaneo</th></tr></thead><tbody>
        ${v.arrived.map(a => html`<tr><td class="mono">${a.code}</td><td>${a.dest}</td><td>${a.stays ? 'Se queda' : 'Sigue viaje'}</td><td class="right"><span class="badge b-green" style="font-size:.78rem"><i data-lucide="check"></i>${time(a.at)}</span></td></tr>`)}
        ${v.pending.map(p => html`<tr><td class="mono">${p.code}</td><td>${p.dest}</td><td>${p.stays ? 'Se queda' : 'Sigue viaje'}</td><td class="right">${raw(v.missing.includes(p.code) ? '<span class="badge b-bad" style="font-size:.78rem">Faltante</span>' : '<span class="badge b-warn" style="font-size:.78rem">Por escanear</span>')}</td></tr>`)}
        </tbody></table></div></div>
      <div class="card"><div class="card-h"><h3>Cerrar parada</h3></div><div class="card-b" style="display:grid;gap:14px">
        <p class="muted">Cada escaneo deja un registro con agencia, hora y usuario. El cliente lo ve en su rastreo.</p>
        <div class="field"><label for="mov-note">Observación para faltantes (opcional)</label><textarea id="mov-note" rows="3" placeholder="Por ejemplo: el chofer indica que quedó en Huamanga"></textarea></div>
        <button class="btn btn-ghost" type="button" id="mov-missing"${raw(v.pending.filter(p => !v.missing.includes(p.code)).length ? '' : ' disabled')}><i data-lucide="triangle-alert"></i>Reportar ${v.pending.filter(p => !v.missing.includes(p.code)).length} faltantes</button>
      </div></div></div>`);
    icons();
    $$('[data-veh]', body).forEach(b => b.addEventListener('click', () => { movVehicle = +b.dataset.veh; paintIn(); }));
    $('#mov-missing', body).addEventListener('click', async e => {
      const codes = v.pending.filter(p => !v.missing.includes(p.code)).map(p => p.code);
      if (!confirm(`¿Reportar ${codes.length} guías como faltantes del vehículo ${v.plate}?`)) return;
      const r = await busy(e.currentTarget, () => api('POST', '/api/movement/missing', { vehicle_id: v.id, codes, note: $('#mov-note', body).value }));
      if (r) { toast(`${r.reported} faltantes reportados.`); draw(); }
    });
  }

  function paintOut() {
    const body = $('#mov-body', el);
    const ag = session.user.agency_id;
    const useful = vehicles.filter(v => (v.stops ?? []).includes(ag));
    const list = useful.length ? useful : vehicles;
    body.innerHTML = String(html`<div class="two"><div class="card"><div class="card-h"><h3>Listas para salir</h3><span class="muted">${outgoing.length} en agencia</span></div>
      ${raw(outgoing.length ? String(html`<div class="t-wrap"><table><thead><tr><th><input type="checkbox" id="out-all" aria-label="Elegir todas"></th><th>Guía</th><th>Siguiente parada</th><th>Destino</th><th>Pago</th></tr></thead><tbody>
      ${outgoing.map(o => html`<tr><td><input type="checkbox" data-code="${o.code}"${raw(picked.has(o.code) ? ' checked' : '')} aria-label="Elegir ${o.code}"></td><td class="mono">${o.code}</td><td>${o.next}</td><td>${o.dest}</td><td>${payBadge(o.pay_status)}</td></tr>`)}
      </tbody></table></div>`) : '<div class="card-b"><p class="muted">No hay encomiendas esperando salida en esta agencia.</p></div>')}</div>
      <div class="card"><div class="card-h"><h3>Despachar</h3></div><div class="card-b" style="display:grid;gap:14px">
        <div class="field"><label for="out-veh">Vehículo</label><select id="out-veh">${list.map(v => html`<option value="${v.id}">${v.plate} · ${v.model}${v.driver ? ` · ${v.driver}` : ''}</option>`)}</select></div>
        <button class="btn btn-primary" type="button" id="out-go"${raw(picked.size ? '' : ' disabled')}><i data-lucide="truck"></i>Registrar salida de ${picked.size} ${picked.size === 1 ? 'guía' : 'guías'}</button>
        <p class="muted">Escanea o marca las guías que suben al vehículo. Hasta 20 por vez.</p></div></div></div>`);
    icons();
    $$('[data-code]', body).forEach(c => c.addEventListener('change', () => { c.checked ? picked.add(c.dataset.code) : picked.delete(c.dataset.code); paintOut(); }));
    $('#out-all', body)?.addEventListener('change', e => { outgoing.slice(0, 20).forEach(o => e.target.checked ? picked.add(o.code) : picked.delete(o.code)); paintOut(); });
    $('#out-go', body).addEventListener('click', async e => {
      const r = await busy(e.currentTarget, () => api('POST', '/api/movement/dispatch', { vehicle_id: +$('#out-veh', body).value, codes: [...picked] }));
      if (!r) return;
      r.errors.forEach(x => toast(`${x.code}: ${x.error}`, 'err'));
      if (r.done.length) toast(`${r.done.length} ${r.done.length === 1 ? 'guía salió' : 'guías salieron'} en ${r.plate}.`);
      picked.clear(); draw();
    });
  }

  draw();
}

/* ============================== ENTREGAS ============================== */

export async function renderEntregas(el, code) {
  if (needAgency(el, 'Entregar encomienda')) return;
  el.innerHTML = String(top('Entregar encomienda', esc(`Agencia ${session.user.agency_name}`))) + `<div class="content"><div class="card card-b">${String(scanBox('Escanea o escribe la guía a entregar', 'del-scan'))}</div><div id="del-body"></div></div>`;
  icons();
  bindScan($('#del-scan', el), c => { location.hash = `entregas/${c}`; });
  const body = $('#del-body', el);
  if (!code) {
    const ready = await api('GET', '/api/shipments?status=en_destino&limit=20').catch(() => []);
    const here = ready.filter(r => r.dest === session.user.agency_name);
    body.innerHTML = here.length ? String(html`<div class="card"><div class="card-h"><h3>Listas para entregar aquí</h3></div><ul class="list atn card-b">
      ${here.map(r => html`<li class="a-entrega"><div><span class="mono">${r.code}</span><small>De ${r.origin} · ${r.pay_status === 'pagado' ? 'pagada' : 'cobro pendiente'}</small></div><a class="btn btn-ghost btn-sm" href="#entregas/${r.code}">Entregar</a></li>`)}</ul></div>`)
      : '<div class="card card-b"><p class="muted">No hay encomiendas esperando en esta agencia.</p></div>';
    icons();
    return;
  }
  let s;
  try { s = await api('GET', `/api/delivery/${encodeURIComponent(code)}`); }
  catch (e) { body.innerHTML = `<div class="card card-b"><p class="form-err">${esc(e.message)}</p></div>`; return; }
  const ready = s.status === 'en_destino' && s.here;
  const paid = s.pay_status === 'pagado';
  const reason = s.status === 'entregada' ? `Entregada el ${when(s.delivered_at)}.` :
    !ready ? `Esta guía está ${badgeText(s.status)}${s.current ? ` en ${s.current}` : ''}; aún no se puede entregar aquí.` :
    s.pay_status === 'por_verificar' ? 'El pago está por verificar. Confírmalo en Pagos para habilitar la entrega.' :
    !paid ? `Primero cobra ${money(s.total_cents)}.` : '';
  body.innerHTML = String(html`<div class="two"><div class="card card-b"><h3 class="mono" style="margin-bottom:14px">${s.code}</h3><dl class="kv">
      <dt>Destinatario</dt><dd>${s.rcpt_name}</dd><dt>Documento registrado</dt><dd class="mono">${s.rcpt_doc_type} ${s.rcpt_doc}</dd>
      <dt>Teléfono</dt><dd class="mono">${s.rcpt_phone}</dd><dt>Contenido</dt><dd>${s.description}, ${kg(s.weight_g)}</dd>
      ${raw(s.delivery_type === 'domicilio' ? String(html`<dt>Domicilio</dt><dd>${s.rcpt_address}</dd>`) : '')}
      <dt>Llegó</dt><dd>${s.arrived_at ? when(s.arrived_at) : '—'}</dd><dt>Estado</dt><dd>${badge(s.status)}</dd>
      <dt>Cobro</dt><dd>${raw(paid ? '<span class="badge b-green" style="font-size:.78rem">Pagado</span>' : `<span class="mono" style="color:var(--gold)">${money(s.total_cents)} ${s.pay_status === 'por_verificar' ? 'por verificar' : 'pendiente'}</span>`)}</dd></dl></div>
    <form class="card card-b" id="del-form" style="display:grid;gap:14px;align-content:start" novalidate>
      <div class="field"><label for="del-dni">Documento de quien recoge</label><input class="mono" id="del-dni" name="dni" inputmode="numeric" autocomplete="off" required${raw(ready ? '' : ' disabled')}><small id="del-match"></small></div>
      <div class="field"><label for="del-photo">Foto de la entrega (opcional)</label><input type="file" id="del-photo" accept="image/*" capture="environment"${raw(ready ? '' : ' disabled')}></div>
      ${raw(ready && !paid && s.pay_status === 'pendiente' ? `<a class="btn btn-gold" href="#pagos/${esc(s.code)}"><i data-lucide="wallet"></i>Cobrar ${money(s.total_cents)}</a>` : '')}
      <button class="btn btn-primary" type="submit" id="del-go" disabled><i data-lucide="package-check"></i>Marcar como entregada</button>
      <small class="muted" id="del-why">${reason || 'Se habilita cuando el documento coincide con el del destinatario.'}</small></form></div>`);
  icons();
  const f = $('#del-form', body), dni = $('#del-dni', f), match = $('#del-match', f), go = $('#del-go', f);
  const check = () => {
    const v = dni.value.trim().toUpperCase(), ok = v === s.rcpt_doc;
    match.textContent = !v ? '' : ok ? 'Coincide con el destinatario' : 'No coincide con el destinatario';
    match.style.color = ok ? 'var(--ok)' : 'var(--bad)';
    go.disabled = !(ready && paid && ok);
  };
  dni.addEventListener('input', check);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (go.disabled) return;
    const r = await busy(go, async () => {
      const photo = await shrinkImage($('#del-photo', f).files[0]);
      return api('POST', '/api/delivery', { code: s.code, dni: dni.value.trim(), photo });
    });
    if (r) { toast(`${s.code} entregada.`); location.hash = `guia/${s.code}`; }
  });
  dni.focus();
}

const badgeText = st => ({ registrada: 'registrada', en_transito: 'en tránsito', en_parada: 'en parada intermedia', en_destino: 'en agencia destino', entregada: 'entregada' })[st] ?? st;

/* ============================== PAGOS ============================== */

let payTab = 'por_verificar';

export async function renderPagos(el, code) {
  if (needAgency(el, 'Pagos')) return;
  const [qr, list] = await Promise.all([api('GET', '/api/payments/qr'), api('GET', `/api/payments?status=${payTab}`)]);
  let ship = null, shipErr = '';
  if (code) { try { ship = await api('GET', `/api/shipments/${encodeURIComponent(code)}`); } catch (e) { shipErr = e.message; } }
  const due = ship && ship.pay_status === 'pendiente';
  el.innerHTML = String(top('Pagos', esc(`Caja de ${session.user.agency_name}, ${longToday()}`))) + String(html`<div class="content"><div class="pay-grid">
    <div class="card card-b qr-card">
      <h3>${raw(ship ? `Cobro de la guía <b>${esc(ship.code)}</b>` : 'Cobrar una guía')}</h3>
      ${raw(!code ? String(scanBox('Guía a cobrar', 'pay-scan')) : '')}
      ${raw(shipErr ? `<p class="form-err">${esc(shipErr)}</p>` : '')}
      ${raw(ship && !due ? `<p class="muted">Esta guía ya está ${ship.pay_status === 'pagado' ? 'pagada' : 'con un pago por verificar'}.</p>` : '')}
      <div class="qr-big">${raw(qr.qr_image ? `<img src="${esc(qr.qr_image)}" alt="QR de cobro de la agencia ${esc(qr.name)}">` : '<p class="muted">Administración aún no cargó el QR de cobro de esta agencia.</p>')}</div>
      ${raw(due ? `<div class="amount">${money(ship.total_cents)}</div>` : '')}
      <p class="muted" style="margin:6px 0 4px">El cliente escanea con su app y paga a ${qr.pay_holder || 'NetPack'}.</p>
      ${raw(qr.pay_account ? `<p class="mono small">Interbank ${esc(qr.pay_account)}${qr.pay_cci ? ` · CCI ${esc(qr.pay_cci)}` : ''}</p>` : '')}
      <div class="wallets"><span>Plin (Interbank)</span><span>Yape</span><span>Otras apps con QR</span></div>
      ${raw(due ? String(html`<form id="pay-form" novalidate style="display:grid;gap:12px;text-align:left;margin-top:20px">
        <div class="field"><label for="pay-method">Medio</label><select id="pay-method" name="method"><option value="yape">Yape</option><option value="plin">Plin</option><option value="transferencia">Transferencia Interbank</option><option value="efectivo">Efectivo</option></select></div>
        <div class="field" id="pay-op"><label for="pay-opn">Número de operación</label><input class="mono" id="pay-opn" name="op_number" autocomplete="off" placeholder="Lo ves en la constancia del cliente"></div>
        <div class="field" id="pay-proof-f"><label for="pay-proof">Captura de la constancia (opcional)</label><input type="file" id="pay-proof" accept="image/*"></div>
        <button class="btn btn-primary" type="submit"><i data-lucide="badge-check"></i><span id="pay-go">Registrar pago para verificar</span></button></form>`) : '')}
    </div>
    <div class="card"><div class="tabs" role="tablist">
      ${[['por_verificar', `Por verificar (${list.pending})`], ['verificado', 'Verificados hoy'], ['rechazado', 'Rechazados']].map(([k, t]) => html`<button type="button" role="tab" data-tab="${k}" class="${payTab === k ? 'on' : ''}" aria-selected="${payTab === k}">${t}</button>`)}</div>
      <div class="t-wrap"><table><thead><tr><th>Guía</th><th>Medio</th><th>Nº operación</th><th class="right">Monto</th><th></th></tr></thead><tbody>
      ${list.items.length ? list.items.map(p => html`<tr><td class="mono"><a href="#guia/${p.code}">${p.code}</a></td><td>${METHOD[p.method]}</td><td class="mono">${p.op_number ?? '—'}${raw(p.has_proof ? ` <button type="button" class="link" data-proof="${p.id}">ver constancia</button>` : '')}</td>
        <td class="right mono">${money(p.amount_cents)}</td><td class="right nowrap">${raw(p.status === 'por_verificar'
          ? `<button class="btn btn-ghost btn-sm" type="button" data-ok="${p.id}"><i data-lucide="check"></i>Confirmar</button> <button class="btn btn-ghost btn-sm" type="button" data-no="${p.id}" aria-label="Rechazar"><i data-lucide="x"></i></button>`
          : `<small class="muted">${esc(p.verified_by ?? '')} ${time(p.verified_at)}</small>`)}</td></tr>`)
        : raw('<tr><td colspan="5" class="muted">Nada en esta lista.</td></tr>')}</tbody></table></div>
      <div class="card-b note"><i data-lucide="info"></i><span>Confirma cada pago revisando que el número de operación y el monto aparezcan en la app de Interbank de la empresa. Un número de operación no puede usarse dos veces.</span></div>
    </div></div></div>`);
  icons();
  if (!code) bindScan($('#pay-scan', el), c => { location.hash = `pagos/${c}`; });
  $$('[data-tab]', el).forEach(b => b.addEventListener('click', () => { payTab = b.dataset.tab; renderPagos(el, code); }));
  $$('[data-ok]', el).forEach(b => b.addEventListener('click', async () => { if (await busy(b, () => api('POST', `/api/payments/${b.dataset.ok}/verify`))) { toast('Pago verificado.'); renderPagos(el, code); } }));
  $$('[data-no]', el).forEach(b => b.addEventListener('click', async () => {
    if (!confirm('¿Rechazar este pago? La guía volverá a quedar por cobrar.')) return;
    if (await busy(b, () => api('POST', `/api/payments/${b.dataset.no}/reject`))) { toast('Pago rechazado.'); renderPagos(el, code); }
  }));
  $$('[data-proof]', el).forEach(b => b.addEventListener('click', async () => {
    const r = await busy(b, () => api('GET', `/api/payments/${b.dataset.proof}/proof`));
    if (r?.proof) openDialog(html`<img class="proof" src="${r.proof}" alt="Constancia de pago"><div class="dlg-foot"><button class="btn btn-ghost" data-close type="button">Cerrar</button></div>`);
  }));
  const f = $('#pay-form', el);
  if (due) {
    const m = $('#pay-method', f);
    const sync = () => { const cash = m.value === 'efectivo'; $('#pay-op', f).hidden = cash; $('#pay-opn', f).required = !cash; $('#pay-proof-f', f).hidden = cash; $('#pay-go', f).textContent = cash ? `Registrar ${money(ship.total_cents)} en efectivo` : 'Registrar pago para verificar'; };
    m.addEventListener('change', sync); sync();
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const r = await busy(f.querySelector('button[type=submit]'), async () => api('POST', '/api/payments', {
        code: ship.code, method: m.value, op_number: $('#pay-opn', f).value,
        proof: m.value === 'efectivo' ? null : await shrinkImage($('#pay-proof', f).files[0]),
      }));
      if (r) { toast(r.pay_status === 'pagado' ? `${ship.code} pagada.` : `Pago de ${ship.code} registrado; queda por verificar.`); location.hash = ship.status === 'en_destino' && ship.current_agency_id === session.user.agency_id ? `entregas/${ship.code}` : 'pagos'; }
    });
  }
}

/* ============================== CHOFER ============================== */

let drvMode = 'cargar';

export async function renderChofer(el) {
  let d;
  try { d = await api('GET', '/api/driver'); }
  catch (e) { el.innerHTML = `<div class="drv"><p class="form-err">${esc(e.message)}</p></div>`; return; }
  const loaded = d.onboard.filter(p => p.loaded), waiting = d.onboard.filter(p => !p.loaded);
  el.innerHTML = String(html`<div class="drv">
    <div class="veh"><span class="muted">Hola, ${session.user.name.split(' ')[0]}. Hoy manejas</span><div class="plate">${d.vehicle.plate}</div>
      <div style="font-weight:600">${d.vehicle.model}</div>
      ${raw(d.route.length ? `<div class="route-pick" style="margin-top:14px;padding:10px">${d.route.map((r, i, a) => `<span class="stop${i === 0 ? ' start' : i === a.length - 1 ? ' end' : ''}">${esc(r.name)}</span>`).join('<i data-lucide="chevron-right"></i>')}</div>` : '')}</div>
    <div class="opt two-col drv-mode" role="radiogroup" aria-label="Acción">
      <label><input type="radio" name="drv" value="cargar"${raw(drvMode === 'cargar' ? ' checked' : '')}><strong>Cargar</strong><small>Sube al vehículo</small></label>
      <label><input type="radio" name="drv" value="descargar"${raw(drvMode === 'descargar' ? ' checked' : '')}><strong>Descargar</strong><small>Baja en la agencia</small></label></div>
    <button class="big-scan" type="button" id="drv-cam"><i data-lucide="scan-qr-code"></i>Escanear paquete para ${drvMode}<small>${window.BarcodeDetector ? 'Se abre la cámara; puedes escanear varios seguidos' : 'Escribe el código abajo si la cámara no está disponible'}</small></button>
    ${scanBox('O escribe el código de la guía', 'drv-scan')}
    <div class="drv-h"><h3>A bordo</h3><span class="mono">${loaded.length}</span></div>
    ${loaded.length ? loaded.map(p => html`<div class="pk"><div><span class="mono">${p.code}</span><small>Baja en ${p.dest}</small></div><span class="badge b-tr" style="font-size:.76rem">A bordo</span></div>`) : raw('<p class="muted">Nada a bordo todavía.</p>')}
    ${raw(waiting.length ? String(html`<div class="drv-h"><h3>Despachadas a tu vehículo, por cargar</h3><span class="mono">${waiting.length}</span></div>
      ${waiting.map(p => html`<div class="pk"><div><span class="mono">${p.code}</span><small>Sale de ${p.from_agency} · baja en ${p.dest}</small></div><span class="badge b-warn" style="font-size:.76rem">Por cargar</span></div>`)}`) : '')}
    ${raw(d.unloaded.length ? String(html`<div class="drv-h"><h3>Entregadas hoy en agencias</h3><span class="mono">${d.unloaded.length}</span></div>
      ${d.unloaded.map(p => html`<div class="pk"><div><span class="mono">${p.code}</span><small>${p.agency}, ${time(p.at)}</small></div><span class="badge b-green" style="font-size:.76rem">Recibida</span></div>`)}`) : '')}
    <p class="muted" style="margin-top:16px">Las llegadas y salidas de cada agencia las registra el personal de la agencia.</p></div>`);
  icons();
  $$('input[name=drv]', el).forEach(r => r.addEventListener('change', () => { drvMode = r.value; renderChofer(el); }));
  const act = async code => {
    const r = await busy(null, () => api('POST', `/api/driver/${drvMode === 'cargar' ? 'load' : 'unload'}`, { code }));
    if (r) { toast(drvMode === 'cargar' ? `${code} a bordo, baja en ${r.dest}.` : `${code} descargada.`); renderChofer(el); }
  };
  $('#drv-cam', el).addEventListener('click', () => window.BarcodeDetector ? cameraScan(act, { keepOpen: true }) : $('#drv-scan input', el).focus());
  bindScan($('#drv-scan', el), act, { keepOpen: true });
}
