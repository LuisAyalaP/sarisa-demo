// SARISA · Mapa interactivo 3D — cámara, vuelos, hotspots anclados en 3D y tarjeta de producto
import * as THREE from 'three';
import { MapControls } from '../lib/jsm/controls/MapControls.js';
import { buildWorld } from './escena.js';

// ---------- Contenido (igual que la versión con imágenes) ----------
const P = {
  eco: { n: 'Eco Therm espreado', img: 'p-eco-therm.webp', d: 'Espuma de poliuretano de celda cerrada que se aplica por espreado sobre techos, muros y lámina.', li: ['Densidad 32 y Closed Cell 2.0 · 2.5 · 3.0 lb/ft³', 'Capa continua, sin juntas'], u: 'Sarisa-Producto-Eco-Therm-RH.dc.html', x: ['¿Lo aplicamos nosotros?', 'Sarisa-Servicio-RH.dc.html'] },
  open: { n: 'Eco Therm Open Cell', img: 'p-open-cell.webp', d: 'Espuma semirrígida de celda abierta para muros interiores y plafones.', li: ['Densidad 0.5 lb/ft³', 'Aislamiento interior'], u: 'Sarisa-Producto-Open-Cell-RH.dc.html' },
  iny: { n: 'Eco Therm Inyectado', img: 'p-inyectado.webp', d: 'Núcleo aislante para puertas, paneles y cajas de refrigeración.', li: ['Sistema de dos componentes', 'Se inyecta y expande dentro de la cavidad'], u: 'Sarisa-Producto-Eco-Therm-Inyectado-RH.dc.html' },
  tablet: { n: 'Tablet Therm', img: 'p-tablet-therm.webp', d: 'Placas rígidas de PUR/PIR con retardante al fuego para muros, techos y cámaras.', li: ['Formatos 1.22 × 2.44 m y 1.00 × 0.50 m', 'Espesor a pedido'], u: 'Sarisa-Producto-Tablet-Therm-RH-ys8e.dc.html', x: ['¿Otra medida? Cotiza a medida', 'Sarisa-Producto-Especial-Tablet-Therm-RH.dc.html'] },
  pipe: { n: 'Pipe Therm', img: 'p-pipe-therm.webp', d: 'Medias cañas de poliuretano para aislar tuberías.', li: ['Tramos de 1 m, todos los diámetros', 'Espesor a pedido', 'Fabricado con Eco Therm Vaciado'], u: 'Sarisa-Producto-Pipe-Therm-RH.dc.html', x: ['¿Otra medida? Cotiza a medida', 'Sarisa-Producto-Especial-Pipe-Therm-RH.dc.html'] },
  block: { n: 'Block Curvo', img: 'p-block-curvo.webp', d: 'Block rígido cortado al radio de tanques, ductos y equipos.', li: ['Radio, espesor y densidad a medida', 'Fabricado con Eco Therm Vaciado'], u: 'Sarisa-Producto-Block-Curvo-RH.dc.html' },
};
// Vistas de cámara por edificio: distancia, azimut (0 = desde el sur), inclinación (0 = cenital)
const S = {
  granja: { n: 'Granja avícola', pin: 7, view: [54, 38, 52], focus: [0, 0, 13] },
  nave: { n: 'Nave industrial', pin: 12, view: [60, 15, 50], focus: [-6, 0, 4] },
  'cuarto-frio': { n: 'Cuarto frío', pin: 9, view: [48, 28, 48] },
  tanques: { n: 'Tuberías y tanques', pin: 24, view: [72, 6, 56] },
  casa: { n: 'Residencial', pin: 10, view: [40, 32, 50] },
};
const OVERVIEW = { target: new THREE.Vector3(4, 0, -10), view: [205, 14, 54] };
const ORDER = Object.keys(P);
const BASE = 'https://luisayalap.github.io/sarisa-demo/';
const PLUS = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const ARR = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>';
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOBILE = matchMedia('(pointer: coarse)').matches || innerWidth < 700;

const $ = (i) => document.getElementById(i);
const stage = $('stage'), inner = $('inner'), card = $('card'), hsLayer = $('hs');

