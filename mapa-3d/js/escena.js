// SARISA · Maqueta 3D del conjunto (estilo "vista de dron" tipo ARTIS)
// Unidades en metros. X = este, Z = sur (hacia la cámara inicial), Y = arriba.
// Cada edificio es un Group con userData.key; los cortes muestran la capa de aislante (amarillo).
import * as THREE from 'three';
import { mergeGeometries } from '../lib/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from '../lib/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../lib/jsm/libs/meshopt_decoder.module.js';

// ---------- Paleta (alineada al Design System SARISA) ----------
const C = {
  metal: '#c3cad1', metalDark: '#9aa5ae', wall: '#eceff2', skin: '#f5f8fb', inner: '#e3ebf2',
  foam: '#f4cf5e', foamSoft: '#f6e3a1', foamCut: '#e8b93c',
  concrete: '#cfd2d3', plaza: '#d9d9d6', sand: '#d8b986', wood: '#c4935a', box: '#c99a63',
  navy: '#004499', steel: '#cfd6dc', glass: '#3d5468', stone: '#b9ad9c', stucco: '#e9e3d8',
  grass: '#7fa35a', trunk: '#6b5442', red: '#d23b2f', hiVis: '#f28a1f', hiVis2: '#e6e23a',
};
const mats = {};
const M = (key, opts = {}) => (mats[key + JSON.stringify(opts)] ??= new THREE.MeshStandardMaterial({ color: C[key] ?? key, roughness: 0.85, metalness: 0, ...opts }));

// ---------- Helpers ----------
function box(parent, w, h, d, mat, x, y, z, { ry = 0, rx = 0, rz = 0, cast = true } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = cast; m.receiveShadow = true;
  parent.add(m); return m;
}
function cyl(parent, r, h, mat, x, y, z, { seg = 24, rx = 0, rz = 0, ry = 0, open = false, ts = 0, tl = Math.PI * 2, r2 } = {}) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2 ?? r, r, h, seg, 1, open, ts, tl), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
/** Muro en capas a lo largo de X (en z fijo). layers: [[grosor, mat], ...] de afuera hacia adentro; inward = +1/-1 en Z. */
function wallX(g, x0, x1, z, y0, h, layers, inward) {
  let off = 0;
  for (const [t, mat] of layers) { box(g, x1 - x0, h, t, mat, (x0 + x1) / 2, y0 + h / 2, z + inward * (off + t / 2)); off += t; }
}
function wallZ(g, z0, z1, x, y0, h, layers, inward) {
  let off = 0;
  for (const [t, mat] of layers) { box(g, t, h, z1 - z0, mat, x + inward * (off + t / 2), y0 + h / 2, (z0 + z1) / 2); off += t; }
}
/** Techo a dos aguas con cumbrera a lo largo de Z. side: -1 (lado -x) o +1 (lado +x). layers de afuera hacia adentro. */
function roofSlope(g, side, halfSpan, rise, yEave, z0, z1, layers, over = 0.6) {
  const a = Math.atan2(rise, halfSpan), len = Math.hypot(halfSpan, rise) + over;
  const n = new THREE.Vector3(side * Math.sin(a), Math.cos(a), 0); // normal exterior
  const center = new THREE.Vector3(side * halfSpan / 2, yEave + rise / 2, (z0 + z1) / 2);
  let off = 0;
  for (const [t, mat] of layers) {
    const p = center.clone().addScaledVector(n, -(off + t / 2));
    box(g, len, t, z1 - z0, mat, p.x, p.y, p.z, { rz: -side * a });
    off += t;
  }
}

/** Grano fino sobre el terreno: la textura de concreto (mosaico de 3 m) multiplica el color y aporta relieve. */
function groundDetail(mat, size) {
  const L = new THREE.TextureLoader(), rep = size / 3;
  const det = L.load('modelos/texturas/concreto_color.webp'), nrm = L.load('modelos/texturas/concreto_normal.webp');
  for (const t of [det, nrm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; }
  nrm.colorSpace = THREE.NoColorSpace;
  mat.normalMap = nrm; mat.normalScale.set(0.6, 0.6);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: det };
    sh.uniforms.detailRep = { value: rep };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D detailMap; uniform float detailRep;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(vec3(1.), texture2D(detailMap, vMapUv * detailRep).rgb * 1.08, .85);');
  };
}

