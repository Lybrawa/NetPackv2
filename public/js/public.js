// Vistas públicas: portada (agencias y tarifas), rastreo, ingreso y cambio de contraseña.
import { $, $$, api, html, raw, esc, money, when, normCode, STATUS, icons, showFieldError, debounce } from './core.js';
import { road, allRoads, side } from './map.js';

let info = null;
export async function loadInfo() {
  if (!info) info = await api('GET', '/api/public/info').catch(() => ({ agencies: [], tariffs: [] }));
  return info;
}

export async function renderHome() {
  const { agencies, tariffs } = await loadInfo();
  $('#ag-list').innerHTML = agencies.map(a => `<div class="ag"><strong>${esc(a.name)}</strong><span>${esc(a.address)}</span><small>${esc(a.hours)}</small></div>`).join('');
  $('#tarifa-rows').innerHTML = tariffs.map(t => `<tr><td>${esc(t.origin)}</td><td>${esc(t.dest)}</td><td class="right mono">${money(t.base_cents)}</td><td class="right mono">${money(t.per_kg_cents)}</td></tr>`).join('');
}

// Formularios de rastreo (portada y cabecera de rastreo).
export function bindTrackForms() {
  $$('form[data-track]').forEach(f => f.addEventListener('submit', e => {
    e.preventDefault();
    const input = f.querySelector('input');
    const code = normCode(input.value);
    if (!code) { input.setCustomValidity('Escribe un código como NPK-2026-0001.'); input.reportValidity(); input.setCustomValidity(''); return; }
    location.hash = `rastreo/${code}`;
  }));
}

export async function renderTrack(code) {
  const page = $('#track-page');
  $$('#v-rastreo form[data-track] input').forEach(i => { i.value = code || ''; });
  if (!code) { page.innerHTML = notFound('Escribe el código de tu guía para ver dónde está.'); icons(); return; }
  page.innerHTML = '<p class="loading">Buscando tu encomienda…</p>';
  let t;
  try { t = await api('GET', `/api/public/track/${encodeURIComponent(code)}`); }
  catch (e) { page.innerHTML = notFound(e.message); icons(); return; }
  const { agencies } = await loadInfo();
  page.innerHTML = String(trackView(t, agencies));
  bindAsk(t.code);
  icons();
}

const notFound = msg => String(html`<a class="back" href="#inicio"><i data-lucide="arrow-left"></i>Nueva búsqueda</a>
  <div class="glass pad empty"><h2>No hay resultados</h2><p>${msg}</p></div>`);

