// Touch (tap = forward, swipe = direction) + MacBook/desktop keyboard (WASD/Arrows, Shift/E anchor, C chirp, Esc/P pause, Enter/Space).
export function createInput(el, onDir, opts = {}) {
  let sx = 0, sy = 0, st = 0, active = false, id = null;
  const SWIPE = 22;
  const enabled = () => !opts.isBlocked || !opts.isBlocked();
  const isActionKey = (code) => code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE';
  const fireAction = (held, code) => (opts.onAction || opts.onAnchor)?.(held, code);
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
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) {
      if (e.code === 'Escape' && !e.repeat && opts.onPause) { e.preventDefault(); opts.onPause(true); }
      return;
    }
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
      if (!e.repeat && opts.onDigit) {
        const idx = parseInt(e.code.slice(-1), 10) - 1;
        if (opts.onDigit(idx)) { e.preventDefault(); return; }
      }
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat && opts.onPause) { e.preventDefault(); opts.onPause(e.code === 'Escape'); }
      return;
    }
    if (e.code === 'KeyM') {
      if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && opts.onMusic) { e.preventDefault(); opts.onMusic(); }
      return;
    }
    if (e.code === 'KeyR') {
      if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && opts.onRestart) { e.preventDefault(); opts.onRestart(); }
      return;
    }
    if (e.code === 'Enter') {
      if (!e.repeat && opts.onConfirm) { e.preventDefault(); opts.onConfirm(); }
      return;
    }
    if (opts.isTutorialActive?.()) {
      if (e.repeat) return;
      if (isActionKey(e.code) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        fireAction(true, e.code);
      }
      return;
    }
    if (!enabled() || e.repeat) return;
    if (e.code === 'KeyC') {
      // «Вместе»: 1-button chirp to your partner (only while playing)
      if (!e.metaKey && !e.ctrlKey && !e.altKey && opts.onChirp) { e.preventDefault(); opts.onChirp(); }
      return;
    }
    if (isActionKey(e.code)) {
      if (!e.metaKey && !e.ctrlKey && !e.altKey && (opts.onAction || opts.onAnchor)) {
        e.preventDefault();
        fireAction(true, e.code);
      }
      return;
    }
    const map = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'up' };
    const d = map[e.code]; if (d) { e.preventDefault(); onDir(d); }
  });
  window.addEventListener('keyup', (e) => {
    if (isActionKey(e.code)) {
      fireAction(false, e.code);
    }
  });
  window.addEventListener('blur', () => fireAction(false, 'blur'));
  // stop iOS double-tap zoom / long-press menus
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}
