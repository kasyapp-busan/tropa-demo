// Voxel Mount Everest seen from the Khumbu side: Everest pyramid, Lhotse, the Nuptse ridge, the Western Cwm and
// the Khumbu glacier, built from a procedural heightmap → voxel shell → greedy mesh (one draw call).
// Used twice: the living wardrobe backdrop (drifting clouds, falling snow, summit plume) and the progress map
// (the South Col route with camps and flags). Pure three.js, no assets.
import * as THREE from '../vendor/three.module.min.js';
import { buildVoxelGeometry } from './voxel.js';

export const MAP_W = 72, MAP_D = 56, MAP_H = 34; // voxels across, deep, tall

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const smooth = (x, y) => { // value noise
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(px - ax - vx * t, pz - az - vz * t);
}

// u: 0 (west/left) → 1 (east/right); v: 0 (far, Tibet side) → 1 (near, Khumbu valley). Returns 0..1 height.
export function heightAt(u, v) {
  // faceted pyramids: diamond distance gives the sharp ridges Everest is known for
  const pyramid = (cu, cv, H, r, sq = 1.15, p = 1.05) => { const d = (Math.abs(u - cu) + Math.abs(v - cv) * sq) / r; return d >= 1 ? 0 : H * Math.pow(1 - d, p); };
  let h = 0;
  h = Math.max(h, pyramid(0.52, 0.36, 1.0, 0.42));            // Everest
  h = Math.max(h, pyramid(0.79, 0.47, 0.88, 0.36));           // Lhotse
  h = Math.max(h, pyramid(0.28, 0.30, 0.6, 0.32));            // West Shoulder
  h = Math.max(h, pyramid(0.44, 0.12, 0.6, 0.22));            // Changtse (behind)
  h = Math.max(h, pyramid(0.97, 0.62, 0.6, 0.3));             // Lhotse Shar side
  const nup = segDist(u, v, 0.14, 0.66, 0.50, 0.70);          // Nuptse ridge (in front)
  h = Math.max(h, nup < 0.13 ? 0.66 * Math.pow(1 - nup / 0.13, 1.1) * (0.85 + 0.15 * Math.sin(u * 40)) : 0);
  // Western Cwm: a glacier valley between Nuptse and Everest/Lhotse, rising towards the Lhotse Face
  const cwm = segDist(u, v, 0.30, 0.56, 0.74, 0.52);
  if (cwm < 0.09) { const floor = 0.20 + (u - 0.3) * 0.32; const k = cwm / 0.09; h = Math.min(h, floor + (h - floor) * k * k); }
  // Khumbu Icefall + glacier spilling towards the viewer
  const ice = segDist(u, v, 0.28, 0.98, 0.33, 0.60);
  if (ice < 0.08) { const floor = 0.06 + Math.max(0, 0.86 - v) * 0.55; const k = ice / 0.08; h = Math.min(h, floor + (h - floor) * k * k); }
  h += (smooth(u * 18, v * 18) - 0.5) * 0.035 + (smooth(u * 50, v * 50) - 0.5) * 0.012;
  return Math.max(0.04, Math.min(1, h));
}

// the South Col route by altitude (u, v on the map)
export const ROUTE = [
  { alt: 5364, u: 0.29, v: 0.95, name: 'Базовый лагерь' },
  { alt: 5700, u: 0.31, v: 0.80 },
  { alt: 6065, u: 0.34, v: 0.60, name: 'Лагерь I', camp: true },
  { alt: 6400, u: 0.55, v: 0.55, name: 'Лагерь II', camp: true },
  { alt: 6650, u: 0.68, v: 0.53 },
  { alt: 7162, u: 0.73, v: 0.47, name: 'Лагерь III', camp: true },
  { alt: 7500, u: 0.69, v: 0.43 },
  { alt: 7950, u: 0.655, v: 0.415, name: 'Южное седло', camp: true },
  { alt: 8400, u: 0.585, v: 0.385 },
  { alt: 8750, u: 0.535, v: 0.37 },
  { alt: 8848, u: 0.52, v: 0.36, name: 'Вершина' },
];
export function routeUV(alt) {
  const a = Math.max(ROUTE[0].alt, Math.min(8848, alt));
  for (let i = 1; i < ROUTE.length; i++) {
    const p = ROUTE[i - 1], q = ROUTE[i];
    if (a <= q.alt) { const t = (a - p.alt) / (q.alt - p.alt); return [p.u + (q.u - p.u) * t, p.v + (q.v - p.v) * t]; }
  }
  return [ROUTE[ROUTE.length - 1].u, ROUTE[ROUTE.length - 1].v];
}

