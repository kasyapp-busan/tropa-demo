// Full-bleed progress stage for Results and Stats: the voxel Everest / K2 with the route, walked part crimson (this run)
// and gold (best), flags for the record and the partner, a beacon where this run ended (gold on the record in Stats).
// One persistent transparent canvas + renderer, moved into whichever screen shows it; the loop runs only while visible.
// The massif is fitted into a frame element (an empty box in the screen's layout) and the screen positions of the
// beacon and flags are handed to onProject every frame, so DOM callout pins can follow them while the user orbits.
import * as THREE from '../vendor/three.module.min.js';
import { createRouteMap } from './everest3d.js';

export function createRouteCard() {
  const canvas = document.createElement('canvas');
  canvas.className = 'route-canvas';
  let renderer = null, map = null, raf = 0, last = 0, dragId = null, lx = 0, ly = 0, sx = 0, sy = 0, moved = false;
  let opts = {}, frameKey = '', layoutDirty = true;
  function ensure() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // The voxel massif and sun are static: bake the 2048px shadow map once per mountain/show instead of every frame.
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    map = createRouteMap();
    window.addEventListener('resize', () => { layoutDirty = true; });
    canvas.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      dragId = e.pointerId; lx = sx = e.clientX; ly = sy = e.clientY; moved = false;
      canvas.setPointerCapture?.(e.pointerId);
      canvas.classList.add('dragging');
      map.setDragging(true);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (dragId !== e.pointerId) return;
      e.stopPropagation();
      if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 6) moved = true;
      map.orbit(e.clientX - lx, e.clientY - ly);
      lx = e.clientX; ly = e.clientY;
    });
    const endDrag = (e) => {
      if (dragId !== e.pointerId) return;
      dragId = null; canvas.classList.remove('dragging'); map.setDragging(false);
      // a tap (no drag) on open sky, not on the mountain, is a "background click"
      if (e.type === 'pointerup' && !moved && opts.onTapEmpty) {
        const r = canvas.getBoundingClientRect();
        if (!map.hitsMountain(e.clientX - r.left, e.clientY - r.top, r.width, r.height)) opts.onTapEmpty();
      }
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
    if (!w || !h) return;
    const pr = renderer.getPixelRatio();
    const resized = canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr);
    if (resized) { renderer.setSize(w, h, false); layoutDirty = true; }
    // re-fit only when shown, resized, or frameEl hasn't been measured yet (avoids per-frame getBoundingClientRect)
    if (layoutDirty) {
      layoutDirty = false;
      let rect = null;
      if (opts.frameEl?.isConnected) {
        const c = canvas.getBoundingClientRect(), f = opts.frameEl.getBoundingClientRect();
        rect = { x: f.left - c.left, y: f.top - c.top, w: f.width, h: f.height };
      }
      const key = `${w}x${h}|${rect ? `${Math.round(rect.x)},${Math.round(rect.y)},${Math.round(rect.w)},${Math.round(rect.h)}` : '-'}`;
      if (key !== frameKey) { frameKey = key; map.setFrame(w, h, rect); }
    }
    map.update(dt);
    renderer.render(map.scene, map.camera);
    opts.onProject?.(map.project(w, h), w, h);
  }
  // mount into a placeholder element and show the given altitudes (metres; null hides a flag).
  // o.frameEl: element whose box the massif is fitted into; o.onProject(points, w, h): per-frame marker positions;
  // o.onTapEmpty(): a tap on open sky.
  function show(slot, data, o = {}) {
    ensure();
    opts = o; frameKey = ''; layoutDirty = true;
    slot.appendChild(canvas);
    map.set(data);
    renderer.shadowMap.needsUpdate = true;
    if (!raf) { last = 0; raf = requestAnimationFrame(loop); }
  }
  return { show };
}
