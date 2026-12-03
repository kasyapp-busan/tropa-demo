// Everest summit moment (DOM): arrival title card + flash, summit explore panel, the summit plaque, the summit book
// with a note tucked inside, the panorama captions, a downloadable climb certificate and summit photo,
// and the one-time "you climbed Everest" welcome for players who summited before this update.
import { SUMMIT_POIS } from './world.js';

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const SUMMIT_POI_COUNT = SUMMIT_POIS.length;
export const K2_SUMMIT_LANE = 1200;
export const K2_SUMMIT_TOP = 1208;
export const K2_SUMMIT_POIS = [
  { id: 'k2_axe_flags', lane: 1202, col: 0, label: 'Ледоруб и флажки K2' },
  { id: 'k2_panorama',  lane: 1204, col: -3, label: 'Панорама Каракорума' },
  { id: 'k2_logbook',   lane: 1204, col: 3, label: 'Книга вершины Чогори' },
  { id: 'k2_beacon',    lane: 1206, col: 0, label: 'Маяк рассвета' },
];
export const K2_SUMMIT_POI_COUNT = K2_SUMMIT_POIS.length;
export const K2_SUMMIT_NOTE = 'Арайлым, ты прошла и Дикую гору.\nОт ледника Балторо до рассвета на 8 611 м — я знал, что ты дойдёшь.\nВстретимся на вершине с горячим чаем.';
export const K2_SUMMIT_NOTE_SIGN = '— Касым ♥';
export const getSummitPois = (mountain = 'everest') => (mountain === 'k2' ? K2_SUMMIT_POIS : SUMMIT_POIS);
export const fmtDate = (ts) => new Date(ts || Date.now()).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

