// Game shell (DOM): title (mountain switcher + locked-until-reached checkpoint picker), results (MacBook 2-col voxel map),
// tent (wardrobe + characters), expedition bag, gifts, settings & badges.
import { EGGS, EGG_REWARD } from './eggs.js';
import { altitudeAt, biomeAt } from './world.js';
import { factFor, deathLine } from './facts.js';
import { save } from './save.js';
import { botAltitude, GIFT_EVERY_MS, GIFT_TOKENS, MORNING_TOKENS, BAG_COST, todayStr } from './personal.js';

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const isDesktop = () => window.innerWidth >= 820 && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

export const THEMES = [
  { id: 'alpine', label: '☀ День', title: 'Альпийский день' },
  { id: 'after_dark', label: '🌙 Ночь', title: 'После заката (налобник и звёзды)' },
  { id: 'alpenglow', label: '🌅 Закат', title: 'Закатный алый альпенглоу' },
  { id: 'aurora', label: '🌌 Сияние', title: 'Ночное северное сияние' },
];

export const BADGES = [
  { id: 'everest_7k', name: 'Выше 7 000 м', sub: 'Эверест' },
  { id: 'everest_summit', name: 'Вершина 8 848 м', sub: 'Эверест' },
  { id: 'k2_abruzzi', name: 'Ребро Абруцци', sub: 'K2 · 6 000 м' },
  { id: 'k2_pyramid', name: 'Чёрная пирамида', sub: 'K2 · 7 000 м' },
  { id: 'k2_bottleneck', name: 'Горлышко K2', sub: 'K2 · 8 000 м' },
  { id: 'k2_summit', name: 'Покорительница K2', sub: '8 611 м' },
  { id: 'avalanche_hero', name: 'Ушла от лавины', sub: 'Погоня' },
  { id: 'wind_shelter', name: 'В тени скалы', sub: 'Укрытие от ветра' },
  { id: 'axe_master', name: 'Мастер ледоруба', sub: 'Самозадержание' },
  { id: 'fork_explorer', name: 'Своя линия', sub: 'Развилка K2' },
];

const CHARACTERS = [
  { id: 'arailym', name: 'Арайлым' },
  { id: 'sherpa', name: 'Шерпа' },
  { id: 'yak', name: 'Як' },
  { id: 'dog', name: 'Пёс из лагеря' },
];

