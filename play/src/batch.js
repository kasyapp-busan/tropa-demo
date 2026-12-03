// Static batching: merge many voxel props + small detail boxes of one lane into ONE mesh (1 draw call).
import * as THREE from '../vendor/three.module.min.js';

const material = new THREE.MeshLambertMaterial({ vertexColors: true });
const _m = new THREE.Matrix4(), _c = new THREE.Color();
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const BOX_FACES = [
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], 0.96], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], 0.96],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], 1.04], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 0.88],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], 1.0], [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], 0.98],
];

// Scratch buffers shared by all batches (lanes are built one at a time), so a hop allocates almost nothing.
let cap = 16384, pos = new Float32Array(cap * 3), nor = new Float32Array(cap * 3), col = new Float32Array(cap * 3);
let icap = 24576, idx = new Uint32Array(icap);

export function createBatch() {
  // growable typed arrays (no per-vertex objects or Array.push: this runs on every hop)
  let v = 0, ni = 0;
  function ensure(nv, nidx) {
    if (v + nv > cap) { while (v + nv > cap) cap *= 2; const g = (a) => { const b = new Float32Array(cap * 3); b.set(a.subarray(0, v * 3)); return b; }; pos = g(pos); nor = g(nor); col = g(col); }
    if (ni + nidx > icap) { while (ni + nidx > icap) icap *= 2; const b = new Uint32Array(icap); b.set(idx.subarray(0, ni)); idx = b; }
  }
  return {
    // append an indexed geometry (position/normal/color) transformed by matrix (rotation + uniform scale)
    addGeometry(geo, matrix) {
      const P = geo.attributes.position.array, N = geo.attributes.normal.array, C = geo.attributes.color.array, I = geo.index ? geo.index.array : null;
      const count = geo.attributes.position.count, icount = I ? I.length : count;
      ensure(count, icount);
      const e = matrix.elements;
      const sc = Math.hypot(e[0], e[1], e[2]) || 1;
      const o = v * 3;
      for (let i = 0, j = o; i < count * 3; i += 3, j += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2];
        pos[j] = e[0] * x + e[4] * y + e[8] * z + e[12];
        pos[j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        pos[j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const nx = N[i], ny = N[i + 1], nz = N[i + 2];
        nor[j] = (e[0] * nx + e[4] * ny + e[8] * nz) / sc;
        nor[j + 1] = (e[1] * nx + e[5] * ny + e[9] * nz) / sc;
        nor[j + 2] = (e[2] * nx + e[6] * ny + e[10] * nz) / sc;
      }
      col.set(C.subarray(0, count * 3), o);
      if (I) for (let i = 0; i < icount; i++) idx[ni + i] = I[i] + v; else for (let i = 0; i < count; i++) idx[ni + i] = i + v;
      ni += icount; v += count;
    },
    // axis-aligned coloured box (x,y,z = min corner)
    addBox(x, y, z, w, h, d, hex, shadeTop = true) {
      _c.set(hex);
      ensure(24, 36);
      for (const [dir, corners, shade] of BOX_FACES) {
        const s = shadeTop ? shade : 1;
        for (const [cx, cy, cz] of corners) {
          const j = v * 3;
          pos[j] = x + cx * w; pos[j + 1] = y + cy * h; pos[j + 2] = z + cz * d;
          nor[j] = dir[0]; nor[j + 1] = dir[1]; nor[j + 2] = dir[2];
          col[j] = _c.r * s; col[j + 1] = _c.g * s; col[j + 2] = _c.b * s;
          v++;
        }
        idx[ni++] = v - 4; idx[ni++] = v - 3; idx[ni++] = v - 2; idx[ni++] = v - 4; idx[ni++] = v - 2; idx[ni++] = v - 1;
      }
    },
    build() {
      if (!v) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, v * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(0, v * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(col.slice(0, v * 3), 3));
      g.setIndex(new THREE.BufferAttribute(v > 65535 ? idx.slice(0, ni) : new Uint16Array(idx.subarray(0, ni)), 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = true; mesh.receiveShadow = false;
      return mesh;
    },
  };
}

export function placeMatrix(x, y, z, rotY = 0, scale = 1) {
  return _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, rotY), _s.set(scale, scale, scale));
}