const C = {
  snow: ['#FFFFFF', '#F4F7FB', '#EAF0F8'], snowShade: '#DCE5F1',
  rock: ['#6F7C98', '#647190', '#5A6786', '#7A859E'], rockDark: '#4E5A78',
  yellow: ['#C8A866', '#BC9C5C'], ice: ['#CFE3F3', '#BFD8EE', '#DDEBF6'], moraine: ['#9C948C', '#8C8279', '#ABA39A'],
};

let _massif = null;
// One shared massif geometry (built once, ~10–20k voxels in the shell). World size: MAP_W × MAP_H × MAP_D units.
export function massifGeometry() {
  if (_massif) return _massif;
  const H = new Int16Array(MAP_W * MAP_D);
  for (let z = 0; z < MAP_D; z++) for (let x = 0; x < MAP_W; x++) H[x + z * MAP_W] = Math.max(1, Math.round(heightAt(x / (MAP_W - 1), z / (MAP_D - 1)) * MAP_H));
  const hAt = (x, z) => (x < 0 || z < 0 || x >= MAP_W || z >= MAP_D) ? 0 : H[x + z * MAP_W];
  const grid = new Map();
  for (let z = 0; z < MAP_D; z++) for (let x = 0; x < MAP_W; x++) {
    const eu = (x / (MAP_W - 1) - 0.52) / 0.56, ev = (z / (MAP_D - 1) - 0.52) / 0.56;
    if (eu * eu + ev * ev > 1 + (smooth(x * 0.3, z * 0.3) - 0.5) * 0.25) { H[x + z * MAP_W] = 0; }
  }
  for (let z = 0; z < MAP_D; z++) for (let x = 0; x < MAP_W; x++) {
    const h = hAt(x, z);
    if (!h) continue;
    const minN = Math.min(hAt(x - 1, z), hAt(x + 1, z), hAt(x, z - 1), hAt(x, z + 1));
    const slope = h - minN;
    const u = x / (MAP_W - 1), v = z / (MAP_D - 1);
    const onIce = segDist(u, v, 0.28, 0.98, 0.33, 0.60) < 0.06 || segDist(u, v, 0.30, 0.56, 0.74, 0.52) < 0.05;
    for (let y = Math.max(0, Math.min(minN, h - 1)); y < h; y++) {
      const top = y === h - 1, yn = y / MAP_H, r = hash(x * 3 + y, z * 7 - y), patch = smooth(x * 0.22 + y * 0.1, z * 0.22);
      let hex;
      if (yn < 0.1 && !onIce) hex = C.moraine[Math.floor(r * 3)];
      else if (onIce && yn < 0.4) hex = top ? C.ice[Math.floor(r * 3)] : C.ice[1];
      else if (!top && yn > 0.70 && yn < 0.75 && u > 0.38 && u < 0.72) hex = C.yellow[r < 0.5 ? 0 : 1]; // the Yellow Band
      else if (top && (slope <= 2 || (slope === 3 && patch > 0.45) || yn > 0.93)) hex = patch < 0.3 ? C.snowShade : C.snow[r < 0.5 ? 0 : 1];
      else if (!top && y >= h - 3 && patch > 0.5) hex = C.snow[2];
      else hex = patch < 0.25 ? C.rockDark : C.rock[r < 0.5 ? 1 : 2];
      grid.set(`${x},${y},${z}`, { x, y, z, hex });
    }
  }
  const g = buildVoxelGeometry(grid, 1); // centred in x/z, base at y = 0
  g.userData.shared = true;
  _massif = g;
  return g;
}
// local position (in massif units, origin = centre of base) of a map point, on the surface
export function surfacePoint(u, v, lift = 0.6) {
  const h = Math.round(heightAt(u, v) * MAP_H);
  return new THREE.Vector3(u * (MAP_W - 1) - (MAP_W - 1) / 2, h + lift, v * (MAP_D - 1) - (MAP_D - 1) / 2);
}

