// Mapa del Perú central (assets/peru-centro.svg) con carreteras, agencias y vehículos.

// Trazos de carretera entre agencias, en el sentido de la clave. Se usan al revés si hace falta.
const ROADS = {
  '3-2': 'M309 196 C312 202 320 220 327 232 C333 245 341 255 350 270 C359 285 369 304 380 321 C391 338 405 354 418 372 C432 391 456 412 462 430 C467 448 452 472 450 480',
  '2-1': 'M450 480 C458 478 482 474 500 471 C518 469 541 466 557 465 C572 463 578 467 592 461 C606 455 624 439 642 430 C660 421 677 414 700 406 C723 399 766 389 779 386',
  '1-4': 'M779 386 C779 380 780 359 775 348 C770 338 762 334 752 324 C741 315 730 299 713 290 C697 282 666 283 652 273 C637 264 631 246 625 234 C619 222 617 205 615 199',
  '4-3': 'M615 199 C607 191 586 166 567 150 C548 135 519 111 500 106 C481 101 465 110 452 120 C438 129 434 151 420 161 C406 170 385 172 367 178 C348 183 319 193 309 196',
};

// Invierte un trazo "M x y C ..." de curvas cúbicas.
function reversePath(d) {
  const nums = d.replace(/[MC]/g, ' ').trim().split(/\s+/).map(Number);
  const pts = [];
  for (let i = 0; i < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  pts.reverse();
  let out = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i += 3) out += ` C${pts[i].join(' ')} ${pts[i + 1].join(' ')} ${pts[i + 2].join(' ')}`;
  return out;
}

export function road(a, b) {
  if (ROADS[`${a.id}-${b.id}`]) return ROADS[`${a.id}-${b.id}`];
  if (ROADS[`${b.id}-${a.id}`]) return reversePath(ROADS[`${b.id}-${a.id}`]);
  return `M${a.x} ${a.y} L${b.x} ${b.y}`;
}

export const allRoads = () => Object.values(ROADS);

// Coordenadas geográficas ↔ coordenadas del mapa (equirectangular, el mismo encuadre que peru-centro.svg).
export const geoToMap = (lat, lon) => ({ x: Math.round((lon + 78.9) / 6 * 1000), y: Math.round((-10.9 - lat) / 3.5 * 598) });
export const mapToGeo = (x, y) => ({ lat: +(-10.9 - y * 3.5 / 598).toFixed(4), lon: +(x * 6 / 1000 - 78.9).toFixed(4) });

// Etiqueta a la izquierda o a la derecha según la posición en el mapa, para no salirse.
export const side = x => x < 500 ? { dx: -20, anchor: 'end' } : { dx: 20, anchor: 'start' };