// ---------- Terreno pintado (como la ortofoto de ARTIS, pero generado) ----------
function groundTexture() {
  const S = 2048, W = 420, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d'), k = S / W, P = (m) => (m + W / 2) * k; // metro → px (centro 0,0)
  x.fillStyle = '#86a85e'; x.fillRect(0, 0, S, S);
  const rnd = mulberry(3);
  for (let i = 0; i < 2600; i++) { // variación del pasto
    const r = 4 + rnd() * 26;
    x.fillStyle = `hsla(${78 + rnd() * 26},${28 + rnd() * 18}%,${36 + rnd() * 14}%,.18)`;
    x.beginPath(); x.arc(rnd() * S, rnd() * S, r, 0, 7); x.fill();
  }
  // Pasto seco hacia el fondo (como el render)
  const grd = x.createLinearGradient(0, 0, 0, P(-60)); grd.addColorStop(0, 'rgba(190,170,110,.75)'); grd.addColorStop(1, 'rgba(190,170,110,0)');
  x.fillStyle = grd; x.fillRect(0, 0, S, P(-60));
  const rect = (x0, z0, x1, z1, c) => { x.fillStyle = c; x.fillRect(P(x0), P(z0), (x1 - x0) * k, (z1 - z0) * k); };
  const line = (pts, w, c) => { x.strokeStyle = c; x.lineWidth = w * k; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(P(a), P(b)) : x.moveTo(P(a), P(b))); x.stroke(); };
  // Carretera y acceso
  rect(-210, -76, 210, -64, '#8d8f8f'); line([[-210, -70], [210, -70]], 0.3, '#e9e4c9');
  rect(-48, -64, -36, -44, '#9a9c9b');
  // Estacionamiento
  rect(-58, -46, -14, -20, '#9c9e9d');
  for (let i = 0; i < 9; i++) line([[-56 + i * 4.8, -44], [-56 + i * 4.8, -38]], 0.18, '#f0f0ea'), line([[-56 + i * 4.8, -28], [-56 + i * 4.8, -22]], 0.18, '#f0f0ea');
  // Plaza de concreto entre edificios y banquetas
  x.fillStyle = C.plaza; x.beginPath();
  [[-24, -30], [22, -30], [28, -16], [52, -2], [52, 32], [20, 34], [-6, 30], [-20, 30], [-22, -4]].forEach(([a, b], i) => i ? x.lineTo(P(a), P(b)) : x.moveTo(P(a), P(b)));
  x.closePath(); x.fill();
  rect(30, -50, 62, -22, C.plaza);           // patio de la casa
  rect(-26, -64, 20, -30, '#c4c6c5');         // patio de tanques
  for (const pts of [[[-10, 30], [-14, 60], [-22, 110]], [[10, 32], [12, 70], [16, 110]], [[40, 34], [52, 70], [60, 110]]]) {
    line(pts, 3.4, '#a9aaa6'); line(pts, 2.6, '#cfcfca');
  }
  // Sombras de contacto suaves pintadas (refuerzan el look horneado)
  x.filter = 'blur(10px)'; x.fillStyle = 'rgba(30,45,30,.35)';
  [[-48, -20, 24, 60], [-14, -28, 34, 28], [22, 6, 28, 22], [-26, -62, 46, 18], [36, -44, 18, 14]].forEach(([a, b, w, h]) => x.fillRect(P(a), P(b), w * k, h * k));
  x.filter = 'none';
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { tex: t, size: W };
}

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- Edificios (modelados en Blender: blender/construir_sarisa.py → modelos/*.glb) ----------
THREE.Cache.enabled = true; // los edificios comparten texturas: así cada archivo se descarga una sola vez
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const KEYS = ['granja', 'nave', 'cuarto-frio', 'tanques', 'casa'];

const texCache = new Map();            // texturas compartidas entre edificios: una sola copia en la GPU
const aoLoader = new THREE.TextureLoader();
let maxAniso = 8;

/** Carga modelos/<clave>.gltf. Su geometría viene en .bin.gz (herramientas/comprimir_modelos.py): se descomprime
 *  aquí, así pesa ~1/3 aunque el hosting no comprima .bin, y se arma un GLB en memoria para el GLTFLoader. */
async function loadModel(k) {
  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r; });
  const j = await (await get(`modelos/${k}.gltf`)).json();
  let bin = new Uint8Array(await (await get('modelos/' + j.buffers[0].uri)).arrayBuffer());
  if (bin[0] === 0x1f && bin[1] === 0x8b) // si el servidor ya lo descomprimió, no viene la firma gzip
    bin = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  delete j.buffers[0].uri;
  const js = new TextEncoder().encode(JSON.stringify(j));
  const jl = (js.length + 3) & ~3, bl = (bin.length + 3) & ~3;
  const out = new Uint8Array(28 + jl + bl), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);       // cabecera "glTF" v2
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); out.fill(0x20, 20, 20 + jl); out.set(js, 20); // bloque JSON
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004E4942, true); out.set(bin, 28 + jl);          // bloque BIN
  return gltf.parseAsync(out.buffer, 'modelos/');
}

