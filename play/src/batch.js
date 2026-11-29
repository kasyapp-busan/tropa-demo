// Static batching: merge many voxel props + small detail boxes of one lane into ONE mesh (1 draw call).
import * as THREE from '../vendor/three.module.min.js';

const material = new THREE.MeshLambertMaterial({ vertexColors: true });
const _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _v = new THREE.Vector3(), _c = new THREE.Color();
const BOX_FACES = [
  [[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], 0.96], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], 0.96],
  [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], 1.04], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 0.88],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], 1.0], [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], 0.98],
];

export function createBatch() {
  const pos = [], nor = [], col = [], idx = [];
  let v = 0;
  return {
    // append an indexed geometry (position/normal/color) transformed by matrix
    addGeometry(geo, matrix) {
      const p = geo.attributes.position, nn = geo.attributes.normal, cc = geo.attributes.color, ii = geo.index;
      _n.getNormalMatrix(matrix);
      for (let i = 0; i < p.count; i++) {
        _v.fromBufferAttribute(p, i).applyMatrix4(matrix); pos.push(_v.x, _v.y, _v.z);
        _v.fromBufferAttribute(nn, i).applyMatrix3(_n).normalize(); nor.push(_v.x, _v.y, _v.z);
        col.push(cc.getX(i), cc.getY(i), cc.getZ(i));
      }
      if (ii) for (let i = 0; i < ii.count; i++) idx.push(ii.getX(i) + v); else for (let i = 0; i < p.count; i++) idx.push(i + v);
      v += p.count;
    },
    // axis-aligned coloured box (x,y,z = min corner), optional y-rotation around its centre is not needed for details
    addBox(x, y, z, w, h, d, hex, shadeTop = true) {
      _c.set(hex);
      for (const [dir, corners, shade] of BOX_FACES) {
        const s = shadeTop ? shade : 1;
        for (const [cx, cy, cz] of corners) { pos.push(x + cx * w, y + cy * h, z + cz * d); nor.push(dir[0], dir[1], dir[2]); col.push(_c.r * s, _c.g * s, _c.b * s); }
        idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
      }
    },
    build() {
      if (!v) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(v > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = true; mesh.receiveShadow = false;
      return mesh;
    },
  };
}

export function placeMatrix(x, y, z, rotY = 0, scale = 1) {
  return _m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(scale, scale, scale)).clone();
}
