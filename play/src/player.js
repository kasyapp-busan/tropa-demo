// Arailym or Kasym (composited from the shared voxel wardrobe) or an unlocked character (Sherpa, yak, dog).
import * as THREE from '../vendor/three.module.min.js';
import { loadWardrobe, compositeOutfit, buildVoxelGeometry } from './voxel.js';
import { makePropMesh } from './props.js';

export const PLAYER_VOXEL = 0.03; // 22 voxels wide → 0.66 cell; 42 tall → 1.26 cells
export const isHumanChar = (c) => c === 'arailym' || c === 'kasym';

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
    const base = character === 'kasym' && wardrobe.outfits.kasymDefault
      ? wardrobe.outfits.kasymDefault
      : wardrobe.outfits.default;
    const merged = { ...base, ...(userOutfit || {}) };
    merged.hair = character === 'kasym' ? 'none' : 'hair_long';
    return merged;
  }

  function clear() { if (mesh) { body.remove(mesh); if (meshOwned) mesh.geometry.dispose(); mesh = null; meshOwned = false; } }
  function rebuild() {
    clear();
    if (isHumanChar(character)) {
      const baseBody = character === 'kasym' && wardrobe.bodyKasym ? wardrobe.bodyKasym : wardrobe.body;
      const merged = activeOutfit();
      Object.assign(selection, merged);
      const grid = compositeOutfit(baseBody, wardrobe.outfits, wardrobe.itemsById, merged);
      mesh = new THREE.Mesh(buildVoxelGeometry(grid, PLAYER_VOXEL), material);
      mesh.castShadow = true;
      meshOwned = true;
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
