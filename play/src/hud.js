// In-game HUD (DOM): altitude odometer, camp name, tokens, pause, toasts, item badges, oxygen bar,
// weather badge, K2 ice-axe anchor meter, world-projected [E / Shift] action chip, alpine radio strip,
// night headlamp cone, and avalanche glow. Gameplay flags come from state.modifiers (never state.twists.includes).
import { altitudeAt, biomeAt, O2_FROM, SUMMIT_LANE } from './world.js';
import { CRAMPON_ROWS, ANCHOR_MAX, ANCHOR_CD, TEA_MAX } from './sim.js';
import { CARD_BY_ID, STARTER_KIT_BY_ID } from './campcards.js';
import { PROFILES } from './sync.js';

// [E / Shift] contextual Ice-Axe chip: one short verb + one crisp icon per resolved action kind.
// K2 has exactly two verbs: tap to leap a hole or chasm, hold to brace against a gust or brake an ice slide.
const AXE_SVG = '<path d="M5.5 18.5 15 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M10.6 4.2c3.3-1.7 7.3-1.5 9.6.4-2.6-.1-4.9.6-6.4 1.9z" fill="currentColor"/>';
const LEAP_SVG = '<path d="M2.5 20.5h5.2M16.3 20.5h5.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M9.6 21.6h4.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity=".4"/><path d="M5 17.4C7.2 7.4 16.8 7.4 19 17.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="2.4 2.5"/><path d="m15.8 14.9 3.2 2.9 1.3-4.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
export const ACTION_CHIPS = Object.freeze({
  leap: { label: 'Перепрыгнуть', active: 'Прыжок', svg: LEAP_SVG },
  brace: { label: 'Удержаться', active: 'Держишься', svg: AXE_SVG },
});
// Pre-redesign kind names still resolve while callers migrate (never shown as their own chip or card).
const KIND_ALIAS = { vault: 'leap', hook: 'leap', stabilize: 'brace' };
const chipKind = (k) => (ACTION_CHIPS[k] ? k : KIND_ALIAS[k] || null);

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// ---------- K2 freeze-frame tutorial cards: spotlight ring over the frozen threat + one animated mini-diagram ----------
// Diagrams share one 200×116 stage: snow ground, a small climber, one move. Outer <g> = position (attribute),
// inner <g class> = CSS motion, so reduced-motion only has to switch the animations off.
const TD_CLIMBER = '<circle cx="0" cy="-25" r="5.2" fill="#F2C9A0"/><path d="M-6.2-30.5h12.4" stroke="#E9A63B" stroke-width="3.2" stroke-linecap="round"/><path d="M-7-19h14l2 13h-18z" fill="#C84664"/><path d="M-4.4-6v8.5M4.4-6v8.5" stroke="#1E2C4A" stroke-width="3.4" stroke-linecap="round"/>';
const TD_GROUND = '<path d="M0 96h200v20H0z" fill="var(--tf-snow)"/><path d="M0 96h200" stroke="var(--tf-line)" stroke-width="1.5"/>';
const TUT_KINDS = {
  leap: {
    title: 'Открытая трещина', line: 'Обычный шаг не пройдёт. Выбери просвет между льдинами и перепрыгни.', cta: 'Перепрыгнуть',
    svg: `<defs>
        <linearGradient id="td-void" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1F4170"/><stop offset=".5" stop-color="#0C1A34"/><stop offset="1" stop-color="#03060E"/></linearGradient>
        <radialGradient id="td-glow"><stop offset="0" stop-color="#C8F7FF" stop-opacity=".95"/><stop offset="1" stop-color="#C8F7FF" stop-opacity="0"/></radialGradient>
      </defs>
      <path d="M64 84h72l-9 32H73z" fill="url(#td-void)"/>
      <path d="M73 94l5 7-3 8M127 92l-5 9 4 9" stroke="#5E86B5" stroke-width="1.1" fill="none" opacity=".55" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M0 86h64v30H0zM136 86h64v30h-64z" fill="var(--tf-snow)"/>
      <path d="M0 84h62c5 0 9 .6 10 2.6.9 2-1.6 3.8-5 3.6-2.6-.2-4.2-1.6-6.2-3H0z" fill="var(--tf-snow)"/>
      <path d="M200 84h-62c-5 0-9 .6-10 2.6-.9 2 1.6 3.8 5 3.6 2.6-.2 4.2-1.6 6.2-3H200z" fill="var(--tf-snow)"/>
      <path d="M0 84h62c5 0 9 .6 10 2.6.9 2-1.6 3.8-5 3.6M200 84h-62c-5 0-9 .6-10 2.6-.9 2 1.6 3.8 5 3.6" stroke="var(--tf-line)" stroke-width="1.4" fill="none" stroke-linecap="round"/>
      <path d="M64 90.4l1.6 5.4 1.4-5.2zM70 90.2l1 3.6 1.2-3.8zM130 90.2l1 4 1.2-4.1zM135 90.6l1.2 3.4 1-3.6z" fill="#CFE9F5"/>
      <g transform="translate(100 58)"><g class="td-shard">
        <ellipse rx="22" ry="10" fill="url(#td-glow)"/>
        <path d="M-20 0h-18M-18-4h-11M-18 4h-11" stroke="#BFF6FF" stroke-width="1.6" stroke-linecap="round" opacity=".75"/>
        <path d="M-11 0-2-6 13-1 3 5z" fill="#E4FAFD" stroke="#1F9AA6" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M-4-2 8-1" stroke="#FFFFFF" stroke-width="1.2" stroke-linecap="round"/>
      </g></g>
      <path class="td-arc" d="M50 70Q100-4 152 70" stroke="#1F9AA6" stroke-width="2.2" fill="none" stroke-dasharray="3 5" stroke-linecap="round" opacity=".85"/>
      <path d="m144 63 8 7 1.4-10" stroke="#1F9AA6" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <g transform="translate(154 84)"><g class="td-land"><ellipse rx="15" ry="4" fill="none" stroke="#1F9AA6" stroke-width="1.8"/><path d="M-13-2q-4-6-9-4M13-2q4-6 9-4" stroke="var(--tf-line)" stroke-width="2" fill="none" stroke-linecap="round"/></g></g>
      <g transform="translate(46 84)"><g class="td-tx"><g class="td-ty">${TD_CLIMBER}</g></g></g>`,
  },
  brace: {
    title: 'Шквальный ветер', line: 'Порыв сносит в сторону к провалам. Зажми ледоруб или встань за скалой.', cta: 'Удержаться',
    svg: `${TD_GROUND}
      <path d="M156 96h30l-4 20h-22z" fill="var(--tf-deep)"/><path d="M153 96h4M185 96h4" stroke="var(--tf-line)" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M10 96c-1-14 7-26 19-28 12-1 22 8 24 20l1 8z" fill="#8C96A8" stroke="var(--tf-rock-line)" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M16 78c4-5 11-8 18-7" stroke="#F4F8FC" stroke-width="2.8" fill="none" stroke-linecap="round"/>
      <path d="M26 84l6 4M40 80l-3 6" stroke="var(--tf-rock-line)" stroke-width="1" opacity=".5" stroke-linecap="round"/>
      <g class="td-wind" stroke="var(--tf-wind)" stroke-width="2.6" stroke-linecap="round" fill="none">
        <path class="w1" d="M0 34h46a6 6 0 1 1 6-6"/><path class="w2" d="M0 50h64"/><path class="w3" d="M0 60h40a5 5 0 1 0 5 5"/>
      </g>
      <g class="td-chev" transform="translate(82 12)" stroke="var(--tf-deep)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none">
        <path d="M2 0 8 6l-6 6"/><path d="M12 0l6 6-6 6"/><path d="M22 0l6 6-6 6"/>
      </g>
      <g transform="translate(96 96)"><g class="td-lean">${TD_CLIMBER}</g></g>
      <path d="M101 72 113 95" stroke="#7A5638" stroke-width="3" stroke-linecap="round"/>
      <path d="M106 96.6c1.6-3 5-4.6 9-4.4l3.6 1.4-3.2 1.3c-2.8-.4-5.6.3-7.6 2z" fill="#DDE5EF" stroke="#5E6E8C" stroke-width="1.1" stroke-linejoin="round"/>
      <g transform="translate(114 95)">
        <circle class="td-hold" r="7" fill="none" stroke="#E9A63B" stroke-width="2.2"/>
        <g class="td-spark" stroke="#F4BE5E" stroke-width="1.8" stroke-linecap="round"><path d="M0-9v-4M7-7l3-3M9 0h4M-7-7l-3-3M-9 0h-4"/></g>
      </g>
      <rect x="56" y="104" width="88" height="6" rx="3" fill="var(--tf-line)" opacity=".55"/>
      <rect class="td-gauge" x="56" y="104" width="88" height="6" rx="3" fill="#E9A63B"/>
      <rect x="115" y="102.6" width="20" height="8.8" rx="3.4" fill="none" stroke="#B07A12" stroke-width="1.4"/>`,
  },
};
const TUT_KEYS = '<span class="tut-keys"><kbd>E</kbd><i>/</i><kbd>Shift</kbd></span>';