/** Carga un edificio. Su posición en el sitio viene del empty "edificio_<clave>" de Blender. */
async function loadBuilding(k) {
  const [g, ao] = await Promise.all([
    loadModel(k),
    aoLoader.loadAsync(`modelos/texturas/ao_${k}.webp`).catch(() => null),
  ]);
  if (ao) { ao.flipY = false; ao.channel = 1; ao.colorSpace = THREE.NoColorSpace; } // oclusión horneada sobre la UV 'luz' (TEXCOORD_1)
  const root = g.scene.getObjectByName('edificio_' + k) ?? g.scene;
  root.userData.hs = [];
  const remove = [];
  root.traverse((o) => {
    const m = /^hs_([a-z]+)/.exec(o.name);
    if (m && o !== root) { root.userData.hs.push([o.position.x, o.position.y, o.position.z, m[1]]); remove.push(o); }
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const mat = o.material;
    for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
      const t = mat[slot];
      if (!t) continue;
      const key = (t.name || t.source?.uuid) + slot;
      if (texCache.has(key)) { if (texCache.get(key) !== t) { mat[slot] = texCache.get(key); t.dispose(); } }
      else { t.anisotropy = maxAniso; texCache.set(key, t); }
    }
    if (ao && o.geometry.attributes.uv1) { mat.aoMap = ao; mat.aoMapIntensity = 1; }
    mat.needsUpdate = true;
  });
  remove.forEach((o) => o.removeFromParent());
  return root;
}

/** Pollos: el prototipo modelado en Blender se instancia sobre la cama de la granja. */
function chickens(root) {
  const proto = root.getObjectByName('proto_pollo');
  if (!proto) return null;
  proto.removeFromParent();
  proto.position.set(0, 0, 0); proto.rotation.set(0, 0, 0);
  proto.updateMatrixWorld(true);
  const parts = [];
  proto.traverse((o) => { if (o.isMesh) parts.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: o.material }); });
  const n = 520, rnd = mulberry(11), base = [];
  for (let i = 0; i < n; i++) base.push([-6.8 + rnd() * 13.6, 3 + rnd() * 23, rnd() * 6.28, 0.9 + rnd() * 0.25]);
  const meshes = parts.map(({ geo, mat }) => { const im = new THREE.InstancedMesh(geo, mat, n); im.receiveShadow = true; root.add(im); return im; });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const set = (i, t) => {
    const [x, z, r, s] = base[i];
    const peck = t ? Math.max(0, Math.sin(t * 5 + i * 1.7)) : 0;
    m4.compose(p.set(x, 0.4, z), q.setFromEuler(e.set(peck * 0.5, r, 0)), sc.set(s, s, s));
    for (const im of meshes) im.setMatrixAt(i, m4);
  };
  for (let i = 0; i < n; i++) set(i, 0);
  return (t) => { for (let i = 0; i < n; i += 2) set(i, t); for (const im of meshes) im.instanceMatrix.needsUpdate = true; };
}

// ---------- Vegetación, montañas, vida ----------
function lumpy(geo, amt) {
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + Math.sin(v.x * 5.1) * Math.cos(v.y * 4.3) * Math.sin(v.z * 3.7) * amt); p.setXYZ(i, v.x, v.y, v.z); }
  geo.computeVertexNormals(); return geo;
}
const blocked = [[-62, -32, -10, 42], [-16, -30, 24, 6], [20, 2, 52, 32], [-28, -66, 22, -26], [30, -52, 62, -20], [-60, -48, -12, -18], [-215, -80, 215, -60],
  [-24, 28, 0, 130], [6, 30, 20, 130], [36, 32, 64, 130], [-24, -30, 52, 34]];
const free = (x, z) => !blocked.some(([a, b, c, d]) => x > a && x < c && z > b && z < d);

