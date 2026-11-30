// Voxel character pipeline (ported from art/voxel/viewer_v2.html).
import * as THREE from '../vendor/three.module.min.js';

const FACE_DEFS = [
      { dir: [1, 0, 0],  corners: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]], shade: 0.96 },
      { dir: [-1, 0, 0], corners: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]], shade: 0.96 },
      { dir: [0, 1, 0],  corners: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]], shade: 1.04 },
      { dir: [0, -1, 0], corners: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]], shade: 0.88 },
      { dir: [0, 0, 1],  corners: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]], shade: 1.00 },
      { dir: [0, 0, -1], corners: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]], shade: 0.98 },
    ];

const _wardrobeCache = new Map();
export async function loadWardrobe(base) {
  if (_wardrobeCache.has(base)) return _wardrobeCache.get(base);
  const p = (async () => {
    const get = async (u, tries = 2) => {
      for (let i = 0; i < tries; i++) {
        try {
          const r = await fetch(base + u);
          if (!r.ok) throw new Error(u + ': HTTP ' + r.status);
          return await r.json();
        } catch (e) { if (i + 1 === tries) throw e; }
      }
    };
    const [body, bodyKasym, outfits] = await Promise.all([get('body.json'), get('body_kasym.json'), get('outfits.json')]);
    const ids = [...new Set([
      ...Object.values(outfits.default),
      ...Object.values(outfits.kasymDefault || {}),
      ...Object.values(outfits.slots).flat(),
      'hair_long',
    ].filter((v) => v && v !== 'none'))];
    const itemsById = new Map();
    // Batch requests in small groups so HTTP/1.1 & mobile connections never drop sockets
    for (let i = 0; i < ids.length; i += 6) {
      await Promise.all(ids.slice(i, i + 6).map(async (id) => {
        try { itemsById.set(id, await get('items/' + id + '.json')); } catch (e) { console.warn(e.message); }
      }));
    }
    return { body, bodyKasym, outfits, itemsById };
  })();
  _wardrobeCache.set(base, p);
  return p;
}

export function compositeOutfit(body, outfits, itemsById, selection) {
    const grid = new Map();
    const applyLayer = (layer) => {
    if (!layer || !layer.voxels) return;
    for (const [x, y, z, colorKey] of layer.voxels) {
      const hex = layer.colors[colorKey] || '#FF00FF';
      grid.set(`${x},${y},${z}`, { x, y, z, hex });
    }
    };

    const applyBackDrapedLayer = (layer) => {
    if (!layer) return;
    const minZByXY = new Map();
    const maxZByXY = new Map();
    const minZByY = new Map();
    for (const { x, y, z } of grid.values()) {
      const key = `${x},${y}`;
      if (!minZByXY.has(key) || z < minZByXY.get(key)) minZByXY.set(key, z);
      if (!maxZByXY.has(key) || z > maxZByXY.get(key)) maxZByXY.set(key, z);
      if (!minZByY.has(y) || z < minZByY.get(y)) minZByY.set(y, z);
    }

    if (layer.voxels) {
      // Preserve multi-voxel Z thickness & smooth vertical drape so long straight hair
      // cascades sleekly behind puffy jacket baffles without stair-stepping into seams
      const layerMaxZByXY = new Map();
      for (const [x, y, defaultZ] of layer.voxels) {
      const key = `${x},${y}`;
      if (!layerMaxZByXY.has(key) || defaultZ > layerMaxZByXY.get(key)) {
        layerMaxZByXY.set(key, defaultZ);
      }
      }
      const rawBaseZ = new Map();
      for (const [x, y, defaultZ] of layer.voxels) {
      const key = `${x},${y}`;
      if (rawBaseZ.has(key)) continue;
      const colMin = minZByXY.get(key);
      let baseZ;
      if (colMin !== undefined) {
        baseZ = colMin - 1;
      } else {
        const leftMin = minZByXY.get(`${x - 1},${y}`);
        const rightMin = minZByXY.get(`${x + 1},${y}`);
        const neighborMin = leftMin !== undefined && rightMin !== undefined
        ? Math.min(leftMin, rightMin)
        : (leftMin !== undefined ? leftMin : rightMin);
        baseZ = neighborMin !== undefined
        ? neighborMin - 1
        : (minZByY.has(y) ? minZByY.get(y) - 1 : defaultZ);
      }
      rawBaseZ.set(key, baseZ);
      }
      for (const [x, y, defaultZ, colorKey] of layer.voxels) {
      const hex = layer.colors[colorKey] || '#FF00FF';
      const key = `${x},${y}`;
      let smoothZ = rawBaseZ.get(key);
      // Smooth across adjacent Y rows so hair doesn't indent into horizontal puffer seams
      for (const dy of [-1, 1]) {
        const nb = rawBaseZ.get(`${x},${y + dy}`);
        if (nb !== undefined && nb < smoothZ) smoothZ = nb;
      }
      const depthOffset = layerMaxZByXY.get(key) - defaultZ;
      const targetZ = smoothZ - depthOffset;
      grid.set(`${x},${y},${targetZ}`, { x, y, z: targetZ, hex });
      }
    }

    // Optional front face-framing strands draped cleanly over shoulders/outerwear
    if (layer.frontVoxels) {
      for (const [x, y, defaultZ, colorKey] of layer.frontVoxels) {
      const hex = layer.colors[colorKey] || '#FF00FF';
      const colMax = maxZByXY.get(`${x},${y}`);
      const targetZ = colMax !== undefined
        ? Math.min(11, Math.max(defaultZ, colMax + 1))
        : defaultZ;
      grid.set(`${x},${y},${targetZ}`, { x, y, z: targetZ, hex });
      }
    }
    };

    for (const slot of outfits.drawOrder) {
    if (slot === 'body') {
      applyLayer(body);
    } else if (slot === 'hair') {
      const itemId = selection.hair || 'hair_long';
      if (itemId && itemId !== 'none') {
      applyBackDrapedLayer(itemsById.get(itemId));
      }
    } else {
      const itemId = selection[slot];
      if (itemId && itemId !== 'none') {
      applyLayer(itemsById.get(itemId));
      }
    }
    }
    return grid;
  }