const massifMat = new THREE.MeshLambertMaterial({ vertexColors: true });

// ---------- dynamic decorations ----------
function makeClouds(count, area, yRange, rng = Math.random) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const per = 9, mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.92 }), count * per);
  const clouds = [];
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const c = { x: (rng() - 0.5) * area.w, y: yRange[0] + rng() * (yRange[1] - yRange[0]), z: area.z0 + rng() * area.d, speed: 0.6 + rng() * 0.9, parts: [] };
    for (let k = 0; k < per; k++) c.parts.push([(rng() - 0.5) * 9, (rng() - 0.3) * 2.2, (rng() - 0.5) * 4, 2 + rng() * 3.5]);
    clouds.push(c);
  }
  function update(dt) {
    let idx = 0;
    for (const c of clouds) {
      c.x += c.speed * dt; if (c.x > area.w / 2 + 8) c.x = -area.w / 2 - 8;
      for (const [px, py, pz, s] of c.parts) { m.makeScale(s, s * 0.6, s * 0.8); m.setPosition(c.x + px, c.y + py, c.z + pz); mesh.setMatrixAt(idx++, m); }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { mesh, update };
}

function makePlume(origin) {
  // spindrift streaming off the summit to the east (the famous Everest plume)
  const N = 220, geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 4), life = new Float32Array(N), vel = new Float32Array(N * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const mat = new THREE.PointsMaterial({ size: 4.5, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  const spawn = (i) => { pos[i * 3] = origin.x + Math.random(); pos[i * 3 + 1] = origin.y + Math.random() * 1.5; pos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 2; vel[i * 3] = 5 + Math.random() * 6; vel[i * 3 + 1] = 0.4 + Math.random() * 1.2; vel[i * 3 + 2] = (Math.random() - 0.5) * 1.5; life[i] = 0; };
  for (let i = 0; i < N; i++) { spawn(i); life[i] = Math.random() * 4; }
  function update(dt) {
    for (let i = 0; i < N; i++) {
      life[i] += dt; if (life[i] > 4) spawn(i);
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const a = Math.max(0, Math.min(1, life[i] * 2)) * Math.max(0, 1 - life[i] / 4) * 0.75;
      col[i * 4] = 1; col[i * 4 + 1] = 1; col[i * 4 + 2] = 1; col[i * 4 + 3] = a;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
  }
  return { pts, update };
}

function skyTexture(stops) {
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256;
  const cx = cv.getContext('2d'); const g = cx.createLinearGradient(0, 0, 0, 256);
  for (const [t, c] of stops) g.addColorStop(t, c);
  cx.fillStyle = g; cx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

function flagMesh(color, h = 4) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.3, h, 0.3), new THREE.MeshLambertMaterial({ color: '#5C4632' })); pole.position.y = h / 2;
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 0.15), new THREE.MeshLambertMaterial({ color })); cloth.position.set(1.25, h - 0.8, 0);
  g.add(pole, cloth); g.userData.cloth = cloth;
  return g;
}
function tentMesh() {
  const g = new THREE.Group();
  const a = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 1.2), new THREE.MeshLambertMaterial({ color: '#E8955F' })); a.position.y = 0.45;
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.4, 1.25), new THREE.MeshLambertMaterial({ color: '#F2B37E' })); b.position.y = 1.1;
  g.add(a, b); return g;
}

