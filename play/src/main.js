// «Тропа» — entry point: title → play → results loop; wires world, sim, view, input, HUD, audio, save.
import { createScene } from './scene.js';
import { createPlayer } from './player.js';
import { dailySeed } from './rng.js';
import { createWorld, altitudeAt, biomeAt, checkpointLanes, weatherAt, O2_FROM, QUEUE_LANES } from './world.js';
import * as THREE from '../vendor/three.module.min.js';
import { createSim } from './sim.js';
import { createView, SIGNS } from './view.js';
import { createInput } from './input.js';
import { createBot } from './bot.js';
import { loadProps, prewarmProps } from './props.js';
import { createHud } from './hud.js';
import { createSky } from './sky.js';
import { createShell } from './shell.js';
import { createAudio } from './audio.js';
import { save } from './save.js';
import { createEggs } from './eggs.js';
import { createWardrobe } from './wardrobe.js';
import { createRouteCard } from './routecard.js';
import { COLS } from './world.js';
import { botAltitude, laneForAltitude, KASYM_BEST_LANE } from './personal.js';

const params = new URLSearchParams(location.search);
const DEBUG = params.get('debug') === '1';
const AUTOPLAY = params.get('autoplay');
const NOGATE = params.get('nogate') === '1';
const START_LANE = parseInt(params.get('lane') || '0', 10);
const SKIP_TITLE = !!AUTOPLAY || params.get('play') === '1';
const STEP = 1 / 60;
const PERF = params.get('perf') === '1';
const pf = { upd: 0, view: 0, render: 0, n: 0, worst: 0, calls: 0, tris: 0 };

function showError(msg) { const el = document.getElementById('error'); el.textContent = msg; el.style.display = 'block'; }

