// «Тропа» — entry point: title → play → results loop; wires world, sim, view, input, HUD, audio, save.
import { createScene } from './scene.js';
import { createPlayer } from './player.js';
import { dailySeed } from './rng.js';
import { createWorld, altitudeAt, checkpointLanes, weatherAt, GATE_LANE, SOUTH_COL_LANE, SUMMIT_LANE, COLS } from './world.js';
import * as THREE from '../vendor/three.module.min.js';
import { createSim } from './sim.js';
import { createView, SIGNS } from './view.js';
import { createInput } from './input.js';
import { createBot } from './bot.js';
import { loadProps, prewarmProps } from './props.js';
import { createHud } from './hud.js';
import { createSky } from './sky.js';
import { createShell, BADGES } from './shell.js';
import { createAudio } from './audio.js';
import { save } from './save.js';
import { createSync, GIFT_CAMP_GENITIVE, checkRivalOvertake } from './sync.js';
import { rollCampCards } from './campcards.js';
import { createEggs } from './eggs.js';
import { createWardrobe } from './wardrobe.js';
import { createRouteCard } from './routecard.js';
import { KASYM_BEST_LANE, MAP_COLORS, partnerColor, SUMMIT_NOTE, SUMMIT_NOTE_SIGN } from './personal.js';
import { createSummitUI, composePhoto, drawCertificate, downloadDataUrl, fmtDate, SUMMIT_POI_COUNT } from './summit.js';
import { compositeOutfit, buildVoxelGeometry } from './voxel.js';
import { PLAYER_VOXEL } from './player.js';

const fmtAlt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const params = new URLSearchParams(location.search);
const DEBUG = params.get('debug') === '1';
const AUTOPLAY = params.get('autoplay');
const NOGATE = params.get('nogate') === '1';
const START_LANE = parseInt(params.get('lane') || '0', 10);
const CAMP_CARD_DEMO = params.get('campcard') === '1';
const GIFT_DEMO = params.get('giftdemo') === '1';
const QA_MODE = START_LANE > 0 || NOGATE || CAMP_CARD_DEMO || GIFT_DEMO || params.get('unlockk2') === '1' || params.get('qa') === '1' || !!AUTOPLAY;
const SKIP_TITLE = !!AUTOPLAY || params.get('play') === '1' || CAMP_CARD_DEMO || GIFT_DEMO;
const MAX_SUBSTEP = 1 / 60;
const PERF = params.get('perf') === '1';
const pf = { upd: 0, view: 0, render: 0, n: 0, worst: 0, calls: 0, tris: 0 };

function showError(msg) { const el = document.getElementById('error'); el.textContent = msg; el.style.display = 'block'; }

