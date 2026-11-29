// Touch (tap = forward, swipe = direction) + keyboard. Edge swipes are left to iOS.
export function createInput(el, onDir, opts = {}) {
  let sx = 0, sy = 0, st = 0, active = false, id = null;
  const SWIPE = 22;
  const enabled = () => !opts.isBlocked || !opts.isBlocked();
  el.addEventListener('pointerdown', (e) => {
    if (!enabled()) return;
    if (e.clientX < 14 || e.clientX > window.innerWidth - 14) return; // iOS edge gestures
    active = true; id = e.pointerId; sx = e.clientX; sy = e.clientY; st = performance.now();
  }, { passive: true });
  const finish = (e) => {
    if (!active || e.pointerId !== id) return;
    active = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.hypot(dx, dy) < SWIPE) { onDir('up'); return; }
    if (Math.abs(dx) > Math.abs(dy)) onDir(dx > 0 ? 'right' : 'left');
    else onDir(dy > 0 ? 'down' : 'up');
  };
  el.addEventListener('pointerup', finish, { passive: true });
  el.addEventListener('pointercancel', () => { active = false; }, { passive: true });
  // quick swipes fire before lift-off for snappier feel
  el.addEventListener('pointermove', (e) => {
    if (!active || e.pointerId !== id) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.hypot(dx, dy) > SWIPE * 1.6 && performance.now() - st < 250) {
      active = false;
      if (Math.abs(dx) > Math.abs(dy)) onDir(dx > 0 ? 'right' : 'left'); else onDir(dy > 0 ? 'down' : 'up');
    }
  }, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (!enabled() || e.repeat) return;
    const map = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'up' };
    const d = map[e.code]; if (d) { e.preventDefault(); onDir(d); }
  });
  // stop iOS double-tap zoom / long-press menus
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}