function trackView(t, agencies) {
  const st = STATUS[t.status];
  const route = t.route;
  const curIdx = Math.max(0, route.findIndex(r => r.id === t.current_agency_id));
  const moving = t.status === 'en_transito';
  // tramos recorridos: hasta la agencia actual; si va en camino, el siguiente tramo se marca "en curso"
  const legs = route.slice(1).map((b, i) => ({ a: route[i], b, done: i + 1 <= curIdx, now: moving && i === curIdx }));
  const onRoute = new Set(route.map(r => r.id));
  const others = agencies.filter(a => !onRoute.has(a.id));

  const city = (r, i) => {
    const s = side(r.x), isOrigin = i === 0, isDest = i === route.length - 1, isHere = !moving && i === curIdx && !isDest;
    const note = isOrigin ? `Origen${t.events[0] ? ` · ${when(t.events[0].at)}` : ''}` :
      isDest ? (t.status === 'entregada' ? 'Entregada' : t.status === 'en_destino' ? 'Lista para recoger' : 'Destino') :
      isHere ? 'Aquí está ahora' : 'Parada intermedia';
    const halo = (isHere || (isDest && t.status === 'en_destino')) ? `<circle class="c-halo${isDest ? ' gold' : ''}" r="26"/>` : '';
    return `<g class="pm-city" transform="translate(${r.x} ${r.y})">${halo}<circle class="c-star${isDest ? ' gold' : ''}" r="${isHere ? 11 : 9}"/>
      <text x="${s.dx}" y="-10" text-anchor="${s.anchor}">${esc(r.name)}</text><text class="n" x="${s.dx}" y="16" text-anchor="${s.anchor}">${esc(note)}</text></g>`;
  };

  const steps = [];
  t.events.forEach((e, i) => steps.push({ done: true, now: i === t.events.length - 1 && t.status !== 'entregada', title: e.text, meta: `${e.agency ?? ''}, ${when(e.at)}` }));
  if (t.status !== 'entregada') {
    const rest = route.slice(curIdx + 1);
    if (t.status !== 'en_transito' && rest.length) steps.push({ title: `Salida hacia ${rest[0].name}`, meta: 'Pendiente' });
    rest.forEach((r, i) => {
      const last = i === rest.length - 1;
      steps.push({ title: last ? `Lista para recoger en ${r.name}` : `Paso por ${r.name}`, meta: 'Pendiente', final: last });
    });
    if (t.status === 'en_destino') steps.push({ title: 'Entrega al destinatario', meta: 'Cuando la recojas con tu DNI', final: true });
  }

  return html`
    <a class="back" href="#inicio"><i data-lucide="arrow-left"></i>Nueva búsqueda</a>
    <div class="track-head">
      <div><p>Guía de encomienda</p><h1>${t.code}</h1></div>
      <span class="badge ${st.cls}"><i data-lucide="${st.icon}"></i>${st.label}</span>
    </div>
    <div class="track-grid">
      <div class="glass pad">
        <svg class="pmap" viewBox="0 0 1000 598" role="img" aria-label="${`Mapa del Perú central: de ${t.origin} a ${t.dest}, estado ${st.label.toLowerCase()}`}">
          <use href="assets/peru-centro.svg#mapa"/>
          ${raw(allRoads().map(d => `<path class="pm-road" d="${d}"/>`).join(''))}
          ${raw(legs.map(l => `<path class="pm-trip${l.done ? '' : ' next'}${l.now ? ' now' : ''}" d="${road(l.a, l.b)}"/>`).join(''))}
          ${raw(others.map(a => { const s = side(a.map_x); return `<g class="pm-city dim" transform="translate(${a.map_x} ${a.map_y})"><circle r="7"/><text x="${s.dx}" y="-12" text-anchor="${s.anchor}">${esc(a.name)}</text></g>`; }).join(''))}
          ${raw(route.map(city).join(''))}
        </svg>
        <ol class="timeline">
          ${steps.map(s => html`<li class="${raw([s.done && 'done', s.now && 'now', s.final && 'final'].filter(Boolean).join(' '))}"><span class="dot"></span><h4 class="${s.done ? '' : 'pending'}">${s.title}</h4><p class="meta${s.done ? '' : ' pending'}">${s.meta}</p></li>`)}
        </ol>
      </div>
      <div style="display:grid;gap:22px;align-content:start">
        <div class="glass pad">
          <dl class="kv">
            <dt>Origen</dt><dd>${t.origin}</dd>
            <dt>Destino</dt><dd>${t.dest}</dd>
            <dt>Remitente</dt><dd>${t.sender}</dd>
            <dt>Destinatario</dt><dd>${t.recipient}</dd>
            <dt>Contenido</dt><dd>${t.content}</dd>
            <dt>Entrega</dt><dd>${t.delivery}</dd>
            <dt>Pago</dt><dd><span class="badge ${t.pay.ok ? 'b-green' : 'b-warn'}" style="font-size:.78rem">${t.pay.text}${t.pay.ok ? '' : ` · ${money(t.pay.amount_cents)}`}</span></dd>
          </dl>
        </div>
        <div class="glass pad">
          <h4 style="font-weight:600;margin-bottom:6px">${t.status === 'entregada' ? 'Encomienda entregada' : 'Para recoger tu encomienda'}</h4>
          <p style="color:var(--mist);font-size:.93rem">${t.status === 'entregada' ? 'Gracias por enviar con NetPack.' :
            `Presenta el DNI del destinatario y el código de guía en ${t.pickup.agency}, ${t.pickup.address}. ${t.pickup.hours}.`}
            ${t.pay.ok || t.status === 'entregada' ? '' : ` Monto por pagar: ${money(t.pay.amount_cents)}; puedes pagar con Yape, Plin o en efectivo en ventanilla.`}</p>
        </div>
        <div class="glass pad ask" id="ask-box">
          <h4><i data-lucide="sparkles"></i>Pregúntale a NetPack</h4>
          <p class="ask-sub">Responde con los datos de esta guía. Puede equivocarse: ante cualquier duda, consulta en la agencia.</p>
          <div class="ask-chips">${askChips(t).map(q => html`<button type="button" class="ask-chip" data-ask="${q}">${q}</button>`)}</div>
          <div class="ask-log" id="ask-log" aria-live="polite"></div>
          <form class="ask-form" id="ask-form" novalidate>
            <input name="q" maxlength="300" placeholder="Escribe tu pregunta…" aria-label="Tu pregunta sobre esta encomienda" autocomplete="off">
            <button class="btn btn-primary btn-sm" type="submit" aria-label="Preguntar"><i data-lucide="send"></i></button>
          </form>
        </div>
      </div>
    </div>`;
}

// Preguntas sugeridas según el estado de la guía.
function askChips(t) {
  if (t.status === 'entregada') return ['¿Cuándo se entregó?', '¿Dónde se entregó?'];
  const qs = ['¿Dónde está mi encomienda?', t.status === 'en_destino' ? '¿Qué necesito para recogerla?' : '¿Cuándo llega aproximadamente?'];
  if (!t.pay.ok) qs.push('¿Cómo pago con QR?');
  return qs;
}

// Asistente de rastreo: cada pregunta se envía con el código de la guía; la respuesta se muestra como texto.
// Tarjeta de cobro: sale de los datos de la agencia, nunca del texto del modelo.
function payCard(p) {
  const box = document.createElement('div');
  box.className = 'ask-pay';
  box.innerHTML = html`
    ${p.qr ? html`<img src="${p.qr}" alt="QR de cobro de la agencia ${p.agency}" loading="lazy">` : ''}
    <div class="ask-pay-info">
      <strong>${`S/ ${(p.amount_cents / 100).toFixed(2)}`}</strong>
      <span>A nombre de ${p.holder} · agencia ${p.agency}</span>
      ${p.account ? html`<span>Interbank <b>${p.account}</b></span>` : ''}
      ${p.cci ? html`<span>CCI <b>${p.cci}</b></span>` : ''}
      <small><i data-lucide="info"></i> Guarda la constancia con el número de operación y muéstrala en la agencia: allí confirman tu pago.</small>
    </div>`;
  return box;
}

