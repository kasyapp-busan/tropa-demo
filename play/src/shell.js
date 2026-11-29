// Game shell (DOM): title, results card, tent (wardrobe + characters), expedition bag, gifts, settings.
import { EGGS, EGG_REWARD } from './eggs.js';
import { altitudeAt, biomeAt } from './world.js';
import { factFor, deathLine } from './facts.js';
import { save } from './save.js';
import { botAltitude, GIFT_EVERY_MS, GIFT_TOKENS, MORNING_TOKENS, BAG_COST, todayStr } from './personal.js';

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const CHARACTERS = [
  { id: 'arailym', name: 'Арайлым' },
  { id: 'sherpa', name: 'Шерпа' },
  { id: 'yak', name: 'Як' },
  { id: 'dog', name: 'Пёс из лагеря' },
];
const SLOT_TITLES = { outer: 'Куртка', pants: 'Брюки', shoes: 'Обувь', head: 'Голова', ears: 'Уши', neck: 'Шарф', bag: 'Сумка' };
const NONE_LABEL = { outer: 'Без куртки', pants: 'Без брюк', shoes: 'Босиком', head: 'Без банданы', ears: 'Без наушников', neck: 'Без шарфа', bag: 'Без сумки' };

export function createShell({ wardrobe, onStart, onOutfit, onCharacter, onSettings, sfx, eggs, onEgg, checkpoint }) {
  let logoTaps = 0, logoT = 0;
  const root = document.createElement('div');
  root.id = 'shell';
  document.body.appendChild(root);
  const defaults = new Set(Object.values(wardrobe.outfits.default));
  const itemLabel = (id) => (id === 'none' ? 'Без' : wardrobe.itemsById.get(id)?.label_ru || id);

  // unlock pool: every wardrobe item not in the default outfit + extra characters
  function pool() {
    const items = [];
    for (const [slot, ids] of Object.entries(wardrobe.outfits.slots)) {
      if (slot === 'jewelry' || slot === 'hair') continue;
      for (const id of ids) if (id !== 'none' && !defaults.has(id)) items.push({ id, kind: 'item', slot, name: itemLabel(id) });
    }
    for (const c of CHARACTERS) if (c.id !== 'arailym') items.push({ id: c.id, kind: 'char', name: c.name });
    return items;
  }
  const isUnlocked = (id) => id === 'none' || id === 'arailym' || defaults.has(id) || save.get().unlocked.includes(id);

  function giftReady() {
    const d = save.get(); const now = Date.now();
    const morning = new Date().getHours() < 12 && d.lastMorningGift !== todayStr();
    return { free: now - d.lastGift >= GIFT_EVERY_MS, morning };
  }

  // ---------- title ----------
  function title() {
    const d = save.get();
    const bot = botAltitude();
    const g = giftReady();
    root.innerHTML = `
      <div class="screen title">
        <div class="logo"><span>Т</span><span>р</span><span>о</span><span>п</span><span>а</span></div>
        <div class="subtitle">Эверест · Южное седло</div>
        ${bot ? `<div class="bot-line">Экспедиция сегодня: <b>${fmt(bot)} м</b></div>` : ''}
        <div class="best">Рекорд: <b>${fmt(altitudeAt(d.best))} м</b></div>
        <div class="tap">Нажми, чтобы идти</div>
        ${checkpoint?.() ? `<div class="cp-row"><button data-a="cp" class="primary">▶ С чекпоинта: ${checkpoint().name}</button></div>` : ''}
        <div class="title-buttons">
          <button data-a="tent">⛺ Палатка</button>
          <button data-a="bag">🎒 Рюкзак <i>${d.tokens}</i></button>
          ${g.free || g.morning ? `<button data-a="gift" class="gift">🎁 Подарок</button>` : ''}
          <button data-a="settings" aria-label="Настройки">⚙</button>
        </div>
        <div class="mode"><button data-a="mode">${d.mode === 'daily' ? 'Маршрут дня' : 'Свободный маршрут'}</button></div>
        <div class="hint">Тап — шаг вперёд · свайп — в сторону или назад</div>
      </div>`;
    root.className = 'on';
    root.querySelector('.title').addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (e.target.closest('.logo')) {
        // Easter egg: tap the logo five times quickly
        e.stopPropagation();
        const now = performance.now(); logoTaps = now - logoT < 900 ? logoTaps + 1 : 1; logoT = now;
        const logo = root.querySelector('.logo'); logo.classList.remove('wiggle'); void logo.offsetWidth; logo.classList.add('wiggle');
        if (logoTaps >= 5) { logoTaps = 0; logo.classList.add('love'); onEgg?.('logo'); } else sfx?.('ui');
        return;
      }
      if (a === 'cp') { e.stopPropagation(); sfx?.('ui'); hide(); onStart(true); return; }
      if (a) { e.stopPropagation(); sfx?.('ui'); if (a === 'tent') tent(); if (a === 'bag') bag(); if (a === 'gift') gift(); if (a === 'settings') settings(); if (a === 'mode') { save.set({ mode: save.get().mode === 'daily' ? 'free' : 'daily' }); title(); } return; }
      hide(); onStart();
    });
  }

  // ---------- results ----------
  function results(run) {
    const d = save.get();
    const alt = altitudeAt(run.maxLane);
    const isBest = run.newBest;
    const cp = checkpoint?.();
    const biome = biomeAt(run.maxLane);
    root.innerHTML = `
      <div class="screen results">
        <div class="card">
          <div class="card-top">
            <div class="cause">${deathLine(run.cause)}</div>
            ${isBest ? '<div class="badge">Новый рекорд!</div>' : ''}
            ${run.summited ? '<div class="badge summit">Вершина!</div>' : ''}
          </div>
          <div class="card-alt">${fmt(alt)} <small>м</small></div>
          <div class="card-place">${biome.name}</div>
          <div class="bar"><i style="width:${Math.min(100, (run.maxLane / 600) * 100).toFixed(1)}%"></i></div>
          <div class="card-row"><span>Рекорд</span><b>${fmt(altitudeAt(d.best))} м</b></div>
          <div class="card-row"><span>Флажки</span><b>+${run.tokens}</b></div>
          ${run.litter ? `<div class="card-row"><span>Чистая гора</span><b>+${run.litter}</b></div>` : ''}
          <div class="fact">${factFor(biome.id, run.maxLane)}</div>
        </div>
        <div class="results-buttons">
          ${cp ? `<button data-a="cp" class="primary wide">▶ С чекпоинта: ${cp.name}</button>` : ''}
          <button data-a="again" ${cp ? '' : 'class="primary"'}>${cp ? 'С начала' : 'Ещё раз'}</button>
          <button data-a="tent">⛺ Палатка</button>
          <button data-a="home">Главная</button>
        </div>
      </div>`;
    root.className = 'on';
    root.querySelector('.results').addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'tent') { sfx?.('ui'); tent(); return; }
      if (a === 'home') { sfx?.('ui'); title(); return; }
      if (a === 'cp' || (!a && cp)) { hide(); onStart(true); return; }
      if (a === 'again' || !a) { hide(); onStart(); }
    });
  }

  // ---------- tent: wardrobe + characters ----------
  let activeSlot = 'outer';
  function tent() {
    const d = save.get();
    const sel = { ...wardrobe.outfits.default, ...(d.outfit || {}) };
    const slots = Object.keys(SLOT_TITLES).filter((s) => (wardrobe.outfits.slots[s] || []).length > 1);
    const charRow = CHARACTERS.map((c) => `<button data-char="${c.id}" class="${d.character === c.id ? 'active' : ''} ${isUnlocked(c.id) ? '' : 'locked'}">${isUnlocked(c.id) ? '' : '🔒 '}${c.name}</button>`).join('');
    const tabs = slots.map((s) => `<button data-slot="${s}" class="${s === activeSlot ? 'active' : ''}">${SLOT_TITLES[s]}</button>`).join('');
    const items = (wardrobe.outfits.slots[activeSlot] || []).map((id) => `<button data-item="${id}" class="${sel[activeSlot] === id ? 'active' : ''} ${isUnlocked(id) ? '' : 'locked'}">${isUnlocked(id) ? '' : '🔒 '}${id === 'none' ? NONE_LABEL[activeSlot] : itemLabel(id)}</button>`).join('');
    root.innerHTML = `
      <div class="screen tent">
        <div class="sheet">
          <div class="sheet-head"><b>Палатка</b><button data-a="close">Готово</button></div>
          <div class="chars">${charRow}</div>
          ${d.character === 'arailym' ? `<div class="tabs">${tabs}</div><div class="items">${items}</div>` : '<div class="char-note">Гардероб — только для Арайлым</div>'}
          <div class="lock-note">🔒 вещи открываются в рюкзаке экспедиции</div>
        </div>
      </div>`;
    root.className = 'on tent-on';
    root.querySelector('.tent').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      e.stopPropagation(); sfx?.('ui');
      if (b.dataset.a === 'close') { title(); return; }
      if (b.dataset.char) { if (!isUnlocked(b.dataset.char)) { bag(); return; } save.set({ character: b.dataset.char }); onCharacter(b.dataset.char); tent(); return; }
      if (b.dataset.slot) { activeSlot = b.dataset.slot; tent(); return; }
      if (b.dataset.item) {
        if (!isUnlocked(b.dataset.item)) { bag(); return; }
        const outfit = { ...(save.get().outfit || {}), [activeSlot]: b.dataset.item };
        save.set({ outfit }); onOutfit(outfit); tent();
      }
    });
  }

  // ---------- expedition bag (unlock machine) ----------
  function bag(reveal = null) {
    const d = save.get();
    const remaining = pool().filter((p) => !isUnlocked(p.id));
    root.innerHTML = `
      <div class="screen bag">
        <div class="card bag-card">
          <div class="bag-title">Рюкзак экспедиции</div>
          <div class="bag-icon ${reveal ? 'open' : ''}">🎒</div>
          ${reveal ? `<div class="reveal">Новое: <b>${reveal.name}</b></div>` : `<div class="bag-sub">${remaining.length ? `Открой рюкзак за ${BAG_COST} флажков — внутри вещь из гардероба Арайлым или новый персонаж` : 'Всё собрано! Ты открыла весь рюкзак.'}</div>`}
          <div class="bag-tokens"><i class="flag"><b></b><b></b><b></b><b></b><b></b></i> ${d.tokens}</div>
          <div class="results-buttons">
            ${remaining.length ? `<button data-a="open" class="primary" ${d.tokens < BAG_COST ? 'disabled' : ''}>Открыть · ${BAG_COST}</button>` : ''}
            ${reveal && reveal.kind === 'item' ? '<button data-a="wear">Надеть</button>' : ''}
            ${reveal && reveal.kind === 'char' ? '<button data-a="play-as">Играть</button>' : ''}
            <button data-a="close">Назад</button>
          </div>
          ${d.tokens < BAG_COST && remaining.length ? `<div class="bag-hint">Собирай флажки на тропе: ещё ${BAG_COST - d.tokens}</div>` : ''}
        </div>
      </div>`;
    root.className = 'on';
    root.querySelector('.bag').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      e.stopPropagation();
      if (b.dataset.a === 'close') { sfx?.('ui'); title(); return; }
      if (b.dataset.a === 'open') {
        const dd = save.get(); if (dd.tokens < BAG_COST) return;
        const left = pool().filter((p) => !isUnlocked(p.id));
        const pick = left[Math.floor(Math.random() * left.length)];
        save.set({ tokens: dd.tokens - BAG_COST, unlocked: [...dd.unlocked, pick.id] });
        sfx?.('unlock');
        root.querySelector('.bag-icon').classList.add('shake');
        setTimeout(() => bag(pick), 650);
        return;
      }
      if (b.dataset.a === 'wear' && reveal) { const outfit = { ...(save.get().outfit || {}), [reveal.slot]: reveal.id }; save.set({ outfit, character: 'arailym' }); onCharacter('arailym'); onOutfit(outfit); activeSlot = reveal.slot; tent(); }
      if (b.dataset.a === 'play-as' && reveal) { save.set({ character: reveal.id }); onCharacter(reveal.id); title(); }
    });
  }

  // ---------- gifts ----------
  function gift() {
    const g = giftReady(); const d = save.get();
    let add = 0, line = '';
    if (g.morning) { add += MORNING_TOKENS; line = 'Утренний подарок от экспедиции'; save.set({ lastMorningGift: todayStr() }); }
    if (g.free) { add += GIFT_TOKENS; line = line ? line + ' + привал' : 'Подарок с привала'; save.set({ lastGift: Date.now() }); }
    save.set({ tokens: d.tokens + add });
    sfx?.('unlock');
    root.innerHTML = `<div class="screen bag"><div class="card bag-card"><div class="bag-icon open">🎁</div><div class="reveal">${line}<br><b>+${add} флажков</b></div><div class="results-buttons"><button data-a="close" class="primary">Спасибо!</button></div></div></div>`;
    root.className = 'on';
    root.querySelector('button').addEventListener('click', (e) => { e.stopPropagation(); title(); });
  }

  function eggsBlock() {
    if (!eggs) return '';
    const got = eggs.list();
    return `<div class="eggs"><div class="eggs-head">Пасхалки <b>${got.length} / ${EGGS.length}</b></div>
      <div class="eggs-list">${EGGS.map((e) => got.includes(e.id) ? `<span class="got">${e.name}</span>` : '<span>???</span>').join('')}</div>
      ${got.length < EGGS.length ? '<div class="eggs-hint">спрятаны на тропе, внизу и даже в меню</div>' : `<div class="eggs-hint">все найдены · +${EGG_REWARD} флажков получены</div>`}</div>`;
  }

  // ---------- settings ----------
  function settings() {
    const s = save.get().settings;
    root.innerHTML = `<div class="screen bag"><div class="card bag-card">
      <div class="bag-title">Настройки</div>
      <label class="toggle"><span>Звук</span><input type="checkbox" data-k="sound" ${s.sound ? 'checked' : ''}></label>
      <label class="toggle"><span>Музыка</span><input type="checkbox" data-k="music" ${s.music !== false ? 'checked' : ''}></label>
      <label class="toggle"><span>Тряска и вспышки</span><input type="checkbox" data-k="motion" ${s.motion ? 'checked' : ''}></label>
      <label class="toggle"><span>Чекпоинты<small>можно продолжить с последнего лагеря</small></span><input type="checkbox" data-k="checkpoints" ${s.checkpoints ? 'checked' : ''}></label>
      ${eggsBlock()}
      <div class="credits">Музыка: cynicmusic, emmama, écrivain (OpenGameArt) · звуки: Kenney · всё CC0</div>
      <div class="results-buttons"><button data-a="close" class="primary">Готово</button></div></div></div>`;
    root.className = 'on';
    root.querySelectorAll('input').forEach((i) => i.addEventListener('change', () => { const st = { ...save.get().settings, [i.dataset.k]: i.checked }; save.set({ settings: st }); onSettings(st); }));
    root.querySelector('[data-a=close]').addEventListener('click', (e) => { e.stopPropagation(); title(); });
  }

  function hide() { root.className = ''; root.innerHTML = ''; }
  const visible = () => root.classList.contains('on');
  return { title, results, tent, bag, settings, hide, visible };
}
