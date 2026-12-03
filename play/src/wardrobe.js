// Wardrobe: full-screen live Everest backdrop with Arailym on a snowy ledge (drag to spin, idle auto-spin),
// and a bottom sheet: first pick a category, then a variant. Locked pieces can be tried on (preview) and bought.
import * as THREE from '../vendor/three.module.min.js';
import { createEverestBackdrop } from './everest3d.js';
import { createPlayer, PLAYER_VOXEL, defaultOutfitFor, sherpaBodyFor, dressAnimalGrid, fitsCharacter, isHumanChar } from './player.js';
import { buildVoxelGeometry, gridFromList, compositeOutfit } from './voxel.js';
import { getPropGeometry } from './props.js';
import { save } from './save.js';

export const ITEM_COST = 40;
const CATS = [
  { id: 'char', label: 'Персонаж', icon: '🙂' },
  { id: 'outer', label: 'Верх', icon: '🧥', none: 'Без куртки' },
  { id: 'pants', label: 'Низ', icon: '👖' },
  { id: 'shoes', label: 'Обувь', icon: '🥾', none: 'Босиком' },
  { id: 'head', label: 'Шапка', icon: '🧢', none: 'Без шапки' },
  { id: 'eyes', label: 'Очки', icon: '🕶️', none: 'Без очков' },
  { id: 'ears', label: 'Уши', icon: '🎧', none: 'Без наушников' },
  { id: 'neck', label: 'Шея', icon: '🧣', none: 'Без шарфа' },
  { id: 'hands', label: 'Руки', icon: '🧤', none: 'Без варежек' },
  { id: 'bag', label: 'В руке', icon: '👜', none: 'Ничего' },
  { id: 'jewelry', label: 'Украшения', icon: '💍', none: 'Без украшений' },
];
export const CHARACTERS = [
  { id: 'arailym', name: 'Арайлым' }, { id: 'kasym', name: 'Касым' }, { id: 'sherpa', name: 'Шерпа' }, { id: 'yak', name: 'Як' }, { id: 'dog', name: 'Пёс из лагеря' },
];

