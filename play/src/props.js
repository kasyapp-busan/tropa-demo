// Prop & creature models: voxel JSON from assets/props (Gemini) with procedural fallbacks.
import * as THREE from '../vendor/three.module.min.js';
import { buildVoxelGeometry, gridFromList } from './voxel.js';

const material = new THREE.MeshLambertMaterial({ vertexColors: true });
const cache = new Map();   // kind → { geometry, size:[w,h,d] in world units }
let manifest = null;

export const FACES_PLUS_X = new Set(['yak', 'yak_light', 'golden_yak', 'porter', 'sherpa', 'trekker_a', 'trekker_b', 'trekker_c', 'dog', 'lammergeier', 'climber_night']);

export async function loadProps(base) {
  try {
    const r = await fetch(base + 'index.json');
    if (r.ok) manifest = await r.json();
  } catch { manifest = null; }
  const entries = manifest ? (Array.isArray(manifest) ? manifest : manifest.props || Object.entries(manifest).map(([id, v]) => ({ id, ...(typeof v === 'string' ? { file: v } : v) }))) : [];
  await Promise.all(entries.map(async (e) => {
    const id = e.id; const file = e.file || e.filename || `${id}.json`;
    try {
      const r = await fetch(base + file); if (!r.ok) return;
      const j = await r.json();
      const list = j.voxels.map(([x, y, z, k]) => [x, y, z, j.colors[k] || '#FF00FF']);
      const vs = j.voxelSize || 0.0625;
      const grid = gridFromList(list);
      const g = buildVoxelGeometry(grid, vs);
      g.computeBoundingBox();
      const bb = g.boundingBox;
      cache.set(id, { geometry: g, size: [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z], voxels: list, voxelSize: vs });
    } catch (err) { console.warn('prop', id, err.message); }
  }));
}