// ---------- Render ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // escena estática: la sombra se calcula una vez (como hornearla)
renderer.domElement.setAttribute('aria-hidden', 'true');
inner.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 16 / 9, 1, 3000);
const { buildings, ticks, sun } = await buildWorld(scene, (f) => stage.style.setProperty('--load', f), renderer);
sun.shadow.mapSize.set(MOBILE ? 2048 : 4096, MOBILE ? 2048 : 4096);
renderer.shadowMap.needsUpdate = true;

const controls = new MapControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.screenSpacePanning = false;
controls.minDistance = 30; controls.maxDistance = 520;
controls.minPolarAngle = THREE.MathUtils.degToRad(18);
controls.maxPolarAngle = THREE.MathUtils.degToRad(66);
controls.addEventListener('change', () => { // límite de paneo
  const t = controls.target, cx = THREE.MathUtils.clamp(t.x, -90, 90), cz = THREE.MathUtils.clamp(t.z, -80, 70);
  if (cx !== t.x || cz !== t.z) { const d = new THREE.Vector3(cx - t.x, 0, cz - t.z); t.add(d); camera.position.add(d); }
});
controls.addEventListener('start', () => { flight = null; stage.classList.add('dragging'); });
controls.addEventListener('end', () => stage.classList.remove('dragging'));

// Centro de cada edificio (para vuelos y pines)
const center = {};
for (const [k, g] of Object.entries(buildings)) {
  const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3());
  center[k] = new THREE.Vector3(c.x, 0, c.z);
}
// Punto al que mira la cámara al entrar (por defecto el centro; algunos edificios enfocan su corte)
const focus = (k) => (S[k].focus ? buildings[k].localToWorld(new THREE.Vector3(...S[k].focus)) : center[k].clone()).setY(2);

// ---------- Vuelos de cámara ----------
let flight = null;
// En pantallas verticales (celular) la cámara se aleja para que el edificio quepa a lo ancho
const fit = (d) => d * THREE.MathUtils.clamp(1.1 / camera.aspect, 1, 1.7);
function place(target, [dist, az, pol]) {
  dist = fit(dist);
  camera.position.copy(target).add(new THREE.Vector3().setFromSphericalCoords(dist, THREE.MathUtils.degToRad(pol), THREE.MathUtils.degToRad(az)));
  controls.target.copy(target); controls.update();
}
function flyTo(target, [dist, az, pol], dur = 1.6) {
  dist = fit(dist);
  const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  const to = new THREE.Spherical(dist, THREE.MathUtils.degToRad(pol), THREE.MathUtils.degToRad(az));
  while (to.theta - from.theta > Math.PI) to.theta -= Math.PI * 2;
  while (from.theta - to.theta > Math.PI) to.theta += Math.PI * 2;
  stage.classList.add('busy');
  return new Promise((done) => { flight = { from, to, a: controls.target.clone(), b: target.clone(), t: 0, dur: RM ? 0.01 : dur, done }; });
}

// ---------- Hotspots (botones HTML proyectados) ----------
const spots = [];
function hs(pos, lab, onClick, kind, owner) {
  const b = document.createElement('button');
  b.className = 'hs off'; b.innerHTML = PLUS + '<span></span>'; // nace oculto: updateSpots muestra solo los que tocan
  b.querySelector('span').textContent = lab; b.setAttribute('aria-label', lab);
  b.onclick = (e) => { e.stopPropagation(); onClick(); };
  hsLayer.append(b);
  spots.push({ el: b, pos, kind, owner });
}
for (const [k, g] of Object.entries(buildings)) {
  hs(center[k].clone().setY(S[k].pin), S[k].n, () => go(k), 'building', k);
  g.updateMatrixWorld(true);
  for (const [x, y, z, p] of g.userData.hs) hs(g.localToWorld(new THREE.Vector3(x, y, z)), P[p].n, () => show(p), 'product', k);
}
const v = new THREE.Vector3();
function updateSpots() {
  const w = inner.clientWidth, h = inner.clientHeight;
  for (const s of spots) {
    const visible = s.kind === 'building' ? cur === null : cur === s.owner;
    v.copy(s.pos).project(camera);
    const onScreen = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
    s.el.classList.toggle('off', !(visible && onScreen));
    if (!onScreen) continue;
    const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
    s.el.style.transform = `translate(${x}px,${y}px)`;
    s.el.classList.toggle('l', x > w * 0.68);
  }
}