export function createWardrobe({ renderer, assetBase, wardrobe, isUnlocked, sfx, onOutfit, onCharacter, onClose, onBag, onEgg }) {
  const back = createEverestBackdrop();
  let preview = null, open = false, cat = 'outer';
  const defaultFor = (c) => defaultOutfitFor(c, wardrobe.outfits);
  const saved = (c = save.get().character || 'arailym') => {
    const d = save.get();
    const perChar = d.outfitsByChar?.[c];
    const fallback = (c === 'arailym' || c === 'kasym') ? d.outfit : null;
    return { ...defaultFor(c), ...(perChar || fallback || {}) };
  };
  let sel = saved(), char = save.get().character || 'arailym';
  let previewing = null; // { kind: 'item'|'char', id, slot }
  const holder = new THREE.Group(); back.scene.add(holder);

  async function ensurePreview() {
    if (preview) return;
    preview = await createPlayer(assetBase, saved());
    holder.add(preview.root);
    preview.root.rotation.y = 0;
    applyLook();
  }
  function applyLook() {
    if (!preview) return;
    const c = previewing?.kind === 'char' ? previewing.id : char;
    preview.setCharacter(c);
    const look = { ...saved(c) };
    if (previewing?.kind === 'item') look[previewing.slot] = previewing.id;
    preview.setOutfit(look);
    preview.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  // ---------- thumbnails (rendered once per item with the game renderer) ----------
  const thumbs = new Map();
  const TS = 160;
  const rt = new THREE.WebGLRenderTarget(TS, TS); rt.texture.colorSpace = THREE.SRGBColorSpace;
  const tScene = new THREE.Scene();
  tScene.add(new THREE.HemisphereLight('#FFFFFF', '#B9C6DA', 2.2));
  const tSun = new THREE.DirectionalLight('#FFFFFF', 1.6); tSun.position.set(-2, 3, 4); tScene.add(tSun);
  const tCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  const tMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const pix = new Uint8Array(TS * TS * 4);
  const cv = document.createElement('canvas'); cv.width = TS; cv.height = TS; const cx = cv.getContext('2d');
  function renderThumb(geo, yaw = -0.55) {
    const mesh = new THREE.Mesh(geo, tMat); mesh.rotation.y = yaw; tScene.add(mesh);
    const box = new THREE.Box3().setFromObject(mesh), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const r = Math.max(sz.x, sz.y) * 0.58 + sz.z * 0.08;
    Object.assign(tCam, { left: -r, right: r, top: r, bottom: -r }); tCam.updateProjectionMatrix();
    tCam.position.set(c.x, c.y + r * 0.6, c.z + 10); tCam.lookAt(c);
    const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearAlpha();
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(tScene, tCam);
    renderer.readRenderTargetPixels(rt, 0, 0, TS, TS, pix);
    renderer.setRenderTarget(prevRT); renderer.setClearColor(0x000000, prevClear);
    tScene.remove(mesh);
    const img = cx.createImageData(TS, TS);
    for (let y = 0; y < TS; y++) img.data.set(pix.subarray((TS - 1 - y) * TS * 4, (TS - y) * TS * 4), y * TS * 4);
    cx.clearRect(0, 0, TS, TS); cx.putImageData(img, 0, 0);
    return cv.toDataURL('image/png');
  }
  function itemThumb(id) {
    if (thumbs.has(id)) return thumbs.get(id);
    const it = wardrobe.itemsById.get(id); if (!it) return '';
    const geo = buildVoxelGeometry(gridFromList(it.voxels.map(([x, y, z, k]) => [x, y, z, it.colors[k] || '#FF00FF'])), PLAYER_VOXEL);
    const url = renderThumb(geo); geo.dispose(); thumbs.set(id, url); return url;
  }
  function charThumb(id) {
    const key = 'char:' + id; if (thumbs.has(key)) return thumbs.get(key);
    let url = '';
    if (id === 'arailym') {
      const grid = compositeOutfit(wardrobe.body, wardrobe.outfits, wardrobe.itemsById, { ...wardrobe.outfits.default });
      const geo = buildVoxelGeometry(grid, PLAYER_VOXEL); url = renderThumb(geo, 0.35); geo.dispose();
    } else if (id === 'kasym') {
      const kDef = wardrobe.outfits.kasymDefault || wardrobe.outfits.default;
      const grid = compositeOutfit(wardrobe.bodyKasym || wardrobe.body, wardrobe.outfits, wardrobe.itemsById, { ...kDef, hair: 'none' });
      const geo = buildVoxelGeometry(grid, PLAYER_VOXEL); url = renderThumb(geo, 0.35); geo.dispose();
    } else if (id === 'sherpa') {
      const grid = compositeOutfit(sherpaBodyFor(wardrobe), wardrobe.outfits, wardrobe.itemsById, defaultOutfitFor('sherpa', wardrobe.outfits));
      const geo = buildVoxelGeometry(grid, PLAYER_VOXEL); url = renderThumb(geo, 0.35); geo.dispose();
    } else {
      const dressed = dressAnimalGrid(id, saved(id), wardrobe.itemsById);
      if (dressed) { const geo = buildVoxelGeometry(dressed.grid, dressed.voxelSize); url = renderThumb(geo, -0.9); geo.dispose(); }
      else { const e = getPropGeometry(id); if (e) url = renderThumb(e.geometry, -0.9); }
    }
    thumbs.set(key, url); return url;
  }

  // ---------- DOM ----------
  const el = document.createElement('div'); el.id = 'wardrobe';
  document.body.appendChild(el);
  // Only pieces that fit the character on the ledge are offered (dogs and yaks skip pants, mittens…)
  const shownChar = () => (previewing?.kind === 'char' ? previewing.id : char);
  const slotItems = (slot) => {
    const ch = shownChar(), ids = (wardrobe.outfits.slots[slot] || []).filter((id) => fitsCharacter(ch, slot, id));
    // animals start bare, so they can always take a piece off again (humans keep shoes and pants on)
    return !isHumanChar(ch) && ids.length && !ids.includes('none') ? ['none', ...ids] : ids;
  };
  const slotsAvail = () => CATS.filter((c) => c.id === 'char' || slotItems(c.id).length > 1);
  function owned(c) {
    if (c.id === 'char') return [CHARACTERS.filter((x) => isUnlocked(x.id)).length, CHARACTERS.length];
    const ids = slotItems(c.id).filter((i) => i !== 'none');
    return [ids.filter(isUnlocked).length, ids.length];
  }
  // Owned pieces on top; locked ones grouped in a recessed "not yet earned" tray below.
  const ECO_ID = 'eco_parka', ECO_REQ = 25;
  const card = (o) => `<button data-opt="${o.id}" class="${o.on ? 'on' : ''} ${o.locked ? 'locked' : ''}">
            <span class="th">${o.thumb ? `<img src="${o.thumb}" alt="">` : '<span class="none">⌀</span>'}${o.locked ? `<i class="lk">🔒</i><i class="pr">${o.id === ECO_ID ? `♻ ${Math.min(ECO_REQ, save.get().litter || 0)}/${ECO_REQ}` : `<i class="flag"><b></b><b></b><b></b><b></b><b></b></i>${ITEM_COST}`}</i>` : ''}</span>
            <span class="nm">${o.name}</span></button>`;
  function gridsHtml(options) {
    const mine = options.filter((o) => !o.locked), shut = options.filter((o) => o.locked);
    const onlyNone = mine.length > 0 && mine.every((o) => o.id === 'none');
    const mineHtml = !mine.length ? '' : onlyNone && shut.length
      ? `<div class="wd-grid wd-solo">${mine.map(card).join('')}<p><b>Пока ничего не куплено</b>Примерь вещь ниже — флажки собираются на тропе.</p></div>`
      : `<div class="wd-grid">${mine.map(card).join('')}</div>`;
    const shutHtml = !shut.length ? '' : `<section class="wd-locked">
          <div class="wd-lhead"><span class="t">🔒 Закрыто <em>${shut.length}</em></span><span class="b"><i class="flag"><b></b><b></b><b></b><b></b><b></b></i>${ITEM_COST} · нажми, чтобы примерить</span></div>
          <div class="wd-grid">${shut.map(card).join('')}</div>
        </section>`;
    return `<div class="wd-scroll">${mineHtml}${shutHtml}</div>`;
  }
  let lastCat = null;
  function render() {
    const cats = slotsAvail();
    const c = cats.find((x) => x.id === cat) || cats[1];
    const isChar = c.id === 'char';
    const curSel = saved(char);
    const rawSlot = slotItems(c.id);
    const orderedSlot = rawSlot.includes('none') ? ['none', ...rawSlot.filter((id) => id !== 'none')] : rawSlot;
    const options = isChar ? CHARACTERS.map((x) => ({ id: x.id, name: x.name, thumb: charThumb(x.id), locked: !isUnlocked(x.id), on: (previewing?.kind === 'char' ? previewing.id : char) === x.id }))
      : orderedSlot.map((id) => ({ id, name: id === 'none' ? (c.none || 'Без') : (wardrobe.itemsById.get(id)?.label_ru || id), thumb: id === 'none' ? '' : itemThumb(id), locked: !isUnlocked(id), on: (previewing?.kind === 'item' && previewing.slot === c.id ? previewing.id : curSel[c.id]) === id }));
    const shutN = options.filter((o) => o.locked).length;
    const prevSc = el.querySelector('.wd-scroll'), keepTop = prevSc && lastCat === c.id ? prevSc.scrollTop : 0;
    lastCat = c.id;
    const d = save.get();
    const pv = previewing;
    const pvIsEco = pv?.id === ECO_ID;
    const pvName = pv ? (pv.kind === 'char' ? CHARACTERS.find((x) => x.id === pv.id)?.name : wardrobe.itemsById.get(pv.id)?.label_ru) : '';
    el.innerHTML = `
      <div class="wd-top">
        <div class="wd-title">Гардероб</div>
        <div class="wd-tokens"><i class="flag"><b></b><b></b><b></b><b></b><b></b></i>${d.tokens}</div>
        <button class="wd-done" data-a="done">Готово</button>
      </div>
      <div class="wd-stage" data-a="stage"></div>
      <div class="wd-sheet">
        ${pv ? `<div class="wd-preview">
            <div class="wd-pv-text"><small>${pvIsEco ? 'Чистая гора' : 'Примерка'}</small><b>🔒 ${pvName}</b></div>
            ${pvIsEco
              ? `<span class="wd-eco-tag">♻ ${Math.min(ECO_REQ, d.litter || 0)} / ${ECO_REQ} мусора</span>`
              : `<button data-a="buy" class="primary" ${d.tokens < ITEM_COST ? 'disabled' : ''}>Купить · ${ITEM_COST}</button><button data-a="bag">⛺ Лавка</button>`}
            <button data-a="cancel" class="wd-x" aria-label="Снять">✕</button>
          </div>` : ''}
        <div class="wd-cats">${cats.map((x) => { const [o, n] = owned(x); return `<button data-cat="${x.id}" class="${x.id === c.id ? 'on' : ''}"><span class="ic">${x.icon}</span><span class="lb">${x.label}</span><span class="ct">${o}/${n}</span></button>`; }).join('')}</div>
        <div class="wd-head"><b>${c.icon} ${c.label}</b>${shutN ? `<span>${owned(c)[0]} из ${owned(c)[1]} открыто</span><button class="wd-jump" data-a="jump" aria-label="К закрытым вещам">🔒 ${shutN} ↓</button>` : `<span>${options.length} ${options.length === 1 ? 'вариант' : options.length < 5 ? 'варианта' : 'вариантов'}</span>`}</div>
        ${gridsHtml(options)}
        ${pv && pvIsEco ? `<div class="wd-hint">Собирай мусор «Чистая гора» на тропе: нужно ещё ${Math.max(0, ECO_REQ - (d.litter || 0))} (не продаётся за флажки)</div>` : pv && d.tokens < ITEM_COST ? `<div class="wd-hint">Ещё ${ITEM_COST - d.tokens} флажков — собирай их на тропе, или загляни в лавку шерпы за 25 (случайная вещь)</div>` : ''}
      </div>`;
    const sc = el.querySelector('.wd-scroll'); if (sc) sc.scrollTop = keepTop;
    const catsEl = el.querySelector('.wd-cats'); const onBtn = catsEl.querySelector('.on');
    if (onBtn) catsEl.scrollLeft = Math.max(0, onBtn.offsetLeft - catsEl.clientWidth / 2 + onBtn.clientWidth / 2);
    requestAnimationFrame(layout);
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    e.stopPropagation();
    if (b.dataset.a === 'done') { sfx?.('ui'); close(); return; }
    if (b.dataset.a === 'jump') { sfx?.('ui'); const sc = el.querySelector('.wd-scroll'), lk = el.querySelector('.wd-locked'); if (sc && lk) sc.scrollTo({ top: lk.offsetTop - 6, behavior: 'smooth' }); return; }
    if (b.dataset.a === 'cancel') { sfx?.('ui'); previewing = null; applyLook(); render(); faceFront(); return; }
    if (b.dataset.a === 'bag') { sfx?.('ui'); close(); onBag?.(); return; }
    if (b.dataset.a === 'buy' && previewing) {
      if (previewing.id === ECO_ID) return;
      const d = save.get(); if (d.tokens < ITEM_COST) return;
      save.set({ tokens: d.tokens - ITEM_COST, unlocked: [...d.unlocked, previewing.id] });
      sfx?.('unlock');
      const pv = previewing; previewing = null;
      if (pv.kind === 'char') wearChar(pv.id); else wearItem(pv.slot, pv.id);
      return;
    }
    if (b.dataset.cat) { sfx?.('ui'); cat = b.dataset.cat; render(); return; }
    if (b.dataset.opt) {
      sfx?.('ui');
      const id = b.dataset.opt;
      if (cat === 'char') { if (isUnlocked(id)) { previewing = null; wearChar(id); } else { previewing = { kind: 'char', id }; applyLook(); render(); } return; }
      if (isUnlocked(id)) { previewing = null; wearItem(cat, id); } else { previewing = { kind: 'item', id, slot: cat }; applyLook(); render(); }
      hop(); faceFront();
    }
  });
  function wearItem(slot, id) {
    sel = { ...sel, [slot]: id };
    const d = save.get();
    const cur = { ...(d.outfitsByChar?.[char] || ((char === 'arailym' || char === 'kasym') ? d.outfit : null) || {}), [slot]: id };
    const outfitsByChar = { ...(d.outfitsByChar || {}), [char]: cur };
    save.set({ outfit: cur, outfitsByChar });
    thumbs.delete('char:' + char);
    onOutfit?.(cur); applyLook(); render();
  }
  function wearChar(id) {
    char = id; sel = saved(id);
    const d = save.get();
    const cur = d.outfitsByChar?.[id] || ((id === 'arailym' || id === 'kasym') ? d.outfit : null) || null;
    save.set({ character: id, outfit: cur });
    onCharacter?.(id); onOutfit?.(cur); applyLook(); render();
  }

  // ---------- spin: drag with inertia, idle auto-spin, tap = little hop ----------
  let yaw = 0.35, vel = 0, dragging = false, lastX = 0, downX = 0, downY = 0, downT = 0, idle = 0, hopT = 0, dizzyT = 0;
  const spinLog = [];
  let faceT = 0;
  function hop() { hopT = 0.35; }
  function faceFront() { faceT = 2.6; vel = 0; }
  el.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.wd-stage')) return;
    dragging = true; lastX = downX = e.clientX; downY = e.clientY; downT = performance.now(); vel = 0; idle = 0;
    el.setPointerCapture?.(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX; lastX = e.clientX;
    yaw += dx * 0.014; vel = dx * 0.014 * 60; idle = 0;
    spinLog.push([performance.now(), Math.abs(dx * 0.014)]);
  });
  el.addEventListener('pointerup', (e) => {
    if (!dragging) return; dragging = false;
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (moved < 8 && performance.now() - downT < 350) {
      // tap: catch the shooting star? otherwise a little hop
      if (back.starState.visible) {
        const p = back.starState.pos.clone().project(back.camera);
        const sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight;
        if (Math.hypot(sx - e.clientX, sy - e.clientY) < 90) { onEgg?.('star'); return; }
      }
      hop();
    }
  });

  // ---------- layout ----------
  function layout() {
    if (!open) return;
    const sheet = el.querySelector('.wd-sheet');
    if (innerWidth >= 820) {
      const rect = sheet ? sheet.getBoundingClientRect() : null;
      const sideFrac = rect ? (innerWidth - rect.left) / innerWidth : 0.42;
      back.resize(innerWidth, innerHeight, { sideFrac: Math.min(0.54, Math.max(0.25, sideFrac)) });
    } else {
      const frac = sheet ? sheet.getBoundingClientRect().height / innerHeight : 0.46;
      back.resize(innerWidth, innerHeight, { sheetFrac: Math.min(0.62, frac) });
    }
  }
  addEventListener('resize', () => { if (open) layout(); });

  // ---------- frame ----------
  function frame(dt) {
    back.update(dt);
    if (faceT > 0 && !dragging) {
      // turn to face the camera so the new piece is visible (shoes/bag still read from the front)
      faceT -= dt; idle = 0;
      const target = Math.round(yaw / (Math.PI * 2)) * Math.PI * 2 + 0.3;
      yaw += (target - yaw) * Math.min(1, dt * 6);
    } else if (!dragging) {
      vel *= Math.pow(0.04, dt);
      idle += dt;
      yaw += vel * dt;
      if (idle > 2.5 && Math.abs(vel) < 0.6) yaw += dt * 0.55;
    }
    // Easter egg: spin her really fast → she gets dizzy
    const now = performance.now();
    while (spinLog.length && now - spinLog[0][0] > 1600) spinLog.shift();
    const spun = spinLog.reduce((a, s) => a + s[1], 0) + (dragging ? 0 : 0);
    if (spun > Math.PI * 5 && dizzyT <= 0) { dizzyT = 2.2; spinLog.length = 0; onEgg?.('dizzy'); }
    if (preview) {
      preview.root.rotation.y = yaw;
      preview.update(dt);
      let y = 0, rz = 0;
      if (hopT > 0) { hopT -= dt; y = Math.sin((1 - hopT / 0.35) * Math.PI) * 0.22; }
      if (dizzyT > 0) { dizzyT -= dt; rz = Math.sin(dizzyT * 9) * 0.18 * Math.min(1, dizzyT); }
      preview.body.position.y = y; preview.body.rotation.z = rz;
    }
    renderer.render(back.scene, back.camera);
  }

  function openW(startCat) {
    open = true; sel = saved(); char = save.get().character || 'arailym'; previewing = null;
    if (startCat) cat = startCat;
    document.body.classList.add('wardrobe-on');
    el.classList.add('on');
    ensurePreview().then(() => { applyLook(); });
    render(); layout();
  }
  function close() {
    open = false; previewing = null; el.classList.remove('on'); el.innerHTML = '';
    document.body.classList.remove('wardrobe-on');
    onClose?.();
  }
  const getThumb = (kind, id) => (kind === 'char' ? charThumb(id) : itemThumb(id));
  return { open: openW, close, frame, getThumb, get isOpen() { return open; } };
}