const CSS = `
#sm-flash { position: fixed; inset: 0; z-index: 8; pointer-events: none; background: radial-gradient(circle at 50% 55%, #FFFFFF 0%, #FFF3DE 45%, rgba(255,226,190,.0) 100%); opacity: 0; }
#sm-flash.on { animation: smFlash 1.6s ease-out forwards; }
@keyframes smFlash { 0% { opacity: 0; } 8% { opacity: .95; } 100% { opacity: 0; } }
#sm-card { position: fixed; inset: 0; z-index: 8; pointer-events: none; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; padding-top: 12vh; text-align: center; color: #FFFBF5; opacity: 0; transition: opacity .9s ease; background: radial-gradient(ellipse at 50% 30%, rgba(122,35,56,.34) 0%, rgba(24,39,68,.0) 62%); }
#sm-card.on { opacity: 1; }
#sm-card .sm-k { font: 800 13px/1 -apple-system, "Segoe UI", sans-serif; letter-spacing: .42em; text-transform: uppercase; opacity: 0; transform: translateY(8px); transition: all .9s ease .25s; text-shadow: 0 2px 10px rgba(24,39,68,.55); }
#sm-card .sm-big { font: 700 clamp(84px, 15vw, 168px)/0.95 "PT Serif", Georgia, serif; letter-spacing: .02em; margin: 14px 0 6px; text-shadow: 0 4px 0 #C79B3F, 0 10px 40px rgba(122,35,56,.55), 0 0 60px rgba(255,214,150,.6); opacity: 0; transform: scale(.86); transition: opacity 1s ease .5s, transform 1.6s cubic-bezier(.2,1,.3,1) .5s; }
#sm-card .sm-big small { font-size: .36em; margin-left: .12em; }
#sm-card .sm-line { font: 700 clamp(22px, 2.6vw, 32px)/1.25 "PT Serif", Georgia, serif; opacity: 0; transform: translateY(10px); transition: all 1s ease 1.4s; text-shadow: 0 2px 14px rgba(24,39,68,.7); }
#sm-card .sm-meta { margin-top: 10px; font: 600 14px/1.3 -apple-system, "Segoe UI", sans-serif; opacity: 0; transition: opacity 1s ease 2.1s; text-shadow: 0 1px 8px rgba(24,39,68,.7); }
#sm-card.on .sm-k, #sm-card.on .sm-line { opacity: 1; transform: none; }
#sm-card.on .sm-big { opacity: 1; transform: none; }
#sm-card.on .sm-meta { opacity: .92; }
#sm-explore { position: fixed; left: 50%; bottom: 96px; z-index: 5; transform: translate(-50%, 12px); opacity: 0; pointer-events: none; transition: all .4s cubic-bezier(.2,1,.3,1); display: flex; align-items: center; gap: 10px; padding: 9px 16px 9px 12px; border-radius: 999px; background: rgba(250,246,240,.94); box-shadow: 0 3px 0 #E6D9C4, 0 10px 26px rgba(24,39,68,.2); color: #182744; font: 700 14px/1.1 -apple-system, "Segoe UI", sans-serif; }
#sm-explore.on { opacity: 1; transform: translate(-50%, 0); }
#sm-explore .sm-dots { display: flex; gap: 5px; }
#sm-explore .sm-dots i { width: 11px; height: 11px; border-radius: 3px; transform: rotate(45deg); background: #E6DCCB; }
#sm-explore .sm-dots i.on { background: linear-gradient(135deg, #FFE49E, #E0A22E); box-shadow: 0 0 8px rgba(242,200,114,.9); }
#sm-explore small { font-weight: 600; opacity: .7; }
#sm-actions { position: fixed; left: 50%; bottom: 34px; z-index: 5; transform: translate(-50%, 14px); opacity: 0; pointer-events: none; transition: all .35s cubic-bezier(.2,1,.3,1); display: flex; gap: 10px; }
#sm-actions.on { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
#sm-actions button { border: 0; border-radius: 999px; padding: 12px 18px; font: 800 15px/1.1 -apple-system, "Segoe UI", sans-serif; cursor: pointer; color: #182744; background: #FFFFFF; box-shadow: 0 4px 0 #D8CCB8, 0 12px 26px rgba(24,39,68,.22); }
#sm-actions button.gold { background: linear-gradient(180deg, #FFE49E, #F2C872); box-shadow: 0 4px 0 #C79B3F, 0 12px 26px rgba(24,39,68,.25); }
#sm-actions kbd { display: inline-block; margin-left: 7px; padding: 2px 6px; border-radius: 6px; background: rgba(24,39,68,.1); font: 700 11px/1.2 -apple-system, "Segoe UI", sans-serif; }
body:not(.playing) #sm-explore, body:not(.playing) #sm-actions { opacity: 0 !important; pointer-events: none !important; }
body.sm-photo #hud, body.sm-photo #sm-explore, body.sm-photo #sm-actions, body.sm-photo #egg-toast { opacity: 0 !important; }
#sm-modal { position: fixed; inset: 0; z-index: 9; display: none; align-items: center; justify-content: center; padding: 16px; background: rgba(24,39,68,.42); backdrop-filter: blur(3px); }
#sm-modal.on { display: flex; animation: smIn .35s ease; }
@keyframes smIn { from { opacity: 0; } to { opacity: 1; } }
.sm-sheet { position: relative; width: min(560px, 100%); max-height: calc(100vh - 32px); overflow-y: auto; border-radius: 22px; padding: 26px 28px 22px; background: #FFFBF3; color: #182744; box-shadow: 0 6px 0 #E3D3B8, 0 30px 70px rgba(13,25,51,.4); animation: smPop .45s cubic-bezier(.2,1.2,.3,1); }
@keyframes smPop { from { transform: translateY(18px) scale(.97); } to { transform: none; } }
.sm-sheet h2 { margin: 0 0 4px; font: 700 28px/1.15 "PT Serif", Georgia, serif; }
.sm-sheet .sm-kick { font: 800 11px/1 -apple-system, "Segoe UI", sans-serif; letter-spacing: .22em; text-transform: uppercase; color: #C84664; margin-bottom: 10px; }
.sm-sheet p { margin: 8px 0; font: 500 15px/1.5 -apple-system, "Segoe UI", sans-serif; }
.sm-sheet .sm-btns { display: flex; flex-wrap: wrap; gap: 10px; justify-content: flex-end; margin-top: 18px; }
.sm-sheet button { border: 0; border-radius: 14px; padding: 11px 16px; font: 800 14.5px/1.1 -apple-system, "Segoe UI", sans-serif; cursor: pointer; background: #EFE7DA; color: #182744; box-shadow: 0 3px 0 #DDD0BC; }
.sm-sheet button.gold { background: linear-gradient(180deg, #FFE49E, #F2C872); box-shadow: 0 3px 0 #C79B3F; }
.sm-sheet button:focus-visible { outline: 3px solid #5B8FD0; outline-offset: 2px; }
.sm-book { background: repeating-linear-gradient(180deg, #FFFBF3 0 30px, #E9E2F2 30px 31px); border-left: 6px double #E7A6B8; }
.sm-entries { margin: 14px 0 4px; padding: 0; list-style: none; }
.sm-entries li { display: grid; grid-template-columns: 136px 1fr; gap: 10px; padding: 5px 0; font: 500 14px/1.35 -apple-system, "Segoe UI", sans-serif; }
.sm-entries li b { font-weight: 700; color: #5E6690; white-space: nowrap; }
.sm-entries li.me { margin-top: 6px; padding: 9px 10px; border-radius: 12px; background: rgba(242,200,114,.25); }
.sm-entries li.me span { font: italic 700 18px/1.3 "PT Serif", Georgia, serif; color: #7A2338; }
.sm-note { margin: 16px 0 4px; padding: 16px 18px 14px; border-radius: 4px; background: #FFF6E0; box-shadow: 0 2px 0 #EAD9B4, 0 10px 22px rgba(122,35,56,.12); transform: rotate(-1.2deg); font: italic 500 17px/1.5 "PT Serif", Georgia, serif; color: #3A2A3A; white-space: pre-line; }
.sm-note .sm-sign { display: block; text-align: right; margin-top: 6px; font-weight: 700; color: #C84664; }
.sm-plaque { text-align: center; background: linear-gradient(160deg, #FFF7E6, #F7E3C2); border: 3px solid #E0B964; }
.sm-plaque .sm-alt { font: 700 64px/1 "PT Serif", Georgia, serif; color: #7A2338; margin: 8px 0 2px; }
.sm-plaque .sm-facts { text-align: left; margin: 14px auto 0; max-width: 420px; }
.sm-plaque .sm-facts div { display: grid; grid-template-columns: 26px 1fr; gap: 8px; padding: 6px 0; font: 500 14px/1.4 -apple-system, "Segoe UI", sans-serif; border-top: 1px dashed rgba(122,35,56,.25); }
.sm-plaque .sm-facts div.me { font-weight: 800; color: #7A2338; }
.sm-welcome { text-align: center; background: radial-gradient(ellipse at 50% 0%, #FFE9D6 0%, #FFFBF3 60%); }
.sm-welcome .sm-mtn { font-size: 54px; line-height: 1; margin-bottom: 6px; }
.sm-chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 14px 0 4px; }
.sm-chips span { padding: 7px 11px; border-radius: 999px; background: #FFFFFF; box-shadow: 0 2px 0 #E6D9C4; font: 700 13px/1 -apple-system, "Segoe UI", sans-serif; }
.medal-disc.legend { position: relative; overflow: hidden; box-shadow: 0 0 0 3px #F2C872, 0 0 16px rgba(242,200,114,.85); }
.medal-disc.legend::after { content: ''; position: absolute; inset: -40%; background: linear-gradient(115deg, transparent 40%, rgba(255,255,255,.75) 50%, transparent 60%); animation: smShine 3.2s ease-in-out infinite; }
@keyframes smShine { 0% { transform: translateX(-60%); } 55%, 100% { transform: translateX(60%); } }
@media (prefers-reduced-motion: reduce) { .medal-disc.legend::after { animation: none; display: none; } #sm-flash.on { animation-duration: .01s; } }
#sm-shot { position: fixed; right: 18px; bottom: 96px; z-index: 9; width: 220px; padding: 8px 8px 26px; background: #fff; box-shadow: 0 14px 34px rgba(13,25,51,.35); transform: rotate(3deg) translateY(20px); opacity: 0; transition: all .45s cubic-bezier(.2,1.2,.3,1); pointer-events: none; }
#sm-shot.on { opacity: 1; transform: rotate(3deg); }
#sm-shot img { display: block; width: 100%; }
#sm-shot span { position: absolute; left: 0; right: 0; bottom: 6px; text-align: center; font: 700 11px/1 -apple-system, "Segoe UI", sans-serif; color: #182744; }
`;

