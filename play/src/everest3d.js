// Voxel Mount Everest & K2 massifs: procedural ridged-multifractal heightmaps → voxel shell → greedy mesh (one draw call).
// Used twice: the fast wardrobe backdrop and the museum-grade 260×200×124 progress diorama (with voxel clouds, fog, snow, plume, camps & route ribbon).
import * as THREE from '../vendor/three.module.min.js';
import { buildVoxelGeometry } from './voxel.js';

export const MAP_W = 104, MAP_D = 80, MAP_H = 48;         // fast wardrobe backdrop dims
export const HI_W = 260, HI_D = 200, HI_H = 124;          // ultra-high-res crisp voxel progress sculpture dims

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const smooth = (x, y) => { // value noise
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
// Ridged multifractal noise: carves razor-sharp Himalayan arêtes, couloirs & eroded gullies
function ridged(u, v, oct = 4) {
  let sum = 0, amp = 0.5, freq = 1, weight = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(smooth(u * freq + i * 17.3, v * freq + i * 31.7) * 2 - 1);
    n = n * n * weight;
    weight = Math.max(0.15, Math.min(1, n * 1.8));
    sum += n * amp;
    freq *= 2.15;
    amp *= 0.48;
  }
  return sum;
}
function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(px - ax - vx * t, pz - az - vz * t);
}

// u: 0 (west/left) → 1 (east/right); v: 0 (far, Tibet side) → 1 (near, Khumbu valley). Returns 0..1 height.
export function heightAt(u, v) {
  // Sharp three-faced Himalayan peaks with sculptural ridges
  const peak = (cu, cv, H, r, sq = 1.12, p = 1.12) => {
    const dx = u - cu, dz = (v - cv) * sq;
    // Blend diamond (L1) and Euclidean (L2) for crisp arêtes without artificial square corners
    const d1 = Math.abs(dx) + Math.abs(dz);
    const d2 = Math.hypot(dx, dz) * 1.28;
    const d = (d1 * 0.62 + d2 * 0.38) / r;
    return d >= 1 ? 0 : H * Math.pow(1 - d, p);
  };
  let h = 0;
  h = Math.max(h, peak(0.52, 0.36, 1.0, 0.45, 1.10, 1.12));    // Everest pyramid (8 848 m)
  h = Math.max(h, peak(0.80, 0.47, 0.89, 0.38, 1.14, 1.08));   // Lhotse (8 516 m)
  h = Math.max(h, peak(0.27, 0.31, 0.64, 0.33, 1.15, 1.06));   // West Shoulder
  h = Math.max(h, peak(0.44, 0.12, 0.65, 0.25, 1.15, 1.08));   // Changtse (North Peak)
  h = Math.max(h, peak(0.96, 0.61, 0.64, 0.32, 1.15, 1.08));   // Lhotse Shar
  // Southeast Ridge (Everest → South Summit → South Col)
  const seRidge = segDist(u, v, 0.52, 0.36, 0.66, 0.42);
  if (seRidge < 0.08) h = Math.max(h, (0.94 - (u - 0.52) * 1.8) * Math.pow(1 - seRidge / 0.08, 1.05));
  // South Col saddle connecting Everest & Lhotse
  const col = segDist(u, v, 0.63, 0.41, 0.77, 0.46);
  if (col < 0.095) h = Math.max(h, 0.69 * Math.pow(1 - col / 0.095, 0.95));
  // West Ridge spur curving off Everest
  const wRidge = segDist(u, v, 0.52, 0.36, 0.26, 0.31);
  if (wRidge < 0.07) h = Math.max(h, (0.88 - (0.52 - u) * 1.1) * Math.pow(1 - wRidge / 0.07, 1.1));
  // Nuptse dramatic serrated sawtooth wall in foreground
  const nup = segDist(u, v, 0.12, 0.66, 0.52, 0.70);
  if (nup < 0.135) {
    const teeth = 0.82 + 0.18 * Math.pow(Math.abs(Math.sin(u * 38 + 0.6)), 0.7);
    h = Math.max(h, 0.68 * Math.pow(1 - nup / 0.135, 1.12) * teeth);
  }
  // Gentle rolling glacial foothills & talus apron so the lower base sweeps organically out of the massif (no flat shelf)
  const apron = 0.035 + smooth(u * 5.2 + 1.3, v * 5.2 + 2.1) * 0.068 + smooth(u * 11.5, v * 11.5) * 0.028;
  h = Math.max(h, apron * (0.45 + 0.55 * Math.max(0, 1 - Math.hypot(u - 0.52, v - 0.52) * 1.15)));
  // Ridged alpine relief (stronger on mid/upper rock walls, softer in valleys)
  const relief = ridged(u * 7.5, v * 7.5, 4);
  const flutes = (ridged(u * 22, v * 22, 3) - 0.35) * 0.032;
  h += (relief - 0.32) * (0.045 + h * 0.095) + flutes * (0.3 + h);

  // Western Cwm: sunlit glacial amphitheatre carved between Nuptse & Everest/Lhotse
  const cwm = segDist(u, v, 0.30, 0.56, 0.74, 0.52);
  if (cwm < 0.095) { const floor = 0.19 + (u - 0.3) * 0.34; const k = cwm / 0.095; h = Math.min(h, floor + (h - floor) * k * k); }
  // Khumbu Icefall + Khumbu Glacier spilling toward the viewer, flanked by moraine ridges
  const ice = segDist(u, v, 0.27, 0.98, 0.33, 0.60);
  if (ice < 0.09) {
    const seracBump = (ridged(u * 36, v * 36, 2) - 0.3) * (v > 0.62 && v < 0.86 ? 0.042 : 0.014);
    const floor = 0.055 + Math.max(0, 0.86 - v) * 0.56 + seracBump;
    const k = ice / 0.09;
    h = Math.min(h, floor + (h - floor) * k * k);
  } else if (ice < 0.125 && v > 0.72) {
    h += 0.028 * (1 - (ice - 0.09) / 0.035); // raised lateral moraine walls
  }
  return Math.max(0.035, Math.min(1, h));
}