// ---------- Navegación ----------
let cur = null;
function go(k) {
  if (cur === k) return;
  cur = k; card.classList.remove('on');
  $('bar').hidden = false; $('ttl').textContent = S[k].n;
  history.replaceState(null, '', '#' + k);
  flyTo(focus(k), S[k].view).then(() => stage.classList.remove('busy'));
}
function home() {
  if (!cur) return;
  cur = null; card.classList.remove('on'); $('bar').hidden = true;
  history.replaceState(null, '', location.pathname + location.search);
  flyTo(OVERVIEW.target, OVERVIEW.view, 1.4).then(() => stage.classList.remove('busy'));
}
function show(p) {
  const d = P[p];
  card.innerHTML = `<div class="ph"><img alt=""></div><div class="bd"><div class="top"><b></b><button class="x" aria-label="Cerrar"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><h2></h2><p></p><ul></ul><div class="btns"><a class="cta y" target="_blank" rel="noopener"><span>Solicitar cotización</span><span>${ARR}</span></a><a class="cta g" target="_blank" rel="noopener"><span>Ver producto</span><span>${ARR}</span></a></div></div>`;
  const q = (x) => card.querySelector(x);
  q('img').src = 'img/' + d.img; q('img').alt = d.n; q('.top b').textContent = String(ORDER.indexOf(p) + 1).padStart(2, '0');
  q('h2').textContent = d.n; q('p').textContent = d.d;
  d.li.forEach((t) => { const li = document.createElement('li'); li.textContent = t; q('ul').append(li); });
  const [c, vv] = card.querySelectorAll('.cta'); c.href = BASE + 'Sarisa-Cotizacion-RH.dc.html'; vv.href = BASE + d.u;
  if (d.x) { const a = document.createElement('a'); a.className = 'more'; a.textContent = d.x[0]; a.href = BASE + d.x[1]; a.target = '_blank'; a.rel = 'noopener'; q('.btns').append(a); }
  q('.x').onclick = () => card.classList.remove('on'); card.classList.add('on');
}
$('back').onclick = home;
addEventListener('keydown', (e) => { if (e.key === 'Escape') card.classList.contains('on') ? card.classList.remove('on') : home(); });

// Clic directo sobre un edificio (sin arrastrar) también entra
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(Object.values(buildings), true)[0];
  if (!hit) return;
  let o = hit.object; while (o && !o.userData.key) o = o.parent;
  if (o) go(o.userData.key);
});

// ---------- Loop ----------
function resize() {
  const w = inner.clientWidth, h = inner.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(inner); resize();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const raw = clock.getDelta(), dt = Math.min(raw, 0.05), t = clock.elapsedTime;
  if (flight) {
    const f = flight; f.t = Math.min(1, f.t + Math.min(raw, 0.25) / f.dur); // tiempo real: en equipos lentos no se alarga
    const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
    const lift = Math.sin(Math.PI * e) * 0.22 * Math.max(f.from.radius, f.to.radius);
    const s = new THREE.Spherical(THREE.MathUtils.lerp(f.from.radius, f.to.radius, e) + lift, THREE.MathUtils.lerp(f.from.phi, f.to.phi, e), THREE.MathUtils.lerp(f.from.theta, f.to.theta, e));
    controls.target.lerpVectors(f.a, f.b, e);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(s));
    if (f.t >= 1) { flight = null; f.done(); }
  }
  controls.update();
  for (const fn of ticks) fn(t, dt);
  updateSpots();
  renderer.render(scene, camera);
});

// ---------- Arranque ----------
place(OVERVIEW.target, OVERVIEW.view);
stage.classList.add('ready');
const h0 = location.hash.slice(1); if (S[h0]) setTimeout(() => go(h0), 300);
window.__sarisa = { scene, camera, controls, go, home, show }; // depuración