function vegetation(scene) {
  const rnd = mulberry(21), trees = [];
  while (trees.length < 170) {
    const x = -190 + rnd() * 380, z = -150 + rnd() * 290;
    if (free(x, z)) trees.push([x, z, 5 + rnd() * 6]);
  }
  const crowns = new THREE.InstancedMesh(lumpy(new THREE.IcosahedronGeometry(1, 2), 0.16), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), trees.length);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.26, 1, 6).translate(0, 0.5, 0), M('trunk'), trees.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  trees.forEach(([x, z, h], i) => {
    const r = h * (0.35 + rnd() * 0.12);
    m4.compose(new THREE.Vector3(x, h - r * 0.8, z), q.setFromEuler(new THREE.Euler(0, rnd() * 6, 0)), new THREE.Vector3(r, r * 0.9, r)); crowns.setMatrixAt(i, m4);
    crowns.setColorAt(i, c.setHSL(0.22 + rnd() * 0.06, 0.38 + rnd() * 0.15, 0.27 + rnd() * 0.1, THREE.SRGBColorSpace));
    m4.compose(new THREE.Vector3(x, 0, z), q.identity(), new THREE.Vector3(r * 0.9, h - r, r * 0.9)); trunks.setMatrixAt(i, m4);
  });
  for (const m of [crowns, trunks]) { m.castShadow = true; m.receiveShadow = true; scene.add(m); }
  // Arbustos
  const bushes = []; while (bushes.length < 160) { const x = -120 + rnd() * 240, z = -90 + rnd() * 200; if (free(x, z)) bushes.push([x, z]); }
  const bm = new THREE.InstancedMesh(lumpy(new THREE.IcosahedronGeometry(1, 1), 0.2), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), bushes.length);
  bushes.forEach(([x, z], i) => { const s = 0.8 + rnd() * 1.1; m4.compose(new THREE.Vector3(x, s * 0.4, z), q, new THREE.Vector3(s * 1.3, s * 0.8, s * 1.3)); bm.setMatrixAt(i, m4); bm.setColorAt(i, c.setHSL(0.24 + rnd() * 0.05, 0.4, 0.3 + rnd() * 0.08, THREE.SRGBColorSpace)); });
  bm.castShadow = true; scene.add(bm);
}

function mountains(scene) {
  const rnd = mulberry(8), group = new THREE.Group();
  const low = new THREE.Color('#7d8f55'), mid = new THREE.Color('#9b7a5c'), top = new THREE.Color('#6f5a5e');
  for (let i = 0; i < 26; i++) {
    const ang = Math.PI * (1.08 + rnd() * 0.84) + (i % 2 ? 0 : 0); // arco detrás (norte) y laterales
    const d = 320 + rnd() * 170, rad = 70 + rnd() * 90, h = 55 + rnd() * 85;
    const geo = new THREE.ConeGeometry(rad, h, 9, 4); geo.translate(0, h / 2, 0);
    const p = geo.attributes.position, colors = [];
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k), f = y / h;
      if (f > 0.02 && f < 0.98) { p.setX(k, p.getX(k) * (0.8 + rnd() * 0.4)); p.setZ(k, p.getZ(k) * (0.8 + rnd() * 0.4)); p.setY(k, y + (rnd() - 0.5) * 8); }
      const col = f < 0.35 ? low.clone().lerp(mid, f / 0.35) : mid.clone().lerp(top, (f - 0.35) / 0.65);
      colors.push(col.r, col.g, col.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
    m.position.set(Math.cos(ang) * d, -4, Math.sin(ang) * d * 0.75 - 40); m.rotation.y = rnd() * 6;
    group.add(m);
  }
  scene.add(group);
}

// ---------- Personas y vehículos (modelados en código) ----------
// Lo que se mueve no proyecta sombra: el mapa de sombras se calcula una sola vez.
const shade = (g, cast) => g.traverse((o) => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = true; } });
function part(parent, geo, mat, x, y, z, { s, rx = 0, ry = 0, rz = 0 } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); if (s) m.scale.set(...s);
  parent.add(m); return m;
}

/** Trabajador: modelo "Young Man" convertido a glTF articulado (torso, piernas y brazos con su pivote en cadera y hombro).
 *  Las copias comparten la geometría; solo cambian los colores de camisa y pantalón. */
const LOOK = { Body_Skin: '#f0c4a2', Hair_1: '#9c4a26', Hair_2: '#b5582c', Black: '#2a1d18', 'Shores.002': '#e0662e', Shores_Edge: '#f2efe9' };
const SHIRTS = ['#e2572e', '#2f5d8c', '#e2572e', '#4f7a4a', '#e2572e', '#6b7680'], PANTS = ['#7d6656', '#3a4656', '#7d6656', '#5c5448'];
function worker(proto, i) {
  const g = proto.clone(true);
  const col = { ...LOOK, Shirt_2: SHIRTS[i % SHIRTS.length], Pants: PANTS[i % PANTS.length] };
  g.traverse((o) => { if (o.isMesh) o.material = M(col[o.material.name] ?? '#cccccc', { roughness: 0.7 }); });
  shade(g, false);
  const n = (k) => g.getObjectByName(k);
  return { g, legs: [n('pierna_L'), n('pierna_R')], arms: [n('brazo_L'), n('brazo_R')] };
}