export function createSummitUI({ sfx } = {}) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const mk = (id, html = '') => { const el = document.createElement('div'); el.id = id; el.innerHTML = html; document.body.appendChild(el); return el; };
  const flashEl = mk('sm-flash');
  const cardEl = mk('sm-card');
  const exploreEl = mk('sm-explore');
  const actionsEl = mk('sm-actions');
  const modalEl = mk('sm-modal');
  const shotEl = mk('sm-shot');
  let cardT = 0, modalClose = null, handlers = {};

  actionsEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'photo') handlers.onPhoto?.();
    if (a === 'finish') handlers.onFinish?.();
  });
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) { close(); return; }
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    e.stopPropagation();
    const fn = modalEl._actions?.[b.dataset.a];
    if (fn) fn();
  });
  window.addEventListener('keydown', (e) => {
    if (!modalEl.classList.contains('on')) return;
    if (e.code === 'Escape' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); close(); }
  }, true);

  function flash() { flashEl.classList.remove('on'); void flashEl.offsetWidth; flashEl.classList.add('on'); }
  function arrive({ kicker, big, line, meta, ms = 5200 }) {
    cardEl.innerHTML = `<div class="sm-k">${esc(kicker)}</div><div class="sm-big">${big}</div><div class="sm-line">${esc(line)}</div>${meta ? `<div class="sm-meta">${esc(meta)}</div>` : ''}`;
    cardEl.classList.remove('on'); void cardEl.offsetWidth; cardEl.classList.add('on');
    clearTimeout(cardT); cardT = setTimeout(() => cardEl.classList.remove('on'), ms);
  }
  function hideCard() { clearTimeout(cardT); cardEl.classList.remove('on'); }
  function setExplore(on, found = [], { desk = true, mountain = 'everest' } = {}) {
    exploreEl.classList.toggle('on', !!on);
    actionsEl.classList.toggle('on', !!on);
    if (!on) return;
    const pois = getSummitPois(mountain);
    const n = found.filter((id) => pois.some((p) => p.id === id)).length;
    const dots = pois.map((p) => `<i class="${found.includes(p.id) ? 'on' : ''}"></i>`).join('');
    const title = mountain === 'k2' ? '✦ Вершина K2 · 8 611 м' : '✦ Секреты вершины';
    const html = `<span>${title}</span><span class="sm-dots">${dots}</span><small>${n >= pois.length ? 'все найдены' : 'толкни искорку'}</small>`;
    if (exploreEl._html !== html) { exploreEl.innerHTML = html; exploreEl._html = html; }
    const act = `<button type="button" data-a="photo">📷 Фото${desk ? '<kbd>F</kbd>' : ''}</button><button type="button" data-a="finish" class="gold">🏁 Завершить восхождение${desk ? '<kbd>Enter</kbd>' : ''}</button>`;
    if (actionsEl._html !== act) { actionsEl.innerHTML = act; actionsEl._html = act; }
  }
  function open(html, cls, actions = {}, onClose = null) {
    modalEl.innerHTML = `<div class="sm-sheet ${cls}" role="dialog" aria-modal="true">${html}</div>`;
    modalEl._actions = { close, ...actions };
    modalEl.classList.add('on');
    modalClose = onClose;
    setTimeout(() => modalEl.querySelector('button.gold, button')?.focus(), 30);
  }
  function close() {
    if (!modalEl.classList.contains('on')) return;
    modalEl.classList.remove('on'); modalEl.innerHTML = '';
    sfx?.('ui');
    const fn = modalClose; modalClose = null; fn?.();
  }
  const isOpen = () => modalEl.classList.contains('on');

  function plaque({ name, fem, date, mountain = 'everest' }) {
    if (mountain === 'k2') {
      open(`
        <div class="sm-kick">Дикая гора Каракорума</div>
        <h2>Вершина K2 · Чогори</h2>
        <div class="sm-alt">8 611 м</div>
        <p style="opacity:.75;margin:0">Чогори · Годвин-Остен · вторая вершина планеты</p>
        <div class="sm-facts">
          <div><span>⛏</span><span>31 июля 1954 — первыми сюда поднялись Акилле Компаньони и Лино Лачеделли</span></div>
          <div><span>❄</span><span>16 января 2021 — десять непальских альпинистов совершили первое зимнее восхождение</span></div>
          <div class="me"><span>♥</span><span>${esc(date)} — ${esc(name)}. Каракорум лежит у твоих ног в лучах рассвета.</span></div>
        </div>
        <div class="sm-btns"><button type="button" class="gold" data-a="close">Полюбоваться рассветом</button></div>`, 'sm-plaque');
      return;
    }
    open(`
      <div class="sm-kick">Высшая точка Земли</div>
      <h2>Вершина Эвереста</h2>
      <div class="sm-alt">8 848 м</div>
      <p style="opacity:.75;margin:0">Джомолунгма · Сагарматха · по замеру 2020 года 8 848,86 м</p>
      <div class="sm-facts">
        <div><span>🧗</span><span>29 мая 1953 — первыми здесь стояли Тенцинг Норгей и Эдмунд Хиллари</span></div>
        <div><span>⛰</span><span>16 мая 1975 — Дзюнко Табэи, первая женщина на вершине</span></div>
        <div class="me"><span>♥</span><span>${esc(date)} — ${esc(name)}. Выше тебя сейчас только небо.</span></div>
      </div>
      <div class="sm-btns"><button type="button" class="gold" data-a="close">Постоять ещё минутку</button></div>`, 'sm-plaque');
  }
  function logbook({ name, date, runs, note, sign, onCertificate, mountain = 'everest' }) {
    if (mountain === 'k2') {
      const k2Note = note ?? (name === 'Касым'
        ? 'Касым, Чогори пройдена от первого шага на Балторо до золотого рассвета на 8 611 м.\nВместе с Арайлым эта гора теперь в вашей книге.'
        : K2_SUMMIT_NOTE);
      const k2Sign = sign ?? (name === 'Касым' ? '— Арайлым ♥' : K2_SUMMIT_NOTE_SIGN);
      open(`
        <div class="sm-kick">Книга вершины Чогори · 8 611 м</div>
        <h2>Кто здесь был</h2>
        <ul class="sm-entries">
          <li><b>31.07.1954</b><span>Акилле Компаньони, Лино Лачеделли</span></li>
          <li><b>16.01.2021</b><span>Команда десяти непальских альпинистов (зима)</span></li>
          <li><b>…</b><span>всего несколько сотен восходителей за всю историю</span></li>
          <li class="me"><b>${esc(date)}</b><span>${esc(name)}${runs ? ` · попытка №${fmt(runs)}` : ''}</span></li>
        </ul>
        ${k2Note ? `<div class="sm-note">${esc(k2Note)}<span class="sm-sign">${esc(k2Sign || '')}</span></div>` : ''}
        <div class="sm-btns">
          <button type="button" data-a="cert">📜 Сертификат K2</button>
          <button type="button" class="gold" data-a="close">Закрыть книгу</button>
        </div>`, 'sm-book', { cert: () => onCertificate?.() });
      return;
    }
    open(`
      <div class="sm-kick">Книга вершины</div>
      <h2>Кто здесь был</h2>
      <ul class="sm-entries">
        <li><b>29.05.1953</b><span>Тенцинг Норгей, Эдмунд Хиллари</span></li>
        <li><b>16.05.1975</b><span>Дзюнко Табэи</span></li>
        <li><b>…</b><span>ещё несколько тысяч человек</span></li>
        <li class="me"><b>${esc(date)}</b><span>${esc(name)}${runs ? ` · попытка №${fmt(runs)}` : ''}</span></li>
      </ul>
      ${note ? `<div class="sm-note">${esc(note)}<span class="sm-sign">${esc(sign || '')}</span></div>` : ''}
      <div class="sm-btns">
        <button type="button" data-a="cert">📜 Сертификат восхождения</button>
        <button type="button" class="gold" data-a="close">Закрыть книгу</button>
      </div>`, 'sm-book', { cert: () => onCertificate?.() });
  }
  function welcome({ name, fem, date, onGo, onLater, mountain = 'everest' }) {
    if (mountain === 'k2') {
      open(`
        <div class="sm-mtn">⛰</div>
        <div class="sm-kick">K2 · 8 611 м · ${esc(date)}</div>
        <h2>${esc(name)}, ты ${fem ? 'покорила' : 'покорил'} K2</h2>
        <p>На гребне Чогори уже встал рассвет. Там можно гулять и открыть четыре памятные точки вершины.</p>
        <div class="sm-chips"><span>⛏ Ледоруб и флажки</span><span>🔭 Панорама Каракорума</span><span>📖 Книга Чогори</span><span>✦ Маяк рассвета</span></div>
        <div class="sm-btns"><button type="button" data-a="later">Позже</button><button type="button" class="gold" data-a="go">На вершину K2</button></div>`, 'sm-welcome', {
        go: () => { modalClose = null; modalEl.classList.remove('on'); modalEl.innerHTML = ''; onGo?.(); },
        later: () => { close(); onLater?.(); },
      });
      return;
    }
    open(`
      <div class="sm-mtn">🏔</div>
      <div class="sm-kick">8 848 м · ${esc(date)}</div>
      <h2>${esc(name)}, ты ${fem ? 'покорила' : 'покорил'} Эверест</h2>
      <p>Пока тебя не было, на вершине кое-что появилось. Там можно гулять, и там спрятано пять секретов.</p>
      <div class="sm-chips"><span>📖 Книга вершины</span><span>🔭 Бинокль</span><span>🏔 Высшая точка</span><span>🎏 Лунгта</span><span>♥ Кто-то ждёт</span></div>
      <p style="opacity:.75">Вершина теперь есть в списке стартов: «Вершина · 8 848 м».</p>
      <div class="sm-btns"><button type="button" data-a="later">Позже</button><button type="button" class="gold" data-a="go">На вершину</button></div>`, 'sm-welcome', {
      go: () => { modalClose = null; modalEl.classList.remove('on'); modalEl.innerHTML = ''; onGo?.(); },
      later: () => { close(); onLater?.(); },
    });
  }
  function showShot(url) {
    shotEl.innerHTML = `<img alt="" src="${url}"><span>сохранено ✓</span>`;
    shotEl.classList.remove('on'); void shotEl.offsetWidth; shotEl.classList.add('on');
    clearTimeout(shotEl._t); shotEl._t = setTimeout(() => shotEl.classList.remove('on'), 2600);
  }
  return {
    flash, arrive, hideCard, setExplore, plaque, logbook, welcome, close, isOpen, showShot,
    setHandlers(h) { handlers = { ...handlers, ...h }; },
  };
}