// K2 (Chogori — 8 611 m): awe-inspiring sheer triangular Karakoram pyramid, Abruzzi Spur, Black Pyramid, Shoulder & Bottleneck!
export function k2HeightAt(u, v) {
  const spire = (cu, cv, H, r, sq = 1.05, p = 1.22) => {
    const dx = u - cu, dz = (v - cv) * sq;
    const d1 = Math.abs(dx) + Math.abs(dz);
    const d2 = Math.hypot(dx, dz) * 1.24;
    const d = (d1 * 0.66 + d2 * 0.34) / r;
    return d >= 1 ? 0 : H * Math.pow(1 - d, p);
  };
  let h = 0;
  h = Math.max(h, spire(0.50, 0.38, 1.0, 0.45, 1.04, 1.22));   // K2 main towering pyramid
  h = Math.max(h, spire(0.18, 0.49, 0.58, 0.30, 1.15, 1.10));  // Savoia / West Ridge flank
  h = Math.max(h, spire(0.85, 0.35, 0.64, 0.31, 1.14, 1.12));  // Angelus / Broad Peak shoulder
  h = Math.max(h, spire(0.45, 0.11, 0.55, 0.25, 1.15, 1.10));  // North Ridge behind
  h = Math.max(h, spire(0.88, 0.66, 0.46, 0.24, 1.18, 1.12));  // East glacier buttress
  // Dramatic knife-edge West Ridge descending left from summit
  const wr = segDist(u, v, 0.50, 0.38, 0.18, 0.49);
  if (wr < 0.075) h = Math.max(h, (0.90 - (0.50 - u) * 1.25) * Math.pow(1 - wr / 0.075, 1.15));
  // Abruzzi Spur curving down SE with sculpted Shoulder dome
  const abruzzi = segDist(u, v, 0.52, 0.40, 0.74, 0.78);
  if (abruzzi < 0.13) h = Math.max(h, (0.82 - (v - 0.40) * 1.55) * Math.pow(1 - abruzzi / 0.13, 1.12));
  const sh = Math.hypot((u - 0.59) * 1.18, (v - 0.47) * 1.32);
  if (sh < 0.13) h = Math.max(h, 0.73 * Math.pow(1 - sh / 0.13, 0.65));

  // Sweeping Karakoram talus foothills & moraine ridges so the base integrates seamlessly into the pyramid
  const apron = 0.035 + smooth(u * 5.5 + 3.1, v * 5.5 + 0.8) * 0.072 + smooth(u * 12, v * 12) * 0.028;
  h = Math.max(h, apron * (0.45 + 0.55 * Math.max(0, 1 - Math.hypot(u - 0.50, v - 0.52) * 1.15)));
  // Deep Karakoram rock couloirs & fluted snow ribs
  const relief = ridged(u * 8.0, v * 8.0, 4);
  const flutes = (ridged(u * 25, v * 25, 3) - 0.35) * 0.036;
  h += (relief - 0.33) * (0.05 + h * 0.11) + flutes * (0.35 + h);

  // Godwin-Austen glacier curving across the foreground with lateral moraines
  const glac = segDist(u, v, 0.38, 0.98, 0.79, 0.84);
  if (glac < 0.11) {
    const floor = 0.05 + Math.max(0, 0.94 - v) * 0.24 + (ridged(u * 30, v * 30, 2) - 0.3) * 0.015;
    const k = glac / 0.11;
    h = Math.min(h, floor + (h - floor) * k * k);
  } else if (glac < 0.145 && v > 0.76) {
    h += 0.025 * (1 - (glac - 0.11) / 0.035);
  }
  return Math.max(0.035, Math.min(1, h));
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

export const K2_ROUTE = [
  { alt: 3600, lane: 0,    u: 0.46,  v: 0.94,  name: 'Базовый лагерь K2' },
  { alt: 3934, lane: 80,   u: 0.60,  v: 0.84 },
  { alt: 4327, lane: 174,  u: 0.72,  v: 0.74,  name: 'Лагерь I',            camp: true, band: 1, key: 'k2_1' },
  { alt: 5162, lane: 374,  u: 0.70,  v: 0.65,  name: 'Лагерь II',           camp: true, band: 2, key: 'k2_2' },
  { alt: 5997, lane: 574,  u: 0.65,  v: 0.56,  name: 'Лагерь III',          camp: true, band: 3, key: 'k2_3' },
  { alt: 6916, lane: 794,  u: 0.59,  v: 0.47,  name: 'Лагерь IV · Плечо',   camp: true, band: 4, key: 'k2_4' },
  { alt: 7834, lane: 1014, u: 0.545, v: 0.425, name: 'Лагерь V · Высотный', camp: true, band: 5, key: 'k2_5' },
  { alt: 8411, lane: 1152, u: 0.52,  v: 0.398 },
  { alt: 8611, lane: 1200, u: 0.50,  v: 0.38,  name: 'Вершина K2',          summit: true },
];
export const K2_CAMP_PINS = K2_ROUTE.filter((r) => r.camp);

function interpRoute(route, alt) {
  const a = Math.max(route[0].alt, Math.min(route[route.length - 1].alt, alt));
  for (let i = 1; i < route.length; i++) {
    const p = route[i - 1], q = route[i];
    if (a <= q.alt) { const t = (a - p.alt) / (q.alt - p.alt); return [p.u + (q.u - p.u) * t, p.v + (q.v - p.v) * t]; }
  }
  return [route[route.length - 1].u, route[route.length - 1].v];
}
export const routeUV = (alt, mountain = 'everest') => interpRoute(mountain === 'k2' ? K2_ROUTE : ROUTE, alt);

const C = {
  snow: ['#FFFFFF', '#F7FAFE', '#EEF4FA'], snowShade: '#D8E3F2', snowWarm: '#FFF6EE',
  rock: ['#6C7994', '#5F6C8A', '#53607E', '#7A869F'], rockDark: '#434E6B',
  k2Rock: ['#3C455C', '#31394F', '#4A546E', '#2A3145'], k2Obsidian: '#22283A', k2Granite: '#56617B',
  yellow: ['#D4B16A', '#C39F59', '#E0C27E'], ice: ['#CFE4F5', '#B0D2EC', '#E0EFFB'],
  deepIce: ['#74B5E3', '#569CD2', '#99CBEF'],
  moraine: ['#9B9289', '#8A8077', '#ACA39A', '#7A7168'],
};

const _cache = new Map();
function buildMassif(hFn, isK2, W, D, HMAX) {
  const H = new Int16Array(W * D);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) H[x + z * W] = Math.max(1, Math.round(hFn(x / (W - 1), z / (D - 1)) * HMAX));
  const hAt = (x, z) => (x < 0 || z < 0 || x >= W || z >= D) ? 0 : H[x + z * W];
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const eu = (x / (W - 1) - 0.51) / 0.54, ev = (z / (D - 1) - 0.52) / 0.54;
    if (eu * eu + ev * ev > 1 + (smooth(x * (18 / W), z * (18 / D)) - 0.5) * 0.24) H[x + z * W] = 0;
  }
  const grid = new Map();
  const steepThr = Math.max(2, Math.round(HMAX / 24));
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const h = hAt(x, z);
    if (!h) continue;
    const minN = Math.min(hAt(x - 1, z), hAt(x + 1, z), hAt(x, z - 1), hAt(x, z + 1));
    const slope = h - minN;
    const u = x / (W - 1), v = z / (D - 1);
    const onIce = isK2
      ? (segDist(u, v, 0.38, 0.98, 0.79, 0.84) < 0.085 || (u > 0.47 && u < 0.59 && v > 0.37 && v < 0.45 && h / HMAX > 0.77))
      : (segDist(u, v, 0.27, 0.98, 0.33, 0.60) < 0.07 || segDist(u, v, 0.30, 0.56, 0.74, 0.52) < 0.055);
    const lhotseIce = !isK2 && u > 0.62 && u < 0.85 && v > 0.43 && v < 0.60;
    const genevaSpur = !isK2 && u > 0.63 && u < 0.73 && v > 0.40 && v < 0.47;
    const strata = smooth(u * 26 + v * 12, (h / HMAX) * 34);
    for (let y = Math.max(0, Math.min(minN, h - 1)); y < h; y++) {
      const top = y === h - 1, yn = y / HMAX, r = hash(x * 3 + y, z * 7 - y);
      const patch = smooth(u * 20 + yn * 5, v * 20);
      let hex;
      if (yn < 0.11 && !onIce) hex = C.moraine[Math.floor(r * 4)];
      else if (onIce && yn < 0.44) hex = top ? (patch > 0.55 ? C.snow[1] : C.ice[Math.floor(r * 3)]) : C.deepIce[Math.floor(r * 3)];
      else if (isK2 && yn > 0.79 && yn < 0.87 && u > 0.47 && u < 0.60) hex = top ? C.deepIce[2] : C.deepIce[r < 0.5 ? 0 : 1]; // Bottleneck hanging turquoise serac
      else if (isK2 && !top && yn > 0.40 && yn < 0.68 && slope >= steepThr) hex = strata < 0.38 ? C.k2Obsidian : strata > 0.78 ? C.k2Granite : C.k2Rock[Math.floor(r * 4)]; // Black Pyramid stratified cliffs
      else if (!isK2 && !top && yn > 0.685 && yn < 0.755 && u > 0.35 && u < 0.75) hex = C.yellow[Math.floor(r * 3)]; // Everest ochre Yellow Band
      else if (genevaSpur && !top && yn > 0.60 && yn < 0.70) hex = C.rockDark; // Geneva Spur dark rock buttress
      else if (lhotseIce && !top && slope >= steepThr && patch > 0.32) hex = C.deepIce[Math.floor(r * 3)]; // Lhotse fluted blue ice
      else if (top && (slope <= steepThr || (slope <= steepThr + 1 && patch > (isK2 ? 0.54 : 0.42)) || yn > 0.91)) {
        hex = yn > 0.82 && patch > 0.5 ? C.snowWarm : patch < 0.28 ? C.snowShade : C.snow[Math.floor(r * 3)];
      } else if (!top && y >= h - 3 && patch > 0.52) hex = C.snow[2];
      else hex = isK2
        ? (patch < 0.32 ? C.k2Obsidian : patch > 0.75 ? C.k2Granite : C.k2Rock[Math.floor(r * 4)])
        : (patch < 0.28 ? C.rockDark : C.rock[Math.floor(r * 4)]);
      grid.set(`${x},${y},${z}`, { x, y, z, hex });
    }
  }
  const scale = MAP_W / W; // keep world units normalized to MAP_W × MAP_H × MAP_D regardless of voxel density!
  const g = buildVoxelGeometry(grid, scale);
  g.userData.shared = true;
  return g;
}
export function massifGeometry(mountain = 'everest', hiRes = false) {
  const key = `${mountain}:${hiRes ? 'hi' : 'lo'}`;
  if (_cache.has(key)) return _cache.get(key);
  const g = hiRes
    ? buildMassif(mountain === 'k2' ? k2HeightAt : heightAt, mountain === 'k2', HI_W, HI_D, HI_H)
    : buildMassif(mountain === 'k2' ? k2HeightAt : heightAt, mountain === 'k2', MAP_W, MAP_D, MAP_H);
  _cache.set(key, g);
  return g;
}
// local position (in normalized MAP_W × MAP_H × MAP_D units, origin = centre of base) of a map point, hugging the ridge crest
export function surfacePoint(u, v, lift = 0.6, mountain = 'everest') {
  const fn = mountain === 'k2' ? k2HeightAt : heightAt;
  let h = fn(u, v);
  if (lift > 1.0) {
    const d = 0.012;
    h = Math.max(h, fn(u - d, v), fn(u + d, v), fn(u, v - d), fn(u, v + d));
  }
  return new THREE.Vector3((u - 0.5) * MAP_W, h * MAP_H + lift, (v - 0.5) * MAP_D);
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
  for (let i = 0; i < N; i++) {
    spawn(i);
    const t0 = Math.random() * 4;
    life[i] = t0;
    pos[i * 3] += vel[i * 3] * t0;
    pos[i * 3 + 1] += vel[i * 3 + 1] * t0;
    pos[i * 3 + 2] += vel[i * 3 + 2] * t0;
    const a = Math.max(0, Math.min(1, t0 * 2)) * Math.max(0, 1 - t0 / 4) * 0.72;
    col[i * 4] = 1; col[i * 4 + 1] = 1; col[i * 4 + 2] = 1; col[i * 4 + 3] = a;
  }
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

// Route-map marker: a white stem with a big round head in the marker colour (white rim, always drawn on top so
// the "now" beacon or the mountain never hides it) and a matching ring on the trail at the exact spot.
function pinMarker(color, h) {
  const g = new THREE.Group();
  const top = { depthTest: false, depthWrite: false, transparent: true };
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.45, h, 0.45), new THREE.MeshBasicMaterial({ color: '#FFFFFF' }));
  stem.position.y = h / 2;
  const headMat = new THREE.MeshBasicMaterial({ color, ...top });
  const head = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 14), headMat);
  head.position.y = h; head.renderOrder = 7;
  const rim = new THREE.Mesh(new THREE.SphereGeometry(2.8, 20, 14), new THREE.MeshBasicMaterial({ color: '#FFFFFF', side: THREE.BackSide, ...top }));
  rim.renderOrder = 6; head.add(rim);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 8), new THREE.MeshBasicMaterial({ color: '#FFFFFF', ...top }));
  eye.position.z = 1.75; eye.renderOrder = 8; head.add(eye);
  const ringMat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...top });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.5, 32).rotateX(-Math.PI / 2), ringMat);
  ring.position.y = 0.3; ring.renderOrder = 5;
  const dot = new THREE.Mesh(new THREE.CircleGeometry(1.0, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#FFFFFF', side: THREE.DoubleSide, ...top }));
  dot.position.y = 0.32; dot.renderOrder = 5;
  g.add(stem, head, ring, dot);
  g.userData = { head, headMat, ringMat, h, headY: h };
  return g;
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

  const massif = new THREE.Mesh(massifGeometry('everest'), massifMat);
  const S = 1.48; massif.scale.setScalar(S); massif.position.set(-14, -31, -200); scene.add(massif);
  const summit = surfacePoint(0.52, 0.36, 1, 'everest').multiplyScalar(S).add(massif.position);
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
  function resize(w, h, opts = 0.46) {
    camera.aspect = w / h;
    const isObj = opts && typeof opts === 'object';
    const sideFrac = isObj ? (opts.sideFrac || 0) : 0;
    const sheetFrac = isObj ? (opts.sheetFrac || 0) : opts;
    if (sideFrac > 0) {
      // Desktop side-panel mode: frame character & Everest dead-center in the left free stage!
      camera.setViewOffset(w, h, w * (sideFrac * 0.5), h * -0.015, w, h);
      camera.fov = 31;
    } else {
      // Phone bottom-sheet mode: frame character cleanly in the free space above the sheet
      const shift = Math.max(0, sheetFrac * 0.5 - 0.03);
      camera.setViewOffset(w, h, 0, h * shift, w, h);
      camera.fov = w / h > 1 ? 34 : 50;
    }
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

// Ultra-high-resolution crisp voxel massif (260×200×124 micro-voxels, zero string-key Map, greedy-merged, 1 draw call).
// Gives MagicaVoxel-grade razor stepped arêtes, voxel crevice AO, fluted ice, Yellow Band & Black Pyramid at 60/120fps.
const _ultraCache = new Map();
const PALETTE = [
  '#FFFFFF', '#F7FAFE', '#EEF4FA', '#D8E3F2', '#FFF6EE', // 0..4 snow (bright, pure, soft, shade, warm)
  '#6C7994', '#5F6C8A', '#53607E', '#7A869F', '#434E6B', // 5..9 Everest granite/slate rock
  '#3C455C', '#31394F', '#4A546E', '#2A3145', '#22283A', '#56617B', // 10..15 K2 obsidian & Karakoram granite
  '#D4B16A', '#C39F59', '#E0C27E',                       // 16..18 Everest ochre Yellow Band
  '#CFE4F5', '#B0D2EC', '#E0EFFB',                       // 19..21 glacier surface ice
  '#74B5E3', '#569CD2', '#99CBEF',                       // 22..24 deep turquoise crevasse/serac/Lhotse ice
  '#8B93A1', '#7E8696', '#9CA4B2', '#707888',            // 25..28 cool frost-dusted alpine scree & talus stone
];
const PAL_RGB = PALETTE.map((hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
});

function ultraVoxelMassifGeometry(mountain = 'everest') {
  if (_ultraCache.has(mountain)) return _ultraCache.get(mountain);
  const isK2 = mountain === 'k2';
  const hFn = isK2 ? k2HeightAt : heightAt;
  const W = HI_W, D = HI_D, HMAX = HI_H;
  const sX = MAP_W / W, sY = MAP_H / HMAX, sZ = MAP_D / D;
  const offX = -MAP_W * 0.5, offZ = -MAP_D * 0.5;

  // 1. Sample integer voxel heights with micro-couloir crispness & oval edge skirt
  const H = new Int16Array(W * D);
  for (let z = 0; z < D; z++) {
    const v = z / (D - 1);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const eu = (u - 0.508) / 0.535, ev = (v - 0.515) / 0.535;
      if (eu * eu + ev * ev > 1 + (smooth(u * 18, v * 18) - 0.5) * 0.22) continue;
      const base = hFn(u, v);
      const micro = (ridged(u * 40, v * 40, 3) - 0.34) * (0.01 + base * 0.02);
      H[x + z * W] = Math.max(1, Math.min(HMAX, Math.round((base + micro) * HMAX)));
    }
  }
  const hAt = (x, z) => (x < 0 || z < 0 || x >= W || z >= D) ? 0 : H[x + z * W];

  // Helper: pick palette index for voxel (x, y, z) on top or exposed vertical cliff
  const steepThr = Math.max(2, Math.round(HMAX / 30)); // ~4 voxels per step
  function pickColor(x, y, z, h, slope, top, u, v, onIce, lhotseIce, genevaSpur) {
    const yn = y / HMAX;
    const r = hash(x * 3 + y, z * 7 - y);
    const patch = smooth(u * 22 + yn * 5, v * 22);
    const drift = smooth(u * 11 + 4.2, v * 11 - 2.7);
    const strata = smooth(u * 24 + v * 12, yn * 40);
    // Soft feathered lower foothill apron: wind-swept snow drifts & cool alpine scree blend naturally into the flanks
    const screeLine = 0.085 + (drift - 0.5) * 0.07 + (patch - 0.5) * 0.035;
    if (yn < screeLine && !onIce) {
      if (top && (drift > 0.44 || patch > 0.56)) return drift > 0.68 ? 1 : (patch > 0.5 ? 2 : 3);
      if (!top && y >= h - 2 && drift > 0.52) return 3;
      return 25 + Math.floor(r * 4);
    }
    if (onIce && yn < 0.44) {
      if (top) return patch > 0.56 ? 1 : 19 + Math.floor(r * 3);
      return 22 + Math.floor(r * 3);
    }
    if (isK2 && yn > 0.785 && yn < 0.875 && u > 0.47 && u < 0.60) {
      return top ? 24 : (r < 0.5 ? 22 : 23); // K2 Bottleneck glowing turquoise serac cliff
    }
    if (!isK2 && !top && yn > 0.678 && yn < 0.752 && u > 0.34 && u < 0.76) {
      return 16 + Math.floor(r * 3); // Everest golden-ochre Yellow Band
    }
    if (genevaSpur && !top && yn > 0.59 && yn < 0.70) return 9; // Geneva Spur dark rock buttress
    if (isK2 && yn > 0.36 && yn < 0.72 && slope >= steepThr - 1 && (patch < 0.56 || !top)) {
      return strata < 0.38 ? 14 : strata > 0.78 ? 15 : 10 + Math.floor(r * 4); // K2 Black Pyramid dramatic obsidian-granite cliffs
    }
    if (lhotseIce && !top && slope >= steepThr - 1 && patch > 0.28) {
      return 22 + Math.floor(r * 3); // Lhotse Face fluted blue ice
    }
    const snowCut = (isK2 ? steepThr - 1 : steepThr + 1) + (yn > 0.74 ? 1 : 0) + (patch > 0.52 ? 1 : 0);
    const snowyColumn = slope <= snowCut || yn > 0.90;
    if (top && snowyColumn) {
      return (yn > 0.80 && patch > 0.48) ? 4 : patch < 0.26 ? 3 : Math.floor(r * 3);
    }
    if (!top && snowyColumn && y >= h - Math.min(4, Math.max(2, slope))) {
      return (y === h - 1 && patch > 0.42) ? 2 : 3; // thick continuous snow drape over stepped slopes (no zebra striping)
    }
    return isK2
      ? (strata < 0.34 ? 14 : strata > 0.76 ? 15 : 10 + Math.floor(r * 4))
      : (patch < 0.28 ? 9 : 5 + Math.floor(r * 4));
  }

  const pos = [], norm = [], col = [], idx = [];
  let vc = 0;
  function pushQuad(x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3, nx, ny, nz, cIdx, shade) {
    const rgb = PAL_RGB[cIdx];
    const r = Math.min(1, rgb[0] * shade), g = Math.min(1, rgb[1] * shade), b = Math.min(1, rgb[2] * shade);
    pos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3);
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    col.push(r, g, b, r, g, b, r, g, b, r, g, b);
    idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
    vc += 4;
  }

  // Per-row scratch buffers for greedy merging of top faces along X
  const rowCol = new Int16Array(W);
  const rowAO = new Uint8Array(W);

  for (let z = 0; z < D; z++) {
    const v = z / (D - 1);
    const wz0 = offZ + z * sZ, wz1 = wz0 + sZ;

    // Pass A: compute top color & voxel crevice AO for this Z row, plus emit greedy-merged vertical cliff faces
    for (let x = 0; x < W; x++) {
      const h = H[x + z * W];
      if (!h) { rowCol[x] = -1; continue; }
      const hL = hAt(x - 1, z), hR = hAt(x + 1, z), hU = hAt(x, z - 1), hD = hAt(x, z + 1);
      const minN = Math.min(hL, hR, hU, hD);
      const slope = h - minN;
      const u = x / (W - 1);
      const onIce = isK2
        ? (segDist(u, v, 0.38, 0.98, 0.79, 0.84) < 0.088 || (u > 0.47 && u < 0.59 && v > 0.37 && v < 0.45 && h / HMAX > 0.76))
        : (segDist(u, v, 0.27, 0.98, 0.33, 0.60) < 0.072 || segDist(u, v, 0.30, 0.56, 0.74, 0.52) < 0.058);
      const lhotseIce = !isK2 && u > 0.62 && u < 0.85 && v > 0.43 && v < 0.60;
      const genevaSpur = !isK2 && u > 0.63 && u < 0.73 && v > 0.40 && v < 0.47;

      rowCol[x] = pickColor(x, h - 1, z, h, slope, true, u, v, onIce, lhotseIce, genevaSpur);
      // Quantized voxel crevice AO (0..4 higher neighbors subtly deepen valleys & gullies!)
      const higher = (hL > h ? 1 : 0) + (hR > h ? 1 : 0) + (hU > h ? 1 : 0) + (hD > h ? 1 : 0);
      rowAO[x] = higher;

      const wx0 = offX + x * sX, wx1 = wx0 + sX;
      // Helper to emit vertical runs of matching color on an exposed cliff face
      const emitSide = (yStart, sideType) => {
        let y = yStart;
        while (y < h) {
          const c0 = pickColor(x, y, z, h, slope, false, u, v, onIce, lhotseIce, genevaSpur);
          let yEnd = y + 1;
          while (yEnd < h && pickColor(x, yEnd, z, h, slope, false, u, v, onIce, lhotseIce, genevaSpur) === c0) yEnd++;
          const wy0 = y * sY, wy1 = yEnd * sY;
          const baseShade = sideType === 0 ? 0.96 : sideType === 1 ? 0.91 : sideType === 2 ? 1.00 : 0.94;
          const depthAO = 0.88 + 0.12 * Math.min(1, ((y + yEnd) * 0.5) / Math.max(1, h));
          const sh = baseShade * depthAO;
          if (sideType === 0) pushQuad(wx1, wy0, wz1, wx1, wy0, wz0, wx1, wy1, wz0, wx1, wy1, wz1, 1, 0, 0, c0, sh);       // +X
          else if (sideType === 1) pushQuad(wx0, wy0, wz0, wx0, wy0, wz1, wx0, wy1, wz1, wx0, wy1, wz0, -1, 0, 0, c0, sh); // -X
          else if (sideType === 2) pushQuad(wx0, wy0, wz1, wx1, wy0, wz1, wx1, wy1, wz1, wx0, wy1, wz1, 0, 0, 1, c0, sh);  // +Z
          else pushQuad(wx1, wy0, wz0, wx0, wy0, wz0, wx0, wy1, wz0, wx1, wy1, wz0, 0, 0, -1, c0, sh);                     // -Z
          y = yEnd;
        }
      };
      if (h > hR) emitSide(hR, 0);
      if (h > hL) emitSide(hL, 1);
      if (h > hD) emitSide(hD, 2);
      if (h > hU) emitSide(hU, 3);
    }

    // Pass B: greedy-merge adjacent top faces along X with matching (height, color, AO)
    let x = 0;
    while (x < W) {
      const c0 = rowCol[x];
      if (c0 < 0) { x++; continue; }
      const h0 = H[x + z * W], ao0 = rowAO[x];
      let xEnd = x + 1;
      while (xEnd < W && rowCol[xEnd] === c0 && H[xEnd + z * W] === h0 && rowAO[xEnd] === ao0) xEnd++;
      const wx0 = offX + x * sX, wx1 = offX + xEnd * sX, wy = h0 * sY;
      const topShade = 1.05 * (1 - ao0 * 0.045);
      pushQuad(wx0, wy, wz1, wx1, wy, wz1, wx1, wy, wz0, wx0, wy, wz0, 0, 1, 0, c0, topShade);
      x = xEnd;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.userData.shared = true;
  _ultraCache.set(mountain, geo);
  return geo;
}

// Soft circular sprite texture for twinkling camp lanterns, headlamps & glowing marker halo
let _softTex = null;
function softParticleTex() {
  if (_softTex) return _softTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const cx = cv.getContext('2d');
  const g = cx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.62)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  cx.fillStyle = g; cx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return (_softTex = tex);
}

// Crisp voxel-cluster drifting clouds (matches the voxel aesthetic with multi-puff depth & per-theme tinting!)
function makeVoxelClouds(count, area, yRange, scaleRange = [1.5, 3.6], rng = Math.random) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const per = 10;
  const mat = new THREE.MeshLambertMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.72, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geo, mat, count * per);
  const clouds = [];
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const c = {
      x: (rng() - 0.5) * area.w,
      y: yRange[0] + rng() * (yRange[1] - yRange[0]),
      z: area.z0 + rng() * area.d,
      speed: 0.75 + rng() * 1.15,
      ph: rng() * Math.PI * 2,
      parts: [],
    };
    for (let k = 0; k < per; k++) {
      const s = scaleRange[0] + rng() * (scaleRange[1] - scaleRange[0]);
      c.parts.push([(rng() - 0.5) * 11, (rng() - 0.35) * 2.0, (rng() - 0.5) * 5.5, s * (1.2 + rng() * 0.6), s * (0.42 + rng() * 0.22), s * (0.85 + rng() * 0.45)]);
    }
    clouds.push(c);
  }
  let tt = 0;
  function update(dt) {
    tt += dt;
    let idx = 0;
    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x > area.w / 2 + 12) c.x = -area.w / 2 - 12;
      const bob = Math.sin(tt * 0.45 + c.ph) * 0.35;
      for (const [px, py, pz, sx, sy, sz] of c.parts) {
        m.makeScale(sx, sy, sz);
        m.setPosition(c.x + px, c.y + py + bob, c.z + pz);
        mesh.setMatrixAt(idx++, m);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  function setTint(hex, opacity = 0.72) {
    mat.color.set(hex);
    mat.opacity = opacity;
  }
  update(0);
  return { mesh, update, setTint };
}

