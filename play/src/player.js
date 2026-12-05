// Playable characters: Arailym, Kasym, Sherpa (full human voxel rig) and Yak / Camp Dog (fitted animal voxel wardrobe).
import * as THREE from '../vendor/three.module.min.js';
import { loadWardrobe, compositeOutfit, buildVoxelGeometry, gridFromList } from './voxel.js';
import { makePropMesh, getPropVoxels } from './props.js';

export const PLAYER_VOXEL = 0.03; // 22 voxels wide → 0.66 cell; 42 tall → 1.26 cells
export const isHumanChar = (c) => c === 'arailym' || c === 'kasym' || c === 'sherpa';

const SHERPA_DEFAULT = {
  outer: 'downsuit_red', pants: 'shell_black', shoes: 'boots_8000',
  ears: 'none', head: 'beanie_pompom', neck: 'none', eyes: 'glasses_glacier',
  hands: 'none', jewelry: 'none', hair: 'none', bag: 'ice_axe',
};
const ANIMAL_DEFAULT = {
  outer: 'none', pants: 'none', shoes: 'none',
  ears: 'none', head: 'none', neck: 'none', eyes: 'none',
  hands: 'none', jewelry: 'none', hair: 'none', bag: 'none',
};

export function defaultOutfitFor(character, outfits) {
  if (character === 'kasym') return { ...(outfits?.kasymDefault || outfits?.default || {}) };
  if (character === 'sherpa') return { ...SHERPA_DEFAULT };
  if (character === 'yak' || character === 'dog') return { ...ANIMAL_DEFAULT };
  return { ...(outfits?.default || {}) };
}

// Build a warm sun-kissed Sherpa human body from bodyKasym so every human clothing item fits natively
let _sherpaBodyCache = null;
export function sherpaBodyFor(wardrobe) {
  if (_sherpaBodyCache) return _sherpaBodyCache;
  const src = wardrobe?.bodyKasym || wardrobe?.body;
  if (!src) return null;
  const skinRe = new Map([
    ['#F0D2BC', '#CFA07E'], ['#DDBBA1', '#BA8B69'], ['#E0BCA4', '#BE8D6B'],
    ['#E7B9A5', '#C69172'], ['#ECC7B5', '#CA997A'], ['#F5D7C3', '#D4A583'],
  ]);
  const colors = {};
  for (const [k, v] of Object.entries(src.colors || {})) {
    const up = String(v).toUpperCase();
    colors[k] = skinRe.get(up) || v;
  }
  // his own face, not Kasym's: the fringe goes (bare sun-tanned forehead under the beanie), brows go lighter
  const HAIR = new Set(['hair', 'hairHi', 'hairCurl', 'hairPart']);
  const voxels = (src.voxels || []).map((v) => (HAIR.has(v[3]) && v[2] >= 9 && v[1] <= 41 ? [v[0], v[1], v[2], 'skin'] : v));
  colors.brow = '#3A2A22'; colors.browSoft = '#6A5040';
  _sherpaBodyCache = { ...src, colors, voxels };
  return _sherpaBodyCache;
}