export function createShell({
  wardrobe, onStart, onMountain, onTheme, onOutfit, onCharacter, onSettings,
  sfx, eggs, onEgg, checkpoint, getMenuInfo, onWardrobe, onRouteMap,
}) {
  let logoTaps = 0, logoT = 0, currentScreen = null;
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
    currentScreen = 'title';
    const d = save.get();
    const m = d.mountain === 'k2' ? 'k2' : 'everest';
    const isK2 = m === 'k2';
    const bestLane = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    const bot = !isK2 ? botAltitude() : null;
    const g = giftReady();
    const desk = isDesktop();
    const info = getMenuInfo?.() || { cps: [], forecast: '' };
    const selBand = d.startCp?.[m] || 0;
    const validSel = info.cps.some((c) => c.band === selBand && c.unlocked) ? selBand : 0;
    const chosenCp = info.cps.find((c) => c.band === validSel) || info.cps[0];
    const startLabel = validSel > 0 && chosenCp ? `В путь · ${chosenCp.name}` : (isK2 ? 'В путь на K2' : 'В путь');

    const cpOptions = info.cps.map((c) => {
      const cls = c.band === validSel ? 'seg on' : c.unlocked ? 'seg' : 'seg locked';
      const titleAttr = c.unlocked ? `${c.name} (${fmt(c.alt)} м)` : `Откроется на высоте ${fmt(c.alt)} м`;
      return `<button type="button" class="${cls}" data-cp="${c.band}" ${c.unlocked ? '' : 'disabled'} title="${titleAttr}">
        <b>${c.unlocked ? '' : '🔒 '}${c.shortName || c.name}</b>
        <small>${fmt(c.alt)} м</small>
      </button>`;
    }).join('');

    const curTheme = d.theme || 'alpine';
    const themeBtns = THEMES.map((t) =>
      `<button type="button" data-theme="${t.id}" class="${curTheme === t.id ? 'on' : ''}" title="${t.title}">${t.label}</button>`
    ).join('');

    root.innerHTML = `
      <div class="screen title ${isK2 ? 'is-k2' : ''}">
        <div class="title-dock">
          <div class="title-head">
            <div class="logo"><span>Т</span><span>р</span><span>о</span><span>п</span><span>а</span></div>
            <div class="title-meta">
              <div class="subtitle">${isK2 ? 'K2 (Чогори) · Ребро Абруцци · сложный маршрут' : 'Эверест · Южное седло'}</div>
              <div class="stats-inline">
                <span>Рекорд: <b>${fmt(altitudeAt(bestLane, m))} м</b></span>
                ${bot ? `<span>Экспедиция: <b>${fmt(bot)} м</b></span>` : ''}
                ${(d.badges?.length || 0) > 0 ? `<span>Значки: <b>${d.badges.length}/${BADGES.length}</b></span>` : ''}
              </div>
            </div>
            <div class="segmented theme-switch" role="radiogroup" aria-label="Тема оформления">${themeBtns}</div>
          </div>

          <div class="segmented mtn-switch" role="tablist" aria-label="Выбор горы">
            <button type="button" data-m="everest" class="${!isK2 ? 'on' : ''}">Эверест · 8 848 м</button>
            <button type="button" data-m="k2" class="${isK2 ? 'on' : ''}">K2 · 8 611 м · сложный</button>
          </div>

          ${isK2 ? `<div class="k2-guide">
            <div class="k2-forecast">${info.forecast || 'Новый маршрут, случайные биомы и лагеря каждый забег'}</div>
            <div class="k2-tips">
              <span><b>⛏ Ледоруб (${desk ? 'Shift / E' : 'кнопка'})</b> — тормозит лёд и держит ветер</span>
              <span><b>🪨 Скалы</b> — укрытие от порывов</span>
              <span><b>↗ Развилки</b> — выбирай путь сам</span>
            </div>
          </div>` : ''}

          <div class="cp-picker-wrap">
            <div class="cp-label">Старт с чекпоинта <small>(открываются по мере подъёма)</small></div>
            <div class="cp-picker">${cpOptions}</div>
          </div>

          <div class="title-actions">
            <button type="button" data-a="play" class="primary start-btn">${startLabel}${desk ? ' <kbd>Пробел</kbd>' : ''}</button>
            <div class="title-buttons">
              <button type="button" data-a="tent">🧥 Гардероб</button>
              <button type="button" data-a="bag">🎒 Рюкзак <i>${d.tokens}</i></button>
              ${g.free || g.morning ? `<button type="button" data-a="gift" class="gift">🎁 Подарок</button>` : ''}
              ${!isK2 ? `<button type="button" data-a="mode" class="mode-btn">${d.mode === 'daily' ? 'Маршрут дня' : 'Свободный'}</button>` : ''}
              <button type="button" data-a="settings" aria-label="Настройки" title="Настройки">⚙</button>
            </div>
          </div>

          <div class="hint">${desk
            ? (isK2 ? 'WASD или стрелки — ход · Shift / E — ледоруб · Esc — пауза' : 'WASD или стрелки — ход · Пробел — старт · Esc — пауза')
            : 'Тап — шаг вперёд · свайп — в сторону или назад'}</div>
        </div>
      </div>`;
    root.className = 'on';
    root.querySelector('.title').addEventListener('click', (e) => {
      const thBtn = e.target.closest('button[data-theme]');
      if (thBtn) {
        e.stopPropagation(); sfx?.('ui');
        const nextT = thBtn.dataset.theme;
        if (nextT !== save.get().theme) { save.set({ theme: nextT }); onTheme?.(nextT); }
        title();
        return;
      }
      const mBtn = e.target.closest('button[data-m]');
      if (mBtn) {
        e.stopPropagation(); sfx?.('ui');
        const nextM = mBtn.dataset.m;
        if (nextM !== save.get().mountain) { save.set({ mountain: nextM }); onMountain?.(nextM); }
        title();
        return;
      }
      const cpBtn = e.target.closest('button[data-cp]');
      if (cpBtn && !cpBtn.disabled) {
        e.stopPropagation(); sfx?.('ui');
        const band = parseInt(cpBtn.dataset.cp, 10) || 0;
        const cur = save.get();
        save.set({ startCp: { ...(cur.startCp || {}), [m]: band } });
        title();
        return;
      }
      const a = e.target.closest('button')?.dataset.a;
      if (e.target.closest('.logo')) {
        // Easter egg: tap the logo five times quickly
        e.stopPropagation();
        const now = performance.now(); logoTaps = now - logoT < 900 ? logoTaps + 1 : 1; logoT = now;
        const logo = root.querySelector('.logo'); logo.classList.remove('wiggle'); void logo.offsetWidth; logo.classList.add('wiggle');
        if (logoTaps >= 5) { logoTaps = 0; logo.classList.add('love'); onEgg?.('logo'); } else sfx?.('ui');
        return;
      }
      if (a === 'play') { e.stopPropagation(); sfx?.('ui'); hide(); onStart({ band: validSel }); return; }
      if (a) {
        e.stopPropagation(); sfx?.('ui');
        if (a === 'tent') tent();
        if (a === 'bag') bag();
        if (a === 'gift') gift();
        if (a === 'settings') settings();
        if (a === 'mode') { save.set({ mode: save.get().mode === 'daily' ? 'free' : 'daily' }); onMountain?.(m); title(); }
        return;
      }
      // Clicking open canvas backdrop above the dock starts the climb
      if (!e.target.closest('.title-dock')) { hide(); onStart({ band: validSel }); }
    });
  }

  // ---------- results ----------
  function results(run) {
    currentScreen = 'results';
    const d = save.get();
    const m = run.mountain || d.mountain || 'everest';
    const isK2 = m === 'k2';
    const alt = altitudeAt(run.maxLane, m);
    const bestLane = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    const isBest = run.newBest;
    const cp = checkpoint?.();
    const biome = run.biome || biomeAt(run.maxLane, m);
    const desk = isDesktop();
    const newBadgesHtml = run.newBadges?.length
      ? `<div class="new-badges">${run.newBadges.map((b) => `<span>🏅 ${b.name}</span>`).join('')}</div>` : '';

    root.innerHTML = `
      <div class="screen results ${isK2 ? 'is-k2' : ''}">
        <div class="card results-card">
          <div class="results-map-col">
            <div class="route">
              <div class="route-slot"></div>
              <div class="route-bar">
                <div class="route-legend">
                  <span><i style="background:#E8578A"></i>Сейчас</span>
                  <span><i style="background:#F2C872"></i>Рекорд</span>
                  ${!isK2 ? '<span><i style="background:#5B8FD0"></i>Касым</span>' : ''}
                  ${!isK2 && botAltitude() ? '<span><i style="background:#E9C24F"></i>Экспедиция</span>' : ''}
                </div>
                <span class="route-drag-hint">${desk ? 'Потяни мышкой, чтобы покрутить гору' : 'Проведи пальцем по горе'}</span>
              </div>
            </div>
          </div>
          <div class="results-info-col">
            <div class="card-top">
              <div class="cause">${deathLine(run.cause)}</div>
              ${isBest ? '<div class="badge">Новый рекорд!</div>' : ''}
              ${run.summited ? `<div class="badge summit">${isK2 ? 'K2 · 8 611 м!' : 'Вершина!'}</div>` : ''}
            </div>
            <div class="card-alt">${fmt(alt)} <small>м</small></div>
            <div class="card-place">${isK2 ? 'K2 · ' : ''}${biome.name}</div>
            ${newBadgesHtml}
            <div class="card-rows">
              <div class="card-row"><span>Рекорд (${isK2 ? 'K2' : 'Эверест'})</span><b>${fmt(altitudeAt(bestLane, m))} м</b></div>
              <div class="card-row"><span>Флажки</span><b>+${run.tokens}</b></div>
              ${run.litter ? `<div class="card-row"><span>Чистая гора</span><b>+${run.litter}</b></div>` : ''}
            </div>
            <div class="fact">${factFor(biome.id, run.maxLane)}</div>
            <div class="results-buttons">
              <button type="button" data-a="again" class="primary">${isK2 ? 'Новый забег на K2' : 'Ещё раз'}${desk ? ' <kbd>↵</kbd>' : ''}</button>
              ${cp ? `<button type="button" data-a="cp">▶ С чекпоинта: ${cp.name}</button>` : ''}
              <button type="button" data-a="tent">🧥 Гардероб</button>
              <button type="button" data-a="home">Меню и выбор лагеря</button>
            </div>
          </div>
        </div>
      </div>`;
    root.className = 'on';
    onRouteMap?.(root.querySelector('.route-slot'), { ...run, mountain: m });
    root.querySelector('.results').addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'tent') { sfx?.('ui'); tent(); return; }
      if (a === 'home') { sfx?.('ui'); title(); return; }
      if (a === 'cp') { sfx?.('ui'); hide(); onStart({ resumeCp: true }); return; }
      if (a === 'again') { sfx?.('ui'); hide(); onStart({ band: 0 }); }
    });
  }

  // ---------- wardrobe (full-screen 3D, see wardrobe.js) ----------
  let activeSlot = 'outer';
  function tent(slot) { currentScreen = 'tent'; hide(); onWardrobe?.(slot || activeSlot); }

  // ---------- expedition bag (unlock machine) ----------
  function bag(reveal = null) {
    currentScreen = 'bag';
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
      if (b.dataset.a === 'wear' && reveal) { const outfit = { ...(save.get().outfit || {}), [reveal.slot]: reveal.id }; save.set({ outfit, character: 'arailym' }); onCharacter('arailym'); onOutfit(outfit); activeSlot = reveal.slot; tent(reveal.slot); }
      if (b.dataset.a === 'play-as' && reveal) { save.set({ character: reveal.id }); onCharacter(reveal.id); title(); }
    });
  }

  // ---------- gifts ----------
  function gift() {
    currentScreen = 'gift';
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

  function badgesBlock() {
    const got = save.get().badges || [];
    return `<div class="eggs badges-box"><div class="eggs-head">Значки экспедиции <b>${got.length} / ${BADGES.length}</b></div>
      <div class="eggs-list">${BADGES.map((b) => got.includes(b.id) ? `<span class="got" title="${b.sub}">🏅 ${b.name}</span>` : `<span title="${b.sub}">${b.name}</span>`).join('')}</div></div>`;
  }

  function eggsBlock() {
    if (!eggs) return '';
    const got = eggs.list();
    return `<div class="eggs"><div class="eggs-head">Пасхалки <b>${got.length} / ${EGGS.length}</b></div>
      <div class="eggs-list">${EGGS.map((e) => got.includes(e.id) ? `<span class="got">${e.name}</span>` : '<span>???</span>').join('')}</div>
      ${got.length < EGGS.length ? '<div class="eggs-hint">спрятаны на тропе, внизу, в меню и в гардеробе</div>' : `<div class="eggs-hint">все найдены · +${EGG_REWARD} флажков получены</div>`}</div>`;
  }

  // ---------- settings ----------
  function settings() {
    currentScreen = 'settings';
    const s = save.get().settings;
    root.innerHTML = `<div class="screen bag"><div class="card bag-card settings-card">
      <div class="bag-title">Настройки</div>
      <label class="toggle"><span>Звук</span><input type="checkbox" data-k="sound" ${s.sound ? 'checked' : ''}></label>
      <label class="toggle"><span>Музыка</span><input type="checkbox" data-k="music" ${s.music !== false ? 'checked' : ''}></label>
      <label class="toggle"><span>Тряска и вспышки</span><input type="checkbox" data-k="motion" ${s.motion ? 'checked' : ''}></label>
      <label class="toggle"><span>Кнопка «С чекпоинта» после гибели<small>чекпоинты в главном меню открываются всегда по мере подъёма</small></span><input type="checkbox" data-k="checkpoints" ${s.checkpoints ? 'checked' : ''}></label>
      ${badgesBlock()}
      ${eggsBlock()}
      <div class="credits">Музыка: cynicmusic, emmama, écrivain (OpenGameArt) · звуки: Kenney · всё CC0</div>
      <div class="results-buttons"><button data-a="close" class="primary">Готово</button></div></div></div>`;
    root.className = 'on';
    root.querySelectorAll('input').forEach((i) => i.addEventListener('change', () => { const st = { ...save.get().settings, [i.dataset.k]: i.checked }; save.set({ settings: st }); onSettings(st); }));
    root.querySelector('[data-a=close]').addEventListener('click', (e) => { e.stopPropagation(); title(); });
  }

  function hide() { root.className = ''; root.innerHTML = ''; currentScreen = null; }
  const visible = () => root.classList.contains('on');
  const screen = () => currentScreen;
  return { title, results, tent, bag, settings, hide, visible, screen, isUnlocked };
}