// ---------- procedural fallbacks (simple but on-palette) ----------
function box(list, x0, y0, z0, w, h, d, hex) {
  for (let x = x0; x < x0 + w; x++) for (let y = y0; y < y0 + h; y++) for (let z = z0; z < z0 + d; z++) list.push([x, y, z, hex]);
}
const FALLBACK = {
  yak(l) { box(l, 0, 5, 0, 22, 9, 10, '#3B2A22'); box(l, 22, 9, 2, 6, 6, 6, '#4E392D'); box(l, 24, 15, 1, 1, 2, 1, '#EDE3D2'); box(l, 24, 15, 8, 1, 2, 1, '#EDE3D2'); for (const [x, z] of [[2, 1], [2, 7], [17, 1], [17, 7]]) box(l, x, 0, z, 3, 5, 2, '#2E211B'); box(l, 6, 14, 1, 10, 4, 8, '#4A78B5'); },
  yak_light(l) { FALLBACK.yak(l); for (const v of l) if (v[3] === '#3B2A22' && (v[0] + v[2]) % 7 < 3) v[3] = '#EFE6DA'; },
  golden_yak(l) {
    FALLBACK.yak(l);
    for (const v of l) {
      if (v[3] === '#3B2A22') v[3] = '#E5B44B';
      else if (v[3] === '#4E392D') v[3] = '#F4D078';
      else if (v[3] === '#2E211B') v[3] = '#9B6B28';
      else if (v[3] === '#4A78B5') v[3] = '#C84664';
    }
    box(l, 9, 18, 3, 4, 5, 4, '#FFF6DC'); // golden tea cargo on back
  },
  crag_snow(l) {
    box(l, 1, 0, 2, 14, 5, 11, '#8C7A5B');
    box(l, 2, 5, 3, 11, 4, 9, '#A6906B');
    box(l, 4, 9, 4, 7, 3, 6, '#C4AE84');
    box(l, 4, 12, 4, 7, 2, 6, '#F7F9FC');
    box(l, 2, 9, 9, 4, 1, 3, '#EEF3FA');
  },
  camp_stove(l) {
    box(l, 4, 0, 4, 8, 3, 8, '#5E667A');
    box(l, 5, 3, 5, 6, 4, 6, '#E87A4A');
    box(l, 6, 7, 6, 4, 3, 4, '#F2C872');
    box(l, 7, 10, 7, 2, 2, 2, '#FFF8DC');
  },
  partner_gift(l) {
    box(l, 3, 0, 3, 10, 8, 10, '#FAF4EC');
    box(l, 7, 0, 2, 2, 9, 12, '#D95B7A');
    box(l, 2, 0, 7, 12, 9, 2, '#D95B7A');
    box(l, 6, 9, 6, 4, 2, 4, '#F2C872');
  },
  summit_flags(l) {
    box(l, 3, 0, 7, 1, 20, 1, '#DDE6F0');
    box(l, 4, 14, 7, 6, 5, 1, '#E87A9E');
    box(l, 11, 0, 7, 1, 20, 1, '#DDE6F0');
    box(l, 12, 14, 7, 6, 5, 1, '#5B8FD0');
  },
  porter(l) { box(l, 3, 0, 3, 4, 8, 3, '#3B4252'); box(l, 2, 8, 2, 6, 7, 5, '#5B4A3E'); box(l, 3, 15, 3, 4, 4, 4, '#E7C7AE'); box(l, -2, 9, 1, 5, 14, 7, '#A58A5E'); box(l, -2, 23, 1, 5, 3, 7, '#4A78B5'); },
  sherpa(l) { box(l, 3, 0, 3, 4, 8, 3, '#7A2338'); box(l, 2, 8, 2, 6, 8, 5, '#C84664'); box(l, 3, 16, 3, 4, 4, 4, '#E7C7AE'); box(l, 3, 20, 3, 4, 1, 4, '#F2C872'); box(l, -1, 9, 3, 3, 6, 4, '#2E3442'); },
  trekker_a(l) { box(l, 3, 0, 3, 4, 7, 3, '#4B5563'); box(l, 2, 7, 2, 6, 7, 5, '#F08A5D'); box(l, 3, 14, 3, 4, 4, 4, '#E7C7AE'); box(l, 3, 18, 3, 4, 2, 4, '#182744'); box(l, -1, 8, 3, 3, 5, 4, '#5E6690'); },
  trekker_b(l) { FALLBACK.trekker_a(l); for (const v of l) if (v[3] === '#F08A5D') v[3] = '#B8D86B'; },
  trekker_c(l) { FALLBACK.trekker_a(l); for (const v of l) if (v[3] === '#F08A5D') v[3] = '#D46A9F'; },
  climber_night(l) { FALLBACK.sherpa(l); for (const v of l) if (v[3] === '#C84664') v[3] = '#5B6FA8'; box(l, 4, 19, 7, 2, 1, 1, '#FFF6C8'); },
  dog(l) { box(l, 0, 4, 1, 12, 6, 6, '#EADBC4'); box(l, 12, 7, 1, 5, 5, 6, '#C99A6B'); for (const [x, z] of [[1, 1], [1, 5], [9, 1], [9, 5]]) box(l, x, 0, z, 2, 4, 2, '#C99A6B'); box(l, -2, 9, 3, 3, 3, 2, '#EADBC4'); },
  lammergeier(l) { box(l, 10, 2, 0, 8, 4, 16, '#3A4256'); box(l, 12, 2, 6, 6, 5, 4, '#C9824E'); box(l, 18, 4, 7, 3, 3, 2, '#EDE3D2'); },
  tent_orange(l) { box(l, 1, 0, 1, 14, 1, 14, '#9C948C'); box(l, 2, 1, 2, 12, 5, 12, '#E8955F'); box(l, 4, 6, 4, 8, 4, 8, '#E8955F'); box(l, 6, 10, 6, 4, 2, 4, '#D9824E'); box(l, 6, 1, 13, 4, 4, 1, '#2E3D67'); },
  tent_yellow(l) { FALLBACK.tent_orange(l); for (const v of l) if (v[3] === '#E8955F' || v[3] === '#D9824E') v[3] = '#E2B94E'; },
  tent_mess(l) { box(l, 1, 0, 1, 30, 1, 14, '#9C948C'); box(l, 2, 1, 2, 28, 7, 12, '#F1ECE3'); box(l, 4, 8, 4, 24, 4, 8, '#F1ECE3'); box(l, 2, 6, 2, 28, 1, 12, '#5B8FD0'); },
  tent_mess_tail() {},
  puja_chorten(l) { box(l, 2, 0, 2, 12, 4, 12, '#B9B2A8'); box(l, 4, 4, 4, 8, 6, 8, '#F4F1EA'); box(l, 6, 10, 6, 4, 4, 4, '#E9C24F'); box(l, 7, 14, 7, 2, 12, 2, '#8C6A4A'); },
  prayer_pole(l) { box(l, 7, 0, 7, 2, 28, 2, '#8C6A4A'); box(l, 6, 26, 6, 4, 3, 4, '#D4574E'); },
  boulder_a(l) { box(l, 2, 0, 2, 12, 8, 11, '#87A1C1'); box(l, 4, 8, 3, 8, 3, 8, '#7487AC'); box(l, 4, 11, 4, 7, 1, 6, '#FFFBF5'); },
  boulder_b(l) { box(l, 1, 0, 3, 14, 6, 9, '#8C8279'); box(l, 3, 6, 4, 9, 3, 7, '#9C948C'); box(l, 4, 9, 5, 6, 1, 4, '#FFFBF5'); },
  boulder_c(l) { box(l, 3, 0, 3, 10, 11, 10, '#5E6690'); box(l, 5, 11, 5, 6, 2, 6, '#FFFBF5'); },
  mani_stone(l) { box(l, 1, 0, 4, 14, 7, 8, '#9C948C'); box(l, 2, 3, 12, 12, 1, 1, '#F4F1EA'); box(l, 2, 5, 12, 12, 1, 1, '#E9C24F'); },
  ice_block_a(l) { box(l, 1, 0, 1, 14, 12, 14, '#BFDCEF'); box(l, 2, 12, 2, 12, 3, 12, '#E3F1FA'); box(l, 6, 2, 15, 2, 9, 1, '#8FBDDF'); },
  ice_block_b(l) { box(l, 2, 0, 3, 12, 9, 10, '#C9E3F4'); box(l, 4, 9, 4, 8, 4, 7, '#E3F1FA'); },
  serac_tall(l) { box(l, 1, 0, 1, 14, 26, 14, '#BFDCEF'); box(l, 3, 26, 3, 10, 8, 10, '#E3F1FA'); box(l, 7, 4, 15, 2, 20, 1, '#5E8FC0'); },
  ladder(l) { for (const z of [1, 12]) box(l, 0, 0, z, 48, 1, 1, '#C9D2DC'); for (let x = 1; x < 48; x += 4) box(l, x, 0, 2, 1, 1, 10, '#9AA7B6'); box(l, 0, 1, 0, 2, 2, 14, '#D4574E'); box(l, 46, 1, 0, 2, 2, 14, '#5B8FD0'); },
  ladder_short(l) { for (const z of [1, 12]) box(l, 0, 0, z, 32, 1, 1, '#C9D2DC'); for (let x = 1; x < 32; x += 4) box(l, x, 0, 2, 1, 1, 10, '#9AA7B6'); },
  ice_floe(l) { box(l, 0, 0, 1, 26, 3, 13, '#E3F1FA'); box(l, 2, 3, 3, 20, 1, 9, '#FFFFFF'); },
  oxygen_stack(l) { for (const [x, z] of [[2, 3], [6, 3], [4, 7], [8, 7]]) box(l, x, 0, z, 3, 8, 3, '#E87A4A'); },
  gear_barrel(l) { box(l, 4, 0, 4, 8, 11, 8, '#4A78B5'); box(l, 4, 11, 4, 8, 1, 8, '#2E3D67'); },
  rope_anchor(l) { box(l, 7, 0, 7, 2, 8, 2, '#C9D2DC'); box(l, 8, 4, 8, 8, 1, 1, '#D4574E'); },
  flag_6650(l) { box(l, 7, 0, 7, 1, 22, 1, '#F4F1EA'); box(l, 8, 15, 7, 6, 6, 1, '#8F263F'); box(l, 8, 21, 7, 6, 1, 1, '#F2C872'); },
  summit_tripod(l) { box(l, 6, 0, 6, 2, 18, 2, '#C9D2DC'); box(l, 2, 8, 7, 12, 2, 1, '#5B8FD0'); box(l, 2, 11, 7, 12, 2, 1, '#E9C24F'); box(l, 2, 14, 7, 12, 2, 1, '#D4574E'); },
  token_flag(l) { const c = ['#5B8FD0', '#F4F1EA', '#D4574E', '#6BA368', '#E9C24F']; for (let i = 0; i < 5; i++) box(l, i, 0, 0, 1, 5, 1, c[i]); },
  tea_thermos(l) { box(l, 2, 0, 2, 4, 6, 4, '#7A2338'); box(l, 2, 6, 2, 4, 1, 4, '#FAF6F0'); },
  // Death Zone oxygen bottle (orange, grey regulator), crampons (steel frame + red straps), a coiled Sherpa rope
  o2_bottle(l) { box(l, 1, 0, 1, 4, 10, 4, '#E87A4A'); box(l, 1, 7, 1, 4, 1, 4, '#FAF6F0'); box(l, 2, 10, 2, 2, 2, 2, '#C9D2DC'); box(l, 0, 12, 2, 4, 1, 2, '#5E6690'); box(l, 4, 11, 2, 2, 2, 2, '#9AA7B6'); },
  crampons(l) { for (const x of [0, 5]) { box(l, x, 1, 0, 3, 1, 8, '#C9D2DC'); for (const z of [0, 3, 6]) { box(l, x, 0, z, 1, 1, 1, '#9AA7B6'); box(l, x + 2, 0, z + 1, 1, 1, 1, '#9AA7B6'); } box(l, x, 2, 2, 3, 1, 1, '#D4574E'); box(l, x, 2, 5, 3, 1, 1, '#D4574E'); box(l, x - 1, 2, 2, 1, 2, 1, '#D4574E'); box(l, x + 3, 2, 5, 1, 2, 1, '#D4574E'); } },
  sherpa_rope(l) { for (let y = 0; y < 4; y++) for (let a = 0; a < 24; a++) { const t = (a / 24) * Math.PI * 2; const x = Math.round(4 + Math.cos(t) * 3.6), z = Math.round(4 + Math.sin(t) * 3.6); l.push([x, y, z, (y + Math.floor(a / 3)) % 2 ? '#F2C872' : '#D4574E']); } box(l, 7, 0, 3, 3, 1, 1, '#D4574E'); box(l, 9, 0, 3, 1, 1, 3, '#C9D2DC'); },
  litter(l) { box(l, 0, 0, 0, 3, 1, 2, '#D46A9F'); box(l, 3, 0, 1, 2, 1, 1, '#9AA7B6'); },
  ice_chunk(l) { box(l, 0, 0, 1, 12, 9, 11, '#C9E3F4'); box(l, 2, 9, 3, 8, 3, 7, '#E3F1FA'); },
  rock_chunk(l) { box(l, 0, 0, 1, 11, 9, 11, '#8C8279'); box(l, 2, 9, 3, 7, 2, 7, '#9C948C'); },
  snowball(l) { box(l, 2, 1, 2, 10, 10, 10, '#F5F9FD'); box(l, 1, 3, 3, 12, 6, 8, '#FFFFFF'); box(l, 3, 3, 1, 8, 6, 12, '#E2EEF8'); box(l, 3, 0, 3, 8, 12, 8, '#D2E4F4'); },
  slate_boulder(l) { box(l, 1, 0, 2, 14, 9, 11, '#444B5F'); box(l, 3, 9, 3, 9, 4, 8, '#555E75'); box(l, 4, 13, 4, 6, 1, 5, '#E8EEF5'); },
  chute_boulder(l) { box(l, 1, 1, 1, 13, 10, 13, '#3B4254'); box(l, 3, 11, 3, 9, 4, 9, '#535D74'); box(l, 2, 4, 0, 10, 5, 2, '#6A758F'); box(l, 4, 15, 4, 5, 1, 5, '#E3EDF7'); },
  bivouac_tent(l) { box(l, 2, 0, 2, 12, 1, 12, '#6A7182'); box(l, 3, 1, 3, 10, 5, 10, '#C84664'); box(l, 5, 6, 4, 6, 3, 8, '#E0607E'); box(l, 6, 1, 12, 4, 4, 1, '#1E2A45'); },
  ice_axe_pickup(l) { box(l, 6, 0, 6, 2, 11, 2, '#7A2338'); box(l, 6, 10, 6, 2, 2, 2, '#C9D2DC'); box(l, 2, 11, 6, 10, 2, 2, '#DDE6F0'); box(l, 1, 10, 6, 2, 2, 2, '#9AA7B6'); box(l, 11, 12, 6, 2, 1, 2, '#F2C872'); },
  // Tasteful, non-scary high-altitude landmark: snow-dusted climber resting against a rock shelf (nod to Green Boots)
  resting_climber(l) {
    box(l, 0, 0, 2, 14, 7, 10, '#647190'); box(l, 2, 7, 3, 10, 3, 7, '#E8EFF7'); // rock shelf + snow drift
    box(l, 3, 1, 8, 7, 4, 5, '#D4574E'); box(l, 4, 5, 9, 5, 1, 3, '#F4F8FC'); // bright red-orange parka dusted in snow
    box(l, 2, 2, 9, 3, 3, 3, '#3B4254'); // hood tucked quietly
    box(l, 10, 1, 9, 4, 2, 2, '#6BA368'); box(l, 10, 1, 11, 4, 2, 2, '#6BA368'); // iconic green boots
  },
  memorial_cairn(l) {
    box(l, 3, 0, 3, 10, 3, 10, '#6E7587'); box(l, 4, 3, 4, 8, 3, 8, '#858D9E');
    box(l, 5, 6, 5, 6, 3, 6, '#5A6173'); box(l, 6, 9, 6, 4, 2, 4, '#E8EFF7');
    box(l, 6, 4, 12, 4, 2, 1, '#E9C24F'); // small brass memorial plaque
    box(l, 7, 11, 7, 1, 8, 1, '#8C6A4A'); box(l, 8, 16, 7, 4, 2, 1, '#5B8FD0'); // prayer flag
  },
  // K2 breakable Frozen Supply Crate & shimmering off-line Frozen Cache dare
  frozen_crate(l) {
    box(l, 2, 0, 2, 12, 10, 12, '#A67A4B'); // timber crate body
    box(l, 2, 0, 2, 12, 2, 12, '#5E6B82');  // lower steel frame
    box(l, 2, 8, 2, 12, 2, 12, '#5E6B82');  // upper steel frame
    box(l, 7, 2, 1, 2, 6, 14, '#7A8BA3');   // center iron strap
    box(l, 1, 2, 7, 14, 6, 2, '#7A8BA3');
    box(l, 3, 10, 3, 10, 2, 10, '#C9E8FA'); // frost crust cap
    box(l, 5, 12, 5, 6, 1, 6, '#EEF8FF');
    box(l, 6, 5, 13, 4, 2, 1, '#F2C872');   // brass clasp
  },
  ice_crate(l) {
    box(l, 2, 0, 2, 12, 10, 12, '#5BA8D6'); // crystalline glacier chest
    box(l, 3, 1, 3, 10, 8, 10, '#8FD4F4');
    box(l, 2, 0, 2, 12, 2, 12, '#3B6E9C');  // dark ice trim
    box(l, 2, 8, 2, 12, 2, 12, '#F2C872');  // golden rim
    box(l, 6, 4, 13, 4, 4, 1, '#FFF3B8');   // gleaming clasp
    box(l, 3, 10, 3, 10, 2, 10, '#E3F5FF'); // faceted snow/ice top
    box(l, 5, 12, 5, 6, 2, 6, '#FFFFFF');
  },
  // K2 3D Meso-Weenie Chapter Landmarks (placed off playable columns -4..4)
  k2_baltoro_arch(l) {
    box(l, 2, 0, 2, 12, 8, 12, '#7C828E');  // moraine cairn base
    box(l, 3, 8, 3, 10, 9, 10, '#9197A3');
    box(l, 4, 17, 4, 8, 7, 8, '#6B7280');
    box(l, 5, 24, 5, 6, 2, 6, '#F2F6FB');   // snow cap
    box(l, 7, 26, 7, 2, 12, 2, '#8C6A4A');  // prayer pole spire
    box(l, 9, 34, 7, 5, 3, 1, '#5B8FD0');   // fluttering prayer pennants
    box(l, 9, 30, 7, 5, 3, 1, '#D4574E');
    box(l, 9, 26, 7, 4, 2, 1, '#E9C24F');
  },
  k2_chimney_slab(l) {
    box(l, 1, 0, 1, 12, 18, 14, '#4B5468'); // lower granite cliff slab
    box(l, 2, 18, 2, 10, 14, 12, '#5D677E');
    box(l, 3, 32, 3, 8, 10, 10, '#3D4559');
    box(l, 2, 17, 12, 9, 2, 3, '#EBF3FA');  // snow ledges
    box(l, 3, 42, 3, 8, 2, 10, '#F5F9FD');
    box(l, 12, 4, 7, 1, 34, 1, '#D4574E');  // fixed climbing rope along slab face
    box(l, 11, 14, 6, 2, 2, 3, '#C9D2DC');  // steel piton anchors
    box(l, 11, 28, 6, 2, 2, 3, '#C9D2DC');
  },
  k2_basalt_spire(l) {
    box(l, 1, 0, 1, 14, 14, 14, '#262C3D'); // dark obsidian-basalt base
    box(l, 2, 14, 2, 12, 12, 12, '#343C52');
    box(l, 4, 26, 3, 8, 12, 9, '#222838');
    box(l, 6, 38, 5, 5, 10, 6, '#3C455E');  // razor pinnacle
    box(l, 6, 48, 5, 4, 2, 5, '#EBF3FA');
    box(l, 3, 12, 13, 4, 14, 1, '#DCE8F5'); // wind-carved snow streak
    box(l, 9, 24, 11, 3, 12, 1, '#EEF5FC');
  },
  k2_serac_wall(l) {
    box(l, 1, 0, 1, 14, 16, 14, '#5A9FD4'); // deep turquoise glacier wall
    box(l, 2, 16, 2, 12, 14, 12, '#7FC0EA');
    box(l, 3, 30, 3, 10, 10, 10, '#B5DCF5');
    box(l, 4, 40, 4, 8, 4, 8, '#F2FAFF');   // sunlit snow cornice top
    box(l, 12, 6, 3, 4, 18, 4, '#9AD0F0');  // faceted ice pillar
    box(l, 12, 24, 3, 4, 2, 4, '#FFFFFF');
  },
  k2_bottleneck_arch(l) {
    box(l, 0, 0, 1, 12, 24, 14, '#4789C2'); // towering glacier column
    box(l, 1, 24, 2, 14, 14, 12, '#6EB4E4');
    box(l, 2, 38, 2, 20, 10, 12, '#9AD1F2'); // dramatic overhanging turquoise ice brow
    box(l, 4, 48, 3, 18, 3, 10, '#EAF6FF');
    // Hanging icicle fangs under the overhang
    box(l, 16, 32, 4, 2, 6, 2, '#D7F0FF');
    box(l, 20, 30, 8, 2, 8, 2, '#E8F7FF');
    box(l, 14, 34, 10, 2, 4, 2, '#C7E7FA');
  },
  k2_summit_beacon(l) {
    box(l, 2, 0, 2, 12, 6, 12, '#5E687E');  // summit stone cairn
    box(l, 4, 6, 4, 8, 6, 8, '#7A859C');
    box(l, 5, 12, 5, 6, 2, 6, '#FFFFFF');
    box(l, 6, 14, 6, 2, 22, 2, '#E6EDF5');  // main beacon mast
    box(l, 8, 29, 6, 7, 4, 1, '#F2C872');   // golden sunrise pennant
    box(l, 8, 24, 6, 6, 3, 1, '#E87A9E');
    box(l, 8, 20, 6, 6, 3, 1, '#5B8FD0');
    box(l, 5, 36, 5, 4, 3, 4, '#FFE699');   // gleaming brass crown
  },
};

