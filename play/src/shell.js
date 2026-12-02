// Game shell (DOM): title (mountain switcher + locked-until-reached checkpoint picker), results (MacBook 2-col voxel map),
// tent (wardrobe + characters), expedition bag, gifts, settings & badges.
import { EGGS, EGG_REWARD } from './eggs.js';
import { altitudeAt, biomeAt } from './world.js';
import { factFor, deathLine } from './facts.js';
import { save } from './save.js';
import { GIFT_EVERY_MS, GIFT_TOKENS, MORNING_TOKENS, BAG_COST, todayStr, KASYM_BEST_LANE, MAP_COLORS, partnerColor } from './personal.js';
import { giftNotePresets } from './campcards.js';

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rivalGenitive = (id) => (id === 'kasym' ? 'Касыма' : 'Арайлым');
const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many; };
// legend chip under the 3D map: coloured pin + name + altitude
const legendChip = (color, name, alt) => `<span class="lg-chip" style="--c:${color}"><i aria-hidden="true"></i>${esc(name)}<b>${fmt(alt)}&nbsp;м</b></span>`;
// five-colour prayer-flag token, drawn small for the run rewards
const FLAG_TOKEN = '<svg class="loot-ic" viewBox="0 0 15 12" aria-hidden="true"><path d="M0 1h15" stroke="#8C6A4A" stroke-width="1.2"/><rect x=".5" y="2" width="2.4" height="6" fill="#4A7FC8"/><rect x="3.4" y="2" width="2.4" height="6" fill="#F4F1EA" stroke="#D8CFC0" stroke-width=".5"/><rect x="6.3" y="2" width="2.4" height="6" fill="#D4574E"/><rect x="9.2" y="2" width="2.4" height="6" fill="#6BA368"/><rect x="12.1" y="2" width="2.4" height="6" fill="#E9C24F"/></svg>';
const isDesktop = () => window.innerWidth >= 820 && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

export const THEMES = [
  { id: 'alpine', name: 'День', label: '☀ День', title: 'Альпийский день' },
  { id: 'after_dark', name: 'Ночь', label: '🌙 Ночь', title: 'После заката (налобник и звёзды)' },
  { id: 'alpenglow', name: 'Закат', label: '🌅 Закат', title: 'Закатный алый альпенглоу' },
  { id: 'aurora', name: 'Сияние', label: '🌌 Сияние', title: 'Ночное северное сияние' },
];

// Small crisp SVG icons (currentColor) for the corner theme toggle and the voxel-stepped mountain picker.
const THEME_ICONS = {
  alpine: '<svg class="th-ic" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="3.6" fill="currentColor"/><path d="M10 1.8v2.4M10 15.8v2.4M1.8 10h2.4M15.8 10h2.4M4.2 4.2l1.7 1.7M14.1 14.1l1.7 1.7M4.2 15.8l1.7-1.7M14.1 5.9l1.7-1.7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none"/></svg>',
  after_dark: '<svg class="th-ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.6 2.4a7.6 7.6 0 1 0 5 12.4 6.2 6.2 0 0 1-5-12.4z" fill="currentColor"/><circle cx="15.6" cy="4.4" r="1" fill="currentColor"/></svg>',
  alpenglow: '<svg class="th-ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M4.4 13.4a5.6 5.6 0 0 1 11.2 0z" fill="currentColor"/><path d="M1.8 16.4h16.4M10 2.6v2.2M3.9 6.3l1.5 1.5M16.1 6.3l-1.5 1.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none"/></svg>',
  aurora: '<svg class="th-ic" viewBox="0 0 20 20" aria-hidden="true"><path d="M1.8 11.6c2.6-5.2 5.4 1.6 8-2.8s5.6-3.6 8.4-1.8M1.8 16c2.6-4 5.4 1.2 8-2.2s5.6-2.8 8.4-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><circle cx="5" cy="4" r="1.1" fill="currentColor"/><circle cx="14.6" cy="2.8" r=".9" fill="currentColor"/></svg>',
};
const CUP_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2.4h10v4.4a5 5 0 0 1-10 0z" fill="currentColor"/><path d="M5.2 4.2H2.7v1.5a3.3 3.3 0 0 0 3.1 3.3M14.8 4.2h2.5v1.5a3.3 3.3 0 0 1-3.1 3.3" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/><path d="M8.5 11.3h3v3.2h-3zM5.8 15.2h8.4v2.4H5.8z" fill="currentColor"/></svg>';
const BARS_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="8.5" width="3.2" height="6" rx="1" fill="currentColor"/><rect x="6.4" y="5" width="3.2" height="9.5" rx="1" fill="currentColor"/><rect x="11.3" y="1.5" width="3.2" height="13" rx="1" fill="currentColor"/></svg>';
const MTN_ICONS = {
  everest: '<svg class="mtn-ic" viewBox="0 0 40 24" aria-hidden="true"><path class="rk" d="M0 24v-4h4v-4h4v-2h4v-4h4V6h4V3h4v4h3v4h4v3h4v4h5v6z"/><path class="sn" d="M16 10V6h4V3h4v4h3v4h-3V9h-4v3h-2v-2z"/></svg>',
  k2: '<svg class="mtn-ic" viewBox="0 0 40 24" aria-hidden="true"><path class="rk" d="M4 24v-3h4v-4h4v-4h3V9h3V4h2V1h2v3h2v5h3v4h3v4h3v4h3v3z"/><path class="sn" d="M15 13V9h3V4h2V1h2v3h2v5h3v4h-3v-2h-3v3h-3v-2z"/></svg>',
};

export const BADGES = [
  { id: 'everest_7k', name: 'Выше 7 000 м', sub: 'Эверест' },
  { id: 'everest_summit', name: 'Вершина 8 848 м', sub: 'Эверест' },
  { id: 'summit_postcard', name: 'Открытка с вершины', sub: 'Два флага на 8 848 м' },
  { id: 'k2_abruzzi', name: 'Ребро Абруцци', sub: 'K2 · 6 000 м' },
  { id: 'k2_pyramid', name: 'Чёрная пирамида', sub: 'K2 · 7 000 м' },
  { id: 'k2_bottleneck', name: 'Горлышко K2', sub: 'K2 · 8 000 м' },
  { id: 'k2_summit', name: 'Покорительница K2', sub: '8 611 м' },
  { id: 'avalanche_hero', name: 'Ушла от лавины', sub: 'Погоня' },
  { id: 'wind_shelter', name: 'В тени скалы', sub: 'Укрытие от ветра' },
  { id: 'axe_master', name: 'Мастер ледоруба', sub: 'Самозадержание' },
  { id: 'fork_explorer', name: 'Своя линия', sub: 'Развилка K2' },
  { id: 'clean_mountain', name: 'Чистая гора', sub: '5 мусора за забег' },
  { id: 'mountain_keeper', name: 'Хранительница гор', sub: '30 мусора всего' },
];

