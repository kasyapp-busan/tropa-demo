// Game shell (DOM): title (mountain switcher + locked-until-reached checkpoint picker), results (MacBook 2-col voxel map),
// tent (wardrobe + characters), expedition bag, gifts, settings & badges.
import { EGGS, EGG_REWARD } from './eggs.js';
import { altitudeAt, biomeAt } from './world.js';
import { factFor } from './facts.js';
import { save } from './save.js';
import { GIFT_EVERY_MS, GIFT_TOKENS, MORNING_TOKENS, BAG_COST, todayStr, KASYM_BEST_LANE, MAP_COLORS, partnerColor } from './personal.js';
import { giftNotePresets, STARTER_KIT_BY_ID, CARD_BY_ID } from './campcards.js';

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rivalGenitive = (id) => (id === 'kasym' ? 'Касыма' : 'Арайлым');
const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many; };
// five-colour prayer-flag string, drawn small for the run rewards
const FLAG_TOKEN = '<svg class="rb-ic" viewBox="0 0 40 22" aria-hidden="true"><path d="M1 3.5Q20 10 39 3.5" stroke="#8C6A4A" stroke-width="1.4" fill="none"/><rect x="3" y="5.6" width="6" height="9" rx=".6" fill="#4A7FC8"/><rect x="10.5" y="7.4" width="6" height="9" rx=".6" fill="#F4F1EA" stroke="#D8CFC0" stroke-width=".6"/><rect x="18" y="8" width="6" height="9" rx=".6" fill="#D4574E"/><rect x="25.5" y="7.4" width="6" height="9" rx=".6" fill="#6BA368"/><rect x="33" y="5.6" width="6" height="9" rx=".6" fill="#E9C24F"/></svg>';
const LEAF_ICON = '<svg class="rb-ic leaf" viewBox="0 0 26 26" aria-hidden="true"><path d="M5 21C5 10 12 4 22 4c0 10-6 17-17 17z" fill="#6DBE6A"/><path d="M5 21 16 10" stroke="#3D8B3E" stroke-width="1.8" stroke-linecap="round"/></svg>';
const MENU_ICON = '<svg class="om-ic" viewBox="0 0 30 30" aria-hidden="true"><path d="M3 25 12 11l4 6 3-4 8 12z" fill="#5DA35A"/><path d="m12 11 2.5 4-2.5-1-2 1.5z" fill="#fff"/><rect x="18" y="4" width="2" height="10" fill="#7A6450"/><path d="M20 4h7l-2 2.5L27 9h-7z" fill="#D9413B"/></svg>';

// Badge medals: a gradient disc + a small white glyph. «how» is shown on the locked dots in Stats.
const BADGE_ART = {
  everest_7k: { bg: ['#F7D774', '#E0A22E'], how: 'поднимись на Эвересте выше 7 000 м', g: '<path d="M2 24 11 9l4 6 4-8 9 17z" fill="#fff"/><text x="15" y="22.4" text-anchor="middle" font-size="6.6" font-weight="800" fill="#B07A12" font-family="system-ui,sans-serif">7000</text>' },
  everest_summit: { bg: ['#F4B27A', '#C8455F'], how: 'дойди до вершины Эвереста, 8 848 м', g: '<path d="M3 26 15 9l12 17z" fill="#fff"/><path d="M15 9V2.5" stroke="#fff" stroke-width="1.6"/><path d="M15.7 2.6h6.3l-1.9 2.1 1.9 2.1h-6.3z" fill="#fff"/>' },
  summit_postcard: { bg: ['#F2A7C0', '#6C9BDA'], how: 'поставь флаг на вершине Эвереста', g: '<path d="M9 25V6M20 25V6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M9.8 6h7.4l-2.2 2.6 2.2 2.6H9.8z" fill="#fff"/><path d="M20.8 6h6.4l-2 2.6 2 2.6h-6.4z" fill="#fff" opacity=".8"/>' },
  summit_explorer: { bg: ['#FFE49E', '#C8455F'], how: 'найди на вершине Эвереста все 5 секретов', g: '<path d="M3 26 15 9l12 17z" fill="#fff"/><path d="m15 1.8 1.3 2.7 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4z" fill="#fff"/><path d="M11 21h8" stroke="#C8455F" stroke-width="1.6" stroke-linecap="round"/>' },
  summit_hug: { bg: ['#F7B6CB', '#C84664'], how: 'найди на вершине того, кто тебя ждёт', g: '<path d="M15 25c-6-4-10-7.5-10-12a5 5 0 0 1 10-1.4A5 5 0 0 1 25 13c0 4.5-4 8-10 12z" fill="#fff"/><path d="M9 6 15 1l6 5" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>' },
  k2_abruzzi: { bg: ['#8FA6D6', '#3B5487'], how: 'дойди на K2 до Ребра Абруцци (глава 2)', g: '<path d="M3 26 15 4l12 22z" fill="#fff"/><path d="M15 9.5 19 15l-2 3 3 5" stroke="#3B5487" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-dasharray="2 2"/>' },
  k2_pyramid: { bg: ['#6B7590', '#262D42'], how: 'пройди на K2 Чёрную пирамиду (глава 3)', g: '<path d="M4 25 15 6l11 19z" fill="#fff"/><path d="M9.5 18h11M7.6 21.5h14.8" stroke="#262D42" stroke-width="1.6"/>' },
  k2_bottleneck: { bg: ['#8FD8DF', '#2C8F9E'], how: 'пройди на K2 Бутылочное горлышко (глава 5)', g: '<path d="M12 3h6v5c0 2 4 4 4 9v6a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2v-6c0-5 4-7 4-9z" fill="#fff"/><path d="M11 17h8" stroke="#2C8F9E" stroke-width="1.6"/>' },
  k2_summit: { bg: ['#A99BEA', '#4C3E92'], how: 'дойди до вершины K2, 8 611 м', g: '<path d="M3 27 15 10l12 17z" fill="#fff"/><path d="m15 1.6 1.5 3.2 3.4.4-2.5 2.3.7 3.4-3.1-1.7-3.1 1.7.7-3.4-2.5-2.3 3.4-.4z" fill="#fff"/>' },
  k2_explorer: { bg: ['#FFE49E', '#4C3E92'], how: 'найди на вершине K2 все 5 памятных мест', g: '<path d="M3 26 15 9l12 17z" fill="#fff"/><path d="m15 1.8 1.3 2.7 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4z" fill="#fff"/><path d="M11 21h8" stroke="#4C3E92" stroke-width="1.6" stroke-linecap="round"/>' },
  avalanche_hero: { bg: ['#9CC7F2', '#4A90E2'], how: 'убеги от лавины до конца погони', g: '<path d="M3 12q6-9 12-2t12-2" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round"/><path d="M3 20q6-7 12-2t12-1" stroke="#fff" stroke-width="2.4" fill="none" opacity=".75" stroke-linecap="round"/>' },
  wind_shelter: { bg: ['#B5C0D3', '#5D6C8A'], how: 'спрячься от порыва ветра за скалой', g: '<path d="M4 26v-7l4-5h7l3 4v8z" fill="#fff"/><path d="M14 9h10a2.5 2.5 0 1 0-2.5-2.5M17 13h9a2 2 0 1 1-2 2" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/>' },
  axe_master: { bg: ['#F6B57D', '#D06A2E'], how: 'удержись ледорубом на крутом склоне', g: '<path d="M8 26 20 7" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M13 5.5c4-1.6 9-1 12 1.5-3-.4-5.8.2-7.6 1.6z" fill="#fff"/>' },
  fork_explorer: { bg: ['#C8A2EC', '#7A50B8'], how: 'выбери свою линию на развилке K2', g: '<path d="M15 27v-9L7 8M15 18l8-10" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7" cy="6.5" r="2.4" fill="#fff"/><circle cx="23" cy="6.5" r="2.4" fill="#fff"/>' },
  clean_mountain: { bg: ['#A6DB98', '#56A653'], how: 'собери 5 мусора за один забег', g: '<path d="M6 24C6 12 13 6 24 5c0 11-7 19-18 19z" fill="#fff"/><path d="M7 23 17 13" stroke="#56A653" stroke-width="1.8" stroke-linecap="round"/>' },
  mountain_keeper: { bg: ['#7CC6A0', '#2F7D5B'], how: 'собери 30 мусора за все забеги', g: '<path d="M15 26c-6-4-10-7.5-10-12a5 5 0 0 1 10-1.4A5 5 0 0 1 25 14c0 4.5-4 8-10 12z" fill="#fff"/><path d="M11 17c2-3 5-4 8-4-1 3-4 5-8 4z" fill="#2F7D5B"/>' },
};
const LEGEND_BADGES = new Set(['everest_summit', 'summit_explorer', 'k2_summit', 'k2_explorer']); // shimmer gold rim: the big ones
const medal = (id, cls = '') => {
  const a = BADGE_ART[id] || { bg: ['#F7D774', '#E0A22E'], g: '' };
  if (LEGEND_BADGES.has(id)) cls += ' legend';
  return `<span class="medal-disc ${cls}" style="--m1:${a.bg[0]};--m2:${a.bg[1]}" aria-hidden="true"><svg viewBox="0 0 30 30">${a.g}</svg></span>`;
};

