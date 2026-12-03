// In-game HUD (DOM): altitude odometer, camp name, tokens, pause, toasts, item badges, oxygen bar,
// weather badge, K2 ice-axe anchor meter, world-projected [E / Shift] action chip, alpine radio strip,
// night headlamp cone, and avalanche glow. Gameplay flags come from state.modifiers (never state.twists.includes).
import { altitudeAt, biomeAt, O2_FROM, SUMMIT_LANE } from './world.js';
import { CRAMPON_ROWS, ANCHOR_MAX, ANCHOR_CD, TEA_MAX } from './sim.js';
import { CARD_BY_ID, STARTER_KIT_BY_ID } from './campcards.js';
import { PROFILES } from './sync.js';

// [E / Shift] contextual Ice-Axe chip: one short verb + one crisp icon per resolved action kind.
const AXE_SVG = '<path d="M5.5 18.5 15 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M10.6 4.2c3.3-1.7 7.3-1.5 9.6.4-2.6-.1-4.9.6-6.4 1.9z" fill="currentColor"/>';
export const ACTION_CHIPS = Object.freeze({
  crate: { label: 'Разбить', active: 'Разбить', svg: '<rect x="4.5" y="7" width="15" height="12" rx="1.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4.5 11.5h15M12 7v12" stroke="currentColor" stroke-width="1.6"/><path d="M8 3.5 10 6M16 3.5 14 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' },
  stabilize: { label: 'Удержаться', active: 'Держишься', svg: AXE_SVG },
  vault: { label: 'Перепрыгнуть', active: 'Прыжок', svg: '<path d="M3.5 18.5c2.5-9 14.5-9 17 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="2.6 2.6"/><path d="m17.2 15.6 3.3 2.9 1.3-4.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' },
  hook: { label: 'Зацепиться', active: 'Держишься', svg: '<path d="M12 3v9.5a4.5 4.5 0 1 1-9 0" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><path d="M9.5 3h5" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><path d="M14 17h7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 2.4"/>' },
});

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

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
      <button class="anchor-hud" id="hud-anchor" type="button" title="Нажми E или Shift — ледоруб"><b>⛏ Ледоруб</b><span class="acharge" id="hud-acharge">★ авто</span><span class="akey">E / Shift</span><i><u id="hud-abar"></u></i></button>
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
      <span class="ap-keys"><kbd>E</kbd><kbd class="ap-shift">Shift</kbd></span>
      <span class="ap-ic"><svg viewBox="0 0 24 24" id="hud-ap-ic"></svg></span>
      <span class="ap-lb" id="hud-ap-lb"></span>
      <i class="ap-cd"><u id="hud-ap-cd"></u></i>
    </div>
    <button class="camp-gift-cta" id="hud-camp-gift" type="button">🎁 Оставить подарок партнёру</button>
    <button class="summit-cta" id="hud-summit-cta" type="button">🏔 Водрузить флаги на вершине · <b>Пробел</b></button>
    <div class="hud-items">
      <span class="it tea on empty" id="hud-shield" title="Горячий чай: сколько ударов выдержишь">☕<small id="hud-tea-n">0</small></span>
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
    <div class="pause-veil" id="hud-veil"><div>Пауза</div><small>нажми или Esc, чтобы продолжить</small></div>`;
  document.body.appendChild(el);
  const $ = (id) => el.querySelector('#' + id);
  $('hud-pause').addEventListener('click', (e) => { e.stopPropagation(); onPause(); });
  $('hud-music').addEventListener('click', (e) => { e.stopPropagation(); onMusic?.(); });
  $('hud-veil').addEventListener('click', () => onPause());
  $('hud-summit-cta').addEventListener('click', (e) => { e.stopPropagation(); onPlantFlag?.(); });
  $('hud-camp-gift').addEventListener('click', (e) => { e.stopPropagation(); onCampGift?.(); });
  const ab = $('hud-anchor');
  ab.addEventListener('pointerdown', (e) => { e.stopPropagation(); onAnchor?.(true); });
  ab.addEventListener('pointerup', (e) => { e.stopPropagation(); onAnchor?.(false); });
  ab.addEventListener('pointerleave', () => onAnchor?.(false));
  ab.addEventListener('pointercancel', () => onAnchor?.(false));

  const coneEl = $('hud-cone');
  const woEl = $('hud-whiteout');
  const nearEl = $('hud-near');
  const altEl = $('hud-alt');
  const placeEl = $('hud-place');
  const apEl = $('hud-action-prompt');
  let apKey = '', apPos = '', apCd = -1, apOn = false;
  // World-projected [E / Shift] chip (own slot, never shares #hud-toast). px/py are viewport pixels.
  function setActionPrompt(p) {
    const on = !!p && !!ACTION_CHIPS[p.kind];
    if (on !== apOn) { apOn = on; apEl.classList.toggle('on', on); }
    if (!on) return;
    const chip = ACTION_CHIPS[p.kind];
    const key = `${p.kind}|${p.state}`;
    if (key !== apKey) {
      apKey = key;
      apEl.dataset.kind = p.kind;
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
  function toast(text, sub = '', ms = 2000) {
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
  function radio(text, ms = 3600) {
    $('hud-radio-txt').textContent = text;
    $('hud-radio').classList.add('on');
    radioT = performance.now() + ms;
  }
  return {
    toast,
    showGiftBanner,
    nearPop,
    radio,
    chirpPulse,
    setActionPrompt,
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
      $('hud-radio').classList.remove('on'); radioT = 0;
      $('hud-toast').classList.remove('on'); toastT = 0;
      $('hud-near')?.classList.remove('on'); nearT = 0;
      $('hud-gift-banner')?.classList.remove('on'); giftBannerT = 0;
      $('hud-camp-gift')?.classList.remove('on');
      const tw = $('hud-twists'); if (tw) tw.innerHTML = '';
      setActionPrompt(null);
    },
    setPaused(p) { $('hud-veil').classList.toggle('on', p); },
    onEvents(events, state, world) {
      const isK2 = world?.mountain === 'k2';
      for (const e of events) {
        if ((e.type === 'pickup' && (e.kind === 'token_flag' || e.kind === 'litter')) || e.type === 'crate_smash' || e.type === 'avalanche_end' || e.type === 'litter_streak' || e.type === 'near_miss' || e.type === 'golden_yak') { const t = $('hud-tokens'); t.textContent = state.tokens; t.parentElement.classList.remove('pop'); void t.offsetWidth; t.parentElement.classList.add('pop'); }
        if (e.type === 'near_miss') nearPop('✨ Близко! +1');
        if (e.type === 'golden_yak') toast('✨ Золотой як!', '+3 флажка и горячий чай', 2200);
        if (e.type === 'starlight') nearPop('✦ Звёздный свет · O₂ пауза');
        if (e.type === 'balcony') toast('🔥 Балкон · 8 400 м', 'кислород снова 100%', 2400);
        if (e.type === 'guide') toast('🏮 Шерпа с фонарём', 'иди за ним: ряды под фонарём замирают', 2600);
        if (e.type === 'summit_plant') toast('🏔 Флаги на вершине!', isK2 ? '8 611 м · рассвет над Каракорумом' : '8 848 м · открытка с вершины сохранена', 2800);
        if (e.type === 'crate_smash') nearPop(e.kind === 'cache' ? '✦ Тайник! +3 флажка' : '🧊 Ящик разбит · ☕');
        if (e.type === 'crate_bump') nearPop('🧊 Ещё толчок — или E');
        if (e.type === 'piton_save') toast('📌 Крюк удержал!', 'страховка вернула на надёжный выступ', 1700);
        if (e.type === 'thermos_brew') nearPop('☕ Чай заварен!');
        if (e.type === 'camp_pick' && e.card) toast(`${e.card.icon} ${e.card.name}`, e.jumped ? 'короткая тропа вывела выше в снежный заряд' : '', 1900);
        if (e.type === 'partner_gift') showGiftBanner(e, 4400);
        if ((e.type === 'pickup' && e.kind === 'o2_bottle') || (e.type === 'litter_streak' && e.buff === 'o2')) { const o = $('hud-o2'); o.classList.remove('gulp'); void o.offsetWidth; o.classList.add('gulp'); }
        if (e.type === 'pickup' && e.kind === 'crampons' && !seenPickups.has('crampons')) { seenPickups.add('crampons'); toast('Кошки', `${CRAMPON_ROWS} рядов: лёд не скользит, ветер не сдувает`, 1900); }
        if (e.type === 'crampons_off') toast('Кошки затупились', '', 1100);
        if (e.type === 'pickup' && e.kind === 'sherpa_rope' && !seenPickups.has('sherpa_rope')) { seenPickups.add('sherpa_rope'); toast('Верёвка шерпа', 'вытащит из одной трещины или ручья', 1900); }
        if (e.type === 'pickup' && e.kind === 'ice_axe_pickup') {
          if (!seenPickups.has('ice_axe_pickup')) { seenPickups.add('ice_axe_pickup'); toast('Ледоруб заряжен', 'готов мгновенно и сам спасёт от обвала', 2000); }
          else nearPop('⛏ Ледоруб ★');
        }
        if (e.type === 'rope') toast('Шерпа вытащил!', 'верёвка потрачена', 1500);
        if (e.type === 'axe_save') toast('Ледоруб спас!', 'зацепилась за склон', 1600);
        if (e.type === 'crumble_warn' && !crumbleSeen) { crumbleSeen = true; toast('Хрупкий карниз!', 'не стой на треснувшем снегу — прыгай дальше', 2100); }
        if (e.type === 'wind_shelter' && e.sail && !sailSeen) { sailSeen = true; toast('⛵ Парус ветра!', e.boosted ? 'порыв подтолкнул вверх по склону' : 'парка поймала ветер — ты на месте', 1500); }
        else if (e.type === 'wind_shelter' && !e.sail && !shelterSeen) { shelterSeen = true; toast(e.anchored ? 'Ледоруб удержал!' : 'Укрытие за скалой!', 'ветер прошёл мимо', 1600); }
        if (e.type === 'fork_choice') toast(`Выбран путь: ${e.branch.name}`, e.branch.flagBonus > 1 ? 'на этом участке флажки ×2' : 'новый участок маршрута', 2100);
        if (e.type === 'slide' && !slidSeen) { slidSeen = true; toast('Гладкий лёд', isK2 ? 'жми E / Shift — ледоруб тормозит' : 'скользишь до упора · кошки держат', 2000); }
        if (e.type === 'avalanche_warn') toast('Лавина!', 'беги вверх и не останавливайся', 2000);
        if (e.type === 'avalanche_end') toast('Ушла от лавины!', `+${e.bonus} флажков`, 1800);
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
          const perk = e.buff === 'o2' ? '+22% кислорода' : 'защита от порывов ветра на 12 с';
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
      const place = bNow.name;
      if (place !== lastPlace) { if (lastPlace) toast(place, `${fmt(world?.altitudeAt ? world.altitudeAt(state.lane) : altitudeAt(state.lane))} м`, 1800); lastPlace = place; placeEl.textContent = place; }
      // Tea counter stays on screen all run: number of hits you can still take, dimmed at 0
      const tea = state.shield || 0;
      if (lastShield !== tea) {
        const t = $('hud-shield'); $('hud-tea-n').textContent = tea;
        t.classList.toggle('empty', tea === 0);
        if (lastShield !== null) { t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump'); }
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
        for (const id of (state.twists || []).slice(0, 3)) {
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
      // K2 unified ice-axe anchor meter (merges passive auto-arrest charge right into the single anchor pill)
      // the axe meter stays hidden through the pure-WASD welcome (K2 lanes 0..25) until the first axe beat
      set('k2a', isK2 && (state.axeSeen || state.lane > 25), (v) => $('hud-anchor').classList.toggle('on', v));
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
      // oxygen: shown from Death Zone / K2 Bottleneck up
      const o2on = state.lane >= o2From && state.lane < summitLane && !state.summited;
      set('o2on', o2on, (v) => $('hud-o2').classList.toggle('on', v));
      if (o2on) {
        set('o2w', Math.round(state.o2 * 200), (v) => { $('hud-o2bar').style.transform = `scaleX(${v / 200})`; });
        set('o2low', state.o2 < 0.28, (v) => $('hud-o2').classList.toggle('low', v));
        set('o2p', state.o2Pause > 0, (v) => $('hud-o2').classList.toggle('paused', v));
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
      if (toastT && performance.now() > toastT) { $('hud-toast').classList.remove('on'); toastT = 0; }
      if (radioT && performance.now() > radioT) { $('hud-radio').classList.remove('on'); radioT = 0; }
      if (nearT && performance.now() > nearT) { $('hud-near')?.classList.remove('on'); nearT = 0; }
      if (giftBannerT && performance.now() > giftBannerT) { $('hud-gift-banner')?.classList.remove('on'); giftBannerT = 0; }
    },
  };
}
