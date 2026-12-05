// Visual layer: lanes, movers, props, player animation, effects, sky. Reads world + sim; never mutates them.
import * as THREE from '../vendor/three.module.min.js';
import { COLS, DECO, WRAP, moverX, seracState, windState, chuteState, isPlatformLane, isChasmLane, isHoleAt, isBridgeAt, zoneWindAt, isDeadlyType, FLAG_6650_LANE, SUMMIT_LANE, GATE_LANE, queueMoving, SUMMIT_TOP, SUMMIT_POIS } from './world.js';
import { HOP_TIME, CRUMBLE_TIME } from './sim.js';
import { makePropMesh, getPropGeometry, FACES_PLUS_X, propMaterial } from './props.js';
import { createBatch, placeMatrix, batchStats } from './batch.js';
import { altitudeAt, BIOMES, BASE_ALT, M_PER_LANE } from './world.js';
import { PALETTE } from './palette.js';
import { KASYM_BEST_LANE } from './personal.js';
import { k2SunriseColors } from './sky.js';
import { K2_SUMMIT_POIS, K2_SUMMIT_LANE } from './summit.js';
import { gustDriftOffset } from './k2actions.js';
export { gustDriftOffset };
import { defaultOutfitFor, PLAYER_VOXEL } from './player.js';
import { compositeOutfit, buildVoxelGeometry } from './voxel.js';
import { hopArcY } from './live.js';

const DEFAULT_AHEAD = 10, BEHIND = 7;
const NEAR_AHEAD = 7, NEAR_BEHIND = 3, FAR_BUILDS_PER_FRAME = 2;
const GHOST_KEYS = ['pb', 'rival'];
const LIGHT_GROUNDS = new Set(['snow', 'ice', 'blueice', 'glass']);

// Ground colour sets: [top colours…] (per-cell variation), side tint
const GROUNDS = {
  moraine: ['#B3AAA1', '#A49A90', '#9C948C', '#C2BAB0', '#FFFBF5', '#F1EEE9'],
  snow: ['#FFFBF5', '#F6F4F2', '#EEF2F7', '#FFFFFF', '#F1EEF4'],
  ice: ['#DDEBF6', '#CFE3F3', '#E6F1F9', '#C9DEEF', '#F2F8FC'],
  blueice: ['#DCE9F5', '#D0E2F2', '#E5EFF8', '#C9DDF0', '#EDF4FA'],
  deepice: ['#8CC5EA', '#79B7E2', '#9ED1F0', '#6DAAD9', '#B3DDF5'],
  obsidian: ['#525A6E', '#485064', '#5E667A', '#424A5C', '#697288'],
  granite: ['#7B8294', '#6E7587', '#8A91A3', '#62697B', '#DCE4F0'],
  pass: ['#CBBBA4', '#BEAD96', '#D7C8B3', '#F5EFE6', '#B3A28B'],
  yellowrock: ['#CDB98A', '#C2AC7B', '#D8C79C', '#FFFBF5', '#B9A274', '#F4EEE3'],
  scree: ['#9C948C', '#8C8279', '#A8A097', '#E3ECF8', '#857D76'],
  camp: ['#B9B2A8', '#AFA597', '#C9C1B4', '#FFFBF5'],
  glass: ['#66C2F0', '#58B6EA', '#78CCF4', '#4FAEE6', '#88D4F6'],
  traverse: ['#647496', '#586788', '#7484A6', '#4E5D7D', '#DCE8F6'],
};
// Calm Focus ground palettes: cohesive low-contrast surface tones so hazards, pickups & character pop effortlessly
const CALM_GROUNDS = {
  moraine: ['#B5ACA2', '#ADA49A', '#BEB5AB', '#A79E94'],
  snow: ['#F7F8FB', '#F2F4F8', '#FAFBFD', '#EDF1F6'],
  ice: ['#DCEAF6', '#D5E5F3', '#E2EEF8', '#CFE1F1'],
  blueice: ['#D8E7F4', '#D1E2F1', '#DFEBF6', '#CADDF0'],
  deepice: ['#88C0E6', '#7EB8E0', '#92C7EA', '#75B1DC'],
  obsidian: ['#4E566A', '#485063', '#555E72', '#444C5E'],
  granite: ['#788092', '#70788A', '#81899B', '#6A7284'],
  pass: ['#CBBBA4', '#C4B39C', '#D2C3AD', '#BEAD96'],
  yellowrock: ['#D2C095', '#CBB78B', '#D8C79E', '#C4B083'],
  scree: ['#9B938B', '#938B83', '#A39B93', '#8D857D'],
  camp: ['#BEB6AC', '#B6AEA3', '#C6BEB4', '#B0A79C'],
  glass: ['#66C2F0', '#5CB9EB', '#72C9F3', '#54B3E7'],
  traverse: ['#627294', '#5A698A', '#6D7D9F', '#536282'],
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
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const cx = cv.getContext('2d'); const gr = cx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,243,214,1)'); gr.addColorStop(0.4, 'rgba(255,236,190,0.45)'); gr.addColorStop(1, 'rgba(255,236,190,0)');
  cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})());
let _glowMat = null;
const glowMatFn = () => _glowMat || (_glowMat = new THREE.SpriteMaterial({ map: makeGlowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8, fog: false }));
let _warmGlowTex = null;
const makeWarmGlowTex = () => _warmGlowTex || (_warmGlowTex = (() => {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const cx = cv.getContext('2d'); const gr = cx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,212,130,0.95)'); gr.addColorStop(0.45, 'rgba(255,168,90,0.42)'); gr.addColorStop(1, 'rgba(255,150,70,0)');
  cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})());
let _warmGlowMat = null;
const warmGlowMatFn = () => _warmGlowMat || (_warmGlowMat = new THREE.SpriteMaterial({ map: makeWarmGlowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.72, fog: false }));
let _iceGlowTex = null;
const makeIceGlowTex = () => _iceGlowTex || (_iceGlowTex = (() => {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const cx = cv.getContext('2d'); const gr = cx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(186,238,255,0.95)'); gr.addColorStop(0.45, 'rgba(116,204,248,0.40)'); gr.addColorStop(1, 'rgba(116,204,248,0)');
  cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})());
let _iceGlowMat = null;
const iceGlowMatFn = () => _iceGlowMat || (_iceGlowMat = new THREE.SpriteMaterial({ map: makeIceGlowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.62, fog: false }));

const DROP_BIOMES = new Set(['lhotse', 'yellow_band', 'south_col', 'death_zone', 'abruzzi', 'black_pyramid', 'karakoram_ridge', 'serac_field', 'bottleneck', 'traverse_ridge']);
const ICE_CLIFF_BIOMES = new Set(['icefall', 'blue_glacier', 'serac_field', 'lhotse', 'traverse_ridge']);
function isDropCell(lane, x) {
  if (lane.summitVoid) return true; // past the top of Everest: only sky and the sea of clouds
  if (lane.movers || lane.type === 'serac') return false; // keep solid snow under cross-moving climbers & seracs
  if ((lane.ridge || lane.biome === 'summit' || lane.biome === 'k2_summit') && Math.abs(x) > COLS + 1) return true; // open sky/cloud drop-offs on BOTH sides at the ridge & summit!
  if (DROP_BIOMES.has(lane.biome) && x > COLS + 1) return true; // sheer right abyss
  return false;
}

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
const _mist = new Map();
function mistMat(op = 1) {
  let m = _mist.get(op);
  if (!m) { m = new THREE.MeshLambertMaterial({ color: '#F7F9FD', emissive: new THREE.Color('#5E6B82'), transparent: op < 1, opacity: op }); _mist.set(op, m); }
  return m;
}
function smat(hex) { let m = _mat.get(hex); if (!m) { m = new THREE.MeshLambertMaterial({ color: hex }); _mat.set(hex, m); } return m; }
let _shineMat = null, _chasmShimmerMat = null, _abyssVoidMat = null, _chasmNightRimMat = null, _chuteRingGeo = null, _shardCoreGeo = null;
function chuteRingGeo() {
  if (_chuteRingGeo) return _chuteRingGeo;
  const b = createBatch();
  b.addBox(-0.43, 0.005, -0.44, 0.86, 0.02, 0.08, '#FFFFFF', false);
  b.addBox(-0.43, 0.005,  0.36, 0.86, 0.02, 0.08, '#FFFFFF', false);
  b.addBox(-0.44, 0.005, -0.43, 0.08, 0.02, 0.86, '#FFFFFF', false);
  b.addBox( 0.36, 0.005, -0.43, 0.08, 0.02, 0.86, '#FFFFFF', false);
  _chuteRingGeo = b.build({ keepArrays: true }).geometry; // shared by every chute lane
  _chuteRingGeo.deleteAttribute('color');
  _chuteRingGeo.userData.shared = true;
  return _chuteRingGeo;
}
function shardCoreGeo() {
  if (_shardCoreGeo) return _shardCoreGeo;
  const b = createBatch();
  // Pointed glowing crystalline ice-shard cluster centered at 0, spear tip facing +X (total span ~1.32)
  b.addBox(-0.28, -0.11, -0.12, 0.64, 0.22, 0.24, '#C6F4FF', false);
  b.addBox( 0.26, -0.075, -0.08, 0.28, 0.15, 0.16, '#E8FBFF', false);
  b.addBox( 0.50, -0.04, -0.04, 0.18, 0.08, 0.08, '#FFFFFF', false);
  b.addBox(-0.56, -0.06, -0.07, 0.34, 0.12, 0.14, '#7CD8FA', false);
  b.addBox(-0.16,  0.09, -0.07, 0.36, 0.09, 0.14, '#EAFBFF', false);
  b.addBox(-0.20, -0.17, -0.06, 0.32, 0.07, 0.12, '#69CCF6', false);
  b.addBox(-0.08, -0.05,  0.10, 0.34, 0.10, 0.08, '#A6ECFF', false);
  b.addBox(-0.08, -0.05, -0.18, 0.34, 0.10, 0.08, '#A6ECFF', false);
  _shardCoreGeo = b.build({ keepArrays: true }).geometry;
  _shardCoreGeo.userData.shared = true;
  return _shardCoreGeo;
}

