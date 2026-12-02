// Results-card progress map: the voxel Everest with the South Col route. Walked part crimson (this run) and gold
// (best), flags for the record and the partner, a beacon where this run ended (gold on the record in Stats).
// One small persistent canvas + renderer, moved into whichever card shows it; the loop runs only while visible.
import * as THREE from '../vendor/three.module.min.js';
import { createRouteMap } from './everest3d.js';

export function createRouteCard() {
  const canvas = document.createElement('canvas');
  canvas.className = 'route-canvas';
  let renderer = null, map = null, raf = 0, last = 0, dragId = null, lx = 0, ly = 0;
  function ensure() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0x000000, 0);
    map = createRouteMap();
    canvas.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      dragId = e.pointerId; lx = e.clientX; ly = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
      canvas.classList.add('dragging');
      map.setDragging(true);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (dragId !== e.pointerId) return;
      e.stopPropagation();
      map.orbit(e.clientX - lx, e.clientY - ly);
      lx = e.clientX; ly = e.clientY;
    });
    const endDrag = (e) => {
      if (dragId !== e.pointerId) return;
      dragId = null; canvas.classList.remove('dragging'); map.setDragging(false);
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('click', (e) => e.stopPropagation());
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