async function boot() {
  const canvas = document.getElementById('game');
  const sceneCtx = createScene(canvas);
  const { renderer, scene, camera, follow, mood, setZoom, worldSpan } = sceneCtx;
  let zoomNow = 1;
  const sky = createSky();
  const audio = createAudio();
  let reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !save.get().settings.motion;
  audio.setEnabled(save.get().settings.sound);
  audio.setMusicEnabled(save.get().settings.music !== false);
  const fogBase = new THREE.Color(), fogWhite = new THREE.Color('#EEF2F7');
  const onSky = (key) => { sky.set(key); mood(key, sky.colors(key).hor); fogBase.copy(scene.fog.color); document.body.classList.toggle('night', key === 'night' || key === 'dusk'); };
  onSky('day');

  await loadProps('./assets/props/');
  prewarmProps();
  const player = await createPlayer('./assets/voxel/', save.get().outfit);
  player.setCharacter(save.get().character);

  let world, sim, view, bot, mode = 'title', snapCam = true, runCounted = false, eggRun = new Set();
  const danceLog = [];
  const hud = createHud({ onPause: () => togglePause() });
  const flags = () => {
    const d = save.get(); const list = [];
    if (d.best > 4) list.push({ lane: d.best, label: 'Твой рекорд', color: '#C84664', side: -1 });
    list.push({ lane: KASYM_BEST_LANE, label: 'Касым', color: '#5B8FD0', side: 1 });
    const ba = botAltitude(); if (ba) list.push({ lane: laneForAltitude(ba), label: 'Экспедиция сегодня', color: '#F2C872', side: -1 });
    return list;
  };

  // checkpoints: saved per mode; the daily one only counts for today's route
  let runSeed = null, runCps = [];
  function currentCheckpoint() {
    const d = save.get();
    if (!d.settings.checkpoints) return null;
    const cp = d.checkpoints?.[d.mode];
    if (!cp || (d.mode === 'daily' && cp.seed !== dailySeed())) return null;
    return cp;
  }
  function newRun(from = null) {
    const d = save.get();
    const seed = from?.seed || params.get('seed') || (d.mode === 'daily' ? dailySeed() : 'free-' + Date.now());
    runSeed = seed;
    world = createWorld(seed, { nogate: NOGATE, pickupSeed: params.get('seed') ? null : seed + ':' + Date.now() }); // pickups move every run
    sim = createSim(world);
    runCps = checkpointLanes(world);
    if (from) { sim.state.lane = sim.state.maxLane = from.lane; sim.state.x = world.pathAt(from.lane); }
    else if (START_LANE) { sim.state.lane = sim.state.maxLane = START_LANE; sim.state.x = params.has('px') ? parseInt(params.get('px'), 10) : world.pathAt(START_LANE); }
    if (!view) view = createView(scene, world, sim, { player, reducedMotion, onSky, getFlags: flags, getSpan: worldSpan });
    else { view.reset(); view.setWorld(world, sim); }
    bot = AUTOPLAY ? createBot(world, sim, AUTOPLAY === '1' ? 'average' : AUTOPLAY) : null;
    hud.setRun(sim.state, world);
    game.runs++; snapCam = true; runCounted = false; eggRun = new Set();
  }

  const game = { runs: 0, fps: 0, frames: 0, paused: false, get mode() { return mode; }, get state() { return sim?.state; }, get world() { return world; } };
  window.__game = game; game.audio = audio;

  const routeCard = createRouteCard();
  const eggs = createEggs({ sfx: (n) => audio.play(n) });
  const shell = createShell({
    eggs,
    onEgg: (id) => { audio.unlock(); eggs.found(id); view.egg(id); },
    wardrobe: player.wardrobe,
    onStart: (fromCheckpoint) => { audio.unlock(); startPlay(fromCheckpoint ? currentCheckpoint() : null); },
    checkpoint: currentCheckpoint,
    onWardrobe: (slot) => wardrobe.open(slot),
    onRouteMap: (slot, run) => routeCard.show(slot, { run: altitudeAt(run.maxLane), best: altitudeAt(Math.max(save.get().best, run.maxLane)), kasym: altitudeAt(KASYM_BEST_LANE), expedition: botAltitude() }),
    onOutfit: (o) => player.setOutfit(o),
    onCharacter: (c) => player.setCharacter(c),
    onSettings: (st) => { audio.setEnabled(st.sound); audio.setMusicEnabled(st.music !== false); reducedMotion = !st.motion; },
    sfx: (n) => { audio.unlock(); audio.play(n); },
  });

  const wardrobe = createWardrobe({
    renderer, assetBase: './assets/voxel/', wardrobe: player.wardrobe, isUnlocked: shell.isUnlocked,
    sfx: (n) => { audio.unlock(); audio.play(n); },
    onOutfit: (o) => player.setOutfit(o), onCharacter: (c) => player.setCharacter(c),
    onClose: () => { snapCam = true; shell.title(); }, onBag: () => shell.bag(),
    onEgg: (id) => { audio.unlock(); eggs.found(id); },
  });
  game.wardrobe = wardrobe;

  function startPlay(from = null) { if (mode !== 'play') { if (mode === 'results' || from) newRun(from); mode = 'play'; document.body.classList.add('playing'); } }
  function endRun() {
    const s = sim.state; const d = save.get();
    const newBest = s.maxLane > d.best;
    const patch = { tokens: d.tokens + s.tokens, litter: d.litter + s.litter, runs: d.runs + 1 };
    if (newBest) patch.best = s.maxLane;
    if (d.mode === 'daily') { const k = new Date().toDateString(); patch.bestDaily = { ...d.bestDaily, [k]: Math.max(d.bestDaily[k] || 0, s.maxLane) }; }
    save.set(patch);
    mode = 'results'; document.body.classList.remove('playing');
    setTimeout(() => { shell.results({ maxLane: s.maxLane, cause: s.cause, tokens: s.tokens, litter: s.litter, newBest, summited: s.summited }); if (newBest && s.maxLane > 3) audio.play('record'); }, s.cause === 'gate' ? 2600 : 900);
  }

  if (params.get('cp')) { const d = save.get(); save.set({ settings: { ...d.settings, checkpoints: true }, checkpoints: { ...d.checkpoints, [d.mode]: { seed: d.mode === 'daily' ? dailySeed() : 'free-test', lane: 181, name: 'Лагерь II' } } }); }
  newRun();
  if (params.get('resume')) { shell.hide(); startPlay(currentCheckpoint()); } else if (SKIP_TITLE) startPlay(); else shell.title();
  // screenshot/debug hooks for shell screens
  const scr = params.get('screen');
  if (scr === 'results') { mode = 'results'; shell.results({ maxLane: 231, cause: 'hit:yak', tokens: 7, litter: 2, newBest: true, summited: false }); }
  if (scr === 'tent') shell.tent(params.get('cat') || 'outer');
  if (scr === 'settings') shell.settings();
  if (params.get('egg')) setTimeout(() => { eggs.found(params.get('egg')); view.egg(params.get('egg')); }, 600);
  if (scr === 'bag') { save.set({ tokens: Math.max(save.get().tokens, 40) }); shell.bag(); }

  createInput(canvas, (dir) => {
    audio.unlock();
    if (game.paused || shell.visible()) return;
    if (mode === 'title') { shell.hide(); startPlay(); }
    if (mode !== 'play') return;
    sim.input(dir);
    // Easter egg: left-right-left-right-left-right within 3 s = a little dance
    if (dir === 'left' || dir === 'right') {
      const now = performance.now(); danceLog.push([now, dir]); while (danceLog.length > 6) danceLog.shift();
      if (danceLog.length === 6 && now - danceLog[0][0] < 3000 && danceLog.every((d, i) => i === 0 || d[1] !== danceLog[i - 1][1]) && !eggRun.has('dance') && !bot) { eggRun.add('dance'); danceLog.length = 0; eggs.found('dance'); view.egg('dance'); }
    } else danceLog.length = 0;
  });

  window.addEventListener('resize', () => view?.relayout(worldSpan())); // iPad rotation: widen/narrow the valley

  function togglePause(force) { game.paused = force ?? !game.paused; hud.setPaused(game.paused); }
  document.addEventListener('visibilitychange', () => audio.suspend(document.hidden));
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play' && sim.state.started && sim.state.alive) togglePause(true); });

  // sim events → Easter eggs (each fires once per run; the first time ever it counts toward n/5)

  function checkEggs(events) {
    if (mode !== 'play' || bot) return;
    const s = sim.state;
    const hit = (id) => { if (eggRun.has(id)) return; eggRun.add(id); eggs.found(id); view.egg(id); if (id === 'dog') { audio.play('bark'); setTimeout(() => audio.play('bark'), 380); } };
    for (const e of events) {
      if (e.type === 'bump' && e.dir === 'right' && s.lane === 3 && s.x === COLS) hit('dog');
      if (e.type === 'bump' && e.prop === 'snowman') hit('snowman');
      if (e.type === 'progress' && e.lane === KASYM_BEST_LANE) hit('kasym');
      if (e.type === 'bump' && e.dir === 'right' && s.x === COLS && world.getLane(s.lane).special === 'flag_6650') hit('flag6650');
      if (e.type === 'progress' && e.lane === 121) { const o = save.get().outfit || {}; if (['downsuit_red', 'parka_yellow'].includes(o.outer) && o.shoes === 'boots_8000' && save.get().character === 'arailym') hit('expedition'); }
      if (e.type === 'land') { const yl = view.yetiLane(); if (yl && Math.abs(e.lane - yl) <= 1 && e.x <= -2) hit('yeti'); }
    }
  }

  // sim events → checkpoint saves
  function checkCheckpoints(events) {
    if (mode !== 'play' || bot || !save.get().settings.checkpoints) return;
    for (const e of events) {
      if (e.type !== 'progress') continue;
      const cp = runCps.find((c) => c.lane === e.lane);
      if (!cp) continue;
      const d = save.get(), old = d.checkpoints?.[d.mode];
      if (old && old.seed === runSeed && old.lane >= cp.lane) continue;
      save.set({ checkpoints: { ...d.checkpoints, [d.mode]: { seed: runSeed, lane: cp.lane, name: cp.name } } });
      setTimeout(() => hud.toast(`Чекпоинт · ${cp.name}`, 'теперь можно начать отсюда', 2200), 1600); // after the place-name toast
      audio.play('unlock');
    }
  }

  // sim events → audio
  function sound(events) {
    for (const e of events) {
      if (e.type === 'land') audio.play(e.riding ? 'ladder' : 'step', e.ground);
      if (e.type === 'bump') audio.play(e.gate ? 'gate' : 'bump');
      if (e.type === 'pickup') audio.play({ token_flag: 'token', tea_thermos: 'tea', o2_bottle: 'oxygen', crampons: 'crampons', sherpa_rope: 'rope' }[e.kind] || 'litter');
      if (e.type === 'rope') audio.play('shield');
      if (e.type === 'slide') audio.play('slide');
      if (e.type === 'avalanche_warn') audio.play('serac_warn');
      if (e.type === 'avalanche_end') audio.play('unlock');
      if (e.type === 'o2_low') audio.play('beep');
      if (e.type === 'weather' && e.phase === 'clear' && e.from) audio.play('camp');
      if (e.type === 'progress' && e.lane === O2_FROM) setTimeout(() => hud.toast('Кислород', 'баллон тает — новые лежат на тропе', 2400), 1900);
      if (e.type === 'progress' && e.lane === Math.min(...QUEUE_LANES) - 1) setTimeout(() => hud.toast('Пробка на ступени Хиллари', 'проскочи в просвет между связками', 2200), 300);
      if (e.type === 'shield') audio.play('shield');
      if (e.type === 'gust') audio.play('gust');
      if (e.type === 'vulture_warn') audio.play('vulture');
      if (e.type === 'summit') audio.play('summit');
      if (e.type === 'progress' && biomeAt(e.lane).from === e.lane) audio.play('camp');
      if (e.type === 'progress' && SIGNS.has(e.lane) && biomeAt(e.lane).from !== e.lane) { hud.toast(SIGNS.get(e.lane).text, '', 1600); audio.play('camp'); }
      if (e.type === 'death') {
        const c = e.cause;
        if (c === 'gate' || c === 'summit') continue;
        audio.play(c === 'stream' ? 'splash' : c === 'crevasse' || c === 'swept' || c === 'wind' ? 'fall' : c === 'serac' || c === 'avalanche' ? 'avalanche' : c === 'vulture' ? 'vulture' : c === 'oxygen' ? 'gasp' : 'hit');
      }
    }
  }

  const dbg = document.getElementById('debug');
  if (DEBUG) dbg.style.display = 'block';

  let acc = 0, last = performance.now(), fpsT = 0, fpsN = 0, camX = 0, camZ = 0, bellT = 0, rumbleT = 0;
  function update(dt) {
    if (game.paused) return;
    if (mode === 'play') {
      if (bot) { const d = bot.decide(dt); if (d) sim.input(d); }
      sim.step(dt);
    } else {
      sim.state.t += dt; // keep the world moving behind menus
    }
    const events = sim.drain();
    view.onEvents(events);
    hud.onEvents(events, sim.state, world);
    sound(events);
    checkEggs(events);
    checkCheckpoints(events);
    if (mode === 'play' && !sim.state.alive && !runCounted) { runCounted = true; if (bot) { setTimeout(() => { newRun(); }, 1200); } else endRun(); }
    player.update(dt);
    // ambient: yak bells when a yak lane is close
    bellT -= dt;
    if (bellT <= 0) { bellT = 1.2 + Math.random() * 1.5; const l = world.getLane(sim.state.lane + 1); if (l.type === 'yaks' || world.getLane(sim.state.lane).type === 'yaks') audio.play('yakbell'); }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    acc += dt;
    const p0 = performance.now();
    while (acc >= STEP) { update(STEP); acc -= STEP; }
    const p1 = performance.now();
    if (wardrobe.isOpen) { wardrobe.frame(dt); audio.music('menu'); return; }
    // Geneva Spur weather: whiteout pulls the fog in close and turns it white
    const wx = mode === 'play' || mode === 'results' ? weatherAt(world, sim.state.lane, sim.state.t) : null;
    const wk = wx ? wx.k : 0;
    view.setWeather(wx);
    scene.fog.near = 15 - wk * 3.2; scene.fog.far = 17.9 - wk * 2.5;
    scene.fog.color.copy(fogBase).lerp(fogWhite, wk);
    // avalanche: a continuous rumble while it rolls
    const ch = sim.state.chase;
    if (ch && ch.phase === 'run' && sim.state.alive && !game.paused) { rumbleT -= dt; if (rumbleT <= 0) { rumbleT = 0.75; audio.play('rumble', Math.max(0.2, 1 - (sim.state.lane - ch.front) / 8)); } }
    const v = view.update(game.paused ? 0 : dt, sim.state.t);
    const p2 = performance.now();
    // menus: frame her higher on screen, closer, facing us so the outfit shows
    const menu = mode !== 'play' && shell.visible();
    const tentOpen = menu && document.querySelector('#shell .tent');
    const zTarget = menu ? (tentOpen ? 1.75 : 1.22) : 1;
    zoomNow += (zTarget - zoomNow) * Math.min(1, dt * 5); setZoom(zoomNow);
    if (menu && sim.state.alive) sim.state.facing = 'down';
    const zOff = menu ? (tentOpen ? 2.3 : 1.25) : 0;
    if (snapCam) { camX = v.x; camZ = -v.laneF + zOff; snapCam = false; }
    camX += (v.x - camX) * Math.min(1, dt * 4);
    camZ += (-v.laneF + zOff - camZ) * Math.min(1, dt * 6);
    const sh = reducedMotion ? { x: 0, z: 0 } : v.shake;
    follow(camX + sh.x, camZ + sh.z, 1);
    renderer.render(scene, camera);
    if (PERF) {
      const p3 = performance.now(); pf.upd += p1 - p0; pf.view += p2 - p1; pf.render += p3 - p2; pf.n++; pf.worst = Math.max(pf.worst, p3 - p0); pf.calls += renderer.info.render.calls; pf.tris += renderer.info.render.triangles;
      if (pf.n === 120) { const vp = view.perf; console.warn(`PERF upd ${(pf.upd / pf.n).toFixed(2)} view ${(pf.view / pf.n).toFixed(2)} render ${(pf.render / pf.n).toFixed(2)} worst ${pf.worst.toFixed(1)} calls ${(pf.calls / pf.n).toFixed(0)} tris ${(pf.tris / pf.n / 1000).toFixed(0)}k builds ${vp.builds} avgBuild ${(vp.buildMs / Math.max(1, vp.builds)).toFixed(2)} maxBuild ${vp.buildMax.toFixed(1)} geos ${renderer.info.memory.geometries} progs ${renderer.info.programs.length}`); Object.assign(pf, { upd: 0, view: 0, render: 0, n: 0, worst: 0, calls: 0, tris: 0 }); Object.assign(vp, { builds: 0, buildMs: 0, buildMax: 0 }); }
    }
    hud.update(sim.state, world);
    // music: menu theme in menus, the trail loop on the lower mountain, «Icy Heights» from Camp III up
    if ((game.frames & 15) === 0) {
      const onResults = mode === 'results' && document.querySelector('#shell .results');
      audio.music(mode === 'play' ? (sim.state.lane >= 313 ? 'heights' : 'trail') : onResults ? (sim.state.maxLane >= 313 ? 'heights' : 'trail') : 'menu');
    }
    sky.progress(Math.min(1, sim.state.maxLane / 600));
    audio.setWind(Math.min(0.85, 0.08 + sim.state.lane / 900 + wk * 0.4));
    game.frames++; fpsT += dt; fpsN++;
    if (fpsT >= 0.5) {
      game.fps = Math.round(fpsN / fpsT); fpsT = 0; fpsN = 0;
      if (DEBUG) dbg.textContent = `${game.fps} fps · lane ${sim.state.lane} · ${altitudeAt(sim.state.maxLane)} м · ${biomeAt(sim.state.lane).id} · calls ${renderer.info.render.calls}`;
    }
  }
  requestAnimationFrame(frame);
}

boot().catch((e) => { console.error(e); showError('Ошибка запуска: ' + e.message); });