// ===================================================================================================
// Wardrobe backdrop: golden-hour Everest far behind a snowy ledge, clouds, plume, falling snow, prayer flags.
export function createEverestBackdrop() {
  const scene = new THREE.Scene();
  scene.background = skyTexture([[0, '#4E78B8'], [0.42, '#9DBBE3'], [0.7, '#F6D3D6'], [1, '#FCE6D2']]);
  scene.fog = new THREE.Fog('#F3D9DA', 160, 520);
  const hemi = new THREE.HemisphereLight('#F6EEF2', '#9AAACB', 1.9); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#FFE6CC', 2.3); sun.position.set(-40, 50, 30); scene.add(sun);
  // character key light + soft shadow on the ledge
  const key = new THREE.DirectionalLight('#FFFFFF', 1.2); key.position.set(-2, 5, 4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 15 }); key.shadow.bias = -0.0008;
  scene.add(key, key.target);

  const massif = new THREE.Mesh(massifGeometry(), massifMat);
  const S = 2.1; massif.scale.setScalar(S); massif.position.set(-14, -31, -200); scene.add(massif);
  const summit = surfacePoint(0.52, 0.36, 1).multiplyScalar(S).add(massif.position);
  const plume = makePlume(summit); scene.add(plume.pts);
  // a sea of clouds lapping the lower slopes + a few high clouds
  const low = makeClouds(14, { w: 300, z0: -175, d: 60 }, [-12, -4]); scene.add(low.mesh);
  const high = makeClouds(6, { w: 360, z0: -260, d: 40 }, [44, 56]); scene.add(high.mesh);
  const near = makeClouds(5, { w: 160, z0: -80, d: 20 }, [-9, -5]); scene.add(near.mesh);

  // the ledge she stands on
  const ledge = new THREE.Group();
  const snowMat = new THREE.MeshLambertMaterial({ color: '#FBFCFE' }), snowB = new THREE.MeshLambertMaterial({ color: '#E3EBF5' }), rockMat = new THREE.MeshLambertMaterial({ color: '#6F7C98' });
  const box = (w, h, d, x, y, z, m, shadow = true) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.receiveShadow = shadow; b.castShadow = !shadow ? false : true; ledge.add(b); return b; };
  box(4.2, 0.5, 3.0, 0, -0.25, 0.2, snowMat); box(3.4, 0.4, 2.4, -0.3, -0.7, 0.1, snowB); box(2.0, 0.9, 1.8, 0.9, -1.3, 0.1, rockMat);
  box(48, 2.4, 9, 0, -2.6, 5.0, snowMat); box(6, 1.2, 3, -4.5, -1.0, 3.4, snowB); box(5, 1.0, 3, 4.8, -1.2, 3.0, snowB); box(8, 1.6, 4, -10, -1.3, 2.4, snowB); box(9, 1.8, 4, 11, -1.4, 2.0, snowB); box(3, 1.3, 2.4, -7, -0.6, -0.4, rockMat); box(2.4, 1.0, 2, 7.5, -0.7, -0.6, rockMat);
  box(1.4, 1.1, 1.2, -2.6, -0.55, -1.2, rockMat); box(1.0, 0.3, 0.9, -2.6, 0.1, -1.2, snowMat);
  box(0.9, 0.25, 0.7, -1.1, 0.12, -0.6, snowB); box(0.5, 0.35, 0.5, 1.2, 0.17, -0.8, rockMat); box(0.35, 0.2, 0.35, 1.2, 0.45, -0.8, snowMat);
  for (const b of ledge.children) b.castShadow = false;
  scene.add(ledge);
  // prayer-flag string behind her
  const flags = [], colors = ['#5B8FD0', '#F4F1EA', '#D4574E', '#6BA368', '#E9C24F'];
  const string = new THREE.Group(); scene.add(string);
  // a prayer-flag string between two poles behind her, framing Everest (the classic photo)
  const cordMat = new THREE.MeshLambertMaterial({ color: '#8C6A4A' });
  for (const px of [-1.75, 1.75]) { const pole = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.2, 0.06), cordMat); pole.position.set(px, 1.05, -1.6); string.add(pole); }
  for (let i = 0; i <= 18; i++) {
    const t = i / 18, x = -1.75 + t * 3.5, y = 2.1 - Math.sin(t * Math.PI) * 0.32;
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.014, 0.014), cordMat); seg.position.set(x, y, -1.6); seg.rotation.z = Math.cos(t * Math.PI) * -0.28; string.add(seg);
    if (i > 0 && i < 18) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.19, 0.012), new THREE.MeshLambertMaterial({ color: colors[i % 5] })); f.position.set(x, y - 0.11, -1.6); f.userData.phase = i * 0.7; string.add(f); flags.push(f); }
  }

  // falling snow around the character
  const SN = 320, sg = new THREE.BufferGeometry(), sp = new Float32Array(SN * 3);
  for (let i = 0; i < SN; i++) { sp[i * 3] = (Math.random() - 0.5) * 14; sp[i * 3 + 1] = Math.random() * 8 - 2; sp[i * 3 + 2] = -6 + Math.random() * 9; }
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#FFFFFF', size: 0.07, transparent: true, opacity: 0.9, depthWrite: false }));
  scene.add(snow);

  // a shooting star now and then (Easter egg: catch it)
  const star = new THREE.Mesh(new THREE.BoxGeometry(5, 0.18, 0.18), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0, fog: false }));
  star.rotation.z = -0.35; scene.add(star);
  let starT = -6 - Math.random() * 6, starOn = false;
  const starState = { visible: false, pos: new THREE.Vector3() };

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
  let t = 0;
  function resize(w, h, sheetFrac = 0.46) {
    camera.aspect = w / h;
    // frame her in the free space above the bottom sheet: shift the view so the centre sits higher
    // the horizon sits at her chest, ~30% from the top on a phone: Everest rises above it, the ledge below
    const shift = Math.max(0, sheetFrac * 0.5 - 0.03);
    camera.setViewOffset(w, h, 0, h * shift, w, h);
    camera.fov = w / h > 1 ? 34 : 50;
    camera.updateProjectionMatrix();
  }
  function update(dt) {
    t += dt;
    camera.position.set(Math.sin(t * 0.07) * 0.3, 0.85 + Math.sin(t * 0.11) * 0.04, 6.8);
    camera.lookAt(camera.position.x * 0.5, 0.85, 0);
    low.update(dt); high.update(dt * 0.5); near.update(dt * 1.3); plume.update(dt);
    for (const f of flags) { f.rotation.x = Math.sin(t * 3.2 + f.userData.phase) * 0.35; f.rotation.y = Math.sin(t * 2.1 + f.userData.phase) * 0.25; }
    for (let i = 0; i < SN; i++) {
      sp[i * 3 + 1] -= dt * (0.45 + (i % 5) * 0.08); sp[i * 3] += dt * (0.35 + Math.sin(t + i) * 0.15);
      if (sp[i * 3 + 1] < -2) { sp[i * 3 + 1] = 6; sp[i * 3] = (Math.random() - 0.5) * 14; }
      if (sp[i * 3] > 7) sp[i * 3] = -7;
    }
    sg.attributes.position.needsUpdate = true;
    // shooting star across the upper sky
    starT += dt;
    if (!starOn && starT > 0) { starOn = true; starT = 0; star.userData.x0 = -60 + Math.random() * 40; star.userData.y0 = 44 + Math.random() * 8; }
    if (starOn) {
      const k = starT / 1.4;
      star.position.set(star.userData.x0 + k * 70, star.userData.y0 - k * 18, -270); star.scale.setScalar(2.4);
      star.material.opacity = Math.sin(Math.min(1, k) * Math.PI) * 0.95;
      starState.visible = k < 1 && star.material.opacity > 0.25; starState.pos.copy(star.position);
      if (k >= 1) { starOn = false; starT = -9 - Math.random() * 10; star.material.opacity = 0; starState.visible = false; }
    }
  }
  return { scene, camera, resize, update, starState, key };
}

