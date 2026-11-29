// In-game HUD (DOM): altitude odometer, camp name, tokens, pause, toasts.
import { altitudeAt, biomeAt } from './world.js';

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export function createHud({ onPause }) {
  const el = document.createElement('div');
  el.id = 'hud';
  el.innerHTML = `
    <div class="hud-left">
      <div class="alt"><span id="hud-alt">5 364</span><small> м</small></div>
      <div class="place" id="hud-place">Базовый лагерь</div>
    </div>
    <div class="hud-right">
      <div class="tokens"><i class="flag"><b></b><b></b><b></b><b></b><b></b></i><span id="hud-tokens">0</span></div>
      <button id="hud-pause" aria-label="Пауза">❚❚</button>
    </div>
    <div class="toast" id="hud-toast"></div>
    <div class="shield" id="hud-shield">☕</div>
    <div class="pause-veil" id="hud-veil"><div>Пауза</div><small>нажми, чтобы продолжить</small></div>`;
  document.body.appendChild(el);
  const $ = (id) => el.querySelector('#' + id);
  $('hud-pause').addEventListener('click', (e) => { e.stopPropagation(); onPause(); });
  $('hud-veil').addEventListener('click', () => onPause());

  let shownAlt = 5364, lastPlace = '', toastT = 0, lastAltTxt = '', lastShield = null;
  function toast(text, sub = '', ms = 2200) {
    const t = $('hud-toast');
    t.innerHTML = `<b>${text}</b>${sub ? `<span>${sub}</span>` : ''}`;
    t.classList.add('on'); toastT = performance.now() + ms;
  }
  return {
    toast,
    setRun(state) { shownAlt = altitudeAt(state.maxLane); lastPlace = ''; $('hud-tokens').textContent = state.tokens; },
    setPaused(p) { $('hud-veil').classList.toggle('on', p); },
    onEvents(events, state) {
      for (const e of events) {
        if (e.type === 'pickup' && e.kind === 'token_flag') { const t = $('hud-tokens'); t.textContent = state.tokens; t.parentElement.classList.remove('pop'); void t.offsetWidth; t.parentElement.classList.add('pop'); }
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
      if (toastT && performance.now() > toastT) { $('hud-toast').classList.remove('on'); toastT = 0; }
    },
  };
}