/** Rueda con llanta, rin y rayos (para que se note el giro). El eje va en Z. */
function wheel(parent, r, w, x, z) {
  const g = new THREE.Group(); g.position.set(x, r, z); g.userData.dynamic = true;
  part(g, new THREE.CylinderGeometry(r, r, w, 22).rotateX(Math.PI / 2), M('#1d1f22', { roughness: 0.95 }), 0, 0, 0);
  part(g, new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.02, 16).rotateX(Math.PI / 2), M('#c9ced3', { metalness: 0.8, roughness: 0.3 }), 0, 0, 0);
  const spokes = [];
  for (let i = 0; i < 5; i++) spokes.push(new THREE.BoxGeometry(r * 0.12, r * 0.42, w + 0.04).translate(0, r * 0.3, 0).rotateZ(i * Math.PI * 0.4));
  spokes.push(new THREE.CylinderGeometry(r * 0.2, r * 0.2, w + 0.06, 10).rotateX(Math.PI / 2));
  part(g, mergeGeometries(spokes.map((s) => s.toNonIndexed()), false), M('#59636d', { metalness: 0.6, roughness: 0.4 }), 0, 0, 0);
  parent.add(g); return g;
}

/** Camión de caja (frente hacia +X): cabina con parabrisas, parrilla, faros, espejos, tanque, escape y caja con herrajes.
 *  reefer: agrega el equipo de refrigeración al frente de la caja. */
function truckModel({ cab = '#eef1f4', reefer = false, cast = false } = {}) {
  const g = new THREE.Group();
  const white = M('#f6f7f5', { roughness: 0.5 }), alu = M('#b9c0c6', { metalness: 0.7, roughness: 0.35 }), dark = M('#2b3036', { roughness: 0.7 });
  const glass = M('#1b2834', { roughness: 0.08, metalness: 0.6 }), paint = M(cab, { roughness: 0.35, metalness: 0.3 });
  const light = M('#fff6d8', { emissive: '#fff2c4', emissiveIntensity: 0.6, roughness: 0.2 }), red = M('#c0262d', { emissive: '#5a0d10', roughness: 0.3 });
  const amber = M('#f29a1f', { roughness: 0.3 }), stripe = M('navy', { roughness: 0.4 });
  box(g, 7.6, 0.22, 0.9, dark, -0.1, 0.78, 0);                                        // chasis
  // Caja
  box(g, 5.5, 2.45, 2.5, white, -1.2, 2.225, 0);
  for (const z of [-1.25, 1.25]) {
    box(g, 5.52, 0.08, 0.06, alu, -1.2, 1.0, z); box(g, 5.52, 0.08, 0.06, alu, -1.2, 3.45, z);
    for (const x of [-3.95, 1.55]) box(g, 0.08, 2.5, 0.08, alu, x, 2.225, z);
    box(g, 4.9, 0.22, 0.02, stripe, -1.2, 1.45, z * 1.01);                               // franja lateral
    for (const x of [-3.5, -1.2, 1.1]) box(g, 0.12, 0.06, 0.02, amber, x, 1.12, z * 1.01);  // plafones laterales
  }
  box(g, 0.03, 2.3, 0.03, dark, -3.97, 2.2, 0);                                       // puertas traseras
  for (const z of [-0.55, 0.55]) box(g, 0.05, 2.3, 0.05, alu, -3.99, 2.2, z);         // barras de cierre
  box(g, 0.15, 0.18, 2.3, dark, -3.95, 0.85, 0);                                      // defensa trasera
  for (const z of [-1, 1]) { box(g, 0.05, 0.14, 0.22, red, -4.0, 0.9, z); box(g, 0.03, 0.45, 0.5, dark, -3.25, 0.55, z); }
  if (reefer) {                                                                        // equipo de refrigeración
    box(g, 0.33, 0.95, 1.9, white, 1.735, 2.85, 0);
    box(g, 0.02, 0.6, 1.4, dark, 1.91, 2.85, 0);
    for (const y of [2.65, 2.8, 2.95, 3.1]) box(g, 0.03, 0.03, 1.4, alu, 1.92, y, 0);
  }
  // Cabina
  box(g, 1.9, 1.35, 2.4, paint, 2.95, 1.5, 0);
  box(g, 1.55, 1.0, 2.36, paint, 2.75, 2.65, 0);
  box(g, 0.9, 0.35, 2.2, paint, 2.45, 3.3, 0, { rz: 0.28 });                          // deflector de aire
  box(g, 0.05, 0.82, 2.1, glass, 3.56, 2.62, 0, { rz: 0.1 });                          // parabrisas
  for (const z of [-1.19, 1.19]) {
    box(g, 0.95, 0.6, 0.02, glass, 2.95, 2.68, z);                                     // ventanas
    box(g, 0.02, 1.35, 0.01, dark, 2.15, 1.85, z * 1.01);                              // junta de puerta
    box(g, 0.18, 0.04, 0.03, alu, 2.4, 2.0, z * 1.01);                                 // manija
    box(g, 0.04, 0.04, 0.3, dark, 3.4, 2.55, z * 1.1);                                 // brazo del espejo
    box(g, 0.06, 0.4, 0.14, dark, 3.4, 2.45, z * 1.25);                                // espejo
  }
  box(g, 0.04, 0.7, 1.5, dark, 3.91, 1.4, 0);                                         // parrilla
  for (const y of [1.2, 1.35, 1.5, 1.65]) box(g, 0.05, 0.04, 1.5, alu, 3.92, y, 0);
  for (const z of [-0.92, 0.92]) box(g, 0.05, 0.2, 0.36, light, 3.92, 1.25, z);       // faros
  box(g, 0.3, 0.32, 2.45, dark, 4.0, 0.8, 0);                                         // defensa
  part(g, new THREE.CylinderGeometry(0.28, 0.28, 1.0, 16).rotateZ(Math.PI / 2), alu, 1.15, 0.72, 0.95);  // tanque
  box(g, 0.7, 0.5, 0.4, dark, 1.15, 0.72, -0.95);                                     // baterías
  part(g, new THREE.CylinderGeometry(0.07, 0.07, 1.6, 10), alu, 2.05, 2.5, -1.12);    // escape
  const wheels = [wheel(g, 0.5, 0.32, 3.0, -1.05), wheel(g, 0.5, 0.32, 3.0, 1.05), wheel(g, 0.5, 0.55, -2.5, -0.98), wheel(g, 0.5, 0.55, -2.5, 0.98)];
  shade(g, cast); mergeStatic(g);
  return { g, wheels, r: 0.5 };
}

