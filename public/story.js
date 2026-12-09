// Portada animada (del prototipo aprobado): la Tierra, la agencia, el pago y los datos protegidos al hacer scroll.
// Los QR de estas escenas son ilustraciones; los QR reales de las guías se generan en app.js.
/* QR de muestra (patrón decorativo, no es un QR real) */
function fakeQR(id, n, seed){
  let s = seed, out = '';
  const rnd = () => (s = (s*1103515245+12345) & 0x7fffffff) / 0x7fffffff;
  const finder = (x,y) => `<rect x="${x}" y="${y}" width="7" height="7"/><rect x="${x+1}" y="${y+1}" width="5" height="5" fill="#fff"/><rect x="${x+2}" y="${y+2}" width="3" height="3"/>`;
  for (let y=0;y<n;y++) for (let x=0;x<n;x++){
    const inF = (x<8&&y<8)||(x>n-9&&y<8)||(x<8&&y>n-9);
    if (!inF && rnd() > .52) out += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  }
  document.getElementById(id).innerHTML = `<g fill="#0b1120">${finder(0,0)}${finder(n-7,0)}${finder(0,n-7)}${out}</g>`;
}
(function worldTiles(){
  // tira de "tierra" de noche: continentes tenues + luces de ciudades, repetible en X
  let seed = 11; const r = () => (seed = (seed*16807) % 2147483647) / 2147483647;
  const W = 1600, H = 300;
  const land = document.createElement('canvas'); land.width = W; land.height = H;
  const g = land.getContext('2d');
  const blob = (ctx, x, y, rad, col) => { for (const dx of [-W,0,W]){ const gr = ctx.createRadialGradient(x+dx,y,0,x+dx,y,rad); gr.addColorStop(0,col); gr.addColorStop(1,'rgba(0,0,0,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x+dx,y,rad,0,7); ctx.fill(); } };
  const masses = [];
  for (let m = 0; m < 7; m++){ const cx = r()*W, cy = 40 + r()*(H-60); masses.push([cx,cy]);
    for (let k = 0; k < 26; k++) blob(g, cx + (r()-.5)*260, cy + (r()-.5)*120, 30 + r()*60, 'rgba(70,120,170,.10)'); }
  for (const [cx,cy] of masses){
    for (let k = 0; k < 120; k++){
      const x = ((cx + (r()-.5)*300) % W + W) % W, y = cy + (r()-.5)*130, big = r() > .93;
      for (const dx of [-W,0,W]){
        g.fillStyle = `rgba(255,${190 + (r()*40|0)},${110 + (r()*60|0)},${(.35 + r()*.6).toFixed(2)})`;
        g.beginPath(); g.arc(x+dx, y, big ? 1.9 : .9, 0, 7); g.fill();
        if (big) blob(g, x+dx, y, 9, 'rgba(255,180,80,.25)');
      }
    }
  }
  const sky = document.createElement('canvas'); sky.width = W; sky.height = H;
  const c = sky.getContext('2d');
  for (let k = 0; k < 70; k++) blob(c, r()*W, r()*H, 25 + r()*70, 'rgba(200,225,255,.07)');
  const root = document.documentElement.style;
  root.setProperty('--land-tile', `url(${land.toDataURL()})`);
  root.setProperty('--cloud-tile', `url(${sky.toDataURL()})`);
})();
// el ancho de la tira depende de la altura de cada capa (background-size:auto 100%)
function tileWidths(){ document.querySelectorAll('.surface,.clouds').forEach(el => el.style.setProperty('--tile-w', (el.offsetHeight * 1600/300 || 1600) + 'px')); }
addEventListener('resize', tileWidths);
fakeQR('qr-story', 29, 5); fakeQR('qr-stand', 29, 5);   // el mismo QR en el mostrador y en el celular

/* pega un elemento HTML sobre una pantalla de la foto (4 esquinas en px de la imagen 1344×768) */
function placeQuads(){
  document.querySelectorAll('.mapped[data-quad]').forEach(el => {
    const fr = el.closest('.frame'); const fw = fr.offsetWidth, fh = fr.offsetHeight; if (!fw) return;
    const [p0,p1,p2,p3] = el.dataset.quad.split(' ').map(s => s.split(',').map(Number)).map(([x,y]) => [x*fw/1344, y*fh/768]);
    const w = el.offsetWidth, h = el.offsetHeight;
    const dx1 = p1[0]-p2[0], dx2 = p3[0]-p2[0], dx3 = p0[0]-p1[0]+p2[0]-p3[0];
    const dy1 = p1[1]-p2[1], dy2 = p3[1]-p2[1], dy3 = p0[1]-p1[1]+p2[1]-p3[1];
    const den = dx1*dy2 - dx2*dy1;
    const g = (dx3*dy2 - dx2*dy3)/den, k = (dx1*dy3 - dx3*dy1)/den;
    const a = p1[0]-p0[0]+g*p1[0], b = p3[0]-p0[0]+k*p3[0], c = p0[0];
    const d = p1[1]-p0[1]+g*p1[1], e = p3[1]-p0[1]+k*p3[1], f = p0[1];
    el.style.transform = `matrix3d(${a/w},${d/w},0,${g/w},${b/h},${e/h},0,${k/h},0,0,1,0,${c},${f},0,1)`;
    // guardamos la proyección para ubicar el QR dentro de la foto
    el._map = (px, py) => { const u = px/w, v = py/h, q = g*u + k*v + 1; return [(a*u + b*v + c)/q, (d*u + e*v + f)/q]; };
  });
}
addEventListener('resize', placeQuads); addEventListener('load', placeQuads);
document.querySelectorAll('.frame .photo').forEach(img => img.addEventListener('load', placeQuads));
placeQuads();

/* la Tierra de la portada: el video se detiene cuando ya no se ve (ahorra batería) */
(function earthLoop(){
  const v = document.getElementById('home-earth'); if (!v) return;
  window.__earth = { pause(){ v.pause(); }, play(){ v.play().catch(()=>{}); } };
})();

/* ================= mundo de puntos + recorrido por scroll ================= */
(function story(){
  const cv = document.getElementById('globe'); if (!cv) return;
  const ctx = cv.getContext('2d');
  // continentes aproximados (lon, lat); suficiente para un globo de puntos
  const LAND = [
    [[-80,10],[-75,11],[-62,10],[-52,5],[-35,-5],[-39,-15],[-48,-28],[-58,-38],[-65,-55],[-72,-50],[-74,-40],[-71,-18],[-76,-14],[-81,-5],[-80,0],[-78,8]],
    [[-165,65],[-140,70],[-95,72],[-80,63],[-60,55],[-55,48],[-70,43],[-76,35],[-81,25],[-97,26],[-97,18],[-88,15],[-83,9],[-78,8],[-92,15],[-105,20],[-115,30],[-124,40],[-125,49],[-135,58],[-150,60],[-165,60]],
    [[-50,82],[-25,82],[-20,70],[-42,60],[-55,65]],
    [[-10,36],[-9,43],[-2,48],[-5,58],[5,62],[15,70],[30,71],[60,70],[80,73],[105,78],[140,72],[170,70],[180,65],[160,60],[140,55],[135,43],[122,40],[122,30],[110,20],[105,10],[100,13],[98,8],[92,20],[80,15],[77,8],[72,20],[60,25],[50,30],[48,28],[56,25],[52,15],[43,13],[35,30],[28,36],[22,40],[15,40],[12,44],[5,43],[-5,36]],
    [[-17,21],[-10,30],[-5,36],[10,37],[20,32],[32,31],[35,28],[43,12],[51,11],[40,-5],[40,-15],[35,-25],[20,-35],[15,-27],[12,-15],[13,-5],[8,4],[-8,4],[-17,14]],
    [[114,-22],[122,-18],[130,-12],[137,-12],[142,-11],[146,-19],[153,-28],[150,-37],[140,-38],[132,-32],[115,-34]],
    [[130,31],[141,41],[142,45],[140,36]], [[-6,50],[2,51],[-2,58],[-6,56]], [[44,-25],[50,-15],[48,-13],[43,-22]],
    [[95,5],[105,-6],[115,-8],[120,-2],[110,2]], [[166,-46],[174,-41],[178,-38],[172,-34]]
  ];
  const inPoly = (x,y,p) => { let c = false; for (let i=0,j=p.length-1;i<p.length;j=i++){ const [xi,yi]=p[i],[xj,yj]=p[j]; if ((yi>y)!==(yj>y) && x < (xj-xi)*(y-yi)/(yj-yi)+xi) c=!c; } return c; };
  const D = Math.PI/180, pts = [];
  for (let lat = -84; lat <= 84; lat += 1.8){
    const step = 1.8 / Math.max(Math.cos(lat*D), .2);
    for (let lon = -180; lon < 180; lon += step){
      if (lat < -70 || LAND.some(p => inPoly(lon,lat,p))) pts.push([lat*D, lon*D]);
    }
  }
  const CITIES = [[-12.05,-77.04,'Lima'],[-13.71,-76.2,'Pisco'],[-13.16,-74.22,'Huamanga'],[-12.07,-75.2,'Huancayo']].map(([a,o,n]) => [a*D,o*D,n]);
  const ss = (a,b,x) => { const t = Math.min(1, Math.max(0,(x-a)/(b-a))); return t*t*(3-2*t); };
  const mix = (a,b,t) => a + (b-a)*t;
  let W = 0, H = 0, dpr = 1;
  function size(){ dpr = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = W*dpr; cv.height = H*dpr; }
  addEventListener('resize', size);

  const story = document.getElementById('recorrido');
  const q = s => story.querySelector(s);
  const intro = q('.intro'), agency = q('.agency'), agFrame = q('.agency .frame'), pay = q('.pay'), track = q('.track');
  const phrases = [...story.querySelectorAll('.phrase')], prog = q('.progress'), bars = [...story.querySelectorAll('.progress b')];
  const status = document.getElementById('pay-status');
  let pS = 0, last = performance.now(), spin = -60;
  const earth = q('.earth'); let earthPaused = false;
  const payFrame = q('.pay-frame'); let lastQKey = '';
  // mueve un punto (fx, fy en fracción del lienzo) hacia el centro de pantalla mientras escala
  // lleva un punto del lienzo (en px del lienzo) al centro de la pantalla mientras escala y gira
  const focus = (el, s, pt, k, rot=0, extra='') => {
    const w = el.offsetWidth, h = el.offsetHeight, par = el.parentElement;
    const dx = pt[0] - w/2, dy = pt[1] - h/2, r = rot*Math.PI/180;
    const rx = dx*Math.cos(r) - dy*Math.sin(r), ry = dx*Math.sin(r) + dy*Math.cos(r);
    // el centro del lienzo no siempre coincide con el de la pantalla (en móvil está más arriba)
    const ex = par.clientWidth/2 - el.offsetLeft, ey = par.clientHeight/2 - el.offsetTop;
    el.style.transform = `translate(${(-s*rx + ex)*k}px, ${(-s*ry + ey)*k}px) scale(${s}) rotate(${rot}deg) ${extra}`;
  };
  // centro, tamaño y giro del QR dentro de su foto (sale de la misma proyección que pega la pantalla)
  const qrGeom = id => {
    const svg = document.getElementById(id), box = svg.parentElement, m = box.closest('.mapped');
    if (!m || !m._map) return null;
    const cs = getComputedStyle(box), pl = parseFloat(cs.paddingLeft), pt = parseFloat(cs.paddingTop);
    let x = pl, y = pt, n = box;
    while (n && n !== m){ x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    const sz = box.clientWidth - 2*pl;
    const c = [[x,y],[x+sz,y],[x+sz,y+sz],[x,y+sz]].map(([px,py]) => m._map(px,py));
    const cx = c.reduce((t,p)=>t+p[0],0)/4, cy = c.reduce((t,p)=>t+p[1],0)/4;
    const side = (Math.hypot(c[1][0]-c[0][0], c[1][1]-c[0][1]) + Math.hypot(c[2][0]-c[1][0], c[2][1]-c[1][1]) + Math.hypot(c[3][0]-c[2][0], c[3][1]-c[2][1]) + Math.hypot(c[0][0]-c[3][0], c[0][1]-c[3][1]))/4;
    const ang = Math.atan2(c[1][1]-c[0][1], c[1][0]-c[0][0])*180/Math.PI;
    return { pt:[cx,cy], side, ang };
  };

  function frame(now){
    requestAnimationFrame(frame);
    if (!document.getElementById('v-inicio').classList.contains('active')) return;
    // si la portada estuvo oculta, las pantallas sobre las fotos se ubican al volver a mostrarse
    const qKey = agFrame.offsetWidth + 'x' + agFrame.offsetHeight + ':' + payFrame.offsetWidth + 'x' + payFrame.offsetHeight;
    if (qKey !== lastQKey){ lastQKey = qKey; placeQuads(); }
    if (cv.clientWidth !== W || cv.clientHeight !== H) size();
    const dt = Math.min(.05, (now - last)/1000); last = now;
    const r = story.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
    pS += (p - pS) * Math.min(1, dt*9);           // suavizado: avanza y retrocede con el scroll
    const P = pS;

    // ---- globo: gira siempre; al bajar se orienta a Perú y hace un zoom rápido
    spin -= dt * 7;
    const b = ss(.02, .13, P);
    const target = -75;
    const diff = ((target - spin) % 360 + 540) % 360 - 180;
    const lon0 = (spin + diff*b) * D, lat0 = mix(18, -12.5, b) * D;
    const z = Math.pow(ss(.09, .21, P), 2.2);
    const R0 = Math.min(W*.44, H*.33);
    const R = R0 * (1 + z*16);
    const cx = W/2, cy = mix(H*.56, H/2, b) + R*0*z;
    const gAlpha = 1 - ss(.17, .23, P);
    // ---- la Tierra en video: zoom rápido hacia Perú
    if (earth){
      const ez = Math.pow(ss(.06, .21, P), 2.4);
      const es = 1 + ez*13;
      const ew = earth.offsetWidth, eh = earth.offsetHeight;
      // Perú (37.3 %, 46.5 %) se lleva hacia el centro mientras crece
      const tx = -(.373 - .5)*ew*es*ss(.04,.2,P), ty = -(.465 - .5)*eh*es*ss(.04,.2,P) - (innerHeight*.06)*ss(.02,.12,P);
      earth.style.transform = `translate(${tx}px, ${ty}px) scale(${es})`;
      earth.style.opacity = gAlpha;
      earth.style.filter = ez > .02 ? `blur(${(ez*4).toFixed(1)}px)` : 'none';
      if (gAlpha <= 0 && !earthPaused){ window.__earth?.pause(); earthPaused = true; }
      if (gAlpha > 0 && earthPaused){ window.__earth?.play(); earthPaused = false; }
    }
    cv.style.opacity = gAlpha;
    if (gAlpha > 0 && !earth){
      ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H);
      const sl0 = Math.sin(lat0), cl0 = Math.cos(lat0);
      // océano y atmósfera
      const halo = ctx.createRadialGradient(cx,cy,R*.9,cx,cy,R*1.18);
      halo.addColorStop(0,'rgba(110,175,255,.28)'); halo.addColorStop(1,'rgba(110,175,255,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx,cy,R*1.18,0,7); ctx.fill();
      const sea = ctx.createRadialGradient(cx-R*.35,cy-R*.4,R*.1,cx,cy,R);
      sea.addColorStop(0,'#13335a'); sea.addColorStop(.6,'#071630'); sea.addColorStop(1,'#030914');
      ctx.fillStyle = sea; ctx.beginPath(); ctx.arc(cx,cy,R,0,7); ctx.fill();
      const dot = Math.max(1.7, R/190) * (1 + z*.4);
      for (let i = 0; i < pts.length; i++){
        const la = pts[i][0], dl = pts[i][1] - lon0;
        const cla = Math.cos(la), sla = Math.sin(la), cd = Math.cos(dl);
        const zz = sl0*sla + cl0*cla*cd; if (zz <= 0) continue;
        const x = cx + R*cla*Math.sin(dl), y = cy - R*(cl0*sla - sl0*cla*cd);
        if (x < -4 || x > W+4 || y < -4 || y > H+4) continue;
        const light = .25 + .75*zz;
        ctx.fillStyle = `rgba(${185+60*light|0},${215+25*light|0},255,${(.35+.65*light).toFixed(2)})`;
        ctx.fillRect(x - dot/2, y - dot/2, dot, dot);
      }
      // borde iluminado y amanecer
      ctx.strokeStyle = 'rgba(190,225,255,.55)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx,cy,R,0,7); ctx.stroke();
      const dawn = ctx.createRadialGradient(cx+R*.55,cy-R*.75,0,cx+R*.55,cy-R*.75,R*.7);
      dawn.addColorStop(0,'rgba(255,214,160,.22)'); dawn.addColorStop(1,'rgba(255,214,160,0)');
      ctx.fillStyle = dawn; ctx.beginPath(); ctx.arc(cx,cy,R,0,7); ctx.fill();
      // agencias de NetPack
      const glow = .6 + .4*Math.sin(now/500);
      CITIES.forEach(([la,lo,n]) => {
        const dl = lo - lon0, cla = Math.cos(la), sla = Math.sin(la), cd = Math.cos(dl);
        if (sl0*sla + cl0*cla*cd <= 0) return;
        const x = cx + R*cla*Math.sin(dl), y = cy - R*(cl0*sla - sl0*cla*cd);
        ctx.fillStyle = `rgba(242,182,90,${.25*glow})`; ctx.beginPath(); ctx.arc(x,y,dot*4,0,7); ctx.fill();
        ctx.fillStyle = '#ffd79a'; ctx.beginPath(); ctx.arc(x,y,dot*1.2,0,7); ctx.fill();
        if (b > .9 && z < .5){ ctx.fillStyle = 'rgba(244,241,234,.85)'; ctx.font = '500 12px Poppins, sans-serif'; ctx.fillText(n, x+8, y-6); }
      });
    }

    // ---- portada se desvanece al empezar a bajar
    const iA = 1 - ss(.015, .07, P);
    intro.style.opacity = iA; intro.style.transform = `translateY(${-30*(1-iA)}px)`;
    intro.style.visibility = iA < .02 ? 'hidden' : 'visible';

    // ---- 1 · zoom rápido a la agencia; 2 · zoom al cliente y su celular
    const aIn = ss(.17, .25, P), aOut = ss(.47, .515, P);
    agency.style.opacity = aIn * (1 - aOut);
    // entra rápido; luego el zoom se va directo al QR que muestra el que atiende
    const gA = qrGeom('qr-stand'), gP = qrGeom('qr-story');
    const S = Math.min(innerWidth, innerHeight) * .62;          // tamaño del QR en pantalla en el empalme
    const qz = Math.pow(ss(.36, .47, P), 1.7);
    const kb = (1 + .02*Math.sin(now/3200)) * (1 - qz) + qz;
    if (gA){
      const sA = S / gA.side;
      const aScale = mix(2.2, 1, ss(.17, .27, P)) * mix(1, sA, qz) * kb;
      focus(agFrame, aScale, gA.pt, ss(.3, .47, P), -gA.ang*qz, `translateX(${.5*Math.sin(now/4100)*(1-qz)}%)`);
    }

    // el mismo QR ahora está en el celular, del mismo tamaño y en el mismo sitio; luego nos alejamos
    const pIn = ss(.465, .51, P);
    pay.style.opacity = pIn;
    if (gP){
      const sP = S / gP.side, pz = ss(.52, .64, P), e = Math.pow(pz, .8);
      focus(payFrame, mix(sP, 1, e), gP.pt, 1 - pz, -gP.ang*(1 - pz));
    }
    status.classList.toggle('ok', P > .66);
    status.textContent = P > .66 ? 'Pago verificado ✓' : 'Esperando confirmación…';

    // ---- 3 · movimiento hacia la derecha: aparecen los datos protegidos
    const h = ss(.76, .88, P);
    track.style.transform = `translateX(${-50*h}%)`;

    // ---- frases a los lados
    phrases.forEach(el => {
      const a = +el.dataset.in, o = +el.dataset.out;
      const v = ss(a, a+.04, P) * (1 - ss(o-.04, o, P));
      const dir = el.classList.contains('left') ? -1 : 1;
      el.style.opacity = v;
      el.style.transform = `translate(${dir*40*(1-v)}px, ${innerWidth <= 760 ? '0px' : '-50%'})`;
    });
    prog.style.opacity = ss(.2, .26, P);
    bars[0].style.transform = `scaleX(${ss(.2,.46,P)})`;
    bars[1].style.transform = `scaleX(${ss(.48,.76,P)})`;
    bars[2].style.transform = `scaleX(${ss(.78,.98,P)})`;
  }
  size(); requestAnimationFrame(frame);
})();
tileWidths();
addEventListener('hashchange', () => requestAnimationFrame(tileWidths));

// "Desliza": baja una pantalla (antes era un onclick en línea, que la CSP bloquea)
document.querySelector('.scroll-cue')?.addEventListener('click', e => { e.preventDefault(); scrollBy({ top: innerHeight, behavior: 'smooth' }); });