// Dynamic swirling crisp voxel snowfall (wind waves + gusts across the massif, 1 draw call!)
function makeDynamicSnow(count = 560) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const speed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 125;
    pos[i * 3 + 1] = Math.random() * 68;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 105;
    phase[i] = Math.random() * Math.PI * 2;
    speed[i] = 0.65 + Math.random() * 0.85;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: '#FFFFFF', size: 1.05,
    transparent: true, opacity: 0.82, depthWrite: false, sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  let t = 0;
  function update(dt) {
    t += dt;
    const gust = 4.2 + Math.sin(t * 0.55) * 2.4 + Math.sin(t * 1.3) * 1.1; // surging wind eddies
    for (let i = 0; i < count; i++) {
      const s = speed[i], ph = phase[i];
      pos[i * 3] += (gust * s + Math.sin(t * 1.6 + ph) * 1.8) * dt;
      pos[i * 3 + 1] -= (2.8 + s * 2.2) * dt;
      pos[i * 3 + 2] += Math.cos(t * 1.1 + ph) * 1.4 * dt;
      if (pos[i * 3 + 1] < 1) { pos[i * 3 + 1] = 62 + Math.random() * 10; pos[i * 3] = (Math.random() - 0.5) * 125; pos[i * 3 + 2] = (Math.random() - 0.5) * 105; }
      if (pos[i * 3] > 64) pos[i * 3] = -64;
    }
    geo.attributes.position.needsUpdate = true;
  }
  return { pts, mat, update };
}

