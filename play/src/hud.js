// In-game HUD (DOM): altitude odometer, camp name, tokens, pause, toasts, item badges, oxygen bar,
// Geneva Spur weather badge, the avalanche's snow glow from below, and the whiteout veil.
import { altitudeAt, biomeAt, O2_FROM, SUMMIT_LANE } from './world.js';
import { CRAMPON_ROWS } from './sim.js';

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export function createHud({ onPause }) {
  const el = document.createElement('div');
  el.id = 'hud';
  el.innerHTML = `
    <div class="wo-veil" id="hud-whiteout"></div>
    <div class="danger" id="hud-danger"></div>
    <div class="hud-left">
      <div class="alt"><span id="hud-alt">5 364</span><small> м</small></div>
      <div class="place" id="hud-place">Базовый лагерь</div>
      <div class="o2" id="hud-o2"><b>O₂</b><i><u id="hud-o2bar"></u></i></div>
      <div class="wx" id="hud-wx"><span id="hud-wxtxt"></span><i><u id="hud-wxbar"></u></i></div>
    </div>
    <div class="hud-right">
      <div class="tokens"><i class="flag"><b></b><b></b><b></b><b></b><b></b></i><span id="hud-tokens">0</span></div>
      <button id="hud-pause" aria-label="Пауза">❚❚</button>
    </div>
    <div class="toast" id="hud-toast"></div>
    <div class="hud-items">
      <span class="it" id="hud-shield" title="Чай">☕</span>
      <span class="it" id="hud-crampons" title="Кошки"><b class="cramp"></b><small id="hud-cramp-n"></small></span>
      <span class="it" id="hud-rope" title="Верёвка шерпа">🪢</span>
    </div>
    <div class="pause-veil" id="hud-veil"><div>Пауза</div><small>нажми, чтобы продолжить</small></div>`;
  document.body.appendChild(el);
  const $ = (id) => el.querySelector('#' + id);
  $('hud-pause').addEventListener('click', (e) => { e.stopPropagation(); onPause(); });
  $('hud-veil').addEventListener('click', () => onPause());

  let shownAlt = 5364, lastPlace = '', toastT = 0, lastAltTxt = '', lastShield = null, slidSeen = false, cache = {};
  const set = (key, v, fn) => { if (cache[key] !== v) { cache[key] = v; fn(v); } }; // touch the DOM only on change
  function toast(text, sub = '', ms = 2200) {
    const t = $('hud-toast');
    t.innerHTML = `<b>${text}</b>${sub ? `<span>${sub}</span>` : ''}`;
    t.classList.add('on'); toastT = performance.now() + ms;
  }
  return {
    toast,
    setRun(state) { shownAlt = altitudeAt(state.maxLane); lastPlace = ''; $('hud-tokens').textContent = state.tokens; slidSeen = false; },
    setPaused(p) { $('hud-veil').classList.toggle('on', p); },
    onEvents(events, state) {
      for (const e of events) {
        if ((e.type === 'pickup' && e.kind === 'token_flag') || e.type === 'avalanche_end') { const t = $('hud-tokens'); t.textContent = state.tokens; t.parentElement.classList.remove('pop'); void t.offsetWidth; t.parentElement.classList.add('pop'); }
        if (e.type === 'pickup' && e.kind === 'o2_bottle') { const o = $('hud-o2'); o.classList.remove('gulp'); void o.offsetWidth; o.classList.add('gulp'); }
        if (e.type === 'pickup' && e.kind === 'crampons') toast('Кошки', `${CRAMPON_ROWS} рядов: лёд не скользит, ветер не сдувает`, 2000);
        if (e.type === 'crampons_off') toast('Кошки затупились', '', 1200);
        if (e.type === 'pickup' && e.kind === 'sherpa_rope') toast('Верёвка шерпа', 'вытащит из одной трещины или ручья', 2000);
        if (e.type === 'rope') toast('Шерпа вытащил!', 'верёвка потрачена', 1500);
        if (e.type === 'slide' && !slidSeen) { slidSeen = true; toast('Гладкий лёд', 'скользишь до упора · кошки держат', 1800); }
        if (e.type === 'avalanche_warn') toast('Лавина!', 'беги вверх и не останавливайся', 2000);
        if (e.type === 'avalanche_end') toast('Ушла от лавины!', `+${e.bonus} флажков`, 1800);
        if (e.type === 'o2_low') toast('Кислород на исходе!', 'баллоны лежат на тропе', 1600);
        if (e.type === 'weather' && e.phase && !e.from) toast('Непогода на Женевском отроге', 'после бурана — окно погоды: флажки ×2', 2600);
        else if (e.type === 'weather' && e.phase === 'warn') toast('Надвигается буран', '', 1300);
        else if (e.type === 'weather' && e.phase === 'clear') toast('Окно погоды!', 'флажки ×2, пока светит солнце', 1600);
        if (e.type === 'pickup' && e.kind === 'token_flag' && e.bonus > 1) { const t = $('hud-tokens').parentElement; t.classList.add('gold'); setTimeout(() => t.classList.remove('gold'), 400); }
        if (e.type === 'pickup' && e.kind === 'tea_thermos') toast('Горячий чай', 'второе дыхание: один удар не страшен');
        if (e.type === 'pickup' && e.kind === 'litter') toast('Чистая гора', `мусор собран: ${state.litter}`, 1400);
        if (e.type === 'shield') toast('Чай спас!', 'второе дыхание потрачено', 1500);
        if (e.type === 'gate') toast('Южное седло · 7 950 м', 'выше откроется 31 декабря — вместе с экспедицией', 3200);
        if (e.type === 'summit') toast('Вершина Эвереста!', '8 848 м · ты на крыше мира', 3400);
        if (e.type === 'vulture_warn') toast('Бородач кружит…', 'не стой на месте', 1500);
      }
    },
    update(state) {
      const target = altitudeAt(state.maxLane);
      shownAlt += (target - shownAlt) * 0.25; if (Math.abs(target - shownAlt) < 1) shownAlt = target;
      const txt = fmt(Math.round(shownAlt)); if (txt !== lastAltTxt) { $('hud-alt').textContent = txt; lastAltTxt = txt; }
      const place = biomeAt(state.lane).name;
      if (place !== lastPlace) { if (lastPlace) toast(place, `${fmt(altitudeAt(state.lane))} м`, 1800); lastPlace = place; $('hud-place').textContent = place; }
      if (lastShield !== !!state.shield) { lastShield = !!state.shield; $('hud-shield').classList.toggle('on', lastShield); }
      set('cr', state.crampons > 0, (v) => $('hud-crampons').classList.toggle('on', v));
      set('crn', state.crampons, (v) => { $('hud-cramp-n').textContent = v || ''; });
      set('rope', !!state.rope, (v) => $('hud-rope').classList.toggle('on', v));
      // oxygen: shown from the Death Zone up
      const o2on = state.lane >= O2_FROM && state.lane < SUMMIT_LANE && !state.summited;
      set('o2on', o2on, (v) => $('hud-o2').classList.toggle('on', v));
      if (o2on) {
        set('o2w', Math.round(state.o2 * 200), (v) => { $('hud-o2bar').style.transform = `scaleX(${v / 200})`; });
        set('o2low', state.o2 < 0.28, (v) => $('hud-o2').classList.toggle('low', v));
      }
      // weather badge (Geneva Spur only)
      const w = state.weather;
      set('wx', w ? w.phase : '', (ph) => {
        $('hud-wx').className = 'wx' + (ph ? ' on ' + ph : '');
        $('hud-wxtxt').textContent = { clear: '☀ Окно погоды · флажки ×2', calm: '⛅ Переменная облачность', warn: '🌨 Надвигается буран', whiteout: '🌨 Буран · держись тропы' }[ph] || '';
      });
      if (w) set('wxb', Math.round((w.left / w.dur) * 100), (v) => { $('hud-wxbar').style.transform = `scaleX(${v / 100})`; });
      set('wo', w ? Math.round(w.k * 100) : 0, (v) => { $('hud-whiteout').style.opacity = (v / 100 * 0.92).toFixed(2); });
      // avalanche: snow glow rising from the bottom of the screen as the wall closes in
      let dk = 0; const ch = state.chase;
      if (ch && state.alive && ch.phase === 'warn') dk = 0.25 + 0.15 * Math.sin(performance.now() / 90);
      if (ch && state.alive && ch.phase === 'run') { const lf = state.hop >= 0 ? state.fromLane + (state.toLane - state.fromLane) * Math.min(1, state.hop) : state.lane; dk = Math.max(0.2, Math.min(1, 1 - (lf - ch.front - 0.3) / 4.5)); }
      set('dk', Math.round(dk * 50), (v) => { $('hud-danger').style.opacity = (v / 50).toFixed(2); });
      if (toastT && performance.now() > toastT) { $('hud-toast').classList.remove('on'); toastT = 0; }
    },
  };
}