async function boot() {
  const isK2Unlocked = (d = save.get()) =>
    (d.best || 0) >= SOUTH_COL_LANE || (d.badges || []).includes('everest_summit') || params.get('unlockk2') === '1';

  if (params.get('mountain') === 'everest') {
    save.set({ mountain: 'everest' });
  } else if (params.get('mountain') === 'k2' && isK2Unlocked()) {
    save.set({ mountain: 'k2' });
  } else if (save.get().mountain === 'k2' && !isK2Unlocked()) {
    save.set({ mountain: 'everest' });
  }
  if (['alpine', 'after_dark', 'alpenglow', 'aurora'].includes(params.get('theme'))) {
    save.set({ theme: params.get('theme') });
  }
  const canvas = document.getElementById('game');
  const sceneCtx = createScene(canvas);
  const { renderer, scene, camera, follow, mood, setTheme: setSceneTheme, setZoom, worldSpan, lookAhead, fogRange } = sceneCtx;
  let zoomNow = 1;
  const sky = createSky();
  const audio = createAudio();
  let reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !save.get().settings.motion;
  audio.setEnabled(save.get().settings.sound);
  audio.setMusicEnabled(save.get().settings.music !== false);
  const fogBase = new THREE.Color(), fogWhite = new THREE.Color('#F5F8FC');
  let activeTheme = save.get().theme || 'alpine';
  let lastSkyKey = 'day';
  const onSky = (key) => {
    lastSkyKey = key;
    sky.set(key);
    const hor = sky.colors(key).hor;
    mood(key, hor);
    fogBase.copy(scene.fog.color);
    const dark = activeTheme === 'after_dark' || activeTheme === 'aurora' || key === 'night' || key === 'dusk' || key === 'k2_dusk';
    document.body.classList.toggle('night', dark);
  };
  function applyTheme(t) {
    activeTheme = t || 'alpine';
    document.body.dataset.theme = activeTheme;
    sky.setTheme(activeTheme);
    const hor = sky.colors(lastSkyKey).hor;
    setSceneTheme(activeTheme, hor);
    fogBase.copy(scene.fog.color);
    const dark = activeTheme === 'after_dark' || activeTheme === 'aurora' || lastSkyKey === 'night' || lastSkyKey === 'dusk' || lastSkyKey === 'k2_dusk';
    document.body.classList.toggle('night', dark);
  }
  applyTheme(activeTheme);
  onSky('day');

  const outfitForChar = (d, c = d.character || 'arailym') => d.outfitsByChar?.[c] || ((c === 'arailym' || c === 'kasym') ? d.outfit : null) || null;
  const musicTierFor = (lane, w) => {
    if (!w) return 'low';
    const f = Math.max(0, Math.min(1, lane / (w.summitLane || 600)));
    if (w.mountain === 'k2') return f >= 0.52 ? 'high' : f >= 0.22 ? 'mid' : 'low';
    return f >= 0.66 ? 'high' : f >= 0.32 ? 'mid' : 'low';
  };
  await loadProps('./assets/props/');
  prewarmProps();
  const d0 = save.get();
  const player = await createPlayer('./assets/voxel/', outfitForChar(d0));
  player.setCharacter(d0.character);

  let world, sim, view, bot, mode = 'title', snapCam = true, runCounted = false, eggRun = new Set();
  let runTrace = [], runNewBadges = [], radioSent = new Set(), runStartLane = 0, resultsTimer = 0, hitStopT = 0, runJustUnlockedK2 = false;
  let runRivalLane = 0, runRivalPassed = true, campGiftPause = false, giftModalReturn = null;
  const danceLog = [];
  // ♪ button / M key: skip to another piece that fits the current part of the climb
  function nextMusic() {
    audio.unlock();
    if (!audio.musicOn) { hud.toast('♪ Музыка выключена', 'включи её в настройках', 1400); return; }
    const name = audio.nextTrack();
    if (name) { const [who, piece] = name.split(' — '); hud.toast('♪ ' + (piece || who), piece ? who : '', 1800); }
  }
  const hud = createHud({
    onMusic: nextMusic,
    onPause: () => togglePause(),
    onAnchor: (held) => { if (mode === 'play' && !game.paused && !campGiftPause && !sim?.state?.pendingCamp) sim?.setAnchor(held); },
    onPlantFlag: () => { if (mode === 'play' && sim?.state?.summitWait) { audio.unlock(); sim.plantSummitFlag(); } },
    onCampGift: () => {
      if (mode !== 'play' || !sim?.state?.alive || game.paused || shell.visible()) return;
      const curL = world?.getLane(sim.state.lane);
      if (!curL?.campKey) return;
      audio.unlock(); audio.play('ui');
      openCampGiftModal({ key: curL.campKey, name: curL.campName || 'Лагерь' }, { returnTo: 'play' });
    },
  });

  let sync = null;
  const flags = () => {
    const d = save.get(); const list = [];
    const isK2 = world?.mountain === 'k2';
    const best = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    if (best > 4) list.push({ lane: best, label: 'Твой рекорд', color: MAP_COLORS.best, side: -1 });
    const rival = sync?.getRival();
    const rivalLane = rival ? (isK2 ? rival.bestK2 : rival.best) : (!isK2 ? KASYM_BEST_LANE : 0);
    if (rivalLane > 4) {
      list.push({ lane: rivalLane, label: rival?.name || 'Касым', color: partnerColor(rival?.id), side: 1 });
    }
    return list;
  };

  function awardBadge(id) {
    const d = save.get();
    const list = d.badges || [];
    if (list.includes(id)) return;
    const def = BADGES.find((b) => b.id === id);
    if (!def) return;
    save.set({ badges: [...list, id] });
    runNewBadges.push(def);
    hud.toast(`🏅 Значок: ${def.name}`, def.sub, 2400);
    audio.play('badge');
  }

  // ---------- Everest summit: arrival moment, free roam with five secrets, photo, certificate ----------
  const summitUI = createSummitUI({ sfx: (n) => { audio.unlock(); audio.play(n); } });
  const SUMMIT_BAND = 5;
  const meName = () => (save.profile() === 'kasym' ? 'Касым' : 'Арайлым');
  const meFem = () => save.profile() !== 'kasym';
  const hasSummited = (d = save.get()) => (d.badges || []).includes('everest_summit') || (d.best || 0) >= SUMMIT_LANE;
  const summitDate = (d = save.get()) => fmtDate(d.summitAt || d.summitPostcardAt || Date.now());
  const onSummitNow = () => mode === 'play' && !!sim?.state?.alive && !!sim.state.summitExplore && world?.mountain !== 'k2';
  let slowmo = 1, camDz = 0, summitCamT = 0, panoT = 0;
  const panoTimers = [];
  function summitArrival() {
    const d = save.get();
    const first = !d.summitAt && !d.summitPostcardAt;
    if (first && !QA_MODE) save.set({ summitAt: Date.now(), summitRuns: (d.runs || 0) + 1 });
    if (!reducedMotion) slowmo = 0.2;
    summitUI.flash();
    summitCamT = 6.5;
    const runs = save.get().summitRuns;
    summitUI.arrive({
      kicker: 'Эверест · Джомолунгма · Сагарматха', big: '8 848<small>м</small>',
      line: `${meName()}, ты на крыше мира`,
      meta: first ? `${summitDate()}${runs ? ` · попытка №${runs}` : ''}` : 'снова на вершине · поставь флаги',
      ms: 5600,
    });
    audio.music('summit');
  }
  function summitWelcomeBack() {
    summitUI.arrive({ kicker: 'Вершина Эвереста', big: '8 848<small>м</small>', line: `С возвращением, ${meName()}`, meta: 'гуляй, ищи искорки, делай фото', ms: 3600 });
    summitCamT = 3.5;
    audio.music('summit');
  }
  function saveCertificate() {
    const d = save.get();
    const url = drawCertificate({
      name: meName(), fem: meFem(), date: summitDate(d), runs: d.summitRuns || d.runs, tokens: d.tokens, litter: d.litter,
      eggs: (d.eggs || []).length, badges: (d.badges || []).length, signer: save.profile() === 'kasym' ? 'Тропа' : 'Касым',
    });
    downloadDataUrl(url, 'tropa-sertifikat-everest.png');
    summitUI.showShot(url);
  }
  function takePhoto() {
    if (!onSummitNow() || summitUI.isOpen()) return;
    renderer.render(scene, camera); // draw now so the canvas still holds the frame when we copy it
    const url = composePhoto(renderer.domElement, sky.colors(lastSkyKey), { title: 'Вершина Эвереста · 8 848 м', sub: `${meName()} · ${fmtDate(Date.now())}` });
    downloadDataUrl(url, `tropa-vershina-${new Date().toISOString().slice(0, 10)}.png`);
    summitUI.flash(); summitUI.showShot(url); audio.play('ui');
  }
  function summitPoi(id) {
    const s = sim.state, d = save.get();
    const found = d.summitFound || [];
    const first = !found.includes(id);
    if (first) { save.set({ summitFound: [...found, id] }); view.summitFound(id); audio.play('egg'); }
    const partnerId = save.rival(), partnerName = partnerId === 'kasym' ? 'Касым' : 'Арайлым';
    if (id === 'tripod') {
      summitUI.plaque({ name: meName(), fem: meFem(), date: summitDate() });
      audio.play('summit'); view.celebrate(s.x, s.lane);
    } else if (id === 'book') {
      summitUI.logbook({
        name: meName(), date: summitDate(), runs: d.summitRuns || 0,
        note: save.profile() === 'arailym' ? SUMMIT_NOTE : '', sign: SUMMIT_NOTE_SIGN, onCertificate: saveCertificate,
      });
    } else if (id === 'scope') {
      panoT = 9; view.setPanorama(true); audio.play('radio');
      hud.radio('Слева, далеко — Чо-Ойю, 8 188 м. Справа — Макалу и Канченджанга.', 4300);
      panoTimers.push(setTimeout(() => { if (panoT > 0) hud.radio('Тёмный треугольник на облаках — тень Эвереста. За спиной — Лхоцзе, 8 516 м.', 4300); }, 4400));
    } else if (id === 'lungta') {
      view.throwLungta(s.x, s.lane);
      hud.toast('🎏 Лунгта — «конь ветра»', 'загадай желание: ветер разнесёт его по миру', 3400);
      audio.play('prayer_chime');
    } else if (id === 'partner') {
      view.summitHug(s.x, s.lane);
      hud.toast(`${partnerName} ${partnerId === 'kasym' ? 'ждал' : 'ждала'} тебя на вершине ♥`, 'с цветами — прямо на 8 848 м', 3600);
      audio.play('gift');
      awardBadge('summit_hug');
    }
    if (first && (save.get().summitFound || []).length >= SUMMIT_POI_COUNT) {
      setTimeout(() => {
        awardBadge('summit_explorer');
        save.set({ tokens: (save.get().tokens || 0) + 100 });
        hud.toast('✦ Все секреты вершины!', '+100 флажков · ты знаешь Эверест наизусть', 3600);
        audio.play('record'); view.celebrate(sim.state.x, sim.state.lane);
      }, 1400);
    }
  }
  function applySummitStart(lane) {
    const s = sim.state;
    if (world.mountain !== 'k2' && lane >= SUMMIT_LANE) { sim.startOnSummit(); s.x = s.fromX = s.toX = 0; }
    else { s.summited = false; s.summitPlanted = false; s.summitExplore = false; s.summitWait = false; }
  }
  const partnerGeo = new Map();
  const partnerMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  function makePartner() {
    const who = save.rival();
    let geo = partnerGeo.get(who);
    if (!geo) {
      const w = player.wardrobe, isK = who === 'kasym';
      const outfit = isK
        ? { ...w.outfits.kasymDefault, outer: 'downsuit_red', pants: 'shell_black', shoes: 'boots_8000', head: 'beanie_pompom', hair: 'none', bag: 'bouquet_flowers' }
        : { ...w.outfits.default, outer: 'puffer_sky', shoes: 'boots_8000', ears: 'earmuffs_pink', hair: 'hair_long', bag: 'bouquet_flowers' };
      const grid = compositeOutfit(isK && w.bodyKasym ? w.bodyKasym : w.body, w.outfits, w.itemsById, outfit);
      geo = buildVoxelGeometry(grid, PLAYER_VOXEL); geo.userData.shared = true; partnerGeo.set(who, geo);
    }
    const mesh = new THREE.Mesh(geo, partnerMat); mesh.castShadow = true;
    return { mesh, name: who === 'kasym' ? 'Касым' : 'Арайлым' };
  }
  summitUI.setHandlers({ onFinish: () => { if (onSummitNow()) sim.finishSummit(); }, onPhoto: takePhoto });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyF' && !e.repeat && !e.metaKey && !e.ctrlKey && onSummitNow()) { e.preventDefault(); takePhoto(); }
  });

  // Sample ghost climber positions (own PB trace + live synced partner ghost on Everest & K2)
  function sampleTrace(trace, t) {
    if (!trace || trace.length < 2) return null;
    if (t <= trace[0][2]) return { lane: trace[0][0], x: trace[0][1] };
    const last = trace[trace.length - 1];
    if (t >= last[2]) return { lane: last[0], x: last[1] };
    let lo = 0, hi = trace.length - 1;
    while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (trace[mid][2] <= t) lo = mid; else hi = mid; }
    const a = trace[lo], b = trace[hi];
    const u = b[2] > a[2] ? (t - a[2]) / (b[2] - a[2]) : 0;
    return { lane: a[0] + (b[0] - a[0]) * u, x: a[1] + (b[1] - a[1]) * u };
  }
  function getGhosts(t) {
    if (mode !== 'play' || !world || !sim?.state.started) return null;
    if (!save.get().settings?.ghosts) return null;
    const m = world.mountain;
    const pbTrace = save.get().ghost?.[m];
    const pbOk = Array.isArray(pbTrace) && pbTrace.length >= 2 && Math.abs((pbTrace[0][0] || 0) - runStartLane) <= 12;
    const pb = pbOk ? sampleTrace(pbTrace, t) : null;
    const riv = sync?.getRival();
    const rivLane = riv ? (m === 'k2' ? riv.bestK2 : riv.best) : (m === 'everest' ? KASYM_BEST_LANE : 0);
    const rivTrace = riv?.ghost?.[m];
    const rivOk = Array.isArray(rivTrace) && rivTrace.length >= 2 && Math.abs((rivTrace[0][0] || 0) - runStartLane) <= 12;
    let rival = rivOk ? sampleTrace(rivTrace, t) : null;
    if (!rival && runStartLane === 0 && rivLane > 10) {
      const kLane = Math.min(rivLane, t * 0.72);
      const l0 = Math.floor(kLane), l1 = Math.min(rivLane, l0 + 1);
      const f = kLane - l0;
      rival = { lane: kLane, x: world.pathAt(l0) * (1 - f) + world.pathAt(l1) * f };
    }
    return { pb, rival };
  }

  // camps only: menu camp-map unlocks camps as you reach them (no death-point resume checkpoints)
  let runSeed = null, runCps = [], runCampsNotified = new Set();
  const lastChosenBand = { everest: 0, k2: 0 };

  function chosenStartBand(m = world?.mountain || (save.get().mountain === 'k2' ? 'k2' : 'everest')) {
    const d = save.get();
    const raw = Number(d.startCp?.[m] ?? lastChosenBand[m]) || 0;
    if (raw <= 0) return 0;
    const isK2 = m === 'k2';
    const best = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    const cp = runCps.find((c) => c.band === raw);
    if (!cp) return raw; // preserve band if world hasn't switched mountain yet
    const gated = !isK2 && !world.summitOpen && cp.lane > GATE_LANE;
    return (!gated && (best >= cp.at || (cp.summit && hasSummited(d)))) ? raw : 0;
  }

  function getMenuInfo() {
    const d = save.get();
    const m = world?.mountain || (d.mountain === 'k2' ? 'k2' : 'everest');
    const isK2 = m === 'k2';
    const best = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    const cps = [{ band: 0, lane: 0, name: isK2 ? 'Базовый лагерь K2' : 'Базовый лагерь', shortName: 'База', alt: world.baseAlt, unlocked: true }];
    for (const c of runCps) {
      const gated = !isK2 && !world.summitOpen && c.lane > GATE_LANE;
      const unlocked = !gated && (best >= c.at || (c.summit && hasSummited(d)));
      cps.push({ band: c.band, lane: c.lane, name: c.name, shortName: c.name, alt: c.alt || world.altitudeAt(c.lane), unlocked });
    }
    let forecast = '';
    if (isK2 && world.overrides?.length) {
      const names = [...new Set(world.overrides.map((o) => o.name))].slice(0, 3).join(' · ');
      forecast = `На этот забег выпали: ${names} (${world.avalancheLanes.length} лавин${world.avalancheLanes.length > 1 ? 'ы' : 'а'})`;
    }
    return { cps, forecast };
  }

  function newRun(opts = {}) {
    const d = save.get();
    const m = opts.mountain || (d.mountain === 'k2' ? 'k2' : 'everest');
    const isK2 = m === 'k2';
    const freshTag = Date.now() + '-' + Math.floor(Math.random() * 1e6);
    const seed = params.get('seed') || (isK2 ? 'k2-' + freshTag : (d.mode === 'daily' ? dailySeed() : 'free-' + freshTag));
    runSeed = seed;
    const incomingGifts = { ...(sync?.getIncomingGifts?.() || {}) };
    if (GIFT_DEMO) {
      const from = save.rival();
      const demo = { from, kind: 'tea', note: 'Держи чай, дальше скользко ♥', at: Date.now(), thanked: false };
      incomingGifts.everest_1 = demo;
      incomingGifts.k2_1 = demo;
    }
    world = createWorld(seed, { mountain: m, nogate: NOGATE, pickupSeed: params.get('seed') ? null : seed + ':' + Date.now(), partnerGifts: incomingGifts });
    sky.setMountain(m);
    sim = createSim(world);
    runCps = checkpointLanes(world);
    if (!isK2) runCps.push({ band: SUMMIT_BAND, at: SUMMIT_LANE, lane: SUMMIT_LANE, name: 'Вершина', alt: 8848, summit: true });
    runCampsNotified = new Set();
    camDz = 0; summitCamT = 0; panoT = 0; slowmo = 1; for (const t of panoTimers) clearTimeout(t); panoTimers.length = 0;
    summitUI.hideCard(); summitUI.close();
    runTrace = [[0, 0, 0]];
    runNewBadges = [];
    runJustUnlockedK2 = false;
    campGiftPause = false;
    giftModalReturn = null;
    radioSent = new Set();

    let startLane = 0;
    if (START_LANE && !opts.ignoreUrlLane && opts.band === undefined) {
      startLane = START_LANE;
    } else {
      const reqBand = opts.band !== undefined ? (Number(opts.band) || 0) : chosenStartBand(m);
      if (reqBand > 0) {
        const targetCp = runCps.find((c) => c.band === reqBand);
        if (targetCp) startLane = targetCp.lane;
      }
    }
    runStartLane = startLane;
    const rival = sync?.getRival?.();
    runRivalLane = rival ? (isK2 ? (rival.bestK2 || 0) : (rival.best || 0)) : (!isK2 && save.profile() !== 'kasym' ? KASYM_BEST_LANE : 0);
    runRivalPassed = runRivalLane <= 4 || startLane >= runRivalLane;
    if (startLane > 0) {
      sim.state.lane = sim.state.maxLane = startLane;
      sim.state.x = (startLane === START_LANE && params.has('px')) ? parseInt(params.get('px'), 10) : world.pathAt(startLane);
      if (!isK2 && startLane >= SUMMIT_LANE && !(startLane === START_LANE && params.get('summitwait') === '1')) applySummitStart(startLane);
      runTrace = [[startLane, sim.state.x, 0]];
    }
    if (!view) view = createView(scene, world, sim, { player, reducedMotion, onSky, getFlags: flags, getSpan: worldSpan, getAhead: lookAhead, getGhosts, getRivalMeta: () => sync?.getRival(), getTheme: () => activeTheme, getCalmView: () => save.get().settings?.calmView !== false,
      summitFound: () => save.get().summitFound || [], makePartner,
      oldSummitFlags: () => { const ts = save.get().summitPostcardAt; return ts ? `Твои флаги · ${fmtDate(ts)}` : null; } });
    else { view.reset(); view.setWorld(world, sim); }
    bot = AUTOPLAY ? createBot(world, sim, AUTOPLAY === '1' ? 'average' : AUTOPLAY) : null;
    hud.setRun(sim.state, world);
    game.runs++; snapCam = true; runCounted = false; eggRun = new Set();
  }

  const game = { runs: 0, fps: 0, frames: 0, paused: false, get mode() { return mode; }, get state() { return sim?.state; }, get world() { return world; } };
  window.__game = game; game.audio = audio;

  function openCampChoiceModal(camp) {
    if (!camp) return;
    shell.campChoice(camp, {
      onPick: (cardId) => {
        const picked = sim.chooseCampCard(cardId);
        if (picked) audio.play('unlock');
      },
      onSkip: () => {
        sim.chooseCampCard(null);
      },
      onOpenGift: () => {
        openCampGiftModal(camp, { returnTo: 'camp_choice' });
      },
    });
  }

  function closeCampGiftReturn(ret) {
    giftModalReturn = null;
    if (ret?.returnTo === 'camp_choice' && sim?.state?.pendingCamp) {
      openCampChoiceModal(sim.state.pendingCamp);
    } else if (ret?.returnTo === 'play') {
      campGiftPause = false;
    } else if (ret?.returnTo === 'results' && ret.resultsRun) {
      shell.results(ret.resultsRun);
    }
  }

  function openCampGiftModal(camp, { returnTo = 'play', resultsRun = null } = {}) {
    if (!camp?.key) return;
    if (returnTo === 'play') campGiftPause = true;
    giftModalReturn = { returnTo, resultsRun };
    const existingGift = sync?.getSentGifts?.()?.[camp.key] || null;
    shell.campGift(camp, {
      fromProfile: save.profile(),
      existingGift,
      onSend: ({ kind, note }) => {
        const ret = giftModalReturn;
        sync?.leaveCampGift(camp.key, { kind, note });
        audio.play('gift');
        hud.toast('🎁 Подарок оставлен!', `${camp.name} · партнёр найдёт его у палатки`, 2800);
        closeCampGiftReturn(ret);
      },
      onCancel: () => {
        closeCampGiftReturn(giftModalReturn);
      },
    });
  }

  function moveTitleToBand(band) {
    if (!world || !sim || mode !== 'title') return;
    const m = world.mountain;
    const validBand = band > 0 ? chosenStartBand(m) : 0;
    const targetCp = validBand > 0 ? runCps.find((c) => c.band === validBand) : null;
    const targetLane = targetCp ? targetCp.lane : 0;
    const tx = targetLane > 0 ? world.pathAt(targetLane) : 0;
    runStartLane = targetLane;
    runRivalPassed = runRivalLane <= 4 || targetLane >= runRivalLane;
    sim.state.lane = sim.state.maxLane = targetLane;
    sim.state.x = sim.state.fromX = sim.state.toX = tx;
    sim.state.fromLane = sim.state.toLane = targetLane;
    sim.state.hop = -1; sim.state.riding = null; sim.state.sliding = false; sim.state.queue = null;
    applySummitStart(targetLane);
    runTrace = [[targetLane, sim.state.x, 0]];
    hud.setRun(sim.state, world);
    snapCam = true;
  }

  const routeCard = createRouteCard();
  const eggs = createEggs({ sfx: (n) => audio.play(n) });
  const shell = createShell({
    eggs,
    onEgg: (id) => { audio.unlock(); eggs.found(id); view.egg(id); },
    wardrobe: player.wardrobe,
    onStart: (opts) => { audio.unlock(); startPlay(opts || {}); },
    onMountain: (m) => { if (m === 'k2' && !isK2Unlocked()) return; newRun({ mountain: m, ignoreUrlLane: true }); },
    onCheckpoint: (band) => { lastChosenBand[world.mountain] = band; moveTitleToBand(band); },
    onHome: () => { mode = 'title'; audio.resumeFromDeath('menu'); newRun({ ignoreUrlLane: true }); },
    k2Unlocked: () => isK2Unlocked(),
    onTheme: (t) => { applyTheme(t); },
    getMenuInfo,
    onWardrobe: (slot) => wardrobe.open(slot),
    onCampGiftFromResults: (camp, run) => openCampGiftModal(camp, { returnTo: 'results', resultsRun: run }),
    onRouteMap: (slot, run, stageOpts) => {
      const m = run.mountain || world.mountain;
      const d = save.get();
      const bestL = m === 'k2' ? (d.bestK2 || 0) : (d.best || 0);
      // the shell passes the partner it shows in the legend, so flag and chip always agree
      const p = run.partner;
      routeCard.show(slot, {
        mountain: m,
        theme: activeTheme,
        run: run.statsOnly ? null : altitudeAt(run.maxLane, m),
        best: altitudeAt(Math.max(bestL, run.maxLane || 0), m),
        rival: p ? { alt: p.alt, color: p.color || partnerColor(p.id) } : null,
        expedition: null,
      }, stageOpts);
    },
    getRival: () => sync?.getRival(),
    onSummitCert: () => saveCertificate(),
    getSyncStatus: () => sync?.status(),
    getThumb: (kind, id) => wardrobe?.getThumb(kind, id) || '',
    onProfile: (nextP) => {
      save.setProfile(nextP);
      const d = save.get();
      if (d.mountain === 'k2' && !isK2Unlocked(d)) save.set({ mountain: 'everest' }, { silent: true });
      player.setCharacter(d.character);
      player.setOutfit(outfitForChar(d));
      applyTheme(d.theme || 'alpine');
      newRun({ ignoreUrlLane: true });
      sync?.reloadProfile();
    },
    onOutfit: (o) => player.setOutfit(o),
    onCharacter: (c) => player.setCharacter(c),
    onSettings: (st) => {
      audio.setEnabled(st.sound);
      audio.setMusicEnabled(st.music !== false);
      reducedMotion = !st.motion;
      view?.rebuildAll?.();
    },
    sfx: (n) => { audio.unlock(); audio.play(n); },
  });

  sync = createSync(save, {
    qaMode: QA_MODE,
    onMerged: () => {
      const d = save.get();
      player.setCharacter(d.character);
      player.setOutfit(outfitForChar(d));
      if (d.theme && d.theme !== activeTheme) applyTheme(d.theme);
      if (mode === 'title' && sim && !sim.state.started) moveTitleToBand(chosenStartBand());
      if (shell.screen() === 'title') { shell.title(); setTimeout(() => maybeSummitWelcome(), 400); }
      else if (shell.screen() === 'settings') shell.settings();
      else if (shell.screen() === 'stats') shell.stats();
    },
    onRivalUpdate: (riv) => {
      if (shell.screen() === 'settings') shell.settings();
      else if (shell.screen() === 'stats') shell.stats();
      if (world && sim && !sim.state.started) {
        const isK2 = world.mountain === 'k2';
        runRivalLane = riv ? (isK2 ? (riv.bestK2 || 0) : (riv.best || 0)) : runRivalLane;
        runRivalPassed = runRivalLane <= 4 || runStartLane >= runRivalLane;
      }
    },
    onGiftsUpdate: (gifts) => {
      if (!world || GIFT_DEMO) return;
      const touched = world.attachPartnerGifts(gifts);
      for (const ln of touched) view?.rebuildLane?.(ln);
    },
    onGiftThanked: (list) => {
      if (!list?.length || QA_MODE) return;
      const who = save.rival() === 'arailym' ? 'Арайлым забрала' : 'Касым забрал';
      const first = list[0];
      const campLbl = GIFT_CAMP_GENITIVE[first.key] || 'лагеря';
      const sub = first.gift?.kind === 'rope' ? 'Верёвка шерпы пригодилась в пути!' : 'Горячий чай согрел на тропе!';
      hud.toast(`${who} твой подарок у ${campLbl} ♥`, sub, 3800);
      audio.play('gift');
    },
  });
  if (save.hasChosenProfile() || QA_MODE || params.get('me')) sync.syncNow({ force: true });

  const wardrobe = createWardrobe({
    renderer, assetBase: './assets/voxel/', wardrobe: player.wardrobe, isUnlocked: shell.isUnlocked,
    sfx: (n) => { audio.unlock(); audio.play(n); },
    onOutfit: (o) => player.setOutfit(o), onCharacter: (c) => player.setCharacter(c),
    onClose: () => { snapCam = true; shell.title(); }, onBag: () => shell.bag(),
    onEgg: (id) => { audio.unlock(); eggs.found(id); },
  });
  game.wardrobe = wardrobe;

  function quickRestart() {
    if (wardrobe.isOpen) return;
    if (shell.visible() && !['results', 'title'].includes(shell.screen())) return;
    clearTimeout(resultsTimer); resultsTimer = 0;
    hitStopT = 0;
    game.paused = false; hud.setPaused(false);
    audio.unlock(); audio.play('restart');
    shell.hide();
    const m = world?.mountain || (save.get().mountain === 'k2' ? 'k2' : 'everest');
    const band = chosenStartBand(m);
    lastChosenBand[m] = band;
    newRun({ mountain: m, band, ignoreUrlLane: true });
    mode = 'play';
    document.body.classList.add('playing');
  }

  function startPlay(opts = {}) {
    clearTimeout(resultsTimer); resultsTimer = 0;
    if (mode !== 'play') {
      const m = opts.mountain || world?.mountain || (save.get().mountain === 'k2' ? 'k2' : 'everest');
      const band = opts.band !== undefined ? (Number(opts.band) || 0) : chosenStartBand(m);
      lastChosenBand[m] = band;
      const targetLane = (START_LANE && mode === 'title' && opts.band === undefined)
        ? START_LANE
        : (band > 0 ? (runCps.find((c) => c.band === band)?.lane ?? 0) : 0);
      const alreadyReady = mode === 'title' && world?.mountain === m && sim?.state?.alive && !sim.state.started && sim.state.lane === targetLane && runStartLane === targetLane;
      if (!alreadyReady) newRun({ ...opts, mountain: m, band, ignoreUrlLane: mode === 'results' || band > 0 });
      sim.state.facing = 'up';
      mode = 'play';
      document.body.classList.add('playing');
      audio.resumeFromDeath(musicTierFor(sim.state.lane, world));
      if (sim.state.summitExplore && !sim.state.started && world.mountain !== 'k2') summitWelcomeBack();
      if (world.mountain === 'k2') {
        const names = [...new Set(world.overrides.map((o) => o.name))].slice(0, 2).join(', ');
        setTimeout(() => { if (mode === 'play') { audio.play('radio'); hud.radio(`K2 сегодня: ${names}. Ледоруб (Shift/E) тормозит лёд и держит ветер.`, 4200); } }, 500);
      }
    }
  }
  function endRun() {
    const s = sim.state; const d = save.get();
    const m = world.mountain;
    const isK2 = m === 'k2';
    const prevBest = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    const newBest = s.maxLane > prevBest;
    const unlockedK2Now = runJustUnlockedK2 || (!isK2 && prevBest < SOUTH_COL_LANE && s.maxLane >= SOUTH_COL_LANE);
    if (!QA_MODE) {
      const patch = { tokens: d.tokens + s.tokens, litter: d.litter + s.litter, runs: d.runs + 1 };
      if (newBest) {
        if (isK2) patch.bestK2 = s.maxLane;
        else patch.best = s.maxLane;
        // Only overwrite full-climb ghost trace from Base Camp so ghosts race fairly from lane 0
        if (runTrace.length > 3 && runStartLane === 0) patch.ghost = { ...(d.ghost || {}), [m]: runTrace };
      }
      if (!isK2 && d.mode === 'daily') {
        const k = new Date().toDateString();
        patch.bestDaily = { ...d.bestDaily, [k]: Math.max(d.bestDaily[k] || 0, s.maxLane) };
      }
      save.set(patch);
      sync?.pushMine();
      sync?.syncNow();
    }
    mode = 'results'; document.body.classList.remove('playing');
    if (s.cause !== 'summit') audio.pauseAtDeath();
    const biome = world.biomeAt(s.maxLane);
    const earned = [...runNewBadges];
    const giftCamp = [...(world.camps || [])].reverse().find((c) => s.maxLane >= c.lane) || null;
    clearTimeout(resultsTimer);
    resultsTimer = setTimeout(() => {
      shell.results({ mountain: m, biome, maxLane: s.maxLane, cause: s.cause, tokens: s.tokens, litter: s.litter, newBest, summited: s.summited, summitPlanted: s.summitPlanted, unlockedK2: unlockedK2Now, newBadges: earned, giftCamp });
      if (newBest && s.maxLane > 3) audio.play('record');
    }, s.cause === 'gate' ? 2400 : 480);
  }

  if (params.get('cp')) {
    const d = save.get();
    save.set({ best: Math.max(d.best, 230), bestK2: Math.max(d.bestK2 || 0, 220) });
  }
  newRun();
  if (SKIP_TITLE) {
    startPlay();
  } else if (!QA_MODE && !params.get('screen') && !params.get('me') && !save.hasChosenProfile()) {
    shell.chooseProfile({
      onChoose: (p) => {
        save.setProfile(p);
        const d = save.get();
        if (d.mountain === 'k2' && !isK2Unlocked(d)) save.set({ mountain: 'everest' }, { silent: true });
        player.setCharacter(d.character);
        player.setOutfit(outfitForChar(d));
        applyTheme(d.theme || 'alpine');
        newRun({ ignoreUrlLane: true });
        sync?.reloadProfile();
        shell.title();
      },
    });
  } else {
    shell.title();
    setTimeout(() => maybeSummitWelcome(params.get('summitwelcome') === '1'), 900);
  }
  // One-time welcome for anyone who summited before the summit had anything to explore
  function maybeSummitWelcome(force = false) {
    const d = save.get();
    if (!force && (QA_MODE || SKIP_TITLE || d.summitV2Seen || !hasSummited(d))) return;
    if (shell.screen() !== 'title' || summitUI.isOpen() || mode !== 'title') return;
    if (!force) {
      const patch = { summitV2Seen: true };
      if (!d.summitRuns) patch.summitRuns = d.runs || 0;
      if (!d.summitAt && !d.summitPostcardAt) patch.summitAt = Date.now();
      save.set(patch);
    }
    audio.play('summit');
    summitUI.welcome({ name: meName(), fem: meFem(), date: summitDate(save.get()), onGo: goSummit });
  }
  function goSummit() {
    const cur = save.get();
    save.set({ mountain: 'everest', startCp: { ...(cur.startCp || {}), everest: SUMMIT_BAND } });
    lastChosenBand.everest = SUMMIT_BAND;
    audio.unlock();
    shell.hide();
    startPlay({ mountain: 'everest', band: SUMMIT_BAND });
  }
  // screenshot/debug hooks for shell screens
  const scr = params.get('screen');
  if (scr === 'results') {
    mode = 'results';
    const m = world.mountain;
    shell.results({ mountain: m, biome: world.biomeAt(231), maxLane: 231, cause: m === 'k2' ? 'hit:chute_boulder' : 'hit:yak', tokens: 7, litter: 2, newBest: 231 > ((m === 'k2' ? save.get().bestK2 : save.get().best) || 0), summited: false, newBadges: m === 'k2' ? [BADGES[2], BADGES[7]] : [], giftCamp: params.get('gift') === '1' ? (world.camps || [])[1] || null : null, unlockedK2: params.get('k2new') === '1' });
  }
  if (scr === 'tent') shell.tent(params.get('cat') || 'outer');
  if (scr === 'settings') shell.settings();
  if (scr === 'stats') shell.stats();
  if (params.get('egg')) setTimeout(() => { eggs.found(params.get('egg')); view.egg(params.get('egg')); }, 600);
  if (scr === 'bag') { save.set({ tokens: Math.max(save.get().tokens, 40) }); shell.bag(); }
  if (CAMP_CARD_DEMO) {
    newRun({ mountain: 'k2', ignoreUrlLane: true });
    const c1 = world.camps[0];
    sim.state.lane = sim.state.maxLane = c1.lane;
    sim.state.x = world.pathAt(c1.lane);
    sim.state.started = true;
    hud.setRun(sim.state, world);
    mode = 'play'; document.body.classList.add('playing');
    const cards = rollCampCards(sim.state, world);
    sim.state.pendingCamp = { band: c1.band, lane: c1.lane, name: c1.name, key: c1.key, cards };
    openCampChoiceModal(sim.state.pendingCamp);
  } else if (GIFT_DEMO && !START_LANE) {
    const c1 = world.camps[0];
    sim.state.lane = sim.state.maxLane = c1.lane;
    sim.state.x = world.pathAt(c1.lane);
    sim.state.started = true;
    hud.setRun(sim.state, world);
    mode = 'play'; document.body.classList.add('playing');
  }

  createInput(canvas, (dir) => {
    audio.unlock();
    if (game.paused || campGiftPause || shell.visible() || sim?.state?.pendingCamp || summitUI.isOpen()) return;
    if (mode === 'title') { shell.hide(); startPlay({ band: chosenStartBand(world.mountain) }); }
    if (mode !== 'play') return;
    sim.input(dir);
    // Easter egg: left-right-left-right-left-right within 3 s = a little dance
    if (dir === 'left' || dir === 'right') {
      const now = performance.now(); danceLog.push([now, dir]); while (danceLog.length > 6) danceLog.shift();
      if (danceLog.length === 6 && now - danceLog[0][0] < 3000 && danceLog.every((d, i) => i === 0 || d[1] !== danceLog[i - 1][1]) && !eggRun.has('dance') && !bot) { eggRun.add('dance'); danceLog.length = 0; eggs.found('dance'); view.egg('dance'); }
    } else danceLog.length = 0;
  }, {
    onAnchor: (held) => { if (mode === 'play' && !game.paused && !campGiftPause && !shell.visible() && !sim?.state?.pendingCamp) sim.setAnchor(held); },
    onDigit: (idx) => {
      if (shell.screen() === 'camp_choice' && sim?.state?.pendingCamp?.cards?.[idx]) {
        audio.unlock();
        const card = sim.state.pendingCamp.cards[idx];
        shell.hide();
        const picked = sim.chooseCampCard(card.id);
        if (picked) audio.play('unlock');
        return true;
      }
      return false;
    },
    onMusic: nextMusic,
    onRestart: () => {
      // Safe R retry: instant on Results, after a fall, or while Paused (never discards an active live climb next to E)
      if (shell.screen() === 'camp_choice' || shell.screen() === 'camp_gift') return;
      if (mode === 'results' || (mode === 'play' && (!sim.state.alive || game.paused))) quickRestart();
    },
    onPause: (isEsc = true) => {
      if (shell.screen() === 'camp_choice') { if (isEsc) { shell.hide(); sim.chooseCampCard(null); } return; }
      if (shell.screen() === 'camp_gift') { if (isEsc) { shell.hide(); closeCampGiftReturn(giftModalReturn); } return; }
      if (mode === 'play' && !shell.visible()) togglePause();
      else if (isEsc && shell.visible() && ['bag', 'settings', 'gift', 'stats'].includes(shell.screen())) shell.title();
    },
    onConfirm: () => {
      audio.unlock();
      if (shell.screen() === 'title') { shell.hide(); startPlay({ band: chosenStartBand(world.mountain) }); }
      else if (shell.screen() === 'results') { shell.hide(); startPlay({ band: chosenStartBand(world.mountain) }); }
      else if (mode === 'play' && sim?.state?.summitWait) { sim.plantSummitFlag(); }
      else if (onSummitNow() && !summitUI.isOpen() && !game.paused) { sim.finishSummit(); }
    },
  });

  window.addEventListener('resize', () => view?.relayout(worldSpan(), lookAhead()));

  function togglePause(force) { game.paused = force ?? !game.paused; hud.setPaused(game.paused); }
  document.addEventListener('visibilitychange', () => audio.suspend(document.hidden));
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play' && sim.state.started && sim.state.alive) togglePause(true); });

  // sim events → Easter eggs + Badges + Ghost Trace + Radio Dispatches
  function checkEggsAndBadges(events) {
    if (mode !== 'play' || bot) return;
    const s = sim.state;
    const isK2 = world.mountain === 'k2';
    const hit = (id) => { if (eggRun.has(id)) return; eggRun.add(id); eggs.found(id); view.egg(id); if (id === 'dog') { audio.play('bark'); setTimeout(() => audio.play('bark'), 380); } };
    for (const e of events) {
      if (e.type === 'progress') {
        runTrace.push([e.lane, Math.round(s.x), +s.t.toFixed(2)]);
        // Mid-run Rival Overtake Fanfare (once per run, outside QA_MODE)
        if (checkRivalOvertake({ lane: e.lane, rivalLane: runRivalLane, startLane: runStartLane, alreadyPassed: runRivalPassed, qaMode: QA_MODE })) {
          runRivalPassed = true;
          const me = save.profile();
          const head = me === 'kasym' ? '🎉 Ты обошёл рекорд Арайлым!' : '🎉 Ты обошла рекорд Касыма!';
          hud.toast(head, `${fmtAlt(world.altitudeAt(e.lane))} м · теперь ты впереди!`, 3400);
          audio.play('record');
          view.celebrate?.(s.x, e.lane);
        }
        const alt = world.altitudeAt(e.lane);
        if (!isK2 && alt >= 7000) awardBadge('everest_7k');
        if (!isK2 && e.lane >= SOUTH_COL_LANE && !runJustUnlockedK2 && (save.get().best || 0) < SOUTH_COL_LANE) {
          runJustUnlockedK2 = true;
          if (!QA_MODE) save.set({ best: Math.max(save.get().best || 0, SOUTH_COL_LANE) });
          hud.toast('🏔 Открыта гора K2!', 'Южное седло пройдено — Дикая гора ждёт в меню', 3400);
          audio.play('summit');
          view.celebrate?.(s.x, e.lane);
        }
        if (isK2 && alt >= 6000) awardBadge('k2_abruzzi');
        if (isK2 && alt >= 7000) awardBadge('k2_pyramid');
        if (isK2 && alt >= 8000) awardBadge('k2_bottleneck');
        // K2 Alpine Radio alerts ahead of forks, storms, and Bottleneck
        if (isK2) {
          for (const fk of world.forks) {
            if (e.lane === fk.lane - 6 && !radioSent.has('fork' + fk.idx)) {
              radioSent.add('fork' + fk.idx); audio.play('radio');
              hud.radio('Впереди развилка! Выбирай линию слева или справа.', 3800);
            }
          }
          if (e.lane === world.o2From - 5 && !radioSent.has('bn')) {
            radioSent.add('bn'); audio.play('radio');
            hud.radio('Входим в Бутылочное горлышко: темно, включай налобник и следи за кислородом.', 4200);
          }
        }
      }
      if (e.type === 'summit') {
        if (!isK2) summitArrival();
        awardBadge(isK2 ? 'k2_summit' : 'everest_summit');
      }
      if (e.type === 'summit_plant') {
        awardBadge('summit_postcard');
        if (!QA_MODE && !(save.get().summitPostcardAt)) save.set({ summitPostcardAt: Date.now() });
        if (!isK2) {
          summitUI.hideCard();
          setTimeout(() => { if (onSummitNow()) hud.toast('✦ Исследуй вершину', 'здесь спрятано 5 секретов: толкни искорки', 3600); }, 2600);
        }
      }
      if (!isK2 && e.type === 'bump' && typeof e.prop === 'string' && e.prop.startsWith('summit_')) summitPoi(e.prop.slice(7));
      if (!isK2 && e.type === 'bump' && e.edge && s.summitExplore) hud.nearPop(e.dir === 'down' ? '🏁 вниз — кнопка «Завершить»' : '☁ дальше только небо');
      if (e.type === 'partner_gift' && !QA_MODE) {
        sync?.claimCampGift(e.key);
      }
      if (e.type === 'camp_choice') {
        audio.play('campfire');
        openCampChoiceModal(e);
      }
      if (e.type === 'camp_pick' && e.jumped) {
        snapCam = true;
      }
      if (e.type === 'avalanche_end') {
        awardBadge('avalanche_hero');
        if (isK2) { audio.play('radio'); hud.radio('Чисто ушла от лавины! +5 флажков.', 3000); }
      }
      if (e.type === 'wind_shelter') awardBadge('wind_shelter');
      if (e.type === 'axe_save') awardBadge('axe_master');
      if (e.type === 'fork_choice') awardBadge('fork_explorer');
      if (e.type === 'pickup' && e.kind === 'litter') {
        if (s.litter >= 5) awardBadge('clean_mountain');
        const dNow = save.get();
        const totalLitter = (dNow.litter || 0) + s.litter;
        if (totalLitter >= 30) awardBadge('mountain_keeper');
        const doneMs = dNow.litterMilestones || [];
        const MILESTONES = [
          { n: 10, bonus: 10, msg: 'Базовый лагерь благодарит за 10 собранного мусора! +10 флажков.' },
          { n: 25, bonus: 20, eco: true, msg: '25 мусора собрано! Базовый лагерь дарит Эко-парку в гардероб и +20 флажков.' },
          { n: 50, bonus: 40, msg: '50 мусора! Гора сияет — базовый лагерь выслал +40 флажков.' },
        ];
        for (const ms of MILESTONES) {
          if (totalLitter >= ms.n && !doneMs.includes(ms.n)) {
            const cur = save.get();
            const patch = {
              litterMilestones: [...(cur.litterMilestones || []), ms.n],
              tokens: (cur.tokens || 0) + ms.bonus,
            };
            if (ms.eco && !(cur.unlocked || []).includes('eco_parka')) {
              patch.unlocked = [...(cur.unlocked || []), 'eco_parka'];
            }
            save.set(patch);
            audio.play('radio');
            hud.radio(ms.msg, 4600);
          }
        }
      }
      if (!isK2) {
        if (e.type === 'bump' && e.dir === 'right' && s.lane === 3 && s.x === COLS) hit('dog');
        if (e.type === 'bump' && e.prop === 'snowman') hit('snowman');
        if (e.type === 'progress' && e.lane === KASYM_BEST_LANE) hit('kasym');
        if (e.type === 'bump' && e.dir === 'right' && s.x === COLS && world.getLane(s.lane).special === 'flag_6650') hit('flag6650');
        if (e.type === 'progress' && e.lane === 121) { const o = save.get().outfit || {}; const ch = save.get().character; if (['downsuit_red', 'parka_yellow'].includes(o.outer) && o.shoes === 'boots_8000' && (ch === 'arailym' || ch === 'kasym')) hit('expedition'); }
        if (e.type === 'land') { const yl = view.yetiLane(); if (yl && Math.abs(e.lane - yl) <= 1 && e.x <= -2) hit('yeti'); }
      }
    }
  }

  // sim events → newly reached camps toast (camps unlock permanently via best altitude)
  function checkCheckpoints(events) {
    if (mode !== 'play' || bot) return;
    const isK2 = world.mountain === 'k2';
    const d = save.get();
    const prevBest = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    for (const e of events) {
      if (e.type !== 'progress') continue;
      const cp = runCps.find((c) => c.lane === e.lane);
      if (!cp || runCampsNotified.has(cp.band) || prevBest >= cp.at) continue;
      runCampsNotified.add(cp.band);
      setTimeout(() => hud.toast(`Лагерь открыт · ${cp.name}`, 'теперь можно стартовать отсюда в меню', 2200), 1600);
      audio.play('unlock');
    }
  }

  // sim events → audio
  function sound(events) {
    const signMap = world.signs || SIGNS;
    for (const e of events) {
      if (e.type === 'land') audio.play(e.riding ? 'ladder' : 'step', e.ground);
      if (e.type === 'bump') audio.play(e.gate ? 'gate' : 'bump');
      if (e.type === 'pickup') audio.play({ token_flag: 'token', tea_thermos: 'tea', o2_bottle: 'oxygen', crampons: 'crampons', sherpa_rope: 'rope', ice_axe_pickup: 'crampons' }[e.kind] || 'litter');
      if (e.type === 'near_miss') audio.play('near_miss');
      if (e.type === 'starlight') audio.play('starlight', e.idx);
      if (e.type === 'golden_yak') audio.play('golden_yak');
      if (e.type === 'balcony') audio.play('flare');
      if (e.type === 'summit_plant') audio.play('summit');
      if (e.type === 'partner_gift') audio.play('gift');
      if (e.type === 'thermos_brew') audio.play('tea');
      if (e.type === 'rope') { audio.play('shield'); hitStopT = Math.max(hitStopT, 0.055); hud.toast('🪢 Шерпа вытянул!', 'верёвка удержала над пропастью', 1500); }
      if (e.type === 'axe_save') { audio.play('shield'); hitStopT = Math.max(hitStopT, 0.055); hud.toast('⛏ Самозадержание!', 'ледоруб удержал на склоне', 1500); }
      if (e.type === 'anchor_on') audio.play('anchor');
      if (e.type === 'crumble_warn') audio.play('crumble_crack');
      if (e.type === 'crumble_drop') audio.play('crumble_fall');
      if (e.type === 'wind_shelter') audio.play('shelter');
      if (e.type === 'fork_choice') audio.play('fork');
      if (e.type === 'slide') audio.play('slide');
      if (e.type === 'avalanche_warn') audio.play('serac_warn');
      if (e.type === 'avalanche_end') audio.play('unlock');
      if (e.type === 'litter_streak') audio.play('unlock');
      if (e.type === 'o2_low') audio.play('beep');
      if (e.type === 'weather' && e.phase === 'clear' && e.from) audio.play('prayer_chime');
      if (e.type === 'progress' && e.lane === world.o2From) setTimeout(() => hud.toast('Кислород', 'баллон тает — новые лежат на тропе', 2400), 1900);
      if (e.type === 'progress' && world.queueLanes.size && e.lane === Math.min(...world.queueLanes) - 1) setTimeout(() => hud.toast(world.mountain === 'k2' ? 'Траверс Бутылочного горлышка' : 'Пробка на ступени Хиллари', 'проскочи в просвет между связками', 2200), 300);
      if (e.type === 'shield') { audio.play('shield'); hitStopT = Math.max(hitStopT, 0.055); hud.toast('☕ Чай спас!', e.left > 0 ? `осталось чая: ${e.left}` : 'чай закончился — ищи термос на тропе', 1400); }
      if (e.type === 'gust') audio.play('gust');
      if (e.type === 'vulture_warn') audio.play('vulture');
      if (e.type === 'summit') audio.play('summit');
      if (e.type === 'progress' && world.getLane(e.lane).landmark) audio.play('prayer_chime');
      if (e.type === 'progress' && world.biomeAt(e.lane).from === e.lane) audio.play(world.biomeAt(e.lane).id === 'prayer_pass' ? 'prayer_chime' : 'camp');
      if (e.type === 'progress' && signMap.has(e.lane) && world.biomeAt(e.lane).from !== e.lane) { hud.toast(signMap.get(e.lane).text, '', 1600); audio.play('camp'); }
      if (e.type === 'death') {
        const c = e.cause;
        if (c === 'gate' || c === 'summit') continue;
        if (c.startsWith('hit') || c === 'serac' || c === 'avalanche' || c === 'queue') hitStopT = Math.max(hitStopT, 0.055);
        audio.play(c === 'stream' ? 'splash' : c === 'crevasse' || c === 'crumble' || c === 'swept' || c === 'wind' ? 'fall' : c === 'serac' || c === 'avalanche' ? 'avalanche' : c === 'vulture' ? 'vulture' : c === 'oxygen' ? 'gasp' : 'hit');
      }
    }
  }

  const dbg = document.getElementById('debug');
  if (DEBUG) dbg.style.display = 'block';

  let last = performance.now(), fpsT = 0, fpsN = 0, camX = 0, camZ = 0, bellT = 0, rumbleT = 0, wasCovered = false;
  const projV = new THREE.Vector3();
  function update(dt) {
    if (game.paused || campGiftPause || summitUI.isOpen()) return;
    if (hitStopT > 0) { hitStopT = Math.max(0, hitStopT - dt); return; }
    if (mode === 'play') {
      if (bot && !sim.state.pendingCamp) { const d = bot.decide(dt); if (d) sim.input(d); }
      sim.step(dt);
    } else {
      sim.state.t += dt; // keep the world moving behind menus
    }
    const events = sim.drain();
    view.onEvents(events);
    hud.onEvents(events, sim.state, world);
    sound(events);
    checkEggsAndBadges(events);
    checkCheckpoints(events);
    if (mode === 'play' && !sim.state.alive && !runCounted) { runCounted = true; if (bot) { setTimeout(() => { newRun(); }, 1200); } else endRun(); }
    player.update(dt);
    // ambient: yak bells when a yak lane is close
    bellT -= dt;
    if (bellT <= 0) { bellT = 1.2 + Math.random() * 1.5; const l = world.getLane(sim.state.lane + 1); if (l.type === 'yaks' || world.getLane(sim.state.lane).type === 'yaks') audio.play('yakbell'); }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000)); last = now;
    // Smooth frame-matched substepping: zero 60Hz micro-stutter and buttery 120Hz ProMotion on MacBook
    const p0 = performance.now();
    // summit arrival slow motion eases back to normal speed over ~1.5 s
    const gdt = dt * slowmo;
    if (slowmo < 1) slowmo = Math.min(1, slowmo + dt * 0.55);
    if (summitCamT > 0) summitCamT = Math.max(0, summitCamT - dt);
    if (panoT > 0 && !summitUI.isOpen()) { panoT = Math.max(0, panoT - dt); if (panoT === 0) view?.setPanorama(false); }
    summitUI.setExplore(onSummitNow() && !game.paused, save.get().summitFound || [], { desk: window.innerWidth >= 820 });
    const steps = gdt > MAX_SUBSTEP ? Math.ceil(gdt / MAX_SUBSTEP) : 1;
    const subDt = gdt / steps;
    for (let i = 0; i < steps; i++) update(subDt);
    const p1 = performance.now();
    if (wardrobe.isOpen) { wardrobe.frame(dt); audio.resumeFromDeath('menu'); return; }
    // Results and Stats cover the trail with their own opaque full-bleed 3D stage: skip trail/HUD/sky updates & rendering underneath
    const covered = shell.visible() && (shell.screen() === 'results' || shell.screen() === 'stats');
    if (covered !== wasCovered) {
      wasCovered = covered;
      document.body.classList.toggle('screen-covered', covered);
    }
    let p2 = p1;
    if (!covered) {
      // Dynamic fog range (wide look-ahead on MacBook; tightens during whiteouts or shortcut squall, softened by Bright Lantern)
      const wxRaw = mode === 'play' || mode === 'results' ? weatherAt(world, sim.state.lane, sim.state.t) : null;
      const squallK = sim.state.squallT > 0 ? Math.min(0.85, sim.state.squallT / 2.2) : 0;
      const brightLantern = !!sim.state.twists?.includes('bright_lantern');
      const rawK = Math.max(wxRaw ? wxRaw.k : 0, squallK);
      const wk = brightLantern ? rawK * 0.52 : rawK;
      view.setWeather(wxRaw ? { ...wxRaw, k: wk } : (wk > 0 ? { phase: 'whiteout', k: wk } : null));
      const [fNear, fFar] = fogRange();
      scene.fog.near = fNear - wk * (fNear - 13.8);
      scene.fog.far = fFar - wk * (fFar - 19.2);
      scene.fog.color.copy(fogBase).lerp(fogWhite, wk * 0.72);
      // avalanche: a continuous rumble while it rolls
      const ch = sim.state.chase;
      if (ch && ch.phase === 'run' && sim.state.alive && !game.paused && !campGiftPause) { rumbleT -= dt; if (rumbleT <= 0) { rumbleT = 0.75; audio.play('rumble', Math.max(0.2, 1 - (sim.state.lane - ch.front) / 8)); } }
      const v = view.update(game.paused || campGiftPause ? 0 : gdt, sim.state.t);
      p2 = performance.now();
      // menus: frame her cleanly above the lower title dock
      const menu = mode !== 'play' && shell.visible();
      // summit: pull back for the arrival and the binoculars, then a slightly wider view while she explores
      const onTop = !menu && world.mountain !== 'k2' && sim.state.summited;
      const zTarget = menu ? 1.15 : !onTop ? 1 : panoT > 0 ? 0.7 : summitCamT > 0 ? 0.82 : 0.92;
      zoomNow += (zTarget - zoomNow) * Math.min(1, dt * (onTop ? 1.6 : 5)); setZoom(zoomNow);
      camDz += ((onTop && panoT > 0 ? -2.6 : 0) - camDz) * Math.min(1, dt * 1.5);
      if (menu && sim.state.alive) sim.state.facing = 'down';
      const zOff = menu ? 1.1 : 0;
      if (snapCam) { camX = v.x; camZ = -v.laneF + zOff; snapCam = false; }
      camX += (v.x - camX) * Math.min(1, dt * 5);
      camZ += (-v.laneF + zOff + camDz - camZ) * Math.min(1, dt * 7);
      const sh = reducedMotion ? { x: 0, z: 0 } : v.shake;
      follow(camX + sh.x, camZ + sh.z, 1);
      camera.updateMatrixWorld();
      projV.set(v.x, 0.45, -v.laneF).project(camera);
      hud.setPlayerPos(projV.x * 0.5 + 0.5, 0.5 - projV.y * 0.5);
      renderer.render(scene, camera);
    }
    if (PERF) {
      const p3 = performance.now(); pf.upd += p1 - p0; pf.view += p2 - p1; pf.render += p3 - p2; pf.n++; pf.worst = Math.max(pf.worst, p3 - p0); pf.calls += renderer.info.render.calls; pf.tris += renderer.info.render.triangles;
      if (pf.n === 120) { const vp = view.perf; console.warn(`PERF upd ${(pf.upd / pf.n).toFixed(2)} view ${(pf.view / pf.n).toFixed(2)} render ${(pf.render / pf.n).toFixed(2)} worst ${pf.worst.toFixed(1)} calls ${(pf.calls / pf.n).toFixed(0)} tris ${(pf.tris / pf.n / 1000).toFixed(0)}k builds ${vp.builds} avgBuild ${(vp.buildMs / Math.max(1, vp.builds)).toFixed(2)} maxBuild ${vp.buildMax.toFixed(1)} geos ${renderer.info.memory.geometries} progs ${renderer.info.programs.length}`); Object.assign(pf, { upd: 0, view: 0, render: 0, n: 0, worst: 0, calls: 0, tris: 0 }); Object.assign(vp, { builds: 0, buildMs: 0, buildMax: 0 }); }
    }
    if (!covered) hud.update(sim.state, world);
    // music: menu theme in menus, trail loop lower down, «Icy Heights» higher up + dramatic altitude score layer!
    const ch = sim.state.chase;
    const climbFrac = Math.min(1, Math.max(0, sim.state.lane / world.summitLane));
    audio.setIntensity(climbFrac, {
      avalanche: !!(ch && ch.phase === 'run'),
      o2Low: !!sim.state.o2Low,
      inPlay: mode === 'play' && sim.state.alive && !game.paused && !(sim.state.summited && world.mountain !== 'k2'),
      dt,
    });
    if ((game.frames & 15) === 0) {
      if (mode === 'play') audio.music(sim.state.summited && world.mountain !== 'k2' ? 'summit' : musicTierFor(sim.state.lane, world));
      else if (mode !== 'results') audio.music('menu');
    }
    if (!covered) sky.progress(Math.min(1, sim.state.maxLane / world.summitLane));
    game.frames++; fpsT += dt; fpsN++;
    if (fpsT >= 0.5) {
      game.fps = Math.round(fpsN / fpsT); fpsT = 0; fpsN = 0;
      if (DEBUG) dbg.textContent = `${game.fps} fps · ${world.mountain} · lane ${sim.state.lane} · ${world.altitudeAt(sim.state.maxLane)} м · ${world.biomeAt(sim.state.lane).id} · calls ${renderer.info.render.calls}`;
    }
  }
  requestAnimationFrame(frame);
}

boot().catch((e) => { console.error(e); showError('Ошибка запуска: ' + e.message); });
