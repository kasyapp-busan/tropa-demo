// Results-card progress map: the voxel Everest with the South Col route. Walked part pink (this run) and gold
// (best), flags for the record, Касым and today's expedition, a bobbing marker where this run ended.
// One small persistent canvas + renderer, moved into whichever card shows it; the loop runs only while visible.
import * as THREE from '../vendor/three.module.min.js';
import { createRouteMap } from './everest3d.js';

export function createRouteCard() {
  const canvas = document.createElement('canvas');
  canvas.className = 'route-canvas';
  let renderer = null, map = null, raf = 0, last = 0;
  function ensure() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    map = createRouteMap();
  }
  function loop(now) {
    if (!canvas.isConnected) { raf = 0; return; }
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w && h && (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio()))) {
      renderer.setSize(w, h, false); map.camera.aspect = w / h; map.camera.updateProjectionMatrix();
    }
    map.update(dt);
    renderer.render(map.scene, map.camera);
  }
  // mount into a placeholder element and show the given altitudes (metres; null hides a flag)
  function show(slot, data) {
    ensure();
    slot.appendChild(canvas);
    map.set(data);
    if (!raf) { last = 0; raf = requestAnimationFrame(loop); }
  }
  return { show };
}