// Open-stage backdrop shared by Results and Stats: theme sky, the full-bleed 3D canvas slot, a soft ground mist,
// and the layers for leader lines and callout pins.
const stageLayers = () => `
  <div class="os-sky" aria-hidden="true"></div>
  <div class="route-slot os-canvas"></div>
  <div class="os-mist" aria-hidden="true"></div>
  <svg class="os-leads" aria-hidden="true"></svg>
  <div class="os-pins" aria-hidden="true"></div>`;

// Callout pins + dashed leader lines that follow the live 3D markers. Returns the per-frame onProject handler.
// Pins sit beside their marker (right if there is room inside the frame, else left), stay inside the frame box,
// and are pushed apart vertically when altitudes are close so they never overlap.
function pinStage(scr, defs) {
  const layer = scr.querySelector('.os-pins'), svg = scr.querySelector('.os-leads'), frame = scr.querySelector('.os-frame');
  layer.innerHTML = defs.map((d) => `<div class="os-pin${d.main ? ' main' : ''}" data-pin="${d.id}" style="--c:${d.color}"><i></i><span>${esc(d.label)}</span><b>${fmt(d.alt)}&nbsp;м</b></div>`).join('');
  svg.innerHTML = defs.map((d) => `<g data-lead="${d.id}" style="--c:${d.color}"><line${d.main ? '' : ' class="dash"'}></line><circle r="4.2"></circle></g>`).join('');
  const items = defs.map((d) => ({ d, el: layer.querySelector(`[data-pin="${d.id}"]`), g: svg.querySelector(`[data-lead="${d.id}"]`), w: 0, h: 0 }));
  for (const it of items) { it.line = it.g.querySelector('line'); it.dot = it.g.querySelector('circle'); }
  let sizeKey = '';
  const GAP = 30, LIFT = 16, SEP = 8;
  return (pts, W, H) => {
    if (!layer.isConnected) return;
    const k = `${W}x${H}`;
    if (k !== sizeKey) {
      sizeKey = k;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      for (const it of items) { it.w = it.el.offsetWidth; it.h = it.el.offsetHeight; }
    }
    const lr = layer.getBoundingClientRect(), fr = frame.getBoundingClientRect();
    const bl = Math.max(10, fr.left - lr.left - 24), br = Math.min(W - 10, fr.right - lr.left + 24);
    const bt = Math.max(8, fr.top - lr.top), bb = Math.min(H - 8, fr.bottom - lr.top);
    const placed = [];
    for (const it of items) {
      const p = pts[it.d.id];
      const show = !!p && p.x > -40 && p.x < W + 40 && p.y > -40 && p.y < H + 40;
      it.el.classList.toggle('on', show);
      it.g.style.display = show ? '' : 'none';
      if (!show) continue;
      let right = p.x + GAP + it.w <= br;
      if (!right && p.x - GAP - it.w < bl) right = br - p.x >= p.x - bl;
      const x = Math.max(bl, Math.min(br - it.w, right ? p.x + GAP : p.x - GAP - it.w));
      placed.push({ it, p, x, y: p.y - it.h / 2 - LIFT, right });
    }
    placed.sort((a, b) => a.y - b.y);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < placed.length; i++) {
        for (let j = 0; j < i; j++) {
          const a = placed[j], b = placed[i];
          const overlapX = b.x < a.x + a.it.w + SEP && a.x < b.x + b.it.w + SEP;
          if (overlapX && b.y < a.y + a.it.h + SEP && b.y + b.it.h > a.y - SEP) b.y = a.y + a.it.h + SEP;
        }
      }
      // keep the stack inside the frame: lift everything if the lowest pin spills out of the bottom
      const spill = placed.reduce((m, q) => Math.max(m, q.y + q.it.h - bb), 0);
      if (spill > 0) for (const q of placed) q.y -= spill;
      for (const q of placed) q.y = Math.max(bt, q.y);
    }
    for (const q of placed) {
      const { it, p, x, y } = q;
      it.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      // the line runs from the marker to the pin's near edge (the pin layer sits above the lines)
      it.line.setAttribute('x1', p.x.toFixed(1)); it.line.setAttribute('y1', p.y.toFixed(1));
      it.line.setAttribute('x2', (q.right ? x + 6 : x + it.w - 6).toFixed(1)); it.line.setAttribute('y2', (y + it.h / 2).toFixed(1));
      it.dot.setAttribute('cx', p.x.toFixed(1)); it.dot.setAttribute('cy', p.y.toFixed(1));
    }
  };
}
// Alpine Radio dispatch (diegetic strip): frequency badge + 1–2 short lines + who is on the air.
const radioStrip = (r, cls = '') => (r && r.lines?.length ? `
  <div class="ar-strip ${cls}" role="note">
    <div class="ar-top"><span class="ar-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><b>${esc(r.freq || 'FM 146.5')}</b><span>${esc(r.where || 'БАЗОВЫЙ ЛАГЕРЬ')}</span></div>
    ${r.lines.slice(0, 2).map((l, i) => `<p${i ? ' class="ar-2"' : ''}>${esc(l)}</p>`).join('')}
    ${r.sign ? `<small class="ar-sign">${esc(r.sign)}</small>` : ''}
  </div>` : '');
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
// Base → Camp I..V → summit: filled up to how high this run got; camps above the record stay faint.
const k2Track = (k) => {
  const nodes = [{ cls: 'base', lb: 'База', on: true }];
  for (const c of k.camps || []) nodes.push({ cls: c.reached ? 'on' : (c.known ? 'known' : ''), lb: ROMAN[c.band] || String(c.band), title: `${c.name} · ${fmt(c.alt)} м` });
  nodes.push({ cls: `top${k.summited ? ' on' : ''}`, lb: '8 611', title: 'Вершина K2 · 8 611 м' });
  const frac = Math.max(0, Math.min(1, k.frac || 0));
  return `<div class="k2-track" style="--f:${(frac * 100).toFixed(1)}%" aria-label="Лагеря K2">
    <span class="kt-line"><u></u></span>
    ${nodes.map((n) => `<span class="kt-node ${n.cls}"${n.title ? ` title="${esc(n.title)}"` : ''}><i></i><small>${esc(n.lb)}</small></span>`).join('')}
  </div>`;
};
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
const DICE_ICON = '<svg class="ks-ic" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="5.2" cy="5.2" r="1.25" fill="currentColor"/><circle cx="8" cy="8" r="1.25" fill="currentColor"/><circle cx="10.8" cy="10.8" r="1.25" fill="currentColor"/></svg>';
// K2 starter-kit emblems (64×64 vector gear art) + short perk tags (no numbers, matching campcards.js copy)
const KIT_ART = {
  kit_leaper: {
    role: 'leap', label: 'Прыжок', perks: ['Быстрый прыжок и обход преград', 'Защита в момент приземления', 'Бонус за чистый прыжок'],
    svg: '<svg viewBox="0 0 64 64"><path d="M3 54h16l1.6 2-1.4 6H3zM45 54h16v8H44.8l-1.4-6z" fill="#E6F1F8"/><path d="M19.4 54h25.2l-2.4 8H21.8z" fill="#14304C"/><path d="M24 57.4l2 2.6M40 56.8l-1.6 3" stroke="#3E6A94" stroke-width="1" stroke-linecap="round"/><path d="M3 54h16M45 54h16" stroke="#9FB8CC" stroke-width="1.6" stroke-linecap="round"/><circle cx="32" cy="26.5" r="10" fill="#BFF3FA" opacity=".4"/><path class="ke-arc" d="M11 48Q32 5 53 46" stroke="#5FD4DE" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-dasharray="3.4 4"/><path d="m46.4 40.4 6.6 5.6 1.2-8.4" stroke="#1F9AA6" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(32 27) rotate(-35)"><rect x="-1.8" y="-6" width="3.6" height="24" rx="1.8" fill="#7A5638"/><rect x="-1.8" y="10" width="3.6" height="5.4" fill="#E9A63B"/><path d="M0 18v4" stroke="#9AA7B6" stroke-width="2.4" stroke-linecap="round"/><path d="M-13-6.4c4.6-2.8 17-3.2 24.4-1l2.4 1.6-2.6 1.4c-7-1.2-16-.6-24.2 1.4z" fill="#E4ECF4" stroke="#5E6E8C" stroke-width="1.2" stroke-linejoin="round"/><rect x="-2.8" y="-8.6" width="5.6" height="6.4" rx="1.4" fill="#33405C"/></g></svg>',
  },
  kit_crampons: {
    role: 'ice', label: 'Хватка', perks: ['Гладкий лёд не скользит', 'Слабее снос на шквале', 'Щедрый идеальный упор'],
    svg: '<svg viewBox="0 0 64 64"><path d="M2 61h60" stroke="#BFE3F5" stroke-width="2" stroke-linecap="round"/><path d="M14 12h17l1.6 16c8.4.8 15.6 3.2 18.6 7.6 1.6 2.4 1.2 5.6-1 7.4H14z" fill="#3B74B8"/><path d="M14 12h17l.6 6H14z" fill="#22426E"/><path d="M18.5 24h9M18.5 29.5h10" stroke="#E8EEF6" stroke-width="2" stroke-linecap="round"/><path d="M33 29c7.4.8 13.4 3 16.4 6.6" stroke="#6E9AD2" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M16 37.5h21" stroke="#9CC0E8" stroke-width="2.4" stroke-linecap="round"/><rect x="12" y="43" width="41" height="5" rx="2.2" fill="#1A2A44"/><path d="M16 48v3M28 48v3M40 48v3" stroke="#8C9AB0" stroke-width="2"/><path d="M13 51h38l6-1.6" stroke="#B9C6D6" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M16 52l1.6 7.4 1.6-7.4M24.5 52l1.6 7.4 1.6-7.4M33 52l1.6 7.4 1.6-7.4M41.5 52l1.6 7.4 1.6-7.4" fill="#EEF3F8" stroke="#7C8CA6" stroke-width="1.1" stroke-linejoin="round"/><path d="M52 47.4l9 1.8-9 2.4zM51 51.4l7.4 3.8-8.2-.6z" fill="#EEF3F8" stroke="#7C8CA6" stroke-width="1.1" stroke-linejoin="round"/><path class="ke-glint" d="M7.6 57.6l3-1.4M5.6 54.2h3.6M8 50.6l2.6 1.6" stroke="#7FD3E6" stroke-width="1.6" stroke-linecap="round"/></svg>',
  },
  kit_belay: {
    role: 'belay', label: 'Страховка', perks: ['Спасение из провала на каждом участке', 'Яркий фонарь в темноте и буране', 'Камнепады видны раньше'],
    svg: '<svg viewBox="0 0 64 64"><circle class="ke-glow" cx="40" cy="27" r="17" fill="#FFD27A" opacity=".38"/><g fill="none" stroke-linecap="round"><ellipse cx="19" cy="47.4" rx="14.6" ry="9.2" stroke="#9E3F2C" stroke-width="4.4"/><ellipse cx="19" cy="45.2" rx="14.6" ry="9.2" stroke="#D46A4E" stroke-width="4.4"/><ellipse cx="19" cy="45.2" rx="14.6" ry="9.2" stroke="#F6BCA8" stroke-width="1.2" stroke-dasharray="2.2 3.2"/><path d="M32.6 50.4c4.6 2.8 9.4 3.6 13.4 2.8" stroke="#D46A4E" stroke-width="4"/></g><path d="M48 52.2l13-2.8-12.6 5.8z" fill="#C7D2DF" stroke="#6C7C94" stroke-width="1.1" stroke-linejoin="round"/><circle cx="47.6" cy="53.4" r="3.4" fill="none" stroke="#6C7C94" stroke-width="2"/><path d="M33.5 13a6.5 6.5 0 0 1 13 0" fill="none" stroke="#33405C" stroke-width="2.4" stroke-linecap="round"/><path d="M32 13h16l-2 4H34z" fill="#33405C"/><rect x="33" y="17" width="14" height="19" rx="3" fill="#FFF1C8" stroke="#33405C" stroke-width="2"/><path d="M37.6 17.6v17.8M42.4 17.6v17.8" stroke="#33405C" stroke-width="1.2" opacity=".5"/><path class="ke-flame" d="M40 22.4c2.6 2.4 2.8 5.4 0 7.6-2.8-2.2-2.6-5.2 0-7.6z" fill="#F29A3E"/><path d="M40 25.4c1 1 1.1 2.2 0 3.2-1-1-1-2.2 0-3.2z" fill="#FFE79A"/><path d="M32 36h16l-1.6 3.4H33.6z" fill="#232E46"/></svg>',
  },
};
// Old kit ids (pre-redesign saves) fall back to the closest new emblem instead of a bare emoji card.
KIT_ART.kit_thermos = KIT_ART.kit_belay;
KIT_ART.kit_scout = KIT_ART.kit_belay;
// K2 death causes added by the redesign. main.js k2Radio() returns null for causes it does not know yet,
// so the results journal falls back to this copy (same radio strip, no stats).
export const K2_CAUSE_COPY = {
  chasm: 'Трещина оказалась шире шага. У самого края нажми E / Shift и перепрыгни одним махом.',
  hole: 'Под ногами открылся провал во льду. Видишь тёмный просвет? Перепрыгни его кнопкой E / Shift.',
  chasm_shard: 'Льдина задела прямо в прыжке. Пропусти её и прыгай следом, в чистый просвет.',
  wind_hole: 'Шквал снёс к провалу. Когда ветер начинает выть, зажми E / Shift или встань за скалу.',
  partner: 'Связка: одна жизнь на двоих. Держитесь ближе — касание вытащит из срыва, а упор рядом прикроет от шквала.',
  partner_lost: 'Связь с напарником оборвалась. В связке идут только вдвоём.',
};
const KIT_CHECK = '<svg viewBox="0 0 16 16"><path d="m3.5 8.4 3 3 6-6.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const KIT_PACK = '<svg class="kk-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4.2V3a2.5 2.5 0 0 1 5 0v1.2" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="2.8" y="4.2" width="10.4" height="10.3" rx="3" fill="currentColor"/><rect x="5.2" y="8.6" width="5.6" height="3.4" rx="1" fill="none" stroke="var(--card-bg)" stroke-width="1.2"/></svg>';
const BARS_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="8.5" width="3.2" height="6" rx="1" fill="currentColor"/><rect x="6.4" y="5" width="3.2" height="9.5" rx="1" fill="currentColor"/><rect x="11.3" y="1.5" width="3.2" height="13" rx="1" fill="currentColor"/></svg>';
const MTN_ICONS = {
  everest: '<svg class="mtn-ic" viewBox="0 0 40 24" aria-hidden="true"><path class="rk" d="M0 24v-4h4v-4h4v-2h4v-4h4V6h4V3h4v4h3v4h4v3h4v4h5v6z"/><path class="sn" d="M16 10V6h4V3h4v4h3v4h-3V9h-4v3h-2v-2z"/></svg>',
  k2: '<svg class="mtn-ic" viewBox="0 0 40 24" aria-hidden="true"><path class="rk" d="M4 24v-3h4v-4h4v-4h3V9h3V4h2V1h2v3h2v5h3v4h3v4h3v4h3v3z"/><path class="sn" d="M15 13V9h3V4h2V1h2v3h2v5h3v4h-3v-2h-3v3h-3v-2z"/></svg>',
};

