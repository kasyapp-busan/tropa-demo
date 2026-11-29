// Visual layer: lanes, movers, props, player animation, effects, sky. Reads world + sim; never mutates them.
import * as THREE from '../vendor/three.module.min.js';
import { COLS, DECO, moverX, seracState, windState, isPlatformLane, FLAG_6650_LANE, SUMMIT_LANE, GATE_LANE, queueMoving } from './world.js';
import { HOP_TIME } from './sim.js';
import { makePropMesh, getPropGeometry, FACES_PLUS_X } from './props.js';
import { createBatch, placeMatrix } from './batch.js';
import { altitudeAt, BIOMES, BASE_ALT, M_PER_LANE } from './world.js';
import { PALETTE } from './palette.js';
import { KASYM_BEST_LANE } from './personal.js';

const AHEAD = 6, BEHIND = 6;

// Ground colour sets: [top colours…] (per-cell variation), side tint
const GROUNDS = {
  moraine: ['#B3AAA1', '#A49A90', '#9C948C', '#C2BAB0', '#FFFBF5', '#F1EEE9'],
  snow: ['#FFFBF5', '#F6F4F2', '#EEF2F7', '#FFFFFF', '#F1EEF4'],
  ice: ['#DDEBF6', '#CFE3F3', '#E6F1F9', '#C9DEEF', '#F2F8FC'],
  blueice: ['#CFE3F3', '#BCD6EC', '#DCEAF6', '#B6D2EA', '#E8F2FA'],
  yellowrock: ['#CDB98A', '#C2AC7B', '#D8C79C', '#FFFBF5', '#B9A274', '#F4EEE3'],
  scree: ['#9C948C', '#8C8279', '#A8A097', '#E3ECF8', '#857D76'],
  camp: ['#B9B2A8', '#AFA597', '#C9C1B4', '#FFFBF5'],
  glass: ['#93CDF2', '#86C4EE', '#A2D6F5', '#7FBFEA', '#B0DDF7'], // glassy slide ice
};
const SKIES = {
  day: ['#89BCE8', '#CBE0F5', '#F7DEE6'],
  dawn: ['#6D9FD3', '#D8C7DE', '#FAE4DE'],
  late: ['#6D9FD3', '#D8C7DE', '#FAE4DE'],
  dusk: ['#39578B', '#8883B0', '#EDC8D5'],
  night: ['#0D1933', '#1C3159', '#484C78'],
  sunrise: ['#39578B', '#C9A9C9', '#FAD7C4'],
};

function hash2(a, b) { let h = Math.imul(a * 73856093 ^ b * 19349663, 2654435761); h ^= h >>> 13; return ((h >>> 0) % 1000) / 1000; }


// radial glow texture (headlamps) — drawn once
let _glowTex = null;
const makeGlowTex = () => _glowTex || (_glowTex = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const cx = cv.getContext('2d'); const gr = cx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,243,214,1)'); gr.addColorStop(0.4, 'rgba(255,236,190,0.45)'); gr.addColorStop(1, 'rgba(255,236,190,0)');
  cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})());
let _glowMat = null;
const glowMatFn = () => _glowMat || (_glowMat = new THREE.SpriteMaterial({ map: makeGlowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8, fog: false }));

// Named places along the route (real South Col landmarks), shown as signposts
const laneAt = (alt) => Math.round((alt - BASE_ALT) / M_PER_LANE);
export const SIGNS = new Map([
  [1, { text: 'EVEREST BASE CAMP 5364 m', side: 1, color: '#8F263F', big: true }],
  [44, { text: 'Ледопад Кхумбу', side: -1, color: '#5B8FD0' }],
  [laneAt(5900), { text: 'Попкорн-поле', side: 1, color: '#5B8FD0' }],
  [121, { text: 'Лагерь I · 6 065 м', side: -1, color: '#E8955F' }],
  [125, { text: 'Западный цирк', side: 1, color: '#5B8FD0' }],
  [181, { text: 'Лагерь II · 6 400 м', side: -1, color: '#E8955F' }],
  [185, { text: 'Стена Лхоцзе', side: 1, color: '#5B8FD0' }],
  [313, { text: 'Лагерь III · 7 162 м', side: -1, color: '#E8955F' }],
  [317, { text: 'Жёлтый пояс', side: 1, color: '#C9A24F' }],
  [laneAt(7800), { text: 'Женевский отрог', side: -1, color: '#5E6690' }],
  [446, { text: 'Южное седло · 7 950 м', side: 1, color: '#E8955F' }],
  [laneAt(8400), { text: 'Балкон · 8 400 м', side: -1, color: '#5E6690' }],
  [laneAt(8750), { text: 'Южная вершина', side: 1, color: '#5E6690' }],
  [laneAt(8790), { text: 'Ступень Хиллари', side: -1, color: '#5E6690' }],
  [600, { text: 'Вершина · 8 848 м', side: 1, color: '#F2C872', big: true }],
]);

// Shared box geometries / materials for small static pieces (created once, never per lane)
const _geo = new Map(), _mat = new Map();
function sgeo(w, h, d) { const k = `${w},${h},${d}`; let g = _geo.get(k); if (!g) { g = new THREE.BoxGeometry(w, h, d); g.userData.shared = true; _geo.set(k, g); } return g; }
function smat(hex) { let m = _mat.get(hex); if (!m) { m = new THREE.MeshLambertMaterial({ color: hex }); _mat.set(hex, m); } return m; }
let _shineMat = null;