export function downloadDataUrl(url, filename) {
  const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
}

// Summit photo: sky gradient + the live 3D frame inside a white instant-photo border with a handwritten-style caption.
export function composePhoto(glCanvas, sky, { title, sub }) {
  const W = glCanvas.width, H = glCanvas.height;
  const pad = Math.round(Math.min(W, H) * 0.035), foot = Math.round(Math.min(W, H) * 0.13);
  const cv = document.createElement('canvas'); cv.width = W + pad * 2; cv.height = H + pad + foot;
  const c = cv.getContext('2d');
  c.fillStyle = '#FFFFFF'; c.fillRect(0, 0, cv.width, cv.height);
  const g = c.createLinearGradient(0, pad, 0, pad + H);
  g.addColorStop(0, sky.top || '#89BCE8'); g.addColorStop(0.55, sky.mid || '#CBE0F5'); g.addColorStop(1, sky.hor || '#F7DEE6');
  c.fillStyle = g; c.fillRect(pad, pad, W, H);
  c.drawImage(glCanvas, pad, pad, W, H);
  c.fillStyle = '#182744'; c.textAlign = 'center';
  c.font = `700 ${Math.round(foot * 0.34)}px "PT Serif", Georgia, serif`;
  c.fillText(title, cv.width / 2, pad + H + foot * 0.48);
  c.fillStyle = '#C84664';
  c.font = `600 ${Math.round(foot * 0.2)}px -apple-system, "Segoe UI", sans-serif`;
  c.fillText(sub, cv.width / 2, pad + H + foot * 0.8);
  return cv.toDataURL('image/png');
}