// Extract the two most prominent non-black/non-skin palette colors from a wardrobe item JSON
function itemPalette(itemsById, id, fallA = '#C84664', fallB = '#F2C872') {
  const it = itemsById?.get(id);
  if (!it?.voxels?.length || !it.colors) return [fallA, fallB];
  const counts = new Map();
  for (const [, , , ck] of it.voxels) {
    const hex = it.colors[ck];
    if (!hex) continue;
    counts.set(hex, (counts.get(hex) || 0) + 1);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([h]) => h);
  return [sorted[0] || fallA, sorted[1] || sorted[0] || fallB, vividOf(sorted) || sorted[1] || fallB];
}
// Most saturated colour in a list (e.g. the orange lens of mostly-black goggles)
function vividOf(hexes) {
  let best = null, bestS = 0.18;
  for (const h of hexes) {
    const n = parseInt(String(h).slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const s = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    if (s > bestS) { bestS = s; best = h; }
  }
  return best;
}

// Which wardrobe pieces each animal can wear. Humans wear everything; a slot missing here is hidden
// for that animal; `true` means every item in the slot fits; a Set lists the items that fit.
const WARM_TOPS = new Set(['puffer_sky', 'puffer_black', 'fleece_cream', 'downsuit_red', 'parka_yellow', 'sweatshirt_brown', 'sweatshirt_grey', 'eco_parka']);
const ANIMAL_FIT = {
  dog: {
    outer: WARM_TOPS, shoes: new Set(['boots_chestnut', 'boots_8000', 'trek_boots']),
    head: true, eyes: true, ears: true, neck: true, jewelry: true, bag: true,
  },
  yak: { outer: WARM_TOPS, head: true, eyes: true, ears: true, neck: true, jewelry: true, bag: true },
};
export function fitsCharacter(charId, slot, id) {
  if (!id || id === 'none' || isHumanChar(charId)) return true;
  const f = ANIMAL_FIT[charId]?.[slot];
  return f === true || (f instanceof Set && f.has(id));
}

// Composite fitted voxel clothes & accessories onto Yak (22×16×11, faces +X) or Dog (14×12×7, faces +X)
export function dressAnimalGrid(charId, selection, itemsById) {
  const raw = getPropVoxels(charId);
  if (!raw?.voxels?.length) return null;
  const grid = gridFromList(raw.voxels);
  const put = (x, y, z, hex) => grid.set(`${x},${y},${z}`, { x, y, z, hex });
  const box = (x0, y0, z0, w, h, d, hex) => {
    for (let x = x0; x < x0 + w; x++)
      for (let y = y0; y < y0 + h; y++)
        for (let z = z0; z < z0 + d; z++) put(x, y, z, hex);
  };
  const sel = {};
  for (const [slot, id] of Object.entries(selection || {})) if (fitsCharacter(charId, slot, id)) sel[slot] = id;
  const isYak = charId === 'yak';

  if (isYak) {
    // Outer: quilted saddle blanket hanging on both flanks below the built-in duffels
    if (sel.outer && sel.outer !== 'none') {
      const [c1, c2] = itemPalette(itemsById, sel.outer, '#C84664', '#F2C872');
      for (let x = 3; x <= 13; x++) {
        for (let y = 6; y <= 8; y++) {
          const col = (y === 6 || x === 3 || x === 13) ? c2 : c1;
          put(x, y, 1, col); put(x, y, 9, col);
        }
      }
    }
    // Neck: striped scarf or teal buff wrapped around the yak's neck + trailing ends
    if (sel.neck && sel.neck !== 'none') {
      const [c1, c2] = itemPalette(itemsById, sel.neck, '#D4574E', '#FAF6F0');
      for (let y = 6; y <= 11; y++) {
        for (let z = 2; z <= 8; z++) {
          if (y === 6 || y === 11 || z === 2 || z === 8) put(16, y, z, (y + z) % 2 ? c1 : c2);
        }
      }
      box(15, 4, 8, 2, 4, 2, c1);
      box(15, 3, 8, 2, 1, 2, c2);
    }
    // Head: beanie / pompom / headlamp / floral bandana tucked snugly between the horns
    if (sel.head && sel.head !== 'none') {
      const [c1, c2] = itemPalette(itemsById, sel.head, '#D4574E', '#F2C872');
      box(17, 12, 3, 4, 2, 5, c1);
      box(18, 14, 4, 2, 1, 3, c1);
      if (sel.head === 'beanie_pompom') box(18, 15, 5, 2, 2, 2, c2);
      else if (sel.head === 'beanie_headlamp') {
        box(20, 12, 4, 2, 2, 3, '#2E3442');
        box(21, 12, 5, 1, 2, 1, '#FFF6C8');
      } else {
        box(17, 12, 3, 4, 1, 5, c2);
      }
    }
    // Eyes: ski goggles or glacier glasses across the yak's brow
    if (sel.eyes && sel.eyes !== 'none') {
      const [frame, , lens] = itemPalette(itemsById, sel.eyes, '#1E2A45', '#1E2A45');
      box(20, 10, 2, 2, 2, 7, frame);
      box(21, 10, 3, 1, 2, 2, lens);
      box(21, 10, 6, 1, 2, 2, lens);
    }
    // Ears: fluffy earmuffs / earband beside the horns
    if (sel.ears && sel.ears !== 'none') {
      const [c1, c2] = itemPalette(itemsById, sel.ears, '#F2A7C0', '#E58FAE');
      box(18, 13, 2, 1, 1, 7, c2);
      box(17, 9, 0, 2, 3, 2, c1);
      box(17, 9, 9, 2, 3, 2, c1);
    }
    // Jewelry: gleaming silver/gold alpine yak bell hanging at the throat
    if (sel.jewelry && sel.jewelry !== 'none') {
      const [c1] = itemPalette(itemsById, sel.jewelry, '#DDE6F0', '#F2C872');
      box(17, 4, 4, 2, 2, 3, c1);
      put(18, 3, 5, '#F2C872');
    }
    // Bag: expedition saddle packs, ice axe, or flowers strapped onto the saddle
    if (sel.bag && sel.bag !== 'none') {
      if (sel.bag === 'ice_axe') {
        box(7, 15, 1, 6, 1, 1, '#7A2338');
        box(12, 14, 0, 2, 3, 2, '#DDE6F0');
        box(12, 16, 0, 1, 1, 2, '#F2C872');
      } else if (sel.bag === 'bouquet_flowers') {
        box(8, 15, 1, 3, 2, 2, '#6BA368');
        put(8, 17, 1, '#E87A9E'); put(9, 17, 2, '#F2C872'); put(10, 17, 1, '#FFFFFF');
      } else {
        // Extra pack strapped on top, between the built-in duffels
        const [c1, c2] = itemPalette(itemsById, sel.bag, '#5B4A3E', '#F2C872');
        box(6, 14, 3, 5, 3, 5, c1); box(7, 17, 4, 3, 1, 3, c2);
      }
    }
  } else {
    // Camp Dog (14×12×7, faces +X). Legs are 2×2 columns, y 0–2: [x, z] of each leg's corner.
    const DOG_LEGS = [[2, 1], [9, 1], [3, 4], [8, 4]];
    // Outer: dog coat over the torso with a light hem and collar edge
    if (sel.outer && sel.outer !== 'none') {
      const [c1, c2] = itemPalette(itemsById, sel.outer, '#5B8FD0', '#FAF6F0');
      for (let x = 3; x <= 7; x++) {
        for (let z = 1; z <= 5; z++) put(x, 8, z, x === 7 ? c2 : c1);
        for (let y = 4; y <= 7; y++) {
          const col = (y === 4 || x === 7) ? c2 : c1;
          put(x, y, 0, col); put(x, y, 6, col);
        }
      }
    }
    // Shoes: snow booties on each paw (toe pokes forward), lighter cuff on top
    if (sel.shoes && sel.shoes !== 'none') {
      const [c1, c2] = itemPalette(itemsById, sel.shoes, '#8C5E3C', '#FAF6F0');
      for (const [lx, lz] of DOG_LEGS) {
        box(lx, 0, lz, 2, 1, 2, c1);
        box(lx + 2, 0, lz, 1, 1, 2, c1);
        box(lx, 1, lz, 2, 1, 2, c2);
      }
    }
    if (sel.neck && sel.neck !== 'none') {
      const [c1, c2] = itemPalette(itemsById, sel.neck, '#D4574E', '#FAF6F0');
      for (let y = 5; y <= 8; y++) {
        put(9, y, 0, y % 2 ? c1 : c2); put(9, y, 6, y % 2 ? c1 : c2);
      }
      box(9, 4, 1, 2, 2, 5, c1);
      box(8, 3, 5, 2, 2, 2, c2);
    }
    if (sel.head && sel.head !== 'none') {
      const [c1, c2] = itemPalette(itemsById, sel.head, '#D4574E', '#F2C872');
      box(9, 10, 1, 4, 2, 5, c1);
      box(10, 12, 2, 2, 1, 3, c1);
      if (sel.head === 'beanie_pompom') box(10, 13, 3, 2, 1, 1, c2);
      else if (sel.head === 'beanie_headlamp') {
        box(12, 10, 2, 2, 2, 3, '#2E3442');
        box(13, 10, 3, 1, 2, 1, '#FFF6C8');
      } else {
        box(9, 10, 1, 4, 1, 5, c2);
      }
    }
    // Eyes: goggles over the eyes (which sit on the sides of the head) with a strap round the back
    if (sel.eyes && sel.eyes !== 'none') {
      const [frame, , lens] = itemPalette(itemsById, sel.eyes, '#1E2A45', '#1E2A45');
      box(13, 9, 1, 1, 1, 5, frame);
      box(13, 9, 1, 1, 1, 2, lens); box(13, 9, 4, 1, 1, 2, lens);
      for (const z of [0, 6]) { put(12, 9, z, lens); put(13, 9, z, frame); box(10, 10, z, 3, 1, 1, frame); }
    }
    if (sel.ears && sel.ears !== 'none') {
      const [c1, c2] = itemPalette(itemsById, sel.ears, '#F2A7C0', '#E58FAE');
      box(10, 11, 0, 1, 1, 7, c2);
      box(9, 8, -1, 2, 2, 2, c1);
      box(9, 8, 6, 2, 2, 2, c1);
    }
    if (sel.jewelry && sel.jewelry !== 'none') {
      const [c1] = itemPalette(itemsById, sel.jewelry, '#DDE6F0', '#F2C872');
      box(10, 4, 3, 2, 2, 1, c1);
      put(11, 3, 3, '#F2C872');
    }
    if (sel.bag && sel.bag !== 'none') {
      if (sel.bag === 'ice_axe') {
        box(5, 9, 1, 4, 1, 1, '#7A2338');
        box(8, 8, 0, 2, 3, 2, '#DDE6F0');
      } else if (sel.bag === 'bouquet_flowers') {
        box(6, 9, 2, 2, 1, 2, '#6BA368');
        put(6, 10, 2, '#E87A9E'); put(7, 10, 3, '#F2C872');
      } else {
        const [c1, c2] = itemPalette(itemsById, sel.bag, '#5B4A3E', '#F2C872');
        box(5, 6, -1, 3, 3, 2, c1); put(6, 7, -1, c2);
        box(5, 6, 6, 3, 3, 2, c1); put(6, 7, 7, c2);
      }
    }
  }
  return { grid, voxelSize: raw.voxelSize };
}

export async function createPlayer(assetBase, outfit = null) {
  const wardrobe = await loadWardrobe(assetBase);
  let userOutfit = outfit ? { ...outfit } : null;
  const selection = { ...wardrobe.outfits.default, ...(outfit || {}) };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });

  const root = new THREE.Group();     // logical position on the grid
  const body = new THREE.Group();     // squash/stretch + hop offset
  root.add(body);
  let mesh = null, character = 'arailym', meshOwned = false;

  function activeOutfit() {
    const base = defaultOutfitFor(character, wardrobe.outfits);
    const merged = { ...base, ...(userOutfit || {}) };
    if (character === 'arailym') merged.hair = 'hair_long';
    else merged.hair = 'none';
    return merged;
  }

  function clear() { if (mesh) { body.remove(mesh); if (meshOwned) mesh.geometry.dispose(); mesh = null; meshOwned = false; } }
  function rebuild() {
    clear();
    const merged = activeOutfit();
    Object.assign(selection, merged);
    if (isHumanChar(character)) {
      const baseBody = character === 'sherpa'
        ? sherpaBodyFor(wardrobe)
        : (character === 'kasym' && wardrobe.bodyKasym ? wardrobe.bodyKasym : wardrobe.body);
      const grid = compositeOutfit(baseBody, wardrobe.outfits, wardrobe.itemsById, merged);
      mesh = new THREE.Mesh(buildVoxelGeometry(grid, PLAYER_VOXEL), material);
      mesh.castShadow = true;
      meshOwned = true;
      body.add(mesh);
      return grid.size;
    }
    const dressed = dressAnimalGrid(character, merged, wardrobe.itemsById);
    if (dressed) {
      const geo = buildVoxelGeometry(dressed.grid, dressed.voxelSize);
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const len = bb ? (bb.max.x - bb.min.x) : 1;
      mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = true;
      mesh.rotation.y = -Math.PI / 2;
      if (len > 1.1) { const sc = 1.05 / len; mesh.scale.setScalar(sc); mesh.userData.baseScaleY = sc; }
      meshOwned = true;
      body.add(mesh);
      return dressed.grid.size;
    }
    mesh = makePropMesh(character);
    if (mesh) {
      mesh.rotation.y = -Math.PI / 2;
      const len = mesh.userData.size?.[0] || 1;
      if (len > 1.1) mesh.scale.setScalar(1.05 / len);
      body.add(mesh);
    }
    return 0;
  }
  const voxelCount = rebuild();
  root.rotation.y = Math.PI; // forward (−z) = we see her/his back

  const state = { t: 0 };
  function update(dt) {
    state.t += dt;
    const b = Math.sin(state.t * 2.4) * 0.012; // idle breathing
    if (mesh) mesh.scale.y = (mesh.userData.baseScaleY || mesh.scale.x) * (1 + b);
  }

  return {
    root, body, update, selection, voxelCount, wardrobe,
    setOutfit(partial) { userOutfit = partial ? { ...partial } : null; return rebuild(); },
    setCharacter(id) { character = id || 'arailym'; return rebuild(); },
    get character() { return character; },
  };
}