function signPost(text, x, color = '#F4F1EA', big = false) {
  const grp = new THREE.Group();
  const pole = new THREE.Mesh(sgeo(0.05, 1.3, 0.05), smat('#8C6A4A')); pole.position.y = 0.65;
  const cloth = new THREE.Mesh(sgeo(0.42, 0.26, 0.03), smat(color)); cloth.position.set(0.23, 1.12, 0);
  grp.add(pole, cloth);
  const cv = document.createElement('canvas'); cv.width = (big ? 512 : 320) * 2; cv.height = 128;
  const cx = cv.getContext('2d'); cx.scale(2, 2); cx.fillStyle = big ? 'rgba(122,35,56,0.95)' : 'rgba(250,246,240,0.92)'; cx.beginPath(); cx.roundRect(2, 6, cv.width / 2 - 4, 52, 14); cx.fill();
  cx.fillStyle = big ? '#FFFBF5' : '#182744'; cx.font = `700 ${big ? 28 : 26}px -apple-system, Segoe UI, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(text, cv.width / 4, 33);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false })); sp.userData.ownTex = true;
  const w = (cv.width / cv.height) * 0.4; sp.scale.set(w, 0.4, 1); sp.position.set(0.25, 1.7, 0); grp.add(sp);
  grp.position.set(x, 0, 0);
  return grp;
}

// Small non-blocking ground details so no cell looks empty (stones, snow tufts, cracks, route wands, cairns)
const TRACK = { moraine: '#968C82', snow: '#E4E8EF', ice: '#C3D8EA', blueice: '#AFCBE3', yellowrock: '#BBA67A', scree: '#8A827B' };
const STONES = { moraine: ['#8C8279', '#9C948C', '#7A7068'], scree: ['#857D76', '#6E6862'], yellowrock: ['#B9A274', '#A58F63'], snow: ['#87A1C1', '#9CB0CC'], ice: ['#8FBDDF', '#A9CDE8'], blueice: ['#7FAAD3', '#94BBDD'], camp: ['#8C8279', '#9C948C'] };
function addDetails(batch, lane, n, platform, span = DECO) {
  if (platform) {
    // icicles / snow on crevasse lips
    for (let x = -span; x <= span; x++) if (hash2(x, n * 5) < 0.35) batch.addBox(x - 0.04 + (hash2(n, x) - 0.5) * 0.6, -0.32, 0.4, 0.07, 0.3, 0.05, '#DCEBF7');
    return;
  }
  const ground = lane.type === 'camp' ? 'camp' : lane.ground;
  const stones = STONES[ground] || STONES.snow;
  const snowy = ['snow', 'ice', 'blueice'].includes(ground);
  for (let x = -span; x <= span; x++) {
    if (lane.obstacles.has(x)) continue;
    const r = hash2(x * 13, n * 7), r2 = hash2(n * 11, x * 3);
    const ox = x + (r2 - 0.5) * 0.6, oz = (r - 0.5) * 0.6;
    if (r < 0.28) { // little stones
      const k = 1 + Math.floor(r2 * 3);
      for (let i = 0; i < k; i++) { const sz = 0.06 + hash2(x + i, n) * 0.09; batch.addBox(ox + i * 0.11 - 0.1, 0, oz + (i % 2) * 0.08, sz, sz * 0.7, sz, stones[i % stones.length]); }
    } else if (r < 0.42 && snowy) { // snow tufts / sastrugi
      batch.addBox(ox - 0.18, 0, oz - 0.05, 0.36, 0.05, 0.12, '#FFFFFF'); batch.addBox(ox - 0.08, 0.05, oz - 0.03, 0.18, 0.04, 0.08, '#FFFFFF');
    } else if (r < 0.52 && (ground === 'ice' || ground === 'blueice')) { // cracks in the ice
      batch.addBox(ox - 0.3, 0.003, oz, 0.6, 0.006, 0.03, '#6E9CC8', false); batch.addBox(ox + 0.1, 0.003, oz - 0.15, 0.03, 0.006, 0.3, '#6E9CC8', false);
    } else if (r < 0.56 && !snowy) { // snow patch on rock
      batch.addBox(ox - 0.22, 0.002, oz - 0.18, 0.44, 0.02, 0.36, '#FFFBF5', false);
    }
  }
  // section-specific features
  if (lane.biome === 'yellow_band') for (const side of [-1, 1]) if (hash2(n, side * 17) < 0.6) { // layered limestone ledges
    const x0 = side * (COLS + 1.2);
    for (let k = 0; k < 3; k++) batch.addBox(x0 - 0.7 + k * 0.12 * side, k * 0.18, -0.45, 1.4 - k * 0.25, 0.18, 0.9, k % 2 ? '#CDB98A' : '#B39A68');
    batch.addBox(x0 - 0.45, 0.54, -0.3, 0.9, 0.05, 0.6, '#FFFBF5');
  }
  if (lane.biome === 'death_zone' || lane.biome === 'south_col') {
    if (hash2(n, 61) < 0.4) { const x = (hash2(n, 62) - 0.5) * 2 * (COLS + 2); batch.addBox(x - 0.18, 0, -0.06, 0.36, 0.12, 0.12, '#E87A4A'); batch.addBox(x + 0.18, 0.02, -0.04, 0.05, 0.08, 0.08, '#C9D2DC'); } // abandoned O₂ bottle
    for (const side of [-1, 1]) if (hash2(n, side * 23) < 0.5) { batch.addBox(side * (COLS + 1.6) - 0.6, 0, -0.5, 1.2, 0.5, 1.0, '#EEF3FA'); batch.addBox(side * (COLS + 1.6) - 0.6 + side * 0.2, 0.5, -0.5, 1.2, 0.12, 1.0, '#FFFFFF'); } // cornice
  }
  if (lane.biome === 'icefall' && hash2(n, 31) < 0.3) { // ladders leaning on ice walls
    const side = hash2(n, 32) < 0.5 ? -1 : 1, x = side * (COLS + 1.1);
    for (const dz of [-0.2, 0.2]) batch.addBox(x - 0.03, 0, dz, 0.06, 1.3, 0.04, '#C9D2DC');
    for (let k = 1; k < 6; k++) batch.addBox(x - 0.03, k * 0.22, -0.2, 0.06, 0.03, 0.44, '#9AA7B6');
  }
  if (lane.biome === 'summit') for (let k = 0; k < 8; k++) { const x = (hash2(n, k) - 0.5) * 12; batch.addBox(x, 0.02, (hash2(k, n) - 0.5) * 0.8, 0.22, 0.02, 0.3, PALETTE.prayerFlags[k % 5], false); } // khatas and flags on the snow

  // bamboo route wands with orange flags along the route edges (real Everest markers)
  if (['safe', 'safe_ice', 'rope', 'rope_flag', 'safe_rock'].includes(lane.type) && hash2(n, 41) < 0.45) {
    const side = hash2(n, 43) < 0.5 ? -1 : 1, x = side * (COLS + 0.45);
    batch.addBox(x - 0.015, 0, -0.1, 0.03, 0.85, 0.03, '#C9A26A');
    batch.addBox(x + 0.015, 0.68, -0.1, 0.2, 0.13, 0.015, '#E8754A', false);
  }
  // stone cairns at Base Camp and camps
  if ((lane.biome === 'base_camp' || lane.type === 'camp') && hash2(n, 77) < 0.35) {
    const x = (hash2(n, 78) < 0.5 ? -1 : 1) * (COLS + 1.5);
    batch.addBox(x - 0.2, 0, -0.2, 0.4, 0.14, 0.4, '#9C948C'); batch.addBox(x - 0.15, 0.14, -0.15, 0.3, 0.12, 0.3, '#B3AAA1'); batch.addBox(x - 0.1, 0.26, -0.1, 0.2, 0.1, 0.2, '#8C8279'); batch.addBox(x - 0.06, 0.36, -0.06, 0.12, 0.08, 0.12, '#FFFBF5');
  }
}

// ---------- Easter egg scenery ----------
// snowman in her striped scarf and pink fluffy earmuffs (x = centre column)
function addSnowman(batch, sx) {
  const B = (x, y, z, w, h, d, c, sh) => batch.addBox(sx + x, y, z, w, h, d, c, sh);
  B(-0.26, 0, -0.26, 0.52, 0.42, 0.52, '#FFFFFF'); B(-0.2, 0.42, -0.2, 0.4, 0.32, 0.4, '#F7F9FC');
  B(-0.22, 0.72, -0.22, 0.44, 0.06, 0.44, '#EADBC4'); B(-0.22, 0.78, -0.22, 0.44, 0.05, 0.44, '#A67C5B');
  B(0.05, 0.5, 0.21, 0.09, 0.08, 0.03, '#EADBC4'); B(0.05, 0.58, 0.21, 0.09, 0.07, 0.03, '#A67C5B'); B(0.05, 0.65, 0.21, 0.09, 0.08, 0.03, '#EADBC4');
  B(-0.15, 0.83, -0.15, 0.3, 0.28, 0.3, '#FFFFFF');
  B(-0.09, 0.99, 0.15, 0.04, 0.04, 0.02, '#2B2B33'); B(0.05, 0.99, 0.15, 0.04, 0.04, 0.02, '#2B2B33');
  B(-0.025, 0.92, 0.15, 0.05, 0.05, 0.13, '#E8955F');
  B(-0.06, 0.87, 0.15, 0.12, 0.02, 0.01, '#2B2B33');
  B(-0.02, 0.6, 0.2, 0.04, 0.04, 0.02, '#2B2B33'); B(-0.02, 0.5, 0.2, 0.04, 0.04, 0.02, '#2B2B33');
  B(-0.47, 0.62, -0.02, 0.27, 0.03, 0.03, '#8C6A4A'); B(0.2, 0.62, -0.02, 0.27, 0.03, 0.03, '#8C6A4A'); B(0.42, 0.62, -0.02, 0.03, 0.1, 0.03, '#8C6A4A');
  B(-0.21, 0.9, -0.08, 0.07, 0.15, 0.15, '#F2A7C0'); B(0.14, 0.9, -0.08, 0.07, 0.15, 0.15, '#F2A7C0'); B(-0.17, 1.1, -0.02, 0.34, 0.03, 0.04, '#E58FAE');
}
// a heart pressed into the snow next to Kasym's flag
function addSnowHeart(batch, cx) {
  const rows = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'], c = 0.09;
  rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === 'X') batch.addBox(cx + (i - 3.5) * c, 0.125, -0.27 + j * c, c, 0.025, c, (i + j) % 2 ? '#E58FAE' : '#D9708F', false); }));
}
// big yeti footprints leading left towards where he hides
function addYetiPrints(batch, x) {
  for (const [dx, dz] of [[-0.18, 0.12], [0.18, -0.22]]) {
    batch.addBox(x + dx - 0.09, 0.002, dz - 0.13, 0.18, 0.012, 0.26, '#B5C6DC', false);
    for (let t = 0; t < 3; t++) batch.addBox(x + dx - 0.09 + t * 0.065, 0.002, dz - 0.21, 0.05, 0.012, 0.06, '#B5C6DC', false);
  }
}
function makeYeti() {
  const g = new THREE.Group();
  const fur = new THREE.MeshLambertMaterial({ color: '#EEF1F6' }), furB = new THREE.MeshLambertMaterial({ color: '#DCE3EE' });
  const face = new THREE.MeshLambertMaterial({ color: '#9DB0C8' }), dark = new THREE.MeshLambertMaterial({ color: '#22263A' });
  const add = (parent, w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; parent.add(b); return b; };
  add(g, 0.18, 0.3, 0.22, -0.13, 0.15, 0, furB); add(g, 0.18, 0.3, 0.22, 0.13, 0.15, 0, furB);
  add(g, 0.56, 0.62, 0.42, 0, 0.6, 0, fur);
  add(g, 0.4, 0.36, 0.38, 0, 1.08, 0, fur);
  add(g, 0.28, 0.22, 0.04, 0, 1.06, 0.2, face);
  add(g, 0.05, 0.05, 0.02, -0.07, 1.11, 0.225, dark); add(g, 0.05, 0.05, 0.02, 0.07, 1.11, 0.225, dark);
  add(g, 0.1, 0.03, 0.02, 0, 1.0, 0.225, dark);
  const arms = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(side * 0.33, 0.86, 0); g.add(pivot);
    add(pivot, 0.14, 0.5, 0.16, 0, -0.22, 0, furB); arms.push(pivot);
  }
  g.userData.arms = arms;
  return g;
}
// the yeti's lane (first lane at/after world.yetiFrom marked 'yeti'), or null
function yetiLaneOf(world) {
  if (!(world.yetiFrom > 0)) return null;
  for (let k = world.yetiFrom; k < world.yetiFrom + 8; k++) if (world.getLane(k).special === 'yeti') return k;
  return null;
}

export function createView(scene, world, sim, opts = {}) {
  // how far the ground + scenery extend sideways: DECO on phones, wider on iPad landscape / desktop
  let SPAN = Math.max(DECO, Math.ceil(opts.getSpan?.() || DECO));
  const reduced = opts.reducedMotion;
  const root = new THREE.Group();
  scene.add(root);
  const laneViews = new Map();
  const blockGeo = new THREE.BoxGeometry(1, 0.34, 1);
  const blockMat = new THREE.MeshLambertMaterial();
  const plainMat = new THREE.MeshLambertMaterial({ vertexColors: false });
  const c = new THREE.Color();
  const m4 = new THREE.Matrix4();

  // ---------- lane construction ----------
  const perf = { builds: 0, buildMs: 0, buildMax: 0 };
  function buildLane(n) {
    const t0 = performance.now();
    const res = buildLaneInner(n);
    const dtb = performance.now() - t0; perf.builds++; perf.buildMs += dtb; perf.buildMax = Math.max(perf.buildMax, dtb);
    return res;
  }
  function buildLaneInner(n) {
    const lane = world.getLane(n);
    const g = new THREE.Group();
    g.position.z = -n;
    const view = { n, lane, group: g, movers: [], pickups: new Map(), extras: {} };
    const platform = isPlatformLane(lane.type);
    const pal = GROUNDS[lane.type === 'camp' ? 'camp' : lane.ground] || GROUNDS.snow;
    const cols = SPAN * 2 + 1;
    const blocks = new THREE.InstancedMesh(blockGeo, blockMat, cols);
    blocks.receiveShadow = true;
    let i = 0;
    for (let x = -SPAN; x <= SPAN; x++) {
      let y = -0.17, hex;
      const r = hash2(n, x);
      if (lane.type === 'slide') { hex = pal[Math.floor(r * pal.length)]; if (Math.abs(x) > COLS) { hex = '#E3F1FA'; y += 0.04 + r * 0.06; } }
      else if (platform) {
        if (lane.type === 'stream') { hex = r < 0.5 ? '#9CC6E4' : '#8FBDDF'; y = -0.32; }
        else { hex = r < 0.5 ? '#3E5F8F' : '#355585'; y = -0.95; }
      } else {
        hex = pal[Math.floor(r * pal.length)];
        if (Math.abs(x) > COLS) y += 0.04 + r * 0.08; // edges slightly raised, rugged
        // the trodden route: a compacted track following the guaranteed path (real trail = gentle guidance)
        if (n > 0 && x === world.pathAt(n) && !['camp', 'gate_closed'].includes(lane.type)) hex = TRACK[lane.ground] || '#E9ECF2';
        if (lane.type === 'gate_closed') hex = '#E3ECF8';
      }
      c.set(hex).offsetHSL(0, 0, (hash2(x, n * 3) - 0.5) * 0.03);
      m4.makeTranslation(x, y, 0);
      blocks.setMatrixAt(i, m4); blocks.setColorAt(i, c); i++;
    }
    blocks.instanceMatrix.needsUpdate = true; blocks.instanceColor.needsUpdate = true;
    g.add(blocks);

    if (platform && lane.type !== 'stream') {
      // crevasse lips: snow edges hanging over the gap
      const lip = new THREE.Mesh(sgeo(SPAN * 2 + 1, 0.1, 0.12), smat('#E8F2FA'));
      lip.position.set(0, -0.05, 0.46); g.add(lip);
      const lip2 = lip.clone(); lip2.position.z = -0.46; g.add(lip2);
    }
    if (lane.type === 'stream') {
      const shine = new THREE.Mesh(sgeo(SPAN * 2 + 1, 0.02, 0.08), _shineMat || (_shineMat = new THREE.MeshBasicMaterial({ color: '#E6F3FB', transparent: true, opacity: 0.7 })));
      shine.position.set(0, -0.14, 0.12); g.add(shine); view.extras.shine = shine;
    }
    if (lane.type === 'queue') {
      // the fixed rope the queue is clipped to, with anchor stakes
      const rope = new THREE.Mesh(sgeo(SPAN * 2 + 1, 0.035, 0.035), smat('#D4574E'));
      rope.position.set(0, 0.55, -0.12); g.add(rope);
    }
    if (lane.type === 'rope' || lane.type === 'rope_flag') {
      const rope = new THREE.Mesh(sgeo(SPAN * 2 + 1, 0.035, 0.035), smat(n % 2 ? '#D4574E' : '#5B8FD0'));
      rope.position.set(0, 0.07, -0.32); g.add(rope);
    }
    if (lane.type === 'serac') {
      const flagMat = new THREE.MeshLambertMaterial({ color: '#F4F1EA' }); view.extras.flagMat = flagMat;
      const mk = (x) => { const pole = new THREE.Group(); const p = new THREE.Mesh(sgeo(0.06, 1.1, 0.06), smat('#F4F1EA')); p.position.y = 0.55; const f = new THREE.Mesh(sgeo(0.32, 0.2, 0.03), flagMat); f.position.set(0.17 * Math.sign(-x), 0.98, 0); pole.add(p, f); pole.position.set(x, 0, -0.38); g.add(pole); return f; };
      view.extras.flags = [mk(-COLS - 0.75), mk(COLS + 0.75)];
      const avalanche = new THREE.Group();
      const core = makePropMesh('serac_tall'); if (core) { core.scale.set(1.1, 0.75, 0.9); avalanche.add(core); }
      for (let k = 0; k < 10; k++) { const p = new THREE.Mesh(sgeo(0.28, 0.28, 0.28), smat('#FFFFFF')); p.position.set((k % 5 - 2) * 0.3, 0.2 + (k > 4 ? 0.45 : 0), (k % 3 - 1) * 0.3); avalanche.add(p); }
      avalanche.visible = false; g.add(avalanche); view.extras.avalanche = avalanche;
    }
    if (lane.type === 'wind') {
      const streaks = [];
      const streakMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0 }); view.extras.streakMat = streakMat;
      for (let k = 0; k < 14; k++) { const s = new THREE.Mesh(sgeo(0.5, 0.03, 0.03), streakMat); s.position.set((k / 14) * 17 - 8.5, 0.2 + (k % 4) * 0.25, (k % 3 - 1) * 0.3); g.add(s); streaks.push(s); }
      view.extras.streaks = streaks;
    }

    // ---- static scenery: everything that doesn't move goes into ONE merged mesh per lane ----
    const batch = createBatch();
    const place = (kind, x, scale = 1, rot = 0, y = 0) => {
      const e = getPropGeometry(kind); if (!e) return;
      batch.addGeometry(e.geometry, placeMatrix(x, y, 0, rot, scale));
    };
    for (const [x, kind] of lane.obstacles) {
      if (kind === 'tent_mess_tail' || kind === 'snowman') continue;
      const rot = (hash2(n, x * 5) < 0.5 ? 0 : Math.PI / 2) * (kind.startsWith('tent') ? 1 : hash2(x, n));
      place(kind, kind === 'tent_mess' ? x + 0.5 : x, 1, kind === 'tent_mess' ? 0 : rot);
    }
    for (const d of lane.deco) {
      if (lane.special === 'yeti' && d.x === -(COLS + 1)) continue; // keep his spot clear
      const sc = 0.85 + hash2(d.x, n) * 0.35;
      place(d.kind, d.x + (hash2(n, d.x) - 0.5) * 0.3, sc, hash2(d.x * 7, n) * Math.PI * 2);
    }
    // wide screens: keep the valley going past DECO with the same lane's scenery kinds (deterministic per cell)
    if (SPAN > DECO && lane.deco.length) for (let c = DECO + 1; c <= SPAN; c++) for (const side of [-1, 1]) {
      const x = side * c;
      if (hash2(n * 7 + 3, x) < 0.55) { const kind = lane.deco[Math.floor(hash2(x, n * 13) * lane.deco.length)].kind; place(kind, x + (hash2(n, x) - 0.5) * 0.3, 0.85 + hash2(x, n) * 0.35, hash2(x * 7, n) * Math.PI * 2); }
    }
    // far "valley walls" for depth: big ice towers / rock ribs at the outermost columns
    if (!platform) for (const side of [-1, 1]) {
      if (hash2(n * 3, side) < 0.7) {
        const wall = ['icefall', 'lhotse', 'cwm', 'camp1', 'camp2', 'camp3'].includes(lane.biome) ? 'serac_tall' : lane.biome === 'death_zone' || lane.biome === 'summit' ? 'ice_block_b' : 'boulder_c';
        place(wall, side * (SPAN + 0.2), 1.2 + hash2(n, side * 9) * 0.6, hash2(side, n) * 6.28);
      }
    }
    if (lane.type === 'slide') {
      // long white glints and a few blue cracks: reads as polished, slippery ice
      for (let x = -COLS; x <= COLS; x++) {
        if (lane.obstacles.has(x)) continue;
        const r = hash2(x * 5, n * 3);
        if (r < 0.55) batch.addBox(x - 0.32 + r * 0.2, 0.004, -0.3 + hash2(n, x) * 0.5, 0.42 + r * 0.3, 0.006, 0.05, '#F4FBFF', false);
        if (r > 0.8) batch.addBox(x - 0.2, 0.004, -0.1, 0.03, 0.006, 0.36, '#6FA6D6', false);
      }
    } else addDetails(batch, lane, n, platform, SPAN);
    if (lane.type === 'queue') for (let x = -SPAN; x <= SPAN; x += 3) { batch.addBox(x - 0.03, 0, -0.15, 0.06, 0.62, 0.06, '#C9D2DC'); }
    if (lane.obstacles.get(2) === 'snowman') addSnowman(batch, 2);
    if (n === KASYM_BEST_LANE) addSnowHeart(batch, COLS - 0.05);
    const yl = yetiLaneOf(world);
    if (yl && n < yl && n >= yl - 3 && !platform) addYetiPrints(batch, -4.0 + (yl - n) * 1.15);
    if (lane.special === 'flag_6650') place('flag_6650', COLS + 0.8, 1.15);
    if (lane.special === 'summit') place('summit_tripod', 0.5, 1.2);
    if (lane.special === 'gate') {
      batch.addBox(-COLS - 1, 0.52, 0.27, COLS * 2 + 2, 0.06, 0.06, '#8F263F');
      for (let k = -COLS - 1; k <= COLS + 1; k++) batch.addBox(k - 0.11, 0.3, 0.29, 0.22, 0.24, 0.02, PALETTE.prayerFlags[(k + 10) % 5]);
    }
    // prayer-flag strings over camps and some Base Camp lanes (merged, no extra draw calls)
    if ((n < -4 || n > 3) && ((lane.type === 'camp' && hash2(n, 99) < 0.6) || (lane.biome === 'base_camp' && lane.type === 'safe' && hash2(n, 99) < 0.22))) {
      const y0 = 1.7, x0 = -DECO + 1.5, x1 = DECO - 1.5, N = 30;
      for (let k = 0; k <= N; k++) {
        const u = k / N, x = x0 + (x1 - x0) * u, y = y0 - Math.sin(u * Math.PI) * 0.45;
        batch.addBox(x - 0.27, y - 0.012, -0.46, 0.54, 0.024, 0.024, '#8C6A4A', false);
        if (k > 0 && k < N) batch.addBox(x - 0.16, y - 0.31, -0.455, 0.32, 0.29, 0.015, PALETTE.prayerFlags[k % 5], false);
      }
      place('prayer_pole', x0, 1, 0); place('prayer_pole', x1, 1, 0);
      // (poles are placed at z=0 of the lane; the string hangs at the back edge)
    }
    const staticMesh = batch.build();
    if (staticMesh) g.add(staticMesh);

    // animated / special items stay separate
    for (const [x, kind] of lane.pickups) {
      const mesh = makePropMesh(kind); if (!mesh) continue;
      mesh.castShadow = false;
      mesh.position.set(x, 0.12, 0); g.add(mesh); view.pickups.set(x, mesh);
    }
    for (const f of (opts.getFlags?.() || [])) {
      if (f.lane !== n) continue;
      g.add(signPost(f.label, f.side * (COLS + 0.85), f.color));
    }
    const sign = SIGNS.get(n);
    if (sign) g.add(signPost(sign.text, sign.side * (COLS + 1.3), sign.color, sign.big));
    if (lane.special === 'yeti') { const y = makeYeti(); y.position.set(-(COLS + 0.8), 0, -0.1); y.scale.setScalar(1.15); y.rotation.y = 0.5; g.add(y); view.extras.yeti = y; }
    if (lane.special === 'dog') { const dog = makePropMesh('dog'); if (dog) { dog.position.set(COLS + 0.9, 0, 0); dog.rotation.y = -Math.PI / 2; g.add(dog); view.extras.dog = dog; } }

    // movers
    if (lane.movers) {
      for (const m of lane.movers) {
        const kind = m.kind;
        const mesh = makePropMesh(kind); if (!mesh) continue;
        const holder = new THREE.Group(); holder.add(mesh);
        if (FACES_PLUS_X.has(kind) && lane.dir < 0) mesh.rotation.y = Math.PI;
        // scale walkers so their length matches the lane spec
        if (kind.startsWith('ladder') || kind === 'ice_floe') { const sz = mesh.userData.size; if (sz && sz[0] > 0) mesh.scale.x = m.len / sz[0]; holder.position.y = kind === 'ice_floe' ? -0.18 : -0.02; }
        if (kind === 'climber_night') { const glow = new THREE.Sprite(glowMatFn()); glow.scale.set(1.4, 1.4, 1); glow.position.set(lane.dir * 0.3, 0.9, 0); holder.add(glow); }
        g.add(holder);
        view.movers.push({ m, holder, mesh, phase: hash2(n, Math.round(m.x0 * 10)) * 6.28 });
        if (lane.type === 'queue') holder.position.z = 0.05;
      }
    }
    root.add(g);
    laneViews.set(n, view);
    return view;
  }

  function disposeLane(view) {
    root.remove(view.group);
    view.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh && o.geometry && o.geometry !== blockGeo && !o.userData.shared && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isSprite && o.material.map && o.userData.ownTex) { o.material.map.dispose(); o.material.dispose(); } });
    view.extras.flagMat?.dispose(); view.extras.streakMat?.dispose();
    laneViews.delete(view.n);
  }

  // ---------- player ----------
  const player = opts.player; // { root, body }
  root.add(player.root);
  let facingAngle = Math.PI, landSquash = 0, deathAnim = null, bumpT = 0, bumpDir = null, slideLean = 0, ropeT = 0;
  const FACING = { up: Math.PI, down: 0, left: -Math.PI / 2, right: Math.PI / 2 };

  // ---------- effects ----------
  const fx = [];
  const fxGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  const fxMats = {};
  const fxMat = (hex) => fxMats[hex] || (fxMats[hex] = new THREE.MeshLambertMaterial({ color: hex }));
  function burst(x, y, z, hex, count, speed = 1.6, up = 1.8, life = 0.45, size = 1) {
    for (let k = 0; k < count; k++) {
      const p = new THREE.Mesh(fxGeo, fxMat(hex));
      p.scale.setScalar(size * (0.7 + Math.random() * 0.6));
      p.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      root.add(p);
      fx.push({ p, vx: Math.cos(a) * speed * (0.4 + Math.random()), vz: Math.sin(a) * speed * (0.4 + Math.random()), vy: up * (0.6 + Math.random() * 0.6), life, t: 0 });
    }
  }
  const prints = [];
  const printGeo = new THREE.BoxGeometry(0.1, 0.01, 0.14);
  const printMat = new THREE.MeshBasicMaterial({ color: '#B8C7DA', transparent: true, opacity: 0.55 });
  let printSide = 0;
  function footprint(x, z) {
    // pooled: reuse the oldest print once 40 exist (no new meshes/materials per step)
    let o;
    if (prints.length >= 40) { o = prints.shift(); o.p.visible = true; }
    else { o = { p: new THREE.Mesh(printGeo, printMat.clone()) }; root.add(o.p); }
    printSide ^= 1;
    o.p.position.set(x + (printSide ? 0.08 : -0.08), 0.005, z + 0.1); o.t = 0; o.p.material.opacity = 0.55;
    prints.push(o);
  }

  // lammergeier (swoop on death by vulture, and a warning shadow)
  const bird = makePropMesh('lammergeier') || new THREE.Group();
  const birdHolder = new THREE.Group(); birdHolder.add(bird); birdHolder.visible = false; root.add(birdHolder);
  let birdAnim = null;

  // ambient: falling snow (Points, 1 draw call) and a flock of choughs crossing now and then
  const SNOW_N = 260;
  const snowGeo = new THREE.BufferGeometry();
  const snowPos = new Float32Array(SNOW_N * 3);
  for (let i = 0; i < SNOW_N; i++) { snowPos[i * 3] = (Math.random() - 0.5) * 18; snowPos[i * 3 + 1] = Math.random() * 6; snowPos[i * 3 + 2] = (Math.random() - 0.5) * 18; }
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: '#FFFFFF', size: 0.07, transparent: true, opacity: 0, depthWrite: false }));
  snow.frustumCulled = false; root.add(snow);
  const flock = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), new THREE.MeshLambertMaterial({ color: '#22252E' }));
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.22), body.material); wingL.position.z = 0.12;
    const wingR = wingL.clone(); wingR.position.z = -0.12;
    const beak = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.03), new THREE.MeshLambertMaterial({ color: '#E9C24F' })); beak.position.x = 0.1;
    b.add(body, wingL, wingR, beak); b.userData.wings = [wingL, wingR];
    b.position.set(-i * 0.35, (i % 2) * 0.2, (i % 3) * 0.3); flock.add(b);
  }
  flock.visible = false; root.add(flock);
  let flockT = 6;

  // ---------- Icefall avalanche: a churning wall of snow blocks and powder that rolls up the lanes ----------
  const AV_N = 150, AV_P = 18;
  const aval = new THREE.Group(); aval.visible = false; root.add(aval);
  const avBlocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: '#FFFFFF' }), AV_N);
  const avPowder = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: '#F4F8FC', transparent: true, opacity: 0.35, depthWrite: false }), AV_P);
  avBlocks.frustumCulled = avPowder.frustumCulled = false; avBlocks.castShadow = true;
  aval.add(avBlocks, avPowder);
  const avSeed = Array.from({ length: AV_N + AV_P }, (_, i) => [hash2(i, 3), hash2(7, i), hash2(i * 3, 11), hash2(13, i * 5)]);
  const avTint = new THREE.Color();
  for (let i = 0; i < AV_N; i++) { avTint.set(avSeed[i][3] < 0.25 ? '#DCEAF6' : avSeed[i][3] < 0.4 ? '#C9E3F4' : '#FFFFFF'); avBlocks.setColorAt(i, avTint); }
  let avalRise = 0, avalFade = 1;
  const q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  function updateAvalanche(dt, t) {
    const ch = sim.state.chase;
    if (!ch || !aval.visible) return;
    if (ch.phase === 'done') { avalFade = Math.max(0, avalFade - dt * 0.7); if (avalFade <= 0) { aval.visible = false; return; } }
    avalRise = Math.min(1, avalRise + dt / 1.2);
    aval.position.z = -ch.front;
    const w = SPAN + 2;
    for (let i = 0; i < AV_N; i++) {
      const [a, b, c, d] = avSeed[i];
      const row = i % 5, x = -w + a * 2 * w, sz = (0.5 + b * 0.6) * (1 + row * 0.12);
      const churn = t * (3 + c * 3) + d * 6.28;
      // front row tumbles over itself; rows behind are bigger and stack higher (a solid snow front)
      v3.set(x, (Math.abs(Math.sin(churn)) * (row === 0 ? 0.5 : 0.25) + row * 0.42 + sz / 2) * avalRise * avalFade - 0.25, 0.15 + row * 0.55 + c * 0.35);
      e3.set(churn * 0.7, b * 3, churn * 0.4); q4.setFromEuler(e3); s3.setScalar(sz * (0.3 + 0.7 * avalFade));
      m4.compose(v3, q4, s3); avBlocks.setMatrixAt(i, m4);
    }
    for (let j = 0; j < AV_P; j++) {
      const [a, b, c, d] = avSeed[AV_N + j];
      const x = -w + a * 2 * w, sz = 0.9 + b * 0.9, puff = (t * 0.6 + d) % 1;
      v3.set(x + Math.sin(t + d * 6) * 0.3, (2.0 + puff * 1.4 + c * 0.6) * avalRise, 2.2 + c * 1.2 - puff * 0.6);
      q4.identity(); s3.setScalar(sz * (0.6 + puff * 0.6) * avalFade); m4.compose(v3, q4, s3); avPowder.setMatrixAt(j, m4);
    }
    avPowder.material.opacity = 0.35 * avalFade;
    // spray of snow off the front
    if (ch.phase === 'run' && !reduced && Math.random() < 0.5) burst(sim.state.x + (Math.random() - 0.5) * 9, 0.6, -ch.front - 0.2, '#FFFFFF', 2, 1.2, 2.2, 0.5, 1.6);
    avBlocks.instanceMatrix.needsUpdate = true; avPowder.instanceMatrix.needsUpdate = true;
    if (ch.phase === 'run' && Math.abs(ch.front - sim.state.lane) < 6) shake(0.05);
    if (ch.phase === 'warn') shake(0.03);
  }

  // Geneva Spur weather (set by main each frame): 0 calm … 1 whiteout
  let weatherK = 0, weatherPhase = null;
  function setWeather(w) { weatherK = w ? w.k : 0; weatherPhase = w ? w.phase : null; }

  // headlamp for night
  const headlamp = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({ map: typeof document.createElement === 'function' ? makeGlowTex() : null, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  headlamp.rotation.x = -Math.PI / 2; headlamp.position.set(0, 0.02, -1.0); player.root.add(headlamp);

  // ---------- events from sim ----------
  function onEvents(events) {
    const s = sim.state;
    for (const e of events) {
      if (e.type === 'land') {
        landSquash = 1;
        const z = -e.lane;
        const lane = world.getLane(e.lane);
        if (!e.riding) burst(e.x, 0.05, z, lane.ground === 'moraine' || lane.ground === 'scree' ? '#C9C1B4' : '#FFFFFF', reduced ? 2 : 5, 1.1, 1.2, 0.35, 0.8);
        if (['snow', 'ice', 'blueice'].includes(lane.ground) && !e.riding && !isPlatformLane(lane.type)) footprint(e.x, z);
      }
      if (e.type === 'bump') { bumpT = 0.12; bumpDir = e.dir; }
      if (e.type === 'pickup') {
        const v = laneViews.get(e.lane); const mesh = v && v.pickups.get(e.x);
        if (mesh) { mesh.visible = false; }
        const col = { token_flag: '#F2C872', tea_thermos: '#C84664', o2_bottle: '#E87A4A', crampons: '#C9D2DC', sherpa_rope: '#D4574E' }[e.kind] || '#9AA7B6';
        burst(e.x, 0.5, -e.lane, col, e.bonus > 1 ? 16 : 8, 1.4, 2.4, 0.5, e.bonus > 1 ? 1.2 : 0.9);
      }
      if (e.type === 'rope') { burst(e.x, 0.5, -e.lane, '#D4574E', 10, 1.8, 2.6, 0.6); burst(e.x, 0.5, -e.lane, '#F2C872', 10, 1.8, 2.6, 0.6); landSquash = 1; ropeT = 0.5; }
      if (e.type === 'slide') slideLean = 1;
      if (e.type === 'avalanche_warn') { aval.visible = true; avalRise = 0; avalFade = 1; }
      if (e.type === 'avalanche_end') burst(s.x, 1.0, -s.lane, '#F2C872', 18, 2.2, 3.4, 0.9, 1.2);
      if (e.type === 'shield') burst(s.x, 0.6, -s.lane, '#C84664', 12, 2, 2.5, 0.6);
      if (e.type === 'death' && e.cause !== 'gate' && e.cause !== 'summit') startDeath(e.cause);
      if (e.type === 'summit') { for (let k = 0; k < 6; k++) setTimeout(() => burst(s.x + (Math.random() - 0.5) * 3, 1.2, -s.lane - Math.random() * 2, PALETTE.prayerFlags[k % 5], 14, 2.6, 4, 1.2, 1.4), k * 250); }
    }
  }

  function startDeath(cause) {
    const s = sim.state;
    deathAnim = { cause, t: 0 };
    shake(cause === 'serac' ? 0.35 : 0.18);
    if (cause === 'avalanche') burst(s.x, 0.4, -s.lane, '#FFFFFF', reduced ? 6 : 26, 2.8, 3.2, 0.9, 1.6);
    if (cause.startsWith('hit') || cause === 'serac' || cause === 'queue') burst(s.x, 0.4, -s.lane, '#FFFFFF', reduced ? 4 : 14, 2.4, 2.6, 0.6, 1.2);
    if (cause === 'stream') burst(s.x, 0.0, -s.lane, '#9CC6E4', 14, 1.6, 3.2, 0.7, 1.0);
    if (cause === 'vulture') { birdAnim = { t: 0, x: s.x, z: -s.lane }; birdHolder.visible = true; }
  }

  // ---------- Easter egg reactions ----------
  let dogJoy = 0, yetiWave = 0, danceT = 0;
  function hearts(x, y, z, n = 18) {
    for (let k = 0; k < 3; k++) setTimeout(() => burst(x, y, z, ['#E58FAE', '#C84664', '#F2A7C0'][k], Math.ceil(n / 3), 1.6, 3, 0.9, 1.1), k * 140);
  }
  function egg(id) {
    const s = sim.state;
    if (id === 'dog') { dogJoy = 1.3; hearts(COLS + 0.9, 0.7, -3); }
    else if (id === 'snowman') hearts(2, 1.0, 3);
    else if (id === 'dance') { danceT = 1.1; for (let k = 0; k < 4; k++) setTimeout(() => burst(s.x, 1.2, -s.lane, PALETTE.prayerFlags[k], 8, 1.8, 2.6, 0.8), k * 180); }
    else if (id === 'flag6650') hearts(COLS + 0.8, 1.6, -s.lane, 24);
    else if (id === 'yeti') { yetiWave = 3; const yl = yetiLaneOf(world); hearts(-(COLS + 0.8), 1.4, -(yl ?? s.lane)); }
    else hearts(s.x, 1.0, -s.lane, 24);
  }

  // ---------- camera shake ----------
  let shakeAmt = 0;
  function shake(a) { if (!reduced) shakeAmt = Math.max(shakeAmt, a); }

  // ---------- sky / palette (sky band + fog + light mood handled by callbacks) ----------
  let skyKey = null;
  function setSky(key) { if (key === skyKey) return; skyKey = key; opts.onSky?.(key); }

  // ---------- per-frame update ----------
  function update(dt, t) {
    const s = sim.state;
    const k = s.hop >= 0 ? Math.min(1, s.hop) : 1;
    const laneF = s.hop >= 0 ? s.fromLane + (s.toLane - s.fromLane) * k : s.lane;

    // stream lanes in/out of range
    const center = Math.round(laneF);
    for (let n = center - BEHIND; n <= center + AHEAD; n++) if (!laneViews.has(n)) buildLane(n);
    for (const v of [...laneViews.values()]) if (v.n < center - BEHIND - 1 || v.n > center + AHEAD + 1) disposeLane(v);

    // movers + lane extras
    for (const v of laneViews.values()) {
      const lane = v.lane;
      for (const mv of v.movers) {
        const mx = moverX(lane, mv.m, t);
        const cx = mx - lane.dir * mv.m.len / 2;
        mv.holder.position.x = cx;
        const visible = Math.abs(cx) < SPAN + 3;
        mv.holder.visible = visible;
        if (lane.stepper) { const mov = queueMoving(lane, t); mv.mesh.position.y = mov ? Math.abs(Math.sin(t * 14 + mv.phase)) * 0.05 : 0; mv.mesh.rotation.z = mov ? Math.sin(t * 14 + mv.phase) * 0.05 : Math.sin(t * 1.5 + mv.phase) * 0.015; }
        else if (FACES_PLUS_X.has(mv.m.kind)) { mv.mesh.position.y = Math.abs(Math.sin(t * 7 * lane.speed + mv.phase)) * 0.05; mv.mesh.rotation.z = Math.sin(t * 7 * lane.speed + mv.phase) * 0.04; }
        if (mv.m.kind === 'ice_floe') mv.mesh.position.y = Math.sin(t * 2 + mv.phase) * 0.02;
      }
      if (lane.type === 'serac') {
        const st = seracState(lane, t);
        v.extras.flagMat.color.set(st.warning || st.sweeping ? '#D4574E' : '#F4F1EA');
        for (const f of v.extras.flags) f.rotation.y = st.warning ? Math.sin(t * 30) * 0.5 : 0;
        const av = v.extras.avalanche;
        av.visible = st.sweeping; if (st.sweeping) { av.position.x = st.x; av.rotation.z = Math.sin(t * 20) * 0.05; }
        if (st.warning && Math.abs(v.n - laneF) < 3) shake(0.04);
      }
      if (lane.type === 'wind') {
        const w = windState(lane, t);
        for (const [i, st] of v.extras.streaks.entries()) {
          if (i === 0) { const on = w.warning ? 0.35 : w.blowing ? 0.85 : 0; const sm = v.extras.streakMat; sm.opacity += (on - sm.opacity) * 0.2; }
          st.position.x += w.dir * dt * (w.blowing ? 14 : 5) * (0.7 + (i % 3) * 0.2);
          if (st.position.x > 9) st.position.x = -9; if (st.position.x < -9) st.position.x = 9;
        }
      }
      if (v.extras.shine) v.extras.shine.position.x = Math.sin(t * 0.8 + v.n) * 0.6;
      if (v.extras.dog) {
        v.extras.dog.rotation.y = -Math.PI / 2 + Math.sin(t * 0.7) * 0.3;
        if (dogJoy > 0) { dogJoy = Math.max(0, dogJoy - dt); v.extras.dog.position.y = Math.abs(Math.sin(dogJoy * 14)) * 0.28; v.extras.dog.rotation.y = -Math.PI / 2 + Math.sin(dogJoy * 30) * 0.4; } else v.extras.dog.position.y = 0;
      }
      if (v.extras.yeti) {
        const y = v.extras.yeti, near = Math.abs(v.n - laneF) < 2.5;
        const [aL, aR] = y.userData.arms;
        aL.rotation.z = Math.sin(t * 1.3) * 0.08;
        aR.rotation.z = near || yetiWave > 0 ? 2.5 + Math.sin(t * 9) * 0.45 : Math.sin(t * 1.3 + 1) * 0.08;
        y.position.y = near ? Math.abs(Math.sin(t * 4.5)) * 0.06 : 0;
        y.rotation.y = 0.5 + Math.sin(t * 0.6) * 0.15;
        if (yetiWave > 0) yetiWave -= dt;
      }
      const gold = weatherPhase === 'clear';
      for (const [, pk] of v.pickups) { if (pk.visible) { pk.rotation.y = t * (gold ? 4.4 : 2.2); pk.position.y = 0.14 + Math.sin(t * 3 + v.n) * 0.05; } }
    }

    // player transform
    const pr = player.root;
    pr.position.x = s.x;
    pr.position.z = -laneF;
    if (!birdAnim) pr.position.y = 0;
    let y = 0, sy = 1;
    if (s.hop >= 0 && !s.sliding) { y = Math.sin(k * Math.PI) * 0.42; sy = 1 + Math.sin(k * Math.PI) * 0.14; }
    if (s.sliding) { slideLean = 1; if (!reduced && Math.random() < 0.35) burst(s.x, 0.04, -laneF, '#F4FBFF', 1, 0.6, 0.6, 0.25, 0.6); }
    if (ropeT > 0) { ropeT -= dt; y += Math.sin((ropeT / 0.5) * Math.PI) * 0.5; }
    if (landSquash > 0) { sy *= 1 - landSquash * 0.16; landSquash = Math.max(0, landSquash - dt / 0.09); }
    if (s.riding) y += 0.06;
    if (bumpT > 0) { bumpT -= dt; const d = Math.sin((bumpT / 0.12) * Math.PI) * 0.12; const dir = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[bumpDir] || [0, 0]; pr.position.x += dir[0] * d; pr.position.z += dir[1] * d; }
    const target = FACING[s.facing] ?? Math.PI;
    let diff = target - facingAngle; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    facingAngle += diff * Math.min(1, dt * 28);
    let spin = 0; if (danceT > 0) { danceT = Math.max(0, danceT - dt); spin = (1 - danceT / 1.1) * Math.PI * 4; }
    slideLean = Math.max(0, slideLean - dt * (s.sliding ? 0 : 5));
    pr.rotation.set(-slideLean * 0.22, facingAngle + spin, 0);
    player.body.position.y = y;
    const xz = 1 / Math.sqrt(sy);
    player.body.scale.set(xz, sy, xz);

    if (deathAnim) {
      deathAnim.t += dt;
      const d = deathAnim, tt = d.t;
      if (d.cause === 'oxygen') { pr.rotation.z = Math.min(1.4, tt * 2.2); player.body.position.y = 0; }
      else if (d.cause === 'avalanche') { player.body.scale.set(1.1, Math.max(0.05, 1 - tt * 3), 1.1); }
      else if (d.cause.startsWith('hit') || d.cause === 'serac' || d.cause === 'queue') { player.body.scale.set(1.25, Math.max(0.12, 1 - tt * 8), 1.25); pr.rotation.z = 0; }
      else if (d.cause === 'crevasse' || d.cause === 'stream') { player.body.position.y = -tt * tt * 9; pr.rotation.z = tt * 2; }
      else if (d.cause === 'swept' || d.cause === 'wind') { player.body.position.y = -tt * tt * 6; pr.position.x += Math.sign(s.x) * tt * 2; }
    }
    if (birdAnim) {
      birdAnim.t += dt; const tt = birdAnim.t;
      const sx = birdAnim.x - 6 + tt * 9, sy2 = Math.max(0.9, 4 - tt * 6) + (tt > 0.65 ? (tt - 0.65) * 7 : 0);
      birdHolder.position.set(sx, sy2, birdAnim.z - 2 + Math.min(tt, 0.65) * 3);
      birdHolder.rotation.z = Math.sin(tt * 18) * 0.08;
      if (tt > 0.62) { pr.position.set(sx, sy2 - 0.9, birdHolder.position.z); }
      if (tt > 2.5) { birdAnim = null; birdHolder.visible = false; }
    }

    updateAvalanche(dt, t);

    // fx
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; f.t += dt;
      f.vy -= 9 * dt; f.p.position.x += f.vx * dt; f.p.position.y = Math.max(0.03, f.p.position.y + f.vy * dt); f.p.position.z += f.vz * dt;
      const life = 1 - f.t / f.life; f.p.scale.multiplyScalar(life > 0 ? 0.985 : 0);
      if (f.t >= f.life) { root.remove(f.p); fx.splice(i, 1); }
    }
    for (const fp of prints) { fp.t += dt; fp.p.material.opacity = Math.max(0, 0.55 - fp.t * 0.05); }

    // snow & birds
    const lnow = world.getLane(Math.max(0, Math.round(laneF)));
    const snowy = lnow.biome !== 'base_camp';
    snow.material.opacity += ((snowy ? (lnow.sky === 'night' ? 0.9 : 0.65) : 0.25) + weatherK * 0.35 - snow.material.opacity) * 0.05;
    snow.material.size = 0.07 + weatherK * 0.05;
    const sp = snowGeo.attributes.position.array;
    for (let i = 0; i < SNOW_N; i++) {
      sp[i * 3 + 1] -= dt * (0.5 + (i % 5) * 0.12 + weatherK * 0.8); sp[i * 3] += dt * (Math.sin(t * 0.7 + i) * 0.2 + (lnow.type === 'wind' ? 2.5 : 0.15) + weatherK * 4.5);
      if (sp[i * 3 + 1] < 0) { sp[i * 3 + 1] = 5 + Math.random(); sp[i * 3] = s.x + (Math.random() - 0.5) * 16; sp[i * 3 + 2] = -laneF + (Math.random() - 0.6) * 16; }
    }
    snowGeo.attributes.position.needsUpdate = true;
    flockT -= dt;
    if (flockT <= 0 && !flock.visible && lnow.sky !== 'night') { flock.visible = true; flock.userData = { x: -10, z: -laneF - 3 - Math.random() * 3, dir: 1 }; flockT = 12 + Math.random() * 10; }
    if (flock.visible) {
      flock.userData.x += dt * 3.2; flock.position.set(s.x + flock.userData.x, 2.6 + Math.sin(t * 2) * 0.15, flock.userData.z);
      for (const b of flock.children) { const a = Math.sin(t * 16 + b.position.x * 5) * 0.6; b.userData.wings[0].rotation.x = a; b.userData.wings[1].rotation.x = -a; }
      if (flock.userData.x > 10) flock.visible = false;
    }

    // sky + night headlamp
    const lane = world.getLane(Math.max(0, Math.round(laneF)));
    setSky(lane.sky);
    headlamp.material.opacity += ((lane.sky === 'night' ? 0.55 : 0) - headlamp.material.opacity) * 0.1;

    // camera shake offset (returned to caller)
    const off = shakeAmt > 0.001 ? { x: (Math.random() - 0.5) * shakeAmt, z: (Math.random() - 0.5) * shakeAmt } : { x: 0, z: 0 };
    shakeAmt *= Math.pow(0.002, dt);
    return { laneF, x: s.x, shake: off };
  }

  function reset() {
    for (const v of [...laneViews.values()]) disposeLane(v);
    deathAnim = null; birdAnim = null; birdHolder.visible = false; landSquash = 0; facingAngle = Math.PI; slideLean = 0; ropeT = 0;
    aval.visible = false; weatherK = 0; weatherPhase = null;
    for (const f of fx) root.remove(f.p); fx.length = 0;
    for (const p of prints) root.remove(p.p); prints.length = 0;
    player.root.position.set(0, 0, 0); player.root.rotation.set(0, Math.PI, 0); player.body.position.set(0, 0, 0); player.body.scale.set(1, 1, 1); player.body.rotation.set(0, 0, 0);
  }

  // screen size changed (rotation): rebuild lanes at the new width on the next frame
  function relayout(span) { const s = Math.max(DECO, Math.ceil(span)); if (s === SPAN) return; SPAN = s; for (const v of [...laneViews.values()]) disposeLane(v); }

  return { update, onEvents, reset, relayout, setWorld(w, si) { world = w; sim = si; }, laneViews, shake, egg, perf, setWeather, yetiLane: () => yetiLaneOf(world) };
}