/** Sedán (frente hacia +X): carrocería con perfil, cabina de vidrio con pilares, faros, calaveras, espejos y salpicaderas. */
function carModel(color) {
  const g = new THREE.Group();
  const paint = M(color, { roughness: 0.3, metalness: 0.45 }), glass = M('#1b2834', { roughness: 0.08, metalness: 0.6 });
  const dark = M('#24282d', { roughness: 0.7 }), alu = M('#b9c0c6', { metalness: 0.7, roughness: 0.35 });
  const light = M('#fff6d8', { emissive: '#fff2c4', emissiveIntensity: 0.6, roughness: 0.2 }), red = M('#c0262d', { emissive: '#5a0d10', roughness: 0.3 });
  const shape = (pts) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); return s; };
  const body = new THREE.ExtrudeGeometry(shape([[-2.2, 0.32], [2.15, 0.32], [2.25, 0.55], [2.2, 0.76], [0.85, 0.95], [-1.5, 1.0], [-2.22, 0.94], [-2.3, 0.5]]),
    { depth: 1.66, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelOffset: -0.05, bevelSegments: 3, curveSegments: 4 }).translate(0, 0, -0.83);
  part(g, body, paint, 0, 0, 0);
  const cabin = new THREE.ExtrudeGeometry(shape([[0.85, 0.95], [0.05, 1.38], [-0.95, 1.38], [-1.5, 0.99]]), { depth: 1.6, bevelEnabled: false }).translate(0, 0, -0.8);
  part(g, cabin, glass, 0, 0, 0);
  box(g, 1.1, 0.05, 1.66, paint, -0.45, 1.395, 0);                                     // techo
  box(g, 0.08, 0.43, 1.62, paint, -0.45, 1.165, 0);                                    // poste central
  for (const z of [-0.8, 0.8]) {
    box(g, 0.91, 0.06, 0.06, paint, 0.45, 1.165, z, { rz: Math.atan2(0.43, -0.8) });   // poste A
    box(g, 0.68, 0.06, 0.12, paint, -1.225, 1.185, z, { rz: Math.atan2(-0.39, -0.55) }); // poste C
    box(g, 0.12, 0.09, 0.12, paint, 0.75, 1.02, z * 1.19);                             // espejo
    for (const x of [0.8, -0.45, -1.45]) box(g, 0.015, 0.5, 0.01, dark, x, 0.7, z * 1.13); // juntas de puertas
    for (const x of [0.0, -1.0]) box(g, 0.14, 0.035, 0.02, alu, x, 0.85, z * 1.13);   // manijas
    for (const x of [1.35, -1.4]) part(g, new THREE.CircleGeometry(0.4, 18, 0, Math.PI), dark, x, 0.33, z * 1.133, { ry: z < 0 ? Math.PI : 0 }); // salpicaderas
    box(g, 0.05, 0.1, 0.35, light, 2.23, 0.7, z * 0.75);                               // faros
    box(g, 0.05, 0.1, 0.4, red, -2.3, 0.78, z * 0.75);                                 // calaveras
  }
  box(g, 0.04, 0.12, 0.7, dark, 2.26, 0.55, 0);                                       // parrilla
  box(g, 0.12, 0.16, 1.7, dark, 2.22, 0.38, 0); box(g, 0.12, 0.16, 1.7, dark, -2.26, 0.38, 0); // defensas
  const wheels = [];
  for (const x of [1.35, -1.4]) for (const z of [-0.82, 0.82]) wheels.push(wheel(g, 0.33, 0.24, x, z));
  shade(g, false); mergeStatic(g);
  return { g, wheels, r: 0.33 };
}