// Sign cloth textures are ref-counted and kept in a small idle LRU, so rebuilding a lane (restart, camp start,
// window slide) never re-rasterises and re-uploads the same canvas texture.
const _signCache = new Map(); // key → { mat, w, refs }
const SIGN_IDLE_MAX = 16;
function acquireSign(text, big) {
  const key = `${big ? 1 : 0}|${text}`;
  let e = _signCache.get(key);
  if (!e) {
    const baseW = Math.max(big ? 512 : 340, Math.min(640, text.length * 19 + 54));
    const cv = document.createElement('canvas'); cv.width = baseW * 2; cv.height = 128;
    const cx = cv.getContext('2d'); cx.scale(2, 2); cx.fillStyle = big ? 'rgba(122,35,56,0.95)' : 'rgba(250,246,240,0.94)'; cx.beginPath(); cx.roundRect(2, 6, baseW - 4, 52, 14); cx.fill();
    cx.fillStyle = big ? '#FFFBF5' : '#182744'; cx.font = `700 ${big ? 28 : 25}px -apple-system, Segoe UI, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(text, baseW / 2, 33);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    e = { mat: new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false }), w: (cv.width / cv.height) * 0.4, refs: 0 };
  } else _signCache.delete(key); // re-insert below = most recently used
  _signCache.set(key, e);
  e.refs++;
  return { key, e };
}
function releaseSign(key) {
  const e = _signCache.get(key);
  if (!e) return;
  e.refs = Math.max(0, e.refs - 1);
  let idle = 0;
  for (const v of _signCache.values()) if (v.refs === 0) idle++;
  if (idle <= SIGN_IDLE_MAX) return;
  for (const [k, v] of _signCache) { // oldest idle first
    if (v.refs !== 0) continue;
    v.mat.map?.dispose(); v.mat.dispose(); _signCache.delete(k);
    if (--idle <= SIGN_IDLE_MAX) break;
  }
}
function signPost(text, x, color = '#F4F1EA', big = false) {
  const grp = new THREE.Group();
  const pole = new THREE.Mesh(sgeo(0.05, 1.3, 0.05), smat('#8C6A4A')); pole.position.y = 0.65;
  const cloth = new THREE.Mesh(sgeo(0.42, 0.26, 0.03), smat(color)); cloth.position.set(0.23, 1.12, 0);
  grp.add(pole, cloth);
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const { key, e } = acquireSign(text, big);
    const sp = new THREE.Sprite(e.mat); sp.userData.signKey = key;
    sp.scale.set(e.w, 0.4, 1); sp.position.set(0.25, 1.7, 0); grp.add(sp);
  }
  grp.position.set(x, 0, 0);
  return grp;
}

// Small non-blocking ground details so no cell looks empty (stones, snow tufts, cracks, route wands, cairns)
const TRACK = { moraine: '#968C82', snow: '#E4E8EF', ice: '#C3D8EA', blueice: '#AFCBE3', deepice: '#6DAAD9', obsidian: '#6A7389', granite: '#99A1B3', pass: '#B6A58D', yellowrock: '#BBA67A', scree: '#8A827B', traverse: '#8596B8' };
const STONES = { moraine: ['#8C8279', '#9C948C', '#7A7068'], scree: ['#857D76', '#6E6862'], obsidian: ['#3A4154', '#4B5368', '#788299'], granite: ['#596073', '#6E7588', '#A5ADC0'], pass: ['#A3937D', '#8C7B66', '#E8DFD1'], yellowrock: ['#B9A274', '#A58F63'], snow: ['#87A1C1', '#9CB0CC'], ice: ['#8FBDDF', '#A9CDE8'], blueice: ['#7FAAD3', '#94BBDD'], deepice: ['#5A96C7', '#79B4DF', '#D6ECFA'], camp: ['#8C8279', '#9C948C'] };
function addDetails(batch, lane, n, platform, span = DECO, calmView = true) {
  const opts = { calmView };
  if (platform) {
    // icicles / snow on crevasse lips
    for (let x = -span; x <= span; x++) if (hash2(x, n * 5) < 0.35) batch.addBox(x - 0.04 + (hash2(n, x) - 0.5) * 0.6, -0.32, 0.4, 0.07, 0.3, 0.05, '#DCEBF7');
    return;
  }
  const ground = lane.type === 'camp' ? 'camp' : lane.ground;
  const stones = STONES[ground] || STONES.snow;
  const snowy = ['snow', 'ice', 'blueice', 'deepice'].includes(ground);
  const calm = opts.calmView !== false;
  for (let x = -span; x <= span; x++) {
    if (lane.obstacles.has(x) || lane.fragile?.has(x) || lane.holes?.has(x)) continue;
    const inside = Math.abs(x) <= COLS;
    const r = hash2(x * 13, n * 7), r2 = hash2(n * 11, x * 3);
    const ox = x + (r2 - 0.5) * 0.6, oz = (r - 0.5) * 0.6;
    if (calm && inside) {
      // Quiet playable tiles so hazards and pickups stand out cleanly
      if (r < 0.08) {
        const sz = 0.06 + hash2(x, n) * 0.06;
        batch.addBox(ox - 0.04, 0, oz, sz, sz * 0.65, sz, stones[0]);
      } else if (r < 0.14 && snowy) {
        batch.addBox(ox - 0.14, 0, oz - 0.04, 0.28, 0.035, 0.09, '#FFFFFF');
      } else if (r < 0.18 && (ground === 'ice' || ground === 'blueice')) {
        batch.addBox(ox - 0.24, 0.003, oz, 0.48, 0.006, 0.025, '#6E9CC8', false);
      }
      continue;
    }
    if (r < (calm ? 0.14 : 0.28)) { // little stones
      const k = 1 + Math.floor(r2 * (calm ? 2 : 3));
      for (let i = 0; i < k; i++) { const sz = 0.06 + hash2(x + i, n) * 0.09; batch.addBox(ox + i * 0.11 - 0.1, 0, oz + (i % 2) * 0.08, sz, sz * 0.7, sz, stones[i % stones.length]); }
    } else if (r < (calm ? 0.24 : 0.42) && snowy) { // snow tufts / sastrugi
      batch.addBox(ox - 0.18, 0, oz - 0.05, 0.36, 0.05, 0.12, '#FFFFFF'); batch.addBox(ox - 0.08, 0.05, oz - 0.03, 0.18, 0.04, 0.08, '#FFFFFF');
    } else if (r < (calm ? 0.30 : 0.52) && (ground === 'ice' || ground === 'blueice')) { // cracks in the ice
      batch.addBox(ox - 0.3, 0.003, oz, 0.6, 0.006, 0.03, '#6E9CC8', false); batch.addBox(ox + 0.1, 0.003, oz - 0.15, 0.03, 0.006, 0.3, '#6E9CC8', false);
    } else if (r < (calm ? 0.34 : 0.56) && !snowy) { // snow patch on rock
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
  // how far the ground + scenery extend sideways and ahead: wider & deeper on MacBook / desktop
  let SPAN = Math.max(DECO, Math.ceil(opts.getSpan?.() || DECO));
  let AHEAD = Math.max(DEFAULT_AHEAD, Math.ceil(opts.getAhead?.() || DEFAULT_AHEAD));
  const reduced = opts.reducedMotion;
  const root = new THREE.Group();
  scene.add(root);
  const laneViews = new Map();
  const blockGeo = new THREE.BoxGeometry(1, 0.34, 1);
  const blockMat = new THREE.MeshLambertMaterial();
  const plainMat = new THREE.MeshLambertMaterial({ vertexColors: false });
  const c = new THREE.Color();
  const m4 = new THREE.Matrix4();
  chuteRingGeo(); // build shared geometries now, never mid-lane (batches share scratch buffers)
  shardCoreGeo();
  // ---------- per-lane pools: walking 1,200 lanes creates no new materials or instanced buffers ----------
  const matPools = new Map(), instPools = new Map();
  const POOL_MAX = 48;
  function takeMat(kind, make, reset) {
    const p = matPools.get(kind);
    const m = p && p.length ? p.pop() : make();
    m.userData.poolKind = kind;
    reset(m);
    return m;
  }
  function giveMat(m) {
    if (!m) return;
    const k = m.userData.poolKind;
    let p = k ? matPools.get(k) : null;
    if (k && !p) matPools.set(k, p = []);
    if (p && p.length < POOL_MAX) p.push(m); else m.dispose();
  }
  // InstancedMesh with its own instance buffers (+ optional own material) reused across lanes
  function takeInst(kind, geo, makeMat, count, resetMat = null) {
    const p = instPools.get(kind);
    let m = p && p.length ? p.pop() : null;
    if (!m) { m = new THREE.InstancedMesh(geo, makeMat(), count); m.userData.poolKind = kind; }
    else { m.count = count; m.visible = true; m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1); m.boundingSphere = null; m.boundingBox = null; }
    if (resetMat) resetMat(m.material);
    return m;
  }
  function giveInst(m) {
    let p = instPools.get(m.userData.poolKind);
    if (!p) instPools.set(m.userData.poolKind, p = []);
    if (p.length < POOL_MAX) p.push(m);
    else { m.dispose(); if (m.material !== blockMat) m.material.dispose(); }
  }

  // ---------- instanced mover pools (1 draw call per active mover kind, instead of 1 per mover) ----------
  const moverPools = new Map(); // kind -> { mesh, cap, count, geo }
  function getMoverPool(kind) {
    let pool = moverPools.get(kind);
    if (pool) return pool;
    const e = getPropGeometry(kind);
    if (!e) return null;
    const cap = 48;
    const mesh = new THREE.InstancedMesh(e.geometry, propMaterial, cap);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    root.add(mesh);
    pool = { mesh, cap, count: 0, geo: e.geometry };
    moverPools.set(kind, pool);
    return pool;
  }
  function pushMoverInstance(pool, cx, cy, cz, sx, flipY, rz) {
    if (pool.count >= pool.cap) {
      const nextCap = pool.cap * 2;
      const next = new THREE.InstancedMesh(pool.geo, propMaterial, nextCap);
      next.castShadow = pool.mesh.castShadow;
      next.receiveShadow = false;
      next.frustumCulled = false;
      next.instanceMatrix.array.set(pool.mesh.instanceMatrix.array.subarray(0, pool.count * 16));
      root.remove(pool.mesh);
      pool.mesh.dispose();
      root.add(next);
      pool.mesh = next;
      pool.cap = nextCap;
    }
    const a = pool.mesh.instanceMatrix.array;
    const o = pool.count * 16;
    if (rz === 0) {
      a[o] = flipY * sx; a[o + 1] = 0;  a[o + 2] = 0;     a[o + 3] = 0;
      a[o + 4] = 0;      a[o + 5] = 1;  a[o + 6] = 0;     a[o + 7] = 0;
      a[o + 8] = 0;      a[o + 9] = 0;  a[o + 10] = flipY; a[o + 11] = 0;
    } else {
      const cs = Math.cos(rz), sn = Math.sin(rz);
      a[o] = flipY * cs * sx; a[o + 1] = sn * sx; a[o + 2] = 0;     a[o + 3] = 0;
      a[o + 4] = -flipY * sn; a[o + 5] = cs;      a[o + 6] = 0;     a[o + 7] = 0;
      a[o + 8] = 0;           a[o + 9] = 0;       a[o + 10] = flipY; a[o + 11] = 0;
    }
    a[o + 12] = cx; a[o + 13] = cy; a[o + 14] = cz; a[o + 15] = 1;
    pool.count++;
  }
  // Instanced billboard headlamp glows for night climbers (1 draw call instead of 1 Sprite per climber)
  const climberGlowGeo = new THREE.PlaneGeometry(1.4, 1.4);
  climberGlowGeo.applyMatrix4(new THREE.Matrix4().lookAt(new THREE.Vector3(1.8, 8.4, 9.0), new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)));
  const climberGlowMat = new THREE.MeshBasicMaterial({
    map: (typeof document !== 'undefined' && typeof document.createElement === 'function') ? makeGlowTex() : null,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8, fog: false,
  });
  let climberGlowCap = 48;
  let climberGlowMesh = new THREE.InstancedMesh(climberGlowGeo, climberGlowMat, climberGlowCap);
  climberGlowMesh.frustumCulled = false;
  climberGlowMesh.count = 0;
  climberGlowMesh.visible = false;
  root.add(climberGlowMesh);
  function pushClimberGlow(idx, x, y, z) {
    if (idx >= climberGlowCap) {
      climberGlowCap *= 2;
      const next = new THREE.InstancedMesh(climberGlowGeo, climberGlowMat, climberGlowCap);
      next.frustumCulled = false;
      next.instanceMatrix.array.set(climberGlowMesh.instanceMatrix.array.subarray(0, idx * 16));
      root.remove(climberGlowMesh);
      climberGlowMesh.dispose();
      root.add(next);
      climberGlowMesh = next;
    }
    const a = climberGlowMesh.instanceMatrix.array;
    const o = idx * 16;
    a[o] = 1; a[o + 1] = 0; a[o + 2] = 0; a[o + 3] = 0;
    a[o + 4] = 0; a[o + 5] = 1; a[o + 6] = 0; a[o + 7] = 0;
    a[o + 8] = 0; a[o + 9] = 0; a[o + 10] = 1; a[o + 11] = 0;
    a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
  }

  // Shared instanced pools for K2 chasm sweeping ice-shards (1 draw call for glowing crystal cores + 1 for frost trails)
  const shardCoreMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const shardTrailMat = new THREE.MeshBasicMaterial({ color: '#9AEBFF', transparent: true, opacity: 0.44, depthWrite: false, blending: THREE.AdditiveBlending });
  const shardTrailGeo = sgeo(1.25, 0.13, 0.10);
  let shardCap = 32;
  let shardCoreMesh = new THREE.InstancedMesh(shardCoreGeo(), shardCoreMat, shardCap);
  let shardTrailMesh = new THREE.InstancedMesh(shardTrailGeo, shardTrailMat, shardCap);
  shardCoreMesh.frustumCulled = shardTrailMesh.frustumCulled = false;
  shardCoreMesh.count = shardTrailMesh.count = 0;
  shardCoreMesh.visible = shardTrailMesh.visible = false;
  root.add(shardCoreMesh, shardTrailMesh);
  function pushChasmShard(idx, cx, cy, cz, dir, rx) {
    if (idx >= shardCap) {
      shardCap *= 2;
      const nextCore = new THREE.InstancedMesh(shardCoreGeo(), shardCoreMat, shardCap);
      const nextTrail = new THREE.InstancedMesh(shardTrailGeo, shardTrailMat, shardCap);
      nextCore.frustumCulled = nextTrail.frustumCulled = false;
      nextCore.instanceMatrix.array.set(shardCoreMesh.instanceMatrix.array.subarray(0, idx * 16));
      nextTrail.instanceMatrix.array.set(shardTrailMesh.instanceMatrix.array.subarray(0, idx * 16));
      root.remove(shardCoreMesh, shardTrailMesh);
      shardCoreMesh.dispose(); shardTrailMesh.dispose();
      root.add(nextCore, nextTrail);
      shardCoreMesh = nextCore; shardTrailMesh = nextTrail;
    }
    const cs = Math.cos(rx), sn = Math.sin(rx);
    const ac = shardCoreMesh.instanceMatrix.array;
    const o = idx * 16;
    ac[o] = dir; ac[o + 1] = 0;   ac[o + 2] = 0;         ac[o + 3] = 0;
    ac[o + 4] = 0;   ac[o + 5] = cs;  ac[o + 6] = dir * sn;  ac[o + 7] = 0;
    ac[o + 8] = 0;   ac[o + 9] = -sn; ac[o + 10] = dir * cs; ac[o + 11] = 0;
    ac[o + 12] = cx; ac[o + 13] = cy; ac[o + 14] = cz;       ac[o + 15] = 1;
    const at = shardTrailMesh.instanceMatrix.array;
    const txLen = 0.92 + 0.18 * Math.sin(rx * 2);
    at[o] = txLen; at[o + 1] = 0; at[o + 2] = 0; at[o + 3] = 0;
    at[o + 4] = 0; at[o + 5] = 1; at[o + 6] = 0; at[o + 7] = 0;
    at[o + 8] = 0; at[o + 9] = 0; at[o + 10] = 1; at[o + 11] = 0;
    at[o + 12] = cx - dir * 0.62; at[o + 13] = cy; at[o + 14] = cz; at[o + 15] = 1;
  }

  // Shared 3D Zone-Wide Alpine Wind Ribbon Pool (1 InstancedMesh = 1 draw call across all visible K2 lanes)
  const ZONE_WIND_N = 48;
  let lastZoneWindDir = 1;
  const zoneWindMat = new THREE.MeshBasicMaterial({ color: '#E8F8FF', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const zoneWindMesh = new THREE.InstancedMesh(sgeo(1.4, 0.035, 0.035), zoneWindMat, ZONE_WIND_N);
  zoneWindMesh.frustumCulled = false;
  zoneWindMesh.visible = false;
  root.add(zoneWindMesh);
  const zoneWindRibbons = Array.from({ length: ZONE_WIND_N }, (_, idx) => ({
    x: (hash2(idx, 17) - 0.5) * 20,
    y: 0.22 + hash2(23, idx) * 2.15,
    u: (idx + hash2(idx, 31) * 0.7) / ZONE_WIND_N,
    spd: 0.78 + hash2(idx, 43) * 0.48,
    len: 0.75 + hash2(53, idx) * 0.65,
  }));

  // ---------- Everest summit: five things to find, a sea of clouds, distant 8-thousanders, the mountain's shadow ----------
  const hasDoc = typeof document !== 'undefined' && typeof document.createElement === 'function';
  function labelSprite(text, { bg = 'rgba(24,39,68,0.62)', fg = '#FFFBF5', h = 0.32, font = 700 } = {}) {
    const w0 = Math.max(160, Math.min(600, text.length * 17 + 48));
    const cv = document.createElement('canvas'); cv.width = w0 * 2; cv.height = 112;
    const cx = cv.getContext('2d'); cx.scale(2, 2);
    cx.fillStyle = bg; cx.beginPath(); cx.roundRect(2, 6, w0 - 4, 44, 14); cx.fill();
    cx.fillStyle = fg; cx.font = `${font} 23px -apple-system, Segoe UI, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(text, w0 / 2, 29);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false })); sp.userData.ownTex = true;
    sp.scale.set((cv.width / cv.height) * h, h, 1);
    return sp;
  }
  const poiFound = (id) => !!opts.summitFound?.()?.includes(id);
  function buildSummitLane(g, batch, lane, n, view) {
    const B = (x, y, z, w, h, d, c, sh) => batch.addBox(x, y, z, w, h, d, c, sh);
    const flagLine = (x0, y0, z0, x1, y1, z1, N = 11) => {
      for (let k = 0; k <= N; k++) {
        const u = k / N, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u, y = y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * 0.18;
        B(x - 0.02, y - 0.01, z - 0.02, 0.04, 0.02, 0.04, '#8C6A4A', false);
        if (k > 0 && k < N) B(x - 0.07, y - 0.15, z - 0.005, 0.14, 0.13, 0.012, PALETTE.prayerFlags[k % 5], false);
      }
    };
    view.extras.sparkles = new Map();
    for (const [x, kind] of lane.obstacles) {
      if (!kind.startsWith('summit_')) continue;
      const id = kind.slice(7);
      if (id === 'book') {
        B(x - 0.42, 0, -0.32, 0.84, 0.34, 0.62, '#7C8597'); B(x - 0.36, 0.34, -0.27, 0.72, 0.035, 0.52, '#FFFFFF');
        B(x - 0.28, 0.375, -0.17, 0.56, 0.03, 0.38, '#8F263F');
        B(x - 0.26, 0.405, -0.15, 0.25, 0.025, 0.34, '#FFFBF0', false); B(x + 0.01, 0.405, -0.15, 0.25, 0.025, 0.34, '#FFF4E2', false);
        for (let k = 0; k < 4; k++) { B(x - 0.22, 0.432, -0.1 + k * 0.07, 0.18, 0.004, 0.012, '#9AA7C0', false); B(x + 0.05, 0.432, -0.1 + k * 0.07, 0.16, 0.004, 0.012, '#9AA7C0', false); }
        B(x + 0.14, 0.44, 0.02, 0.025, 0.02, 0.2, '#2E3D67');
        B(x - 0.3, 0.12, 0.3, 0.2, 0.08, 0.012, '#E9C24F', false); // brass plate on the rock
      } else if (id === 'scope') {
        for (const [lx, lz] of [[-0.2, -0.1], [0.17, -0.1], [-0.02, 0.18]]) B(x + lx, 0, lz, 0.045, 0.78, 0.045, '#3B4254');
        B(x - 0.2, 0.76, -0.12, 0.42, 0.06, 0.26, '#5E667A');
        B(x - 0.19, 0.82, -0.26, 0.14, 0.14, 0.44, '#2B3347'); B(x + 0.06, 0.82, -0.26, 0.14, 0.14, 0.44, '#2B3347');
        B(x - 0.2, 0.81, -0.29, 0.16, 0.16, 0.04, '#E9C24F'); B(x + 0.05, 0.81, -0.29, 0.16, 0.16, 0.04, '#E9C24F');
        B(x - 0.1, 0.96, -0.08, 0.2, 0.03, 0.12, '#C84664');
      } else if (id === 'tripod') {
        const e = getPropGeometry('summit_tripod');
        if (e) batch.addGeometry(e.geometry, placeMatrix(x, 0, 0, 0, 1.55));
        B(x - 0.5, 0, -0.42, 1.0, 0.12, 0.84, '#F7F9FC'); // little wind-packed hump the tripod stands on
        for (const [ax, az] of [[-2.7, -0.35], [2.7, -0.35], [-1.7, 0.48], [1.7, 0.48], [-0.6, -1.6], [0.7, 1.4]]) flagLine(x, 1.75, 0, x + ax, 0.06, az);
        for (let k = 0; k < 5; k++) B(x - 0.34 + k * 0.15, 0.16 + (k % 2) * 0.05, 0.28, 0.1, 0.32 - (k % 3) * 0.06, 0.02, k % 2 ? '#FFFFFF' : '#FFF6E0', false); // khatas
      } else if (id === 'lungta') {
        B(x - 0.3, 0, -0.25, 0.6, 0.2, 0.5, '#8C8279'); B(x - 0.22, 0.2, -0.18, 0.44, 0.16, 0.36, '#9C948C'); B(x - 0.14, 0.36, -0.12, 0.28, 0.12, 0.24, '#7A7068');
        for (let k = 0; k < 5; k++) B(x - 0.1 + (k % 2) * 0.02, 0.48 + k * 0.026, -0.08, 0.2, 0.024, 0.16, PALETTE.prayerFlags[k], false);
        B(x + 0.2, 0, 0.12, 0.03, 0.9, 0.03, '#8C6A4A'); B(x + 0.23, 0.68, 0.12, 0.22, 0.16, 0.012, '#5B8FD0', false);
      } else if (id === 'partner' && hasDoc) {
        const fig = opts.makePartner?.();
        if (fig) {
          const holder = new THREE.Group(); holder.add(fig.mesh); holder.position.set(x, 0, 0); holder.rotation.y = 0.35;
          const lb = labelSprite(`${fig.name} ♥`, { bg: 'rgba(200,70,100,0.85)', h: 0.28 }); lb.position.set(0, 1.62, 0); holder.add(lb);
          g.add(holder); view.extras.partner = holder;
        }
      }
      if (hasDoc) {
        const sp = new THREE.Group();
        const glow = new THREE.Sprite(glowMatFn()); glow.scale.set(1.0, 1.0, 1); sp.add(glow);
        const gem = new THREE.Mesh(sgeo(0.16, 0.16, 0.16), smat('#F2C872')); gem.rotation.set(Math.PI / 4, 0, Math.PI / 4); sp.add(gem);
        sp.position.set(x, id === 'tripod' ? 2.35 : id === 'partner' ? 1.95 : 1.25, 0);
        sp.userData.gem = gem; sp.visible = !poiFound(id);
        g.add(sp); view.extras.sparkles.set(id, sp);
      }
    }
    // the flags she planted on an earlier summit are still here
    if (world.mountain !== 'k2' && n === SUMMIT_LANE && hasDoc) {
      const old = opts.oldSummitFlags?.();
      if (old) {
        const e = getPropGeometry('summit_flags');
        if (e) batch.addGeometry(e.geometry, placeMatrix(-1.4, 0, 0, 0.25, 1));
        const lb = labelSprite(old, { bg: 'rgba(250,246,240,0.9)', fg: '#7A2338', h: 0.24 }); lb.position.set(-1.0, 1.55, 0); g.add(lb);
      }
    }
    // K2 Interactive Summit Finale (lanes 1200..1208, 8 611 m): 4 distinct Karakoram POIs
    if (world.mountain === 'k2') {
      for (const poi of K2_SUMMIT_POIS) {
        if (poi.lane !== n) continue;
        const x = poi.col;
        if (poi.id === 'k2_axe_flags') {
          B(x - 0.52, 0, -0.42, 1.04, 0.14, 0.84, '#FFF8EE');
          // Planted K2 summit ice-axe
          B(x - 0.04, 0.12, -0.04, 0.08, 1.25, 0.08, '#C84664');
          B(x - 0.34, 1.30, -0.05, 0.68, 0.11, 0.10, '#C9D5E4');
          B(x + 0.26, 1.23, -0.04, 0.14, 0.09, 0.08, '#E9C24F');
          for (const [ax, az] of [[-2.6, -0.35], [2.6, -0.35], [-1.6, 0.45], [1.6, 0.45]]) flagLine(x, 1.32, 0, x + ax, 0.08, az, 9);
        } else if (poi.id === 'k2_panorama') {
          for (const [lx, lz] of [[-0.2, -0.1], [0.17, -0.1], [-0.02, 0.18]]) B(x + lx, 0, lz, 0.045, 0.8, 0.045, '#3B4254');
          B(x - 0.2, 0.78, -0.12, 0.42, 0.06, 0.26, '#5E667A');
          B(x - 0.19, 0.84, -0.26, 0.14, 0.14, 0.46, '#2B3347'); B(x + 0.06, 0.84, -0.26, 0.14, 0.14, 0.46, '#2B3347');
          B(x - 0.2, 0.83, -0.29, 0.16, 0.16, 0.04, '#F2C872'); B(x + 0.05, 0.83, -0.29, 0.16, 0.16, 0.04, '#F2C872');
        } else if (poi.id === 'k2_logbook') {
          B(x - 0.42, 0, -0.32, 0.84, 0.36, 0.62, '#3D4559'); B(x - 0.36, 0.36, -0.27, 0.72, 0.035, 0.52, '#FFF8EE');
          B(x - 0.28, 0.395, -0.17, 0.56, 0.03, 0.38, '#283B6B');
          B(x - 0.26, 0.425, -0.15, 0.25, 0.025, 0.34, '#FFFBF0', false); B(x + 0.01, 0.425, -0.15, 0.25, 0.025, 0.34, '#FFF2DD', false);
          B(x - 0.3, 0.14, 0.3, 0.22, 0.08, 0.012, '#F2C872', false);
        } else if (poi.id === 'k2_beacon') {
          const e = getPropGeometry('k2_summit_beacon');
          if (e) batch.addGeometry(e.geometry, placeMatrix(x, 0, 0, 0.12, 1.35));
          else { B(x - 0.22, 0, -0.22, 0.44, 1.5, 0.44, '#3D4559'); B(x - 0.14, 1.5, -0.14, 0.28, 0.28, 0.28, '#FFD875', false); }
          if (hasDoc) {
            const halo = new THREE.Sprite(warmGlowMatFn());
            halo.scale.set(2.6, 2.6, 1); halo.position.set(x, 1.55, 0);
            g.add(halo);
          }
        }
        if (hasDoc) {
          const sp = new THREE.Group();
          const glow = new THREE.Sprite(warmGlowMatFn()); glow.scale.set(1.1, 1.1, 1); sp.add(glow);
          const gem = new THREE.Mesh(sgeo(0.16, 0.16, 0.16), smat('#FFD875')); gem.rotation.set(Math.PI / 4, 0, Math.PI / 4); sp.add(gem);
          sp.position.set(x, poi.id === 'k2_beacon' ? 2.15 : poi.id === 'k2_partner' ? 2.02 : poi.id === 'k2_axe_flags' ? 1.85 : 1.25, 0);
          sp.userData.gem = gem; sp.visible = !poiFound(poi.id);
          g.add(sp); view.extras.sparkles.set(poi.id, sp);
        }
      }
      if (n === K2_SUMMIT_LANE + 6 && hasDoc) {
        const fig = opts.makePartner?.();
        if (fig) {
          const holder = new THREE.Group(); holder.add(fig.mesh); holder.position.set(2, 0, 0); holder.rotation.y = -0.35;
          const lb = labelSprite(`${fig.name} ♥`, { bg: 'rgba(200,70,100,0.85)', h: 0.28 }); lb.position.set(0, 1.62, 0); holder.add(lb);
          g.add(holder); view.extras.partner = holder;
        }
      }
    }
  }

  // Scenery that only exists up here: a sea of clouds below the summit, three 8-thousanders poking out of it,
  // and the famous triangular shadow Everest throws west onto the clouds at sunrise.
  const summitScene = new THREE.Group(); summitScene.visible = false; root.add(summitScene);
  // the sea of clouds: one big soft painted layer far below (hard-edged boxes read as buildings in this view)
  const SEA_W = 70, SEA_D = 64;
  let sea = null, seaTex = null;
  if (hasDoc) {
    const paint = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; };
    const puff = (ctx, x, y, r, col, a) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.55, `rgba(${col},${a * 0.75})`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    };
    const cloudCanvas = paint(1024, 1024, (ctx, w, h) => {
      ctx.fillStyle = 'rgba(255,250,248,0.55)'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) { // clusters, drawn three times so the layer tiles left-right
        const cx = hash2(i, 41) * w, cy = hash2(43, i) * h, R = 50 + hash2(i, 47) * 70;
        for (const ox of [-w, 0, w]) {
          puff(ctx, cx + ox, cy + R * 0.35, R * 1.25, '206,198,232', 0.45); // lavender belly
          for (let k = 0; k < 6; k++) puff(ctx, cx + ox + (hash2(i * 7, k) - 0.5) * R * 1.6, cy + (hash2(k, i * 7) - 0.5) * R * 0.7, R * (0.45 + hash2(i, k * 3) * 0.45), '255,255,255', 0.95);
          puff(ctx, cx + ox - R * 0.25, cy - R * 0.25, R * 0.5, '255,236,226', 0.5); // sun-warmed top
        }
      }
    });
    const fadeCanvas = paint(256, 256, (ctx, w, h) => { // fade the layer's edges into the sky
      const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w * 0.5);
      g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, '#000000'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    seaTex = new THREE.CanvasTexture(cloudCanvas); seaTex.wrapS = seaTex.wrapT = THREE.RepeatWrapping; seaTex.repeat.set(1.6, 1.4); seaTex.colorSpace = THREE.SRGBColorSpace;
    const fadeTex = new THREE.CanvasTexture(fadeCanvas);
    sea = new THREE.Mesh(new THREE.PlaneGeometry(SEA_W, SEA_D), new THREE.MeshBasicMaterial({ map: seaTex, alphaMap: fadeTex, transparent: true, depthWrite: false, fog: false }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, -3.6, -SUMMIT_LANE - 10); sea.renderOrder = 1; sea.frustumCulled = false; summitScene.add(sea);
  }
  // a stepped voxel pyramid: dark rock faces with snow on the upper steps and a sunlit (left) ridge
  const _pmat = new Map(); // peaks stay crisp: no fog, the air up here is clear
  const pmat = (hex) => { let m = _pmat.get(hex); if (!m) { m = new THREE.MeshLambertMaterial({ color: hex, fog: false }); _pmat.set(hex, m); } return m; };
  function makePeak(w, h, rock, snowFrom, seed) {
    const pk = new THREE.Group();
    const steps = 9;
    for (let k = 0; k < steps; k++) {
      const u = k / steps, sw = w * Math.pow(1 - u, 1.15) + 0.3, sh = h / steps;
      const snowy = u >= snowFrom;
      const ox = (hash2(k, seed) - 0.5) * 0.5 * (1 - u), oz = (hash2(seed, k) - 0.5) * 0.4;
      const m = new THREE.Mesh(sgeo(+sw.toFixed(2), +(sh + 0.02).toFixed(2), +(sw * 0.75).toFixed(2)), pmat(snowy ? (k % 2 ? '#FFFFFF' : '#F1F5FB') : rock));
      m.position.set(ox, k * sh + sh / 2, oz); pk.add(m);
      // snow gullies and a sunlit ridge on the rock steps
      if (!snowy) {
        const g1 = new THREE.Mesh(sgeo(+(sw * 0.18).toFixed(2), +(sh * 1.02).toFixed(2), +(sw * 0.78).toFixed(2)), pmat('#F4F7FC')); g1.position.set(ox - sw * 0.22, k * sh + sh / 2, oz); pk.add(g1);
        const g2 = new THREE.Mesh(sgeo(+(sw * 0.1).toFixed(2), +(sh * 1.02).toFixed(2), +(sw * 0.78).toFixed(2)), pmat('#E3E9F3')); g2.position.set(ox + sw * 0.26, k * sh + sh / 2, oz); pk.add(g2);
      }
    }
    return pk;
  }
  // real neighbours, all lower than her now: Cho Oyu to the west, Makalu and Kangchenjunga to the east
  const PEAKS = [
    { name: 'Чо-Ойю · 8 188 м', x: -12, z: -SUMMIT_LANE - 24, w: 11, h: 4.6, rock: '#646C90' },
    { name: 'Макалу · 8 485 м', x: 11, z: -SUMMIT_LANE - 15, w: 8, h: 5.0, rock: '#545C82' },
    { name: 'Канченджанга · 8 586 м', x: 17, z: -SUMMIT_LANE - 30, w: 12, h: 5.1, rock: '#6E7398' },
  ];
  const peakLabels = [];
  PEAKS.forEach((p, i) => {
    const pk = makePeak(p.w, p.h, p.rock, 0.5, i + 3);
    pk.position.set(p.x, -5.6, p.z); summitScene.add(pk);
    if (hasDoc) { const lb = labelSprite(p.name, { h: 0.46 }); lb.position.set(p.x, -5.6 + p.h + 0.9, p.z); lb.material.opacity = 0; lb.renderOrder = 3; summitScene.add(lb); peakLabels.push(lb); }
  });
  // Everest's shadow: a long dark triangle laid on the cloud tops, pointing west (left)
  const shShape = new THREE.Shape(); shShape.moveTo(0, -3.2); shShape.lineTo(0, 3.2); shShape.lineTo(-26, 0); shShape.closePath();
  const shadowTri = new THREE.Mesh(new THREE.ShapeGeometry(shShape), new THREE.MeshBasicMaterial({ color: '#4E4C86', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  shadowTri.rotation.x = -Math.PI / 2; shadowTri.position.set(-6, -3.5, -SUMMIT_LANE - 12); shadowTri.renderOrder = 2; summitScene.add(shadowTri);
  let shadowLabel = null;
  if (hasDoc) { shadowLabel = labelSprite('Тень Эвереста на облаках', { h: 0.4, bg: 'rgba(78,76,134,0.75)' }); shadowLabel.position.set(-9.5, -2.4, -SUMMIT_LANE - 13); shadowLabel.material.opacity = 0; shadowLabel.renderOrder = 3; summitScene.add(shadowLabel); }
  // K2 Karakoram summit panorama: golden-lit sea of clouds + Broad Peak, Gasherbrum I & II + K2 pyramidal shadow
  const k2SummitScene = new THREE.Group(); k2SummitScene.visible = false; root.add(k2SummitScene);
  let k2Sea = null;
  if (hasDoc && seaTex) {
    k2Sea = new THREE.Mesh(
      new THREE.PlaneGeometry(SEA_W, SEA_D),
      new THREE.MeshBasicMaterial({ map: seaTex, color: '#FFE4C8', alphaMap: sea?.material?.alphaMap || null, transparent: true, depthWrite: false, fog: false })
    );
    k2Sea.rotation.x = -Math.PI / 2; k2Sea.position.set(0, -3.6, -K2_SUMMIT_LANE - 10); k2Sea.renderOrder = 1; k2Sea.frustumCulled = false;
    k2SummitScene.add(k2Sea);
  }
  const K2_PEAKS = [
    { name: 'Броуд-Пик · 8 051 м', x: -12, z: -K2_SUMMIT_LANE - 20, w: 10.5, h: 4.5, rock: '#5A557A' },
    { name: 'Гашербрум I · 8 080 м', x: 14, z: -K2_SUMMIT_LANE - 28, w: 11.5, h: 4.8, rock: '#695C7E' },
    { name: 'Гашербрум II · 8 035 м', x: 9.5, z: -K2_SUMMIT_LANE - 15, w: 8.2, h: 4.4, rock: '#53587A' },
  ];
  const k2PeakLabels = [];
  K2_PEAKS.forEach((p, i) => {
    const pk = makePeak(p.w, p.h, p.rock, 0.45, i + 17);
    pk.position.set(p.x, -5.6, p.z); k2SummitScene.add(pk);
    if (hasDoc) {
      const lb = labelSprite(p.name, { h: 0.46, bg: 'rgba(40,59,107,0.72)' });
      lb.position.set(p.x, -5.6 + p.h + 0.9, p.z); lb.material.opacity = 0; lb.renderOrder = 3;
      k2SummitScene.add(lb); k2PeakLabels.push(lb);
    }
  });
  const k2ShadowTri = new THREE.Mesh(
    new THREE.ShapeGeometry(shShape),
    new THREE.MeshBasicMaterial({ color: '#3E396E', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, fog: false })
  );
  k2ShadowTri.rotation.x = -Math.PI / 2; k2ShadowTri.position.set(-6, -3.5, -K2_SUMMIT_LANE - 12); k2ShadowTri.renderOrder = 2;
  k2SummitScene.add(k2ShadowTri);
  let k2ShadowLabel = null;
  if (hasDoc) {
    k2ShadowLabel = labelSprite('Тень K2 на облаках', { h: 0.4, bg: 'rgba(62,57,110,0.78)' });
    k2ShadowLabel.position.set(-9.5, -2.4, -K2_SUMMIT_LANE - 13); k2ShadowLabel.material.opacity = 0; k2ShadowLabel.renderOrder = 3;
    k2SummitScene.add(k2ShadowLabel);
  }
  let panoK = 0, panoOn = false;
  function setPanorama(on) { panoOn = !!on; }
  function updateSummitScene(dt, laneF) {
    const showEverest = world.mountain === 'everest' && laneF > SUMMIT_LANE - 14;
    const showK2 = world.mountain === 'k2' && laneF > (world.summitLane || K2_SUMMIT_LANE) - 26;
    summitScene.visible = showEverest;
    k2SummitScene.visible = showK2;
    if (!showEverest && !showK2) return;
    if (seaTex) seaTex.offset.x -= dt * 0.0035;
    panoK += ((panoOn ? 1 : 0) - panoK) * Math.min(1, dt * 3);
    if (showEverest) {
      for (const lb of peakLabels) lb.material.opacity = panoK;
      if (shadowLabel) shadowLabel.material.opacity = panoK;
      shadowTri.material.opacity = 0.22 + 0.12 * panoK;
    }
    if (showK2) {
      for (const lb of k2PeakLabels) lb.material.opacity = panoK;
      if (k2ShadowLabel) k2ShadowLabel.material.opacity = panoK;
      k2ShadowTri.material.opacity = 0.20 + 0.14 * panoK;
    }
  }

  // Lungta, the "wind horse": a handful of printed prayer papers thrown into the wind
  const papers = [];
  const paperGeo = new THREE.PlaneGeometry(0.13, 0.17);
  const paperMats = PALETTE.prayerFlags.map((hex) => new THREE.MeshLambertMaterial({ color: hex, side: THREE.DoubleSide }));
  function throwLungta(x, lane) {
    for (let k = 0; k < (reduced ? 40 : 130); k++) {
      let p = papers.find((q) => !q.m.visible);
      if (!p) { if (papers.length >= 160) break; p = { m: new THREE.Mesh(paperGeo, paperMats[k % 5]) }; root.add(p.m); papers.push(p); }
      p.m.material = paperMats[k % 5]; p.m.visible = true;
      p.m.position.set(x + (Math.random() - 0.5) * 0.4, 0.7, -lane + (Math.random() - 0.5) * 0.4);
      p.vx = 0.6 + Math.random() * 2.6; p.vy = 2.2 + Math.random() * 3.2; p.vz = -0.4 - Math.random() * 1.6;
      p.spin = new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9); p.t = 0; p.life = 4 + Math.random() * 3;
    }
  }
  function updatePapers(dt, t) {
    for (const p of papers) {
      if (!p.m.visible) continue;
      p.t += dt;
      if (p.t > p.life) { p.m.visible = false; continue; }
      p.vy += (-0.9 + Math.sin(t * 3 + p.life * 7) * 1.1) * dt; // gentle flutter, slowly sinking
      p.vx += 0.5 * dt;
      p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
      p.m.rotation.x += p.spin.x * dt; p.m.rotation.y += p.spin.y * dt; p.m.rotation.z += p.spin.z * dt;
      const fade = Math.min(1, (p.life - p.t) / 0.8); p.m.scale.setScalar(Math.max(0.01, fade));
    }
  }
  function summitHug(x, lane) {
    const v = laneViews.get(lane);
    if (v?.extras?.partner) v.extras.partner.userData.hugT = 1.4;
    hearts(x, 1.1, -lane, 36); spawnRing(x, 0.2, -lane, '#E58FAE', 3.2, 0.7); saveBounce = 0.5;
  }
  function summitFound(id) {
    for (const v of laneViews.values()) { const sp = v.extras.sparkles?.get(id); if (sp) { sp.visible = false; burst(sp.position.x, sp.position.y, -v.n, '#F2C872', 14, 1.6, 2.2, 0.6, 0.9); } }
  }

  // ---------- lane construction ----------
  const perf = { builds: 0, buildMs: 0, buildMax: 0 };
  const perfQA = { builds: 0, buildMs: 0, buildMax: 0 }; // separate counters for __tropaQA.perf() (?perf=1 resets `perf`)
  function buildLane(n) {
    const t0 = performance.now();
    const res = buildLaneInner(n);
    const dtb = performance.now() - t0; perf.builds++; perf.buildMs += dtb; perf.buildMax = Math.max(perf.buildMax, dtb);
    perfQA.builds++; perfQA.buildMs += dtb; perfQA.buildMax = Math.max(perfQA.buildMax, dtb);
    return res;
  }
  function buildLaneInner(n) {
    const lane = world.getLane(n);
    const g = new THREE.Group();
    g.position.z = -n;
    const view = { n, lane, group: g, movers: [], pickups: new Map(), extras: {} };
    const platform = isPlatformLane(lane.type);
    const isChasm = isChasmLane(lane.type);
    const calm = opts.getCalmView ? !!opts.getCalmView() : true;
    const gMap = calm ? CALM_GROUNDS : GROUNDS;
    const pal = gMap[lane.type === 'camp' && !lane.summitZone ? 'camp' : lane.ground] || gMap.snow;
    const cols = SPAN * 2 + 1;
    const blocks = takeInst(`blocks:${cols}`, blockGeo, () => blockMat, cols);
    blocks.receiveShadow = true;
    let i = 0;
    for (let x = -SPAN; x <= SPAN; x++) {
      let y = -0.17, hex;
      const r = hash2(n, x);
      const outer = Math.abs(x) > COLS;
      const drop = isDropCell(lane, x);
      if (drop) {
        hex = lane.ridge ? '#6D6898' : lane.sky === 'night' ? '#121E3D' : '#6A8BB8';
        y = -3.4; // sheer high-altitude drop-off into floating clouds
      } else if (isChasm) {
        // Deep platformless K2 crevasse abyss (zero platforms!)
        hex = outer ? '#050D1C' : '#061022';
        y = -2.25;
      } else if (isHoleAt(lane, x)) {
        // Open floor pit carved right into snow/rock/obsidian/glass lanes
        hex = '#061022';
        y = -2.15;
      } else if (lane.fragile?.has(x)) {
        // Dark crevasse chasm sits underneath a crumbling cornice slab
        hex = '#263B5E'; y = -0.95;
      } else if (lane.type === 'slide') { hex = pal[Math.floor(r * pal.length)]; if (outer) { hex = '#C9DEEE'; y += 0.06 + r * 0.05; } }
      else if (platform) {
        if (lane.type === 'stream') { hex = r < 0.5 ? '#9CC6E4' : '#8FBDDF'; y = -0.32; }
        else { hex = r < 0.5 ? '#3E5F8F' : '#355585'; y = -0.95; }
      } else {
        hex = pal[Math.floor(r * pal.length)];
        if (outer) y += (calm ? 0.10 : 0.04) + r * 0.05; // clean raised outer corridor frame
        // the trodden route: a subtle compacted track following the guaranteed path
        if (n > 0 && x === world.pathAt(n) && !['camp', 'gate_closed'].includes(lane.type)) hex = TRACK[lane.ground] || '#E9ECF2';
        if (lane.type === 'gate_closed') hex = '#E3ECF8';
      }
      c.set(hex).offsetHSL(0, 0, (hash2(x, n * 3) - 0.5) * (calm && !outer ? 0.012 : 0.03));
      if (outer && calm && !drop && !isChasm) c.multiplyScalar(0.68);
      if (lane.summitZone && !drop) {
        // the summit dome: bright wind-packed snow that falls away at the edges (cornice rim)
        const sTop = world.summitTop ?? SUMMIT_TOP;
        c.set(outer ? '#E9EEF6' : r < 0.5 ? '#FBFCFF' : '#F2F6FB');
        y = -0.17 - (Math.abs(x) > COLS ? (Math.abs(x) - COLS) * 0.22 : 0) - Math.max(0, n - sTop + 2) * 0.05 * Math.abs(x) / COLS;
      }
      if (lane.summitVoid) m4.makeScale(0.0001, 0.0001, 0.0001);
      else m4.makeTranslation(x, y, 0);
      blocks.setMatrixAt(i, m4); blocks.setColorAt(i, c); i++;
    }
    blocks.instanceMatrix.needsUpdate = true; blocks.instanceColor.needsUpdate = true;
    g.add(blocks);

    // K2 crumbling snow cornice slabs (sit over the chasm until stepped on for CRUMBLE_TIME)
    if (lane.fragile?.size) {
      view.extras.fragile = new Map();
      for (const fxCol of lane.fragile) {
        const fg = new THREE.Group();
        const slab = new THREE.Mesh(sgeo(0.94, 0.28, 0.94), smat('#D7ECF8'));
        slab.position.y = -0.14; slab.receiveShadow = true; fg.add(slab);
        // Dark-blue crack lines across the top so fragile tiles read immediately
        const cr1 = new THREE.Mesh(sgeo(0.76, 0.015, 0.05), smat('#4C76A8')); cr1.position.set(0, 0.008, -0.12); cr1.rotation.y = 0.35; fg.add(cr1);
        const cr2 = new THREE.Mesh(sgeo(0.55, 0.015, 0.045), smat('#4C76A8')); cr2.position.set(0.1, 0.008, 0.16); cr2.rotation.y = -0.5; fg.add(cr2);
        const rim = new THREE.Mesh(sgeo(0.94, 0.04, 0.06), smat('#FFFFFF')); rim.position.set(0, -0.01, 0.44); fg.add(rim);
        fg.userData.cracks = [cr1, cr2];
        fg.userData.key = `${n},${fxCol}`; fg.userData.tileKey = `${n}:${fxCol}`;
        if (sim.state.clearedShelves?.has(n) || sim.state.clearedTiles?.has(`${n}:${fxCol}`)) { cr1.visible = cr2.visible = false; }
        fg.position.set(fxCol, 0, 0);
        if (sim.state.collapsed?.has(`${n},${fxCol}`)) fg.visible = false;
        g.add(fg);
        view.extras.fragile.set(fxCol, fg);
      }
    }
    // K2 cracking snow bridges spanning platformless chasms (collapse in 0.65s via sim.state.crumble / collapsed)
    if (isChasm && lane.bridges?.size) {
      if (!view.extras.fragile) view.extras.fragile = new Map();
      for (const bx of lane.bridges) {
        if (!isBridgeAt(lane, bx)) continue;
        const bg = new THREE.Group();
        const deck = new THREE.Mesh(sgeo(0.92, 0.18, 1.06), smat('#EAF6FF'));
        deck.position.y = -0.09; deck.receiveShadow = true; bg.add(deck);
        const archCore = new THREE.Mesh(sgeo(0.86, 0.12, 0.56), smat('#B7DCF2'));
        archCore.position.y = -0.20; bg.add(archCore);
        const abutA = new THREE.Mesh(sgeo(0.84, 0.16, 0.22), smat('#92C5E6')); abutA.position.set(0, -0.26, 0.42); bg.add(abutA);
        const abutB = new THREE.Mesh(sgeo(0.84, 0.16, 0.22), smat('#92C5E6')); abutB.position.set(0, -0.26, -0.42); bg.add(abutB);
        const trimF = new THREE.Mesh(sgeo(0.92, 0.035, 0.06), smat('#FFFFFF')); trimF.position.set(0, 0, 0.49); bg.add(trimF);
        const trimB = new THREE.Mesh(sgeo(0.92, 0.035, 0.06), smat('#FFFFFF')); trimB.position.set(0, 0, -0.49); bg.add(trimB);
        // Clear blue crack lines across the top so bridges read as temporary/fragile at a glance
        const cr1 = new THREE.Mesh(sgeo(0.76, 0.018, 0.055), smat('#3D6FA8')); cr1.position.set(0, 0.008, -0.14); cr1.rotation.y = 0.32; bg.add(cr1);
        const cr2 = new THREE.Mesh(sgeo(0.62, 0.018, 0.05), smat('#3D6FA8')); cr2.position.set(0.08, 0.008, 0.16); cr2.rotation.y = -0.46; bg.add(cr2);
        bg.userData.cracks = [cr1, cr2];
        bg.userData.key = `${n},${bx}`; bg.userData.tileKey = `${n}:${bx}`;
        if (sim.state.clearedTiles?.has(`${n}:${bx}`)) { cr1.visible = cr2.visible = false; }
        bg.position.set(bx, 0, 0);
        if (sim.state.collapsed?.has(`${n},${bx}`)) bg.visible = false;
        g.add(bg);
        view.extras.fragile.set(bx, bg);
      }
    }
    if (isChasm) {
      // Unlit deep midnight abyss plane inside the crevasse so it reads unmistakably as a bottomless drop even in bright sun
      const abyss = new THREE.Mesh(
        sgeo(SPAN * 2 + 1, 0.04, 0.86),
        _abyssVoidMat || (_abyssVoidMat = new THREE.MeshBasicMaterial({ color: '#071326' }))
      );
      abyss.position.set(0, -0.34, 0);
      g.add(abyss);
      // Subtle cold mist highlight far down the centreline
      const shimmer = new THREE.Mesh(
        sgeo(COLS * 2 + 2.5, 0.02, 0.16),
        _chasmShimmerMat || (_chasmShimmerMat = new THREE.MeshBasicMaterial({ color: '#1E5B88', transparent: true, opacity: 0.28, depthWrite: false }))
      );
      shimmer.position.set(0, -0.31, 0);
      g.add(shimmer);
      view.extras.chasmShimmer = shimmer;
      // Night moonlight rim highlight so chasms remain unmistakably crisp outside the Ch 5 headlamp center
      if (lane.sky === 'night') {
        const rimMat = _chasmNightRimMat || (_chasmNightRimMat = new THREE.MeshBasicMaterial({ color: '#86CCE8', transparent: true, opacity: 0.72, fog: false }));
        const rimF = new THREE.Mesh(sgeo(COLS * 2 + 1.4, 0.02, 0.06), rimMat); rimF.position.set(0, 0.015, 0.46);
        const rimB = new THREE.Mesh(sgeo(COLS * 2 + 1.4, 0.02, 0.06), rimMat); rimB.position.set(0, 0.015, -0.46);
        g.add(rimF, rimB);
      }
    }
    if (lane.holes?.size && !lane.summitVoid) {
      const voidMat = _abyssVoidMat || (_abyssVoidMat = new THREE.MeshBasicMaterial({ color: '#071326' }));
      const nightRim = lane.sky === 'night'
        ? (_chasmNightRimMat || (_chasmNightRimMat = new THREE.MeshBasicMaterial({ color: '#86CCE8', transparent: true, opacity: 0.72, fog: false })))
        : null;
      for (const hx of lane.holes) {
        const pit = new THREE.Mesh(sgeo(0.84, 0.04, 0.84), voidMat);
        pit.position.set(hx, -0.27, 0);
        g.add(pit);
        if (nightRim) {
          const r1 = new THREE.Mesh(sgeo(0.94, 0.018, 0.055), nightRim); r1.position.set(hx, 0.022,  0.45);
          const r2 = new THREE.Mesh(sgeo(0.94, 0.018, 0.055), nightRim); r2.position.set(hx, 0.022, -0.45);
          const r3 = new THREE.Mesh(sgeo(0.055, 0.018, 0.86), nightRim); r3.position.set(hx - 0.45, 0.022, 0);
          const r4 = new THREE.Mesh(sgeo(0.055, 0.018, 0.86), nightRim); r4.position.set(hx + 0.45, 0.022, 0);
          g.add(r1, r2, r3, r4);
        }
      }
    }

    // K2 vertical rockfall chutes (warning reticle + crater rubble + growing shadow + falling granite boulder)
    if (lane.type === 'chute' && lane.chutes) {
      view.extras.chutes = [];
      for (const ch of lane.chutes) {
        const ringMat = takeMat('chuteRing', () => new THREE.MeshBasicMaterial({ transparent: true }), (m) => { m.color.set('#E87A4A'); m.opacity = 0.36; });
        const ring = new THREE.Mesh(chuteRingGeo(), ringMat);
        ring.position.set(ch.col, 0, 0);
        g.add(ring);
        const shMat = takeMat('chuteShadow', () => new THREE.MeshBasicMaterial({ transparent: true }), (m) => { m.color.set('#182744'); m.opacity = 0; });
        const shadow = new THREE.Mesh(sgeo(0.75, 0.015, 0.75), shMat);
        shadow.position.set(ch.col, 0.01, 0);
        shadow.visible = false;
        g.add(shadow);
        const rock = makePropMesh('chute_boulder') || makePropMesh('rock_chunk');
        if (rock) { rock.visible = false; rock.position.set(ch.col, 8, 0); g.add(rock); }
        view.extras.chutes.push({ ch, ring, ringMat, shadow, shMat, rock });
      }
    }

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
      const flagMat = takeMat('seracFlag', () => new THREE.MeshLambertMaterial(), (m) => m.color.set('#F4F1EA')); view.extras.flagMat = flagMat;
      const mk = (x) => { const pole = new THREE.Group(); const p = new THREE.Mesh(sgeo(0.06, 1.1, 0.06), smat('#F4F1EA')); p.position.y = 0.55; const f = new THREE.Mesh(sgeo(0.32, 0.2, 0.03), flagMat); f.position.set(0.17 * Math.sign(-x), 0.98, 0); pole.add(p, f); pole.position.set(x, 0, -0.38); g.add(pole); return f; };
      view.extras.flags = [mk(-COLS - 0.75), mk(COLS + 0.75)];
      const avalanche = new THREE.Group();
      const core = makePropMesh('serac_tall'); if (core) { core.scale.set(1.1, 0.75, 0.9); avalanche.add(core); }
      for (let k = 0; k < 10; k++) { const p = new THREE.Mesh(sgeo(0.28, 0.28, 0.28), smat('#FFFFFF')); p.position.set((k % 5 - 2) * 0.3, 0.2 + (k > 4 ? 0.45 : 0), (k % 3 - 1) * 0.3); avalanche.add(p); }
      avalanche.visible = false; g.add(avalanche); view.extras.avalanche = avalanche;
    }
    if (lane.type === 'wind') {
      const streakMesh = takeInst('windStreak', sgeo(0.55, 0.032, 0.032), () => new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true }), 14, (m) => { m.opacity = 0.22; });
      view.extras.streakMat = streakMesh.material;
      streakMesh.frustumCulled = false;
      const streakPos = new Float32Array(14 * 3);
      const a = streakMesh.instanceMatrix.array;
      for (let k = 0; k < 14; k++) {
        const sx = (k / 14) * 17 - 8.5, sy = 0.2 + (k % 4) * 0.25, sz = (k % 3 - 1) * 0.3;
        streakPos[k * 3] = sx; streakPos[k * 3 + 1] = sy; streakPos[k * 3 + 2] = sz;
        const o = k * 16;
        a[o] = 1; a[o + 5] = 1; a[o + 10] = 1; a[o + 15] = 1;
        a[o + 12] = sx; a[o + 13] = sy; a[o + 14] = sz;
      }
      streakMesh.instanceMatrix.needsUpdate = true;
      g.add(streakMesh);
      view.extras.streakMesh = streakMesh;
      view.extras.streakPos = streakPos;
      // Edge wind pennants fluttering in the gust direction so wind strips are unmistakably readable at a glance
      const mkSock = (x) => {
        const pole = new THREE.Group();
        const p = new THREE.Mesh(sgeo(0.05, 0.95, 0.05), smat('#8C6A4A')); p.position.y = 0.475;
        const cloth = new THREE.Mesh(sgeo(0.36, 0.14, 0.025), smat('#5B8FD0')); cloth.position.set(lane.dir * 0.19, 0.86, 0);
        pole.add(p, cloth); pole.position.set(x, 0, -0.32); g.add(pole);
        return cloth;
      };
      view.extras.windSocks = [mkSock(-COLS - 0.65), mkSock(COLS + 0.65)];
    }

    // ---- static scenery: everything that doesn't move goes into ONE merged mesh per lane ----
    const batch = createBatch();
    const place = (kind, x, scale = 1, rot = 0, y = 0) => {
      const e = getPropGeometry(kind); if (!e) return;
      batch.addGeometry(e.geometry, placeMatrix(x, y, 0, rot, scale));
    };
    for (const [x, kind] of lane.obstacles) {
      if (kind === 'tent_mess_tail' || kind === 'snowman' || kind.startsWith('summit_')) continue;
      const rot = (hash2(n, x * 5) < 0.5 ? 0 : Math.PI / 2) * (kind.startsWith('tent') ? 1 : hash2(x, n));
      place(kind, kind === 'tent_mess' ? x + 0.5 : x, 1, kind === 'tent_mess' ? 0 : rot);
    }
    for (const d of lane.deco) {
      if (isDropCell(lane, d.x)) continue;
      if (lane.special === 'yeti' && d.x === -(COLS + 1)) continue; // keep his spot clear
      const sc = 0.85 + hash2(d.x, n) * 0.35;
      place(d.kind, d.x + (hash2(n, d.x) - 0.5) * 0.3, sc, hash2(d.x * 7, n) * Math.PI * 2);
    }
    // wide screens: keep the valley going past DECO with sparser scenery (never over drop-off abysses)
    if (SPAN > DECO && lane.deco.length) for (let c = DECO + 1; c <= SPAN; c++) for (const side of [-1, 1]) {
      const x = side * c;
      if (isDropCell(lane, x)) continue;
      if (hash2(n * 7 + 3, x) < (calm ? 0.16 : 0.45)) { const kind = lane.deco[Math.floor(hash2(x, n * 13) * lane.deco.length)].kind; place(kind, x + (hash2(n, x) - 0.5) * 0.3, 0.85 + hash2(x, n) * 0.35, hash2(x * 7, n) * Math.PI * 2); }
    }
    // Sculpted indie cliffs, glacial ice spires & snowdrift corridor rims along the unplayable sides (merged into lane batch = 0 extra draw calls)
    // Keyed by both biome AND lane.silhouette so consecutive K2 encounter chunks read with unmistakable 3D edge contrast!
    const hasCrossTraffic = (lane.movers && !lane.platform) || lane.type === 'serac' || isChasm;
    // K2 Zone-Wide Wind-Socks / Alpine Prayer-Pennants on outer cliff edges every 4 lanes inside Wind Zones
    if (lane.inWindZone && (n % 4 === 0) && !hasCrossTraffic && !lane.summitVoid && !lane.summitZone) {
      const mkZoneSock = (x) => {
        const pole = new THREE.Group();
        const post = new THREE.Mesh(sgeo(0.05, 1.25, 0.05), smat('#8C6A4A')); post.position.y = 0.625;
        const pivot = new THREE.Group();
        pivot.position.set(0, 1.15, 0);
        pivot.rotation.order = 'YXZ';
        const seg1 = new THREE.Mesh(sgeo(0.22, 0.14, 0.04), smat('#F06A3E')); seg1.position.set(0.12, 0, 0);
        const seg2 = new THREE.Mesh(sgeo(0.20, 0.11, 0.035), smat('#FFFBF5')); seg2.position.set(0.33, 0, 0);
        const seg3 = new THREE.Mesh(sgeo(0.18, 0.08, 0.03), smat(n % 8 === 0 ? '#F2C872' : '#D8415B')); seg3.position.set(0.52, 0, 0);
        pivot.add(seg1, seg2, seg3);
        pole.add(post, pivot);
        pole.position.set(x, 0, -0.28);
        g.add(pole);
        return pivot;
      };
      view.extras.zoneWindSocks = [mkZoneSock(-(COLS + 0.72)), mkZoneSock(COLS + 0.72)];
    }
    if (!platform && !hasCrossTraffic) {
      const sil = lane.silhouette || null;
      const silIce = sil === 'serac_sweep' || sil === 'bottleneck_arch' || sil === 'crevasse_bridge' || sil === 'ice_slide' || sil === 'snow_shelf';
      const silBasalt = sil === 'chimney_slot' || sil === 'basalt_spire' || sil === 'chute_cascade' || sil === 'cornice_ridge';
      const silLow = sil === 'prayer_arch' || sil === 'caravan' || sil === 'welcome_trail';
      const iceWall = silIce || (!silBasalt && ICE_CLIFF_BIOMES.has(lane.biome));
      const cliffCols = iceWall
        ? ['#B8D9F0', '#9DC7E8', '#E5F2FB']
        : lane.biome === 'yellow_band'
        ? ['#B29A6D', '#9B8458', '#F2EEE6']
        : silBasalt || ['abruzzi', 'black_pyramid', 'karakoram_ridge', 'bottleneck'].includes(lane.biome)
        ? ['#3D4559', '#2F3647', '#DCE7F4']
        : silLow
        ? ['#8B847B', '#787168', '#F4F0EA']
        : ['#768399', '#626F85', '#EFF4FA'];
      const heightBoost = silBasalt ? 1.32 : silIce ? 1.2 : silLow ? 0.65 : 1.0;
      const rimDensity = silBasalt ? 0.78 : silLow ? 0.34 : 0.68;
      // Soft snowdrift ridge banks right along the outer rim so the 9-column trail feels sculpted into the mountain
      for (const side of [-1, 1]) {
        const rx = side * (COLS + 0.72);
        if (!isDropCell(lane, side * (COLS + 1))) {
          const rh = (0.16 + hash2(n, side * 5) * 0.14 + (n % 4) * 0.02) * (silBasalt ? 1.45 : 1.0);
          batch.addBox(rx - 0.22, 0.04, -0.46, 0.44, rh, 0.92, silBasalt ? cliffCols[0] : cliffCols[2]);
        }
        // Stepped cliff walls & glacial spires rising away from the playable trail
        for (let step = 2; step <= Math.min(SPAN - COLS, 5); step++) {
          const cx = side * (COLS + step);
          if (isDropCell(lane, cx)) continue;
          const rnd = hash2(n * 5 + step, side * 19);
          if (rnd < (step === 2 ? (silBasalt ? 0.62 : 0.42) : rimDensity)) {
            const baseH = ((step - 1) * (iceWall ? 0.62 : 0.48) + rnd * 0.75) * heightBoost;
            const w = 0.92 + (rnd * 0.28);
            batch.addBox(cx - w / 2, 0.0, -0.5, w, baseH, 1.0, cliffCols[step % 2]);
            batch.addBox(cx - w * 0.46, baseH, -0.46, w * 0.92, 0.14, 0.92, cliffCols[2]); // crisp snow cap!
            if (iceWall && rnd > 0.55) batch.addBox(cx - 0.24, baseH + 0.14, -0.24, 0.48, 0.58 * heightBoost, 0.48, '#EAF5FD');
          }
        }
      }
    }
    // Starlight Stepping Stones (Everest Death Zone 8 100–8 350 m): glowing golden-cyan tiles
    if (lane.starlight?.size) {
      view.extras.starlight = new Map();
      for (const sxCol of lane.starlight) {
        const sg = new THREE.Group();
        const padMat = takeMat('starPad', () => new THREE.MeshBasicMaterial({ color: '#FFE8A0', transparent: true }), (m) => { m.opacity = 0.72; });
        const pad = new THREE.Mesh(sgeo(0.76, 0.04, 0.76), padMat); pad.position.y = 0.02;
        const beamMat = takeMat('starBeam', () => new THREE.MeshBasicMaterial({ color: '#AEE8FF', transparent: true, depthWrite: false }), (m) => { m.opacity = 0.22; });
        const beam = new THREE.Mesh(sgeo(0.46, 1.4, 0.46), beamMat); beam.position.y = 0.72;
        const glow = new THREE.Sprite(glowMatFn()); glow.scale.set(1.2, 1.2, 1); glow.position.y = 0.25;
        sg.add(pad, beam, glow);
        sg.position.set(sxCol, 0, 0);
        g.add(sg);
        view.extras.starlight.set(sxCol, { grp: sg, padMat, beamMat });
      }
    }
    // Warm twilight/night golden lantern light pools on camp lanes & Balcony stove
    if ((lane.type === 'camp' || lane.special === 'balcony') && !lane.summitVoid && !lane.summitZone && hasDoc) {
      const lamp = new THREE.Sprite(warmGlowMatFn());
      const lx = lane.special === 'balcony' ? (lane.balconyStoveX ?? 1) : (n % 2 ? -COLS - 1.2 : COLS + 1.2);
      lamp.scale.set(lane.special === 'balcony' ? 3.2 : 2.8, lane.special === 'balcony' ? 3.2 : 2.8, 1);
      lamp.position.set(lx, 0.65, 0);
      g.add(lamp);
      view.extras.campLamp = lamp;
    }
    // Geneva Spur Golden Sherpa Yak (visible during clear sunbreak window!)
    if (lane.goldenYak) {
      const ym = makePropMesh('golden_yak');
      if (ym) {
        const yh = new THREE.Group(); yh.add(ym);
        if (lane.goldenYak.dir < 0) ym.rotation.y = Math.PI;
        if (hasDoc) {
          const halo = new THREE.Sprite(warmGlowMatFn()); halo.scale.set(2.0, 2.0, 1); halo.position.y = 0.65; yh.add(halo);
        }
        yh.visible = false;
        g.add(yh);
        view.extras.goldenYak = { holder: yh, mesh: ym, spec: lane.goldenYak };
      }
    }
    if (lane.type === 'slide') {
      // long white glints and a few blue cracks: reads as polished, slippery ice
      for (let x = -COLS; x <= COLS; x++) {
        if (lane.obstacles.has(x) || lane.holes?.has(x)) continue;
        const r = hash2(x * 5, n * 3);
        if (r < 0.55) batch.addBox(x - 0.32 + r * 0.2, 0.004, -0.3 + hash2(n, x) * 0.5, 0.42 + r * 0.3, 0.006, 0.05, '#F4FBFF', false);
        if (r > 0.8) batch.addBox(x - 0.2, 0.004, -0.1, 0.03, 0.006, 0.36, '#6FA6D6', false);
      }
    } else if (!lane.summitVoid && !isChasm) addDetails(batch, lane, n, platform, SPAN, calm);
    // Open floor holes: crisp overhanging snow/ice lips around all 4 edges (merged into lane batch = 0 extra draw calls)
    if (lane.holes?.size && !lane.summitVoid) {
      for (const hx of lane.holes) {
        // Outer bright snow/ice bevel frame (#EAF5FE) at x ± 0.45, z ± 0.45
        batch.addBox(hx - 0.50, -0.04,  0.41, 1.00, 0.065, 0.09, '#EAF5FE');
        batch.addBox(hx - 0.50, -0.04, -0.50, 1.00, 0.065, 0.09, '#EAF5FE');
        batch.addBox(hx - 0.50, -0.04, -0.41, 0.09, 0.065, 0.82, '#EAF5FE');
        batch.addBox(hx + 0.41, -0.04, -0.41, 0.09, 0.065, 0.82, '#EAF5FE');
        // Inner dark-blue icy vertical walls dropping into the deep midnight pit
        batch.addBox(hx - 0.42, -0.28,  0.35, 0.84, 0.25, 0.06, '#2A5580');
        batch.addBox(hx - 0.42, -0.28, -0.41, 0.84, 0.25, 0.06, '#1E4066');
        batch.addBox(hx - 0.41, -0.28, -0.35, 0.06, 0.25, 0.70, '#2A5580');
        batch.addBox(hx + 0.35, -0.28, -0.35, 0.06, 0.25, 0.70, '#1E4066');
      }
    }
    // Platformless chasm: crisp overhanging snow lips along both z = +0.46 and z = -0.46 edges + hanging icicles (merged into batch)
    if (isChasm && !lane.summitVoid) {
      let lipLo = -SPAN, lipHi = SPAN;
      while (lipLo < -COLS && isDropCell(lane, lipLo)) lipLo++;
      while (lipHi > COLS && isDropCell(lane, lipHi)) lipHi--;
      const lipW = lipHi - lipLo + 1;
      const lipX0 = lipLo - 0.5;
      batch.addBox(lipX0, -0.09,  0.40, lipW, 0.11, 0.12, '#EAF5FE');
      batch.addBox(lipX0, -0.09, -0.52, lipW, 0.11, 0.12, '#EAF5FE');
      batch.addBox(lipX0, -0.34,  0.42, lipW, 0.25, 0.08, '#28527C');
      batch.addBox(lipX0, -0.34, -0.50, lipW, 0.25, 0.08, '#1B3A5E');
      for (let x = lipLo; x <= lipHi; x++) {
        if (hash2(x, n * 5) < 0.38) batch.addBox(x - 0.04 + (hash2(n, x) - 0.5) * 0.55, -0.52, 0.42, 0.07, 0.24, 0.05, '#CFE8FA');
      }
    }
    if (lane.type === 'queue') for (let x = -SPAN; x <= SPAN; x += 3) { batch.addBox(x - 0.03, 0, -0.15, 0.06, 0.62, 0.06, '#C9D2DC'); }
    if (lane.type === 'chute' && lane.chutes) {
      // Static impact scree pebbles merged into the lane batch (0 extra draw calls)
      for (const ch of lane.chutes) {
        batch.addBox(ch.col - 0.29, 0, -0.24, 0.14, 0.06, 0.12, '#555E75');
        batch.addBox(ch.col + 0.185, 0, 0.135, 0.11, 0.05, 0.13, '#3B4254');
        batch.addBox(ch.col + 0.11, 0, -0.27, 0.10, 0.04, 0.10, '#6E7588');
      }
    }
    if (lane.obstacles.get(2) === 'snowman') addSnowman(batch, 2);
    if (world.mountain !== 'k2' && n === KASYM_BEST_LANE) addSnowHeart(batch, COLS - 0.05);
    const yl = yetiLaneOf(world);
    if (yl && n < yl && n >= yl - 3 && !platform) addYetiPrints(batch, -4.0 + (yl - n) * 1.15);
    if (lane.special === 'flag_6650') place('flag_6650', COLS + 0.8, 1.15);
    if (lane.summitZone) buildSummitLane(g, batch, lane, n, view);
    if (lane.landmark === 'resting_climber' && !platform && !hasCrossTraffic) place('resting_climber', -(COLS + 1.1), 1.05, 0.25);
    if (lane.landmark === 'memorial_cairn' && !platform && !hasCrossTraffic) place('memorial_cairn', COLS + 1.1, 1.05, -0.2);
    // K2 3D Meso-Weenie Chapter Landmarks (merged into lane static batch = 0 extra draw calls; guarded against platform/mover clipping & outside -4..4)
    if (!platform && !hasCrossTraffic) {
      if (lane.landmark === 'k2_baltoro_arch') {
        place('k2_baltoro_arch', -(COLS + 1.35), 1.15, 0.15);
        place('k2_baltoro_arch', COLS + 1.35, 1.15, -0.15);
        const y0 = 2.45, x0 = -(COLS + 1.25), x1 = COLS + 1.25, N = 22;
        for (let k = 0; k <= N; k++) {
          const u = k / N, fx = x0 + (x1 - x0) * u, fy = y0 - Math.sin(u * Math.PI) * 0.35;
          batch.addBox(fx - 0.25, fy - 0.015, -0.18, 0.5, 0.03, 0.03, '#8C6A4A', false);
          if (k > 0 && k < N) batch.addBox(fx - 0.14, fy - 0.28, -0.17, 0.28, 0.26, 0.02, PALETTE.prayerFlags[k % 5], false);
        }
      }
      if (lane.landmark === 'k2_chimney_slab') {
        place('k2_chimney_slab', -(COLS + 1.3), 1.22, 0.08);
        place('k2_chimney_slab', COLS + 1.3, 1.22, Math.PI - 0.08);
        place('rope_anchor', -(COLS + 0.65), 1.05, 0);
        place('rope_anchor', COLS + 0.65, 1.05, Math.PI);
      }
      if (lane.landmark === 'k2_basalt_spire') {
        place('k2_basalt_spire', -(COLS + 1.55), 1.35, 0.12);
        if (!isDropCell(lane, COLS + 2)) place('k2_basalt_spire', COLS + 1.75, 0.92, -0.4);
      }
      if (lane.landmark === 'k2_serac_wall') {
        place('k2_serac_wall', -(COLS + 1.5), 1.3, 0.1);
        if (!isDropCell(lane, COLS + 2)) place('serac_tall', COLS + 1.65, 1.15, -0.2);
      }
      if (lane.landmark === 'k2_bottleneck_arch') {
        place('k2_bottleneck_arch', -(COLS + 1.55), 1.35, 0);
        if (!isDropCell(lane, COLS + 2)) place('k2_serac_wall', COLS + 1.65, 1.05, Math.PI);
      }
      if (lane.landmark === 'k2_summit_beacon') {
        const bx = lane.special === 'summit' ? -(COLS + 0.8) : COLS + 1.2;
        place('k2_summit_beacon', bx, lane.special === 'summit' ? 1.2 : 1.05, 0.1);
      }
    }
    // K2 fork: a Y of route-coloured tiles (run-up → fork row → split corridor) so the choice reads at a glance
    if (lane.fork && String(lane.special || '').startsWith('fork')) {
      const fk = lane.fork, lt = fk.left.tint || '#5FB2EC', rt = fk.right.tint || '#E9965A';
      const tile = (c, col, h = 0.02) => batch.addBox(c - 0.42, 0.015, -0.42, 0.84, h, 0.84, col, false);
      const d = n - fk.lane;
      if (lane.special === 'fork_runup') {
        if (d === -2) tile(0, '#F4EEE4');
        if (d === -1) { tile(-1, lt); tile(0, '#F4EEE4'); tile(1, rt); }
      } else if (lane.special === 'fork') {
        for (let c = -COLS; c <= -1; c++) tile(c, lt);
        for (let c = 1; c <= COLS; c++) tile(c, rt);
        tile(0, '#F4EEE4');
      } else if (!fk.chosen || lane.special === 'fork_gate') {
        // split rows: both routes until you pick; afterwards only your route keeps its colour on the gate row
        if (!fk.chosen || fk.chosen === 'left') for (let c = -COLS; c <= -1; c++) tile(c, lt);
        if (!fk.chosen || fk.chosen === 'right') for (let c = 1; c <= COLS; c++) tile(c, rt);
      }
      if (lane.special === 'fork_gate') {
        // route marker on the spine: a tall cairn pole with one pennant pointing down each route
        batch.addBox(-0.07, 0.35, -0.07, 0.14, 1.55, 0.14, '#6B5A48');
        batch.addBox(-0.52, 1.5, -0.03, 0.45, 0.26, 0.04, lt);
        batch.addBox(0.07, 1.5, -0.03, 0.45, 0.26, 0.04, rt);
      }
    }
    if (lane.special === 'gate') {
      batch.addBox(-COLS - 1, 0.52, 0.27, COLS * 2 + 2, 0.06, 0.06, '#8F263F');
      for (let k = -COLS - 1; k <= COLS + 1; k++) batch.addBox(k - 0.11, 0.3, 0.29, 0.22, 0.24, 0.02, PALETTE.prayerFlags[(k + 10) % 5]);
    }
    // prayer-flag strings over camps, Base Camp and Prayer Pass lanes (never slice visually across a chasm!)
    const nearChasm = isChasm
      || (n > 0 && world.getLane(n - 1)?.type === 'chasm')
      || (n < (world.summitLane ?? SUMMIT_LANE) && world.getLane(n + 1)?.type === 'chasm');
    if (!nearChasm && (n < -4 || n > 3) && !lane.summitVoid && !lane.summitZone && ((lane.type === 'camp' && hash2(n, 99) < 0.6) || (lane.biome === 'prayer_pass' && !platform && hash2(n, 99) < 0.45) || ((lane.biome === 'base_camp' || lane.biome === 'k2_base') && lane.type === 'safe' && hash2(n, 99) < 0.22))) {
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
    // Partner Camp Gift parcel sitting glowing right beside the path
    if (lane.partnerGift && !sim.state.giftsClaimed?.has(lane.partnerGift.key)) {
      const pgGrp = new THREE.Group();
      const pm = makePropMesh('partner_gift');
      if (pm) {
        pm.castShadow = false;
        pm.scale.setScalar(1.12);
        pgGrp.add(pm);
      }
      if (hasDoc) {
        const halo = new THREE.Sprite(warmGlowMatFn());
        halo.scale.set(2.1, 2.1, 1);
        halo.position.set(0, 0.45, 0);
        pgGrp.add(halo);
      }
      pgGrp.position.set(lane.partnerGift.col, 0, 0);
      g.add(pgGrp);
      view.extras.partnerGift = { grp: pgGrp, mesh: pm, key: lane.partnerGift.key };
    }
    for (const f of (opts.getFlags?.() || [])) {
      if (f.lane !== n) continue;
      g.add(signPost(f.label, f.side * (COLS + 0.85), f.color));
    }
    // unchosen K2 fork: the first rows past the split sit under a cloud bank — the route is revealed when you pick it
    const fkVeil = world.forks?.find((f) => !f.chosen && n >= f.branchFrom && n < f.branchFrom + 6);
    if (fkVeil) {
      // chunky voxel cloud puffs (same look as the sky clouds); the first row is low and sparse so the edge feels soft
      const k = n - fkVeil.branchFrom;
      const hsh = (a, b) => { let h = Math.imul(a * 374761393 + b * 668265263, 1274126177); h ^= h >>> 13; return ((h >>> 0) % 1000) / 1000; };
      const base = new THREE.Mesh(sgeo(COLS * 2 + 3, k === 0 ? 0.45 : 0.8, 1.04), mistMat(0.92));
      base.position.set(0, k === 0 ? 0.23 : 0.4, 0); g.add(base);
      for (let c = -COLS - 2; c <= COLS + 2; c++) {
        const r1 = hsh(n, c), r2 = hsh(c + 31, n), r3 = hsh(n + 7, c * 3);
        if (k === 0 && r1 < 0.45) continue;
        const w = 1.0 + r1 * 0.9, h = (k === 0 ? 0.35 : 0.55) + r2 * (k === 0 ? 0.35 : 0.7), d = 0.85 + r3 * 0.5;
        const puff = new THREE.Mesh(sgeo(+w.toFixed(2), +h.toFixed(2), +d.toFixed(2)), mistMat(1));
        puff.position.set(c + (r2 - 0.5) * 0.6, (k === 0 ? 0.3 : 0.55) + h / 2, (r1 - 0.5) * 0.3);
        g.add(puff);
      }
    }
    const sign = (world.signs || SIGNS).get(n);
    if (sign) g.add(signPost(sign.text, sign.side * (COLS + 1.3), sign.color, sign.big));
    if (lane.special === 'fork' && lane.fork) {
      g.add(signPost(`← ${lane.fork.left.name}`, -(COLS + 0.9), lane.fork.left.tint || '#4A9CD6', true));
      g.add(signPost(`${lane.fork.right.name} →`, COLS + 0.9, lane.fork.right.tint || '#C86D46', true));
    }
    if (lane.special === 'fork_gate' && lane.fork && !lane.fork.chosen) {
      g.add(signPost(lane.fork.left.tag, -(COLS + 0.9), lane.fork.left.tint || '#4A9CD6', false));
      g.add(signPost(lane.fork.right.tag, COLS + 0.9, lane.fork.right.tint || '#C86D46', false));
    }
    if (lane.landmark === 'resting_climber' && world.mountain === 'everest') {
      g.add(signPost('Зелёные ботинки · 8 500 м', -(COLS + 1.3), '#5E6690', false));
    }
    if (lane.special === 'yeti') { const y = makeYeti(); y.position.set(-(COLS + 0.8), 0, -0.1); y.scale.setScalar(1.15); y.rotation.y = 0.5; g.add(y); view.extras.yeti = y; }
    if (lane.special === 'dog') { const dog = makePropMesh('dog'); if (dog) { dog.position.set(COLS + 0.9, 0, 0); dog.rotation.y = -Math.PI / 2; g.add(dog); view.extras.dog = dog; } }

    // movers (drawn via shared per-kind InstancedMesh pools — 1 draw call per kind instead of 1 per mover)
    if (lane.movers) {
      for (const m of lane.movers) {
        const kind = m.kind;
        const e = getPropGeometry(kind); if (!e) continue;
        const pool = getMoverPool(kind); if (!pool) continue;
        const isPlat = kind.startsWith('ladder') || kind === 'ice_floe';
        const sx = (isPlat && e.size[0] > 0) ? m.len / e.size[0] : 1;
        const baseY = kind === 'ice_floe' ? -0.18 : kind.startsWith('ladder') ? -0.02 : 0;
        const baseZ = lane.type === 'queue' ? 0.05 : 0;
        const flipY = (FACES_PLUS_X.has(kind) && lane.dir < 0) ? -1 : 1;
        const animType = lane.stepper ? 1 : kind === 'snowball' ? 2 : FACES_PLUS_X.has(kind) ? 3 : kind === 'ice_floe' ? 4 : 0;
        view.movers.push({ m, pool, sx, baseY, baseZ, flipY, animType, nightGlow: kind === 'climber_night', phase: hash2(n, Math.round(m.x0 * 10)) * 6.28 });
      }
    }
    root.add(g);
    laneViews.set(n, view);
    return view;
  }

  const _pooledOut = [];
  function disposeLane(view) {
    root.remove(view.group);
    _pooledOut.length = 0;
    view.group.traverse((o) => {
      if (o.isInstancedMesh) { if (o.userData.poolKind) _pooledOut.push(o); else o.dispose(); }
      else if (o.isMesh && o.geometry && o.geometry !== blockGeo && !o.userData.shared && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.isSprite) {
        if (o.userData.signKey) releaseSign(o.userData.signKey);
        else if (o.material.map && o.userData.ownTex) { o.material.map.dispose(); o.material.dispose(); }
      }
    });
    for (const m of _pooledOut) { m.removeFromParent(); giveInst(m); }
    _pooledOut.length = 0;
    giveMat(view.extras.flagMat);
    if (view.extras.chutes) for (const c of view.extras.chutes) { giveMat(c.ringMat); giveMat(c.shMat); }
    if (view.extras.starlight) for (const st of view.extras.starlight.values()) { giveMat(st.padMat); giveMat(st.beamMat); }
    laneViews.delete(view.n);
  }

  // ---------- player ----------
  const player = opts.player; // { root, body }
  root.add(player.root);
  let facingAngle = Math.PI, landSquash = 0, deathAnim = null, bumpT = 0, bumpDir = null, slideLean = 0, ropeT = 0, windTilt = 0;
  const FACING = { up: Math.PI, down: 0, left: -Math.PI / 2, right: Math.PI / 2 };

  // ---------- effects (pooled so bursts never allocate meshes mid-frame) ----------
  const fx = [], fxPool = [];
  const fxGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  const fxMats = {};
  const fxMat = (hex) => fxMats[hex] || (fxMats[hex] = new THREE.MeshLambertMaterial({ color: hex }));
  function burst(x, y, z, hex, count, speed = 1.6, up = 1.8, life = 0.45, size = 1) {
    const mat = fxMat(hex);
    for (let k = 0; k < count; k++) {
      let p;
      if (fxPool.length) { p = fxPool.pop(); p.material = mat; p.visible = true; }
      else if (fx.length < 110) { p = new THREE.Mesh(fxGeo, mat); root.add(p); }
      else { const oldest = fx.shift(); p = oldest.p; p.material = mat; p.visible = true; }
      p.scale.setScalar(size * (0.7 + Math.random() * 0.6));
      p.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      fx.push({ p, vx: Math.cos(a) * speed * (0.4 + Math.random()), vz: Math.sin(a) * speed * (0.4 + Math.random()), vy: up * (0.6 + Math.random() * 0.6), life, t: 0 });
    }
  }
  function spray(x, y, z, dx, dz, hex, count, speed = 2.6, up = 1.4, life = 0.38, size = 0.85) {
    const mat = fxMat(hex);
    const baseAngle = Math.atan2(dz, dx);
    for (let k = 0; k < count; k++) {
      let p;
      if (fxPool.length) { p = fxPool.pop(); p.material = mat; p.visible = true; }
      else if (fx.length < 110) { p = new THREE.Mesh(fxGeo, mat); root.add(p); }
      else { const oldest = fx.shift(); p = oldest.p; p.material = mat; p.visible = true; }
      p.scale.setScalar(size * (0.65 + Math.random() * 0.55));
      p.position.set(x + (Math.random() - 0.5) * 0.16, y, z + (Math.random() - 0.5) * 0.16);
      const a = baseAngle + (Math.random() - 0.5) * 0.95;
      const spd = speed * (0.55 + Math.random() * 0.85);
      fx.push({ p, vx: Math.cos(a) * spd, vz: Math.sin(a) * spd, vy: up * (0.5 + Math.random() * 0.7), life, t: 0 });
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
  const SNOW_N = 520;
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

  // headlamp for night (brighter & wider in K2 Bottleneck); world-space pivot keeps it flat on the ground and pointing ahead (+z in local character space)
  const headlampPivot = new THREE.Group();
  const headlamp = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.4), new THREE.MeshBasicMaterial({ map: hasDoc ? makeGlowTex() : null, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  headlamp.rotation.x = -Math.PI / 2; headlamp.position.set(0, 0.035, 1.25);
  headlampPivot.add(headlamp); root.add(headlampPivot);

  // Subtle warm Focus Ring right under the player's feet so she never loses track of herself in busy snow
  const focusRingMat = new THREE.MeshBasicMaterial({ color: '#FFFBF2', transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
  const focusRing = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.41, 24), focusRingMat);
  focusRing.rotation.x = -Math.PI / 2; focusRing.position.y = 0.025;
  player.root.add(focusRing);

  // Active ice-axe anchor ring around player's boots (K2)
  const anchorRingMat = new THREE.MeshBasicMaterial({ color: '#F2C872', transparent: true, opacity: 0, depthWrite: false });
  const anchorRing = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.52, 20), anchorRingMat);
  anchorRing.rotation.x = -Math.PI / 2; anchorRing.position.y = 0.04;
  player.root.add(anchorRing);
  // Crisp cyan landing reticle showing the exact tile a K2 Gap Leap will land on (including Leaper curve-leap!)
  const leapTargetMat = new THREE.MeshBasicMaterial({ color: '#5AE4F0', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const leapTargetRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.42, 24), leapTargetMat);
  leapTargetRing.rotation.x = -Math.PI / 2; leapTargetRing.position.y = 0.045;
  leapTargetRing.visible = false;
  root.add(leapTargetRing);

  // Warm pulsing Tea Shield protective aura around the player while carrying tea_thermos
  const teaAuraMat = new THREE.MeshBasicMaterial({ color: '#F2A35E', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const teaAura = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.54, 24), teaAuraMat);
  teaAura.rotation.x = -Math.PI / 2; teaAura.position.y = 0.09;
  player.root.add(teaAura);
  let teaSteamT = 0, saveBounce = 0;

  // Meterless Alpine Flow subtle gold-cyan crampon glow ring at player's boots (K2 — zero bars/meters!)
  const flowRingMat = new THREE.MeshBasicMaterial({ color: '#FFE08A', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const flowRing = new THREE.Mesh(new THREE.RingGeometry(0.40, 0.56, 24), flowRingMat);
  flowRing.rotation.x = -Math.PI / 2; flowRing.position.y = 0.05;
  player.root.add(flowRing);
  const flowGold = new THREE.Color('#FFE08A'), flowCyan = new THREE.Color('#8EE6FF');
  let vaultFxT = 0, flowSparkT = 0;

  // Piton-save brief glowing rope-tether snap flash back to the saved tile
  const pitonTetherMat = new THREE.MeshBasicMaterial({ color: '#FFE08A', transparent: true, opacity: 0, depthWrite: false });
  const pitonTether = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 1), pitonTetherMat);
  pitonTether.visible = false;
  root.add(pitonTether);
  let pitonAnim = null; // { t, fromX, fromZ, toX, toZ }

  // K2 Final-25-Lane Golden Sunrise Break (1175..1200) smooth scene fog/light controller (Everest untouched!)
  let sceneSun = null, sceneHemi = null, sunriseSaved = null, lastSunriseK = -1;
  const srTmpA = new THREE.Color(), srTmpB = new THREE.Color();
  const SR_SUN_DARK = new THREE.Color('#B8C8F0'), SR_SUN_GOLD = new THREE.Color('#FFD298');
  const SR_HEMI_SKY_DARK = new THREE.Color('#9FB2DD'), SR_HEMI_SKY_GOLD = new THREE.Color('#FFE2C6');
  const SR_HEMI_GND_DARK = new THREE.Color('#354676'), SR_HEMI_GND_GOLD = new THREE.Color('#A89EC8');
  function findSceneLights() {
    if (sceneSun && sceneHemi) return;
    for (const ch of scene.children) {
      if (!sceneSun && ch.isDirectionalLight && ch.castShadow) sceneSun = ch;
      if (!sceneHemi && ch.isHemisphereLight) sceneHemi = ch;
    }
  }
  function restoreK2SunriseLights() {
    if (!sunriseSaved) return;
    if (sceneSun) { sceneSun.color.copy(sunriseSaved.sunColor); sceneSun.intensity = sunriseSaved.sunIntensity; }
    if (sceneHemi) { sceneHemi.color.copy(sunriseSaved.hemiSky); sceneHemi.groundColor.copy(sunriseSaved.hemiGnd); sceneHemi.intensity = sunriseSaved.hemiIntensity; }
    if (scene.fog && sunriseSaved.fogColor) scene.fog.color.copy(sunriseSaved.fogColor);
    sunriseSaved = null;
    skyKey = null;
    if (lastSunriseK >= 0) { lastSunriseK = -1; opts.onK2Sunrise?.(-1); }
  }

  // Pooled expanding 3D shockwave rings (tea shield save, Sherpa rescue, ice-axe arrest, special pickups)
  const waveRings = [];
  const ringGeo = new THREE.RingGeometry(0.32, 0.48, 24);
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: '#F2C872', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const m = new THREE.Mesh(ringGeo, mat);
    m.rotation.x = -Math.PI / 2; m.visible = false; root.add(m);
    waveRings.push({ m, mat, t: 0, dur: 0.45, maxS: 2.6, active: false });
  }
  function spawnRing(x, y, z, color, maxS = 2.6, dur = 0.48) {
    const w = waveRings.find((r) => !r.active) || waveRings[0];
    w.active = true; w.t = 0; w.dur = dur; w.maxS = maxS;
    w.mat.color.set(color); w.mat.opacity = 0.92;
    w.m.position.set(x, y, z); w.m.scale.setScalar(0.45); w.m.visible = true;
  }

  // Pooled floating voxel cloud puffs drifting BELOW high-altitude drop-off ridges (1 InstancedMesh = 1 draw call)
  const cloudMat = new THREE.MeshLambertMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.76, depthWrite: false });
  const cloudMesh = new THREE.InstancedMesh(sgeo(1, 1, 1), cloudMat, 28);
  cloudMesh.frustumCulled = false;
  cloudMesh.visible = false;
  root.add(cloudMesh);
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    const side = i < 10 ? 1 : -1; // mostly on right sheer abyss; 4 extra for knife-edge left abyss
    clouds.push({
      x: side * (COLS + 3.2 + (i % 4) * 1.45),
      y: -1.85 + (i % 3) * 0.32,
      dz: (i - 7) * 2.1,
      w1: 2.4 + (i % 3) * 0.7,
      d1: 1.3 + (i % 2) * 0.5,
      side,
      speed: 0.28 + (i % 4) * 0.1,
    });
  }
  let lastCloudTint = '', lastFocusKey = '';

  // Everest Balcony rising red-gold Summit Flare + Lantern Sherpa Guide + Planted Twin Summit Flags
  const flareGrp = new THREE.Group();
  const flareCore = new THREE.Mesh(sgeo(0.16, 0.36, 0.16), new THREE.MeshBasicMaterial({ color: '#FF5E6C' }));
  flareGrp.add(flareCore);
  if (hasDoc) {
    const fg = new THREE.Sprite(warmGlowMatFn()); fg.scale.set(2.2, 2.2, 1); flareGrp.add(fg);
  }
  flareGrp.visible = false; root.add(flareGrp);
  let flareAnim = null;

  const guideGrp = new THREE.Group();
  const guideSherpa = makePropMesh('sherpa');
  if (guideSherpa) { guideSherpa.rotation.y = Math.PI / 2; guideGrp.add(guideSherpa); }
  if (hasDoc) {
    const gl = new THREE.Sprite(warmGlowMatFn()); gl.scale.set(2.8, 2.8, 1); gl.position.set(0, 0.7, 0); guideGrp.add(gl);
  }
  guideGrp.visible = false; root.add(guideGrp);
  // warm lantern light on the two rows the Sherpa is holding still
  const holdMat = new THREE.MeshBasicMaterial({ color: '#FFC46B', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const holdGeo = new THREE.PlaneGeometry(WRAP, 0.96);
  const holdRows = [new THREE.Mesh(holdGeo, holdMat), new THREE.Mesh(holdGeo, holdMat)];
  for (const m of holdRows) { m.rotation.x = -Math.PI / 2; m.visible = false; root.add(m); }
  let guideX = null, guideL = null;

  const summitFlagsGrp = new THREE.Group();
  const sfMesh = makePropMesh('summit_flags');
  if (sfMesh) summitFlagsGrp.add(sfMesh);
  summitFlagsGrp.visible = false; root.add(summitFlagsGrp);

  // Dramatic 3D Sherpa Rope Rescue cameo: voxel Sherpa pops onto the safe bank with a taut crimson rope pulling you back!
  const rescueGrp = new THREE.Group();
  const rescueSherpa = makePropMesh('sherpa');
  if (rescueSherpa) { rescueSherpa.rotation.y = Math.PI / 2; rescueGrp.add(rescueSherpa); }
  const rescueRope = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1), new THREE.MeshBasicMaterial({ color: '#D4574E' }));
  rescueRope.visible = false;
  rescueGrp.visible = false;
  root.add(rescueGrp, rescueRope);
  let rescueAnim = null; // { t, sx, sz, fromX, fromZ, toX, toZ }

  // Racing Ghost Climbers (soft translucent wisp silhouettes, optional in Settings so they never distract)
  function makeGhost(hex, label) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color: hex, transparent: true, opacity: 0.28, depthWrite: false });
    const body = new THREE.Mesh(sgeo(0.42, 0.52, 0.30), mat); body.position.y = 0.46;
    const head = new THREE.Mesh(sgeo(0.30, 0.30, 0.30), mat); head.position.y = 0.88;
    const legs = new THREE.Mesh(sgeo(0.36, 0.24, 0.24), mat); legs.position.y = 0.12;
    const halo = new THREE.Sprite(glowMatFn()); halo.scale.set(1.05, 1.05, 1); halo.position.y = 0.55;
    g.add(body, head, legs, halo);
    if (label && hasDoc) {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 56;
      const cx = cv.getContext('2d');
      cx.fillStyle = 'rgba(24,39,68,0.48)'; cx.beginPath(); cx.roundRect(42, 12, 172, 32, 12); cx.fill();
      cx.fillStyle = '#FFFBF5'; cx.font = '700 18px -apple-system, Segoe UI, sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      cx.fillText(label, 128, 28);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.72, fog: false }));
      sp.scale.set(1.3, 0.3, 1); sp.position.set(0, 1.32, 0); g.add(sp);
    }
    g.visible = false;
    root.add(g);
    return g;
  }
  let rivalGhostId = null;
  const ghosts = {
    pb: makeGhost('#F2C872', 'Рекорд'),
    rival: makeGhost('#74B8F0', 'Касым'),
  };
  function syncRivalGhostMeta() {
    const meta = opts.getRivalMeta?.();
    const id = meta?.id || 'kasym';
    if (id === rivalGhostId) return;
    rivalGhostId = id;
    root.remove(ghosts.rival);
    ghosts.rival = makeGhost(meta?.ghostColor || '#74B8F0', meta?.name || 'Касым');
  }
  syncRivalGhostMeta();

  // ---------- «Вместе» live partner: non-colliding warm avatar, footprints, resting lantern, revive spirit ----------
  // Built lazily on the first setPartner(non-null) (or a local revive spirit), so Everest / solo runs never create it.
  const PF_N = 24, PF_LIFE = 9;
  const OUTFIT_SLOTS = ['outer', 'pants', 'shoes', 'ears', 'head', 'neck', 'eyes', 'hands', 'jewelry', 'bag'];
  const pfAmber = new THREE.Color('#FFB04A'), pfTmp = new THREE.Color(), pfM4 = new THREE.Matrix4(), pfQ = new THREE.Quaternion(), pfS = new THREE.Vector3(1, 1, 1), pfV = new THREE.Vector3(), pfUp = new THREE.Vector3(0, 1, 0);
  let partnerSnap = null, pfx = null;
  function buildPartnerAvatar(id, outfit) {
    const wardrobe = player.wardrobe;
    if (!wardrobe?.outfits || !wardrobe.body) return null;
    try {
      const sel = { ...defaultOutfitFor(id, wardrobe.outfits) };
      if (outfit && typeof outfit === 'object') for (const k of OUTFIT_SLOTS) if (typeof outfit[k] === 'string') sel[k] = outfit[k];
      sel.hair = id === 'arailym' ? 'hair_long' : 'none';
      const body = id === 'kasym' && wardrobe.bodyKasym ? wardrobe.bodyKasym : wardrobe.body;
      const grid = compositeOutfit(body, wardrobe.outfits, wardrobe.itemsById, sel);
      return new THREE.Mesh(buildVoxelGeometry(grid, PLAYER_VOXEL), pfx.avatarMat);
    } catch { return null; }
  }
  function ensurePartnerFx() {
    if (pfx) return pfx;
    const grp = new THREE.Group(), body = new THREE.Group(); grp.add(body);
    const avatarMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.84, emissive: new THREE.Color('#6A3626') });
    const ghostMat = new THREE.MeshLambertMaterial({ color: '#F6B8A8', emissive: new THREE.Color('#5A2A20'), transparent: true, opacity: 0.62 });
    const fallback = new THREE.Group();
    const fb = (w, h, d, y) => { const m = new THREE.Mesh(sgeo(w, h, d), ghostMat); m.position.y = y; fallback.add(m); };
    fb(0.42, 0.52, 0.30, 0.46); fb(0.30, 0.30, 0.30, 0.88); fb(0.36, 0.24, 0.24, 0.12);
    body.add(fallback);
    // soft rose-gold aura + boot ring + trailing scarf: never confused with your own climber
    const auraMat = new THREE.SpriteMaterial({ map: hasDoc ? makeWarmGlowTex() : null, color: '#FFB6C8', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5, fog: false });
    const aura = new THREE.Sprite(auraMat); aura.scale.set(1.45, 1.45, 1); aura.position.y = 0.62; grp.add(aura);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#FFB0C4', transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 24), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; grp.add(ring);
    const scarfMat = new THREE.MeshLambertMaterial({ color: '#F28CA6', emissive: new THREE.Color('#7A2A3E'), transparent: true, opacity: 0.9 });
    const scarf = new THREE.Group(); scarf.position.set(0.1, 0.86, 0.16);
    const tail1 = new THREE.Mesh(sgeo(0.08, 0.05, 0.26), scarfMat); tail1.position.z = 0.12;
    const tail2 = new THREE.Mesh(sgeo(0.07, 0.04, 0.2), new THREE.MeshLambertMaterial({ color: '#F2C872', emissive: new THREE.Color('#6A4A1A'), transparent: true, opacity: 0.9 })); tail2.position.set(0.05, -0.05, 0.22);
    scarf.add(tail1, tail2); grp.add(scarf);
    grp.visible = false; root.add(grp);
    // warm footprints (Death Stranding desire paths): one InstancedMesh, fade via additive instance colour
    const fpMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const fpMesh = new THREE.InstancedMesh(printGeo, fpMat, PF_N);
    fpMesh.frustumCulled = false; fpMesh.count = 0; fpMesh.visible = false;
    for (let i = 0; i < PF_N; i++) fpMesh.setColorAt(i, pfTmp.setRGB(0, 0, 0));
    root.add(fpMesh);
    const prints2 = Array.from({ length: PF_N }, () => ({ x: 0, z: 0, rot: 0, t: PF_LIFE, alive: false }));
    // resting lantern (paused / camp / title)
    const lantern = new THREE.Group();
    const lanternBody = new THREE.Mesh(sgeo(0.13, 0.17, 0.13), new THREE.MeshBasicMaterial({ color: '#FFD38A', transparent: true }));
    const lanternCap = new THREE.Mesh(sgeo(0.17, 0.04, 0.17), new THREE.MeshLambertMaterial({ color: '#5B3A28', transparent: true }));
    lanternCap.position.y = 0.105;
    const lanternGlowMat = new THREE.SpriteMaterial({ map: hasDoc ? makeWarmGlowTex() : null, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false });
    const lanternGlow = new THREE.Sprite(lanternGlowMat); lanternGlow.scale.set(1.3, 1.3, 1);
    lantern.add(lanternBody, lanternCap, lanternGlow); lantern.visible = false; root.add(lantern);
    // touch-revive spirit orbs (local = you fell, partner = they fell) + drifting tethers
    const orbGeo = new THREE.SphereGeometry(0.15, 12, 10);
    const tetherGeo = new THREE.BoxGeometry(0.035, 0.035, 1);
    const makeOrb = (hex) => {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const glowMat = new THREE.SpriteMaterial({ map: hasDoc ? makeIceGlowTex() : null, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false });
      const glow = new THREE.Sprite(glowMat); glow.scale.set(1.2, 1.2, 1);
      g.add(new THREE.Mesh(orbGeo, mat), glow); g.visible = false; root.add(g);
      const tMat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const tether = new THREE.Mesh(tetherGeo, tMat); tether.visible = false; root.add(tether);
      return { g, mat, glowMat, tether, tMat, k: 0 };
    };
    pfx = {
      grp, body, avatar: null, avatarKey: '', avatarMat, ghostMat, fallback, aura, auraMat, ring, ringMat, scarf,
      label: null, labelName: '', fpMesh, prints: prints2, printHead: 0, printSide: 0, lastPrintSeq: -1, fpDirty: false,
      lantern, lanternBody, lanternCap, lanternGlowMat, lanternK: 0,
      orbLocal: makeOrb('#DFF8FF'), orbPartner: makeOrb('#FFD6E2'),
      yaw: Math.PI, lastX: null, lastLane: null, fade: 0, rawX: null, rawZ: 0, offX: 0, offZ: 0,
    };
    return pfx;
  }
  function clearPartnerPrints() {
    if (!pfx) return;
    for (const pr of pfx.prints) { pr.alive = false; pr.t = PF_LIFE; }
    pfx.fpMesh.count = 0; pfx.fpMesh.visible = false; pfx.lastPrintSeq = -1;
  }
  function hidePartnerFx() {
    if (!pfx) return;
    pfx.grp.visible = false; pfx.lantern.visible = false; pfx.lanternK = 0; pfx.fade = 0;
    for (const o of [pfx.orbLocal, pfx.orbPartner]) { o.g.visible = false; o.tether.visible = false; o.k = 0; }
    pfx.lastX = null; pfx.lastLane = null; pfx.rawX = null; pfx.offX = 0; pfx.offZ = 0;
    clearPartnerPrints();
  }
  function setPartner(partner) {
    partnerSnap = partner && partner.id ? partner : null;
    if (!partnerSnap) { hidePartnerFx(); return; }
    ensurePartnerFx();
  }
  function dropPartnerPrint(x, lane) {
    const P = pfx, pr = P.prints[P.printHead];
    P.printHead = (P.printHead + 1) % PF_N;
    P.printSide ^= 1;
    pr.x = x + (P.printSide ? 0.08 : -0.08); pr.z = -lane + 0.1; pr.rot = (P.printSide ? 0.12 : -0.12); pr.t = 0; pr.alive = true;
    P.fpDirty = true;
  }
  function placeTether(o, ax, ay, az, bx, by, bz, op) {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    if (len < 0.25) { o.tether.visible = false; return; }
    o.tether.visible = true;
    o.tether.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    o.tether.scale.set(1, 1, len);
    o.tether.lookAt(bx, by, bz);
    o.tMat.opacity = op;
  }
  function driveOrb(o, on, x, y, z, t, dt, phase) {
    o.k += ((on ? 1 : 0) - o.k) * Math.min(1, dt * 6);
    o.g.visible = o.k > 0.02;
    if (!o.g.visible) { o.tether.visible = false; return false; }
    const dx = Math.sin(t * 1.3 + phase) * 0.12, dz = Math.cos(t * 1.1 + phase) * 0.1;
    o.g.position.set(x + dx, y + Math.sin(t * 2.2 + phase) * 0.09, z + dz);
    const pulse = 0.85 + 0.15 * Math.sin(t * 5 + phase);
    o.mat.opacity = 0.75 * o.k * pulse; o.glowMat.opacity = 0.7 * o.k * pulse;
    o.g.scale.setScalar(0.9 + 0.12 * Math.sin(t * 3.4 + phase));
    return true;
  }
  function updatePartner(dt, t, laneF) {
    const s = sim.state, p = partnerSnap;
    const rs = s.reviveSpirit;
    const localSpirit = !!rs?.active;
    if (!pfx) { if (!p && !localSpirit) return; ensurePartnerFx(); }
    const P = pfx;
    const show = !!p && (p.connected || p.stale) && p.placed !== false;
    let px = 0, pz = 0, py = 0;
    if (show) {
      const lane = Number.isFinite(p.lane) ? p.lane : 0;
      px = Number.isFinite(p.x) ? p.x : 0; pz = -lane;
      const u = Number.isFinite(p.hopU) ? p.hopU : 1;
      py = hopArcY(u);
      // avatar: voxel climber in the partner's outfit (falls back to a soft silhouette until the wardrobe is loaded)
      const key = `${p.id}|${player.wardrobe ? 1 : 0}|${p.outfit ? JSON.stringify(p.outfit) : ''}`;
      if (key !== P.avatarKey) {
        P.avatarKey = key;
        if (P.avatar) { P.body.remove(P.avatar); P.avatar.geometry.dispose(); P.avatar = null; }
        P.avatar = buildPartnerAvatar(p.id, p.outfit);
        if (P.avatar) P.body.add(P.avatar);
        P.fallback.visible = !P.avatar;
      }
      if (hasDoc && p.name && p.name !== P.labelName) {
        if (P.label) { P.grp.remove(P.label); P.label.material.map?.dispose(); P.label.material.dispose(); }
        P.labelName = p.name;
        P.label = labelSprite(`♥ ${p.name}`, { bg: 'rgba(122,42,62,0.55)', h: 0.35 }); // ~1.35× for crisp 1440×900 legibility
        P.label.position.y = 1.62; P.grp.add(P.label);
      }
      // face the way they hopped
      if (P.lastX != null) {
        const dx = px - P.lastX, dl = lane - P.lastLane;
        if (Math.abs(dx) + Math.abs(dl) > 0.015 && Math.abs(dx) < 3 && Math.abs(dl) < 3) {
          const want = Math.atan2(dx, -dl);
          let d = want - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
          P.yaw += d * Math.min(1, dt * 14);
        }
      }
      P.lastX = px; P.lastLane = lane;
      const near = Math.abs(lane - laneF) < BEHIND + AHEAD + 4;
      const targetFade = (p.stale ? 0.35 : 1) * (p.spirit ? 0.3 : 1);
      P.fade += (targetFade - P.fade) * Math.min(1, dt * 6);
      P.grp.visible = near && P.fade > 0.02;
      // network corrections (late packet, placement fix-up) glide instead of popping; real teleports (> 4 tiles) snap
      if (P.rawX != null) {
        const jx = px - P.rawX, jz = pz - P.rawZ, j = Math.hypot(jx, jz);
        if (j > 4) { P.offX = 0; P.offZ = 0; } else if (j > Math.max(0.35, dt * 9)) { P.offX -= jx; P.offZ -= jz; }
      }
      P.rawX = px; P.rawZ = pz;
      const ek = Math.exp(-dt * 9); P.offX *= ek; P.offZ *= ek;
      P.grp.position.set(px + P.offX, py, pz + P.offZ);
      P.body.rotation.y = P.yaw;
      const sq = u > 0 && u < 1 ? 1 + Math.sin(u * Math.PI) * 0.14 : 1 + Math.sin(t * 2.4) * 0.012;
      P.body.scale.set(1, sq, 1);
      P.avatarMat.opacity = 0.84 * P.fade; P.ghostMat.opacity = 0.62 * P.fade;
      P.auraMat.opacity = (0.42 + 0.1 * Math.sin(t * 2.6)) * P.fade;
      P.ringMat.opacity = (0.4 + 0.12 * Math.sin(t * 3.1)) * P.fade;
      P.scarf.rotation.y = Math.sin(t * 3.3) * 0.35; P.scarf.rotation.x = Math.sin(t * 2.1) * 0.12;
      if (P.label) P.label.material.opacity = 0.9 * Math.max(0.4, P.fade);
      // footprints on each landed discrete hop (never on ladders/floes)
      if (near && u >= 1 && p.hopSeq && p.hopSeq !== P.lastPrintSeq) { // far-behind partners never touch world.getLane
        P.lastPrintSeq = p.hopSeq;
        const ln = world.getLane(Math.round(lane));
        if (ln && !isPlatformLane(ln.type) && !isChasmLane(ln.type) && !isHoleAt(ln, Math.round(px))) dropPartnerPrint(px, Math.round(lane));
      }
      // resting lantern
      P.lanternK += ((p.resting && !p.spirit ? 1 : 0) - P.lanternK) * Math.min(1, dt * 4);
    } else {
      P.grp.visible = false; P.fade = 0; P.lastX = null; P.rawX = null; P.offX = 0; P.offZ = 0;
      P.lanternK += (0 - P.lanternK) * Math.min(1, dt * 6);
    }
    P.lantern.visible = P.lanternK > 0.02;
    if (P.lantern.visible) {
      P.lantern.position.set(px + 0.62, 0.78 + Math.sin(t * 1.8) * 0.06, pz + 0.1);
      P.lantern.rotation.y = Math.sin(t * 0.9) * 0.3;
      P.lanternBody.material.opacity = P.lanternK;
      P.lanternCap.material.opacity = P.lanternK;
      P.lanternGlowMat.opacity = (0.62 + 0.12 * Math.sin(t * 6.3) + 0.06 * Math.sin(t * 17)) * P.lanternK;
    }
    // footprints fade (24 pooled instances, 1 draw call)
    let anyPrint = false;
    for (let i = 0; i < PF_N; i++) {
      const pr = P.prints[i];
      if (pr.alive) { pr.t += dt; if (pr.t >= PF_LIFE) { pr.alive = false; P.fpDirty = true; } }
      if (pr.alive) anyPrint = true;
    }
    if (anyPrint || P.fpDirty) {
      for (let i = 0; i < PF_N; i++) {
        const pr = P.prints[i];
        const k = pr.alive ? Math.max(0, 1 - pr.t / PF_LIFE) * 0.85 : 0;
        pfQ.setFromAxisAngle(pfUp, pr.rot);
        pfM4.compose(pfV.set(pr.x, 0.008, pr.z), pfQ, pfS);
        P.fpMesh.setMatrixAt(i, pfM4);
        P.fpMesh.setColorAt(i, pfTmp.copy(pfAmber).multiplyScalar(k));
      }
      P.fpMesh.count = PF_N;
      P.fpMesh.visible = anyPrint;
      P.fpMesh.instanceMatrix.needsUpdate = true;
      if (P.fpMesh.instanceColor) P.fpMesh.instanceColor.needsUpdate = true;
      P.fpDirty = false;
    }
    // touch-revive spirits: yours drifts towards the partner; theirs is tethered to you
    const meX = s.x, meZ = -laneF;
    if (localSpirit) {
      const sx = Number.isFinite(rs.x) ? rs.x : meX;
      const sl = Number.isFinite(rs.laneF) ? rs.laneF : Number.isFinite(rs.lane) ? rs.lane : laneF;
      if (driveOrb(P.orbLocal, true, sx, 0.95, -sl, t, dt, 0)) {
        const tx = show ? px : (Number.isFinite(rs.targetX) ? rs.targetX : null);
        const tl = show ? -pz : (Number.isFinite(rs.targetLane) ? rs.targetLane : null);
        if (tx != null && tl != null) placeTether(P.orbLocal, P.orbLocal.g.position.x, P.orbLocal.g.position.y, P.orbLocal.g.position.z, tx, 0.7, -tl, (0.28 + 0.14 * Math.sin(t * 4)) * P.orbLocal.k);
        else P.orbLocal.tether.visible = false;
        if (!reduced && Math.random() < dt * 10) burst(P.orbLocal.g.position.x, P.orbLocal.g.position.y, P.orbLocal.g.position.z, Math.random() < 0.5 ? '#DFF8FF' : '#FFE6A8', 1, 0.35, 0.5, 0.5, 0.5);
      }
    } else driveOrb(P.orbLocal, false, 0, 0, 0, t, dt, 0);
    const partnerSpirit = show && !!p.spirit;
    if (driveOrb(P.orbPartner, partnerSpirit, px, 0.95, pz, t, dt, 1.7) && partnerSpirit) {
      placeTether(P.orbPartner, P.orbPartner.g.position.x, P.orbPartner.g.position.y, P.orbPartner.g.position.z, meX, 0.7, meZ, (0.28 + 0.14 * Math.sin(t * 4 + 1)) * P.orbPartner.k);
    } else if (!partnerSpirit) P.orbPartner.tether.visible = false;
  }
  // 3D chirp wave ring: warm gold for you, rose + cyan for your partner
  function triggerChirp(lane, x, isPartner = false) {
    if (!Number.isFinite(lane) || !Number.isFinite(x)) return;
    const z = -lane;
    if (isPartner) {
      spawnRing(x, 0.12, z, '#FF9EB8', 3.3, 0.95);
      spawnRing(x, 0.16, z, '#9EE8FF', 2.1, 0.7);
      if (!reduced) burst(x, 1.0, z, '#FFC2D2', 4, 0.8, 1.6, 0.6, 0.7);
    } else {
      spawnRing(x, 0.12, z, '#F2C872', 3.0, 0.85);
      if (!reduced) burst(x, 1.0, z, '#FFE6A8', 4, 0.8, 1.6, 0.6, 0.7);
    }
  }

  // ---------- events from sim ----------
  function onEvents(events) {
    const s = sim.state;
    for (const e of events) {
      if (e.type === 'touch_revive' || e.type === 'shared_campfire') {
        const ex = Number.isFinite(e.x) ? e.x : s.x, el = Number.isFinite(e.lane) ? e.lane : s.lane;
        if (e.type === 'touch_revive') {
          spawnRing(ex, 0.2, -el, '#BFF2FF', 3.6, 0.8); spawnRing(ex, 0.25, -el, '#F2C872', 2.4, 0.6);
          burst(ex, 0.9, -el, '#DFF8FF', reduced ? 4 : 14, 2.0, 3.2, 0.8, 1.0); burst(ex, 0.9, -el, '#FFE6A8', reduced ? 3 : 10, 1.6, 2.8, 0.8, 0.9);
        } else {
          spawnRing(ex, 0.2, -el, '#FFB36B', 3.8, 0.9); spawnRing(ex, 0.25, -el, '#FF9EB8', 2.6, 0.7);
          for (const hex of ['#FFB36B', '#F2C872', '#FF8A5C']) burst(ex, 0.5, -el, hex, reduced ? 3 : 9, 1.4, 3.4, 0.95, 0.9);
        }
        if (!reduced) hearts(ex, 1.0, -el, 12);
        continue;
      }
      if (e.type === 'land') {
        landSquash = 1;
        const z = -e.lane;
        const lane = world.getLane(e.lane);
        if (!e.riding) burst(e.x, 0.05, z, lane.ground === 'moraine' || lane.ground === 'scree' ? '#C9C1B4' : '#FFFFFF', reduced ? 2 : 5, 1.1, 1.2, 0.35, 0.8);
        if (['snow', 'ice', 'blueice'].includes(lane.ground) && !e.riding && !isPlatformLane(lane.type) && !isChasmLane(lane.type) && !isHoleAt(lane, Math.round(e.x))) footprint(e.x, z);
      }
      if (e.type === 'bump') { bumpT = 0.12; bumpDir = e.dir; }
      if (e.type === 'pickup') {
        const v = laneViews.get(e.lane); const mesh = v && v.pickups.get(e.x);
        if (mesh) { mesh.visible = false; }
        const col = { token_flag: '#F2C872', tea_thermos: '#E87A4A', o2_bottle: '#6FD8FF', crampons: '#A6DCFA', sherpa_rope: '#D4574E', ice_axe_pickup: '#F2C872' }[e.kind] || '#9AA7B6';
        burst(e.x, 0.5, -e.lane, col, e.bonus > 1 ? 16 : 10, 1.4, 2.4, 0.5, e.bonus > 1 ? 1.2 : 0.9);
        if (e.kind === 'tea_thermos') {
          spawnRing(e.x, 0.12, -e.lane, '#F2A35E', 2.0, 0.45);
          burst(e.x, 0.85, -e.lane, '#FFF6E8', 8, 0.6, 2.2, 0.7, 0.85);
        } else if (e.kind === 'sherpa_rope' || e.kind === 'ice_axe_pickup') {
          spawnRing(e.x, 0.12, -e.lane, col, 2.1, 0.45);
        } else if (e.kind === 'crampons') {
          spawnRing(e.x, 0.08, -e.lane, '#9EE0FF', 2.0, 0.42);
        } else if (e.kind === 'o2_bottle') {
          spawnRing(e.x, 0.15, -e.lane, '#6FD8FF', 2.2, 0.48);
          burst(e.x, 0.7, -e.lane, '#D6F6FF', 10, 0.8, 2.8, 0.65, 0.75);
        }
      }
      if (e.type === 'rope') {
        spawnRing(e.x, 0.14, -e.lane, '#D4574E', 2.8, 0.55);
        spawnRing(e.x, 0.18, -e.lane, '#F2C872', 2.1, 0.42);
        burst(e.x, 0.6, -e.lane, '#D4574E', 14, 2.0, 3.0, 0.65, 1.1);
        burst(e.x, 0.7, -e.lane, '#F2C872', 12, 1.8, 2.8, 0.65, 1.0);
        shake(0.11); landSquash = 1; ropeT = 0.6;
        const side = e.x > 0 ? -1 : 1;
        const sx = Math.max(-COLS, Math.min(COLS, e.x + side * 1.15)), sz = -e.lane + 0.35;
        rescueAnim = { t: 0, sx, sz, fromX: e.x, fromZ: -e.lane - 1.15, toX: e.x, toZ: -e.lane };
        rescueGrp.position.set(sx, 0, sz);
        rescueGrp.scale.setScalar(1);
        rescueGrp.visible = true;
        rescueRope.visible = true;
      }
      if (e.type === 'axe_save') {
        spawnRing(e.x, 0.12, -e.lane, '#F2C872', 2.8, 0.52);
        spawnRing(e.x, 0.16, -e.lane, '#BCE8FF', 2.0, 0.40);
        burst(e.x, 0.55, -e.lane, '#F2C872', 16, 2.3, 3.2, 0.65, 1.05);
        burst(e.x, 0.55, -e.lane, '#EBF7FF', 14, 1.9, 2.6, 0.55, 0.95);
        shake(0.13); landSquash = 1; ropeT = 0.5;
      }
      if (e.type === 'anchor_on' && !events.some((ev) => ev.type === 'brace_on')) {
        burst(e.x, 0.12, -e.lane, '#F2C872', 8, 1.5, 1.8, 0.35, 0.85); landSquash = 0.85;
      }
      if (e.type === 'brace_on') {
        const bx = e.x ?? s.x, bl = e.lane ?? s.lane;
        burst(bx, 0.14, -bl, '#FFE07A', reduced ? 3 : 7, 1.6, 1.9, 0.35, 0.85);
        burst(bx, 0.16, -bl, '#D4F4FF', reduced ? 2 : 5, 1.4, 1.6, 0.30, 0.72);
        landSquash = 0.95;
      }
      if (e.type === 'perfect_brace') {
        const bx = e.x ?? s.x, bl = e.lane ?? s.lane;
        spawnRing(bx, 0.14, -bl, '#FFE07A', 3.1, 0.48);
        spawnRing(bx, 0.18, -bl, '#FFF8DC', 1.95, 0.34);
        burst(bx, 0.52, -bl, '#FFE07A', reduced ? 5 : 9, 2.3, 2.8, 0.55, 1.0);
        burst(bx, 0.58, -bl, '#FFFFFF', reduced ? 3 : 5, 1.9, 2.5, 0.48, 0.88);
        shake(0.06); landSquash = 0.9;
      }
      if (e.type === 'ice_brake') {
        const bx = e.x ?? s.x, bl = e.lane ?? s.lane;
        const [fdx, fdz] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[s.facing] || [0, -1];
        spray(bx, 0.12, -bl, fdx, fdz, '#AEEBFF', reduced ? 4 : 8, 2.9, 1.5, 0.38, 0.86);
        spray(bx, 0.15, -bl, fdx, fdz, '#FFFFFF', reduced ? 2 : 4, 2.4, 1.3, 0.34, 0.78);
        spawnRing(bx, 0.10, -bl, e.clutch ? '#FFE07A' : '#9CEBFF', e.clutch ? 2.35 : 1.9, 0.36);
        shake(0.05); landSquash = 0.85;
      }
      if (e.type === 'wind_shove' || (e.type === 'gust' && world.mountain === 'k2')) {
        const sx = e.x ?? s.x, sl = e.lane ?? s.lane, wdir = e.dir || s.zoneWind?.dir || 1;
        spray(sx, 0.16, -sl, wdir, 0, '#EAF7FF', reduced ? 4 : 10, 3.0, 1.2, 0.40, 0.82);
        shake(0.05);
      }
      if (e.type === 'shove_arrest') {
        const ax = e.x ?? s.x, al = e.lane ?? s.lane;
        spawnRing(ax, 0.12, -al, '#FFE07A', 2.25, 0.40);
        burst(ax, 0.40, -al, '#FFE07A', reduced ? 4 : 8, 2.0, 2.4, 0.46, 0.92);
        burst(ax, 0.42, -al, '#9CEEFF', reduced ? 3 : 6, 1.8, 2.1, 0.42, 0.82);
        shake(0.06); landSquash = 0.95;
      }
      if (e.type === 'serac_brace') {
        const ax = e.x ?? s.x, al = e.lane ?? s.lane;
        spawnRing(ax, 0.14, -al, '#8EEBFF', 2.9, 0.48);
        spawnRing(ax, 0.18, -al, '#FFE07A', 2.1, 0.36);
        spray(ax, 0.45, -al, e.dir || 1, 0, '#DFF6FF', reduced ? 5 : 14, 3.4, 2.2, 0.52, 0.96);
        burst(ax, 0.45, -al, '#FFE07A', reduced ? 3 : 8, 2.1, 2.5, 0.46, 0.88);
        shake(0.11); landSquash = 1.0;
      }
      if (e.type === 'o2_breath') {
        const ox = e.x ?? s.x, ol = e.lane ?? s.lane;
        spawnRing(ox, 0.16, -ol, '#6FD8FF', 1.9, 0.40);
        burst(ox, 0.65, -ol, '#C8F4FF', reduced ? 2 : 6, 0.9, 2.0, 0.48, 0.68);
      }
      if (e.type === 'wind_warn') {
        const wdir = e.dir || s.zoneWind?.dir || 1;
        if (!reduced) spray(s.x - wdir * 1.4, 0.45, -s.lane, wdir, 0, '#DFF5FF', 4, 3.4, 0.7, 0.36, 0.65);
      }
      if (e.type === 'wind_gust_start') {
        const wdir = e.dir || s.zoneWind?.dir || 1;
        spray(s.x - wdir * 2.2, 0.55, -s.lane, wdir, 0, '#FFFFFF', reduced ? 4 : 10, 4.6, 0.9, 0.44, 0.82);
        shake(0.045);
      }
      if (e.type === 'fork_choice') {
        burst(s.x, 0.8, -s.lane, e.branch?.tint || (e.side === 'left' ? '#6FB7E8' : '#E89B5F'), reduced ? 10 : 34, 2.6, 3.4, 0.9, 1.3);
        spawnRing(s.x, 0.14, -s.lane, e.branch?.tint || '#F2C872', 3.2, 0.6);
        shake(0.05);
        rebuildAbove(s.lane - 1);
      }
      if (e.type === 'crumble_drop') { burst(e.x, 0.0, -e.lane, '#B3DDF5', 10, 1.4, 1.2, 0.5, 1.1); }
      if (e.type === 'near_miss') {
        spawnRing(e.x, 0.14, -e.lane, '#F2C872', 1.85, 0.36);
        burst(e.x, 0.45, -e.lane, '#FFE08A', reduced ? 4 : 10, 1.9, 2.3, 0.42, 0.9);
      }
      if (e.type === 'starlight') {
        spawnRing(e.x, 0.14, -e.lane, '#AEE8FF', 2.2, 0.45);
        burst(e.x, 0.55, -e.lane, '#FFE8A0', reduced ? 5 : 12, 1.6, 2.6, 0.65, 0.95);
      }
      if (e.type === 'golden_yak') {
        spawnRing(e.x, 0.18, -e.lane, '#F2C872', 2.8, 0.52);
        burst(e.x, 0.7, -e.lane, '#F4D078', 18, 2.2, 3.1, 0.75, 1.15);
        burst(e.x, 0.85, -e.lane, '#FFF6DC', 10, 1.4, 2.8, 0.65, 0.95);
      }
      if (e.type === 'balcony') {
        spawnRing(e.x, 0.16, -e.lane, '#FF8B5E', 3.0, 0.58);
        burst(e.x, 0.7, -e.lane, '#F2C872', 16, 2.0, 3.2, 0.7, 1.1);
        flareAnim = { t: 0, x: e.x, z: -e.lane };
        flareGrp.position.set(e.x, 0.8, -e.lane);
        flareGrp.visible = true;
      }
      if (e.type === 'summit_plant') {
        summitFlagsGrp.position.set(e.x + 0.65, 0, -e.lane);
        summitFlagsGrp.visible = true;
        saveBounce = 0.55;
        celebrate(e.x, e.lane);
      }
      if (e.type === 'partner_gift') {
        const v = laneViews.get(e.lane);
        if (v?.extras?.partnerGift) v.extras.partnerGift.grp.visible = false;
        spawnRing(e.x, 0.16, -e.lane, '#E58FAE', 2.8, 0.55);
        burst(e.x, 0.6, -e.lane, '#F2C872', 14, 1.8, 2.8, 0.7, 1.05);
        hearts(e.x, 0.75, -e.lane, 24);
        saveBounce = 0.4;
      }
      if (e.type === 'camp_pick') {
        spawnRing(e.x, 0.16, -e.lane, '#F2C872', 2.6, 0.5);
        burst(e.x, 0.65, -e.lane, '#F2C872', 16, 1.9, 2.8, 0.68, 1.05);
      }
      if (e.type === 'thermos_brew') {
        spawnRing(e.x, 0.16, -e.lane, '#F2A35E', 2.4, 0.48);
        burst(e.x, 0.85, -e.lane, '#FFF4E0', 10, 0.8, 2.2, 0.7, 0.9);
      }
      if (e.type === 'wind_shelter') { burst(e.x, 0.4, -e.lane, '#FFFFFF', 6, 1.1, 1.0, 0.35, 0.7); }
      if (e.type === 'slide') slideLean = 1;
      if (e.type === 'avalanche_warn') { aval.visible = true; avalRise = 0; avalFade = 1; }
      if (e.type === 'avalanche_end') burst(s.x, 1.0, -s.lane, '#F2C872', 18, 2.2, 3.4, 0.9, 1.2);
      if (e.type === 'shield') {
        spawnRing(s.x, 0.22, -s.lane, '#C84664', 3.0, 0.52);
        spawnRing(s.x, 0.28, -s.lane, '#F2C872', 2.2, 0.40);
        burst(s.x, 0.7, -s.lane, '#F2A35E', 16, 2.4, 3.2, 0.65, 1.1);
        burst(s.x, 0.9, -s.lane, '#FFF6E8', 12, 1.4, 3.0, 0.75, 0.95);
        shake(0.14); saveBounce = 0.45;
      }
      // K2 Gap Leap, Alpine Flow, Boulder Shatter, Piton Save & Sunrise Break FX
      if (e.type === 'gap_leap') {
        vaultFxT = 0.28;
        const fxX = e.fromX ?? s.x, fromL = e.fromLane ?? s.lane;
        spawnRing(fxX, 0.12, -fromL, '#9CEEFF', 1.8, 0.35);
        burst(fxX, 0.18, -fromL, '#FFFFFF', reduced ? 3 : 8, 1.5, 2.1, 0.36, 0.78);
        burst(fxX, 0.55, -fromL, '#9CEEFF', reduced ? 3 : 8, 1.6, 2.5, 0.40, 0.78);
        if (e.deflected) {
          const wdir = s.zoneWind?.dir || Math.sign((e.toX ?? fxX) - fxX) || 1;
          spray(fxX, 0.65, -fromL, wdir, 0, '#E8F8FF', reduced ? 4 : 9, 3.6, 1.3, 0.45, 0.88);
          spray(fxX, 0.70, -fromL, wdir, 0, '#8CE2FF', reduced ? 2 : 5, 3.1, 1.1, 0.42, 0.78);
          shake(0.06);
        }
      }
      if (e.type === 'clean_leap') {
        const lx = e.x ?? s.x, ll = e.lane ?? s.lane;
        spawnRing(lx, 0.12, -ll, '#8EEBFF', 2.05, 0.38);
        burst(lx, 0.22, -ll, '#C8F5FF', reduced ? 3 : 7, 1.4, 1.8, 0.38, 0.75);
      }
      if (e.type === 'alpine_flow_on') {
        spawnRing(s.x, 0.10, -s.lane, '#9CE8FF', 1.95, 0.44);
        burst(s.x, 0.32, -s.lane, '#FFE08A', reduced ? 4 : 9, 1.5, 2.1, 0.45, 0.78);
        burst(s.x, 0.36, -s.lane, '#B8F0FF', reduced ? 3 : 7, 1.4, 1.9, 0.42, 0.72);
      }
      if (e.type === 'alpine_flow_off') {
        flowSparkT = 0;
      }
      if (e.type === 'boulder_shatter') {
        const bx = e.x ?? s.x, bl = e.lane ?? s.lane;
        spawnRing(bx, 0.14, -bl, '#E89B5F', 2.4, 0.48);
        burst(bx, 0.55, -bl, '#5B6378', reduced ? 5 : 14, 2.4, 2.9, 0.62, 1.1);
        burst(bx, 0.60, -bl, '#C6EAFF', reduced ? 4 : 12, 2.2, 2.7, 0.56, 0.92);
        shake(0.11);
      }
      if (e.type === 'piton_save') {
        const tx = e.x ?? s.x, tl = e.lane ?? s.lane;
        const fromX = s.fromX ?? (tx + (tx >= 0 ? 1.1 : -1.1));
        const fromZ = -(s.fromLane ?? (tl + 0.8));
        pitonAnim = { t: 0, fromX, fromZ, toX: tx, toZ: -tl };
        pitonTether.visible = true;
        spawnRing(tx, 0.14, -tl, '#FFE08A', 2.5, 0.48);
        spawnRing(tx, 0.18, -tl, '#D4574E', 1.9, 0.38);
        burst(tx, 0.55, -tl, '#FFE08A', reduced ? 5 : 12, 2.0, 2.6, 0.52, 0.92);
        burst(tx, 0.55, -tl, '#D4574E', reduced ? 3 : 8, 1.7, 2.2, 0.48, 0.85);
        saveBounce = 0.42; shake(0.11);
      }
      if (e.type === 'sunrise_break') {
        const sl = e.lane ?? s.lane;
        spawnRing(s.x, 0.16, -sl, '#FFD28A', 3.4, 0.68);
        burst(s.x, 0.9, -sl - 1.2, '#FFD28A', reduced ? 6 : 16, 2.2, 3.2, 0.9, 1.1);
        burst(s.x, 1.0, -sl - 1.2, '#FFF4DC', reduced ? 4 : 10, 1.6, 3.0, 0.85, 0.95);
      }
      if (e.type === 'death' && e.cause !== 'gate' && e.cause !== 'summit') startDeath(e.cause);
      if (e.type === 'summit') { for (let k = 0; k < 6; k++) setTimeout(() => burst(s.x + (Math.random() - 0.5) * 3, 1.2, -s.lane - Math.random() * 2, PALETTE.prayerFlags[k % 5], 14, 2.6, 4, 1.2, 1.4), k * 250); }
    }
  }
  function onSimEvent(type, data = {}) { onEvents([{ type, ...data }]); }

  function startDeath(cause) {
    const s = sim.state;
    deathAnim = { cause, t: 0 };
    shake(cause === 'serac' ? 0.35 : cause === 'chasm_shard' ? 0.24 : 0.18);
    if (cause === 'avalanche') burst(s.x, 0.4, -s.lane, '#FFFFFF', reduced ? 6 : 26, 2.8, 3.2, 0.9, 1.6);
    if (cause.startsWith('hit') || cause === 'serac' || cause === 'queue') burst(s.x, 0.4, -s.lane, '#FFFFFF', reduced ? 4 : 14, 2.4, 2.6, 0.6, 1.2);
    if (cause === 'chasm_shard') {
      burst(s.x, 0.55, -s.lane, '#9CEEFF', reduced ? 5 : 12, 2.4, 2.8, 0.6, 1.1);
      burst(s.x, 0.55, -s.lane, '#FFFFFF', reduced ? 3 : 8, 2.0, 2.4, 0.52, 0.95);
    }
    if (cause === 'chasm' || cause === 'hole' || cause === 'wind_hole') burst(s.x, 0.05, -s.lane, '#DDF2FF', reduced ? 4 : 10, 1.5, 1.8, 0.5, 0.9);
    if (cause === 'stream') burst(s.x, 0.0, -s.lane, '#9CC6E4', 14, 1.6, 3.2, 0.7, 1.0);
    if (cause === 'vulture') { birdAnim = { t: 0, x: s.x, z: -s.lane }; birdHolder.visible = true; }
  }

  function celebrate(x, lane) {
    spawnRing(x, 0.2, -lane, '#F2C872', 3.4, 0.65);
    for (let k = 0; k < 5; k++) {
      setTimeout(() => burst(x + (Math.random() - 0.5) * 2.6, 1.1, -lane - Math.random() * 1.4, PALETTE.prayerFlags[k % 5], 12, 2.4, 3.8, 1.0, 1.25), k * 170);
    }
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
  const _shake = { x: 0, z: 0 }, _upd = { laneF: 0, x: 0, shake: _shake };
  function update(dt, t) {
    const s = sim.state;
    const k = s.hop >= 0 ? Math.min(1, s.hop) : 1;
    const laneF = s.hop >= 0 ? s.fromLane + (s.toLane - s.fromLane) * k : s.lane;

    // stream lanes in/out of range
    // Sliding window (≤ BEHIND + AHEAD + 2 lanes, i.e. ≤ 24 on 1440×900): evict first, then build.
    // Rows near the climber are built at once; far rows ahead/behind (inside the fog) are capped per frame
    // so a restart, camp start or resize never builds a whole window of lanes in one frame.
    const center = Math.round(laneF);
    for (const v of laneViews.values()) if (v.n < center - BEHIND - 1 || v.n > center + AHEAD) disposeLane(v);
    // an empty window (new run / reset / QA jump) is filled at once so the first frame shows the full horizon
    let farBudget = laneViews.size === 0 ? Infinity : FAR_BUILDS_PER_FRAME;
    for (let d = 0, dMax = 2 * Math.max(AHEAD, BEHIND); d <= dMax; d++) { // nearest first: center, +1, −1, +2, −2 …
      const n = d === 0 ? center : (d & 1) ? center + ((d + 1) >> 1) : center - (d >> 1);
      if (n < center - BEHIND || n > center + AHEAD || laneViews.has(n)) continue;
      if (n >= center - NEAR_BEHIND && n <= center + NEAR_AHEAD) buildLane(n);
      else if (farBudget-- > 0) buildLane(n);
    }

    // movers + lane extras
    for (const pool of moverPools.values()) pool.count = 0;
    let glowCount = 0;
    let shardCount = 0;
    const camCenterX = s.x * 0.55;
    const visHalfX = opts.getSpan ? Math.max(4.8, opts.getSpan() - 2.0) : 6.0;
    const tG = t;
    const zw = world.mountain === 'k2' ? (s.zoneWind || zoneWindAt(world, Math.max(0, Math.round(laneF)), tG)) : null;
    for (const v of laneViews.values()) {
      const t = sim.laneT ? sim.laneT(v.n, tG) : tG; // a row held by the Lantern Sherpa keeps its own stopped clock
      const lane = v.lane;
      if (v.movers.length && !(lane.type === 'snowballs' && sim.state.clearedShelves?.has(v.n))) {
        const stepperMov = lane.stepper ? queueMoving(lane, t) : false;
        const zBase = -v.n;
        for (const mv of v.movers) {
          const mx = moverX(lane, mv.m, t);
          const cx = mx - lane.dir * mv.m.len * 0.5;
          if (Math.abs(cx - camCenterX) > visHalfX + mv.m.len * 0.5) continue;
          let dy = 0, rz = 0;
          if (mv.animType === 1) {
            dy = stepperMov ? Math.abs(Math.sin(t * 14 + mv.phase)) * 0.05 : 0;
            rz = stepperMov ? Math.sin(t * 14 + mv.phase) * 0.05 : Math.sin(t * 1.5 + mv.phase) * 0.015;
          } else if (mv.animType === 2) {
            rz = -lane.dir * (t * lane.speed * 2.8 + mv.phase);
            dy = Math.abs(Math.sin(t * 6 + mv.phase)) * 0.06;
          } else if (mv.animType === 3) {
            const ph = t * 7 * lane.speed + mv.phase;
            const sn = Math.sin(ph);
            dy = Math.abs(sn) * 0.05;
            rz = sn * 0.04;
          } else if (mv.animType === 4) {
            dy = Math.sin(t * 2 + mv.phase) * 0.02;
          }
          pushMoverInstance(mv.pool, cx, mv.baseY + dy, zBase + mv.baseZ, mv.sx, mv.flipY, rz);
          if (mv.nightGlow) pushClimberGlow(glowCount++, cx + lane.dir * 0.3, mv.baseY + 0.9, zBase + mv.baseZ);
        }
      }
      // Glowing sweeping ice-shards zipping at leap height (y = 0.48) across K2 platformless chasms
      if (lane.chasmShards?.length) {
        const zBase = -v.n;
        for (let si = 0; si < lane.chasmShards.length; si++) {
          const m = lane.chasmShards[si];
          const mx = moverX(lane, m, t);
          const cx = mx - lane.dir * m.len * 0.5;
          if (Math.abs(cx - camCenterX) > visHalfX + m.len + 1.2) continue;
          const cy = 0.48 + Math.sin(t * 7.5 + si * 2.1 + v.n) * 0.05;
          const rx = t * 4.2 + si * 1.7 + v.n;
          pushChasmShard(shardCount++, cx, cy, zBase, lane.dir, rx);
        }
      }
      if (v.extras.chasmShimmer) {
        v.extras.chasmShimmer.position.x = Math.sin(t * 1.1 + v.n) * 0.45;
      }
      if (v.extras.zoneWindSocks) {
        const lzw = world.mountain === 'k2' ? zoneWindAt(world, v.n, tG) : null;
        const wdir = lzw ? lzw.dir : 1;
        const baseYaw = wdir > 0 ? 0 : Math.PI;
        let droopZ = -0.58 + Math.sin(tG * 3.4 + v.n) * 0.07;
        let flutterY = Math.sin(tG * 4.2 + v.n) * 0.14;
        if (lzw?.phase === 'warn') {
          const wf = lzw.warnFrac ?? 0.5;
          droopZ = -0.52 * (1 - wf) + Math.sin(tG * 22 + v.n) * 0.09;
          flutterY = Math.sin(tG * (18 + 14 * wf) + v.n) * (0.22 + 0.24 * wf);
        } else if (lzw?.phase === 'gust') {
          droopZ = Math.sin(tG * 38 + v.n) * 0.05;
          flutterY = Math.sin(tG * 34 + v.n) * 0.30;
        }
        for (const sock of v.extras.zoneWindSocks) {
          sock.rotation.z = droopZ;
          sock.rotation.y = baseYaw + flutterY;
        }
      }
      if (v.extras.fragile) {
        const laneCleared = !!sim.state.clearedShelves?.has(v.n);
        for (const [col, fg] of v.extras.fragile) {
          const k = fg.userData.key; // `${n},${col}` cached at build (no per-frame string keys)
          if (sim.state.collapsed?.has(k)) { fg.visible = false; continue; }
          fg.visible = true;
          const tileCleared = laneCleared || !!sim.state.clearedTiles?.has(fg.userData.tileKey);
          if (fg.userData.cracks) for (const cm of fg.userData.cracks) cm.visible = !tileCleared;
          if (tileCleared) { fg.position.x = col; fg.position.y = 0; continue; }
          const el = sim.state.crumble?.get(k);
          if (el != null) {
            const p = Math.min(1, el / CRUMBLE_TIME);
            fg.position.x = col + Math.sin(t * 58) * (0.04 + p * 0.05);
            fg.position.y = -p * 0.14;
          } else { fg.position.x = col; fg.position.y = 0; }
        }
      }
      if (v.extras.chutes) {
        const brightLantern = !!(sim.state.modifiers?.highlightsHazards ?? sim.state.modifiers?.brightLantern ?? sim.state.twists?.includes('bright_lantern'));
        for (const co of v.extras.chutes) {
          const st = chuteState(co.ch, t);
          const earlyWarn = brightLantern && !st.falling && chuteState(co.ch, t + 0.45).warning;
          if (st.warning || earlyWarn) {
            const pulse = 0.55 + 0.45 * Math.sin(t * 24);
            co.ringMat.color.set(brightLantern ? '#FFB347' : '#D4574E');
            co.ringMat.opacity = (brightLantern ? 0.58 : 0.4) + 0.42 * pulse;
            const prog = st.warning ? st.progress : 0.2;
            co.shadow.visible = true;
            co.shMat.opacity = 0.14 + 0.36 * prog;
            const sc = 0.35 + 0.65 * prog; co.shadow.scale.set(sc, 1, sc);
            if (co.rock) co.rock.visible = false;
          } else if (st.falling) {
            co.ringMat.color.set('#D4574E'); co.ringMat.opacity = Math.max(0, 1 - st.progress * 1.4);
            co.shadow.visible = true;
            co.shMat.opacity = 0.5 * (1 - Math.abs(st.progress - 0.65));
            co.shadow.scale.set(1.1, 1, 1.1);
            if (co.rock) {
              co.rock.visible = true;
              const y = Math.max(0, (1 - st.progress * 1.45) * 9.5);
              co.rock.position.set(co.ch.col, y, st.progress > 0.65 ? (st.progress - 0.65) * 2.2 : 0);
              co.rock.rotation.x = st.progress * 8;
              co.rock.rotation.z = st.progress * 4;
            }
          } else {
            co.ringMat.color.set('#E87A4A'); co.ringMat.opacity = 0.34;
            co.shadow.visible = false;
            co.shMat.opacity = 0;
            if (co.rock) co.rock.visible = false;
          }
        }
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
        const on = w.blowing ? 0.90 : w.warning ? 0.52 : 0.22;
        const sm = v.extras.streakMat; sm.opacity += (on - sm.opacity) * 0.2;
        const sp = v.extras.streakPos;
        const sa = v.extras.streakMesh.instanceMatrix.array;
        const step = w.dir * dt * (w.blowing ? 14 : w.warning ? 7 : 3.2);
        for (let i = 0; i < 14; i++) {
          let sx = sp[i * 3] + step * (0.7 + (i % 3) * 0.2);
          if (sx > 9) sx = -9; else if (sx < -9) sx = 9;
          sp[i * 3] = sx;
          sa[i * 16 + 12] = sx;
        }
        v.extras.streakMesh.instanceMatrix.needsUpdate = true;
        if (v.extras.windSocks) {
          const amp = w.blowing ? 0.55 : w.warning ? 0.32 : 0.14;
          const freq = w.blowing ? 28 : w.warning ? 16 : 7;
          for (const sock of v.extras.windSocks) sock.rotation.y = Math.sin(t * freq + v.n) * amp;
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
      if (v.extras.starlight) {
        for (const [col, st] of v.extras.starlight) {
          const used = sim.state.starlightUsed?.has(`${v.n},${col}`);
          st.padMat.opacity = used ? 0.22 : (0.58 + 0.26 * Math.sin(t * 4.5 + col));
          st.beamMat.opacity = used ? 0.04 : (0.16 + 0.10 * Math.sin(t * 3.2 + col));
        }
      }
      if (v.extras.goldenYak) {
        const gy = v.extras.goldenYak;
        const show = !sim.state.goldenYakCaught && weatherPhase === 'clear';
        gy.holder.visible = show;
        if (show) {
          const gx = ((((gy.spec.x0 + gy.spec.dir * gy.spec.speed * t + WRAP / 2) % WRAP) + WRAP) % WRAP) - WRAP / 2;
          gy.holder.position.x = gx;
          gy.mesh.position.y = Math.abs(Math.sin(t * 7)) * 0.06;
        }
      }
      if (v.extras.partnerGift) {
        const pg = v.extras.partnerGift;
        const alive = !sim.state.giftsClaimed?.has(pg.key);
        pg.grp.visible = alive;
        if (alive && pg.mesh) {
          pg.mesh.position.y = 0.08 + Math.sin(t * 3.2) * 0.06;
          pg.mesh.rotation.y = Math.sin(t * 1.4) * 0.25;
        }
      }
      if (v.extras.sparkles) {
        for (const sp of v.extras.sparkles.values()) {
          if (!sp.visible) continue;
          sp.userData.gem.rotation.y = t * 2.4;
          sp.userData.gem.position.y = Math.sin(t * 2.6 + v.n) * 0.08;
        }
      }
      if (v.extras.partner) {
        const pt = v.extras.partner;
        const want = Math.atan2(sim.state.x - pt.position.x, -sim.state.lane + v.n) ; // turn towards her
        pt.rotation.y += (Math.max(-1.2, Math.min(1.2, want)) - pt.rotation.y) * Math.min(1, dt * 3);
        const hug = pt.userData.hugT || 0;
        if (hug > 0) { pt.userData.hugT = Math.max(0, hug - dt); pt.position.y = Math.abs(Math.sin(hug * 11)) * 0.3; }
        else pt.position.y = Math.abs(Math.sin(t * 2.2)) * 0.03; // shifts from foot to foot in the cold
      }
      const flagHuntGold = !!(sim.state.modifiers?.goldRiskyFlags ?? sim.state.twists?.includes('flag_hunt')) && isDeadlyType(lane.type);
      const gold = weatherPhase === 'clear' || flagHuntGold;
      for (const [, pk] of v.pickups) { if (pk.visible) { pk.rotation.y = t * (gold ? 4.4 : 2.2); pk.position.y = (gold ? 0.18 : 0.14) + Math.sin(t * 3 + v.n) * 0.05; } }
    }
    for (const pool of moverPools.values()) {
      pool.mesh.count = pool.count;
      pool.mesh.visible = pool.count > 0;
      if (pool.count > 0) pool.mesh.instanceMatrix.needsUpdate = true;
    }
    climberGlowMesh.count = glowCount;
    climberGlowMesh.visible = glowCount > 0;
    if (glowCount > 0) climberGlowMesh.instanceMatrix.needsUpdate = true;
    shardCoreMesh.count = shardTrailMesh.count = shardCount;
    shardCoreMesh.visible = shardTrailMesh.visible = shardCount > 0;
    if (shardCount > 0) {
      shardCoreMesh.instanceMatrix.needsUpdate = true;
      shardTrailMesh.instanceMatrix.needsUpdate = true;
    }

    // Shared 3D Zone-Wide Alpine Wind Ribbon Pool (calm -> warn -> gust across all visible K2 lanes)
    const zwWarn = zw?.phase === 'warn';
    const zwGust = zw?.phase === 'gust';
    if (zw) lastZoneWindDir = zw.dir || 1;
    const zwTargetOp = zwGust ? 0.85 : zwWarn ? (0.18 + 0.37 * (zw.warnFrac ?? 0.5)) : 0;
    zoneWindMat.opacity += (zwTargetOp - zoneWindMat.opacity) * Math.min(1, dt * (zwGust ? 14 : 9));
    zoneWindMesh.visible = zoneWindMat.opacity > 0.01;
    if (zoneWindMesh.visible) {
      zoneWindMat.color.set(zwGust ? '#FFFFFF' : '#DFF5FF');
      const wDir = zw ? zw.dir : lastZoneWindDir;
      const wSpd = zwGust ? 34 : zwWarn ? (14 + 10 * (zw.warnFrac ?? 0.5)) : 8;
      const lenMul = zwGust ? 1.85 : zwWarn ? (1.0 + 0.52 * (zw.warnFrac ?? 0.5)) : 0.9;
      const thickMul = zwGust ? 1.55 : zwWarn ? (1.0 + 0.25 * (zw.warnFrac ?? 0.5)) : 0.9;
      const zStart = -(laneF - BEHIND);
      const zSpan = AHEAD + BEHIND + 2;
      const za = zoneWindMesh.instanceMatrix.array;
      for (let i = 0; i < ZONE_WIND_N; i++) {
        const rb = zoneWindRibbons[i];
        rb.x += wDir * dt * wSpd * rb.spd;
        if (rb.x > 11) rb.x -= 22;
        else if (rb.x < -11) rb.x += 22;
        const o = i * 16;
        za[o] = rb.len * lenMul; za[o + 1] = 0;        za[o + 2] = 0;        za[o + 3] = 0;
        za[o + 4] = 0;           za[o + 5] = thickMul; za[o + 6] = 0;        za[o + 7] = 0;
        za[o + 8] = 0;           za[o + 9] = 0;        za[o + 10] = thickMul; za[o + 11] = 0;
        za[o + 12] = s.x * 0.4 + rb.x;
        za[o + 13] = rb.y;
        za[o + 14] = zStart - rb.u * zSpan;
        za[o + 15] = 1;
      }
      zoneWindMesh.instanceMatrix.needsUpdate = true;
    }

    // player transform
    const pr = player.root;
    pr.position.x = s.x;
    pr.position.z = -laneF;
    if (!birdAnim) pr.position.y = 0;
    let y = 0, sy = 1;
    if (s.hop >= 0 && !s.sliding) { y = Math.sin(k * Math.PI) * 0.42; sy = 1 + Math.sin(k * Math.PI) * 0.14; }
    // Elevated athletic Gap Leap arc + icy cyan/white spark trail
    if (vaultFxT > 0) vaultFxT = Math.max(0, vaultFxT - dt);
    if (s.leaping || s.vaulting || vaultFxT > 0) {
      const vp = (s.leaping || s.vaulting) ? (s.hop >= 0 ? k : 0.5) : (1 - vaultFxT / 0.28);
      const arc = Math.sin(Math.min(1, Math.max(0, vp)) * Math.PI);
      y += arc * 0.56;
      sy *= 1 + arc * 0.14;
      if (!reduced && Math.random() < 0.65) burst(s.x, 0.45 + y, -laneF, Math.random() < 0.55 ? '#9CEEFF' : '#FFFFFF', 1, 0.9, 1.1, 0.26, 0.62);
    }
    if (s.shoving && !reduced && Math.random() < 0.7) {
      burst(s.x, 0.08, -laneF, '#EAF6FF', 1, 1.3, 0.9, 0.26, 0.72);
    }
    if (s.sliding) { slideLean = 1; if (!reduced && Math.random() < 0.35) burst(s.x, 0.04, -laneF, '#F4FBFF', 1, 0.6, 0.6, 0.25, 0.6); }
    if (ropeT > 0) { ropeT = Math.max(0, ropeT - dt); y += Math.sin((ropeT / 0.6) * Math.PI) * 0.62; }
    if (saveBounce > 0) { saveBounce = Math.max(0, saveBounce - dt); y += Math.sin((saveBounce / 0.45) * Math.PI) * 0.44; }
    if (landSquash > 0) { sy *= 1 - landSquash * 0.16; landSquash = Math.max(0, landSquash - dt / 0.09); }
    if (s.riding) y += 0.06;
    // Meterless Alpine Flow crampon glow ring & subtle snow/gold boot sparks (K2 only, zero UI bars!)
    if (world.mountain === 'k2' && s.alpineFlow && s.alive) {
      const blend = 0.5 + 0.5 * Math.sin(t * 4.4);
      flowRingMat.color.copy(flowGold).lerp(flowCyan, blend);
      flowRingMat.opacity += ((0.52 + 0.18 * Math.sin(t * 7.2)) - flowRingMat.opacity) * Math.min(1, dt * 8);
      flowRing.scale.setScalar(1 + 0.08 * Math.sin(t * 6.0));
      flowRing.rotation.z = -t * 2.1;
      flowSparkT -= dt;
      if (!reduced && flowSparkT <= 0) {
        flowSparkT = 0.16;
        burst(s.x + (Math.random() - 0.5) * 0.34, 0.08, -laneF + 0.15, Math.random() < 0.5 ? '#FFE08A' : '#B8F0FF', 1, 0.55, 0.95, 0.34, 0.55);
      }
    } else {
      flowRingMat.opacity += (0 - flowRingMat.opacity) * Math.min(1, dt * 10);
    }
    // Piton-save brief glowing rope-tether snap flash
    if (pitonAnim) {
      pitonAnim.t += dt;
      const p = pitonAnim.t / 0.45;
      if (p >= 1) {
        pitonAnim = null; pitonTether.visible = false; pitonTetherMat.opacity = 0;
      } else {
        const px = pitonAnim.fromX, py = 0.42, pz = pitonAnim.fromZ;
        const tx = pitonAnim.toX, ty = 0.35 + y, tz = pitonAnim.toZ;
        const len = Math.max(0.08, Math.hypot(tx - px, ty - py, tz - pz));
        pitonTether.position.set((px + tx) * 0.5, (py + ty) * 0.5, (pz + tz) * 0.5);
        pitonTether.scale.set(1, 1, len);
        pitonTether.lookAt(tx, ty, tz);
        pitonTetherMat.opacity = (1 - p) * 0.95;
      }
    }
    // Active Tea Shield protective aura + gentle rising warm steam wisps
    if (s.rope > 0 && s.alive) { // carrying Sherpa ropes (saves left)
      teaAuraMat.opacity = 0.48 + 0.18 * Math.sin(t * 5.2);
      teaAura.scale.setScalar(1 + 0.07 * Math.sin(t * 4.5));
      teaAura.rotation.z = t * 1.4;
      teaSteamT -= dt;
      if (!reduced && teaSteamT <= 0) {
        teaSteamT = 0.28;
        burst(s.x + (Math.random() - 0.5) * 0.45, 0.55, -laneF + (Math.random() - 0.5) * 0.35, '#FFF4E0', 1, 0.25, 1.35, 0.55, 0.65);
      }
    } else {
      teaAuraMat.opacity += (0 - teaAuraMat.opacity) * Math.min(1, dt * 10);
    }
    // Expanding 3D shockwave rings
    for (const w of waveRings) {
      if (!w.active) continue;
      w.t += dt;
      const p = w.t / w.dur;
      if (p >= 1) { w.active = false; w.m.visible = false; continue; }
      const ease = 1 - (1 - p) * (1 - p);
      w.m.scale.setScalar(0.45 + ease * w.maxS);
      w.mat.opacity = (1 - p) * 0.88;
    }
    // 3D Sherpa Rope Rescue cameo animation (pulls player up with taut crimson rope, cheers, fades!)
    if (rescueAnim) {
      rescueAnim.t += dt;
      const rt = rescueAnim.t;
      if (rt > 1.25) {
        rescueAnim = null; rescueGrp.visible = false; rescueRope.visible = false;
      } else {
        const pull = Math.min(1, rt / 0.5);
        rescueGrp.position.y = rt < 0.5 ? Math.sin(pull * Math.PI) * 0.12 : Math.abs(Math.sin((rt - 0.5) * 14)) * 0.14;
        rescueGrp.rotation.z = rt < 0.5 ? (rescueAnim.sx > rescueAnim.toX ? -0.22 : 0.22) * Math.sin(pull * Math.PI) : 0;
        if (rt > 0.9) rescueGrp.scale.setScalar(Math.max(0.01, 1 - (rt - 0.9) / 0.35));
        if (rt < 0.58) {
          const px = s.x, py = 0.45 + y, pz = -laneF;
          const dx = px - rescueAnim.sx, dy = py - 0.62, dz = pz - rescueAnim.sz;
          const len = Math.max(0.05, Math.hypot(dx, dy, dz));
          rescueRope.position.set((px + rescueAnim.sx) * 0.5, (py + 0.62) * 0.5, (pz + rescueAnim.sz) * 0.5);
          rescueRope.scale.set(1, 1, len);
          rescueRope.lookAt(px, py, pz);
        } else {
          rescueRope.visible = false;
        }
      }
    }
    if (s.anchor > 0) { sy *= 0.84; anchorRingMat.opacity = 0.72 + 0.2 * Math.sin(t * 16); anchorRing.scale.setScalar(1 + 0.08 * Math.sin(t * 14)); }
    else { anchorRingMat.opacity += (0 - anchorRingMat.opacity) * Math.min(1, dt * 14); }
    const apLeap = world.mountain === 'k2' && s.alive && !s.summited && s.actionPrompt?.kind === 'leap' ? s.actionPrompt : null;
    if (apLeap && apLeap.targetLane != null && apLeap.targetX != null) {
      leapTargetRing.visible = true;
      leapTargetRing.position.set(apLeap.targetX, 0.045, -apLeap.targetLane);
      const tgtOp = apLeap.ready ? (0.62 + 0.22 * Math.sin(t * 7)) : 0.22;
      leapTargetMat.opacity += (tgtOp - leapTargetMat.opacity) * Math.min(1, dt * 14);
      leapTargetRing.scale.setScalar(1 + 0.08 * Math.sin(t * 6));
    } else {
      leapTargetMat.opacity += (0 - leapTargetMat.opacity) * Math.min(1, dt * 16);
      if (leapTargetMat.opacity < 0.02) leapTargetRing.visible = false;
    }
    if (bumpT > 0) { bumpT -= dt; const d = Math.sin((bumpT / 0.12) * Math.PI) * 0.12; const dir = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[bumpDir] || [0, 0]; pr.position.x += dir[0] * d; pr.position.z += dir[1] * d; }
    const target = FACING[s.facing] ?? Math.PI;
    let diff = target - facingAngle; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    facingAngle += diff * Math.min(1, dt * 28);
    let spin = 0; if (danceT > 0) { danceT = Math.max(0, danceT - dt); spin = (1 - danceT / 1.1) * Math.PI * 4; }
    slideLean = Math.max(0, slideLean - dt * (s.sliding ? 0 : 5));
    pr.rotation.set(-slideLean * 0.22, facingAngle + spin, 0);
    // Lean into the wind when bracing, or tilt downwind when shoved / buffeted by a K2 gust
    let targetWindTilt = 0;
    if (s.shoving) targetWindTilt = (s.windShove?.dir || zw?.dir || 1) * 0.28;
    else if (s.anchor > 0 && zw && (zwWarn || zwGust)) targetWindTilt = -zw.dir * (zwGust ? 0.22 : 0.14);
    else if (zwGust && !s.windSheltered) targetWindTilt = zw.dir * 0.12;
    windTilt += (targetWindTilt - windTilt) * Math.min(1, dt * 16);
    if (!deathAnim) {
      player.body.rotation.z = -windTilt * Math.cos(facingAngle);
      player.body.rotation.x = windTilt * Math.sin(facingAngle);
    } else {
      player.body.rotation.set(0, 0, 0);
    }
    headlampPivot.position.set(s.x, 0, -laneF);
    headlampPivot.rotation.y = facingAngle;
    player.body.position.y = y;
    const xz = 1 / Math.sqrt(sy);
    player.body.scale.set(xz, sy, xz);

    if (deathAnim) {
      deathAnim.t += dt;
      const d = deathAnim, tt = d.t;
      if (d.cause === 'oxygen') { pr.rotation.z = Math.min(1.4, tt * 2.2); player.body.position.y = 0; }
      else if (d.cause === 'avalanche') { player.body.scale.set(1.1, Math.max(0.05, 1 - tt * 3), 1.1); }
      else if (d.cause.startsWith('hit') || d.cause === 'serac' || d.cause === 'queue') { player.body.scale.set(1.25, Math.max(0.12, 1 - tt * 8), 1.25); pr.rotation.z = 0; }
      else if (d.cause === 'crevasse' || d.cause === 'stream' || d.cause === 'crumble' || d.cause === 'chasm' || d.cause === 'hole' || d.cause === 'chasm_shard' || d.cause === 'wind_hole') { player.body.position.y = -tt * tt * 9; pr.rotation.z = tt * 2; }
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
    updateSummitScene(dt, laneF);
    if (papers.length) updatePapers(dt, t);

    // fx (pooled)
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; f.t += dt;
      f.vy -= 9 * dt; f.p.position.x += f.vx * dt; f.p.position.y = Math.max(0.03, f.p.position.y + f.vy * dt); f.p.position.z += f.vz * dt;
      const life = 1 - f.t / f.life; f.p.scale.multiplyScalar(life > 0 ? 0.985 : 0);
      if (f.t >= f.life) { f.p.visible = false; fxPool.push(f.p); fx.splice(i, 1); }
    }
    for (const fp of prints) {
      if (!fp.p.visible) continue;
      fp.t += dt;
      const op = 0.55 - fp.t * 0.05;
      if (op <= 0.01) { fp.p.material.opacity = 0; fp.p.visible = false; }
      else fp.p.material.opacity = op;
    }

    // Floating high-altitude clouds below sheer drop-off ridges (single InstancedMesh)
    const lnow = world.getLane(Math.max(0, Math.round(laneF)));
    const showClouds = DROP_BIOMES.has(lnow.biome) || !!lnow.ridge || lnow.biome === 'summit' || lnow.biome === 'k2_summit';
    cloudMesh.visible = showClouds;
    if (showClouds) {
      const bothSides = !!lnow.ridge || lnow.biome === 'summit' || lnow.biome === 'k2_summit';
      const tint = lnow.ridge ? '#F5C4D0' : lnow.biome === 'summit' || lnow.biome === 'k2_summit' ? '#FFE6D4' : lnow.sky === 'night' ? '#4A5E8A' : '#FFFFFF';
      if (tint !== lastCloudTint) { lastCloudTint = tint; cloudMat.color.set(tint); }
      cloudMat.opacity = lnow.sky === 'night' ? 0.45 : 0.76;
      const ca = cloudMesh.instanceMatrix.array;
      let ci = 0;
      for (const cg of clouds) {
        if (cg.side <= 0 && !bothSides) continue;
        const cz = -laneF + cg.dz;
        cg.x += cg.side * dt * cg.speed * 0.35;
        if (cg.side > 0 && cg.x > COLS + 10) cg.x = COLS + 3.0;
        if (cg.side < 0 && cg.x < -(COLS + 10)) cg.x = -(COLS + 3.0);
        let o = ci * 16;
        ca[o] = cg.w1; ca[o + 1] = 0; ca[o + 2] = 0; ca[o + 3] = 0;
        ca[o + 4] = 0; ca[o + 5] = 0.36; ca[o + 6] = 0; ca[o + 7] = 0;
        ca[o + 8] = 0; ca[o + 9] = 0; ca[o + 10] = cg.d1; ca[o + 11] = 0;
        ca[o + 12] = cg.x; ca[o + 13] = cg.y; ca[o + 14] = cz; ca[o + 15] = 1;
        ci++;
        o = ci * 16;
        ca[o] = 1.4; ca[o + 1] = 0; ca[o + 2] = 0; ca[o + 3] = 0;
        ca[o + 4] = 0; ca[o + 5] = 0.28; ca[o + 6] = 0; ca[o + 7] = 0;
        ca[o + 8] = 0; ca[o + 9] = 0; ca[o + 10] = 0.9; ca[o + 11] = 0;
        ca[o + 12] = cg.x + 0.55; ca[o + 13] = cg.y + 0.2; ca[o + 14] = cz + 0.12; ca[o + 15] = 1;
        ci++;
      }
      cloudMesh.count = ci;
      cloudMesh.instanceMatrix.needsUpdate = true;
    }
    // Rising Balcony Summit Flare animation
    if (flareAnim) {
      flareAnim.t += dt;
      const ft = flareAnim.t;
      if (ft > 2.8) { flareAnim = null; flareGrp.visible = false; }
      else {
        flareGrp.position.set(flareAnim.x + Math.sin(ft * 6) * 0.14, 0.8 + ft * 4.2, flareAnim.z - ft * 0.6);
        if (!reduced && Math.random() < 0.45) burst(flareGrp.position.x, flareGrp.position.y, flareGrp.position.z, ft < 1.2 ? '#FF6E78' : '#F2C872', 1, 0.7, 0.5, 0.45, 0.8);
      }
    }
    // Lantern Sherpa Guide jogging 2.5 lanes ahead on the safe path!
    // Lantern Sherpa crossing guard: stands on the row ahead, a column beside you, lantern raised over the held rows
    if (s.guide && s.alive) {
      const g = s.guide;
      const side = s.x > 0 ? -1 : 1, ln = world.getLane(g.lane), px = Math.round(s.x);
      let col = px + side;
      for (let gi = 0; gi < 4; gi++) {
        const c2 = px + (gi === 0 ? side : gi === 1 ? -side : gi === 2 ? 2 * side : -2 * side);
        if (Math.abs(c2) <= COLS && !ln?.obstacles?.has(c2)) { col = c2; break; }
      }
      const wantX = col; // a free tile beside you on the row he holds
      guideX = guideX == null ? wantX : guideX + (wantX - guideX) * Math.min(1, dt * 8);
      guideL = guideL == null ? g.lane : guideL + (g.lane - guideL) * Math.min(1, dt * 10);
      guideGrp.visible = true;
      guideGrp.position.set(guideX, Math.abs(Math.sin(t * 9)) * 0.08, -guideL);
      holdMat.opacity += (0.22 - holdMat.opacity) * Math.min(1, dt * 6);
      for (let i = 0; i < holdRows.length; i++) { holdRows[i].visible = true; holdRows[i].position.set(0, 0.03, -(g.lane - i)); }
    } else {
      guideGrp.visible = false; guideX = guideL = null;
      holdMat.opacity = 0; for (let i = 0; i < holdRows.length; i++) holdRows[i].visible = false;
    }

    // snow & birds (calm ambient snow by default; full 520 flakes only during real storms, gusts, or avalanches)
    const snowy = lnow.biome !== 'base_camp';
    const calmNow = opts.getCalmView ? !!opts.getCalmView() : true;
    const stormy = weatherK > 0.08 || (s.chase && s.chase.phase === 'run') || zwGust;
    const activeSnow = stormy ? SNOW_N : zwWarn ? Math.max(300, calmNow ? 150 : 320) : (calmNow ? 150 : 320);
    const zwSnowOp = zwGust ? 0.28 : zwWarn ? 0.14 * (zw.warnFrac ?? 0.5) : 0;
    const zwSnowVx = zwGust ? zw.dir * 16 : zwWarn ? zw.dir * (3 + 5 * (zw.warnFrac ?? 0.5)) : 0;
    const snowTarget = Math.min(1, (snowy ? (lnow.sky === 'night' ? (calmNow ? 0.55 : 0.85) : (calmNow ? 0.38 : 0.62)) : 0.18) + weatherK * 0.55 + zwSnowOp);
    snow.material.opacity += (snowTarget - snow.material.opacity) * 0.08;
    snow.material.size = (calmNow && !stormy ? 0.055 : 0.07) + weatherK * 0.095 + (zwGust ? 0.03 : 0);
    const sp = snowGeo.attributes.position.array;
    snowGeo.setDrawRange(0, activeSnow);
    for (let i = 0; i < activeSnow; i++) {
      if (sp[i * 3 + 1] < -5) { sp[i * 3 + 1] = Math.random() * 6; sp[i * 3] = s.x + (Math.random() - 0.5) * 18; sp[i * 3 + 2] = -laneF + (Math.random() - 0.6) * 16; }
      sp[i * 3 + 1] -= dt * (0.45 + (i % 5) * 0.1 + weatherK * 1.3);
      sp[i * 3] += dt * (Math.sin(t * 0.7 + i) * (0.18 + weatherK * 0.5) + (lnow.type === 'wind' ? 2.2 : 0.12) + weatherK * 8.0 + zwSnowVx);
      if (sp[i * 3] > s.x + 9) sp[i * 3] -= 18;
      else if (sp[i * 3] < s.x - 9) sp[i * 3] += 18;
      if (sp[i * 3 + 1] < 0) { sp[i * 3 + 1] = 5 + Math.random(); sp[i * 3] = s.x + (Math.random() - 0.5) * 18; sp[i * 3 + 2] = -laneF + (Math.random() - 0.6) * 16; }
    }
    snowGeo.attributes.position.needsUpdate = true;
    flockT -= dt;
    if (flockT <= 0 && !flock.visible && lnow.sky !== 'night') {
      flock.visible = true;
      flock.userData = { x: s.x - 12, endX: s.x + 14, z: -laneF - (calmNow ? 6.5 : 3.5) - Math.random() * 2.5, dir: 1 };
      flockT = (calmNow ? 20 : 12) + Math.random() * 12;
    }
    if (flock.visible) {
      flock.userData.x += dt * 3.0;
      flock.position.set(flock.userData.x, (calmNow ? 3.8 : 2.6) + Math.sin(t * 2) * 0.14, flock.userData.z);
      for (const b of flock.children) { const a = Math.sin(t * 16 + b.position.x * 5) * 0.6; b.userData.wings[0].rotation.x = a; b.userData.wings[1].rotation.x = -a; }
      if (flock.userData.x > flock.userData.endX) flock.visible = false;
    }

    // Racing Ghost Climbers (PB + live synced partner ghost)
    syncRivalGhostMeta();
    const gData = opts.getGhosts?.(t, laneF);
    for (const key of GHOST_KEYS) {
      const gm = ghosts[key], gd = gData?.[key];
      if (gd && Math.abs(gd.lane - laneF) <= AHEAD + 3) {
        gm.visible = true;
        gm.position.set(gd.x, Math.abs(Math.sin(t * 7)) * 0.08, -gd.lane);
      } else { gm.visible = false; }
    }

    // sky + night headlamp (active at night AND throughout After Dark / Aurora themes!)
    const lane = world.getLane(Math.max(0, Math.round(laneF)));
    // Adaptive foot-ring contrast: cool slate on bright snow/ice, warm cream on dark rock or night
    const lightGround = LIGHT_GROUNDS.has(lane.ground);
    const theme = opts.getTheme?.() || 'alpine';
    const darkTheme = theme === 'after_dark' || theme === 'aurora';
    const darkScene = lane.sky === 'night' || darkTheme;
    const focusKey = (lightGround && !darkScene) ? 'L' : 'D';
    if (focusKey !== lastFocusKey) {
      lastFocusKey = focusKey;
      focusRingMat.color.set(focusKey === 'L' ? '#2B4366' : '#FFFBF2');
      focusRingMat.opacity = focusKey === 'L' ? 0.28 : 0.44;
    }
    // K2 Final-25-Lane Golden Sunrise Break (1175..1200): smoothly warms sky, fog, and key light (Everest 100% untouched!)
    if (world.mountain === 'k2' && laneF >= 1175 && theme === 'alpine') {
      const sunriseK = Math.max(0, Math.min(1, (laneF - 1175) / 25));
      setSky(sunriseK >= 0.45 ? 'k2_sunrise' : lane.sky);
      findSceneLights();
      if (!sunriseSaved && (sceneSun || sceneHemi || scene.fog)) {
        sunriseSaved = {
          sunColor: sceneSun ? sceneSun.color.clone() : null,
          sunIntensity: sceneSun ? sceneSun.intensity : 2.4,
          hemiSky: sceneHemi ? sceneHemi.color.clone() : null,
          hemiGnd: sceneHemi ? sceneHemi.groundColor.clone() : null,
          hemiIntensity: sceneHemi ? sceneHemi.intensity : 2.0,
          fogColor: scene.fog ? scene.fog.color.clone() : null,
        };
      }
      const sr = k2SunriseColors(sunriseK);
      if (scene.fog) scene.fog.color.set(sr.hor);
      if (sceneSun) {
        srTmpA.copy(SR_SUN_DARK).lerp(SR_SUN_GOLD, sunriseK);
        sceneSun.color.copy(srTmpA);
        sceneSun.intensity = 1.15 + sunriseK * 1.37; // rises smoothly to 2.52 max — crisp shadows, zero obstacle washout
      }
      if (sceneHemi) {
        srTmpA.copy(SR_HEMI_SKY_DARK).lerp(SR_HEMI_SKY_GOLD, sunriseK);
        srTmpB.copy(SR_HEMI_GND_DARK).lerp(SR_HEMI_GND_GOLD, sunriseK);
        sceneHemi.color.copy(srTmpA);
        sceneHemi.groundColor.copy(srTmpB);
        sceneHemi.intensity = 1.35 + sunriseK * 0.72;
      }
      const q = Math.round(sunriseK * 100) / 100;
      if (q !== lastSunriseK) { lastSunriseK = q; opts.onK2Sunrise?.(q); }
      const hlTarget = Math.max(0, (1 - sunriseK * 1.35) * 0.85);
      headlamp.material.opacity += (hlTarget - headlamp.material.opacity) * 0.1;
    } else {
      restoreK2SunriseLights();
      setSky(lane.sky);
      const hlTarget = (lane.sky === 'night' || darkTheme) ? (world.mountain === 'k2' && lane.sky === 'night' ? 0.92 : 0.74) : 0;
      headlamp.material.opacity += (hlTarget - headlamp.material.opacity) * 0.1;
    }

    updatePartner(dt, t, laneF);

    // camera shake offset (returned to caller)
    // reused result object (read immediately by main.js each frame): zero per-frame allocations
    if (shakeAmt > 0.001) { _shake.x = (Math.random() - 0.5) * shakeAmt; _shake.z = (Math.random() - 0.5) * shakeAmt; } else { _shake.x = 0; _shake.z = 0; }
    if (!reduced && zwGust) {
      _shake.x += zw.dir * 0.045 * (0.68 + 0.32 * Math.sin(t * 17));
    }
    shakeAmt *= Math.pow(0.002, dt);
    _upd.laneF = laneF; _upd.x = s.x;
    return _upd;
  }

  // ---------- shader warm-up: compile every program the climb can need before the first frame ----------
  // Hidden pooled objects (rings, auras, avalanche, mover pools, guide, flare…) and per-lane variants
  // (instanced streaks, coloured instances, sprites, transparent basics) would otherwise compile mid-climb
  // the first time they appear — a 100+ ms hitch on software GL. Visibility is restored right after.
  let warmed = 0;
  function warmup(renderer, camera) {
    if (!renderer?.compile || !camera) return 0;
    const tmp = new THREE.Group();
    const own = [];
    const basic = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5 }); own.push(basic);
    const basicDbl = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false }); own.push(basicDbl);
    const add = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); own.push(add);
    const lam = new THREE.MeshLambertMaterial({ color: '#FFFFFF' }); own.push(lam);
    const lamT = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, emissive: new THREE.Color('#202020') }); own.push(lamT);
    const box = sgeo(0.2, 0.2, 0.2);
    tmp.add(new THREE.Mesh(box, basic), new THREE.Mesh(box, basicDbl), new THREE.Mesh(box, add), new THREE.Mesh(box, lam));
    const instB = new THREE.InstancedMesh(box, basic, 1); tmp.add(instB);
    const instC = new THREE.InstancedMesh(box, add, 1); instC.setColorAt(0, c.set('#FFFFFF')); tmp.add(instC);
    const instL = new THREE.InstancedMesh(box, lam, 1); instL.setColorAt(0, c.set('#FFFFFF')); tmp.add(instL);
    const rock = getPropGeometry('rock_chunk');
    if (rock) tmp.add(new THREE.Mesh(rock.geometry, propMaterial), new THREE.Mesh(rock.geometry, lamT));
    if (hasDoc) tmp.add(new THREE.Sprite(glowMatFn()), new THREE.Sprite(warmGlowMatFn()));
    tmp.position.set(player.root.position.x, -50, player.root.position.z);
    root.add(tmp);
    const hidden = [];
    root.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    // Synchronous compile on purpose: compileAsync keeps polling every compiled material's program on a timer,
    // so disposing the temporary sample materials below would crash that poll ('reading isReady').
    try { renderer.compile(scene, camera); } catch { /* never block boot on warm-up */ }
    for (const o of hidden) o.visible = false;
    root.remove(tmp);
    instB.dispose(); instC.dispose(); instL.dispose();
    for (const m of own) m.dispose();
    warmed++;
    return renderer.info?.programs?.length ?? 0;
  }
  function stats() {
    let partnerPrints = 0, poolMats = 0, poolInst = 0, signTex = 0, signIdle = 0;
    if (pfx) for (const pr of pfx.prints) if (pr.alive) partnerPrints++;
    for (const p of matPools.values()) poolMats += p.length;
    for (const p of instPools.values()) poolInst += p.length;
    for (const e of _signCache.values()) { signTex++; if (!e.refs) signIdle++; }
    return {
      laneViews: laneViews.size, window: BEHIND + AHEAD + 2, fxPool: fxPool.length, activeFx: fx.length, fxMats: Object.keys(fxMats).length,
      partnerPrints, partnerPrintPool: pfx ? PF_N : 0, snowPrints: prints.length, waveRings: waveRings.length,
      pooledMats: poolMats, pooledInstanced: poolInst, signTextures: signTex, signIdle,
      builds: perf.builds, avgBuildMs: perf.builds ? perf.buildMs / perf.builds : 0, maxBuildMs: perf.buildMax,
      batch: { ...batchStats }, warmed,
    };
  }

  function reset() {
    for (const v of laneViews.values()) disposeLane(v);
    deathAnim = null; birdAnim = null; birdHolder.visible = false; landSquash = 0; facingAngle = Math.PI; slideLean = 0; ropeT = 0; windTilt = 0;
    aval.visible = false; weatherK = 0; weatherPhase = null;
    rescueAnim = null; rescueGrp.visible = false; rescueRope.visible = false;
    flareAnim = null; flareGrp.visible = false; guideGrp.visible = false; summitFlagsGrp.visible = false; cloudMesh.visible = false;
    for (const p of papers) p.m.visible = false; panoOn = false; panoK = 0;
    for (const pool of moverPools.values()) { pool.count = 0; pool.mesh.count = 0; pool.mesh.visible = false; }
    climberGlowMesh.count = 0; climberGlowMesh.visible = false;
    shardCoreMesh.count = shardTrailMesh.count = 0; shardCoreMesh.visible = shardTrailMesh.visible = false;
    zoneWindMat.opacity = 0; zoneWindMesh.visible = false;
    saveBounce = 0; teaAuraMat.opacity = 0;
    flowRingMat.opacity = 0; vaultFxT = 0; flowSparkT = 0;
    pitonAnim = null; pitonTether.visible = false; pitonTetherMat.opacity = 0;
    restoreK2SunriseLights();
    skyKey = null;
    for (const w of waveRings) { w.active = false; w.m.visible = false; }
    for (const f of fx) { f.p.visible = false; fxPool.push(f.p); } fx.length = 0;
    for (const p of prints) { p.p.visible = false; }
    if (pfx) { clearPartnerPrints(); for (const o of [pfx.orbLocal, pfx.orbPartner]) { o.g.visible = false; o.tether.visible = false; o.k = 0; } }
    player.root.position.set(0, 0, 0); player.root.rotation.set(0, Math.PI, 0); player.body.position.set(0, 0, 0); player.body.scale.set(1, 1, 1); player.body.rotation.set(0, 0, 0);
  }

  // screen size changed (rotation / MacBook window resize): rebuild lanes at the new width/look-ahead on next frame
  function relayout(span, ahead) {
    const s = Math.max(DECO, Math.ceil(span));
    const a = ahead ? Math.max(DEFAULT_AHEAD, Math.ceil(ahead)) : AHEAD;
    if (s === SPAN && a === AHEAD) return;
    const widthChanged = s !== SPAN;
    SPAN = s; AHEAD = a;
    if (widthChanged) for (const v of laneViews.values()) disposeLane(v);
  }

  function rebuildAbove(laneNum) {
    for (const v of laneViews.values()) if (v.n > laneNum) disposeLane(v);
  }

  function rebuildAll() {
    for (const v of laneViews.values()) disposeLane(v);
  }

  function rebuildLane(n) {
    const v = laneViews.get(n);
    if (v) disposeLane(v);
  }

  return { update, onEvents, onSimEvent, reset, relayout, rebuildAbove, rebuildAll, rebuildLane, celebrate, setWorld(w, si) { world = w; sim = si; restoreK2SunriseLights(); clearPartnerPrints(); }, laneViews, shake, egg, perf, setWeather, yetiLane: () => yetiLaneOf(world),
    throwLungta, summitHug, summitFound, setPanorama, hearts, spawnRing,
    setPartner, triggerChirp, warmup, stats, perfQA, partnerVisible: () => !!(pfx && (pfx.grp.visible || pfx.lantern.visible || pfx.fpMesh.visible || pfx.orbLocal.g.visible || pfx.orbPartner.g.visible)) };
}