// Greedy face mesh: exposed faces of the same colour and direction are merged into big quads.
// Looks identical to one-quad-per-voxel-face (flat colour × per-direction shade) at a fraction of
// the triangles. voxelSize scales voxels to world units; model origin = centre of feet.
export function buildVoxelGeometry(voxelGrid, voxelSize = 1) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const { x, y, z } of voxelGrid.values()) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const g = new THREE.BufferGeometry();
  if (minX === Infinity) return g;
  const ox = -(minX + maxX + 1) / 2, oz = -(minZ + maxZ + 1) / 2, oy = -minY;
  const dims = [maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1];
  const [sx, sy] = dims;
  const dense = new Uint16Array(dims[0] * dims[1] * dims[2]);
  const hexes = [null], hexIdx = new Map();
  for (const { x, y, z, hex } of voxelGrid.values()) {
    let ci = hexIdx.get(hex);
    if (ci === undefined) { ci = hexes.length; hexes.push(hex); hexIdx.set(hex, ci); }
    dense[(x - minX) + sx * ((y - minY) + sy * (z - minZ))] = ci;
  }
  const at = (p) => (p[0] < 0 || p[1] < 0 || p[2] < 0 || p[0] >= dims[0] || p[1] >= dims[1] || p[2] >= dims[2]) ? 0 : dense[p[0] + sx * (p[1] + sy * p[2])];
  const base = [minX + ox, minY + oy, minZ + oz];
  const positions = [], normals = [], colors = [], indices = [];
  const c = new THREE.Color();
  const shaded = new Map();
  let v = 0;
  const p = [0, 0, 0], q = [0, 0, 0];
  for (const f of FACE_DEFS) {
    const a = f.dir[0] ? 0 : f.dir[1] ? 1 : 2, u = (a + 1) % 3, w = (a + 2) % 3;
    const du = dims[u], dw = dims[w];
    const mask = new Uint16Array(du * dw);
    for (let k = 0; k < dims[a]; k++) {
      // exposed faces in this slice
      for (let j = 0; j < dw; j++) for (let i = 0; i < du; i++) {
        p[a] = k; p[u] = i; p[w] = j;
        const ci = at(p);
        if (!ci) { mask[i + j * du] = 0; continue; }
        q[0] = p[0] + f.dir[0]; q[1] = p[1] + f.dir[1]; q[2] = p[2] + f.dir[2];
        mask[i + j * du] = at(q) ? 0 : ci;
      }
      // greedy rectangles
      for (let j = 0; j < dw; j++) for (let i = 0; i < du;) {
        const ci = mask[i + j * du];
        if (!ci) { i++; continue; }
        let wi = 1; while (i + wi < du && mask[i + wi + j * du] === ci) wi++;
        let hj = 1;
        grow: while (j + hj < dw) { for (let t = 0; t < wi; t++) if (mask[i + t + (j + hj) * du] !== ci) break grow; hj++; }
        for (let r = 0; r < hj; r++) for (let t = 0; t < wi; t++) mask[i + t + (j + r) * du] = 0;
        const key = ci * 8 + FACE_DEFS.indexOf(f);
        let col = shaded.get(key);
        if (!col) { c.set(hexes[ci]).multiplyScalar(f.shade); col = [c.r, c.g, c.b]; shaded.set(key, col); }
        for (const cr of f.corners) {
          const P = [0, 0, 0];
          P[a] = k + cr[a]; P[u] = i + cr[u] * wi; P[w] = j + cr[w] * hj;
          positions.push((P[0] + base[0]) * voxelSize, (P[1] + base[1]) * voxelSize, (P[2] + base[2]) * voxelSize);
          normals.push(f.dir[0], f.dir[1], f.dir[2]);
          colors.push(col[0], col[1], col[2]);
        }
        indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
        v += 4;
        i += wi;
      }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeBoundingSphere();
  return g;
}

// Build a grid Map from a simple list of [x,y,z,hex] (for props authored in code).
export function gridFromList(list) {
  const m = new Map();
  for (const [x, y, z, hex] of list) m.set(`${x},${y},${z}`, { x, y, z, hex });
  return m;
}
