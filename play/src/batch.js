// Static batching: merge many voxel props + small detail boxes of one lane into ONE mesh (1 draw call).
import * as THREE from '../vendor/three.module.min.js';

const material = new THREE.MeshLambertMaterial({ vertexColors: true });
const _m = new THREE.Matrix4(), _c = new THREE.Color();
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
// Unit box faces as flat tables (no per-box iterators/destructuring): normal xyz, 4 corners xyz, shade.
const FACE_N = new Float32Array([1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1]);
const FACE_C = new Uint8Array([
  1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, /* +x */ 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, /* −x */
  0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0, /* +y */ 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, /* −y */
  0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, /* +z */ 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, /* −z */
]);
const FACE_SHADE = [0.96, 0.96, 1.04, 0.88, 1.0, 0.98]; // doubles (not Float32Array) so colours match the old builder bit-for-bit

// Scratch buffers shared by all batches (lanes are built one at a time). They grow once (doubling) and are
// reused for every lane, so building a lane creates no intermediate JS arrays — only the final typed copies
// the geometry owns. A batch must be built before the next createBatch() starts writing.
let cap = 16384, pos = new Float32Array(cap * 3), nor = new Float32Array(cap * 3), col = new Float32Array(cap * 3);
let icap = 24576, idx = new Uint32Array(icap);
export const batchStats = { builds: 0, verts: 0, maxVerts: 0, grows: 0 };

// Once a static lane mesh is on the GPU, the CPU copies are never read again (no raycasts on lane meshes;
// bounds are computed before upload), so let them be garbage-collected: keeps the JS heap flat.
function dropArrayAfterUpload() { this.array = null; }

export function createBatch() {
  let v = 0, ni = 0;
  function ensure(nv, nidx) {
    if (v + nv > cap) { while (v + nv > cap) cap *= 2; batchStats.grows++; const g = (a) => { const b = new Float32Array(cap * 3); b.set(a.subarray(0, v * 3)); return b; }; pos = g(pos); nor = g(nor); col = g(col); }
    if (ni + nidx > icap) { while (ni + nidx > icap) icap *= 2; batchStats.grows++; const b = new Uint32Array(icap); b.set(idx.subarray(0, ni)); idx = b; }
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
      const r = _c.r, g = _c.g, b = _c.b;
      for (let f = 0; f < 6; f++) {
        const s = shadeTop ? FACE_SHADE[f] : 1;
        const n0 = FACE_N[f * 3], n1 = FACE_N[f * 3 + 1], n2 = FACE_N[f * 3 + 2];
        for (let k = 0; k < 4; k++) {
          const ci = f * 12 + k * 3, j = v * 3;
          pos[j] = x + FACE_C[ci] * w; pos[j + 1] = y + FACE_C[ci + 1] * h; pos[j + 2] = z + FACE_C[ci + 2] * d;
          nor[j] = n0; nor[j + 1] = n1; nor[j + 2] = n2;
          col[j] = r * s; col[j + 1] = g * s; col[j + 2] = b * s;
          v++;
        }
        idx[ni++] = v - 4; idx[ni++] = v - 3; idx[ni++] = v - 2; idx[ni++] = v - 4; idx[ni++] = v - 2; idx[ni++] = v - 1;
      }
    },
    get vertexCount() { return v; },
    // keepArrays: shared geometries that are re-used or read later keep their CPU copies
    build({ keepArrays = false } = {}) {
      if (!v) return null;
      const g = new THREE.BufferGeometry();
      const pa = new THREE.BufferAttribute(pos.slice(0, v * 3), 3);
      const na = new THREE.BufferAttribute(nor.slice(0, v * 3), 3);
      const ca = new THREE.BufferAttribute(col.slice(0, v * 3), 3);
      const ia = new THREE.BufferAttribute(v > 65535 ? idx.slice(0, ni) : new Uint16Array(idx.subarray(0, ni)), 1);
      g.setAttribute('position', pa); g.setAttribute('normal', na); g.setAttribute('color', ca); g.setIndex(ia);
      g.computeBoundingSphere();
      if (!keepArrays) for (const a of [pa, na, ca, ia]) a.onUpload(dropArrayAfterUpload);
      batchStats.builds++; batchStats.verts += v; batchStats.maxVerts = Math.max(batchStats.maxVerts, v);
      v = 0; ni = 0;
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = true; mesh.receiveShadow = false;
      return mesh;
    },
  };
}

export function placeMatrix(x, y, z, rotY = 0, scale = 1) {
  return _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_up, rotY), _s.set(scale, scale, scale));
}