// ===================================================================================================
// Progress map: ultra-high-res 256×196 living alpine diorama of Everest OR K2 with drifting clouds,
// atmospheric fog, dynamic swirling snow, summit jet-stream plume, glowing camps, climbing teams & wheeling choughs!
export function createRouteMap() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#DCE9F7', 0.0036);

  const hemi = new THREE.HemisphereLight('#F6F1F0', '#8DA5CA', 1.55); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#FFEEDB', 2.45);
  sun.position.set(-58, 76, 48);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -66, right: 66, top: 66, bottom: -66, near: 10, far: 250 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);
  // Cool rim light from behind-right to carve dramatic silhouettes on ridges & faces
  const rim = new THREE.DirectionalLight('#8EC0F2', 1.05);
  rim.position.set(62, 40, -56);
  scene.add(rim);

  const root = new THREE.Group(); scene.add(root);
  const terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const massif = new THREE.Mesh(ultraVoxelMassifGeometry('everest'), terrainMat);
  massif.castShadow = true; massif.receiveShadow = true;
  root.add(massif);

  // Two crisp voxel cloud strata: drifting valley sea of clouds + sparse wispy shoulder clouds
  const valleyClouds = makeVoxelClouds(14, { w: 128, z0: -34, d: 88 }, [4, 12], [2.2, 4.4]);
  const shoulderClouds = makeVoxelClouds(6, { w: 136, z0: -38, d: 74 }, [24, 38], [1.4, 2.8]);
  root.add(valleyClouds.mesh, shoulderClouds.mesh);

  // Dynamic swirling crisp voxel snow across the diorama
  const snow = makeDynamicSnow(560);
  root.add(snow.pts);

  // Tiny circling Himalayan choughs soaring gently over the valley
  const birds = new THREE.Group();
  const birdMat = new THREE.MeshBasicMaterial({ color: '#1B2233' });
  const birdList = [];
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Group();
    const wL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.28), birdMat); wL.position.x = -0.45;
    const wR = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.28), birdMat); wR.position.x = 0.45;
    b.add(wL, wR);
    birds.add(b);
    birdList.push({ b, wL, wR, ang: i * 1.25, rad: 16 + (i % 3) * 5, y: 24 + (i % 2) * 6, spd: 0.22 + (i % 3) * 0.04 });
  }
  root.add(birds);

  const trailGrp = new THREE.Group(); root.add(trailGrp);
  const campsGrp = new THREE.Group(); root.add(campsGrp);
  const climbersGrp = new THREE.Group(); root.add(climbersGrp);
  const markers = new Map();
  let plume = null, currentMountain = null, lanternSprites = [], climberAgents = [], activeCampPins = [];

  // "you are here" beacon: a light beam rising from the trail, a white stem, a big faceted gem with a white rim
  // and halo floating above the flags, plus pulse rings spreading on the trail. Crimson for a run, gold on Stats.
  const MARK_NOW = '#E04368', MARK_BEST = '#E8B23A';
  const GEM_Y = 10.5;
  const you = new THREE.Group();
  const beamMat = new THREE.MeshBasicMaterial({ color: MARK_NOW, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.35, GEM_Y + 6, 14, 1, true), beamMat);
  beam.position.y = (GEM_Y + 6) / 2;
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.34, GEM_Y - 2.4, 0.34), new THREE.MeshBasicMaterial({ color: '#FFFFFF' }));
  stem.position.y = (GEM_Y - 2.4) / 2;
  const gemMat = new THREE.MeshLambertMaterial({ color: MARK_NOW, emissive: MARK_NOW, emissiveIntensity: 0.6 });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(2.7), gemMat);
  gem.scale.set(1, 1.3, 1);
  gem.position.y = GEM_Y;
  const rimGem = new THREE.Mesh(new THREE.OctahedronGeometry(3.15), new THREE.MeshBasicMaterial({ color: '#FFFFFF', side: THREE.BackSide }));
  gem.add(rimGem);
  const haloMat = new THREE.SpriteMaterial({ map: softParticleTex(), color: MARK_NOW, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(13, 13, 1); halo.position.y = GEM_Y; halo.renderOrder = 4;
  const ringGeo = new THREE.RingGeometry(1.3, 1.95, 40).rotateX(-Math.PI / 2);
  const rings = [0, 0.5].map((phase) => {
    const r = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: MARK_NOW, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
    r.position.y = 0.35; r.renderOrder = 5; r.userData.phase = phase;
    return r;
  });
  const dot = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.5, 20), new THREE.MeshBasicMaterial({ color: '#FFFFFF' }));
  dot.position.y = 0.2;
  you.add(beam, stem, gem, halo, dot, ...rings);
  root.add(you);
  let youBase = new THREE.Vector3();
  function tintBeacon(color, dark) {
    gemMat.color.set(color); gemMat.emissive.set(color).multiplyScalar(0.55);
    haloMat.opacity = dark ? 0.6 : 0.38; // additive glow washes out on a light sky
    beamMat.color.set(color); haloMat.color.set(color);
    for (const r of rings) r.material.color.set(color);
  }

  function clearGroup(grp) {
    while (grp.children.length) {
      const ch = grp.children.pop();
      ch.traverse((o) => { if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose(); });
    }
  }
  function makeRibbon(points, radius, color) {
    if (points.length < 2) return null;
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = new THREE.TubeGeometry(curve, Math.max(28, points.length * 3), radius, 8, false);
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
  }
  function samplePoints(mountain, alt0, alt1, lift, steps = 64) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const a = alt0 + (alt1 - alt0) * (i / steps);
      const [u, v] = routeUV(a, mountain);
      pts.push(surfacePoint(u, v, lift, mountain));
    }
    return pts;
  }

  function setMarker(id, alt, color, mountain, h = 6.2) {
    let mk = markers.get(id);
    if (alt == null) { if (mk) mk.visible = false; return; }
    if (!mk) { mk = pinMarker(color, h); markers.set(id, mk); root.add(mk); }
    mk.userData.headMat.color.set(color); mk.userData.ringMat.color.set(color);
    const [u, v] = routeUV(alt, mountain);
    mk.position.copy(surfacePoint(u, v, 0.7, mountain));
    mk.visible = true;
  }

  function rebuildMountain(mountain) {
    currentMountain = mountain;
    massif.geometry = ultraVoxelMassifGeometry(mountain);
    clearGroup(campsGrp);
    clearGroup(climbersGrp);
    lanternSprites = [];
    climberAgents = [];
    activeCampPins = [];

    const route = mountain === 'k2' ? K2_ROUTE : ROUTE;
    const minAlt = route[0].alt, maxAlt = route[route.length - 1].alt;
    // Camp tent clusters + warm glowing camp lanterns (+ crisp camp route pins for K2's 5 camps)
    for (let i = 0; i < route.length; i++) {
      const r = route[i];
      if (!r.camp && i !== 0) continue;
      const p = surfacePoint(r.u, r.v, 0.25, mountain);
      const count = i === 0 ? 4 : 2;
      for (let k = 0; k < count; k++) {
        const tnt = tentMesh();
        tnt.scale.setScalar(i === 0 ? 0.95 : 1.05 - k * 0.16);
        const ang = k * 1.9 + i;
        tnt.position.set(p.x + Math.cos(ang) * (1.6 + k * 0.5), p.y, p.z + Math.sin(ang) * (1.4 + k * 0.4));
        campsGrp.add(tnt);
      }
      if (r.camp) {
        activeCampPins.push({ key: r.key || `${mountain}_${activeCampPins.length + 1}`, band: r.band || activeCampPins.length + 1, name: r.name, alt: r.alt, lane: r.lane ?? null, pos: p.clone() });
        if (mountain === 'k2') {
          const pin = pinMarker('#E89B5F', 3.4);
          pin.scale.setScalar(0.55);
          pin.position.set(p.x, p.y + 0.55, p.z);
          campsGrp.add(pin);
        }
      }
      // Warm camp lantern glow (shimmers softly, especially magical in After Dark / Aurora!)
      const lSp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softParticleTex(), color: '#FFD38A', transparent: true, opacity: 0.65,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      lSp.position.set(p.x, p.y + 1.8, p.z);
      lSp.scale.set(i === 0 ? 7.5 : 5.5, i === 0 ? 7.5 : 5.5, 1);
      lSp.userData.phase = i * 1.7;
      campsGrp.add(lSp);
      lanternSprites.push(lSp);
    }
    if (mountain === 'k2') {
      const top = route[route.length - 1];
      const sf = flagMesh('#F2C872', 4.6);
      sf.position.copy(surfacePoint(top.u, top.v, 0.35, mountain));
      campsGrp.add(sf);
    }

    // Tiny lively expedition climbers slowly ascending along the route
    for (let c = 0; c < 6; c++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: softParticleTex(), color: '#FFF2C2', transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      sp.scale.set(2.4, 2.4, 1);
      climbersGrp.add(sp);
      climberAgents.push({ sp, frac: (c / 6) * 0.82, spd: 0.011 + (c % 3) * 0.003, minAlt, maxAlt });
    }

    // Dramatic high-altitude jet-stream summit plume (crisp voxel spindrift banner)
    if (plume) { root.remove(plume.pts); plume.pts.geometry.dispose(); }
    const peak = route[route.length - 1];
    plume = makePlume(surfacePoint(peak.u, peak.v, 1.4, mountain));
    plume.pts.material.size = 3.4;
    plume.pts.material.needsUpdate = true;
    root.add(plume.pts);
  }

  function applyTheme(theme) {
    applyThemeColors(theme);
    fogDensity = scene.fog.density;
  }
  function applyThemeColors(theme) {
    if (theme === 'after_dark') {
      scene.fog.color.set('#142347'); scene.fog.density = 0.0040;
      hemi.intensity = 1.15; hemi.color.set('#8FAEE6'); hemi.groundColor.set('#1C2A4D');
      sun.intensity = 1.65; sun.color.set('#BDD3FF');
      rim.intensity = 1.45; rim.color.set('#6394ED');
      valleyClouds.setTint('#334B7A', 0.62); shoulderClouds.setTint('#435F96', 0.44);
      snow.mat.opacity = 0.76;
      for (const l of lanternSprites) l.material.opacity = 0.95;
    } else if (theme === 'aurora') {
      scene.fog.color.set('#123B4D'); scene.fog.density = 0.0038;
      hemi.intensity = 1.25; hemi.color.set('#7CE8CC'); hemi.groundColor.set('#1B3554');
      sun.intensity = 1.65; sun.color.set('#C4F7EA');
      rim.intensity = 1.55; rim.color.set('#8574FA');
      valleyClouds.setTint('#2E767E', 0.58); shoulderClouds.setTint('#56589C', 0.42);
      snow.mat.opacity = 0.80;
      for (const l of lanternSprites) l.material.opacity = 0.95;
    } else if (theme === 'alpenglow') {
      scene.fog.color.set('#D99AA8'); scene.fog.density = 0.0035;
      hemi.intensity = 1.65; hemi.color.set('#FFD6C4'); hemi.groundColor.set('#6E5B85');
      sun.intensity = 2.65; sun.color.set('#FFB082');
      rim.intensity = 1.25; rim.color.set('#D987B5');
      valleyClouds.setTint('#FCE0D8', 0.68); shoulderClouds.setTint('#FFF0E8', 0.46);
      snow.mat.opacity = 0.78;
      for (const l of lanternSprites) l.material.opacity = 0.78;
    } else {
      scene.fog.color.set('#D6E5F5'); scene.fog.density = 0.0030;
      hemi.intensity = 1.6; hemi.color.set('#F6F1F0'); hemi.groundColor.set('#849EC6');
      sun.intensity = 2.45; sun.color.set('#FFEEDB');
      rim.intensity = 1.05; rim.color.set('#8EC0F2');
      valleyClouds.setTint('#FFFFFF', 0.68); shoulderClouds.setTint('#F6FAFF', 0.46);
      snow.mat.opacity = 0.82;
      for (const l of lanternSprites) l.material.opacity = 0.45;
    }
  }

  function set({ mountain = 'everest', theme = 'alpine', run, best, rival, kasym }) {
    if (currentMountain !== mountain) rebuildMountain(mountain);
    applyTheme(theme);
    clearGroup(trailGrp);
    const route = mountain === 'k2' ? K2_ROUTE : ROUTE;
    const minAlt = route[0].alt, maxAlt = route[route.length - 1].alt;
    // run == null: stats view (no current run), the bobbing marker sits on the personal best and no pink ribbon is drawn
    const statsOnly = run == null;
    const clampedRun = statsOnly ? Math.max(minAlt, Math.min(maxAlt, best || minAlt)) : Math.max(minAlt, Math.min(maxAlt, run));
    const clampedBest = Math.max(clampedRun, Math.min(maxAlt, best || clampedRun));

    const dark = theme === 'after_dark' || theme === 'aurora';
    const fullCasing = makeRibbon(samplePoints(mountain, minAlt, maxAlt, 1.65, 96), 0.72, dark ? '#0B1326' : '#24385A');
    const fullBase = makeRibbon(samplePoints(mountain, minAlt, maxAlt, 2.05, 96), 0.46, dark ? '#84B8F0' : '#DCEBFB');
    if (fullCasing) trailGrp.add(fullCasing);
    if (fullBase) trailGrp.add(fullBase);

    if (clampedBest > minAlt + 25) {
      const bestRibbon = makeRibbon(samplePoints(mountain, minAlt, clampedBest, 2.25, 72), 0.66, MARK_BEST);
      if (bestRibbon) trailGrp.add(bestRibbon);
    }
    if (!statsOnly && clampedRun > minAlt + 20) {
      const runRibbon = makeRibbon(samplePoints(mountain, minAlt, clampedRun, 2.45, 64), 0.78, MARK_NOW);
      if (runRibbon) trailGrp.add(runRibbon);
    }

    // on Stats the gold beacon itself marks the record, so the record flag steps aside
    // staggered heights (record mid, partner low, the run's beacon highest) so markers on nearby spots never stack
    setMarker('best', !statsOnly && clampedBest > minAlt + 20 ? clampedBest : null, MARK_BEST, mountain, 6.5);
    const rivAlt = rival ? rival.alt : (mountain === 'everest' ? kasym : null);
    const rivCol = rival?.color || '#4A90E2';
    setMarker('rival', rivAlt != null ? Math.max(minAlt, Math.min(maxAlt, rivAlt)) : null, rivCol, mountain, 3.6);

    tintBeacon(statsOnly ? MARK_BEST : MARK_NOW, dark);
    const [u, v] = routeUV(clampedRun, mountain);
    youBase = surfacePoint(u, v, 2.3, mountain);
    you.position.copy(youBase);
  }

  const camera = new THREE.PerspectiveCamera(27, 1.45, 1, 700);
  let t = 0, userYaw = 0, userPitch = 0, dragging = false;
  // Full-bleed framing: the massif is fitted into a target rectangle of the canvas (CSS px) by moving the camera
  // back and shifting the projection window, so the orbit pivot always lands in the middle of that rectangle.
  const TARGET = new THREE.Vector3(2, 20, 0);
  const BASE_DIST = 132, FIT_HALF_W = 57, FIT_HALF_H = 40;
  let fitDist = BASE_DIST, fogDensity = scene.fog.density;
  function setFrame(W, H, rect) {
    if (!W || !H) return;
    camera.aspect = W / H;
    if (!rect || rect.w < 8 || rect.h < 8) {
      camera.fov = 27; fitDist = BASE_DIST; camera.clearViewOffset();
    } else {
      camera.fov = W / H < 0.9 ? 36 : 27; // portrait phones: a touch wider so the camera stays out of the fog
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      fitDist = Math.max((FIT_HALF_W * H) / (rect.w * tanV), (FIT_HALF_H * H) / (rect.h * tanV));
      camera.setViewOffset(W, H, W / 2 - (rect.x + rect.w / 2), H / 2 - (rect.y + rect.h / 2), W, H);
    }
    camera.near = Math.max(1, fitDist - 160);
    camera.far = fitDist + 460;
    camera.updateProjectionMatrix();
  }
  function orbit(dx, dy) {
    userYaw = Math.max(-1.3, Math.min(1.3, userYaw - dx * 0.008));
    userPitch = Math.max(-0.22, Math.min(0.28, userPitch + dy * 0.005));
  }
  function setDragging(on) { dragging = on; }
  // Screen positions (CSS px of a W×H canvas) of the beacon and the two flags, for the DOM callout pins.
  // Call after render so the camera matrices match the frame on screen. null = marker not shown.
  const _pv = new THREE.Vector3();
  function projectPoint(x, y, z, W, H) {
    _pv.set(x, y, z).project(camera);
    if (_pv.z > 1 || _pv.z < -1) return null;
    return { x: (_pv.x + 1) * 0.5 * W, y: (1 - _pv.y) * 0.5 * H };
  }
  function project(W, H) {
    const out = { now: projectPoint(you.position.x, you.position.y + GEM_Y, you.position.z, W, H), best: null, rival: null };
    for (const id of ['best', 'rival']) {
      const mk = markers.get(id);
      if (mk?.visible) out[id] = projectPoint(mk.position.x, mk.position.y + mk.userData.headY, mk.position.z, W, H);
    }
    return out;
  }
  // true when a canvas point (CSS px) lands on the massif (taps on open sky can close a modal)
  const _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2();
  function hitsMountain(px, py, W, H) {
    _ndc.set((px / W) * 2 - 1, 1 - (py / H) * 2);
    _ray.setFromCamera(_ndc, camera);
    return _ray.intersectObject(massif, false).length > 0;
  }
  function update(dt) {
    t += dt;
    const sway = dragging ? 0 : Math.sin(t * 0.22) * 0.11;
    const a = -0.34 + userYaw + sway;
    const elev = 64 + userPitch * 55;
    camera.position.set(Math.sin(a) * BASE_DIST, elev - TARGET.y, Math.cos(a) * BASE_DIST).normalize().multiplyScalar(fitDist).add(TARGET);
    camera.lookAt(TARGET);
    scene.fog.density = fogDensity * Math.min(1, BASE_DIST / fitDist);
    // beacon: gem bobs and spins, halo breathes, rings spread out along the trail and fade
    gem.position.y = GEM_Y + Math.sin(t * 3.2) * 0.7;
    halo.position.y = gem.position.y;
    gem.rotation.y = t * 1.6;
    const breathe = 1 + 0.14 * Math.sin(t * 3.2);
    halo.scale.set(13 * breathe, 13 * breathe, 1);
    beamMat.opacity = 0.26 + 0.1 * Math.sin(t * 3.2);
    for (const r of rings) {
      const k = ((t * 0.62) + r.userData.phase) % 1;
      r.scale.setScalar(1 + k * 3.2);
      r.material.opacity = 0.9 * (1 - k);
    }
    for (const mk of markers.values()) { const hd = mk.userData.head; hd.position.y = mk.userData.h + Math.sin(t * 2.4 + mk.position.x) * 0.25; hd.lookAt(camera.position); }
    // Twinkling warm camp lanterns
    for (const l of lanternSprites) {
      const pulse = 0.85 + 0.2 * Math.sin(t * 3.4 + l.userData.phase);
      l.scale.setScalar((l.userData.phase === 0 ? 7.5 : 5.5) * pulse);
    }
    // Tiny climbers inching up the route
    if (currentMountain) {
      for (const c of climberAgents) {
        c.frac = (c.frac + c.spd * dt) % 0.88;
        const alt = c.minAlt + (c.maxAlt - c.minAlt) * c.frac;
        const [u, v] = routeUV(alt, currentMountain);
        c.sp.position.copy(surfacePoint(u, v, 2.8, currentMountain));
      }
    }
    // Wheeling Himalayan choughs
    for (const b of birdList) {
      b.ang += b.spd * dt;
      b.b.position.set(Math.cos(b.ang) * b.rad - 6, b.y + Math.sin(b.ang * 2) * 1.4, Math.sin(b.ang) * b.rad + 12);
      b.b.rotation.y = -b.ang;
      const flap = Math.sin(t * 9 + b.ang * 3) * 0.45;
      b.wL.rotation.z = flap; b.wR.rotation.z = -flap;
    }
    valleyClouds.update(dt);
    shoulderClouds.update(dt * 1.35);
    snow.update(dt);
    plume?.update(dt);
  }
  return { scene, camera, update, set, orbit, setDragging, setFrame, project, hitsMountain, getCampPins: () => activeCampPins.map((c) => ({ ...c })) };
}