// Climb certificate (the game's own expedition paper, not an official document).
export function drawCertificate({ name, fem, date, runs, tokens, litter, eggs, badges, signer = 'Касым', mountain = 'everest' }) {
  const isK2 = mountain === 'k2';
  const W = 1600, H = 1130;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const bg = c.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#FFFBF1'); bg.addColorStop(1, isK2 ? '#F4E6D1' : '#F6EAD3');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  // faint mountain watermark
  c.fillStyle = isK2 ? 'rgba(40,59,107,0.06)' : 'rgba(122,35,56,0.05)';
  c.beginPath();
  if (isK2) {
    c.moveTo(260, 1000); c.lineTo(660, 440); c.lineTo(800, 260); c.lineTo(960, 480); c.lineTo(1360, 1000);
  } else {
    c.moveTo(250, 1000); c.lineTo(620, 470); c.lineTo(760, 620); c.lineTo(980, 300); c.lineTo(1380, 1000);
  }
  c.closePath(); c.fill();
  // double gold border + prayer-flag ribbon
  c.strokeStyle = '#C9A04A'; c.lineWidth = 10; c.strokeRect(40, 40, W - 80, H - 80);
  c.lineWidth = 3; c.strokeRect(62, 62, W - 124, H - 124);
  const flags = ['#4A7FC8', '#F4F1EA', '#D4574E', '#6BA368', '#E9C24F'];
  for (let i = 0; i < 25; i++) { c.fillStyle = flags[i % 5]; c.fillRect(W / 2 - 375 + i * 30, 92 + Math.sin((i / 24) * Math.PI) * 16, 24, 34); }
  c.textAlign = 'center';
  c.fillStyle = isK2 ? '#283B6B' : '#7A2338'; c.font = '800 26px "Segoe UI", sans-serif';
  c.fillText(isK2 ? 'ЭКСПЕДИЦИЯ «ТРОПА» · K2 (ЧОГОРИ)' : 'ЭКСПЕДИЦИЯ «ТРОПА» · ЭВЕРЕСТ', W / 2, 190);
  c.fillStyle = '#182744'; c.font = '700 74px "PT Serif", Georgia, serif';
  c.fillText('Сертификат восхождения', W / 2, 280);
  c.font = '400 30px "PT Serif", Georgia, serif'; c.fillStyle = '#3A3A55';
  c.fillText('Настоящим удостоверяется, что', W / 2, 360);
  c.fillStyle = '#C84664'; c.font = 'italic 700 104px "PT Serif", Georgia, serif';
  c.fillText(name, W / 2, 480);
  c.strokeStyle = 'rgba(200,70,100,.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(W / 2 - 360, 505); c.lineTo(W / 2 + 360, 505); c.stroke();
  c.fillStyle = '#3A3A55'; c.font = '400 32px "PT Serif", Georgia, serif';
  c.fillText(
    isK2
      ? `${fem ? 'поднялась' : 'поднялся'} на вершину K2 — Чогори, Дикую гору Каракорума —`
      : `${fem ? 'поднялась' : 'поднялся'} на вершину Эвереста — Джомолунгмы, Сагарматхи —`,
    W / 2, 570
  );
  c.fillStyle = '#182744'; c.font = '700 120px "PT Serif", Georgia, serif';
  c.fillText(isK2 ? '8 611 м' : '8 848 м', W / 2, 700);
  c.fillStyle = '#3A3A55'; c.font = '600 32px "Segoe UI", sans-serif';
  c.fillText(date, W / 2, 760);
  // stats row
  const stats = [[runs ? fmt(runs) : '—', 'попыток до вершины'], [fmt(tokens || 0), 'флажков в копилке'], [fmt(litter || 0), 'мусора унесено с горы'], [`${eggs || 0}`, 'пасхалок найдено'], [`${badges || 0}`, 'значков']];
  const colW = 250, x0 = W / 2 - (colW * stats.length) / 2 + colW / 2;
  stats.forEach(([v, l], i) => {
    c.fillStyle = isK2 ? '#283B6B' : '#7A2338'; c.font = '700 46px "PT Serif", Georgia, serif'; c.fillText(v, x0 + i * colW, 830);
    c.fillStyle = '#5E6690'; c.font = '600 19px "Segoe UI", sans-serif'; c.fillText(l, x0 + i * colW, 862);
  });
  // seal
  const sx = 1330, sy = 978;
  c.save(); c.translate(sx, sy); c.rotate(-0.18);
  c.fillStyle = isK2 ? 'rgba(40,59,107,0.9)' : 'rgba(200,70,100,0.88)'; c.beginPath(); c.arc(0, 0, 80, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#FFF4E8'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 67, 0, Math.PI * 2); c.stroke();
  c.fillStyle = '#FFF4E8'; c.font = '800 40px "Segoe UI", sans-serif'; c.fillText(isK2 ? '8611' : '8848', 0, 10);
  c.font = '700 16px "Segoe UI", sans-serif'; c.fillText('ВЕРШИНА', 0, 36); c.fillText('ТРОПА', 0, -26);
  c.restore();
  // signature
  c.textAlign = 'left'; c.fillStyle = '#2E3D67';
  c.font = 'italic 600 44px "PT Serif", Georgia, serif'; c.fillText(signer, 230, 990);
  c.strokeStyle = '#2E3D67'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(220, 1006); c.lineTo(560, 1006); c.stroke();
  c.font = '600 18px "Segoe UI", sans-serif'; c.fillStyle = '#5E6690'; c.fillText('руководитель экспедиции «Тропа»', 222, 1034);
  return cv.toDataURL('image/png');
}
