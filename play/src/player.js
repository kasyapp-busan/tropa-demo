// Arailym (composited from her real voxel wardrobe) or an unlocked character (Sherpa, yak, dog).
import * as THREE from '../vendor/three.module.min.js';
import { loadWardrobe, compositeOutfit, buildVoxelGeometry } from './voxel.js';
import { makePropMesh } from './props.js';

export const PLAYER_VOXEL = 0.03; // 22 voxels wide → 0.66 cell; 42 tall → 1.26 cells

export async function createPlayer(assetBase, outfit = null) {
  const wardrobe = await loadWardrobe(assetBase);
  const selection = { ...wardrobe.outfits.default, ...(outfit || {}) };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });

  const root = new THREE.Group();     // logical position on the grid
  const body = new THREE.Group();     // squash/stretch + hop offset
  root.add(body);
  let mesh = null, character = 'arailym';

  function clear() { if (mesh) { body.remove(mesh); if (character === 'arailym') mesh.geometry.dispose(); mesh = null; } }
  function rebuild() {
    clear();
    if (character === 'arailym') {
      const grid = compositeOutfit(wardrobe.body, wardrobe.outfits, wardrobe.itemsById, selection);
      mesh = new THREE.Mesh(buildVoxelGeometry(grid, PLAYER_VOXEL), material);
      mesh.castShadow = true;
      body.add(mesh);
      return grid.size;
    }
    mesh = makePropMesh(character);
    if (mesh) {
      // props face +x; the player model faces +z
      mesh.rotation.y = -Math.PI / 2;
      const len = mesh.userData.size?.[0] || 1;
      if (len > 1.1) mesh.scale.setScalar(1.05 / len); // a yak is long: shrink to fit a cell
      body.add(mesh);
    }
    return 0;
  }
  const voxelCount = rebuild();
  root.rotation.y = Math.PI; // forward (−z) = we see her back + hair

  const state = { t: 0 };
  function update(dt) {
    state.t += dt;
    const b = Math.sin(state.t * 2.4) * 0.012; // idle breathing
    if (mesh) mesh.scale.y = (mesh.userData.baseScaleY || mesh.scale.x) * (1 + b);
  }

  return {
    root, body, update, selection, voxelCount, wardrobe,
    setOutfit(partial) { Object.assign(selection, wardrobe.outfits.default, partial || {}); return rebuild(); },
    setCharacter(id) { character = id || 'arailym'; return rebuild(); },
    get character() { return character; },
  };
}
