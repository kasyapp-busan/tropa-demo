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

export async function loadWardrobe(base) {
  const get = async (u) => { const r = await fetch(base + u); if (!r.ok) throw new Error(u + ': HTTP ' + r.status); return r.json(); };
  const [body, outfits] = await Promise.all([get('body.json'), get('outfits.json')]);
  const ids = new Set(Object.values(outfits.default).filter((v) => v && v !== 'none'));
  for (const list of Object.values(outfits.slots)) for (const id of list) if (id && id !== 'none') ids.add(id);
  ids.add('hair_long');
  const itemsById = new Map();
  await Promise.all([...ids].map(async (id) => { try { itemsById.set(id, await get('items/' + id + '.json')); } catch (e) { console.warn(e.message); } }));
  return { body, outfits, itemsById };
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

// Greedy-free face culling mesh. voxelSize scales voxels to world units; model origin = centre of feet.
export function buildVoxelGeometry(voxelGrid, voxelSize = 1) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity;
  for (const { x, y, z } of voxelGrid.values()) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    if (y < minY) minY = y;
  }
  const ox = -(minX + maxX + 1) / 2, oz = -(minZ + maxZ + 1) / 2, oy = -minY;
  const positions = [], normals = [], colors = [], indices = [];
  const c = new THREE.Color();
  let v = 0;
  for (const { x, y, z, hex } of voxelGrid.values()) {
    for (const f of FACE_DEFS) {
      if (voxelGrid.has(`${x + f.dir[0]},${y + f.dir[1]},${z + f.dir[2]}`)) continue;
      c.set(hex).multiplyScalar(f.shade);
      for (const [cx, cy, cz] of f.corners) {
        positions.push((x + cx + ox) * voxelSize, (y + cy + oy) * voxelSize, (z + cz + oz) * voxelSize);
        normals.push(f.dir[0], f.dir[1], f.dir[2]);
        colors.push(c.r, c.g, c.b);
      }
      indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
      v += 4;
    }
  }
  const g = new THREE.BufferGeometry();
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