function life(scene, ticks, proto) {
  // Trabajadores con chaleco caminando por la plaza
  const ws = [];
  const path = [[-8, 22], [12, 8], [24, 0], [14, -4], [-6, 4], [-14, 18]];
  const rnd = mulberry(40);
  for (let i = 0; i < 6; i++) {
    const w = worker(proto, i); w.g.name = 'trabajador'; w.g.scale.setScalar(0.95 + rnd() * 0.1);
    scene.add(w.g); ws.push({ ...w, t: i / 6, sp: 0.012 + rnd() * 0.006, ph: rnd() * 6 });
  }
  // Camión en la carretera y un auto en sentido contrario
  const truck = truckModel(); truck.g.name = 'camion'; scene.add(truck.g);
  const car = carModel('#b3192c'); car.g.name = 'auto'; scene.add(car.g);
  const spin = (v, d) => { for (const w of v.wheels) w.rotation.z = -d / v.r; };
  ticks.push((t, dt) => {
    for (const w of ws) {
      w.t = (w.t + w.sp * dt) % 1;
      const f = w.t * path.length, i = Math.floor(f), a = path[i], b = path[(i + 1) % path.length], k = f - i;
      const ph = t * 5.5 + w.ph, s = Math.sin(ph);
      w.g.position.set(a[0] + (b[0] - a[0]) * k, Math.abs(Math.cos(ph)) * 0.035, a[1] + (b[1] - a[1]) * k);
      w.g.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
      w.legs[0].rotation.x = s * 0.45; w.legs[1].rotation.x = -s * 0.45;
      w.arms[0].rotation.x = -s * 0.35; w.arms[1].rotation.x = s * 0.35;
    }
    truck.g.position.set(((t * 9) % 440) - 220, 0, -67.5); spin(truck, t * 9);
    car.g.position.set(220 - ((t * 13 + 150) % 440), 0, -72.5); car.g.rotation.y = Math.PI; spin(car, t * 13);
  });
}

/** Fusiona la geometría estática de un grupo por material: cientos de mallas → pocas draw calls. */
function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), byMat = new Map(), remove = [];
  group.traverse((o) => {
    if (o === group) return;
    let p = o, dyn = false; while (p && p !== group) { if (p.userData.dynamic) dyn = true; p = p.parent; }
    if (dyn || !o.isMesh || o.isInstancedMesh) return;
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal'].includes(k)) geo.deleteAttribute(k);
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const key = o.material.uuid + (o.castShadow ? 's' : '');
    if (!byMat.has(key)) byMat.set(key, { mat: o.material, cast: o.castShadow, geos: [] });
    byMat.get(key).geos.push(geo); remove.push(o);
  });
  for (const o of remove) o.parent.remove(o);
  for (const { mat, cast, geos } of byMat.values()) {
    const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
    m.castShadow = cast; m.receiveShadow = true; group.add(m);
  }
}

/** Mapa de entorno: cielo degradado + sol, prefiltrado (PMREM). Da reflejos al metal y luz de cielo coherente;
 *  la oclusión horneada en Blender (occlusionTexture) la atenúa en esquinas y cavidades. */