const CHARACTERS = [
  { id: 'arailym', name: 'Арайлым' },
  { id: 'kasym', name: 'Касым' },
  { id: 'sherpa', name: 'Шерпа' },
  { id: 'yak', name: 'Як' },
  { id: 'dog', name: 'Пёс из лагеря' },
];
const KASYM_WARDROBE_FREE = new Set([
  'sweatshirt_brown', 'sweatshirt_grey', 'striped_ls', 'shirt_gingham', 'tee_white',
  'jeans_charcoal', 'pants_plaid', 'sweatpants_oat', 'jorts_denim',
  'crocs_cream', 'wrist_brace', 'sling_olive', 'bouquet_flowers',
]);

export function createShell({
  wardrobe, onStart, onMountain, k2Unlocked, onTheme, onOutfit, onCharacter, onSettings,
  onProfile, getRival, getSyncStatus, getThumb, onCampGiftFromResults, onCheckpoint, onHome,
  sfx, eggs, onEgg, checkpoint, getMenuInfo, onWardrobe, onRouteMap,
}) {
  let logoTaps = 0, logoT = 0, currentScreen = null;
  const root = document.createElement('div');
  root.id = 'shell';
  document.body.appendChild(root);
  const defaults = new Set([...Object.values(wardrobe.outfits.default), ...KASYM_WARDROBE_FREE]);
  const itemLabel = (id) => (id === 'none' ? 'Без' : wardrobe.itemsById.get(id)?.label_ru || id);

  // unlock pool: every wardrobe item not in the default/free set + extra animal/Sherpa characters
  // (eco_parka is exclusive to the «Чистая гора» 25-litter milestone, never sold in the shop)
  function pool() {
    const items = [];
    for (const [slot, ids] of Object.entries(wardrobe.outfits.slots)) {
      if (slot === 'jewelry' || slot === 'hair') continue;
      for (const id of ids) if (id !== 'none' && id !== 'eco_parka' && !defaults.has(id)) items.push({ id, kind: 'item', slot, name: itemLabel(id) });
    }
    for (const c of CHARACTERS) if (c.id !== 'arailym' && c.id !== 'kasym') items.push({ id: c.id, kind: 'char', name: c.name });
    return items;
  }
  const isUnlocked = (id) => {
    if (id === 'eco_parka') return (save.get().litter || 0) >= 25 || save.get().unlocked.includes(id);
    return id === 'none' || id === 'arailym' || id === 'kasym' || defaults.has(id) || save.get().unlocked.includes(id);
  };

  function giftReady() {
    const d = save.get(); const now = Date.now();
    const morning = new Date().getHours() < 12 && d.lastMorningGift !== todayStr();
    return { free: now - d.lastGift >= GIFT_EVERY_MS, morning };
  }


  // ---------- title ----------
  // No card: the controls float over the live voxel trail. Top: wordmark + mountain picker, theme icons in the corner.
  // Bottom: K2 note, checkpoint pill (opens a camp-map popover), the Play button and a dock of secondary actions.
  let titleBand = 0, resultsBand = 0;
  const startFromTitle = () => { sfx?.('ui'); hide(); onStart({ band: titleBand }); };
  const restartFromResults = () => { sfx?.('ui'); hide(); onStart({ band: resultsBand }); };
  const cpWrap = () => root.querySelector('.cp-wrap');
  function setCpOpen(open) {
    const w = cpWrap(); if (!w) return;
    w.classList.toggle('open', open);
    w.querySelector('.cp-pill')?.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      const trail = w.querySelector('.cp-trail');
      const sel = w.querySelector('.cp-row.on');
      if (trail && sel) trail.scrollTop = Math.max(0, sel.offsetTop - trail.clientHeight + sel.offsetHeight + 24);
    }
  }
  // Space starts the climb from the title or restarts from results (Enter is handled in main.js); Esc closes the camp map.
  // Capture phase + stopPropagation so the same Space press does not also make her hop.
  window.addEventListener('keydown', (e) => {
    if (!visible()) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
    if (currentScreen === 'results') {
      if (e.code === 'Space' && !e.repeat) {
        const focused = document.activeElement;
        if (focused && focused.tagName === 'BUTTON' && root.contains(focused) && focused.dataset.a !== 'again') return;
        e.preventDefault(); e.stopPropagation();
        restartFromResults();
      }
      return;
    }
    if (currentScreen !== 'title') return;
    const open = !!root.querySelector('.cp-wrap.open');
    if (e.code === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setCpOpen(false); return; }
    if (e.code !== 'Space' || e.repeat) return;
    const focused = document.activeElement;
    if (focused && focused.tagName === 'BUTTON' && root.contains(focused) && focused.dataset.a !== 'play') return; // let Space press a focused button
    e.preventDefault(); e.stopPropagation();
    if (open) { setCpOpen(false); return; }
    startFromTitle();
  }, true);

  function title() {
    currentScreen = 'title';
    const d = save.get();
    const k2Open = k2Unlocked ? !!k2Unlocked() : false;
    const m = d.mountain === 'k2' && k2Open ? 'k2' : 'everest';
    const isK2 = m === 'k2';
    const bestLane = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    const g = giftReady();
    const desk = isDesktop();
    const info = getMenuInfo?.() || { cps: [], forecast: '' };
    const selBand = d.startCp?.[m] || 0;
    const validSel = info.cps.some((c) => c.band === selBand && c.unlocked) ? selBand : 0;
    titleBand = validSel;
    const chosenCp = info.cps.find((c) => c.band === validSel) || info.cps[0] || { shortName: 'База', name: 'Базовый лагерь', alt: 0 };
    const openCount = info.cps.filter((c) => c.unlocked).length;

    // camp map: highest camp on top, base at the bottom next to the pill, like the trail itself
    const cpRows = info.cps.slice().reverse().map((c) => {
      const on = c.band === validSel;
      const cls = on ? 'cp-row on' : c.unlocked ? 'cp-row' : 'cp-row locked';
      const tip = c.unlocked ? `${c.name} · ${fmt(c.alt)} м` : `Откроется, когда поднимешься до ${fmt(c.alt)} м`;
      return `<button type="button" class="${cls}" data-cp="${c.band}" role="option" aria-selected="${on}" ${c.unlocked ? '' : 'disabled'} title="${tip}">
        <i class="cp-node" aria-hidden="true"></i>
        <span class="cp-name">${c.band === 0 ? (isK2 ? 'Базовый лагерь K2' : 'Базовый лагерь') : c.name}</span>
        ${c.unlocked ? '' : '<span class="cp-lock" aria-label="закрыт">🔒</span>'}
        <span class="cp-alt">${fmt(c.alt)} м</span>
      </button>`;
    }).join('');

    const curTheme = THEMES.some((t) => t.id === d.theme) ? d.theme : 'alpine';
    const themeBtns = THEMES.map((t) => {
      const on = curTheme === t.id;
      return `<button type="button" data-theme="${t.id}" class="th-btn${on ? ' on' : ''}" role="radio" aria-checked="${on}" aria-label="${t.name}" title="${t.name} — ${t.title}">${THEME_ICONS[t.id]}<span class="th-lb">${t.name}</span></button>`;
    }).join('');

    const forecast = (info.forecast || '')
      .replace(/^На этот забег выпали:\s*/, '')
      .replace(/\s*\(([^)]+)\)\s*$/, ' · $1')
      .replace(/(\d) /g, '$1\u00A0'); // keep "2 лавины" on one line
    const k2Note = isK2 ? `<div class="k2-note t-ui" title="Скалы — укрытие от порывов · на развилках выбирай путь сам">
        <span class="k2-roll"><b>🎲 Этот забег:</b> ${forecast || 'новые биомы и лагеря каждый раз'}</span>
        <span class="k2-axe">⛏ ${desk ? '<kbd>Shift</kbd>/<kbd>E</kbd>' : 'кнопка'} — ледоруб</span>
      </div>` : '';

    // one crisp record pill; the full journal (map, partner, badges) lives in the Stats modal
    const bestAlt = fmt(altitudeAt(bestLane, m));
    const recPill = `<button type="button" data-a="stats" class="rec-pill t-ui" aria-label="Рекорд ${bestAlt} м · открыть статистику" title="Рекорды, связка и значки">
        <span class="rec-cup" aria-hidden="true">${CUP_ICON}</span>
        <span class="rec-num">${bestAlt}<small>м</small></span>
        <span class="rec-more">${BARS_ICON}<span class="rec-lb">Статистика</span></span>
      </button>`;

    const me = save.profile();
    const profSwitch = `<div class="t-prof t-ui" role="radiogroup" aria-label="Кто играет">
      <button type="button" data-prof="arailym" class="tp-btn${me === 'arailym' ? ' on' : ''}" role="radio" aria-checked="${me === 'arailym'}"><i class="tp-dot" style="background:#E87A9E"></i>Арайлым</button>
      <button type="button" data-prof="kasym" class="tp-btn${me === 'kasym' ? ' on' : ''}" role="radio" aria-checked="${me === 'kasym'}"><i class="tp-dot" style="background:#5B8FD0"></i>Касым</button>
    </div>`;

    root.innerHTML = `
      <div class="screen title ${isK2 ? 'is-k2' : ''}">
        <div class="t-fade top" aria-hidden="true"></div>
        <div class="t-fade bottom" aria-hidden="true"></div>

        <header class="t-top">
          <div class="logo t-ui" title="Тропа"><span>Т</span><span>р</span><span>о</span><span>п</span><span>а</span></div>
          <div class="mtn-pick t-ui" role="tablist" aria-label="Выбор горы">
            <button type="button" data-m="everest" class="mtn${!isK2 ? ' on' : ''}" role="tab" aria-selected="${!isK2}">
              ${MTN_ICONS.everest}<span class="mtn-txt"><b>Эверест</b><small>8 848 м</small></span>
            </button>
            <button type="button" data-m="k2" class="mtn${isK2 ? ' on' : ''}${k2Open ? '' : ' locked'}" role="tab" aria-selected="${isK2}" aria-disabled="${!k2Open}" title="${k2Open ? 'K2 · 8 611 м · сложный маршрут' : 'Откроется на Южном седле Эвереста (7 950 м)'}">
              ${MTN_ICONS.k2}<span class="mtn-txt"><b>K2 ${k2Open ? '<em>сложный</em>' : '<em>🔒 7 950 м</em>'}</b><small>${k2Open ? '8 611 м' : 'Южное седло'}</small></span>
            </button>
          </div>
          <div class="mtn-lock-note t-ui" id="mtn-lock-note" aria-live="polite"></div>
          ${recPill}
          <div class="t-corner">
            ${profSwitch}
            <div class="t-themes t-ui" role="radiogroup" aria-label="Тема оформления">${themeBtns}</div>
          </div>
        </header>

        <footer class="t-bottom">
          ${k2Note}
          <div class="t-start t-ui">
            <div class="cp-wrap">
              <button type="button" class="cp-pill" aria-haspopup="listbox" aria-expanded="false" title="Откуда стартовать">
                <span class="cp-pin" aria-hidden="true">⛺</span>
                <span class="cp-pill-txt">Старт: <b>${chosenCp.shortName || chosenCp.name}</b> · ${fmt(chosenCp.alt)} м</span>
                <span class="cp-count">${openCount}/${info.cps.length}</span>
                <span class="chev" aria-hidden="true"></span>
              </button>
              <div class="cp-pop" role="listbox" aria-label="Старт с лагеря">
                <div class="cp-pop-head"><b>Откуда стартуем?</b><small>Лагеря открываются, когда до них дойдёшь</small></div>
                <div class="cp-trail">${cpRows}</div>
              </div>
            </div>
            <button type="button" data-a="play" class="play-btn">
              <span class="play-ic" aria-hidden="true"></span>
              <span>${isK2 ? 'В путь на K2' : 'В путь'}</span>
              ${desk ? '<kbd>Пробел</kbd>' : ''}
            </button>
          </div>
          <nav class="t-dock t-ui" aria-label="Меню">
            <button type="button" data-a="tent" class="dock-btn"><span class="ic">🧥</span><span class="lb">Гардероб</span></button>
            <button type="button" data-a="bag" class="dock-btn"><span class="ic">⛺<i class="cnt">${d.tokens}</i></span><span class="lb">Лавка</span></button>
            ${g.free || g.morning ? '<button type="button" data-a="gift" class="dock-btn gift"><span class="ic">🎁</span><span class="lb">Подарок</span></button>' : ''}
            ${!isK2 ? `<button type="button" data-a="mode" class="dock-btn mode-btn" title="Переключить: маршрут дня или свободный"><span class="ic">${d.mode === 'daily' ? '📅' : '🧭'}</span><span class="lb">${d.mode === 'daily' ? 'Маршрут дня' : 'Свободный'}</span></button>` : ''}
            <button type="button" data-a="settings" class="dock-btn"><span class="ic ic-gear">⚙</span><span class="lb">Настройки</span></button>
          </nav>
          <div class="hint">${desk
            ? 'WASD или стрелки — ход · R — мгновенный повтор · Esc — пауза'
            : 'Тап — шаг вперёд · свайп — в сторону или назад'}</div>
        </footer>
      </div>`;
    root.className = 'on';
    root.querySelector('.title').addEventListener('click', (e) => {
      const pBtn = e.target.closest('button[data-prof]');
      if (pBtn) {
        e.stopPropagation();
        const nextP = pBtn.dataset.prof;
        if (nextP !== save.profile()) { sfx?.('ui'); onProfile?.(nextP); }
        title();
        return;
      }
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
        e.stopPropagation();
        const nextM = mBtn.dataset.m;
        if (nextM === 'k2' && !k2Open) {
          sfx?.('bump');
          const note = root.querySelector('#mtn-lock-note');
          if (note) {
            note.textContent = '🔒 K2 откроется на Южном седле Эвереста (7 950 м)';
            note.classList.add('on');
            clearTimeout(note._t);
            note._t = setTimeout(() => note.classList.remove('on'), 3200);
          }
          return;
        }
        sfx?.('ui');
        if (nextM !== save.get().mountain) { save.set({ mountain: nextM }); onMountain?.(nextM); }
        title();
        return;
      }
      if (e.target.closest('.cp-pill')) {
        e.stopPropagation(); sfx?.('ui');
        setCpOpen(!cpWrap().classList.contains('open'));
        return;
      }
      const cpBtn = e.target.closest('button[data-cp]');
      if (cpBtn) {
        e.stopPropagation();
        if (cpBtn.disabled) return;
        sfx?.('ui');
        const band = parseInt(cpBtn.dataset.cp, 10) || 0;
        const cur = save.get();
        save.set({ startCp: { ...(cur.startCp || {}), [m]: band } });
        onCheckpoint?.(band);
        title();
        return;
      }
      if (e.target.closest('.cp-pop')) { e.stopPropagation(); return; }
      // an open camp map closes on any outside click instead of starting the climb
      if (cpWrap()?.classList.contains('open')) { e.stopPropagation(); setCpOpen(false); return; }
      const a = e.target.closest('button')?.dataset.a;
      if (e.target.closest('.logo')) {
        // Easter egg: tap the logo five times quickly
        e.stopPropagation();
        const now = performance.now(); logoTaps = now - logoT < 900 ? logoTaps + 1 : 1; logoT = now;
        const logo = root.querySelector('.logo'); logo.classList.remove('wiggle'); void logo.offsetWidth; logo.classList.add('wiggle');
        if (logoTaps >= 5) { logoTaps = 0; logo.classList.add('love'); onEgg?.('logo'); } else sfx?.('ui');
        return;
      }
      if (a === 'play') { e.stopPropagation(); startFromTitle(); return; }
      if (a) {
        e.stopPropagation(); sfx?.('ui');
        if (a === 'tent') tent();
        if (a === 'bag') bag();
        if (a === 'gift') gift();
        if (a === 'settings') settings();
        if (a === 'stats') stats(m);
        if (a === 'mode') { save.set({ mode: save.get().mode === 'daily' ? 'free' : 'daily' }); onMountain?.(m); title(); }
        return;
      }
      // Clicking the open trail (anywhere outside the controls) starts the climb
      if (!e.target.closest('.t-ui')) { e.stopPropagation(); hide(); onStart({ band: titleBand }); }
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
    const biome = run.biome || biomeAt(run.maxLane, m);
    const desk = isDesktop();
    const stamps = [
      isBest ? '<div class="stamp">Новый рекорд!</div>' : '',
      run.unlockedK2 ? '<div class="stamp summit">K2 открыта!</div>' : '',
      run.summitPlanted ? '<div class="stamp summit">Открытка с вершины</div>' : (run.summited ? `<div class="stamp summit">${isK2 ? 'K2 · 8 611 м!' : 'Вершина!'}</div>` : ''),
    ].join('');

    const info = getMenuInfo?.() || { cps: [] };
    const savedBand = Number(d.startCp?.[m]) || 0;
    const chosenCp = info.cps.find((c) => c.band === savedBand && c.unlocked) || info.cps[0] || { band: 0, shortName: 'База', name: 'Базовый лагерь' };
    resultsBand = chosenCp.band || 0;
    const againLabel = resultsBand > 0
      ? `Ещё раз · ${chosenCp.shortName || chosenCp.name}`
      : (isK2 ? 'Новый забег на K2' : 'Ещё раз');
    const partner = mapPartner(m);
    const bestAlt = altitudeAt(Math.max(bestLane, run.maxLane), m);
    const toBest = bestAlt - alt;
    // one fact per run, even if the card re-renders (gift modal, partner sync)
    const fact = run.fact || (run.fact = factFor(biome.id, run.maxLane));
    const loot = [
      run.tokens ? `<span class="loot-it">${FLAG_TOKEN}<b>+${run.tokens}</b>${plural(run.tokens, 'флажок', 'флажка', 'флажков')}</span>` : '',
      run.litter ? `<span class="loot-it"><i class="loot-em" aria-hidden="true">🌿</i><b>+${run.litter}</b>чистая гора</span>` : '',
      ...(run.newBadges || []).map((b) => `<span class="loot-it badge" title="${esc(b.sub || '')}"><i class="loot-em" aria-hidden="true">🏅</i>${esc(b.name)}</span>`),
    ].filter(Boolean).join('');
    root.innerHTML = `
      <div class="screen results ${isK2 ? 'is-k2' : ''}">
        <div class="card results-card">
          <div class="results-map-col">
            <div class="route">
              <div class="route-tag">${MTN_ICONS[isK2 ? 'k2' : 'everest']}<span>${isK2 ? 'K2 · Ребро Абруцци' : 'Эверест · Южное седло'}</span></div>
              <div class="route-slot"></div>
              <div class="route-bar">
                <div class="route-legend">
                  ${legendChip(MAP_COLORS.now, 'Сейчас', alt)}
                  ${isBest ? '' : legendChip(MAP_COLORS.best, 'Рекорд', bestAlt)}
                  ${partner ? legendChip(partner.color, partner.name, partner.alt) : ''}
                </div>
                <span class="route-drag-hint">${desk ? '↻ Потяни мышкой, чтобы покрутить гору' : '↻ Проведи пальцем по горе'}</span>
              </div>
            </div>
          </div>
          <div class="results-info-col">
            ${stamps ? `<div class="stamps">${stamps}</div>` : ''}
            <div class="cause">${deathLine(run.cause)}</div>
            <div class="card-alt">${fmt(alt)}<small>м</small></div>
            <div class="alt-sub">
              <span class="place-pill"><i aria-hidden="true"></i>${isK2 ? 'K2 · ' : ''}${esc(biome.name)}</span>
              ${!isBest && toBest > 0 ? `<span class="to-best">до рекорда <b>${fmt(toBest)}&nbsp;м</b></span>` : ''}
            </div>
            ${loot ? `<div class="loot">${loot}</div>` : ''}
            <div class="fact-note">
              <span class="fn-stamp" aria-hidden="true">${MTN_ICONS[isK2 ? 'k2' : 'everest']}</span>
              <p>${esc(fact)}</p>
            </div>
            <div class="results-buttons">
              <button type="button" data-a="again" class="primary again-btn">${againLabel}${desk ? ' <kbd>R</kbd>' : ''}</button>
              ${run.unlockedK2 ? '<button type="button" data-a="go-k2" class="primary">🏔 Попробовать K2</button>' : ''}
              ${run.giftCamp ? `<button type="button" data-a="camp-gift" class="results-gift-btn">🎁 Оставить подарок для ${rivalGenitive(save.rival())} · ${esc(run.giftCamp.name)}</button>` : ''}
              <div class="results-sec">
                <button type="button" data-a="tent">🧥 Гардероб</button>
                <button type="button" data-a="home" title="Меню и выбор лагеря">⛺ Меню</button>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    root.className = 'on';
    onRouteMap?.(root.querySelector('.route-slot'), { ...run, mountain: m, partner });
    root.querySelector('.results').addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'tent') { sfx?.('ui'); tent(); return; }
      if (a === 'home') { sfx?.('ui'); onHome?.(); title(); return; }
      if (a === 'camp-gift' && run.giftCamp) { sfx?.('ui'); onCampGiftFromResults?.(run.giftCamp, run); return; }
      if (a === 'go-k2') { sfx?.('ui'); save.set({ mountain: 'k2' }); onMountain?.('k2'); hide(); onStart({ mountain: 'k2', band: 0 }); return; }
      if (a === 'again') { restartFromResults(); }
    });
  }

  // Partner flag on the 3D map: synced best, else Касым's hand-set Everest flag (shown to Арайлым only)
  function mapPartner(m) {
    const isK2 = m === 'k2';
    const rival = getRival?.();
    if (rival) {
      const lane = (isK2 ? rival.bestK2 : rival.best) || 0;
      return lane > 4 ? { id: rival.id, name: rival.name, color: partnerColor(rival.id), alt: altitudeAt(lane, m) } : null;
    }
    if (!isK2 && save.profile() !== 'kasym' && KASYM_BEST_LANE > 4) return { id: 'kasym', name: 'Касым', color: partnerColor('kasym'), alt: altitudeAt(KASYM_BEST_LANE, m) };
    return null;
  }

  // Summit Postcard keepsake (shop shelf + Stats modal)
  function postcardBlock(d) {
    if (!(d.badges || []).includes('summit_postcard')) return '';
    const date = d.summitPostcardAt ? new Date(d.summitPostcardAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    return `
      <div class="postcard-keepsake">
        <div class="pk-flags" aria-hidden="true"><span></span><span></span></div>
        <div class="pk-txt">
          <b>Открытка с вершины · 8 848 м</b>
          <span>Два флага на крыше мира${date ? ` · ${esc(date)}` : ''}</span>
        </div>
      </div>`;
  }

  // ---------- stats: the same rotatable voxel map as results + records, partner, runs, badges ----------
  let statsM = null;
  function stats(viewM) {
    currentScreen = 'stats';
    const d = save.get();
    const k2Open = k2Unlocked ? !!k2Unlocked() : false;
    let m = viewM || statsM || (d.mountain === 'k2' ? 'k2' : 'everest');
    if (m === 'k2' && !k2Open) m = 'everest';
    statsM = m;
    const isK2 = m === 'k2';
    const desk = isDesktop();
    const bestLane = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    const bestAlt = altitudeAt(bestLane, m);
    const baseAlt = altitudeAt(0, m);
    const summitAlt = isK2 ? 8611 : 8848;
    const me = save.profile();
    const myName = me === 'kasym' ? 'Касым' : 'Арайлым';
    const myColor = me === 'kasym' ? '#5B8FD0' : '#E87A9E';
    const rival = getRival?.();
    const partner = mapPartner(m);
    const rivAlt = partner ? partner.alt : null;
    const got = d.badges || [];
    const pct = (alt) => Math.max(3, Math.min(100, ((alt - baseAlt) / (summitAlt - baseAlt)) * 100)).toFixed(1);

    const tile = (id) => {
      const k2 = id === 'k2';
      if (k2 && !k2Open) {
        return `<div class="sm-tile locked" title="Откроется на Южном седле Эвереста (7 950 м)">
          ${MTN_ICONS.k2}<span class="sm-txt"><small>K2</small><b>🔒</b><small>откроется на 7 950 м</small></span></div>`;
      }
      const lane = k2 ? (d.bestK2 || 0) : (d.best || 0);
      const on = id === m;
      return `<button type="button" class="sm-tile${on ? ' on' : ''}" data-sm="${id}" aria-pressed="${on}" title="Показать на карте">
        ${MTN_ICONS[id]}<span class="sm-txt"><small>${k2 ? 'K2' : 'Эверест'}</small><b>${fmt(altitudeAt(lane, id))} м</b><small>${esc(biomeAt(lane, id).name)}</small></span></button>`;
    };

    let diffLine = '';
    if (rivAlt != null) {
      const diff = bestAlt - rivAlt;
      diffLine = diff > 0 ? `Ты впереди на ${fmt(diff)} м` : diff < 0 ? `До рекорда ${rivalGenitive(partner.id || save.rival())} ${fmt(-diff)} м` : 'Вровень';
    }
    const cmpRow = (name, color, alt) => `<div class="cmp-row">
        <span class="cmp-nm"><i style="background:${color}"></i>${esc(name)}</span>
        <span class="cmp-bar"><u style="width:${pct(alt)}%;background:${color}"></u></span>
        <b>${fmt(alt)} м</b>
      </div>`;
    const waitId = rival?.id || save.rival();
    const cmpRows = [
      cmpRow(`${myName} (ты)`, MAP_COLORS.best, bestAlt),
      rivAlt != null ? cmpRow(partner.name, partner.color, rivAlt) : `<div class="cmp-row cmp-wait"><span class="cmp-nm"><i style="background:${partnerColor(waitId)}"></i>${esc(rival?.name || (waitId === 'kasym' ? 'Касым' : 'Арайлым'))}</span><span class="cmp-note">${isK2 ? (waitId === 'arailym' ? 'ещё не была на K2' : 'ещё не был на K2') : 'ждём первый забег'}</span></div>`,
    ].join('');

    root.innerHTML = `
      <div class="screen results stats ${isK2 ? 'is-k2' : ''}">
        <div class="card results-card stats-card" role="dialog" aria-modal="true" aria-labelledby="st-title">
          <div class="results-map-col">
            <div class="route">
              <div class="route-tag">${MTN_ICONS[m]}<span>${isK2 ? 'K2 · Ребро Абруцци' : 'Эверест · Южное седло'}</span></div>
              <div class="route-slot"></div>
              <div class="route-bar">
                <div class="route-legend">
                  ${bestLane > 4 ? legendChip(MAP_COLORS.best, 'Рекорд', bestAlt) : ''}
                  ${partner ? legendChip(partner.color, partner.name, partner.alt) : ''}
                </div>
                <span class="route-drag-hint">${desk ? '↻ Потяни мышкой, чтобы покрутить гору' : '↻ Проведи пальцем по горе'}</span>
              </div>
            </div>
          </div>
          <div class="results-info-col">
            <div class="card-top">
              <h2 class="st-title" id="st-title">Статистика</h2>
              <span class="st-who"><i style="background:${myColor}"></i>${myName}</span>
            </div>
            <div class="sm-tiles">${tile('everest')}${tile('k2')}</div>
            <div class="st-sec">
              <div class="st-sec-h"><span>Кто выше · ${isK2 ? 'K2' : 'Эверест'}</span>${diffLine ? `<em>${diffLine}</em>` : ''}</div>
              ${cmpRows}
            </div>
            <div class="card-rows">
              <div class="card-row"><span>Забеги</span><b>${fmt(d.runs || 0)}</b></div>
              <div class="card-row"><span>Чистая гора</span><b>${fmt(d.litter || 0)}</b></div>
              <div class="card-row"><span>Значки</span><b>${got.length} / ${BADGES.length}</b></div>
            </div>
            <div class="st-sec">
              <div class="st-sec-h"><span>Значки</span></div>
              <div class="st-badges">${BADGES.map((b) => got.includes(b.id)
                ? `<span class="got" title="${esc(b.sub)}">🏅 ${esc(b.name)}</span>`
                : `<span title="${esc(b.sub)}">${esc(b.name)}</span>`).join('')}</div>
            </div>
            ${postcardBlock(d)}
            <div class="results-buttons">
              <button type="button" data-a="close" class="primary again-btn">Назад${desk ? ' <kbd>Esc</kbd>' : ''}</button>
            </div>
          </div>
        </div>
      </div>`;
    root.className = 'on';
    onRouteMap?.(root.querySelector('.route-slot'), { mountain: m, maxLane: bestLane, statsOnly: true, partner });
    const scr = root.querySelector('.stats');
    scr.addEventListener('click', (e) => {
      const smBtn = e.target.closest('button[data-sm]');
      if (smBtn) { e.stopPropagation(); if (smBtn.dataset.sm !== statsM) { sfx?.('ui'); stats(smBtn.dataset.sm); } return; }
      const a = e.target.closest('button')?.dataset.a;
      // the close button or a click on the dimmed backdrop returns to the title
      if (a === 'close' || e.target === scr) { e.stopPropagation(); sfx?.('ui'); statsM = null; title(); }
    });
  }

  // ---------- wardrobe (full-screen 3D, see wardrobe.js) ----------
  let activeSlot = 'outer';
  function tent(slot) { currentScreen = 'tent'; hide(); onWardrobe?.(slot || activeSlot); }

  // ---------- Sherpa's supply shop (unlock machine with live 3D voxel drop showcase!) ----------
  const SLOT_NAMES = {
    outer: 'Верх', pants: 'Низ', shoes: 'Обувь', head: 'Шапка',
    eyes: 'Очки', ears: 'Уши', neck: 'Шея', hands: 'Руки', bag: 'В руке',
  };
  function bag(reveal = null, tab = 'shop', inspectId = null) {
    currentScreen = 'bag';
    const d = save.get();
    const remaining = pool().filter((p) => !isUnlocked(p.id));
    const gotEggs = eggs ? eggs.list() : (d.eggs || []);
    const sherpaThumb = getThumb?.('char', 'sherpa') || '';
    const dropThumb = reveal ? (getThumb?.(reveal.kind, reveal.id) || '') : '';
    const dropKind = reveal ? (reveal.kind === 'char' ? 'Новый спутник' : (SLOT_NAMES[reveal.slot] || 'Снаряжение')) : '';
    const bunting = '<div class="shop-bunting" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>';
    const isShelf = tab === 'shelf';
    const selEgg = isShelf ? (EGGS.find((e) => e.id === inspectId) || EGGS.find((e) => gotEggs.includes(e.id)) || null) : null;
    const selGot = selEgg ? gotEggs.includes(selEgg.id) : false;

    const shelfHtml = `
      ${postcardBlock(d)}
      <div class="shelf-grid">
        ${EGGS.map((e) => {
          const has = gotEggs.includes(e.id);
          const on = selEgg?.id === e.id;
          return `<button type="button" class="shelf-slot ${has ? 'got' : 'miss'}${on ? ' on' : ''}" data-egg="${e.id}" title="${has ? `${e.souvenir} — ${e.note}` : e.hint}">
            <span class="sl-ic">${has ? e.icon : '?'}</span>
            <span class="sl-nm">${has ? e.souvenir : 'Тайник'}</span>
          </button>`;
        }).join('')}
      </div>
      <div class="shelf-card">
        ${selEgg
          ? (selGot
            ? `<div class="sc-ic">${selEgg.icon}</div><div class="sc-txt"><b>${selEgg.souvenir}</b><span>${selEgg.title} — ${selEgg.note}</span></div>`
            : `<div class="sc-ic">🔒</div><div class="sc-txt"><b>Секретный сувенир</b><span>Подсказка: ${selEgg.hint}</span></div>`)
          : `<div class="sc-ic">🏺</div><div class="sc-txt"><b>Полка пока пуста</b><span>Находи секреты на тропе, в меню и в гардеробе — каждая пасхалка принесёт сюда сувенир.</span></div>`}
      </div>
      ${gotEggs.length === EGGS.length ? `<div class="bag-hint">Вся коллекция собрана! +${EGG_REWARD} флажков получены</div>` : ''}
      <div class="results-buttons shop-actions"><button type="button" data-a="close" class="primary">Назад</button></div>`;

    const shopHtml = `
      ${reveal ? `
        <div class="shop-stage reveal-on">
          <div class="shop-burst" aria-hidden="true"></div>
          ${dropThumb ? `<img class="shop-drop" src="${dropThumb}" alt="${reveal.name}">` : '<div class="bag-icon open">🎁</div>'}
        </div>
        <div class="shop-tag">${dropKind}</div>
        <div class="reveal"><b>${reveal.name}</b></div>
        <div class="shop-quip">Шерпа доволен находкой — вещь уже в твоём гардеробе</div>
      ` : `
        <div class="shop-stage">
          ${sherpaThumb ? `<img class="shop-keeper" src="${sherpaThumb}" alt="Шерпа">` : '<div class="bag-icon">⛺</div>'}
        </div>
        <div class="bag-sub">${remaining.length
          ? `За ${BAG_COST} флажков шерпа достанет из тюка случайное снаряжение или нового спутника`
          : 'Полки пусты — у тебя уже есть всё снаряжение и все спутники экспедиции!'}</div>
      `}
      <div class="results-buttons shop-actions">
        ${remaining.length ? `<button type="button" data-a="open" class="primary" ${d.tokens < BAG_COST ? 'disabled' : ''}>${reveal ? `Ещё тюк · ${BAG_COST}` : `Открыть тюк · ${BAG_COST}`}</button>` : ''}
        ${reveal && reveal.kind === 'item' ? '<button type="button" data-a="wear">🧥 Надеть</button>' : ''}
        ${reveal && reveal.kind === 'char' ? '<button type="button" data-a="play-as">⛰ Играть</button>' : ''}
        <button type="button" data-a="close">Назад</button>
      </div>
      ${d.tokens < BAG_COST && remaining.length ? `<div class="bag-hint">Собирай флажки на тропе: нужно ещё ${BAG_COST - d.tokens}</div>` : ''}
      <div class="karma-bar" title="Карма базового лагеря: награды за 10, 25 (Эко-парка) и 50 мусора">
        <span>♻ Чистая гора</span>
        <b>${d.litter || 0}</b>
        <small>${(d.litter || 0) < 10 ? `до награды лагеря: ${10 - (d.litter || 0)}` : (d.litter || 0) < 25 ? `до Эко-парки: ${25 - (d.litter || 0)}` : (d.litter || 0) < 50 ? `до награды 50: ${50 - (d.litter || 0)}` : 'все награды лагеря получены!'}</small>
      </div>`;

    root.innerHTML = `
      <div class="screen bag">
        <div class="card bag-card shop-card ${isShelf ? 'shelf-wide' : ''}">
          ${bunting}
          <div class="shop-top">
            <div class="shop-head">
              <div class="bag-title">Лавка шерпы</div>
              <small>${isShelf ? `Полка сувениров · ${gotEggs.length} из ${EGGS.length}` : (remaining.length ? `На складе: ${remaining.length}` : 'Всё собрано!')}</small>
            </div>
            <div class="shop-bal"><i class="flag"><b></b><b></b><b></b><b></b><b></b></i><span>${d.tokens}</span></div>
          </div>
          <div class="shop-tabs" role="tablist">
            <button type="button" data-tab="shop" class="${!isShelf ? 'on' : ''}">⛺ Склад</button>
            <button type="button" data-tab="shelf" class="${isShelf ? 'on' : ''}">🏺 Сувениры <em>${gotEggs.length}/${EGGS.length}</em></button>
          </div>
          ${isShelf ? shelfHtml : shopHtml}
        </div>
      </div>`;
    root.className = 'on';
    root.querySelector('.bag').addEventListener('click', (e) => {
      const tabBtn = e.target.closest('button[data-tab]');
      if (tabBtn) { e.stopPropagation(); sfx?.('ui'); bag(null, tabBtn.dataset.tab); return; }
      const eggBtn = e.target.closest('button[data-egg]');
      if (eggBtn) { e.stopPropagation(); sfx?.('ui'); bag(null, 'shelf', eggBtn.dataset.egg); return; }
      const b = e.target.closest('button'); if (!b) return;
      e.stopPropagation();
      if (b.dataset.a === 'close') { sfx?.('ui'); title(); return; }
      if (b.dataset.a === 'open') {
        const dd = save.get(); if (dd.tokens < BAG_COST) return;
        const left = pool().filter((p) => !isUnlocked(p.id));
        if (!left.length) return;
        const pick = left[Math.floor(Math.random() * left.length)];
        save.set({ tokens: dd.tokens - BAG_COST, unlocked: [...dd.unlocked, pick.id] });
        sfx?.('unlock');
        const st = root.querySelector('.shop-stage');
        if (st) st.classList.add('shake');
        b.disabled = true;
        setTimeout(() => bag(pick, 'shop'), 580);
        return;
      }
      if (b.dataset.a === 'wear' && reveal) { const curC = save.get().character; const nextC = (curC === 'arailym' || curC === 'kasym') ? curC : 'arailym'; const outfit = { ...(save.get().outfit || {}), [reveal.slot]: reveal.id }; save.set({ outfit, character: nextC }); onCharacter(nextC); onOutfit(outfit); activeSlot = reveal.slot; tent(reveal.slot); }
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
    return `<div class="eggs badges-box"><div class="eggs-head">Значки <b>${got.length} / ${BADGES.length}</b></div>
      <div class="eggs-list">${BADGES.map((b) => got.includes(b.id) ? `<span class="got" title="${b.sub}">🏅 ${b.name}</span>` : `<span title="${b.sub}">${b.name}</span>`).join('')}</div></div>`;
  }

  function eggsBlock() {
    if (!eggs) return '';
    const got = eggs.list();
    return `<div class="eggs"><div class="eggs-head">Сувениры (пасхалки) <b>${got.length} / ${EGGS.length}</b></div>
      <div class="eggs-list">${EGGS.map((e) => got.includes(e.id) ? `<span class="got" title="${e.note}">${e.icon} ${e.souvenir}</span>` : `<span title="${e.hint}">???</span>`).join('')}</div>
      ${got.length < EGGS.length ? '<div class="eggs-hint">хранятся на полке в Лавке шерпы · спрятаны на тропе, в меню и в гардеробе</div>' : `<div class="eggs-hint">все найдены · +${EGG_REWARD} флажков получены</div>`}</div>`;
  }

  // ---------- settings ----------
  function settings() {
    currentScreen = 'settings';
    const s = save.get().settings;
    const me = save.profile();
    const rival = getRival?.();
    const st = getSyncStatus?.() || 'idle';
    const rivalBestStr = rival && rival.best > 4 ? `${rival.name}: ${fmt(altitudeAt(rival.best, 'everest'))} м` : `${rival?.name || 'Соперник'}: ждём забег`;
    const syncLabel = st === 'synced' ? `☁ Синхронизировано · ${rivalBestStr}` : st === 'syncing' ? '☁ Синхронизация…' : '☁ Офлайн (сохраняется на устройстве)';
    root.innerHTML = `<div class="screen bag"><div class="card bag-card settings-card">
      <div class="bag-title">Настройки</div>
      <div class="prof-row">
        <span>Кто играет<small>${syncLabel}</small></span>
        <div class="prof-pick" role="radiogroup" aria-label="Профиль игрока">
          <button type="button" data-prof="arailym" class="${me === 'arailym' ? 'on' : ''}">Арайлым</button>
          <button type="button" data-prof="kasym" class="${me === 'kasym' ? 'on' : ''}">Касым</button>
        </div>
      </div>
      <label class="toggle"><span>Звук</span><input type="checkbox" data-k="sound" ${s.sound ? 'checked' : ''}></label>
      <label class="toggle"><span>Музыка</span><input type="checkbox" data-k="music" ${s.music !== false ? 'checked' : ''}></label>
      <label class="toggle"><span>Тряска и вспышки</span><input type="checkbox" data-k="motion" ${s.motion ? 'checked' : ''}></label>
      <label class="toggle"><span>Спокойный вид (меньше отвлечений)</span><input type="checkbox" data-k="calmView" ${s.calmView !== false ? 'checked' : ''}></label>
      <label class="toggle"><span>Движущиеся призраки на тропе</span><input type="checkbox" data-k="ghosts" ${s.ghosts ? 'checked' : ''}></label>
      ${badgesBlock()}
      ${eggsBlock()}
      <div class="credits">Музыка: Сати, Сметана, Григ (Musopen, CC0/PD) · звуки: Kenney · всё CC0</div>
      <div class="results-buttons"><button data-a="close" class="primary">Готово</button></div></div></div>`;
    root.className = 'on';
    root.querySelectorAll('button[data-prof]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = b.dataset.prof;
      if (next === save.profile()) return;
      sfx?.('ui');
      onProfile?.(next);
      settings();
    }));
    root.querySelectorAll('input').forEach((i) => i.addEventListener('change', () => { const st = { ...save.get().settings, [i.dataset.k]: i.checked }; save.set({ settings: st }); onSettings(st); }));
    root.querySelector('[data-a=close]').addEventListener('click', (e) => { e.stopPropagation(); title(); });
  }

  // ---------- K2 Campfire 1-of-3 Choice Cards ----------
  function campChoice(camp, { onPick, onSkip, onOpenGift }) {
    currentScreen = 'camp_choice';
    const desk = isDesktop();
    const cards = camp.cards || [];
    const rivGen = rivalGenitive(save.rival());
    root.innerHTML = `
      <div class="screen camp-modal is-k2">
        <div class="campfire-sheet" role="dialog" aria-modal="true" aria-labelledby="cf-title">
          <div class="cf-head">
            <h2 id="cf-title">Привал · ${esc(camp.name)}</h2>
            <p>Выбери помощь у костра на следующий переход</p>
          </div>
          <div class="camp-cards">
            ${cards.map((c, idx) => `
              <button type="button" class="camp-card role-${esc(c.role)}" data-card="${esc(c.id)}">
                <span class="cc-top">
                  <span class="cc-ic" aria-hidden="true">${c.icon}</span>
                  ${desk ? `<kbd class="cc-key">${idx + 1}</kbd>` : ''}
                </span>
                <h3>${esc(c.name)}</h3>
                <p>${esc(c.desc)}</p>
              </button>`).join('')}
          </div>
          <div class="cf-foot">
            <button type="button" class="cf-gift-btn" data-a="gift">🎁 Оставить подарок для ${rivGen}</button>
            <button type="button" class="cf-skip-btn" data-a="skip">Продолжить без выбора${desk ? ' <kbd>Esc</kbd>' : ''}</button>
          </div>
        </div>
      </div>`;
    root.className = 'on';
    root.querySelector('.camp-modal').addEventListener('click', (e) => {
      const cardBtn = e.target.closest('button[data-card]');
      if (cardBtn) {
        e.stopPropagation();
        sfx?.('ui');
        hide();
        onPick?.(cardBtn.dataset.card);
        return;
      }
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'gift') { e.stopPropagation(); sfx?.('ui'); onOpenGift?.(); return; }
      if (a === 'skip') { e.stopPropagation(); sfx?.('ui'); hide(); onSkip?.(); return; }
    });
  }

  // ---------- Partner Camp Gift Composer ----------
  function campGift(camp, { fromProfile = save.profile(), existingGift = null, onSend, onCancel }) {
    currentScreen = 'camp_gift';
    const rivGen = rivalGenitive(save.rival());
    let chosenKind = existingGift?.kind === 'rope' ? 'rope' : 'tea';
    const presets = giftNotePresets(fromProfile);
    const initialNote = existingGift?.note || '';

    root.innerHTML = `
      <div class="screen camp-modal">
        <div class="gift-composer" role="dialog" aria-modal="true" aria-labelledby="gc-title">
          <div class="gc-head">
            <h2 id="gc-title">Подарок для ${rivGen} · ${esc(camp.name)}</h2>
            <p>Свёрток будет ждать прямо у палатки на следующем подъёме</p>
          </div>
          <div class="gift-seg" role="radiogroup" aria-label="Что положить в подарок">
            <button type="button" class="gseg-opt${chosenKind === 'tea' ? ' on' : ''}" data-kind="tea" role="radio" aria-checked="${chosenKind === 'tea'}">
              <span class="gseg-ic" aria-hidden="true">☕</span>
              <span class="gseg-txt"><b>Горячий чай</b><small>Защитит от одного удара</small></span>
            </button>
            <button type="button" class="gseg-opt${chosenKind === 'rope' ? ' on' : ''}" data-kind="rope" role="radio" aria-checked="${chosenKind === 'rope'}">
              <span class="gseg-ic" aria-hidden="true">🪢</span>
              <span class="gseg-txt"><b>Верёвка шерпы</b><small>Вытянет из трещины или ручья</small></span>
            </button>
          </div>
          <div class="gc-note-wrap">
            <label for="gc-note-in">Короткая записка</label>
            <input id="gc-note-in" type="text" maxlength="60" placeholder="Напиши пару тёплых слов…" autocomplete="off" />
            <div class="gift-presets">
              ${presets.map((p) => `<button type="button" class="gp-btn" data-preset="${esc(p)}">${esc(p)}</button>`).join('')}
            </div>
          </div>
          <div class="gc-actions">
            <button type="button" class="primary" data-a="send">🎁 Оставить у палатки</button>
            <button type="button" data-a="cancel">Назад</button>
          </div>
        </div>
      </div>`;
    root.className = 'on';
    const noteInput = root.querySelector('#gc-note-in');
    noteInput.value = initialNote;

    root.querySelector('.camp-modal').addEventListener('click', (e) => {
      const kBtn = e.target.closest('button[data-kind]');
      if (kBtn) {
        e.stopPropagation(); sfx?.('ui');
        chosenKind = kBtn.dataset.kind;
        root.querySelectorAll('button[data-kind]').forEach((b) => {
          const on = b.dataset.kind === chosenKind;
          b.classList.toggle('on', on);
          b.setAttribute('aria-checked', on ? 'true' : 'false');
        });
        return;
      }
      const pBtn = e.target.closest('button[data-preset]');
      if (pBtn) {
        e.stopPropagation(); sfx?.('ui');
        noteInput.value = pBtn.dataset.preset;
        noteInput.focus();
        return;
      }
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'send') {
        e.stopPropagation();
        hide();
        onSend?.({ kind: chosenKind, note: noteInput.value.trim().slice(0, 60) });
        return;
      }
      if (a === 'cancel') {
        e.stopPropagation(); sfx?.('ui');
        hide();
        onCancel?.();
      }
    });
    noteInput.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') {
        e.preventDefault(); e.stopPropagation();
        hide();
        onSend?.({ kind: chosenKind, note: noteInput.value.trim().slice(0, 60) });
      }
    });
  }

  // ---------- First-visit player chooser (one shared link for both players) ----------
  function chooseProfile({ onChoose }) {
    currentScreen = 'choose_profile';
    const aThumb = getThumb?.('char', 'arailym') || '';
    const kThumb = getThumb?.('char', 'kasym') || '';
    root.innerHTML = `
      <div class="screen camp-modal">
        <div class="prof-sheet" role="dialog" aria-modal="true" aria-labelledby="ps-title">
          <h2 id="ps-title">Кто сегодня в пути?</h2>
          <p>У каждого свой прогресс, гардероб и подарки у палаток. Переключиться можно в любой момент в меню.</p>
          <div class="prof-cards">
            <button type="button" class="prof-card p-arailym" data-pick="arailym">
              <span class="pc-ava">${aThumb ? `<img src="${aThumb}" alt="Арайлым">` : '🏔'}</span>
              <b>Арайлым</b>
            </button>
            <button type="button" class="prof-card p-kasym" data-pick="kasym">
              <span class="pc-ava">${kThumb ? `<img src="${kThumb}" alt="Касым">` : '⛰'}</span>
              <b>Касым</b>
            </button>
          </div>
        </div>
      </div>`;
    root.className = 'on';
    root.querySelector('.camp-modal').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-pick]');
      if (!b) return;
      e.stopPropagation();
      sfx?.('ui');
      hide();
      onChoose?.(b.dataset.pick);
    });
  }

  function hide() { root.className = ''; root.innerHTML = ''; currentScreen = null; }
  const visible = () => root.classList.contains('on');
  const screen = () => currentScreen;
  return { title, results, stats, tent, bag, settings, campChoice, campGift, chooseProfile, hide, visible, screen, isUnlocked };
}