function bindAsk(code) {
  const f = $('#ask-form'), log = $('#ask-log');
  if (!f) return;
  const input = f.q, btn = f.querySelector('button');
  const bubble = (cls, text) => { const p = document.createElement('p'); p.className = `ask-msg ${cls}`; p.textContent = text; log.append(p); log.scrollTop = log.scrollHeight; return p; };
  const send = async question => {
    question = question.trim();
    if (!question || btn.disabled) return;
    bubble('me', question);
    const wait = bubble('bot wait', 'Revisando tu guía…');
    input.value = ''; input.disabled = btn.disabled = true;
    try {
      const { answer, pay } = await api('POST', '/api/public/ask', { code, question });
      wait.textContent = answer; wait.classList.remove('wait');
      if (pay) { log.append(payCard(pay)); icons(); log.scrollTop = log.scrollHeight; }
    } catch (e) { wait.textContent = e.message; wait.classList.replace('wait', 'err'); }
    finally { input.disabled = btn.disabled = false; input.focus(); }
  };
  f.addEventListener('submit', e => { e.preventDefault(); send(input.value); });
  $$('[data-ask]').forEach(b => b.addEventListener('click', () => send(b.dataset.ask)));
}

// Cloudflare Turnstile en el ingreso. El servidor dice si está activo y con qué clave de sitio;
// el script de Cloudflare se carga solo la primera vez que se abre esta pantalla.
const captcha = { key: undefined, id: null, script: null };

function loadTurnstile() {
  captcha.script ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = ok;
    s.onerror = () => { captcha.script = null; fail(new Error('turnstile')); };
    document.head.append(s);
  });
  return captcha.script;
}

// El tamaño flexible de Turnstile necesita 300 px; en celulares angostos se usa el compacto.
const captchaSize = () => $('#login-form').clientWidth >= 300 ? 'flexible' : 'compact';

function drawCaptcha() {
  const box = $('#login-captcha');
  if (captcha.id !== null) window.turnstile.remove(captcha.id);
  captcha.size = captchaSize();
  box.classList.toggle('flex', captcha.size === 'flexible');
  captcha.id = window.turnstile.render(box, {
    sitekey: captcha.key,
    action: 'login',
    language: 'es',
    size: captcha.size,
    theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  });
}

export async function mountLoginCaptcha() {
  const box = $('#login-captcha');
  if (captcha.key === undefined) {
    captcha.key = (await api('GET', '/api/auth/config').catch(() => ({ turnstile: null }))).turnstile;
    // al cambiar de tema el widget se vuelve a dibujar con los colores nuevos
    if (captcha.key) new MutationObserver(() => { if (captcha.id !== null && $('#v-login').classList.contains('active')) drawCaptcha(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    // al girar el celular o cambiar el ancho, se redibuja solo si cambia el tamaño que corresponde
    if (captcha.key) addEventListener('resize', debounce(() => {
      if (captcha.id !== null && $('#v-login').classList.contains('active') && captchaSize() !== captcha.size) drawCaptcha();
    }, 200));
  }
  if (!captcha.key) return;
  box.hidden = false;
  try {
    await loadTurnstile();
    drawCaptcha();
  } catch {
    box.innerHTML = '<p class="captcha-off">No se pudo cargar la verificación de seguridad. Revisa tu conexión y recarga la página.</p>';
  }
}

export function bindLogin({ onLogin }) {
  const f = $('#login-form');
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const err = f.querySelector('.form-err'); err.hidden = true;
    let token;
    if (captcha.key) {
      token = captcha.id !== null ? window.turnstile.getResponse(captcha.id) : '';
      if (!token) { err.textContent = 'Completa la verificación de seguridad.'; err.hidden = false; return; }
    }
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const { user } = await api('POST', '/api/auth/login', { username: f.username.value, password: f.password.value, captcha: token });
      f.password.value = '';
      onLogin(user);
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
    finally {
      btn.disabled = false;
      // cada respuesta de Turnstile sirve una sola vez
      if (captcha.id !== null) window.turnstile.reset(captcha.id);
    }
  });
}

export function bindPassword({ onDone }) {
  const f = $('#clave-form');
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const err = f.querySelector('.form-err'); err.hidden = true;
    if ($('#c1').value !== $('#c2').value) { showFieldError(f, { message: 'Las contraseñas nuevas no coinciden.', field: 'next2' }); return; }
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      await api('POST', '/api/auth/password', { current: $('#c0').value, next: $('#c1').value });
      f.reset();
      onDone();
    } catch (ex) { showFieldError(f, ex); }
    finally { btn.disabled = false; }
  });
}