export function createHud({ onPause, onAnchor, onPlantFlag, onCampGift, onMusic }) {
  const el = document.createElement('div');
  el.id = 'hud';
  el.innerHTML = `
    <div class="night-cone" id="hud-cone"></div>
    <div class="wo-veil" id="hud-whiteout"></div>
    <div class="danger" id="hud-danger"></div>
    <div class="radio-bar" id="hud-radio"><b>📻 Рация</b><span id="hud-radio-txt"></span></div>
    <div class="hud-left">
      <div class="alt"><span id="hud-alt">5 364</span><small> м</small></div>
      <div class="place" id="hud-place">Базовый лагерь</div>
      <div class="o2" id="hud-o2"><b>O₂</b><i><u id="hud-o2bar"></u></i></div>
      <div class="wx" id="hud-wx"><span id="hud-wxtxt"></span><em id="hud-wxnext"></em><i><u id="hud-wxbar"></u></i></div>
      <div class="anchor-hud" id="hud-anchor" aria-hidden="true"><svg class="a-ic" viewBox="0 0 24 24">${AXE_SVG}</svg><i><u id="hud-abar"></u></i><span class="acharge" id="hud-acharge">★</span></div>
      <div class="flow-hud" id="hud-flow" aria-hidden="true"><span class="fl-pips" id="hud-fl-pips"></span><span class="fl-txt" id="hud-fl-txt">✨ Поток · <b>×2</b></span><i class="fl-bar"><u id="hud-fl-bar"></u></i></div>
    </div>
    <div class="wind-edge" id="hud-wind-edge" aria-hidden="true"></div>
    <div class="wind-pill" id="hud-wind" role="status" aria-live="polite">
      <span class="wp-chev" aria-hidden="true"><svg viewBox="0 0 34 14"><path d="M8 1 2.5 7 8 13"/><path d="M18 1l-5.5 6 5.5 6"/><path d="M28 1l-5.5 6 5.5 6"/></svg></span>
      <span class="wp-lb" id="hud-wind-lb"></span>
      <i class="wp-bar"><u id="hud-wind-bar"></u></i>
    </div>
    <div class="hud-right">
      <div class="tokens"><i class="flag"><b></b><b></b><b></b><b></b><b></b></i><span id="hud-tokens">0</span></div>
      <button id="hud-music" type="button" aria-label="Другая музыка" title="Другая музыка (M)">♪</button>
      <button id="hud-pause" type="button" aria-label="Пауза" title="Пауза (Esc)"><i></i><i></i></button>
    </div>
    <div class="toast" id="hud-toast"></div>
    <div class="gift-banner" id="hud-gift-banner" aria-live="polite">
      <div class="gb-ic" id="hud-gb-ic">🎁</div>
      <div class="gb-body">
        <b id="hud-gb-head"></b>
        <p id="hud-gb-note"></p>
      </div>
    </div>
    <div class="near-pop" id="hud-near"></div>
    <div class="act-prompt" id="hud-action-prompt" aria-hidden="true">
      <span class="ap-keys"><kbd>E</kbd><i class="ap-or">/</i><kbd class="ap-shift">Shift</kbd></span>
      <span class="ap-ic"><svg viewBox="0 0 24 24" id="hud-ap-ic"></svg></span>
      <span class="ap-lb" id="hud-ap-lb"></span>
      <i class="ap-cd"><u id="hud-ap-cd"></u></i>
    </div>
    <button class="camp-gift-cta" id="hud-camp-gift" type="button">🎁 Оставить подарок партнёру</button>
    <button class="summit-cta" id="hud-summit-cta" type="button">🏔 Водрузить флаги на вершине · <b>Пробел</b></button>
    <div class="hud-items">
      <span class="it tea empty" id="hud-shield" title="Горячий чай: сколько ударов выдержишь">☕<small id="hud-tea-n">0</small></span>
      <span class="it" id="hud-crampons" title="Кошки"><b class="cramp"></b><small id="hud-cramp-n"></small></span>
      <span class="it" id="hud-rope" title="Верёвка шерпа">🪢</span>
      <div class="hud-twists" id="hud-twists" aria-label="Помощь привала"></div>
    </div>
    <div class="tg-edge" id="hud-partner-edge" aria-live="polite"></div>
    <div class="tg-revive" id="hud-revive" aria-live="assertive"></div>
    <div class="hud-together" id="hud-together">
      <div class="tg-rest" id="hud-rest"></div>
      <div class="tg-chirp" id="hud-chirp" title="Позвать напарника (C)"><kbd>C</kbd><span class="tg-wave" aria-hidden="true"><i></i><i></i><i></i></span><span>Позвать</span></div>
    </div>
    <div class="tut" id="hud-tut" aria-live="polite"></div>
    <div class="pause-veil" id="hud-veil"><div>Пауза</div><small>нажми или Esc, чтобы продолжить</small></div>`;
  document.body.appendChild(el);
  const $ = (id) => el.querySelector('#' + id);
  $('hud-pause').addEventListener('click', (e) => { e.stopPropagation(); onPause(); });
  $('hud-music').addEventListener('click', (e) => { e.stopPropagation(); onMusic?.(); });
  $('hud-veil').addEventListener('click', () => onPause());
  $('hud-summit-cta').addEventListener('click', (e) => { e.stopPropagation(); onPlantFlag?.(); });
  $('hud-camp-gift').addEventListener('click', (e) => { e.stopPropagation(); onCampGift?.(); });
  // #hud-anchor is a passive micro-indicator now (desktop: E / Shift); onAnchor stays in the signature for callers
  void onAnchor;

  const coneEl = $('hud-cone');
  const woEl = $('hud-whiteout');
  const nearEl = $('hud-near');
  const altEl = $('hud-alt');
  const placeEl = $('hud-place');
  const apEl = $('hud-action-prompt');
  let apKey = '', apPos = '', apCd = -1, apOn = false;
  // World-projected [E / Shift] chip (own slot, never shares #hud-toast). px/py are viewport pixels.
  function setActionPrompt(p) {
    const kind = p ? chipKind(p.kind) : null;
    const on = !!kind;
    if (on !== apOn) { apOn = on; apEl.classList.toggle('on', on); }
    if (!on) return;
    const chip = ACTION_CHIPS[kind];
    const key = `${kind}|${p.state}`;
    if (key !== apKey) {
      apKey = key;
      apEl.dataset.kind = kind;
      apEl.dataset.state = p.state;
      $('hud-ap-ic').innerHTML = chip.svg;
      $('hud-ap-lb').textContent = p.state === 'active' ? chip.active : chip.label;
    }
    const pos = `${Math.round(p.px)}|${Math.round(p.py)}`;
    if (pos !== apPos) {
      apPos = pos;
      apEl.style.setProperty('--px', `${Math.round(p.px)}px`);
      apEl.style.setProperty('--py', `${Math.round(p.py)}px`);
    }
    const cd = p.state === 'cool' ? Math.round((p.cd || 0) * 40) : 40;
    if (cd !== apCd) { apCd = cd; $('hud-ap-cd').style.transform = `scaleX(${cd / 40})`; }
  }
  let shownAlt = 5364, lastPlace = '', toastT = 0, radioT = 0, nearT = 0, giftBannerT = 0, lastAltTxt = '', lastShield = null, slidSeen = false, crumbleSeen = false, shelterSeen = false, sailSeen = false, cache = {};
  let curPx = 0.5, curPy = 0.58, coneOn = false, woOn = false, lastConeTx = '', lastWoTx = '', lastNearPos = '';
  const seenPickups = new Set();
  const set = (key, v, fn) => { if (cache[key] !== v) { cache[key] = v; fn(v); } }; // touch the DOM only on change
  function syncVeilTransforms() {
    if (!coneOn && !woOn) return;
    const tx = `translate3d(${((curPx - 1) * 100).toFixed(1)}vw, ${((curPy - 1) * 100).toFixed(1)}vh, 0) scale(4)`;
    if (coneOn && tx !== lastConeTx) { coneEl.style.transform = tx; lastConeTx = tx; }
    if (woOn && tx !== lastWoTx) { woEl.style.transform = tx; lastWoTx = tx; }
  }
  function syncNearPos() {
    if (!nearEl) return;
    const key = `${(curPx * 100).toFixed(1)}%|${(curPy * 100).toFixed(1)}%`;
    if (key === lastNearPos) return;
    lastNearPos = key;
    nearEl.style.setProperty('--px', `${(curPx * 100).toFixed(1)}%`);
    nearEl.style.setProperty('--py', `${(curPy * 100).toFixed(1)}%`);
  }
  // One top-centre slot: a toast pre-empts the radio (which resumes after it), a radio waits for the toast to end.
  let radioQ = null, radioTxt = '', runGen = 0;
  function toast(text, sub = '', ms = 2000) {
    const now = performance.now();
    if (radioT) {
      const left = radioT - now;
      $('hud-radio').classList.remove('on'); radioT = 0;
      if (left > 700) radioQ = { text: radioTxt, ms: left };
    }
    const t = $('hud-toast');
    t.textContent = '';
    const b = document.createElement('b');
    b.textContent = text;
    t.appendChild(b);
    if (sub) {
      const sp = document.createElement('span');
      sp.textContent = sub;
      t.appendChild(sp);
    }
    t.classList.add('on'); toastT = performance.now() + ms;
  }
  function showGiftBanner(gift, ms = 4400) {
    const fromName = gift.from === 'kasym' ? 'Касыма' : gift.from === 'arailym' ? 'Арайлым' : (PROFILES[gift.from]?.name || 'партнёра');
    const itemName = gift.kind === 'rope' ? 'Верёвка шерпы' : 'Горячий чай';
    $('hud-gb-ic').textContent = gift.kind === 'rope' ? '🪢' : '☕';
    $('hud-gb-head').textContent = `Подарок от ${fromName} · ${itemName}`;
    $('hud-gb-note').textContent = gift.note ? `«${gift.note}»` : 'С тёплыми пожеланиями у палатки ♥';
    $('hud-gift-banner').classList.add('on');
    giftBannerT = performance.now() + ms;
  }
  function nearPop(text) {
    if (!nearEl) return;
    syncNearPos();
    nearEl.textContent = text;
    nearEl.classList.remove('on'); void nearEl.offsetWidth; nearEl.classList.add('on');
    nearT = performance.now() + 900;
  }
  // «Вместе»: soft pulse on the C badge (mine = warm gold, partner's = rose)
  function chirpPulse(fromPartner = false) {
    const b = $('hud-chirp');
    b.classList.remove('pulse', 'from-partner'); void b.offsetWidth;
    b.classList.add('pulse'); if (fromPartner) b.classList.add('from-partner');
  }
  function showRadio(text, ms) {
    radioTxt = text;
    $('hud-radio-txt').textContent = text;
    $('hud-radio').classList.add('on');
    radioT = performance.now() + ms;
  }
  function radio(text, ms = 3600) {
    if (toastT) { radioQ = { text, ms }; return; }
    radioQ = null;
    showRadio(text, ms);
  }
  // ---------- freeze-frame tutorial card ----------
  const tutEl = $('hud-tut');
  let tut = null, tutHideT = 0;
  tutEl.addEventListener('pointerdown', (e) => e.stopPropagation());
  tutEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const t = tut;
    const a = e.target.closest('button[data-t]')?.dataset.t;
    if (!t || !a) return;
    if (a === 'act') t.onAction?.();
    else if (a === 'esc') t.onDismiss?.();
    else if (a === 'skip') t.onSkipAll?.();
  });
  function layoutTut() {
    if (!tut) return;
    const W = window.innerWidth, H = window.innerHeight;
    const px = Math.max(0, Math.min(W, tut.px ?? W / 2)), py = Math.max(0, Math.min(H, tut.py ?? H / 2));
    const R = Math.round(Math.max(54, Math.min(86, Math.min(W, H) * 0.085)));
    const svg = tutEl.querySelector('.tut-veil');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    for (const c of svg.querySelectorAll('[data-c]')) { c.setAttribute('cx', px); c.setAttribute('cy', py); }
    svg.querySelector('.tut-hole').setAttribute('r', Math.round(R * 1.3));
    svg.querySelector('.tut-ring').setAttribute('r', R);
    svg.querySelector('.tut-ring2').setAttribute('r', R + 7);
    const card = tutEl.querySelector('.tut-card');
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const M = 20, TOP = 68, G = 48;
    const clampX = (x) => Math.max(M, Math.min(W - M - cw, x));
    const clampY = (y) => Math.max(TOP, Math.min(H - M - ch, y));
    const ov = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
    const threat = { x1: px - R - 14, y1: py - R - 14, x2: px + R + 14, y2: py + R + 14 };
    const hasPl = Number.isFinite(tut.playerPx) && Number.isFinite(tut.playerPy);
    const pl = hasPl ? { x1: tut.playerPx - 64, y1: tut.playerPy - 120, x2: tut.playerPx + 64, y2: tut.playerPy + 44 } : null;
    // dock on the half with more open space; try beside the threat, the half's centre, then the other side / above / below
    const openRight = px < W / 2;
    const near = openRight ? px + R + G : px - R - G - cw;
    const dock = openRight ? Math.max(px + R + G, W * 0.75 - cw / 2) : Math.min(px - R - G - cw, W * 0.25 - cw / 2);
    const far = openRight ? px - R - G - cw : px + R + G;
    const ys = [py - ch * 0.55, H / 2 - ch / 2];
    if (pl) ys.push(pl.y1 - 18 - ch, pl.y2 + 18);
    const cands = [];
    [[near, openRight ? 'r' : 'l'], [dock, openRight ? 'r' : 'l'], [far, openRight ? 'l' : 'r']].forEach(([x, side], i) => ys.forEach((y, j) => cands.push({ x, y, side, w: i * 500 + j * 60 })));
    cands.push({ x: px - cw / 2, y: py - R - G - ch, side: 'u', w: 1700 }, { x: px - cw / 2, y: py + R + G, side: 'd', w: 1800 });
    let best = null;
    for (const c of cands) {
      const x = clampX(c.x), y = clampY(c.y);
      const r = { x1: x, y1: y, x2: x + cw, y2: y + ch };
      const score = ov(r, threat) * 5 + (pl ? ov(r, pl) * 2 : 0) + c.w + (Math.abs(x - c.x) + Math.abs(y - c.y)) * 0.6;
      if (!best || score < best.score) best = { x, y, side: c.side, score };
    }
    card.style.left = `${Math.round(best.x)}px`;
    card.style.top = `${Math.round(best.y)}px`;
    card.dataset.side = best.side;
    // dashed leader: ring edge → nearest point of the card
    const nx = Math.max(best.x, Math.min(best.x + cw, px)), ny = Math.max(best.y, Math.min(best.y + ch, py));
    const dx = nx - px, dy = ny - py, len = Math.hypot(dx, dy);
    const lead = svg.querySelector('.tut-lead'), dot = svg.querySelector('.tut-dot');
    const show = len > R + 26;
    lead.style.display = dot.style.display = show ? '' : 'none';
    if (show) {
      const ux = dx / len, uy = dy / len;
      lead.setAttribute('x1', (px + ux * (R + 8)).toFixed(1)); lead.setAttribute('y1', (py + uy * (R + 8)).toFixed(1));
      lead.setAttribute('x2', (nx - ux * 7).toFixed(1)); lead.setAttribute('y2', (ny - uy * 7).toFixed(1));
      dot.setAttribute('cx', (nx - ux * 7).toFixed(1)); dot.setAttribute('cy', (ny - uy * 7).toFixed(1));
    }
  }
  window.addEventListener('resize', () => { if (tut) layoutTut(); });
  function showTutorial(o = {}) {
    const kind = TUT_KINDS[o.kind] ? o.kind : KIND_ALIAS[o.kind];
    const def = TUT_KINDS[kind];
    if (!def) return;
    clearTimeout(tutHideT); tutHideT = 0;
    tut = { ...o, kind };
    const total = Math.max(1, Math.round(o.totalSteps || 2));
    const step = Math.max(1, Math.min(total, Math.round(o.stepIndex || 1)));
    const dots = Array.from({ length: total }, (_, i) => `<i class="${i + 1 < step ? 'done' : i + 1 === step ? 'cur' : ''}"></i>`).join('');
    tutEl.dataset.kind = kind;
    tutEl.innerHTML = `
      <svg class="tut-veil" aria-hidden="true" preserveAspectRatio="none">
        <defs>
          <radialGradient id="hud-tut-g"><stop offset=".72" stop-color="#000"/><stop offset="1" stop-color="#fff"/></radialGradient>
          <mask id="hud-tut-m" maskUnits="userSpaceOnUse"><rect x="-10%" y="-10%" width="120%" height="120%" fill="#fff"/><circle class="tut-hole" data-c fill="url(#hud-tut-g)"/></mask>
        </defs>
        <rect class="tut-shade" x="-10%" y="-10%" width="120%" height="120%" mask="url(#hud-tut-m)"/>
        <circle class="tut-ring2" data-c/>
        <circle class="tut-ring" data-c/>
        <line class="tut-lead"/>
        <circle class="tut-dot" r="3.5"/>
      </svg>
      <div class="tut-card" role="dialog" aria-modal="true" aria-labelledby="hud-tut-title" aria-describedby="hud-tut-line" tabindex="-1">
        <div class="tut-fig" aria-hidden="true"><svg viewBox="0 0 200 116">${def.svg}</svg></div>
        <div class="tut-body">
          <div class="tut-step"><span class="tut-dots" aria-hidden="true">${dots}</span><small>Обучение · ${step} из ${total}</small></div>
          <h3 id="hud-tut-title">${def.title}</h3>
          <p id="hud-tut-line">${def.line}</p>
          <button type="button" class="tut-cta" data-t="act">${TUT_KEYS}<span class="tut-cta-lb">${def.cta}</span></button>
        </div>
        <div class="tut-foot">
          <button type="button" class="tut-link" data-t="esc"><kbd>Esc</kbd>— закрыть</button>
          <button type="button" class="tut-link" data-t="skip">Выключить обучение</button>
        </div>
      </div>`;
    setActionPrompt(null);
    tutEl.classList.remove('on'); void tutEl.offsetWidth; tutEl.classList.add('on');
    layoutTut();
    try { tutEl.querySelector('.tut-card').focus({ preventScroll: true }); } catch { /* focus is a nicety */ }
  }
  function hideTutorial() {
    const wasOpen = !!tut || tutEl.classList.contains('on');
    tut = null;
    if (!wasOpen) return;
    tutEl.classList.remove('on');
    if (tutEl.contains(document.activeElement)) document.activeElement.blur?.();
    clearTimeout(tutHideT);
    tutHideT = setTimeout(() => { tutHideT = 0; if (!tut) { tutEl.innerHTML = ''; delete tutEl.dataset.kind; } }, 280);
  }
  // ---------- K2 zone-wide wind telegraph: top-centre pill + windward edge veil ----------
  // w = null | { phase: 'calm'|'warn'|'gust', dir: -1|1, k, warnFrac, left, dur }. dir > 0 shoves to the right,
  // so the gale enters from the left edge. Pill: data-to = where it blows. Veil: data-dir = windward edge.
  const windEl = $('hud-wind'), windEdgeEl = $('hud-wind-edge'), windLbEl = $('hud-wind-lb'), windBarEl = $('hud-wind-bar');
  let windKey = '', windBar = -1, windTone = '', windEk = -1;
  function setZoneWind(w, sheltered = false) {
    const on = !!w && (w.phase === 'warn' || w.phase === 'gust');
    const phase = on ? w.phase : '';
    const to = on ? ((w.dir || 1) > 0 ? 'right' : 'left') : '';
    const mode = on ? (sheltered ? 'shelter' : phase) : '';
    const key = `${mode}|${to}`;
    if (key !== windKey) {
      windKey = key;
      windEl.classList.toggle('on', on);
      windEdgeEl.classList.toggle('on', on);
      if (on) {
        windEl.dataset.mode = mode; windEl.dataset.to = to;
        windEdgeEl.dataset.dir = to === 'right' ? 'left' : 'right';
        windEdgeEl.dataset.phase = phase;
        windEdgeEl.dataset.sheltered = sheltered ? '1' : '0';
        windLbEl.innerHTML = mode === 'shelter' ? '🪨 Укрытие за скалой'
          : mode === 'warn' ? 'Шквал<i>·</i>скоро порыв' : 'ШКВАЛ!';
      }
      windBar = -1; windTone = ''; windEk = -1;
      windBarEl.style.background = '';
    }
    if (!on) return;
    const frac = phase === 'warn'
      ? Math.max(0, Math.min(1, w.warnFrac ?? 0))
      : Math.max(0, Math.min(1, (w.left ?? 0) / Math.max(0.01, w.dur || 1)));
    const b = Math.round(frac * 50);
    if (b !== windBar) { windBar = b; windBarEl.style.transform = `scaleX(${b / 50})`; }
    if (mode === 'warn') {
      const tone = `hsl(${Math.round(38 - 30 * frac)} 84% 57%)`; // amber -> coral as the gale builds
      if (tone !== windTone) { windTone = tone; windBarEl.style.background = tone; }
    }
    const ek = Math.round((phase === 'gust' ? 1 : 0.3 + 0.55 * frac) * 20);
    if (ek !== windEk) { windEk = ek; windEdgeEl.style.setProperty('--wk', (ek / 20).toFixed(2)); }
  }
  const popTokens = (state) => { const t = $('hud-tokens'); t.textContent = state.tokens; t.parentElement.classList.remove('pop'); void t.offsetWidth; t.parentElement.classList.add('pop'); };
  return {
    toast,
    showGiftBanner,
    nearPop,
    radio,
    showTutorial,
    hideTutorial,
    chirpPulse,
    setActionPrompt,
    setZoneWind,
    setPlayerPos(px, py) {
      const rpx = Math.round(px * 1000) / 1000;
      const rpy = Math.round(py * 1000) / 1000;
      if (rpx === curPx && rpy === curPy) return;
      curPx = rpx; curPy = rpy;
      syncVeilTransforms();
      if (nearT) syncNearPos();
    },
    setRun(state, world) {
      shownAlt = world?.altitudeAt ? world.altitudeAt(state.maxLane) : altitudeAt(state.maxLane);
      lastPlace = ''; $('hud-tokens').textContent = state.tokens;
      slidSeen = false; crumbleSeen = false; shelterSeen = false; sailSeen = false;
      cache = {};
      $('hud-radio').classList.remove('on'); radioT = 0; radioQ = null; runGen++;
      $('hud-toast').classList.remove('on'); toastT = 0;
      $('hud-near')?.classList.remove('on'); nearT = 0;
      $('hud-gift-banner')?.classList.remove('on'); giftBannerT = 0;
      $('hud-camp-gift')?.classList.remove('on');
      const tw = $('hud-twists'); if (tw) tw.innerHTML = '';
      setActionPrompt(null);
      setZoneWind(null);
      $('hud-flow').classList.remove('on');
    },
    setPaused(p) { $('hud-veil').classList.toggle('on', p); },
    onEvents(events, state, world) {
      const isK2 = world?.mountain === 'k2';
      for (const e of events) {
        if ((e.type === 'pickup' && (e.kind === 'token_flag' || e.kind === 'litter')) || e.type === 'avalanche_end' || e.type === 'litter_streak' || e.type === 'near_miss' || e.type === 'golden_yak'
          || ((e.type === 'perfect_brace' || e.type === 'clean_leap') && e.bonus > 0)) popTokens(state);
        const hasO2Breath = events.some((ev) => ev.type === 'o2_breath');
        // K2 skill beats: crisp floating pops by the climber (never the top-centre toast slot)
        if (e.type === 'perfect_brace') nearPop('✦ Идеальный упор!' + (e.bonus ? ' +' + e.bonus : '') + (hasO2Breath ? ' · O₂+' : ''));
        if (e.type === 'clean_leap' && (e.progressed || e.bonus > 0 || hasO2Breath)) nearPop('⛏ Чисто!' + (e.bonus ? ' +' + e.bonus : '') + (hasO2Breath ? ' · O₂+' : ''));
        if (e.type === 'ice_brake') nearPop(e.clutch ? '❄ Тормоз у края!' : '❄ Тормоз!');
        if (e.type === 'shove_arrest') nearPop('⛏ Упор на ветру!');
        if (e.type === 'windbreak_give') { nearPop('🫂 Заслон! +1'); popTokens(state); }
        if (e.type === 'serac_brace') nearPop('⛏ Отбил серак!' + (hasO2Breath ? ' · O₂+' : ''));
        if (e.type === 'o2_breath') {
          const o = $('hud-o2'); o.classList.remove('gulp'); void o.offsetWidth; o.classList.add('gulp');
        }
        if (e.type === 'alpine_flow_on') nearPop('✨ Поток · ×2!');
        if (e.type === 'near_miss') nearPop('✨ Близко! +' + (e.bonus || 1));
        if (e.type === 'golden_yak') toast('✨ Золотой як!', '+3 флажка и горячий чай', 2200);
        if (e.type === 'starlight') nearPop('✦ Звёздный свет · O₂ пауза');
        if (e.type === 'balcony') toast('🔥 Балкон · 8 400 м', 'кислород снова 100%', 2400);
        if (e.type === 'guide') toast('🏮 Шерпа с фонарём', 'иди за ним: ряды под фонарём замирают', 2600);
        if (e.type === 'summit_plant') toast('🏔 Флаги на вершине!', isK2 ? '8 611 м · рассвет над Каракорумом' : '8 848 м · открытка с вершины сохранена', 2800);
        if (e.type === 'piton_save') toast('📌 Крюк удержал!', 'страховка вернула на надёжный выступ', 1700);
        if (e.type === 'thermos_brew') nearPop('☕ Чай заварен!');
        if (e.type === 'camp_pick' && e.card) toast(`${e.card.icon} ${e.card.name}`, e.jumped ? 'срез вывел выше · Поток и +8 флажков!' : '', 1900);
        if (e.type === 'partner_gift') showGiftBanner(e, 4400);
        if ((e.type === 'pickup' && e.kind === 'o2_bottle') || (e.type === 'litter_streak' && e.buff === 'o2')) { const o = $('hud-o2'); o.classList.remove('gulp'); void o.offsetWidth; o.classList.add('gulp'); }
        if (e.type === 'pickup' && e.kind === 'crampons') {
          if (e.converted) { nearPop('🥾 +' + (e.bonus || 3) + ' · Поток'); }
          else if (!seenPickups.has('crampons')) {
            seenPickups.add('crampons');
            toast('Кошки', isK2 ? `${CRAMPON_ROWS} рядов: лёд не скользит, шквал сдвигает слабее` : `${CRAMPON_ROWS} рядов: лёд не скользит, ветер не сдувает`, 1900);
          }
        }
        if (e.type === 'crampons_off') toast('Кошки затупились', '', 1100);
        if (e.type === 'pickup' && e.kind === 'sherpa_rope' && !seenPickups.has('sherpa_rope')) { seenPickups.add('sherpa_rope'); toast('Верёвка шерпа', isK2 ? 'вытащит из провала или трещины' : 'вытащит из одной трещины или ручья', 1900); }
        if (e.type === 'pickup' && e.kind === 'ice_axe_pickup') {
          if (!seenPickups.has('ice_axe_pickup')) { seenPickups.add('ice_axe_pickup'); toast('Ледоруб заряжен', 'готов мгновенно и спасёт от срыва', 2000); }
          else nearPop('⛏ Ледоруб ★');
        }
        if (e.type === 'rope') toast('🪢 Шерпа вытянул!', 'верёвка потрачена', 1500);
        if (e.type === 'axe_save') toast('⛏ Ледоруб спас!', 'самозадержание на склоне', 1600);
        if (e.type === 'crumble_warn' && !crumbleSeen) { crumbleSeen = true; toast('Хрупкий карниз!', 'не стой на треснувшем снегу — прыгай дальше', 2100); }
        if (e.type === 'wind_shelter' && isK2) {
          if (e.sail) nearPop(e.boosted ? '🪁 Попутный шаг!' : '🪁 Парус удержал');
          else if (e.rock) nearPop('🪨 Укрытие');
          else if (e.partner) nearPop(`🫂 За спиной ${e.partnerName ? '· ' + e.partnerName : ''}`);
        } else if (e.type === 'wind_shelter' && e.sail && !sailSeen) { sailSeen = true; toast('⛵ Парус ветра!', e.boosted ? 'порыв подтолкнул вверх по склону' : 'парка поймала ветер — ты на месте', 1500); }
        else if (e.type === 'wind_shelter' && !e.sail && !shelterSeen) { shelterSeen = true; toast(e.anchored ? 'Ледоруб удержал!' : 'Укрытие за скалой!', 'ветер прошёл мимо', 1600); }
        if (e.type === 'fork_choice') {
          const perkSub = {
            tea: 'горячий чай и флажки ×2',
            rope_flow: 'верёвка, Поток и тайник впереди',
            axe_rope: 'верёвка, Поток и тайник впереди',
            flow: e.branch.flagBonus > 1 ? 'Поток включён и флажки ×2' : 'Поток включён и тайник впереди',
            o2: 'кислород 100% и тайник впереди',
          }[e.branch.entryPerk] || (e.branch.flagBonus > 1 ? 'на этом участке флажки ×2' : 'впереди тайник со снаряжением');
          toast(`Путь: ${e.branch.name}`, perkSub, 2200);
        }
        if (e.type === 'slide' && !slidSeen) { slidSeen = true; toast('Гладкий лёд', isK2 ? 'зажми E / Shift, и ледоруб затормозит' : 'скользишь до упора · кошки держат', 2000); }
        if (e.type === 'avalanche_warn') toast('Лавина!', 'беги вверх и не останавливайся', 2000);
        if (e.type === 'avalanche_end') toast('Лавина позади!', `+${e.bonus} флажков`, 1800);
        if (e.type === 'o2_low') toast('Кислород на исходе!', 'баллоны лежат на тропе', 1600);
        if (e.type === 'weather' && e.phase && !e.from) toast(isK2 ? 'Переменчивая погода' : 'Женевский отрог', 'смотри прогноз слева · после бурана солнце ×2', 2400);
        else if (e.type === 'weather' && e.phase === 'clear') toast('Солнечное окно!', 'флажки ×2, пока светит солнце', 1500);
        if (e.type === 'pickup' && e.kind === 'token_flag' && e.bonus > 1) { const t = $('hud-tokens').parentElement; t.classList.add('gold'); setTimeout(() => t.classList.remove('gold'), 400); }
        if (e.type === 'pickup' && e.kind === 'tea_thermos' && !seenPickups.has('tea_thermos')) { seenPickups.add('tea_thermos'); toast('Горячий чай', `каждый термос — один удар не страшен · до ${TEA_MAX}`, 1800); }
        else if (e.type === 'pickup' && e.kind === 'tea_thermos') nearPop(`☕ ${state.shield}/${TEA_MAX}`);
        if (e.type === 'pickup' && e.kind === 'litter') {
          if (state.litter % 3 !== 0 && !seenPickups.has('litter')) { seenPickups.add('litter'); toast('Чистая гора · +1 флажок', 'каждые 3 штуки дают бонус', 1600); }
          else if (state.litter % 3 !== 0) nearPop('♻ +1');
        }
        if (e.type === 'litter_streak') {
          const perk = e.buff === 'o2' ? '+22% кислорода' : e.buff === 'flow' ? 'заряд Потока и свежий ледоруб' : 'защита от порывов ветра на 12 с';
          toast(`♻ Чистая гора ×${e.count} · +${e.bonus} флажков`, perk, 2100);
        }
        if (e.type === 'gate') toast('Южное седло · 7 950 м', 'выше откроется 31 декабря — вместе с экспедицией', 3200);
        if (e.type === 'vulture_warn') toast('Бородач кружит…', 'не стой на месте', 1500);
      }
    },
    update(state, world, tg = null) {
      const isK2 = world?.mountain === 'k2';
      // ---------- «Вместе» (Climb Together) — only while the session is on, on K2 ----------
      const tgOn = !!tg?.on && isK2;
      set('tgon', tgOn, (v) => $('hud-together').classList.toggle('on', v));
      const p = tgOn ? tg.partner : null;
      const pName = p?.name || '';
      // off-screen partner pill: above the camera window (> +9 lanes) or below it (< −6 lanes)
      let edge = '';
      if (p && !p.spirit) {
        const pl = p.laneInt ?? Math.round(p.lane);
        const dir = pl > state.lane + 9 ? 'up' : pl < state.lane - 6 ? 'down' : '';
        if (dir) {
          const alt = (n) => (world?.altitudeAt ? world.altitudeAt(n) : altitudeAt(n));
          const dm = alt(Math.max(0, pl)) - alt(Math.max(0, state.lane));
          const sign = dm >= 0 ? '+' : '−';
          edge = `${dir}|♥ ${pName} · ${sign}${fmt(Math.abs(dm))} м ${dir === 'up' ? '↑' : '↓'}`;
        }
      }
      set('tgedge', edge, (v) => {
        const el = $('hud-partner-edge');
        el.classList.toggle('on', !!v);
        if (!v) return;
        const [dir, txt] = v.split('|');
        el.dataset.dir = dir; el.textContent = txt;
      });
      if (edge && tg.edgePx != null) set('tgedgex', Math.round(tg.edgePx / 4) * 4, (v) => $('hud-partner-edge').style.setProperty('--ex', `${v}px`));
      // resting lantern label
      const rest = p && p.resting ? (p.mode === 'camp' ? `🏮 ${pName} у костра` : `🏮 ${pName} отдыхает`) : '';
      set('tgrest', rest, (v) => { const el = $('hud-rest'); el.textContent = v; el.classList.toggle('on', !!v); });
      // 5 s touch-revive cue: my spirit drifting to the partner, or the partner's spirit drifting to me
      const sp = tgOn ? state.reviveSpirit : null;
      const acc = tg?.acc || pName;
      const cue = sp?.active ? `self|✨ Коснись ${acc} · ${Math.max(0, sp.remaining).toFixed(1)} с` : (p?.spirit ? `partner|✨ Подхвати ${acc}!` : '');
      set('tgcue', cue, (v) => {
        const el = $('hud-revive');
        el.classList.toggle('on', !!v);
        if (!v) return;
        const [who, txt] = v.split('|');
        el.dataset.who = who; el.textContent = txt;
      });
      set('tgnear', tgOn && !!state.partnerNear, (v) => $('hud-anchor').classList.toggle('near', v));
      const o2From = world?.o2From ?? O2_FROM;
      const summitLane = world?.summitLane ?? SUMMIT_LANE;
      const target = world?.altitudeAt ? world.altitudeAt(state.maxLane) : altitudeAt(state.maxLane);
      shownAlt += (target - shownAlt) * 0.25; if (Math.abs(target - shownAlt) < 1) shownAlt = target;
      const txt = fmt(Math.round(shownAlt)); if (txt !== lastAltTxt) { altEl.textContent = txt; lastAltTxt = txt; }
      const bNow = world?.biomeAt ? world.biomeAt(state.lane) : biomeAt(state.lane);
      const curLaneForPlace = world?.getLane ? world.getLane(state.lane) : null;
      const place = curLaneForPlace?.biomeName || bNow.name;
      if (place !== lastPlace) { if (lastPlace) toast(place, `${fmt(world?.altitudeAt ? world.altitudeAt(state.lane) : altitudeAt(state.lane))} м`, 1800); lastPlace = place; placeEl.textContent = place; }
      // Tea badge: only while there is tea (hits you can still take); hidden at 0 so the right column stays clean
      const tea = state.shield || 0;
      if (lastShield !== tea) {
        const t = $('hud-shield'); $('hud-tea-n').textContent = tea;
        t.classList.toggle('empty', tea === 0);
        t.classList.toggle('on', tea > 0);
        if (lastShield !== null && tea > 0) { t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump'); }
        lastShield = tea;
      }
      set('cr', state.crampons > 0, (v) => $('hud-crampons').classList.toggle('on', v));
      set('crn', state.crampons, (v) => { $('hud-cramp-n').textContent = v || ''; });
      set('rope', !!state.rope, (v) => $('hud-rope').classList.toggle('on', v));
      // Starter kit chip (own slot) + active K2 campfire twist icon chips (at most 3)
      const kitId = isK2 ? (state.modifiers?.starterKit || null) : null;
      const twistKey = `${kitId || ''}|${(state.twists || []).join(',')}`;
      set('tw', twistKey, () => {
        const box = $('hud-twists');
        if (!box) return;
        box.textContent = '';
        const kit = kitId ? STARTER_KIT_BY_ID.get(kitId) : null;
        if (kit) {
          const sp = document.createElement('span');
          sp.className = 'tw-chip kit';
          sp.textContent = kit.icon;
          sp.title = kit.chipTitle || kit.name;
          box.appendChild(sp);
        }
        for (const id of (state.twists || []).slice(0, 4)) {
          const card = CARD_BY_ID.get(id);
          if (!card) continue;
          const sp = document.createElement('span');
          sp.className = 'tw-chip';
          sp.textContent = card.icon;
          sp.title = card.chipTitle || card.name;
          box.appendChild(sp);
        }
      });
      // Non-intrusive partner gift chip while standing on an Everest camp lane (Camp I..IV)
      const curLaneObj = world?.getLane ? world.getLane(state.lane) : null;
      const showCampGift = !isK2 && state.alive && !state.summitWait && !!curLaneObj?.campKey;
      set('cg', showCampGift ? curLaneObj.campKey : '', (k) => {
        const btn = $('hud-camp-gift');
        if (!btn) return;
        btn.classList.toggle('on', !!k);
        if (k && curLaneObj?.campName) btn.textContent = `🎁 Оставить подарок · ${curLaneObj.campName}`;
      });
      // K2 ice-axe micro-indicator: silent while idle/ready (the world [E / Shift] chip is the hero prompt);
      // it whispers only while holding, cooling down, carrying an auto-arrest ★ charge, or next to the partner.
      // Still hidden through the pure-WASD welcome (K2 lanes 0..25) until the first axe beat.
      const aGate = isK2 && (state.axeSeen || state.lane > 25);
      const aBusy = state.anchor > 0 || state.anchorCd > 0 || !!state.axe || (tgOn && !!state.partnerNear);
      set('k2a', aGate && aBusy, (v) => $('hud-anchor').classList.toggle('on', v));
      // Alpine Flow: charging pips from streak 1 -> golden ×2 pill with draining timer bar
      const flNeed = state.modifiers?.flowThreshold || 3;
      const flGrace = state.modifiers?.flowGraceSec || 7.5;
      const flStreak = state.flowStreak || 0;
      const flOn = isK2 && !state.summited && (!!state.alpineFlow || flStreak > 0);
      const flMode = state.alpineFlow ? 'active' : 'build';
      set('flow', flOn, (v) => $('hud-flow').classList.toggle('on', v));
      if (flOn) {
        set('flm', flMode, (v) => { $('hud-flow').dataset.mode = v; });
        const pipKey = flMode === 'active' ? 'act' : `${Math.min(flStreak, flNeed)}/${flNeed}`;
        set('flp', pipKey, () => {
          const pEl = $('hud-fl-pips');
          if (flMode === 'active') { pEl.innerHTML = ''; }
          else {
            pEl.innerHTML = Array.from({ length: flNeed }, (_, i) => `<b class="${i < flStreak ? 'on' : ''}"></b>`).join('');
          }
          $('hud-fl-txt').innerHTML = flMode === 'active' ? '✨ Поток · <b>×2</b>' : 'Поток';
        });
        const flFrac = Math.max(0, Math.min(1, (state.flowTimer || 0) / Math.max(1, flGrace)));
        set('flb', Math.round(flFrac * 40), (v) => { $('hud-fl-bar').style.transform = `scaleX(${v / 40})`; });
      }
      if (isK2) {
        const aState = state.anchor > 0 ? 'active' : state.anchorCd > 0 ? 'cool' : 'ready';
        const aMax = ANCHOR_MAX + (state.modifiers?.anchorDurationBonus || 0);
        const cdMax = ANCHOR_CD * (state.modifiers?.axeCooldownScale || 1);
        const frac = Math.max(0, Math.min(1, state.anchor > 0 ? state.anchor / aMax : state.anchorCd > 0 ? 1 - state.anchorCd / cdMax : 1));
        set('ast', aState, (v) => { $('hud-anchor').dataset.state = v; });
        set('achg', !!state.axe, (v) => { $('hud-anchor').dataset.charged = v ? '1' : '0'; });
        set('af', Math.round(frac * 100), (v) => { $('hud-abar').style.transform = `scaleX(${v / 100})`; });
      }
      // Night headlamp cone in K2 Bottleneck (full dark) or gentle cone in After Dark / Aurora themes
      const th = document.body.dataset.theme || 'alpine';
      const nightCone = (isK2 && bNow.sky === 'night') || th === 'after_dark' || th === 'aurora';
      set('nc', nightCone, (v) => { coneOn = v; coneEl.classList.toggle('on', v); if (v) syncVeilTransforms(); });
      set('ncd', isK2 && bNow.sky === 'night', (v) => coneEl.classList.toggle('deep', v));
      set('ncb', !!(isK2 && state.modifiers?.widensNightCone), (v) => coneEl.classList.toggle('bright', v));
      // oxygen: shown from Death Zone / K2 Bottleneck up
      const o2on = state.lane >= o2From && state.lane < summitLane && !state.summited;
      set('o2on', o2on, (v) => $('hud-o2').classList.toggle('on', v));
      if (o2on) {
        set('o2w', Math.round(state.o2 * 200), (v) => { $('hud-o2bar').style.transform = `scaleX(${v / 200})`; });
        set('o2low', state.o2 < 0.28, (v) => $('hud-o2').classList.toggle('low', v));
        set('o2p', !!(state.o2PausedNow || state.o2Pause > 0), (v) => $('hud-o2').classList.toggle('paused', v));
      }
      set('scta', !!state.summitWait, (v) => $('hud-summit-cta').classList.toggle('on', v));
      // weather forecast strip (current phase + clear upcoming phase so storms feel fair and readable)
      const w = state.weather;
      const wxNextName = { clear: '☀ Солнце ×2', calm: '⛅ Облака', warn: '🌨 Скоро буран', whiteout: '🌨 Буран' };
      set('wx', w ? w.phase : '', (ph) => {
        $('hud-wx').className = 'wx' + (ph ? ' on ' + ph : '');
        $('hud-wxtxt').textContent = { clear: '☀ Солнце · ×2', calm: '⛅ Облачно', warn: '🌨 Скоро буран', whiteout: '🌨 Буран' }[ph] || '';
      });
      if (w) {
        const secs = Math.max(1, Math.ceil(w.left));
        const nextLbl = `→ ${wxNextName[w.nextPhase] || ''} · ${secs} с`;
        set('wxn', nextLbl, (v) => { $('hud-wxnext').textContent = v; });
        set('wxb', Math.round((w.left / w.dur) * 100), (v) => { $('hud-wxbar').style.transform = `scaleX(${v / 100})`; });
      }
      // Readable storm haze (softened further by K2 Bright Lantern twist; blends shortcut squall)
      const bright = !!state.modifiers?.softensWhiteout;
      const squallK = state.squallT > 0 ? Math.min(0.85, state.squallT / 2.2) : 0;
      const effK = Math.max(w ? w.k : 0, squallK);
      const woCap = bright ? 0.32 : 0.56;
      set('wo', Math.round(effK * 100) + (bright ? 1000 : 0), () => {
        woOn = effK > 0.005;
        woEl.classList.toggle('on', woOn);
        woEl.style.opacity = (effK * woCap).toFixed(2);
        if (woOn) syncVeilTransforms();
      });
      // avalanche: snow glow rising from the bottom of the screen as the wall closes in
      let dk = 0; const ch = state.chase;
      if (ch && state.alive && ch.phase === 'warn') dk = 0.25 + 0.15 * Math.sin(performance.now() / 90);
      if (ch && state.alive && ch.phase === 'run') { const lf = state.hop >= 0 ? state.fromLane + (state.toLane - state.fromLane) * Math.min(1, state.hop) : state.lane; dk = Math.max(0.2, Math.min(1, 1 - (lf - ch.front - 0.3) / 4.5)); }
      set('dk', Math.round(dk * 50), (v) => { $('hud-danger').style.opacity = (v / 50).toFixed(2); });
      if (toastT && performance.now() > toastT) {
        $('hud-toast').classList.remove('on'); toastT = 0;
        if (radioQ) { const q = radioQ, g = runGen; radioQ = null; setTimeout(() => { if (g !== runGen) return; if (!toastT && !radioT) showRadio(q.text, q.ms); else if (toastT && !radioQ) radioQ = q; }, 240); }
      }
      if (radioT && performance.now() > radioT) { $('hud-radio').classList.remove('on'); radioT = 0; }
      if (nearT && performance.now() > nearT) { $('hud-near')?.classList.remove('on'); nearT = 0; }
      if (giftBannerT && performance.now() > giftBannerT) { $('hud-gift-banner')?.classList.remove('on'); giftBannerT = 0; }
    },
  };
}