// ===================================================================================================
// Progress map: the whole massif from the south-west with the route, camps and flags.
export function createRouteMap() {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#F6F1F0', '#9FB0CF', 2.0));
  const sun = new THREE.DirectionalLight('#FFF1E2', 2.0); sun.position.set(-30, 60, 40); scene.add(sun);
  const root = new THREE.Group(); scene.add(root);
  const massif = new THREE.Mesh(massifGeometry(), massifMat); root.add(massif);
  // route dots
  const DOTS = 90, dotGeo = new THREE.BoxGeometry(0.75, 0.75, 0.75);
  const dots = new THREE.InstancedMesh(dotGeo, new THREE.MeshBasicMaterial({ color: '#FFFFFF' }), DOTS);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  const dotAlt = [];
  for (let i = 0; i < DOTS; i++) {
    const alt = 5364 + (8848 - 5364) * (i / (DOTS - 1)); dotAlt.push(alt);
    const [u, v] = routeUV(alt); const p = surfacePoint(u, v, 0.7);
    m.makeTranslation(p.x, p.y, p.z); dots.setMatrixAt(i, m);
  }
  root.add(dots);
  for (const r of ROUTE) if (r.camp) { const tnt = tentMesh(); tnt.position.copy(surfacePoint(r.u, r.v, 0.1)); tnt.position.x += 1.2; root.add(tnt); }
  const markers = new Map();
  function setMarker(id, alt, color, h = 4.5) {
    let mk = markers.get(id);
    if (alt == null) { if (mk) mk.visible = false; return; }
    if (!mk) { mk = flagMesh(color, h); markers.set(id, mk); root.add(mk); }
    const [u, v] = routeUV(alt); mk.position.copy(surfacePoint(u, v, 0.2)); mk.visible = true;
  }
  // "you are here": a bobbing pink diamond
  const you = new THREE.Mesh(new THREE.OctahedronGeometry(1.5), new THREE.MeshLambertMaterial({ color: '#E8578A', emissive: '#7A1F3F' }));
  root.add(you); let youBase = new THREE.Vector3();
  function set({ run, best, kasym, expedition }) {
    for (let i = 0; i < DOTS; i++) dots.setColorAt(i, c.set(dotAlt[i] <= run ? '#E8578A' : dotAlt[i] <= best ? '#F2C872' : '#FFFFFF'));
    dots.instanceColor.needsUpdate = true;
    setMarker('best', best > 5364 ? best : null, '#C84664');
    setMarker('kasym', kasym, '#5B8FD0', 4);
    setMarker('exp', expedition, '#F2C872', 5);
    const [u, v] = routeUV(run); youBase = surfacePoint(u, v, 3.2); you.position.copy(youBase);
  }
  const camera = new THREE.PerspectiveCamera(30, 1.6, 1, 600);
  let t = 0;
  function update(dt) {
    t += dt;
    const a = -0.35 + Math.sin(t * 0.25) * 0.12;
    camera.position.set(Math.sin(a) * 88, 50, Math.cos(a) * 88);
    camera.lookAt(0, 12, 0);
    you.position.y = youBase.y + Math.sin(t * 3) * 0.6; you.rotation.y = t * 1.5;
    for (const mk of markers.values()) mk.userData.cloth.rotation.y = Math.sin(t * 3 + mk.position.x) * 0.3;
  }
  return { scene, camera, update, set };
}
