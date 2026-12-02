// In-game HUD (DOM): altitude odometer, camp name, tokens, pause, toasts, item badges, oxygen bar,
// weather badge, K2 ice-axe anchor meter, alpine radio strip, night headlamp cone, and avalanche glow.
import { altitudeAt, biomeAt, O2_FROM, SUMMIT_LANE } from './world.js';
import { CRAMPON_ROWS, ANCHOR_MAX, ANCHOR_CD } from './sim.js';

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export function createHud({ onPause, onAnchor }) {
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
      <div class="wx" id="hud-wx"><span id="hud-wxtxt"></span><i><u id="hud-wxbar"></u></i></div>
      <button class="anchor-hud" id="hud-anchor" type="button" title="Удерживай Shift или E, чтобы вонзить ледоруб"><b>⛏ Ледоруб</b><span class="akey">Shift / E</span><i><u id="hud-abar"></u></i></button>
    </div>
    <div class="hud-right">
      <div class="tokens"><i class="flag"><b></b><b></b><b></b><b></b><b></b></i><span id="hud-tokens">0</span></div>
      <button id="hud-pause" type="button" aria-label="Пауза" title="Пауза (Esc)"><i></i><i></i></button>
    </div>
    <div class="toast" id="hud-toast"></div>
    <div class="hud-items">
      <span class="it" id="hud-shield" title="Горячий чай">☕</span>
      <span class="it" id="hud-crampons" title="Кошки"><b class="cramp"></b><small id="hud-cramp-n"></small></span>
      <span class="it" id="hud-rope" title="Верёвка шерпа">🪢</span>
      <span class="it" id="hud-axe" title="Страховочный ледоруб">⛏</span>
    </div>
    <div class="pause-veil" id="hud-veil"><div>Пауза</div><small>нажми или Esc, чтобы продолжить</small></div>`;
  document.body.appendChild(el);
  const $ = (id) => el.querySelector('#' + id);
  $('hud-pause').addEventListener('click', (e) => { e.stopPropagation(); onPause(); });
  $('hud-veil').addEventListener('click', () => onPause());
  const ab = $('hud-anchor');
  ab.addEventListener('pointerdown', (e) => { e.stopPropagation(); onAnchor?.(true); });
  ab.addEventListener('pointerup', (e) => { e.stopPropagation(); onAnchor?.(false); });
  ab.addEventListener('pointerleave', () => onAnchor?.(false));
  ab.addEventListener('pointercancel', () => onAnchor?.(false));

  let shownAlt = 5364, lastPlace = '', toastT = 0, radioT = 0, lastAltTxt = '', lastShield = null, slidSeen = false, crumbleSeen = false, shelterSeen = false, cache = {};
  const set = (key, v, fn) => { if (cache[key] !== v) { cache[key] = v; fn(v); } }; // touch the DOM only on change
  function toast(text, sub = '', ms = 2200) {
    const t = $('hud-toast');
    t.innerHTML = `<b>${text}</b>${sub ? `<span>${sub}</span>` : ''}`;
    t.classList.add('on'); toastT = performance.now() + ms;
  }
  function radio(text, ms = 3600) {
    $('hud-radio-txt').textContent = text;
    $('hud-radio').classList.add('on');
    radioT = performance.now() + ms;
  }
  return {
    toast,
    radio,
    setRun(state, world) {
      shownAlt = world?.altitudeAt ? world.altitudeAt(state.maxLane) : altitudeAt(state.maxLane);
      lastPlace = ''; $('hud-tokens').textContent = state.tokens;
      slidSeen = false; crumbleSeen = false; shelterSeen = false;
      cache = {};
      $('hud-radio').classList.remove('on'); radioT = 0;
    },
    setPaused(p) { $('hud-veil').classList.toggle('on', p); },
    onEvents(events, state, world) {
      const isK2 = world?.mountain === 'k2';
      for (const e of events) {
        if ((e.type === 'pickup' && (e.kind === 'token_flag' || e.kind === 'litter')) || e.type === 'avalanche_end' || e.type === 'litter_streak') { const t = $('hud-tokens'); t.textContent = state.tokens; t.parentElement.classList.remove('pop'); void t.offsetWidth; t.parentElement.classList.add('pop'); }
        if ((e.type === 'pickup' && e.kind === 'o2_bottle') || (e.type === 'litter_streak' && e.buff === 'o2')) { const o = $('hud-o2'); o.classList.remove('gulp'); void o.offsetWidth; o.classList.add('gulp'); }
        if (e.type === 'pickup' && e.kind === 'crampons') toast('Кошки', `${CRAMPON_ROWS} рядов: лёд не скользит, ветер не сдувает`, 2000);
        if (e.type === 'crampons_off') toast('Кошки затупились', '', 1200);
        if (e.type === 'pickup' && e.kind === 'sherpa_rope') toast('Верёвка шерпа', 'вытащит из одной трещины или ручья', 2000);
        if (e.type === 'pickup' && e.kind === 'ice_axe_pickup') toast('Страховочный ледоруб', 'спасёт от обвала карниза или порыва ветра', 2200);
        if (e.type === 'rope') toast('Шерпа вытащил!', 'верёвка потрачена', 1500);
        if (e.type === 'axe_save') toast('Ледоруб спас!', 'зацепилась за склон', 1600);
        if (e.type === 'crumble_warn' && !crumbleSeen) { crumbleSeen = true; toast('Хрупкий карниз!', 'не стой на треснувшем снегу — прыгай дальше', 2100); }
        if (e.type === 'wind_shelter' && !shelterSeen) { shelterSeen = true; toast(e.anchored ? 'Ледоруб удержал!' : 'Укрытие за скалой!', 'ветер прошёл мимо', 1600); }
        if (e.type === 'fork_choice') toast(`Выбран путь: ${e.branch.name}`, e.branch.flagBonus > 1 ? 'на этом участке флажки ×2' : 'новый участок маршрута', 2100);
        if (e.type === 'slide' && !slidSeen) { slidSeen = true; toast('Гладкий лёд', isK2 ? 'держи Shift/E (ледоруб), чтобы затормозить' : 'скользишь до упора · кошки держат', 2000); }
        if (e.type === 'avalanche_warn') toast('Лавина!', 'беги вверх и не останавливайся', 2000);
        if (e.type === 'avalanche_end') toast('Ушла от лавины!', `+${e.bonus} флажков`, 1800);
        if (e.type === 'o2_low') toast('Кислород на исходе!', 'баллоны лежат на тропе', 1600);
        if (e.type === 'weather' && e.phase && !e.from) toast(isK2 ? 'Шквал на K2' : 'Непогода на Женевском отроге', 'после бурана — окно погоды: флажки ×2', 2600);
        else if (e.type === 'weather' && e.phase === 'warn') toast('Надвигается буран', '', 1300);
        else if (e.type === 'weather' && e.phase === 'clear') toast('Окно погоды!', 'флажки ×2, пока светит солнце', 1600);
        if (e.type === 'pickup' && e.kind === 'token_flag' && e.bonus > 1) { const t = $('hud-tokens').parentElement; t.classList.add('gold'); setTimeout(() => t.classList.remove('gold'), 400); }
        if (e.type === 'pickup' && e.kind === 'tea_thermos') toast('Горячий чай', 'второе дыхание: один удар не страшен');
        if (e.type === 'pickup' && e.kind === 'litter') {
          if (state.litter % 3 !== 0) toast('Чистая гора · +1 флажок', `собрано за забег: ${state.litter}`, 1400);
        }
        if (e.type === 'litter_streak') {
          const perk = e.buff === 'o2' ? '+22% кислорода' : 'защита от порывов ветра на 12 с';
          toast(`♻ Чистая гора ×${e.count} · +${e.bonus} флажков`, perk, 2200);
        }
        if (e.type === 'shield') toast('Чай спас!', 'второе дыхание потрачено', 1500);
        if (e.type === 'gate') toast('Южное седло · 7 950 м', 'выше откроется 31 декабря — вместе с экспедицией', 3200);
        if (e.type === 'summit') toast(isK2 ? 'Вершина K2!' : 'Вершина Эвереста!', isK2 ? '8 611 м · Дикая гора покорена' : '8 848 м · ты на крыше мира', 3600);
        if (e.type === 'vulture_warn') toast('Бородач кружит…', 'не стой на месте', 1500);
      }
    },
    update(state, world) {
      const isK2 = world?.mountain === 'k2';
      const o2From = world?.o2From ?? O2_FROM;
      const summitLane = world?.summitLane ?? SUMMIT_LANE;
      const target = world?.altitudeAt ? world.altitudeAt(state.maxLane) : altitudeAt(state.maxLane);
      shownAlt += (target - shownAlt) * 0.25; if (Math.abs(target - shownAlt) < 1) shownAlt = target;
      const txt = fmt(Math.round(shownAlt)); if (txt !== lastAltTxt) { $('hud-alt').textContent = txt; lastAltTxt = txt; }
      const bNow = world?.biomeAt ? world.biomeAt(state.lane) : biomeAt(state.lane);
      const place = bNow.name;
      if (place !== lastPlace) { if (lastPlace) toast(place, `${fmt(world?.altitudeAt ? world.altitudeAt(state.lane) : altitudeAt(state.lane))} м`, 1800); lastPlace = place; $('hud-place').textContent = place; }
      if (lastShield !== !!state.shield) { lastShield = !!state.shield; $('hud-shield').classList.toggle('on', lastShield); }
      set('cr', state.crampons > 0, (v) => $('hud-crampons').classList.toggle('on', v));
      set('crn', state.crampons, (v) => { $('hud-cramp-n').textContent = v || ''; });
      set('rope', !!state.rope, (v) => $('hud-rope').classList.toggle('on', v));
      set('axe', !!state.axe, (v) => $('hud-axe').classList.toggle('on', v));
      // K2 active ice-axe anchor meter
      set('k2a', isK2, (v) => $('hud-anchor').classList.toggle('on', v));
      if (isK2) {
        const aState = state.anchor > 0 ? 'active' : state.anchorCd > 0 ? 'cool' : 'ready';
        const frac = state.anchor > 0 ? state.anchor / ANCHOR_MAX : state.anchorCd > 0 ? 1 - state.anchorCd / ANCHOR_CD : 1;
        set('ast', aState, (v) => { $('hud-anchor').dataset.state = v; });
        set('af', Math.round(frac * 100), (v) => { $('hud-abar').style.transform = `scaleX(${v / 100})`; });
      }
      // Night headlamp cone in K2 Bottleneck (full dark) or gentle cone in After Dark / Aurora themes
      const th = document.body.dataset.theme || 'alpine';
      const nightCone = (isK2 && bNow.sky === 'night') || th === 'after_dark' || th === 'aurora';
      set('nc', nightCone, (v) => $('hud-cone').classList.toggle('on', v));
      set('ncd', isK2 && bNow.sky === 'night', (v) => $('hud-cone').classList.toggle('deep', v));
      // oxygen: shown from Death Zone / K2 Bottleneck up
      const o2on = state.lane >= o2From && state.lane < summitLane && !state.summited;
      set('o2on', o2on, (v) => $('hud-o2').classList.toggle('on', v));
      if (o2on) {
        set('o2w', Math.round(state.o2 * 200), (v) => { $('hud-o2bar').style.transform = `scaleX(${v / 200})`; });
        set('o2low', state.o2 < 0.28, (v) => $('hud-o2').classList.toggle('low', v));
      }
      // weather badge
      const w = state.weather;
      set('wx', w ? w.phase : '', (ph) => {
        $('hud-wx').className = 'wx' + (ph ? ' on ' + ph : '');
        $('hud-wxtxt').textContent = { clear: '☀ Окно погоды · флажки ×2', calm: '⛅ Переменная облачность', warn: '🌨 Надвигается буран', whiteout: '🌨 Буран · держись тропы' }[ph] || '';
      });
      if (w) set('wxb', Math.round((w.left / w.dur) * 100), (v) => { $('hud-wxbar').style.transform = `scaleX(${v / 100})`; });
      set('wo', w ? Math.round(w.k * 100) : 0, (v) => { $('hud-whiteout').style.opacity = (v / 100 * 0.98).toFixed(2); });
      // avalanche: snow glow rising from the bottom of the screen as the wall closes in
      let dk = 0; const ch = state.chase;
      if (ch && state.alive && ch.phase === 'warn') dk = 0.25 + 0.15 * Math.sin(performance.now() / 90);
      if (ch && state.alive && ch.phase === 'run') { const lf = state.hop >= 0 ? state.fromLane + (state.toLane - state.fromLane) * Math.min(1, state.hop) : state.lane; dk = Math.max(0.2, Math.min(1, 1 - (lf - ch.front - 0.3) / 4.5)); }
      set('dk', Math.round(dk * 50), (v) => { $('hud-danger').style.opacity = (v / 50).toFixed(2); });
      if (toastT && performance.now() > toastT) { $('hud-toast').classList.remove('on'); toastT = 0; }
      if (radioT && performance.now() > radioT) { $('hud-radio').classList.remove('on'); radioT = 0; }
    },
  };
}