function skyEnvironment(renderer, sunDir) {
  const s = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { sun: { value: sunDir.clone().normalize() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 sun; varying vec3 vD;
      void main(){
        float h = vD.y;
        vec3 top = vec3(.30,.45,.78), hor = vec3(.86,.86,.84), gnd = vec3(.46,.42,.33);
        vec3 c = h > 0. ? mix(hor, top, pow(h, .55)) : mix(hor * .8, gnd, pow(-h, .35));
        float d = max(dot(vD, sun), 0.);
        c += vec3(1., .9, .75) * (pow(d, 600.) * 60. + pow(d, 12.) * .35);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), mat));
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose(); mat.dispose();
  return tex;
}

// ---------- Ensamble ----------
export async function buildWorld(scene, onProgress = () => {}, renderer = null) {
  const ticks = [];
  // Cielo con degradado (como el render original)
  const sky = document.createElement('canvas'); sky.width = 4; sky.height = 256;
  const sg = sky.getContext('2d').createLinearGradient(0, 0, 0, 256);
  sg.addColorStop(0, '#5f8fd0'); sg.addColorStop(0.55, '#a9c6ea'); sg.addColorStop(1, '#e6eef5');
  const sx = sky.getContext('2d'); sx.fillStyle = sg; sx.fillRect(0, 0, 4, 256);
  const skyTex = new THREE.CanvasTexture(sky); skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTex;
  scene.fog = new THREE.Fog('#d9e4ee', 340, 820);

  scene.add(new THREE.HemisphereLight('#e6f0ff', '#6f7f4f', renderer ? 0.28 : 1.15));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(-110, 150, 95); sun.target.position.set(0, 0, -10);
  sun.castShadow = true;
  const sc = sun.shadow.camera; sc.left = -110; sc.right = 110; sc.top = 100; sc.bottom = -100; sc.near = 20; sc.far = 450;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  if (renderer) maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (renderer) { scene.environment = skyEnvironment(renderer, sun.position.clone().sub(sun.target.position)); scene.environmentIntensity = 0.62; }

  const { tex, size } = groundTexture();
  const groundMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
  groundDetail(groundMat, size);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), groundMat);
  ground.receiveShadow = true; scene.add(ground);
  const far = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#9aa56b', roughness: 1 }));
  far.position.y = -0.05; scene.add(far);

  // Barda perimetral
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 2, 0.15).translate(0, 1, 0), M('metalDark'), 120), m4 = new THREE.Matrix4();
  for (let i = 0; i < 120; i++) posts.setMatrixAt(i, m4.makeTranslation(-180 + i * 3, 0, -60));
  scene.add(posts);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(360, 1.8), M('#b8c0c6', { transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
  mesh.position.set(-0.5, 1.05, -60); scene.add(mesh);

  const man = loadModel('trabajador'); // personaje de los trabajadores
  let done = 0;
  const roots = await Promise.all(KEYS.map((k) => loadBuilding(k).then((r) => (onProgress(++done / KEYS.length), r))));
  const buildings = {};
  KEYS.forEach((k, i) => { const g = roots[i]; g.userData.key = k; scene.add(g); buildings[k] = g; });
  const pollos = chickens(buildings.granja); if (pollos) ticks.push(pollos);
  const fork = buildings.nave.getObjectByName('anim_montacargas');
  if (fork) { const z0 = fork.position.z; ticks.push((t) => { fork.position.set(-8 + Math.sin(t * 0.45) * 6, fork.position.y, z0); fork.rotation.y = Math.cos(t * 0.45) >= 0 ? 0 : Math.PI; }); }
  // Camión refrigerado estacionado junto a la nave
  const reefer = truckModel({ cab: 'navy', reefer: true, cast: true }).g;
  reefer.name = 'camion_refrigerado'; reefer.position.set(-12, 0, 8); reefer.rotation.y = 0.5; scene.add(reefer);
  // Postes de luz
  const props = new THREE.Group(); scene.add(props);
  for (const [x, z] of [[-18, 28], [20, 30], [52, 30], [-20, -18]]) { cyl(props, 0.12, 7, M('metalDark'), x, 3.5, z, { seg: 6 }); box(props, 1.2, 0.2, 0.4, M('metalDark'), x + 0.5, 7, z); }
  mergeStatic(props);

  vegetation(scene);
  mountains(scene);
  life(scene, ticks, (await man).scene.getObjectByName('trabajador'));
  return { buildings, ticks, sun };
}