export function getPropGeometry(kind) {
  if (cache.has(kind)) return cache.get(kind);
  const fn = FALLBACK[kind];
  const list = [];
  if (fn) fn(list); else box(list, 2, 0, 2, 12, 12, 12, '#FF00FF');
  if (!list.length) { cache.set(kind, null); return null; }
  const g = buildVoxelGeometry(gridFromList(list), 0.0625);
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const entry = { geometry: g, size: [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z], voxels: list, voxelSize: 0.0625 };
  cache.set(kind, entry);
  return entry;
}

export function getPropVoxels(kind) {
  const e = getPropGeometry(kind);
  return e ? { voxels: e.voxels || [], voxelSize: e.voxelSize || 0.0625 } : null;
}

// Build every procedural prop up front (at load) so the first encounter on the trail never stalls a hop.
export function prewarmProps() { for (const k of Object.keys(FALLBACK)) getPropGeometry(k); }

export function makePropMesh(kind) {
  const e = getPropGeometry(kind);
  if (!e) return null;
  const m = new THREE.Mesh(e.geometry, material);
  m.castShadow = true;
  m.receiveShadow = false;
  m.userData.size = e.size;
  m.userData.shared = true; // geometry is cached; never dispose per lane
  return m;
}

export const propMaterial = material;