export const BADGES = [
  { id: 'everest_7k', name: 'Выше 7 000 м', sub: 'Эверест' },
  { id: 'everest_summit', name: 'Вершина 8 848 м', sub: 'Эверест' },
  { id: 'summit_postcard', name: 'Открытка с вершины', sub: 'Два флага на 8 848 м' },
  { id: 'summit_hug', name: 'Вместе на вершине', sub: 'Обнимашки на 8 848 м' },
  { id: 'summit_explorer', name: 'Хранительница вершины', sub: 'Все 5 секретов 8 848 м' },
  { id: 'k2_abruzzi', name: 'Ребро Абруцци', sub: 'K2 · глава 2' },
  { id: 'k2_pyramid', name: 'Чёрная пирамида', sub: 'K2 · глава 3' },
  { id: 'k2_bottleneck', name: 'Горлышко K2', sub: 'K2 · глава 5' },
  { id: 'k2_summit', name: 'Вершина K2 · 8 611 м', sub: 'Дикая гора пройдена' },
  { id: 'k2_explorer', name: 'Хранитель Чогори', sub: 'Все 5 мест на 8 611 м' },
  { id: 'avalanche_hero', name: 'Быстрее лавины', sub: 'Погоня' },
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
  sfx, eggs, onEgg, checkpoint, getMenuInfo, onWardrobe, onRouteMap, onSummitCert, getTogether, onTogether, getVersus, onVersus,
  getTutorial, onTutorial,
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
    if (document.getElementById('sm-modal')?.classList.contains('on')) return; // summit window on top: it handles its own keys
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
    if (currentScreen === 'starter_kit') {
      if (e.repeat) return;
      if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); kitPick(); }
      else if (['ArrowLeft', 'KeyA', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); starterKit.move?.(-1); }
      else if (['ArrowRight', 'KeyD', 'ArrowDown', 'KeyS'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); starterKit.move?.(1); }
      return;
    }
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
    // one source of truth: the mountain the live world (and its camp map) is on
    const info = getMenuInfo?.() || { cps: [], forecast: '' };
    const m = info.mountain ? (info.mountain === 'k2' && !k2Open ? 'everest' : info.mountain) : (d.mountain === 'k2' && k2Open ? 'k2' : 'everest');
    const isK2 = m === 'k2';
    const bestLane = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    const g = giftReady();
    const desk = isDesktop();
    const selBand = d.startCp?.[m] || 0;
    const validSel = info.cps.some((c) => c.band === selBand && c.unlocked) ? selBand : 0;
    titleBand = validSel;
    const chosenCp = info.cps.find((c) => c.band === validSel) || info.cps[0] || { shortName: 'База', name: 'Базовый лагерь', alt: 0 };
    const openCount = info.cps.filter((c) => c.unlocked).length;
    const summitCp = info.cps.find((c) => c.summit && c.unlocked) || null;
    const summitQuickBtn = summitCp && validSel !== summitCp.band
      ? `<button type="button" data-a="go-summit" class="summit-pill" title="Сразу на вершину — гулять и искать секреты"><span aria-hidden="true">🏔</span><span>${isK2 ? 'Вершина K2 · 8 611 м' : 'Вершина · 8 848 м'}</span></button>`
      : '';

    // camp map: highest camp on top, base at the bottom next to the pill, like the trail itself
    const cpRows = info.cps.slice().reverse().map((c) => {
      const on = c.band === validSel;
      const cls = on ? 'cp-row on' : c.unlocked ? 'cp-row' : 'cp-row locked';
      const tip = c.unlocked ? `${c.name} · ${fmt(c.alt)} м` : `Откроется, когда поднимешься до ${fmt(c.alt)} м`;
      return `<button type="button" class="${cls}" data-cp="${c.band}" role="option" aria-selected="${on}" ${c.unlocked ? '' : 'disabled'} title="${tip}">
        <i class="cp-node${c.summit ? ' top' : ''}" aria-hidden="true"></i>
        <span class="cp-name">${c.band === 0 ? (isK2 ? 'Базовый лагерь K2' : 'Базовый лагерь') : c.name}${c.sub ? `<small class="cp-sub">${esc(c.sub)}</small>` : ''}</span>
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
    // K2 control strip: «Обучение» + «Вместе» switches and the quiet run roll, one slim row over the mountain.
    // «Вместе» keeps .tg-toggle / data-a="together" / .tg-chip so setTogether(info) patches it in place.
    const tg = isK2 ? getTogether?.() : null;
    const tut = isK2 ? getTutorial?.() : null;
    const tutOn = !!tut?.on;
    const tutMeta = tutOn && tut.total > 0 ? `<small class="ks-meta">${Math.min(tut.seenCount || 0, tut.total)}/${tut.total}</small>` : '';
    const k2Strip = isK2 && (tg || tut) ? `<div class="k2-strip t-ui" role="group" aria-label="K2">
        ${tut ? `<button type="button" class="ks-sw${tutOn ? ' on' : ''}" data-a="tutorial" role="switch" aria-checked="${tutOn}" title="Обучение: подсказка-пауза у первой встречи каждого препятствия">
          <span class="tg-track" aria-hidden="true"><i></i></span><span>Обучение</span>${tutMeta}
        </button>` : ''}
        ${tut && tg ? '<i class="ks-sep" aria-hidden="true"></i>' : ''}
        ${tg ? `<span class="ks-tg">
          <button type="button" class="ks-sw tg-toggle${tg.on ? ' on' : ''}" data-a="together" role="switch" aria-checked="${tg.on}" title="Вместе: один маршрут K2 на двоих, видно друг друга в пути">
            <span class="tg-track" aria-hidden="true"><i></i></span><span>Вместе</span>
          </button>
          <span class="tg-chip ${esc(tg.tone)}">${esc(tg.label)}</span>
        </span>` : ''}
        ${forecast ? `<i class="ks-sep" aria-hidden="true"></i><span class="ks-roll" title="Этот забег: ${esc(forecast)}">${DICE_ICON}<span>${esc(forecast)}</span></span>` : ''}
      </div>` : '';

    // Everest: «Токсичные отношения» — online race on the 7–8 km sprint (Camp III → South Col), first to 5
    const vsI = !isK2 ? getVersus?.() : null;
    const evStrip = vsI ? `<div class="k2-strip t-ui" role="group" aria-label="Эверест">
        <span class="ks-tg">
          <button type="button" class="ks-sw tg-toggle${vsI.on ? ' on' : ''}" data-a="versus" role="switch" aria-checked="${vsI.on}" title="Токсичные отношения: гонка вдвоём от Лагеря III до Южного седла · кто сорвался — очко сопернику · до 5 очков, дошёл до седла — сразу победа">
            <span class="tg-track" aria-hidden="true"><i></i></span><span>😈 Токсичные отношения</span>
          </button>
          <span class="tg-chip ${esc(vsI.tone)}">${esc(vsI.label)}</span>
        </span>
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
          ${k2Strip}${evStrip}
          <div class="t-start t-ui">
            <div class="cp-bar">
              <div class="cp-wrap">
                <button type="button" class="cp-pill" aria-haspopup="listbox" aria-expanded="false" title="Откуда стартовать">
                  <span class="cp-pin" aria-hidden="true">${chosenCp.summit ? '🏔' : '⛺'}</span>
                  <span class="cp-pill-txt">Старт: <b>${chosenCp.shortName || chosenCp.name}</b> · ${fmt(chosenCp.alt)} м</span>
                  <span class="cp-count">${openCount}/${info.cps.length}</span>
                  <span class="chev" aria-hidden="true"></span>
                </button>
                <div class="cp-pop" role="listbox" aria-label="Старт с лагеря">
                  <div class="cp-pop-head"><b>Откуда стартуем?</b><small>Лагеря открываются, когда до них дойдёшь</small></div>
                  <div class="cp-trail">${cpRows}</div>
                </div>
              </div>
              ${summitQuickBtn}
            </div>
            <button type="button" data-a="play" class="play-btn">
              <span class="play-ic" aria-hidden="true"></span>
              <span>${chosenCp.summit ? (isK2 ? 'На вершину K2' : 'На вершину') : (isK2 ? 'В путь на K2' : 'В путь')}</span>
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
            ? (isK2 ? 'WASD — шаг · E / Shift — ледоруб · R — повтор · Esc — пауза' : 'WASD или стрелки — ход · R — мгновенный повтор · Esc — пауза')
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
      if (a === 'go-summit' && summitCp) {
        e.stopPropagation(); sfx?.('ui');
        const cur = save.get();
        save.set({ startCp: { ...(cur.startCp || {}), [m]: summitCp.band } });
        onCheckpoint?.(summitCp.band);
        hide();
        onStart({ mountain: m, band: summitCp.band });
        return;
      }
      if (a === 'together') { e.stopPropagation(); sfx?.('ui'); onTogether?.(!getTogether?.()?.on); title(); return; }
      if (a === 'versus') { e.stopPropagation(); sfx?.('ui'); onVersus?.(!getVersus?.()?.on); title(); return; }
      if (a === 'tutorial') { e.stopPropagation(); sfx?.('ui'); onTutorial?.(!getTutorial?.()?.on); title(); return; }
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
    // milestone stamps only when earned this run
    const stamps = [
      isBest ? '<span class="os-stamp">Новый рекорд!</span>' : '',
      run.unlockedK2 ? '<span class="os-stamp gold">K2 открыта!</span>' : '',
      isK2 && run.summited ? '<span class="os-stamp gold">K2 · 8 611 м!</span>'
        : run.summitPlanted ? '<span class="os-stamp gold">Открытка с вершины</span>' : (run.summited ? '<span class="os-stamp gold">Вершина!</span>' : ''),
    ].join('');

    const info = getMenuInfo?.() || { cps: [] };
    const savedBand = Number(d.startCp?.[m]) || 0;
    const chosenCp = info.cps.find((c) => c.band === savedBand && c.unlocked) || info.cps[0] || { band: 0, shortName: 'База', name: 'Базовый лагерь' };
    resultsBand = chosenCp.band || 0;
    const summitCp = info.cps.find((c) => c.summit && c.unlocked) || null;
    const showSummitJump = !!summitCp && resultsBand !== summitCp.band;
    const againSub = resultsBand > 0 ? `<small>старт: ${esc(chosenCp.shortName || chosenCp.name)}</small>` : '';
    const partner = mapPartner(m);
    const bestAlt = altitudeAt(Math.max(bestLane, run.maxLane), m);
    // one fact per run, even if the card re-renders (gift modal, partner sync)
    const fact = run.fact || (run.fact = factFor(biome.id, run.maxLane));
    const loot = [
      run.tokens ? `<span class="rb-it">${FLAG_TOKEN}<b>+${run.tokens}</b>${plural(run.tokens, 'флажок', 'флажка', 'флажков')}</span>` : '',
      run.litter ? `<span class="rb-it">${LEAF_ICON}<b>+${run.litter}</b>чистая гора</span>` : '',
      ...(run.newBadges || []).map((b) => `<span class="rb-it rb-badge" title="${esc(b.sub || '')}">${medal(b.id, 'sm')}<span>${esc(b.name)}</span></span>`),
    ].filter(Boolean).join('');
    const gc = run.giftCamp;
    const k2 = isK2 ? run.k2 : null;
    // Compact build + route + skill story strip for K2 Results Journal
    const k2Story = (() => {
      if (!k2 || k2.visitOnly) return '';
      const chips = [];
      const kitObj = k2.kit ? STARTER_KIT_BY_ID.get(k2.kit) : null;
      if (kitObj) chips.push(`<span class="ks-chip kit" title="${esc(kitObj.name)}">${kitObj.icon} ${esc(kitObj.name)}</span>`);
      for (const tid of (k2.twists || []).slice(0, 4)) {
        const c = CARD_BY_ID.get(tid);
        if (c) chips.push(`<span class="ks-chip" title="${esc(c.name)}">${c.icon} ${esc(c.name)}</span>`);
      }
      const routeHtml = k2.route?.length
        ? `<div class="ks-route"><span>Развилки:</span> ${k2.route.map((n) => `<b>${esc(n)}</b>`).join(' → ')}</div>`
        : '';
      const hl = k2.highlights || {};
      const stats = [
        hl.cleanLeaps > 0 ? `⛏ ${hl.cleanLeaps} ${plural(hl.cleanLeaps, 'прыжок', 'прыжка', 'прыжков')}` : '',
        hl.perfectBraces > 0 ? `✦ ${hl.perfectBraces} ${plural(hl.perfectBraces, 'идеальный упор', 'идеальных упора', 'идеальных упоров')}` : '',
        hl.flowEvents > 0 ? `✨ ${hl.flowEvents} ${plural(hl.flowEvents, 'заряд Потока', 'заряда Потока', 'зарядов Потока')}` : '',
      ].filter(Boolean);
      const hlHtml = stats.length ? `<div class="ks-stats">${stats.map((s) => `<span>${s}</span>`).join('')}</div>` : '';
      if (!chips.length && !routeHtml && !hlHtml) return '';
      return `<div class="kj-story">${chips.length ? `<div class="ks-build">${chips.join('')}</div>` : ''}${routeHtml}${hlHtml}</div>`;
    })();
    const k2Journal = !k2 ? '' : (k2.visitOnly ? `
            <div class="k2-summit-card">
              <div class="ksc-kick"><span aria-hidden="true">✦</span> Прогулка на вершине K2</div>
              <h3>Рассвет над Чогори · 8 611 м</h3>
              <p>Тихий визит на вершину — можно вернуться за фото или памятными местами в любой момент.</p>
              <small class="ksc-date">${esc(k2.date || '')}</small>
            </div>` : run.summited ? `
            <div class="k2-summit-card">
              <div class="ksc-kick"><span aria-hidden="true">✦</span> Вершина K2 · Чогори${k2.startCampName ? ` · старт: ${esc(k2.startCampName)}` : ''}</div>
              <h3>${esc(k2.summitTitle || 'Дикая гора пройдена')}</h3>
              <p>${esc(k2.summitLine || 'Все шесть глав пройдены — от Балторо до рассвета.')}</p>
              ${k2Track({ ...k2, summited: true, frac: 1 })}
              ${k2Story}
              <small class="ksc-date">${esc(k2.date || '')}</small>
            </div>` : `
            <div class="k2-journal">
              <div class="kj-head"><span class="kj-ch">Глава ${k2.chapter?.n || 1} из 6</span><b>${esc(k2.chapter?.name || '')}</b><span class="kj-of">${fmt(alt)} из 8 611 м</span></div>
              ${k2Track(k2)}
              ${k2Story}
              ${run.together?.line ? `<div class="kj-tg">${esc(run.together.line)}</div>` : ''}
            </div>`);
    const curKitObj = isK2 ? STARTER_KIT_BY_ID.get(d.lastK2Kit) : null;
    root.innerHTML = `
      <div class="screen os results ${isK2 ? 'is-k2' : ''}">
        ${stageLayers()}
        <div class="os-layout os-res">
          <div class="os-frame" aria-hidden="true"><span class="os-hint">${desk ? '↻ Потяни, чтобы покрутить гору' : '↻ Проведи пальцем по горе'}</span></div>
          <header class="os-head">
            <div class="os-alt">${fmt(alt)}<small>м</small></div>
            <div class="os-where"><span class="os-biome"><i aria-hidden="true"></i>${isK2 ? 'K2 · ' : ''}${esc(biome.name)}</span>${stamps}</div>
            ${loot ? `<div class="os-ribbon">${loot}</div>` : ''}
            ${k2Journal}
          </header>
          <aside class="os-fact"><p>${esc(fact)}</p></aside>
          <nav class="os-dock" aria-label="Что дальше">
            ${gc ? `<button type="button" data-a="camp-gift" class="os-gift"><span class="og-ic" aria-hidden="true">🎁</span><span class="og-tx"><b>Оставить подарок для ${rivalGenitive(save.rival())}</b><small>${esc(gc.name)}${gc.lane != null ? ` · ${fmt(altitudeAt(gc.lane, m))} м` : ''}</small></span></button>` : ''}
            ${run.unlockedK2 ? '<button type="button" data-a="go-k2" class="os-k2">🏔 Попробовать K2</button>' : ''}
            ${run.summited && !isK2 ? '<button type="button" data-a="cert" class="os-k2">📜 Сертификат восхождения</button>' : ''}
            ${run.summited && isK2 ? '<button type="button" data-a="cert" class="os-menu os-cert" title="Сертификат K2"><span class="oc-ic" aria-hidden="true">📜</span><span>Сертификат</span></button>' : ''}
            ${showSummitJump ? `<button type="button" data-a="go-summit" class="os-k2" title="Прогулка по вершине без подъёма">🏔 ${isK2 ? 'На вершину K2 · 8 611 м' : 'На вершину · 8 848 м'}</button>` : ''}
            ${isK2 && !k2?.visitOnly ? `<button type="button" data-a="change-kit" class="os-menu os-kit" title="Выбрать другой стартовый набор K2"><span class="oc-ic" aria-hidden="true">${curKitObj?.icon || '🎒'}</span><span>Набор</span></button>` : ''}
            <button type="button" data-a="home" class="os-menu" title="Меню и выбор лагеря">${MENU_ICON}<span>Меню</span></button>
            <button type="button" data-a="again" class="primary os-again"><span class="oa-tx">Ещё раз${againSub}</span>${desk ? '<kbd>R</kbd>' : ''}</button>
          </nav>
        </div>
      </div>`;
    root.className = 'on';
    const scrR = root.querySelector('.results');
    const pins = [{ id: 'now', label: 'Сейчас', alt, color: MAP_COLORS.now, main: true }];
    if (!isBest) pins.push({ id: 'best', label: 'Рекорд', alt: bestAlt, color: MAP_COLORS.best });
    if (partner) pins.push({ id: 'rival', label: partner.name, alt: partner.alt, color: partner.color });
    onRouteMap?.(scrR.querySelector('.route-slot'), { ...run, mountain: m, partner }, {
      frameEl: scrR.querySelector('.os-frame'),
      onProject: pinStage(scrR, pins),
    });
    scrR.addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'home') { sfx?.('ui'); onHome?.(); title(); return; }
      if (a === 'camp-gift' && run.giftCamp) { sfx?.('ui'); onCampGiftFromResults?.(run.giftCamp, run); return; }
      if (a === 'cert') { sfx?.('ui'); onSummitCert?.(m); return; }
      if (a === 'go-k2') { sfx?.('ui'); save.set({ mountain: 'k2' }); onMountain?.('k2'); hide(); onStart({ mountain: 'k2', band: 0 }); return; }
      if (a === 'go-summit' && summitCp) {
        sfx?.('ui');
        const cur = save.get();
        save.set({ startCp: { ...(cur.startCp || {}), [m]: summitCp.band } });
        hide();
        onStart({ mountain: m, band: summitCp.band });
        return;
      }
      if (a === 'change-kit') { sfx?.('ui'); hide(); onStart({ mountain: 'k2', band: resultsBand, pickKit: true }); return; }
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

  // ---------- stats: the same full-bleed rotatable voxel mountain as Results + a frosted records panel ----------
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
    const myTitle = me === 'kasym' ? 'Высоты Касыма' : 'Высоты Арайлым';
    const rival = getRival?.();
    const partner = mapPartner(m);
    const rivAlt = partner ? partner.alt : null;
    const got = d.badges || [];

    // mountain toggle cards
    const tile = (id) => {
      const k2 = id === 'k2';
      if (k2 && !k2Open) {
        return `<div class="sp-mtn locked" title="K2 откроется на Южном седле Эвереста (7 950 м)">
          ${MTN_ICONS.k2}<span class="sp-mtn-tx"><small>K2</small><b>🔒 7 950 м</b></span></div>`;
      }
      const lane = k2 ? (d.bestK2 || 0) : (d.best || 0);
      const on = id === m;
      const played = lane > 0;
      return `<button type="button" class="sp-mtn${on ? ' on' : ''}" data-sm="${id}" aria-pressed="${on}" title="Показать на горе">
        ${MTN_ICONS[id]}<span class="sp-mtn-tx"><small>${k2 ? 'K2' : 'Эверест'}${played ? '' : ' · не играли'}</small><b>${fmt(altitudeAt(lane, id))} м</b></span></button>`;
    };

    // «Кто выше»: an altitude ruler with two bars + the two climbers, higher one on top, one gap line between them
    const RH = 164;
    const yAt = (a) => RH - Math.max(0, Math.min(1, (a - baseAlt) / (summitAlt - baseAlt))) * RH;
    let ruler = '';
    for (let a = Math.ceil((baseAlt + 1) / 1000) * 1000; a < summitAlt; a += 1000) ruler += `<i class="sp-tick" style="top:${yAt(a).toFixed(1)}px"><span>${fmt(a)}</span></i>`;
    const bar = (x, alt, color) => `<u class="sp-bar" style="left:${x}px;height:${(RH - yAt(alt)).toFixed(1)}px;--c:${color}"></u><em class="sp-mk" style="left:${x + 2}px;top:${(yAt(alt) - 8).toFixed(1)}px;--c:${color}"></em>`;
    if (bestLane > 0) ruler += bar(14, bestAlt, MAP_COLORS.best);
    if (rivAlt != null) ruler += bar(42, rivAlt, partner.color);
    const waitId = rival?.id || save.rival();
    const waitName = rival?.name || (waitId === 'kasym' ? 'Касым' : 'Арайлым');
    const row = (name, sub, color, altTxt, dim = false) => `<div class="sp-row${dim ? ' dim' : ''}">
        <span class="sp-av" style="--c:${color}">${esc(name.slice(0, 1))}</span>
        <span class="sp-row-tx"><small>${esc(sub)}</small><b>${altTxt}</b></span>
      </div>`;
    const meRow = row(myName, `${myName} · ты`, MAP_COLORS.best, bestLane > 0 ? `${fmt(bestAlt)} <span>м</span>` : '— <span>пока нет</span>');
    let rows;
    if (rivAlt != null) {
      const diff = bestAlt - rivAlt;
      const gap = diff > 0 ? `Ты впереди на ${fmt(diff)} м` : diff < 0 ? `До рекорда ${rivalGenitive(partner.id || save.rival())} ${fmt(-diff)} м` : 'Вровень';
      const pRow = row(partner.name, partner.name, partner.color, `${fmt(rivAlt)} <span>м</span>`);
      rows = diff >= 0 ? `${meRow}<div class="sp-gap">${gap}</div>${pRow}` : `${pRow}<div class="sp-gap">${gap}</div>${meRow}`;
    } else {
      const note = isK2 ? (waitId === 'arailym' ? 'ещё не была на K2' : 'ещё не был на K2') : 'ждём первый забег';
      rows = `${row(waitName, waitName, partnerColor(waitId), `— <span>${note}</span>`, true)}<div class="sp-gap empty"></div>${meRow}`;
    }

    // badges: earned medals, then quiet locked dots that explain how to earn each one
    const earned = BADGES.filter((b) => got.includes(b.id));
    const locked = BADGES.filter((b) => !got.includes(b.id));
    const medals = earned.map((b) => `<span class="sp-medal" title="${esc(b.sub)}">${medal(b.id)}<span>${esc(b.name)}</span></span>`).join('');
    const dots = locked.map((b) => `<button type="button" class="sp-dot" data-tip="${esc(`${b.name} — ${BADGE_ART[b.id]?.how || b.sub}`)}" title="${esc(`${b.name} — ${BADGE_ART[b.id]?.how || b.sub}`)}" aria-label="${esc(`Закрыт: ${b.name}`)}"></button>`).join('');
    const lockedLine = locked.length ? `ещё ${locked.length} ${plural(locked.length, 'значок', 'значка', 'значков')} впереди` : 'Все значки собраны!';

    // Summit Keepsake: shows Everest 8,848 m on Everest tab and K2 Chogori 8,611 m on K2 tab!
    let postcard;
    if (isK2) {
      const k2Best = altitudeAt(d.bestK2 || 0, 'k2');
      if (got.includes('k2_summit') || (d.bestK2 || 0) >= 1200) {
        const date = d.k2SummitAt ? new Date(d.k2SummitAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
        postcard = `<div class="sp-post got"><span class="sp-post-ph" aria-hidden="true"><i></i><i></i></span><span class="sp-post-tx"><b>Рассвет на Чогори · 8 611 м</b><span>Дикая гора пройдена${date ? ` · ${esc(date)}` : ''}</span></span></div>`;
      } else {
        const left = Math.max(0, 8611 - k2Best);
        const prog = Math.max(0, Math.min(100, ((k2Best - 3600) / (8611 - 3600)) * 100));
        postcard = `<div class="sp-post"><span class="sp-post-ph locked" aria-hidden="true"></span><span class="sp-post-tx"><b>Рассвет на Чогори · 8 611 м</b><span>Откроется на вершине K2. Осталось ${fmt(left)}&nbsp;м.</span><span class="sp-prog"><i style="width:${prog.toFixed(1)}%"></i></span></span></div>`;
      }
    } else {
      const evBest = altitudeAt(d.best || 0, 'everest');
      if (got.includes('summit_postcard')) {
        const date = d.summitPostcardAt ? new Date(d.summitPostcardAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
        postcard = `<div class="sp-post got"><span class="sp-post-ph" aria-hidden="true"><i></i><i></i></span><span class="sp-post-tx"><b>Открытка с вершины · 8 848 м</b><span>Два флага на крыше мира${date ? ` · ${esc(date)}` : ''}</span></span></div>`;
      } else {
        const left = Math.max(0, 8848 - evBest);
        const prog = Math.max(0, Math.min(100, ((evBest - 5364) / (8848 - 5364)) * 100));
        postcard = `<div class="sp-post"><span class="sp-post-ph locked" aria-hidden="true"></span><span class="sp-post-tx"><b>Открытка с вершины · 8 848 м</b><span>${left > 0 ? `Откроется на вершине. Осталось ${fmt(left)}&nbsp;м.` : 'Вершина пройдена: поставь на ней флаг.'}</span><span class="sp-prog"><i style="width:${prog.toFixed(1)}%"></i></span></span></div>`;
      }
    }

    root.innerHTML = `
      <div class="screen os stats ${isK2 ? 'is-k2' : ''}">
        ${stageLayers()}
        <div class="os-layout os-st">
          <h1 class="os-title">${myTitle}</h1>
          <div class="os-frame" aria-hidden="true"><span class="os-hint">${desk ? '↻ Потяни, чтобы покрутить гору' : '↻ Проведи пальцем по горе'}</span></div>
          <aside class="st-panel" role="dialog" aria-modal="true" aria-labelledby="sp-title">
            <div class="sp-head"><h2 id="sp-title">Рекорды</h2><button type="button" data-a="close" class="sp-back">Назад${desk ? '<kbd>Esc</kbd>' : ''}</button></div>
            <div class="sp-seg">${tile('everest')}${tile('k2')}</div>
            <section class="sp-sec">
              <div class="sp-lbl">Кто выше · ${isK2 ? 'K2' : 'Эверест'}</div>
              <div class="sp-h2h"><div class="sp-ruler" style="height:${RH}px">${ruler}</div><div class="sp-rows">${rows}</div></div>
            </section>
            <div class="sp-tallies">
              <div><b>${fmt(d.runs || 0)}</b><span>${plural(d.runs || 0, 'забег', 'забега', 'забегов')}</span></div>
              <div><b>${fmt(d.litter || 0)}</b><span>чистая гора</span></div>
              <div><b>${got.length}<small> / ${BADGES.length}</small></b><span>значков</span></div>
            </div>
            <section class="sp-sec">
              <div class="sp-lbl">Значки</div>
              ${medals ? `<div class="sp-medals">${medals}</div>` : ''}
              ${dots ? `<div class="sp-locked">${dots}</div>` : ''}
              <div class="sp-tip" aria-live="polite">${lockedLine}</div>
            </section>
            ${postcard}
          </aside>
        </div>
      </div>`;
    root.className = 'on';
    const scr = root.querySelector('.stats');
    const close = () => { sfx?.('ui'); statsM = null; title(); };
    const pins = [];
    if (bestLane > 4) pins.push({ id: 'now', label: myName, alt: bestAlt, color: MAP_COLORS.best, main: true });
    if (partner) pins.push({ id: 'rival', label: partner.name, alt: partner.alt, color: partner.color });
    onRouteMap?.(scr.querySelector('.route-slot'), { mountain: m, maxLane: bestLane, statsOnly: true, partner }, {
      frameEl: scr.querySelector('.os-frame'),
      onProject: pinStage(scr, pins),
      onTapEmpty: close,
    });
    // locked dots: hover, focus or tap shows how to earn the badge on the line below
    const tip = scr.querySelector('.sp-tip');
    const showTip = (e) => { const dot = e.target.closest?.('.sp-dot'); if (dot && tip) tip.textContent = `🔒 ${dot.dataset.tip}`; };
    scr.addEventListener('mouseover', showTip);
    scr.addEventListener('focusin', showTip);
    scr.querySelector('.sp-locked')?.addEventListener('mouseleave', () => { if (tip && !scr.querySelector('.sp-dot:focus')) tip.textContent = lockedLine; });
    scr.addEventListener('click', (e) => {
      const smBtn = e.target.closest('button[data-sm]');
      if (smBtn) { e.stopPropagation(); if (smBtn.dataset.sm !== statsM) { sfx?.('ui'); stats(smBtn.dataset.sm); } return; }
      if (e.target.closest('.sp-dot')) { e.stopPropagation(); showTip(e); return; }
      const a = e.target.closest('button')?.dataset.a;
      // «Назад» or a click on the open background (outside the panel) returns to the title
      if (a === 'close' || (!e.target.closest('.st-panel') && !e.target.closest('.route-canvas'))) { e.stopPropagation(); close(); }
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

  // ---------- K2 Run 2+ Base Camp 1-of-3 Starter Kit (own slot outside the 3 campfire twists) ----------
  // Expedition loadout: three gear cards with vector emblems, 1/2/3 keycaps and a «В путь · Enter» confirm.
  // A click on a card still takes it at once; keys move the highlight and Enter / Space / Esc take it (main.js → kitPick()).
  let kitSel = 0, kitPickFn = null;
  function starterKit({ kits = [], selectedId = null, radio = null, campName = null, onPick }) {
    currentScreen = 'starter_kit';
    kitSel = Math.max(0, kits.findIndex((k) => k.id === selectedId));
    kitPickFn = (idx) => {
      const kit = kits[idx];
      if (!kit) return false;
      sfx?.('ui'); hide(); kitPickFn = null; onPick?.(kit.id);
      return true;
    };
    const card = (k, idx) => {
      const art = KIT_ART[k.id];
      const perks = art?.perks?.length
        ? `<span class="kc-perks">${art.perks.map((p) => `<i>${esc(p)}</i>`).join('')}</span>`
        : `<small class="kc-desc">${esc(k.desc)}</small>`;
      return `
              <button type="button" class="kit-card ${art ? `role-${art.role}` : ''}${idx === kitSel ? ' sel' : ''}" data-kit="${idx}" aria-pressed="${idx === kitSel}" title="${esc(k.desc)}">
                <span class="kc-top"><kbd class="kc-key">${idx + 1}</kbd>${art ? `<span class="kc-role">${esc(art.label)}</span>` : ''}<span class="kc-check" aria-hidden="true">${KIT_CHECK}</span></span>
                <span class="kc-art" aria-hidden="true">${art ? art.svg : `<span class="kc-emoji">${esc(k.icon)}</span>`}</span>
                <b class="kc-name">${esc(k.name)}</b>
                ${perks}
              </button>`;
    };
    root.innerHTML = `
      <div class="screen camp-modal kit-modal is-k2">
        <div class="kit-sheet" role="dialog" aria-modal="true" aria-labelledby="kit-title">
          ${radioStrip(radio, 'in-kit')}
          <div class="kit-head">
            <span class="kit-kick">${KIT_PACK}Экспедиция K2</span>
            <h2 id="kit-title">${campName ? `Сборы · ${esc(campName)}` : 'Сборы в базовом лагере'}</h2>
            <p>Одна вещь в рюкзак на весь путь</p>
          </div>
          <div class="kit-cards">${kits.map(card).join('')}
          </div>
          <div class="kit-foot">
            <span class="kit-keys"><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><span>выбрать</span></span>
            <button type="button" class="primary kit-go" data-a="kit-go"><span>В путь</span><kbd>Enter</kbd></button>
          </div>
        </div>
      </div>`;
    root.className = 'on';
    const setSel = (i) => {
      kitSel = (i + kits.length) % kits.length;
      root.querySelectorAll('.kit-card').forEach((b, j) => { b.classList.toggle('sel', j === kitSel); b.setAttribute('aria-pressed', j === kitSel ? 'true' : 'false'); });
    };
    starterKit.move = (d) => { sfx?.('ui'); setSel(kitSel + d); };
    root.querySelector('.kit-modal').addEventListener('click', (e) => {
      if (e.target.closest('button[data-a="kit-go"]')) { e.stopPropagation(); kitPickFn?.(kitSel); return; }
      const b = e.target.closest('button[data-kit]');
      if (!b) return;
      e.stopPropagation();
      kitPickFn?.(parseInt(b.dataset.kit, 10) || 0);
    });
  }
  // keys from main.js: 1/2/3 pick at once; Enter / Space / Esc take the highlighted kit
  const kitPick = (idx = kitSel) => (currentScreen === 'starter_kit' && kitPickFn ? kitPickFn(idx) : false);

  // ---------- Partner Camp Gift Composer ----------
  function campGift(camp, { fromProfile = save.profile(), existingGift = null, onSend, onCancel }) {
    currentScreen = 'camp_gift';
    const rivGen = rivalGenitive(save.rival());
    let chosenKind = 'rope'; // tea merged into the rope: the gift is always a Sherpa rope
    const presets = giftNotePresets(fromProfile);
    const initialNote = existingGift?.note || '';

    root.innerHTML = `
      <div class="screen camp-modal">
        <div class="gift-composer" role="dialog" aria-modal="true" aria-labelledby="gc-title">
          <div class="gc-head">
            <h2 id="gc-title">Подарок для ${rivGen} · ${esc(camp.name)}</h2>
            <p>Свёрток будет ждать прямо у палатки на следующем подъёме</p>
          </div>
          <div class="gift-seg">
            <div class="gseg-opt on">
              <span class="gseg-ic" aria-hidden="true">🪢</span>
              <span class="gseg-txt"><b>Верёвка шерпы</b><small>Спасёт один раз: от срыва или удара</small></span>
            </div>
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

  // live room status update without re-rendering the title (keeps the camp map open)
  function setTogether(info) {
    if (currentScreen !== 'title' || !info) return;
    const chip = root.querySelector('.tg-chip'), btn = root.querySelector('.tg-toggle');
    if (chip) { chip.textContent = info.label; chip.className = `tg-chip ${info.tone}`; }
    if (btn) { btn.classList.toggle('on', !!info.on); btn.setAttribute('aria-checked', info.on ? 'true' : 'false'); }
  }

  function hide() { root.className = ''; root.innerHTML = ''; currentScreen = null; }
  const visible = () => root.classList.contains('on');
  const screen = () => currentScreen;
  return { title, results, stats, tent, bag, settings, campChoice, campGift, starterKit, kitPick, chooseProfile, setTogether, hide, visible, screen, isUnlocked };
}
