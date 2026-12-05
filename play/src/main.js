// «Тропа» — entry point: title → play → results loop; wires world, sim, view, input, HUD, audio, save.
import { createScene } from './scene.js';
import { createPlayer } from './player.js';
import { dailySeed } from './rng.js';
import { createWorld, altitudeAt, checkpointLanes, weatherAt, GATE_LANE, SOUTH_COL_LANE, SUMMIT_LANE, K2_SUNRISE_FROM, COLS, K2_CHAPTERS, isPlatformLane } from './world.js';
import * as THREE from '../vendor/three.module.min.js';
import { createSim, ANCHOR_CD, LEAP_CD, BRACE_CD, HOP_TIME, VAULT_TIME, SLIDE_TIME } from './sim.js';
import { createLiveSession, makeHopPacket, LIVE_NAMES, LocalLiveTransport } from './live.js';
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
import { rollCampCards, K2_STARTER_KITS, STARTER_KIT_BY_ID, DEFAULT_RUN1_KIT } from './campcards.js';
import { createEggs } from './eggs.js';
import { createWardrobe } from './wardrobe.js';
import { createRouteCard } from './routecard.js';
import { KASYM_BEST_LANE, MAP_COLORS, partnerColor, SUMMIT_NOTE, SUMMIT_NOTE_SIGN } from './personal.js';
import { createSummitUI, composePhoto, drawCertificate, downloadDataUrl, fmtDate, getSummitPois, K2_SUMMIT_POIS } from './summit.js';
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
// ?qa=1 only: every-frame accumulator read by window.__tropaQA.perf() (headless profiler; no 120-frame wait)
const QA_PERF = params.get('qa') === '1';
const qaPf = { upd: 0, view: 0, render: 0, n: 0, worst: 0, calls: 0, tris: 0 };
let viewWarmed = false, lastEvictLane = 0;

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
  const fogBase = new THREE.Color(), fogWhite = new THREE.Color('#F5F8FC'), fogTarget = new THREE.Color();
  let fogInit = false;
  let activeTheme = save.get().theme || 'alpine';
  let lastSkyKey = 'day';
  const onSky = (key) => {
    lastSkyKey = key;
    sky.set(key);
    const hor = sky.colors(key).hor;
    mood(key, hor);
    fogTarget.copy(scene.fog.color);
    if (!fogInit) { fogBase.copy(fogTarget); fogInit = true; }
    const dark = activeTheme === 'after_dark' || activeTheme === 'aurora' || key === 'night' || key === 'dusk' || key === 'k2_dusk';
    document.body.classList.toggle('night', dark);
  };
  function applyTheme(t) {
    activeTheme = t || 'alpine';
    document.body.dataset.theme = activeTheme;
    sky.setTheme(activeTheme);
    const hor = sky.colors(lastSkyKey).hor;
    setSceneTheme(activeTheme, hor);
    fogBase.copy(scene.fog.color); fogTarget.copy(fogBase);
    const dark = activeTheme === 'after_dark' || activeTheme === 'aurora' || lastSkyKey === 'night' || lastSkyKey === 'dusk' || lastSkyKey === 'k2_dusk';
    document.body.classList.toggle('night', dark);
  }
  applyTheme(activeTheme);
  onSky('day');

  const outfitForChar = (d, c = d.character || 'arailym') => d.outfitsByChar?.[c] || ((c === 'arailym' || c === 'kasym') ? d.outfit : null) || null;
  const musicTierFor = (lane, w) => {
    if (!w) return 'low';
    if (w.mountain === 'k2') {
      if (lane >= K2_SUNRISE_FROM) return 'summit';
      const b = w.biomeAt?.(lane);
      if (b?.fork && b.music) return `route_${b.music}`; // each fork route has its own theme
      const f = Math.max(0, Math.min(1, lane / (w.summitLane || 1200)));
      return f >= 0.52 ? 'high' : f >= 0.22 ? 'mid' : 'low';
    }
    const f = Math.max(0, Math.min(1, lane / (w.summitLane || 600)));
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
    onAnchor: (held) => { if (mode === 'play' && !game.paused && !campGiftPause && !sim?.state?.pendingCamp) sim?.triggerAction(held); },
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
  // Camp-picker bands: Everest = camps 1..4 + summit 5; K2 = camps 1..5 (k2_1..k2_5) + summit 6 (lane 1200).
  const SUMMIT_BAND = 5;
  const K2_SUMMIT_BAND = 6;
  const meName = () => (save.profile() === 'kasym' ? 'Касым' : 'Арайлым');
  const meFem = () => save.profile() !== 'kasym';
  const partnerName = () => (save.rival() === 'kasym' ? 'Касым' : 'Арайлым');
  const hasSummited = (d = save.get()) => (d.badges || []).includes('everest_summit') || (d.best || 0) >= SUMMIT_LANE;
  const hasSummitedK2 = (d = save.get()) => (d.badges || []).includes('k2_summit') || (d.bestK2 || 0) >= (world?.mountain === 'k2' ? world.summitLane : 1200);
  const summitedOn = (m, d = save.get()) => (m === 'k2' ? hasSummitedK2(d) : hasSummited(d));
  const summitDate = (d = save.get()) => fmtDate(d.summitAt || d.summitPostcardAt || Date.now());
  const k2SummitDate = (d = save.get()) => fmtDate(d.k2SummitAt || Date.now());
  // finished K2 runs (older saves without the counter: any K2 record means at least one run)
  const k2RunsDone = (d = save.get()) => (Number.isFinite(d.k2Runs) ? d.k2Runs : ((d.bestK2 || 0) > 0 ? 1 : 0));
  const EVEREST_POI_IDS = new Set(getSummitPois('everest').map((p) => p.id));
  const onSummitNow = () => mode === 'play' && !!sim?.state?.alive && !!sim.state.summitExplore;
  let slowmo = 1, camDz = 0, summitCamT = 0, panoT = 0;
  const panoTimers = [];
  function summitArrival() {
    const d = save.get();
    if (world.mountain === 'k2') {
      const firstK2 = !d.k2SummitAt;
      if (firstK2 && !QA_MODE) save.set({ k2SummitAt: Date.now(), k2SummitRuns: k2RunsDone(d) + 1 });
      if (!reducedMotion) slowmo = 0.2;
      summitUI.flash();
      summitCamT = 6.5;
      const runsK2 = save.get().k2SummitRuns;
      summitUI.arrive({
        kicker: 'K2 · Чогори · Дикая гора', big: '8 611<small>м</small>',
        line: `${meName()}, ты на вершине K2`,
        meta: firstK2 ? `${k2SummitDate()}${runsK2 ? ` · попытка №${runsK2}` : ''}` : 'снова на вершине · поставь флаги',
        ms: 5600,
      });
      audio.music('summit');
      return;
    }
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
    if (world.mountain === 'k2') {
      summitUI.arrive({ kicker: 'Вершина K2', big: '8 611<small>м</small>', line: `С возвращением, ${meName()}`, meta: 'рассвет над Каракорумом · найди пять искорок', ms: 3600 });
      summitCamT = 3.5;
      audio.music('summit');
      return;
    }
    summitUI.arrive({ kicker: 'Вершина Эвереста', big: '8 848<small>м</small>', line: `С возвращением, ${meName()}`, meta: 'гуляй, ищи искорки, делай фото', ms: 3600 });
    summitCamT = 3.5;
    audio.music('summit');
  }
  function saveCertificate(m = world?.mountain) {
    const d = save.get();
    const k2 = m === 'k2';
    const url = drawCertificate({
      name: meName(), fem: meFem(), date: k2 ? k2SummitDate(d) : summitDate(d), runs: k2 ? (d.k2SummitRuns || k2RunsDone(d)) : (d.summitRuns || d.runs), tokens: d.tokens, litter: d.litter,
      eggs: (d.eggs || []).length, badges: (d.badges || []).length, signer: save.profile() === 'kasym' ? 'Тропа' : 'Касым',
      mountain: k2 ? 'k2' : 'everest',
    });
    downloadDataUrl(url, k2 ? 'tropa-sertifikat-k2.png' : 'tropa-sertifikat-everest.png');
    summitUI.showShot(url);
  }
  function takePhoto() {
    if (!onSummitNow() || summitUI.isOpen()) return;
    renderer.render(scene, camera); // draw now so the canvas still holds the frame when we copy it
    const url = composePhoto(renderer.domElement, sky.colors(lastSkyKey), { title: world.mountain === 'k2' ? 'Вершина K2 · 8 611 м' : 'Вершина Эвереста · 8 848 м', sub: `${meName()} · ${fmtDate(Date.now())}` });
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
        note: SUMMIT_NOTE, sign: SUMMIT_NOTE_SIGN, onCertificate: saveCertificate,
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
    if (first && (save.get().summitFound || []).filter((f) => EVEREST_POI_IDS.has(f)).length >= EVEREST_POI_IDS.size) {
      setTimeout(() => {
        awardBadge('summit_explorer');
        save.set({ tokens: (save.get().tokens || 0) + 100 });
        hud.toast('✦ Все секреты вершины!', '+100 флажков · ты знаешь Эверест наизусть', 3600);
        audio.play('record'); view.celebrate(sim.state.x, sim.state.lane);
      }, 1400);
    }
  }
  // K2 summit plateau (lanes 1200..1208): four keepsakes you step onto (Everest's five stay bump-to-open)
  function k2SummitPoi(id) {
    const s = sim.state, d = save.get();
    const found = d.summitFound || [];
    const first = !found.includes(id);
    if (first) { save.set({ summitFound: [...found, id] }); view.summitFound(id); audio.play('egg'); }
    if (id === 'k2_axe_flags') {
      summitUI.plaque({ name: meName(), fem: meFem(), date: k2SummitDate(), mountain: 'k2' });
      audio.play('summit'); view.celebrate(s.x, s.lane);
    } else if (id === 'k2_logbook') {
      summitUI.logbook({ name: meName(), date: k2SummitDate(), runs: d.k2SummitRuns || 0, onCertificate: () => saveCertificate('k2'), mountain: 'k2' });
    } else if (id === 'k2_panorama') {
      panoT = 9; view.setPanorama(true); audio.play('radio');
      hud.radio('Рядом — Броуд-Пик, 8 051 м. Дальше на юго-восток — Гашербрумы.', 4300);
      panoTimers.push(setTimeout(() => { if (panoT > 0) hud.radio('Внизу — Конкордия: там сходятся ледники Балторо и Годвин-Остен.', 4300); }, 4400));
    } else if (id === 'k2_beacon') {
      view.celebrate(s.x, s.lane); audio.play('sunrise_break');
      hud.toast('✦ Маяк рассвета горит', 'огонь виден до самой Конкордии', 3600);
    } else if (id === 'k2_partner') {
      const pid = save.rival();
      view.summitHug(s.x, s.lane);
      hud.toast(`${partnerName()} ${pid === 'kasym' ? 'ждал' : 'ждала'} тебя на вершине K2 ♥`, 'вместе на рассвете · 8 611 м', 3800);
      audio.play('gift');
    }
    const all = K2_SUMMIT_POIS.every((p) => (save.get().summitFound || []).includes(p.id));
    if (first && all) {
      setTimeout(() => {
        awardBadge('k2_explorer');
        save.set({ tokens: (save.get().tokens || 0) + 80 });
        hud.toast('✦ Все памятные места K2!', '+80 флажков · Чогори запомнит тебя', 3600);
        audio.play('record'); view.celebrate(sim.state.x, sim.state.lane);
      }, 1400);
    }
  }
  function applySummitStart(lane) {
    const s = sim.state;
    if (lane >= world.summitLane) { sim.startOnSummit(); s.x = s.fromX = s.toX = 0; }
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
  let qaFreeze = false, qaGod = false; // ?qa=1 only (window.__tropaQA)
  const TUTORIAL_ORDER = ['leap', 'brace'];
  let tutorialActive = null;
  let autoAnchorReleaseTimer = 0;

  // ---------- «Вместе» (Climb Together, K2 only): live partner session ----------
  // Never connects on boot: the session is created and connected only when «Вместе» is switched on.
  // ?qa=1 always binds NullLiveTransport (zero network, no Firebase SDK); QA injects a synthetic partner instead.
  let live = null, togetherOn = false, liveStatus = 'off', qaPartner = null, partnerNow = null;
  window.__tropaBusy = () => mode === 'play' || togetherOn || vsOn; // index.html waits with an update reload while this is true
  // «Токсичные отношения»: online race on Everest's 7–8 km sprint (Camp III → South Col). Same core, no saving each
  // other: the first to fall gives the rival a point, reaching the South Col wins the match outright, first to 5 wins.
  let vsOn = false, vsRound = null, vsMatch = { me: 0, them: 0, round: 0 }, vsSeedNow = null, vsEl = null, vsPillEl = null, vsTimer = 0;
  const VS_FROM = 313, VS_FINISH = SOUTH_COL_LANE, VS_TARGET = 5;
  const liveOn = () => (togetherOn && world?.mountain === 'k2') || (vsOn && world?.mountain === 'everest');
  let lastHopSig = '', lastPlaced = null, lastSpiritSend = 0, lastSpiritPos = null, outfitDirty = true;
  // shared runs: lobby (both press Start) → host proposes seed + start moment → countdown → tgRun (one life on two)
  let tgSeed = null, lobby = null, tgRun = null, lastRoomKey = '', lastResRun = null, partnerHold = false, tgRate = 1, lastClkAt = 0;
  let lobbyEl = null, holdEl = null, lobbyHtml = '';
  const tgOnce = new Set();
  const PARTNER_ACC = { kasym: 'Касыма', arailym: 'Арайлым' };   // коснись / подхвати кого
  const PARTNER_INS = { kasym: 'Касымом', arailym: 'Арайлым' };  // с кем
  const PARTNER_DAT = { kasym: 'Касыму', arailym: 'Арайлым' };    // кому
  const partnerFem = () => save.rival() !== 'kasym';
  const togetherSeed = () => tgSeed || live?.getRoomSeed?.() || `k2-together-${new Date().toISOString().slice(0, 10)}`;
  const togetherActive = () => togetherOn && world?.mountain === 'k2';
  const liveUp = () => liveOn() && !!live?.isConnected?.();
  function ensureLive() {
    if (live && live.playerId === save.profile()) return live;
    if (live) { try { live.disconnect(); } catch { /* ignore */ } }
    live = createLiveSession({
      playerId: save.profile(), qaMode: QA_MODE,
      transport: params.get('live') === 'local' ? new LocalLiveTransport() : null, // dev: two tabs, no database
      onPartnerChirp: onPartnerChirp,
      onRoomChange: (r) => onTogetherRoom(r),
      onStatusChange: (st) => {
        liveStatus = st;
        if (st === 'waiting' || st === 'live' || st === 'syncing') lastPlaced = null; // (re)announce where I stand
        shell.setTogether?.(togetherInfo());
      },
    });
    liveStatus = live.getStatus();
    return live;
  }
  function vsInfo() {
    const name = LIVE_NAMES[save.rival()] || 'соперник';
    if (!vsOn) return { on: false, label: 'Соло', tone: 'solo' };
    if ((liveStatus === 'live' || liveStatus === 'syncing')) return { on: true, label: `😈 ${name} в сети`, tone: 'live' };
    if (liveStatus === 'offline' || liveStatus === 'stale' || liveStatus === 'reconnecting') return { on: true, label: 'Офлайн', tone: 'off' };
    return { on: true, label: `Ждём ${name}…`, tone: 'wait' };
  }
  function togetherInfo() {
    if (world?.mountain === 'everest') return vsInfo();
    const name = LIVE_NAMES[save.rival()] || 'напарник';
    if (!togetherOn) return { on: false, label: 'Соло', tone: 'solo' };
    if (qaPartner || ((liveStatus === 'live' || liveStatus === 'syncing') && partnerNow?.connected)) return { on: true, label: `♥ ${name} в сети`, tone: 'live' };
    if (liveStatus === 'live' || liveStatus === 'syncing') return { on: true, label: `♥ ${name} в сети`, tone: 'live' };
    if (liveStatus === 'offline' || liveStatus === 'stale' || liveStatus === 'reconnecting') return { on: true, label: 'Офлайн', tone: 'off' };
    return { on: true, label: 'Ждём напарника…', tone: 'wait' };
  }
  async function setTogether(on) {
    on = !!on;
    if (on === togetherOn) return;
    if (on && vsOn) setVersus(false);
    togetherOn = on;
    if (on) {
      const s = ensureLive();
      // Арайлым hosts the room; both sides use the same daily K2 seed, so chunks, ladders and forks match
      s.connect({ mountain: 'k2', seed: togetherSeed(), isHost: save.profile() === 'arailym' }).then(() => {
        outfitDirty = true; lastPlaced = null;
        if (mode === 'title' && world?.mountain === 'k2' && !sim.state.started && runSeed !== togetherSeed()) { newRun({ mountain: 'k2', ignoreUrlLane: true }); moveTitleToBand(chosenStartBand('k2')); }
        shell.setTogether?.(togetherInfo());
      });
    } else {
      closeLobby();
      tgRun = null; partnerHold = false; tgSeed = null;
      live?.disconnect();
      qaPartner = null; partnerNow = null;
      sim?.setPartner?.(null); view?.setPartner?.(null);
    }
    // the title's K2 world switches between the shared «Вместе» seed and a fresh solo one
    if (mode === 'title' && world?.mountain === 'k2' && sim && !sim.state.started) { newRun({ mountain: 'k2', ignoreUrlLane: true }); moveTitleToBand(chosenStartBand('k2')); }
    shell.setTogether?.(togetherInfo());
  }
  function liveResetRun() { lastHopSig = ''; lastPlaced = null; lastSpiritSend = 0; }
  function liveModeNow() {
    const s = sim?.state;
    if (mode !== 'play' || !s) return mode === 'results' ? 'paused' : 'title';
    if (s.reviveSpirit?.active) return 'spirit';
    if (game.paused || campGiftPause || kitPick || tutorialActive || !s.alive) return 'paused';
    if (s.pendingCamp) return 'camp';
    if (s.summited) return 'summit';
    return 'climbing';
  }
  function sendPlacement(spirit = false) {
    const s = sim.state;
    const from = spirit && lastSpiritPos ? lastSpiritPos : { lane: s.lane, x: s.x };
    const here = { ...s, fromLane: from.lane, toLane: s.lane, fromX: from.x, toX: s.x };
    live.sendHop(makeHopPacket(world, here, { laneT: sim.laneT, dur: spirit ? 0.15 : 0.05, mode: spirit ? 'spirit' : liveModeNow(), spirit }));
    lastSpiritPos = spirit ? { lane: s.lane, x: s.x } : null;
    lastPlaced = `${s.lane}|${Math.round(s.x * 100)}`;
    lastHopSig = ''; // a teleport (piton / rope / axe save) followed by the same hop as before must still be sent
  }
  // after each sim substep: every new hop arc (walk, vault, hook, slide cell, gust push) → one compact packet;
  // teleports (rope, piton, touch-revive, camp shortcut) → a zero-length placement hop
  function liveTrack() {
    if (!liveUp()) return;
    const s = sim.state;
    if (s.hop >= 0) {
      const sig = `${s.fromLane}|${s.fromX}|${s.toLane}|${s.toX}`;
      if (sig !== lastHopSig) {
        lastHopSig = sig;
        const dur = s.sliding ? SLIDE_TIME : s.vaulting ? VAULT_TIME : HOP_TIME;
        live.sendHop(makeHopPacket(world, s, { laneT: sim.laneT, dur, mode: liveModeNow(), axe: s.anchorAction || null }));
        lastPlaced = `${s.toLane}|${Math.round(s.toX * 100)}`;
      }
      return;
    }
    if (s.reviveSpirit?.active) {
      const t = performance.now();
      if (t - lastSpiritSend > 150) { lastSpiritSend = t; sendPlacement(true); }
      return;
    }
    if (s.riding) return; // the ladder frame carries me; no packets while riding
    if (lastPlaced !== `${s.lane}|${Math.round(s.x * 100)}`) sendPlacement(false);
  }
  // once per frame: clock/heartbeat, my mode & outfit, then the partner snapshot for sim, view and HUD
  function liveFrame() {
    if (!liveOn()) {
      if (partnerNow) { partnerNow = null; sim?.setPartner?.(null); view?.setPartner?.(null); }
      if (live?.isConnected?.()) live.sendState({ mode: 'title', spirit: false });
      live?.tick(performance.now());
      return null;
    }
    const t = performance.now();
    if (live) {
      live.tick(t);
      if (live.isConnected()) {
        const s = sim.state;
        const patch = { mode: liveModeNow(), spirit: !!s.reviveSpirit?.active, brace: mode === 'play' && s.alive && s.anchor > 0 ? true : null };
        if (outfitDirty) { patch.outfit = outfitForChar(save.get()) || { character: save.get().character }; outfitDirty = false; }
        // my sim clock, so the guest can keep both mountains (wind, ladders, avalanches) on one timeline
        if (tgRun && !tgRun.ended && mode === 'play' && s.alive && t - lastClkAt > 2000) {
          lastClkAt = t; patch.clk = { t: Math.round(s.t * 1000), at: Math.round(live.clock.now(t)) };
        }
        // shared rope stack: my share, and how many of the partner's ropes I've used this run
        const inTg = !!tgRun && !tgRun.ended && mode === 'play';
        patch.rope = inTg ? (s.rope || 0) : null;
        patch.took = inTg && s.ropeBorrowed ? { run: tgRun.id, n: s.ropeBorrowed } : null;
        live.sendState(patch);
      }
    }
    const p = qaPartner || (live ? live.samplePartner(world, t, sim.laneT) : null);
    const show = p && p.connected && p.placed ? p : null;
    if (!!show !== !!partnerNow) { partnerNow = show; shell.setTogether?.(togetherInfo()); }
    partnerNow = show;
    sim.setPartner(vsOn ? null : show); // a rival is only a ghost: no revive, rope, shelter or shared death
    view.setPartner(show);
    if (vsOn) vsTick(t); else tgTick(t);
    lobbyTick(t);
    tgRate = tgClockRate(t);
    return show;
  }

  // ---------- shared run: one life on two ----------
  const pName = () => LIVE_NAMES[save.rival()] || 'напарник';
  const verb = (m, f) => (partnerFem() ? f : m);
  function sharedEnd(cause, title, sub) {
    if (!sim?.state?.alive) return;
    tgRun.endCause = cause;
    tutorialActive = null; hud.hideTutorial?.(); summitUI.close(); summitUI.hideCard?.();
    if (shell.visible()) shell.hide();
    game.paused = false; hud.setPaused(false); campGiftPause = false; kitPick = false; partnerHold = false;
    sim.forceDie(cause);
    hud.toast(title, sub, 3200);
  }
  function tgTick(t) {
    partnerHold = false;
    if (!tgRun || tgRun.ended || mode !== 'play' || !sim.state.alive || !live) return;
    const name = pName();
    const lost = () => sharedEnd('partner_lost', `📡 ${name} ${verb('пропал', 'пропала')} со связи`, 'в связке идут только вдвоём — забег окончен');
    if (liveStatus === 'offline' || !live.isConnected()) return sharedEnd('partner_lost', '📡 Связь потеряна', 'в связке идут только вдвоём — забег окончен');
    if (liveStatus === 'reconnecting') { tgRun.recoAt ??= t; if (t - tgRun.recoAt > 3000) return sharedEnd('partner_lost', '📡 Связь потеряна', 'в связке идут только вдвоём — забег окончен'); }
    else tgRun.recoAt = null;
    const p = live.getPartnerNode();
    if (p?.end && p.end.run === tgRun.id) {
      if (p.end.cause === 'summit') {
        if (!tgRun.partnerSummit) { tgRun.partnerSummit = true; hud.toast(`🏔 ${name} на вершине!`, `ждёт тебя наверху — дойди за ${partnerFem() ? 'ней' : 'ним'}`, 3400); }
        return;
      }
      tgRun.partnerMax = p.end.maxLane;
      return sharedEnd('partner', `💔 ${name} ${verb('сорвался', 'сорвалась')}`, 'одна жизнь на двоих — падаете вместе');
    }
    if (tgRun.partnerSummit) return;
    const inRun = !!p && p.run === tgRun.id && p.mode !== 'title';
    if (inRun) tgRun.seen = true;
    else if (tgRun.seen || t - tgRun.startedAt > 8000) return lost();
    if (inRun && live.partnerStale(t)) return lost();
    // shared pause: when one of you stops (pause, camp cards, kit, tutorial), the whole mountain waits
    partnerHold = inRun && (p.mode === 'paused' || p.mode === 'camp');
    if (inRun && p.forks && typeof p.forks === 'object') for (const [k, side] of Object.entries(p.forks)) applyPartnerFork(Number(k), side);
    // the partner was caught by one of my ropes: my share of the team stack drops
    if (inRun && p.took && p.took.run === tgRun.id && p.took.n > tgRun.tookSeen) {
      const d = p.took.n - tgRun.tookSeen; tgRun.tookSeen = p.took.n;
      sim.state.rope = Math.max(0, (sim.state.rope || 0) - d);
      audio.play('rope');
      hud.toast(`🪢 ${name} на твоей верёвке`, 'общая связка удержала · у тебя −1 верёвка', 2000);
    }
    // partner reached a camp ahead of me
    const pl = partnerNow?.laneInt;
    if (pl != null) {
      for (const c of world.camps || []) {
        if (pl < c.lane || tgRun.camps.has(c.lane)) continue;
        tgRun.camps.add(c.lane);
        if (sim.state.maxLane < c.lane) hud.toast(`⛺ ${name} ${verb('дошёл', 'дошла')}: ${c.name}`, 'догоняй — у общего костра +1 верёвка', 2400);
      }
    }
  }
  // guest only: nudge my sim speed (≤ ±4 %) so my mountain clock tracks the host's
  function tgClockRate(t) {
    if (!tgRun || tgRun.ended || !live || live.isHost() || mode !== 'play' || !live.clock.locked) return 1;
    const p = live.getPartnerNode(), c = p?.clk;
    if (!c || p.run !== tgRun.id || (p.mode !== 'climbing' && p.mode !== 'spirit')) return 1;
    const err = c.t / 1000 + (live.clock.now(t) - c.at) / 1000 - sim.state.t;
    if (!Number.isFinite(err) || Math.abs(err) > 4 || Math.abs(err) < 0.03) return 1;
    return 1 + Math.max(-0.04, Math.min(0.04, err * 0.25));
  }

  // ---------- K2 route forks: transition card, colour grade, team route ----------
  let routeCardEl = null, routeGradeEl = null, routeLookKey = '', myForks = {};
  const ROUTE_PERK = { tea: 'верёвка шерпы с собой', rope_flow: 'верёвка и Поток с первого шага', axe_rope: 'верёвка и Поток с первого шага', flow: 'Поток с первого шага', o2: 'кислород 100%' };
  function forkTransition(e) {
    const b = e.branch;
    if (!b || world?.mountain !== 'k2') return;
    if (!reducedMotion) slowmo = Math.min(slowmo, 0.35);
    if (!routeCardEl) {
      routeCardEl = document.createElement('div');
      routeCardEl.className = 'route-card';
      routeCardEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(routeCardEl);
    }
    const tint = b.tint || (e.side === 'left' ? '#5FB2EC' : '#E9965A');
    const sub = [ROUTE_PERK[b.entryPerk], b.flagBonus > 1 ? `флажки ×${b.flagBonus}` : ''].filter(Boolean).join(' · ');
    const kick = e.followed && tgRun ? `путь ${verb('выбрал', 'выбрала')} ${pName()}` : (e.side === 'left' ? '← налево' : 'направо →');
    routeCardEl.style.setProperty('--tint', tint);
    routeCardEl.innerHTML = `<div class="rc-wipe"></div><div class="rc-text"><small>${kick}</small><b>${b.name}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
    routeCardEl.classList.remove('on'); void routeCardEl.offsetWidth; routeCardEl.classList.add('on');
    clearTimeout(routeCardEl._t);
    routeCardEl._t = setTimeout(() => routeCardEl.classList.remove('on'), 2700);
    setRouteLook(world.biomeAt(Math.round(sim.state.lane) + 1));
    audio.music(musicTierFor(Math.round(sim.state.lane) + 1, world));
    // «Вместе»: my pick becomes the team's route
    if (tgRun && !tgRun.ended && !e.followed && live?.isConnected?.()) {
      myForks = { ...myForks, [e.fork]: e.side };
      live.sendState({ forks: myForks });
    }
  }
  function setRouteLook(b) {
    const key = b?.fork && b.tint ? `${b.id}|${b.tint}` : '';
    if (key === routeLookKey) return;
    routeLookKey = key;
    if (!routeGradeEl) {
      routeGradeEl = document.createElement('div');
      routeGradeEl.id = 'route-grade';
      routeGradeEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(routeGradeEl);
    }
    if (key) { routeGradeEl.style.setProperty('--tint', b.tint); document.body.dataset.route = b.music || 'route'; }
    else delete document.body.dataset.route;
    routeGradeEl.classList.toggle('on', !!key);
  }
  // partner picked a route: my mountain takes the same one (host's pick wins a tie)
  function applyPartnerFork(idx, side) {
    const fk = world?.forks?.[idx];
    if (!fk || (side !== 'left' && side !== 'right') || fk.chosen === side) return;
    if (fk.chosen && live.isHost()) return;
    const switched = !!fk.chosen;
    fk.chosen = null;
    const branch = world.chooseFork(idx, side);
    if (!branch) return;
    view.rebuildAbove(fk.lane + 1);
    myForks = { ...myForks, [idx]: side };
    hud.toast(`🧭 ${pName()} ${verb('выбрал', 'выбрала')}: ${branch.name}`, switched ? 'идём одним путём — маршрут перестроен' : 'путь у связки общий — догоняй', 2600);
  }

  // ---------- lobby: «Вместе» never starts alone ----------
  function togetherGate(opts = {}, from = 'title') {
    if (opts._tg || opts._vs || QA_MODE || bot) return false;
    const m = opts.mountain || world?.mountain;
    if (vsOn && m === 'everest') { openLobby({ vs: true }, from); return true; }
    if (!togetherOn || m !== 'k2') return false;
    openLobby(opts, from);
    return true;
  }
  function openLobby(opts = {}, from = 'title') {
    const band = Number(opts.band ?? chosenStartBand('k2')) || 0;
    if (!lobby) lobby = { band, from, readySent: false, proposed: false, count: null, vs: !!opts.vs };
    if (lobby.vs) { clearTimeout(vsTimer); vsEl?.classList.remove('on'); }
    clearTimeout(resultsTimer); resultsTimer = 0;
    if (shell.visible()) shell.hide();
    if (!lobbyEl) {
      lobbyEl = document.createElement('div');
      lobbyEl.className = 'tg-lobby';
      lobbyEl.setAttribute('role', 'dialog');
      lobbyEl.setAttribute('aria-label', 'Вместе: старт связки');
      lobbyEl.addEventListener('click', (e) => { if (e.target.closest('[data-a="tg-cancel"]')) { audio.play('ui'); cancelLobby(); } });
      document.body.appendChild(lobbyEl);
    }
    lobbyHtml = '';
    lobbyEl.classList.add('on');
    lobbyTick(performance.now());
  }
  function closeLobby() {
    if (lobby && live?.isConnected?.()) live.sendState({ ready: null });
    lobby = null; lobbyHtml = '';
    lobbyEl?.classList.remove('on');
  }
  function cancelLobby() {
    if (!lobby || lobby.count) return; // the countdown is a promise to your partner
    const from = lobby.from;
    if (lobby.vs) { closeLobby(); if (from === 'title') shell.title(); else vsExit(); return; }
    closeLobby();
    if (from === 'results' && lastResRun) shell.results(lastResRun); else shell.title();
  }
  function onTogetherRoom(r) {
    if (!r || r.seed == null || !Number.isFinite(r.startAt) || !Number.isFinite(r.runId) || !live) return;
    const key = `${r.runId}|${r.seed}`;
    if (key === lastRoomKey) return;
    lastRoomKey = key;
    if (!lobby || !lobby.readySent || lobby.count) return;
    if (String(r.seed).startsWith('vs-') !== !!lobby.vs) return; // a room for the other mode
    const left = r.startAt - live.clock.now();
    if (left < -800 || left > 10000) return; // an old room left over from an earlier session
    lobby.count = { runId: r.runId, seed: String(r.seed), band: Number(r.band) || 0, startAt: r.startAt };
    audio.play('ui');
  }
  function lobbyTick(t) {
    if (!lobby) return;
    if (!liveOn() || !live) { closeLobby(); return; }
    const p = live.getPartnerNode();
    const online = !!p && (liveStatus === 'live' || liveStatus === 'syncing') && !live.partnerStale(t);
    const synced = liveStatus === 'live' && (live.isHost() || live.clock.locked);
    if (synced && !lobby.readySent) lobby.readySent = live.sendState({ ready: { band: lobby.band, at: Date.now(), ...(lobby.vs ? { vs: 1 } : {}) } });
    const pReady = online && !!p.ready && !!p.ready.vs === !!lobby.vs && (p.mode === 'title' || p.mode === 'paused');
    if (!pReady && !lobby.count) lobby.proposed = false;
    if (live.isHost() && lobby.readySent && pReady && !lobby.proposed && !lobby.count) {
      lobby.proposed = true;
      const runId = (Number(live.getRoom()?.runId) || 0) + 1;
      const rnd = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
      const seed = lobby.vs ? `vs-${vsMatch.me}-${vsMatch.them}-${rnd}` : `k2-tg-${rnd}`; // vs: host's score rides along
      live.proposeRun({ runId, seed, band: Math.min(lobby.band, Number(p.ready.band) || 0), startAt: live.clock.now(t) + 3200 });
    }
    let left = null;
    if (lobby.count) {
      left = lobby.count.startAt - live.clock.now(t);
      if (!pReady && left > 400) { lobby.count = null; lobby.proposed = false; left = null; } // partner backed out
      else if (left <= 0) { if (lobby.vs) goVersus(); else goTogether(); return; }
    }
    renderLobby({ online, pReady, synced, left });
  }
  function renderLobby({ online, pReady, synced, left }) {
    const me = save.profile(), them = save.rival();
    const color = { arailym: '#E87A9E', kasym: '#5B8FD0' };
    const fem = (id) => id === 'arailym';
    const meOff = liveStatus === 'offline' || liveStatus === 'off';
    const who = (id, st, word) => `<div class="tl-who ${st}"><span class="tl-av" style="--c:${color[id] || '#999'}">${(LIVE_NAMES[id] || '?')[0]}<i aria-hidden="true">✓</i></span><b>${LIVE_NAMES[id] || id}</b><small>${word}</small></div>`;
    const meSt = meOff ? 'off' : synced ? 'ok' : 'wait';
    const themSt = !online ? 'off' : pReady ? 'ok' : 'wait';
    const meWord = meOff ? 'нет связи' : synced ? (fem(me) ? 'готова' : 'готов') : 'связь…';
    const themWord = !online ? 'не в сети' : pReady ? (fem(them) ? 'готова' : 'готов') : 'в сети';
    const counting = left != null;
    const taut = counting || (meSt === 'ok' && themSt === 'ok');
    const vs = !!lobby?.vs;
    const line = counting ? (vs ? `😈 Раунд ${vsMatch.round + 1} · ${vsMatch.me} : ${vsMatch.them} · до ${VS_TARGET}` : 'Одна жизнь на двоих')
      : meOff ? 'Нет связи с горой'
        : !online ? `Ждём ${PARTNER_ACC[them] || 'напарника'} ${vs ? 'в «Токсичных отношениях»' : 'во «Вместе»'}`
          : !pReady ? `Ждём, когда ${pName()} ${fem(them) ? 'нажмёт' : 'нажмёт'} «Старт»` : 'Связываемся…';
    const num = counting ? `<span class="tl-num">${left > 0 ? Math.ceil(left / 1000) : '↑'}</span>` : '';
    const html = `<div class="tl-card${taut ? ' taut' : ''}${counting ? ' counting' : ''}">
      ${counting ? '' : '<button type="button" class="tl-x" data-a="tg-cancel" aria-label="Отмена" title="Отмена (Esc)">×</button>'}
      <div class="tl-team">
        ${who(me, meSt, meWord)}
        <div class="tl-rope" aria-hidden="true"><svg viewBox="0 0 120 36" preserveAspectRatio="none"><path class="slack" d="M2 12 Q60 34 118 12"/><path class="tight" d="M2 12 L118 12"/></svg>${num}</div>
        ${who(them, themSt, themWord)}
      </div>
      <p class="tl-line">${line}</p>
    </div>`;
    if (html !== lobbyHtml) { lobbyHtml = html; lobbyEl.innerHTML = html; }
  }
  function goTogether() {
    const c = lobby.count;
    lobby = null; lobbyHtml = '';
    lobbyEl?.classList.remove('on');
    tgSeed = c.seed;
    myForks = {};
    live.sendState({ ready: null, run: c.runId, end: null, forks: null });
    startPlay({ mountain: 'k2', band: c.band, _tg: true, _fresh: true });
    tgRun = {
      id: c.runId, startedAt: performance.now(), seen: false, ended: false, partnerSummit: false, recoAt: null, partnerMax: null, tookSeen: 0,
      camps: new Set((world.camps || []).filter((k) => k.lane <= runStartLane + 2).map((k) => k.lane)),
    };
    lastClkAt = 0;
    hud.toast('🪢 Связка в пути', 'одна жизнь на двоих · держитесь рядом', 2000);
  }
  // ---------- «Токсичные отношения»: race to the South Col, first to 5 ----------
  const myName = () => LIVE_NAMES[save.profile()] || 'Ты';
  const myFem = () => save.profile() === 'arailym';
  function setVersus(on) {
    on = !!on;
    if (on === vsOn) return;
    if (on && togetherOn) setTogether(false);
    vsOn = on;
    clearTimeout(vsTimer);
    vsRound = null; vsMatch = { me: 0, them: 0, round: 0 }; vsSeedNow = null;
    vsEl?.classList.remove('on'); vsPillEl?.classList.remove('on');
    if (on) {
      const s = ensureLive();
      s.connect({ mountain: 'k2', seed: togetherSeed(), isHost: save.profile() === 'arailym' }).then(() => {
        outfitDirty = true; lastPlaced = null;
        shell.setTogether?.(togetherInfo());
      });
    } else {
      closeLobby();
      live?.disconnect();
      qaPartner = null; partnerNow = null;
      sim?.setPartner?.(null); view?.setPartner?.(null);
    }
    shell.setTogether?.(togetherInfo());
  }
  if (params.get('live') === 'local') { // dev hook for the two-tab test (never on the real database)
    window.__tropaLive = {
      st: () => ({ mode, lane: sim?.state?.lane, alive: sim?.state?.alive, mtn: world?.mountain, live: liveStatus, vs: { ...vsMatch }, round: vsRound && { id: vsRound.id, mine: vsRound.mine?.cause || null, theirs: vsRound.theirs?.cause || null, resolved: vsRound.resolved }, partner: !!partnerNow, lobby: !!lobby }),
      fall: () => sim?.forceDie('fall'),
      finish: () => { if (sim) sim.state.maxLane = VS_FINISH; },
    };
  }
  function vsStartBand() {
    const cp = runCps.find((c) => c.at === VS_FROM) || runCps.find((c) => Math.abs(c.lane - VS_FROM) <= 6);
    return cp ? cp.band : 3;
  }
  function goVersus() {
    const c = lobby.count;
    lobby = null; lobbyHtml = '';
    lobbyEl?.classList.remove('on');
    vsSeedNow = c.seed;
    // the host's score rides in the seed, so both boards always agree
    const m = /^vs-(\d+)-(\d+)-/.exec(c.seed);
    if (m) { const h = Number(m[1]), g = Number(m[2]); vsMatch.me = live.isHost() ? h : g; vsMatch.them = live.isHost() ? g : h; }
    vsMatch.over = false;
    vsMatch.round++;
    live.sendState({ ready: null, run: c.runId, end: null });
    if (world?.mountain !== 'everest') newRun({ mountain: 'everest', ignoreUrlLane: true });
    const band = vsStartBand();
    startPlay({ mountain: 'everest', band, _vs: true, _fresh: true });
    vsRound = { id: c.runId, startAt: c.startAt, startedAt: performance.now(), mine: null, theirs: null, seen: false, resolved: false };
    vsEl?.classList.remove('on');
    vsPill();
    hud.toast(`😈 Раунд ${vsMatch.round}`, `до Южного седла · ${myName()} ${vsMatch.me} : ${vsMatch.them} ${pName()}`, 1800);
  }
  function vsPill() {
    if (!vsPillEl) { vsPillEl = document.createElement('div'); vsPillEl.className = 'vs-pill'; document.body.appendChild(vsPillEl); }
    vsPillEl.innerHTML = `<b>${myName()}</b><span>${vsMatch.me} : ${vsMatch.them}</span><b>${pName()}</b><small>до ${VS_TARGET}</small>`;
    vsPillEl.classList.toggle('on', vsOn && !!vsRound);
  }
  function vsMyEnd(cause) {
    if (!vsRound || vsRound.mine) return;
    const ms = Math.round(live.clock.now() - vsRound.startAt);
    vsRound.mine = { cause, t: ms, at: performance.now() };
    live.sendState({ end: { run: vsRound.id, cause, t: ms, maxLane: sim.state.maxLane } });
    if (sim.state.alive) { // won the round (or reached the col): freeze where I stand
      mode = 'results'; document.body.classList.remove('playing');
      game.paused = false; hud.setPaused(false);
      if (shell.visible()) shell.hide();
      audio.play(cause === 'finish' ? 'summit' : 'token');
    }
  }
  function vsTick(t) {
    if (!vsRound || vsRound.resolved || !live) return;
    const p = live.getPartnerNode();
    const s = sim.state;
    if (!vsRound.mine && mode === 'play' && s.alive && s.maxLane >= VS_FINISH) vsMyEnd('finish');
    if (!vsRound.theirs && p?.end && p.end.run === vsRound.id) {
      vsRound.theirs = { cause: p.end.cause, t: Number(p.end.t) || 0 };
      if (!vsRound.mine && s.alive) vsMyEnd('win');
    }
    const inRun = !!p && p.run === vsRound.id && p.mode !== 'title';
    if (inRun) vsRound.seen = true;
    if (!vsRound.theirs && ((!inRun && (vsRound.seen || t - vsRound.startedAt > 8000)) || (inRun && live.partnerStale(t)) || liveStatus === 'offline')) {
      vsRound.theirs = { cause: 'gone', t: 1e12 };
      if (!vsRound.mine && s.alive) vsMyEnd('win');
    }
    if (vsRound.mine && (vsRound.theirs || performance.now() - vsRound.mine.at > 6000)) vsResolve();
  }
  // both sides run the same rule on the same two ends, so they agree without a referee
  function vsResolve() {
    const a = vsRound.mine, b = vsRound.theirs;
    vsRound.resolved = true;
    const fin = (e) => e?.cause === 'finish';
    const dead = (e) => !!e && e.cause !== 'win' && e.cause !== 'finish' && e.cause !== 'gone';
    let pt = null, champ = null, head = '';
    if (fin(a) && (!fin(b) || a.t <= b.t)) { champ = 'me'; head = `🏁 ${myName()} ${myFem() ? 'дошла' : 'дошёл'} до Южного седла!`; }
    else if (fin(b)) { champ = 'them'; head = `🏁 ${pName()} ${verb('дошёл', 'дошла')} до Южного седла!`; }
    else if (b?.cause === 'gone') { pt = 'me'; head = `📡 ${pName()} ${verb('пропал', 'пропала')} — очко тебе`; }
    else if (dead(a) && dead(b)) pt = (a.t < b.t || (a.t === b.t && !live.isHost())) ? 'them' : 'me';
    else if (dead(a)) pt = 'them';
    else if (dead(b)) pt = 'me';
    else pt = 'them'; // my end with no word from the rival: my fall stands
    if (pt) vsMatch[pt]++;
    if (!head) head = pt === 'me'
      ? `💀 ${pName()} ${verb('сорвался', 'сорвалась')} — очко тебе`
      : `💀 ${myFem() ? 'Ты сорвалась' : 'Ты сорвался'} — очко ${PARTNER_DAT[save.rival()] || 'сопернику'}`;
    if (!champ && vsMatch.me >= VS_TARGET) champ = 'me';
    if (!champ && vsMatch.them >= VS_TARGET) champ = 'them';
    vsMatch.over = !!champ;
    vsPill();
    vsBoard(head, champ);
    audio.play(champ === 'me' || (!champ && pt === 'me') ? 'summit' : 'ui');
    if (!champ) vsTimer = setTimeout(() => { if (vsOn && mode !== 'play') openLobby({ vs: true }, 'results'); }, 2600);
  }
  function vsBoard(head, champ) {
    if (!vsEl) {
      vsEl = document.createElement('div'); vsEl.className = 'vs-board'; vsEl.setAttribute('role', 'dialog');
      vsEl.addEventListener('click', (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'vs-again') { audio.play('ui'); vsRematch(); }
        if (a === 'vs-exit') { audio.play('ui'); vsExit(); }
      });
      document.body.appendChild(vsEl);
    }
    const winName = champ === 'me' ? myName() : pName();
    const winFem = champ === 'me' ? myFem() : partnerFem();
    vsEl.innerHTML = `<div class="vs-card${champ ? ' final' : ''}">
      <p class="vs-head">${head}</p>
      <div class="vs-score"><b>${myName()}</b><span>${vsMatch.me}<i>:</i>${vsMatch.them}</span><b>${pName()}</b></div>
      ${champ ? `<p class="vs-win">🏆 ${winName} ${winFem ? 'победила' : 'победил'} в «Токсичных отношениях»</p>
        <div class="vs-btns"><button type="button" class="vs-btn main" data-a="vs-again">Реванш</button><button type="button" class="vs-btn" data-a="vs-exit">Выйти</button></div>`
        : `<p class="vs-next">Следующий раунд через пару секунд…</p>`}
    </div>`;
    vsEl.classList.add('on');
  }
  function vsRematch() {
    vsMatch = { me: 0, them: 0, round: 0 };
    vsRound = null; vsPill();
    vsEl?.classList.remove('on');
    openLobby({ vs: true }, 'results');
  }
  function vsExit() {
    vsEl?.classList.remove('on');
    setVersus(false);
    mode = 'title'; audio.resumeFromDeath('menu');
    newRun({ mountain: 'everest', ignoreUrlLane: true });
    shell.title();
  }
  function setHoldBanner(on) {
    if (!on && !holdEl) return;
    if (!holdEl) { holdEl = document.createElement('div'); holdEl.className = 'tg-hold'; document.body.appendChild(holdEl); }
    if (on) holdEl.textContent = `⏸ ${pName()} на паузе — гора ждёт вас обоих`;
    holdEl.classList.toggle('on', on);
  }
  function onPartnerChirp(c) {
    if (!liveOn() || mode !== 'play') return;
    const p = partnerNow;
    view.triggerChirp(c?.lane ?? p?.lane ?? sim.state.lane, c?.x ?? p?.x ?? 0, true);
    audio.chirp(true);
    hud.chirpPulse(true);
  }
  function chirp() {
    if (!liveOn() || mode !== 'play' || !sim?.state?.alive) return;
    audio.unlock();
    live?.sendChirp({ lane: sim.state.lane, x: sim.state.x });
    view.triggerChirp(sim.state.lane, sim.state.x, false);
    audio.chirp(false);
    hud.chirpPulse(false);
  }
  // sim → «Вместе» moments (sound + warm words)
  function togetherEvents(events) {
    for (const e of events) {
      if (e.type === 'touch_revive') {
        if (liveUp()) sendPlacement(false); // announce where I came back, even if I landed on a ladder (riding)
        audio.touchRevive();
        const who = LIVE_NAMES[save.rival()];
        hud.toast(`✨ ${who} ${partnerFem() ? 'подхватила' : 'подхватил'} тебя!`, 'держитесь рядом — дальше вместе', 2400);
      }
      if (e.type === 'revive_spirit_start') audio.play('radio');
      if (!tgRun) continue;
      const once = (k, fn) => { const key = `${tgRun.id}|${k}`; if (!tgOnce.has(key)) { tgOnce.add(key); fn(); } };
      if (e.type === 'wind_warn' && sim.state.partnerNear) once('warn', () => hud.toast('🌬 Шквал идёт', `встань с наветренной стороны и упрись (E) — прикроешь ${PARTNER_ACC[save.rival()] || 'напарника'}`, 2600));
      if (e.type === 'wind_shelter' && e.partner) once('shelter', () => hud.toast(`🫂 ${pName()} ${verb('прикрыл', 'прикрыла')} тебя`, 'живой заслон от шквала', 2000));
      if (e.type === 'windbreak_give') once('give', () => hud.toast('🫂 Живой заслон!', `${pName()} за твоей спиной — шквал мимо · +1 флажок`, 2200));
      if (e.type === 'ridge_enter') once(`ridge${e.from}`, () => hud.toast('🪢 Гребень связки', 'здесь ветер сильнее — проходите в паре, прикрывая друг друга', 2800));
      if (e.type === 'ridge_cache') { audio.campTogether(); hud.toast('🎁 Тайник связки', 'гребень пройден вдвоём · +1 верёвка, +3 флажка', 2600); }
      if (e.type === 'shared_campfire') {
        audio.campTogether();
        hud.toast('🔥 Общий привал! +1 верёвка', `у костра вместе с ${PARTNER_INS[save.rival()] || 'напарником'}`, 2600);
      }
    }
  }
  let kitPick = false; // K2 Base Camp starter-kit sheet is open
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
    const campReached = isK2 && !cp.summit && (d.k2CampsReached || 0) >= cp.band;
    return (!gated && (campReached || best >= cp.at || (cp.summit && summitedOn(m, d)))) ? raw : 0;
  }

  const URL_MOUNTAIN = ['everest', 'k2'].includes(params.get('mountain')) ? params.get('mountain') : null;
  function titleMountain(d = save.get()) {
    const want = URL_MOUNTAIN || (mode === 'title' && world ? world.mountain : d.mountain);
    return want === 'k2' && isK2Unlocked(d) ? 'k2' : 'everest';
  }
  function getMenuInfo() {
    const d = save.get();
    const m = world?.mountain || (d.mountain === 'k2' ? 'k2' : 'everest');
    const isK2 = m === 'k2';
    const best = isK2 ? (d.bestK2 || 0) : (d.best || 0);
    const cps = [{ band: 0, lane: 0, name: isK2 ? 'Базовый лагерь K2' : 'Базовый лагерь', shortName: 'База', alt: world.baseAlt, unlocked: true }];
    let prevSuffix = '';
    for (const c of runCps) {
      const gated = !isK2 && !world.summitOpen && c.lane > GATE_LANE;
      let name = c.name;
      if (isK2 && !c.summit) {
        const [head, suffix = ''] = String(c.name).split(' · ');
        if (suffix && suffix === prevSuffix) name = head;
        prevSuffix = suffix;
      }
      const campReached = isK2 && !c.summit && (d.k2CampsReached || 0) >= c.band;
      const unlocked = !gated && (campReached || best >= c.at || (c.summit && summitedOn(m, d)));
      const ch = isK2 && c.chapter ? K2_CHAPTERS[c.chapter - 1] : null;
      const everestFound = !isK2 && c.summit ? (d.summitFound || []).filter((id) => EVEREST_POI_IDS.has(id)).length : 0;
      const sub = isK2
        ? (c.summit ? 'рассвет на гребне' : ch ? `глава ${ch.chapter} · ${ch.name}` : '')
        : (c.summit ? (unlocked ? `прогулка · ${everestFound}/${EVEREST_POI_IDS.size} секретов` : 'прогулка и 5 секретов') : '');
      cps.push({ band: c.band, lane: c.lane, name, shortName: name, alt: c.alt || world.altitudeAt(c.lane), unlocked, summit: !!c.summit, sub });
    }
    let forecast = '';
    if (isK2 && world.overrides?.length) {
      const names = [...new Set(world.overrides.map((o) => o.name))].slice(0, 3).join(' · ');
      forecast = `На этот забег выпали: ${names} (${world.avalancheLanes.length} лавин${world.avalancheLanes.length > 1 ? 'ы' : 'а'})`;
    }
    return { cps, forecast, mountain: m };
  }

  function newRun(opts = {}) {
    const d = save.get();
    const m = opts.mountain || (d.mountain === 'k2' ? 'k2' : 'everest');
    const isK2 = m === 'k2';
    const freshTag = Date.now() + '-' + Math.floor(Math.random() * 1e6);
    const vsSeed = !isK2 && opts._vs && vsSeedNow ? vsSeedNow : null;
    const shared = isK2 && togetherOn ? togetherSeed() : vsSeed;
    tgRun = null; partnerHold = false; lastSpiritPos = null;
    const seed = params.get('seed') || shared || (isK2 ? 'k2-' + freshTag : (d.mode === 'daily' ? dailySeed() : 'free-' + freshTag));
    runSeed = seed;
    const incomingGifts = { ...(sync?.getIncomingGifts?.() || {}) };
    if (GIFT_DEMO) {
      const from = save.rival();
      const demo = { from, kind: 'rope', note: 'Держи верёвку, дальше скользко ♥', at: Date.now(), thanked: false };
      incomingGifts.everest_1 = demo;
      incomingGifts.k2_1 = demo;
    }
    world = createWorld(seed, { mountain: m, nogate: NOGATE, pickupSeed: (params.get('seed') || shared) ? null : seed + ':' + Date.now(), partnerGifts: vsSeed ? {} : incomingGifts, coop: !!shared && isK2 });
    sky.setMountain(m);
    sim = createSim(world);
    runCps = checkpointLanes(world);
    if (!isK2) runCps.push({ band: SUMMIT_BAND, at: SUMMIT_LANE, lane: SUMMIT_LANE, name: 'Вершина', alt: 8848, summit: true });
    else runCps.push({ band: K2_SUMMIT_BAND, at: world.summitLane, lane: world.summitLane, name: 'Вершина K2', alt: world.altitudeAt(world.summitLane), summit: true, chapter: 6 });
    runCampsNotified = new Set();
    camDz = 0; summitCamT = 0; panoT = 0; slowmo = 1; for (const t of panoTimers) clearTimeout(t); panoTimers.length = 0;
    summitUI.hideCard(); summitUI.close();
    runTrace = [[0, 0, 0]];
    runNewBadges = [];
    runJustUnlockedK2 = false;
    campGiftPause = false;
    giftModalReturn = null;
    radioSent = new Set();
    tutorialActive = null;
    clearTimeout(autoAnchorReleaseTimer); autoAnchorReleaseTimer = 0;
    hud.hideTutorial?.();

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
    kitPick = false;
    if (isK2 && startLane === 0 && AUTOPLAY) sim.setStarterKit(DEFAULT_RUN1_KIT);
    const rival = sync?.getRival?.();
    runRivalLane = rival ? (isK2 ? (rival.bestK2 || 0) : (rival.best || 0)) : (!isK2 && save.profile() !== 'kasym' ? KASYM_BEST_LANE : 0);
    runRivalPassed = runRivalLane <= 4 || startLane >= runRivalLane;
    if (startLane > 0) {
      sim.state.lane = sim.state.maxLane = startLane;
      sim.state.x = (startLane === START_LANE && params.has('px')) ? parseInt(params.get('px'), 10) : world.pathAt(startLane);
      if (startLane >= world.summitLane && !(startLane === START_LANE && params.get('summitwait') === '1')) applySummitStart(startLane);
      runTrace = [[startLane, sim.state.x, 0]];
    }
    if (!view) view = createView(scene, world, sim, { player, reducedMotion, onSky, onK2Sunrise: (k) => sky.setK2Sunrise(k), getFlags: flags, getSpan: worldSpan, getAhead: lookAhead, getGhosts, getRivalMeta: () => sync?.getRival(), getTheme: () => activeTheme, getCalmView: () => save.get().settings?.calmView !== false,
      summitFound: () => save.get().summitFound || [], makePartner,
      oldSummitFlags: () => { const ts = save.get().summitPostcardAt; return ts ? `Твои флаги · ${fmtDate(ts)}` : null; } });
    else { view.reset(); view.setWorld(world, sim); }
    if (!viewWarmed) { viewWarmed = true; view.warmup?.(renderer, camera); } // compile shader programs before the first frame
    lastEvictLane = 0;
    bot = AUTOPLAY ? createBot(world, sim, AUTOPLAY === '1' ? 'average' : AUTOPLAY) : null;
    hud.setRun(sim.state, world);
    game.runs++; snapCam = true; runCounted = false; eggRun = new Set();
    liveResetRun();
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
    getTogether: () => togetherInfo(),
    onTogether: (on) => setTogether(on),
    getVersus: () => vsInfo(),
    onVersus: (on) => setVersus(on),
    getTutorial: () => {
      const d = save.get();
      const seen = (Array.isArray(d.k2TutSeen) ? d.k2TutSeen : []).filter((k) => TUTORIAL_ORDER.includes(k));
      return { on: d.k2Tutorial !== false, seenCount: seen.length, total: TUTORIAL_ORDER.length };
    },
    onTutorial: (on) => {
      save.set(on ? { k2Tutorial: true, k2TutSeen: [] } : { k2Tutorial: false });
    },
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
    onSummitCert: (m) => saveCertificate(m),
    getSyncStatus: () => sync?.status(),
    getThumb: (kind, id) => wardrobe?.getThumb(kind, id) || '',
    onProfile: (nextP) => {
      if (togetherOn) setTogether(false); // the room belongs to the previous player
      save.setProfile(nextP);
      const d = save.get();
      if (d.mountain === 'k2' && !isK2Unlocked(d)) save.set({ mountain: 'everest' }, { silent: true });
      player.setCharacter(d.character);
      player.setOutfit(outfitForChar(d));
      applyTheme(d.theme || 'alpine');
      newRun({ ignoreUrlLane: true });
      sync?.reloadProfile();
    },
    onOutfit: (o) => { player.setOutfit(o); outfitDirty = true; },
    onCharacter: (c) => { player.setCharacter(c); outfitDirty = true; },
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
      if (mode === 'title' && sim && !sim.state.started) {
        // keep the mountain the title is showing (or ?mountain=); only fall back when K2 is no longer open
        const want = titleMountain(d);
        if (d.mountain !== want) save.set({ mountain: want }, { silent: true });
        if (world?.mountain !== want) newRun({ mountain: want, ignoreUrlLane: true });
        moveTitleToBand(chosenStartBand(want));
      }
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
      const sub = 'Верёвка шерпы пригодилась в пути!';
      hud.toast(`${who} твой подарок у ${campLbl} ♥`, sub, 3800);
      audio.play('gift');
    },
  });
  if (!QA_MODE && (save.hasChosenProfile() || params.get('me'))) sync.syncNow({ force: true });

  const wardrobe = createWardrobe({
    renderer, assetBase: './assets/voxel/', wardrobe: player.wardrobe, isUnlocked: shell.isUnlocked,
    sfx: (n) => { audio.unlock(); audio.play(n); },
    onOutfit: (o) => { player.setOutfit(o); outfitDirty = true; }, onCharacter: (c) => { player.setCharacter(c); outfitDirty = true; },
    onClose: () => { snapCam = true; shell.title(); }, onBag: () => shell.bag(),
    onEgg: (id) => { audio.unlock(); eggs.found(id); },
  });
  game.wardrobe = wardrobe;

  function quickRestart() {
    if (wardrobe.isOpen) return;
    if (shell.visible() && !['results', 'title'].includes(shell.screen())) return;
    if (vsOn && world?.mountain === 'everest' && !QA_MODE && !bot) { // versus: rounds chain on their own
      if (vsMatch.over && mode !== 'play') vsRematch();
      return;
    }
    if (togetherOn && world?.mountain === 'k2' && !QA_MODE && !bot) {
      if (mode === 'play' && sim.state.alive) { hud.toast('В связке не перезапустить одному', 'дойдите до конца забега или выйди в меню', 2000); return; }
      openLobby({ mountain: 'k2', band: chosenStartBand('k2') }, 'results');
      return;
    }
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
    audio.resumeFromDeath(musicTierFor(sim.state.lane, world)); // endRun faded the music out at the fall
    beginK2Run({ instantRetry: true });
  }

  function startPlay(opts = {}) {
    if (mode !== 'play' && togetherGate(opts, mode === 'results' ? 'results' : 'title')) return;
    clearTimeout(resultsTimer); resultsTimer = 0;
    if (mode !== 'play') {
      const fromResults = mode === 'results';
      const m = opts.mountain || world?.mountain || (save.get().mountain === 'k2' ? 'k2' : 'everest');
      const band = opts.band !== undefined ? (Number(opts.band) || 0) : chosenStartBand(m);
      lastChosenBand[m] = band;
      const targetLane = (START_LANE && mode === 'title' && opts.band === undefined)
        ? START_LANE
        : (band > 0 ? (runCps.find((c) => c.band === band)?.lane ?? 0) : 0);
      const alreadyReady = !opts._fresh && mode === 'title' && world?.mountain === m && sim?.state?.alive && !sim.state.started && sim.state.lane === targetLane && runStartLane === targetLane;
      if (!alreadyReady) newRun({ ...opts, mountain: m, band, ignoreUrlLane: fromResults || band > 0 });
      sim.state.facing = 'up';
      mode = 'play';
      document.body.classList.add('playing');
      audio.resumeFromDeath(musicTierFor(sim.state.lane, world));
      if (sim.state.summitExplore && !sim.state.started) summitWelcomeBack();
      beginK2Run({ instantRetry: fromResults && !opts.pickKit, forceKit: !!opts.pickKit });
    }
  }
  function maybeStartCampDraft() {
    const startCamp = runStartLane > 0 ? (world.camps || []).find((c) => Math.abs(c.lane - runStartLane) <= 4) : null;
    if (startCamp && startCamp.band >= 4) {
      sim.state.rope = Math.max(1, sim.state.rope || 0); // Death Zone camp starts include a Sherpa rope
    }
    if (startCamp && startCamp.band >= 2 && !sim.state.campCardsDone.has(startCamp.band)) {
      sim.state.campCardsDone.add(startCamp.band);
      const cards = rollCampCards(sim.state, world);
      sim.state.pendingCamp = { band: startCamp.band, lane: sim.state.lane, name: startCamp.name, key: startCamp.key, cards };
      openCampChoiceModal(sim.state.pendingCamp);
      return true;
    }
    return false;
  }
  // K2: First run, Title starts, or explicit «Набор» click open the Starter Kit sheet.
  // Instant R / «Ещё раз» retries immediately reuse your last kit with zero modal friction!
  function beginK2Run({ instantRetry = false, forceKit = false } = {}) {
    if (mode !== 'play' || world?.mountain !== 'k2' || sim.state.started) return;
    if (!sim.state.starterKit && !sim.state.summitExplore && !AUTOPLAY && !CAMP_CARD_DEMO && !GIFT_DEMO) {
      const d = save.get();
      const savedKit = STARTER_KIT_BY_ID.get(d.lastK2Kit);
      if (instantRetry && !forceKit && savedKit) {
        sim.setStarterKit(savedKit.id);
        hud.toast(`${savedKit.icon} ${savedKit.name}`, 'в рюкзаке · сменить набор можно в итогах', 1500);
        if (!maybeStartCampDraft()) k2IntroRadio(900);
        return;
      }
      openStarterKit();
      return;
    }
    k2IntroRadio(500);
  }
  function k2IntroRadio(delay = 500) {
    const names = [...new Set((world.overrides || []).map((o) => o.name))].slice(0, 2).join(', ');
    const firstRun = k2RunsDone() === 0;
    const tail = firstRun ? 'Иди по тропе: WASD или стрелки.' : 'Ледоруб — E / Shift.';
    setTimeout(() => { if (mode === 'play' && world.mountain === 'k2' && !kitPick && !sim?.state?.pendingCamp) { audio.play('radio'); hud.radio(names ? `K2 сегодня: ${names}. ${tail}` : tail, 4200); } }, delay);
  }
  function openStarterKit() {
    const d = save.get();
    const startCamp = runStartLane > 0 ? (world.camps || []).find((c) => Math.abs(c.lane - runStartLane) <= 4) : null;
    kitPick = true;
    shell.starterKit({
      kits: K2_STARTER_KITS,
      selectedId: STARTER_KIT_BY_ID.get(d.lastK2Kit)?.id || DEFAULT_RUN1_KIT,
      radio: d.lastK2Cause ? k2Radio(d.lastK2Cause, d.lastK2Lane || 0, { past: true }) : null,
      campName: startCamp?.name || null,
      onPick: (id) => {
        kitPick = false;
        const kit = STARTER_KIT_BY_ID.get(id);
        const kitId = kit?.id || DEFAULT_RUN1_KIT;
        sim.setStarterKit(kitId);
        save.set({ lastK2Kit: kitId });
        audio.play('unlock');
        if (kit) hud.toast(`${kit.icon} ${kit.name}`, 'в рюкзаке на весь путь', 1700);
        if (!maybeStartCampDraft()) k2IntroRadio(1300);
      },
    });
  }
  // ---------- K2 Alpine Radio dispatches (tailored to the last fall and the chapter it happened in) ----------
  const K2_RADIO_CAUSE = {
    chasm: 'Открытая трещина: дождись просвета между льдинами и перепрыгни кнопкой E / Shift, или пробеги по снежному мосту.',
    hole: 'Провал в снегу: обойди его сбоку или перепрыгни кнопкой E / Shift.',
    chasm_shard: 'Ледяной порыв в трещине сбил в полёте. Следи за ритмом льдин перед прыжком.',
    wind: 'Шквал снёс за край гребня. Как только ветер завывает, зажми E / Shift или встань за скалой.',
    wind_hole: 'Порыв снёс прямо в провал. Зажми E / Shift на время шквала или укройся за камнем.',
    crumble: 'Карниз ушёл из-под ног. Треснувший снег держит меньше секунды — шагай дальше сразу.',
    swept: 'Порыв снёс за край склона. Зажми E / Shift на шквале или притормози на льду.',
    avalanche: 'Лавина догнала. Услышишь гул — только вверх, прыгай через провалы кнопкой E / Shift.',
    serac: 'Сорвался серак. Перепрыгни обвал кнопкой E / Shift или зажми ледоруб, чтобы устоять.',
    oxygen: 'Кислород кончился. В Горлышке подбирай баллоны — они лежат у тихих рядов.',
    vulture: 'Бородач не ждёт тех, кто долго стоит. Иди, пусть даже медленно.',
    queue: 'На перилах тесно. Жди просвет между связками и проходи в него.',
    rock: 'Камень из кулуара. Слушай треск сверху и проходи сразу за ним.',
    ice: 'Сверху сыплется лёд. Смотри на тени и проходи между ними.',
    snowball: 'Снежный ком сбил с тропы. Они катятся ровно — поймай ритм и иди.',
    hit: 'Задело на тропе. Смотри на ряд впереди и жди окна.',
  };
  const K2_RADIO_CHAPTER = [
    'Балторо ещё учит. Каждая попытка — шаг к Ребру Абруцци.',
    'Ты уже на Ребре Абруцци. Дымоход Хауса узкий, но проходимый.',
    'Чёрная пирамида — самая крутая скала маршрута. Ты уже на ней.',
    'Плечо K2 рядом. Дальше — ледяные поля и Горлышко.',
    'Зона смерти. Береги кислород и иди ровным шагом.',
    '',
  ];
  const k2ChapterAt = (lane) => K2_CHAPTERS.find((c) => lane >= c.from && lane < c.to) || K2_CHAPTERS[K2_CHAPTERS.length - 1];
  function k2RadioCause(cause = '') {
    if (K2_RADIO_CAUSE[cause]) return K2_RADIO_CAUSE[cause];
    if (cause.startsWith('hit:')) {
      const k = cause.slice(4);
      if (k.includes('snowball')) return K2_RADIO_CAUSE.snowball;
      if (k.includes('ice')) return K2_RADIO_CAUSE.ice;
      if (k.includes('rock') || k.includes('boulder')) return K2_RADIO_CAUSE.rock;
      return K2_RADIO_CAUSE.hit;
    }
    return '';
  }
  const K2_CHAPTER_GEN = ['ледника Балторо', 'Ребра Абруцци', 'Чёрной пирамиды', 'Плеча K2', 'Бутылочного горлышка', 'рассветного траверса'];
  // past: the Base Camp kit sheet looks back at the last run («В прошлый раз ты дошла до…»)
  function k2Radio(cause, lane, { past = false } = {}) {
    const sign = `— ${partnerName()}, на связи с базы`;
    if (cause === 'summit') return { freq: 'FM 146.5', where: 'БАЗОВЫЙ ЛАГЕРЬ K2', lines: ['Вершина K2! База слышит тебя громко и чисто.', 'Весь лагерь не спит — празднуем вместе.'], sign };
    const tip = k2RadioCause(cause);
    if (!tip) return null;
    const ch = k2ChapterAt(lane || 0);
    const chLine = past
      ? `В прошлый раз ${meFem() ? 'ты дошла' : 'ты дошёл'} до ${K2_CHAPTER_GEN[ch.chapter - 1]}. Сегодня — выше.`
      : ch.chapter === 6 ? `${meFem() ? 'Ты была' : 'Ты был'} в шаге от рассвета. Вершина ждёт.` : K2_RADIO_CHAPTER[ch.chapter - 1];
    return { freq: 'FM 146.5', where: 'БАЗОВЫЙ ЛАГЕРЬ K2', lines: [tip, chLine].filter(Boolean), sign };
  }
  // Base → Camp I..V → summit progress, in node space so the line meets each camp dot exactly
  function k2Journal(maxLane, cause, summited) {
    const d = save.get();
    const camps = (world.camps || []).slice().sort((a, b) => a.lane - b.lane);
    const best = Math.max(d.bestK2 || 0, maxLane);
    const stops = [0, ...camps.map((c) => c.lane), world.summitLane];
    let i = 0; while (i < stops.length - 1 && maxLane >= stops[i + 1]) i++;
    const seg = i < stops.length - 1 ? (maxLane - stops[i]) / Math.max(1, stops[i + 1] - stops[i]) : 0;
    const ch = k2ChapterAt(Math.min(maxLane, world.summitLane - 1));
    const s = sim?.state;
    const chosenRoute = (world.forks || []).filter((fk) => fk.chosen).map((fk) => (fk.chosen === 'left' ? fk.left.name : fk.right.name));
    const startCamp = runStartLane > 0 && runStartLane < world.summitLane
      ? (world.camps || []).find((c) => Math.abs(c.lane - runStartLane) <= 4)
      : null;
    return {
      chapter: { n: ch.chapter, name: ch.name },
      camps: camps.map((c) => ({ band: c.band, name: c.name, lane: c.lane, alt: world.altitudeAt(c.lane), reached: maxLane >= c.lane, known: best >= c.lane || (d.k2CampsReached || 0) >= c.band })),
      frac: summited ? 1 : (i + seg) / (stops.length - 1),
      radio: k2Radio(summited ? 'summit' : cause, maxLane),
      summitTitle: `${meName()}, ${meFem() ? 'ты прошла' : 'ты прошёл'} Дикую гору`,
      summitLine: 'Шесть глав, пять лагерей и рассвет на 8 611 м.',
      date: k2SummitDate(d),
      visitOnly: runStartLane >= world.summitLane,
      startCampName: startCamp?.name || null,
      kit: s?.modifiers?.starterKit || null,
      twists: [...(s?.twists || [])],
      route: chosenRoute,
      highlights: {
        cleanLeaps: s?.cleanLeaps || 0,
        perfectBraces: s?.perfectBraces || 0,
        flowEvents: s?.flowEvents || 0,
        nearMisses: s?.nearMisses || 0,
      },
    };
  }
  function makeResultsRun({ m, maxLane, cause, tokens = 0, litter = 0, newBest = false, summited = false, summitPlanted = false, unlockedK2 = false, newBadges = [], giftCamp = null }) {
    const run = { mountain: m, biome: world.biomeAt(maxLane), maxLane, cause, tokens, litter, newBest, summited, summitPlanted, unlockedK2, newBadges, giftCamp };
    if (m === 'k2') run.k2 = k2Journal(maxLane, cause, summited);
    return run;
  }
  // last K2 fall, remembered for the Base Camp radio (local only: sync pushes an explicit payload)
  function rememberK2Run(s) {
    const d = save.get();
    const ch = k2ChapterAt(Math.min(s.maxLane, world.summitLane - 1));
    save.set({ k2Runs: k2RunsDone(d) + 1, lastK2Cause: s.cause || '', lastK2Chapter: ch.chapter, lastK2Lane: s.maxLane });
  }

  function endRun() {
    if (vsRound && !vsRound.resolved) { // versus: a fall just scores the round; the race board takes over
      if (!vsRound.mine) vsMyEnd(sim.state.cause || 'fall');
      mode = 'results'; document.body.classList.remove('playing');
      audio.pauseAtDeath();
      return;
    }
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
    if (isK2 && s.cause !== 'gate' && !QA_MODE) rememberK2Run(s);
    mode = 'results'; document.body.classList.remove('playing');
    if (s.cause !== 'summit') audio.pauseAtDeath();
    const earned = [...runNewBadges];
    const giftCamp = [...(world.camps || [])].reverse().find((c) => s.maxLane >= c.lane) || null;
    const resRun = makeResultsRun({ m, maxLane: s.maxLane, cause: s.cause, tokens: s.tokens, litter: s.litter, newBest, summited: s.summited, summitPlanted: s.summitPlanted, unlockedK2: unlockedK2Now, newBadges: earned, giftCamp });
    if (tgRun && !tgRun.ended) {
      tgRun.ended = true; partnerHold = false;
      live?.sendState({ end: { run: tgRun.id, cause: s.cause || 'fall', maxLane: s.maxLane } });
      const name = pName(), ins = PARTNER_INS[save.rival()] || 'напарником';
      const head = s.cause === 'summit' ? `🏔 Вершина в связке с ${ins}`
        : s.cause === 'partner' ? `💔 ${name} ${verb('сорвался', 'сорвалась')} — связка упала вместе`
          : s.cause === 'partner_lost' ? `📡 ${name} ${verb('пропал', 'пропала')} со связи — забег окончен`
            : tgRun.partnerSummit ? `🏔 ${name} ${verb('дошёл', 'дошла')} до вершины — ты почти догнал${save.profile() === 'arailym' ? 'а' : ''}`
              : `🪢 Срыв — связка ушла вниз вместе с ${ins}`;
      const extra = [s.windbreaks ? `заслонов: ${s.windbreaks}` : '', tgRun.partnerMax != null ? `${name}: ${Math.round(world.altitudeAt(tgRun.partnerMax)).toLocaleString('ru-RU')} м` : ''].filter(Boolean).join(' · ');
      resRun.together = { line: head + (extra ? ` · ${extra}` : '') };
    }
    lastResRun = resRun;
    clearTimeout(resultsTimer);
    resultsTimer = setTimeout(() => {
      shell.results(resRun);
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
    shell.results(makeResultsRun({ m, maxLane: 231, cause: m === 'k2' ? 'hit:chute_boulder' : 'hit:yak', tokens: 7, litter: 2, newBest: 231 > ((m === 'k2' ? save.get().bestK2 : save.get().best) || 0), summited: false, newBadges: m === 'k2' ? [BADGES[2], BADGES[7]] : [], giftCamp: params.get('gift') === '1' ? (world.camps || [])[1] || null : null, unlockedK2: params.get('k2new') === '1' }));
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

  function dismissTutorial({ execute = false, skipAll = false, heldByKey = false } = {}) {
    if (!tutorialActive) return;
    const kind = tutorialActive.kind;
    tutorialActive = null;
    hud.hideTutorial?.();
    if (!QA_MODE) {
      if (skipAll) {
        save.set({ k2Tutorial: false });
      } else {
        const d = save.get();
        const seen = new Set(Array.isArray(d.k2TutSeen) ? d.k2TutSeen : []);
        seen.add(kind);
        const allDone = TUTORIAL_ORDER.every((k) => seen.has(k));
        save.set({ k2TutSeen: [...seen], ...(allDone ? { k2Tutorial: false } : {}) });
      }
    }
    if (sim?.state?.alive) sim.state.invuln = Math.max(sim.state.invuln, 0.6);
    if (execute && sim?.state?.alive) {
      audio.unlock();
      sim.triggerAction(true);
      clearTimeout(autoAnchorReleaseTimer);
      if (!heldByKey) {
        const holdMs = kind === 'brace' ? 1350 : 60;
        autoAnchorReleaseTimer = setTimeout(() => { sim?.triggerAction(false); }, holdMs);
      }
    }
  }

  function openTutorialCard(kind, targetWorldPos, stepOverride = null) {
    const d = save.get();
    const seen = new Set((Array.isArray(d.k2TutSeen) ? d.k2TutSeen : []).filter((k) => TUTORIAL_ORDER.includes(k)));
    const W = window.innerWidth, H = window.innerHeight;
    let px = W * 0.5, py = H * 0.48;
    if (targetWorldPos) {
      apV.set(targetWorldPos.x, (targetWorldPos.y ?? 0.65), targetWorldPos.z).project(camera);
      px = Math.max(80, Math.min(W - 80, (apV.x * 0.5 + 0.5) * W));
      py = Math.max(80, Math.min(H - 80, (0.5 - apV.y * 0.5) * H));
    }
    const playerPx = Math.max(80, Math.min(W - 80, (projV.x * 0.5 + 0.5) * W));
    const playerPy = Math.max(80, Math.min(H - 80, (0.5 - projV.y * 0.5) * H));
    const stepIndex = stepOverride != null ? stepOverride : Math.min(TUTORIAL_ORDER.length, seen.size + 1);
    tutorialActive = { kind, px, py, playerPx, playerPy, stepIndex, totalSteps: TUTORIAL_ORDER.length };
    audio.play('ui');
    hud.showTutorial?.({
      ...tutorialActive,
      onAction: () => dismissTutorial({ execute: true, heldByKey: false }),
      onDismiss: () => dismissTutorial({ execute: false }),
      onSkipAll: () => dismissTutorial({ execute: false, skipAll: true }),
    });
  }

  function checkTutorialTrigger() {
    if (tutorialActive || mode !== 'play' || world?.mountain !== 'k2' || !sim?.state?.alive || sim.state.summited
      || bot || QA_MODE || game.paused || campGiftPause || kitPick || sim.state.pendingCamp
      || shell.visible() || summitUI.isOpen()) return;
    const d = save.get();
    if (d.k2Tutorial === false) return;
    const s = sim.state;
    if (s.hop >= 0 && !s.sliding) return;
    const p = s.actionPrompt;
    if (!p?.kind || !p.ready || !TUTORIAL_ORDER.includes(p.kind)) return;
    const seen = new Set(Array.isArray(d.k2TutSeen) ? d.k2TutSeen : []);
    if (seen.has(p.kind)) return;
    if (p.kind === 'leap') {
      if (s.lane < 8 && p.gapLane !== 12) return;
      openTutorialCard('leap', {
        x: p.gapX ?? p.worldPos.x,
        y: 0.4,
        z: -(p.gapLane ?? ((s.lane + p.targetLane) / 2)),
      });
      return;
    }
    if (p.kind === 'brace') {
      if (!s.zoneWind || (s.zoneWind.phase !== 'warn' && s.zoneWind.phase !== 'gust')) return;
      openTutorialCard('brace', { x: s.x, y: 0.65, z: -s.lane });
    }
  }

  const inputBlocked = () => game.paused || campGiftPause || !!tutorialActive || shell.visible() || !!sim?.state?.pendingCamp || summitUI.isOpen() || !!lobby || (partnerHold && mode === 'play');
  createInput(canvas, (dir) => {
    audio.unlock();
    if (inputBlocked()) return;
    if (mode === 'title') { shell.hide(); startPlay({ band: chosenStartBand(world.mountain) }); }
    if (mode !== 'play') return;
    sim.input(dir);
    // Easter egg: left-right-left-right-left-right within 3 s = a little dance
    if (dir === 'left' || dir === 'right') {
      const now = performance.now(); danceLog.push([now, dir]); while (danceLog.length > 6) danceLog.shift();
      if (danceLog.length === 6 && now - danceLog[0][0] < 3000 && danceLog.every((d, i) => i === 0 || d[1] !== danceLog[i - 1][1]) && !eggRun.has('dance') && !bot) { eggRun.add('dance'); danceLog.length = 0; eggs.found('dance'); view.egg('dance'); }
    } else danceLog.length = 0;
  }, {
    isBlocked: inputBlocked,
    isTutorialActive: () => !!tutorialActive,
    onChirp: () => chirp(),
    // E / Shift: instant keydown 2-verb Ice-Axe dispatch (brace / leap + anchor fallback); keyup releases
    onAction: (held) => {
      if (!held) { clearTimeout(autoAnchorReleaseTimer); sim?.triggerAction(false); return; }
      if (tutorialActive) { dismissTutorial({ execute: true, heldByKey: true }); return; }
      if (mode === 'play' && !inputBlocked()) { audio.unlock(); sim.triggerAction(true); }
    },
    onDigit: (idx) => {
      if (shell.screen() === 'starter_kit') { audio.unlock(); return shell.kitPick(idx); }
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
      if (tutorialActive) return;
      if (shell.screen() === 'camp_choice' || shell.screen() === 'camp_gift') return;
      if (lobby) return;
      if (mode === 'results' || (mode === 'play' && (!sim.state.alive || game.paused))) quickRestart();
    },
    onPause: (isEsc = true) => {
      if (lobby) { if (isEsc) cancelLobby(); return; }
      if (tutorialActive) { if (isEsc) dismissTutorial({ execute: false }); return; }
      if (shell.screen() === 'starter_kit') { if (isEsc) shell.kitPick(); return; }
      if (shell.screen() === 'camp_choice') { if (isEsc) { shell.hide(); sim.chooseCampCard(null); } return; }
      if (shell.screen() === 'camp_gift') { if (isEsc) { shell.hide(); closeCampGiftReturn(giftModalReturn); } return; }
      if (mode === 'play' && !shell.visible()) togglePause();
      else if (isEsc && shell.visible() && ['bag', 'settings', 'gift', 'stats'].includes(shell.screen())) shell.title();
    },
    onConfirm: () => {
      audio.unlock();
      if (tutorialActive) { dismissTutorial({ execute: true, heldByKey: false }); }
      else if (shell.screen() === 'starter_kit') { shell.kitPick(); }
      else if (lobby) { /* waiting for the partner */ }
      else if (shell.screen() === 'title') { shell.hide(); startPlay({ band: chosenStartBand(world.mountain) }); }
      else if (shell.screen() === 'results') { shell.hide(); startPlay({ band: chosenStartBand(world.mountain) }); }
      else if (mode === 'play' && sim?.state?.summitWait) { sim.plantSummitFlag(); }
      else if (onSummitNow() && !summitUI.isOpen() && !game.paused) { sim.finishSummit(); }
    },
  });

  window.addEventListener('resize', () => view?.relayout(worldSpan(), lookAhead()));

  // ---------- ?qa=1 only: deterministic jump/inspect hooks for headless 1440×900 checks ----------
  if (params.get('qa') === '1') {
    const SPOTS = { base: [0], chasm: [11, 'leap'], holes: [20], wind: [28], windStorm: [28, 'brace'], chimney: [209], fork: [247], pyramid: [420], shoulder: [630], bottleneck: [848], queue: [1150], sunrise: [1180], summit: [1200] };
    const closeAll = () => { clearTimeout(resultsTimer); resultsTimer = 0; tutorialActive = null; hud.hideTutorial?.(); summitUI.close(); summitUI.hideCard(); shell.hide(); game.paused = false; hud.setPaused(false); campGiftPause = false; kitPick = false; };
    function triggerWind(phase = 'warn') {
      const s = sim?.state;
      if (!s || world?.mountain !== 'k2') return null;
      const z = (world.windZones || []).find((wz) => s.lane >= wz.from && s.lane <= wz.to);
      if (!z) return null;
      const calmDur = Math.max(1.0, z.period - z.warn - z.gust);
      const targetCyc = phase === 'gust'
        ? calmDur + z.warn + Math.min(0.25, z.gust * 0.25)
        : phase === 'calm'
          ? calmDur * 0.5
          : calmDur + z.warn * 0.55;
      const cycleIdx = Math.max(1, Math.floor((s.t + z.phase) / z.period) + 1);
      s.t = cycleIdx * z.period + targetCyc - z.phase;
      s.windWarnId = -1;
      s.windGustId = -1;
      const zw = world.zoneWindAt(s.lane, s.t);
      s.zoneWind = zw;
      const curL = world.getLane(s.lane);
      s.windSheltered = !!(zw && curL?.obstacles?.has(Math.round(s.x) - zw.dir));
      sim.getActionPrompt(s.t);
      hud.setZoneWind?.(mode === 'play' && s.alive ? zw : null, s.windSheltered);
      return zw;
    }
    function placeAt(lane, x, want) {
      const s = sim.state, L = Math.max(0, Math.round(lane));
      const put = (cx) => { s.lane = s.maxLane = s.fromLane = s.toLane = L; s.x = s.fromX = s.toX = cx; s.hop = -1; s.riding = null; s.sliding = false; s.queue = null; s.facing = 'up'; };
      const lo = world.getLane(L);
      const safeCol = (cx) => Math.abs(cx) <= COLS && !lo.obstacles.has(cx) && !lo.holes?.has(cx) && !isPlatformLane(lo.type) && lo.type !== 'chasm';
      const initX = x ?? world.pathAt(L);
      put(initX);
      if (want === 'brace' && world.mountain === 'k2') triggerWind('warn');
      const xs = [Math.round(initX), ...[0, -1, 1, -2, 2, -3, 3, -4, 4].map((d) => world.pathAt(L) + d)].filter(safeCol);
      if (want) {
        for (const cx of xs) { put(cx); if (sim.getActionPrompt().kind === want) break; }
      } else if (x == null && !safeCol(Math.round(initX)) && xs.length) {
        put(xs[0]);
      }
      runStartLane = L; runTrace = [[L, s.x, 0]]; runRivalPassed = true;
      if (L >= world.summitLane) applySummitStart(L);
      hud.setRun(s, world); snapCam = true;
      if (world.mountain === 'k2') {
        if (want === 'brace') {
          const zw = world.zoneWindAt(s.lane, s.t);
          s.zoneWind = zw;
          s.windSheltered = !!(zw && lo?.obstacles?.has(Math.round(s.x) - zw.dir));
          hud.setZoneWind?.(zw, s.windSheltered);
        }
        sim.getActionPrompt();
      }
      return { lane: s.lane, x: s.x, prompt: s.actionPrompt?.kind ?? null };
    }
    function play(m, lane, { x, want, kit = m === 'k2' ? DEFAULT_RUN1_KIT : null, freeze = false, god = false } = {}) {
      closeAll();
      save.set({ mountain: m });
      newRun({ mountain: m, band: 0, ignoreUrlLane: true });
      if (kit && !sim.state.starterKit) sim.setStarterKit(kit);
      const at = placeAt(lane, x, want);
      mode = 'play'; document.body.classList.add('playing');
      audio.resumeFromDeath(musicTierFor(sim.state.lane, world));
      qaFreeze = !!freeze; qaGod = !!god;
      return at;
    }
    window.__tropaQA = {
      // accumulated over every frame since resetPerf(): per-frame averages + worst frame + live memory counts
      perf: () => {
        const n = Math.max(1, qaPf.n), vp = view?.perfQA || { builds: 0, buildMs: 0, buildMax: 0 };
        return {
          n: qaPf.n, updMs: qaPf.upd / n, viewMs: qaPf.view / n, renderMs: qaPf.render / n, worstMs: qaPf.worst,
          calls: qaPf.calls / n, trisK: qaPf.tris / n / 1000,
          builds: vp.builds, avgBuildMs: vp.buildMs / Math.max(1, vp.builds), maxBuildMs: vp.buildMax,
          geos: renderer.info.memory.geometries, progs: renderer.info.programs?.length ?? 0,
          laneViews: view?.laneViews?.size ?? 0, worldCache: world?.cacheSize?.() ?? null,
          heapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
        };
      },
      resetPerf: () => {
        Object.assign(qaPf, { upd: 0, view: 0, render: 0, n: 0, worst: 0, calls: 0, tris: 0 });
        if (view?.perfQA) Object.assign(view.perfQA, { builds: 0, buildMs: 0, buildMax: 0 });
        return true;
      },
      viewStats: () => view?.stats?.() ?? null,
      spots: Object.fromEntries(Object.entries(SPOTS).map(([k, v]) => [k, v[0]])),
      state: () => {
        const s = sim.state;
        return { mode, mountain: world.mountain, lane: s.lane, maxLane: s.maxLane, x: s.x, alive: s.alive, cause: s.cause, started: s.started,
          axeSeen: s.axeSeen, starterKit: s.modifiers?.starterKit ?? null, modifiers: s.modifiers?.activeIds || [], twists: [...(s.twists || [])],
          summited: s.summited, summitExplore: s.summitExplore, pendingCamp: !!s.pendingCamp, screen: shell.screen(), frozen: qaFreeze,
          camps: (world.camps || []).map((c) => ({ band: c.band, key: c.key, lane: c.lane, name: c.name })), k2Runs: k2RunsDone() };
      },
      prompt: () => {
        const p = world.mountain === 'k2' ? sim.getActionPrompt() : null;
        const el = document.getElementById('hud-action-prompt');
        return { kind: p?.kind ?? null, label: p?.label ?? null, ready: !!p?.ready, active: !!p?.active, shown: !!el?.classList.contains('on'), state: el?.dataset.state || null, text: el?.textContent.replace(/\s+/g, ' ').trim() || '', rect: el?.getBoundingClientRect().toJSON() };
      },
      freeze: (on = true) => { qaFreeze = !!on; return qaFreeze; },
      god: (on = true) => { qaGod = !!on; return qaGod; },
      setSave: (patch) => { save.set(patch || {}); return true; },
      goto: (name, opts = {}) => { const sp = SPOTS[name]; if (!sp) throw new Error(`unknown spot ${name}`); return play('k2', sp[0], { want: sp[1], ...opts }); },
      k2: (lane = 0, opts = {}) => play('k2', lane, opts),
      everest: (lane = 0, opts = {}) => play('everest', lane, { kit: null, ...opts }),
      summit: (m = 'k2') => { const at = play(m, m === 'k2' ? 1200 : SUMMIT_LANE, { kit: null }); summitWelcomeBack(); return at; },
      title: (m = 'k2') => { closeAll(); qaFreeze = false; save.set({ mountain: m }); mode = 'title'; document.body.classList.remove('playing'); newRun({ mountain: m, ignoreUrlLane: true }); shell.title(); return shell.screen(); },
      campfire: (band = 1) => {
        play('k2', 0, {});
        const c = world.camps.find((cc) => cc.band === band) || world.camps[0];
        placeAt(c.lane, undefined);
        sim.state.started = true;
        const cards = rollCampCards(sim.state, world);
        sim.state.pendingCamp = { band: c.band, lane: c.lane, name: c.name, key: c.key, cards };
        openCampChoiceModal(sim.state.pendingCamp);
        return shell.screen();
      },
      starterKit: ({ cause = 'wind', lane = 430, runs = 1 } = {}) => {
        save.set({ k2Runs: Math.max(0, runs), lastK2Cause: cause, lastK2Lane: lane, lastK2Chapter: k2ChapterAt(lane).chapter });
        closeAll(); save.set({ mountain: 'k2' });
        newRun({ mountain: 'k2', band: 0, ignoreUrlLane: true });
        mode = 'play'; document.body.classList.add('playing');
        beginK2Run();
        return shell.screen();
      },
      results: ({ mountain = 'k2', lane = 430, cause = 'wind', summited = false } = {}) => {
        closeAll(); save.set({ mountain });
        newRun({ mountain, ignoreUrlLane: true });
        mode = 'results'; document.body.classList.remove('playing');
        const top = summited ? world.summitLane : lane;
        const giftCamp = [...(world.camps || [])].reverse().find((c) => top >= c.lane) || null;
        shell.results(makeResultsRun({ m: mountain, maxLane: top, cause: summited ? 'summit' : cause, tokens: 9, litter: 1, summited, summitPlanted: summited, giftCamp }));
        return shell.screen();
      },
      // «Вместе» without network: a synthetic partner snapshot (NullLiveTransport stays bound under ?qa=1).
      // opts: { off, laneOffset = 2, x, mode = 'climbing', spirit, selfSpirit, chirp, walk }
      together: (opts = {}) => {
        if (opts.off) { setTogether(false); return togetherInfo(); }
        if (!togetherOn) setTogether(true);
        const pid = save.rival();
        const make = (lane, x) => ({
          connected: true, stale: false, id: pid, name: LIVE_NAMES[pid], lane, laneInt: Math.round(lane), x, hopU: 1,
          mode: opts.mode || 'climbing', axe: null, spirit: !!opts.spirit, chirpSeq: 0, outfit: null,
          resting: ['paused', 'camp', 'title'].includes(opts.mode), hopSeq: 1, placed: true,
        });
        const s = sim.state;
        const lane0 = Math.max(0, s.lane + (opts.laneOffset ?? 2));
        qaPartner = make(lane0, opts.x ?? world.pathAt(lane0));
        shell.setTogether?.(togetherInfo());
        if (shell.screen() === 'title') shell.title();
        if (opts.walk) {
          let k = 0;
          const iv = setInterval(() => {
            if (!qaPartner || ++k > opts.walk) { clearInterval(iv); return; }
            const ln = qaPartner.lane + 1;
            qaPartner = make(ln, world.pathAt(ln));
          }, 420);
        }
        if (opts.chirp) setTimeout(() => onPartnerChirp({ lane: qaPartner.lane, x: qaPartner.x }), 60);
        if (opts.selfSpirit && s.alive && !s.reviveSpirit?.active) {
          s.reviveSpirit = { active: true, remaining: typeof opts.selfSpirit === 'number' ? opts.selfSpirit : 5, cause: 'wind',
            startLane: s.lane, startX: s.x, lane: s.lane, x: s.x, targetLane: qaPartner.lane, targetX: qaPartner.x };
        }
        return { ...togetherInfo(), partner: { lane: qaPartner.lane, x: qaPartner.x, mode: qaPartner.mode, spirit: qaPartner.spirit } };
      },
      triggerWind: (phase = 'warn') => triggerWind(phase),
      tutorial: (kind = 'leap') => {
        const map = { leap: [11, 'leap', 1], brace: [28, 'brace', 2] };
        const normKind = map[kind] ? kind : 'leap';
        const [ln, want, stepNum] = map[normKind];
        play('k2', ln, { want, freeze: false, god: true });
        if (normKind === 'brace') triggerWind('warn');
        const p = sim.getActionPrompt();
        camX = sim.state.x; camZ = -sim.state.lane; snapCam = false;
        follow(camX, camZ, 1);
        camera.updateMatrixWorld();
        projV.set(sim.state.x, 0.45, -sim.state.lane).project(camera);
        const spot = normKind === 'brace'
          ? { x: sim.state.x, y: 0.65, z: -sim.state.lane }
          : { x: p?.gapX ?? sim.state.x, y: 0.4, z: -(p?.gapLane ?? (ln + 1)) };
        openTutorialCard(normKind, spot, stepNum);
        return tutorialActive;
      },
      waitForPrompt: (kind, ms = 6000) => new Promise((resolve) => {
        qaFreeze = false;
        const t0 = performance.now();
        const tick = () => {
          const k = sim.state.actionPrompt?.kind;
          if (k === kind) { qaFreeze = true; requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))); }
          else if (performance.now() - t0 > ms || !sim.state.alive) resolve(false);
          else requestAnimationFrame(tick);
        };
        tick();
      }),
    };
  }

  function togglePause(force) {
    if (vsRound && !vsRound.mine && mode === 'play' && (force ?? !game.paused)) { hud.toast('😈 Гонку не поставить на паузу', 'соперник не ждёт', 1400); return; }
    game.paused = force ?? !game.paused; hud.setPaused(game.paused);
  }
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
        // K2 badges follow the 1,200-lane chapters: reach Abruzzi (Ch 2), clear the Black Pyramid (Ch 3) and the Bottleneck (Ch 5)
        if (isK2 && e.lane >= K2_CHAPTERS[1].from) awardBadge('k2_abruzzi');
        if (isK2 && e.lane >= K2_CHAPTERS[2].to) awardBadge('k2_pyramid');
        if (isK2 && e.lane >= K2_CHAPTERS[4].to) awardBadge('k2_bottleneck');
        // K2 Alpine Radio alerts ahead of forks, storms, and Bottleneck
        if (isK2) {
          for (const fk of world.forks) {
            if (e.lane === fk.lane - 6 && !radioSent.has('fork' + fk.idx)) {
              radioSent.add('fork' + fk.idx); audio.play('radio');
              hud.radio(`Впереди развилка: слева «${fk.left.name}», справа «${fk.right.name}».`, 4200);
            }
          }
          if (e.lane === world.o2From - 5 && !radioSent.has('bn')) {
            radioSent.add('bn'); audio.play('radio');
            hud.radio('Входим в Бутылочное горлышко: темно, включай налобник и следи за кислородом.', 4200);
          }
        }
      }
      if (e.type === 'summit') {
        summitArrival();
        awardBadge(isK2 ? 'k2_summit' : 'everest_summit');
      }
      if (e.type === 'summit_plant') {
        if (!isK2) {
          awardBadge('summit_postcard');
          if (!QA_MODE && !(save.get().summitPostcardAt)) save.set({ summitPostcardAt: Date.now() });
        }
        summitUI.hideCard();
        if (!isK2) setTimeout(() => { if (onSummitNow()) hud.toast('✦ Исследуй вершину', 'здесь спрятано 5 секретов: толкни искорки', 3600); }, 2600);
        else setTimeout(() => { if (onSummitNow()) hud.toast('✦ Рассвет на вершине K2', 'пять памятных мест: встань на искорку', 3600); }, 2600);
      }
      if (isK2 && e.type === 'land' && s.summitExplore) {
        const poi = K2_SUMMIT_POIS.find((p) => p.lane === e.lane && Math.round(e.x) === p.col);
        if (poi) k2SummitPoi(poi.id);
      }
      if (!isK2 && e.type === 'bump' && typeof e.prop === 'string' && e.prop.startsWith('summit_')) summitPoi(e.prop.slice(7));
      if (e.type === 'bump' && e.edge && s.summitExplore) hud.nearPop(e.dir === 'down' ? '🏁 вниз — кнопка «Завершить»' : '☁ дальше только небо');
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
        if (isK2) { audio.play('radio'); hud.radio(`Чисто ${meFem() ? 'ушла' : 'ушёл'} от лавины! +5 флажков.`, 3000); }
      }
      if (e.type === 'wind_shelter' || e.type === 'perfect_brace') awardBadge('wind_shelter');
      if (e.type === 'axe_save' || e.type === 'shove_arrest' || e.type === 'perfect_brace') awardBadge('axe_master');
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
      if (!cp || runCampsNotified.has(cp.band)) continue;
      if (isK2 && !cp.summit && !QA_MODE && cp.band > (d.k2CampsReached || 0)) {
        save.set({ k2CampsReached: cp.band });
      }
      if (prevBest >= cp.at || (isK2 && (d.k2CampsReached || 0) >= cp.band)) continue;
      runCampsNotified.add(cp.band);
      setTimeout(() => hud.toast(`Лагерь открыт · ${cp.name}`, 'теперь можно стартовать отсюда в меню', 2200), 1600);
      audio.play('unlock');
    }
  }

  // sim events → audio
  function sound(events) {
    const signMap = world.signs || SIGNS;
    let bracedThisFrame = false;
    for (const e of events) {
      if (e.type === 'land') audio.play(e.riding ? 'ladder' : 'step', e.ground);
      if (e.type === 'bump') audio.play(e.gate ? 'gate' : 'bump');
      if (e.type === 'pickup') audio.play({ token_flag: 'token', tea_thermos: 'rope', o2_bottle: 'oxygen', crampons: 'crampons', sherpa_rope: 'rope', ice_axe_pickup: 'crampons' }[e.kind] || 'litter');
      if (e.type === 'near_miss') audio.play('near_miss');
      if (e.type === 'starlight') audio.play('starlight', e.idx);
      if (e.type === 'golden_yak') audio.play('golden_yak');
      if (e.type === 'balcony') audio.play('flare');
      if (e.type === 'summit_plant') audio.play('summit');
      if (e.type === 'partner_gift') audio.play('gift');
      if (e.type === 'thermos_brew') audio.play('tea');
      if (e.type === 'rope') { audio.play('shield'); hitStopT = Math.max(hitStopT, 0.055); }
      if (e.type === 'axe_save') { audio.play('shield'); hitStopT = Math.max(hitStopT, 0.055); }
      if (e.type === 'wind_warn') audio.play('wind_warn');
      if (e.type === 'wind_gust_start') audio.play('wind_gust');
      if (e.type === 'brace_on' || e.type === 'anchor_on') {
        if (!bracedThisFrame) { bracedThisFrame = true; audio.play('brace_on'); }
      }
      if (e.type === 'perfect_brace') { audio.play('perfect_brace'); hitStopT = Math.max(hitStopT, 0.03); }
      if (e.type === 'gap_leap') audio.play('gap_leap');
      if (e.type === 'clean_leap') audio.play('clean_leap');
      if (e.type === 'ice_brake') audio.play('ice_brake');
      if (e.type === 'shove_arrest') { audio.play('shove_arrest'); hitStopT = Math.max(hitStopT, 0.035); }
      if (e.type === 'serac_brace') { audio.play('shove_arrest'); hitStopT = Math.max(hitStopT, 0.045); }
      if (e.type === 'o2_breath') audio.play('oxygen');
      if (e.type === 'wind_shove') audio.play('gust');
      if (e.type === 'alpine_flow_on') audio.play('flow_on');
      if (e.type === 'boulder_shatter') audio.play('boulder_shatter');
      if (e.type === 'piton_save') { audio.play('piton_save'); hitStopT = Math.max(hitStopT, 0.055); }
      if (e.type === 'sunrise_break') {
        audio.play('sunrise_break');
        audio.music('summit');
        setTimeout(() => { if (mode === 'play') hud.radio('Рассвет! Последний шквал и трещина до вершины K2.', 4000); }, 700);
      }
      if (e.type === 'crumble_warn') audio.play('crumble_crack');
      if (e.type === 'crumble_drop') audio.play('crumble_fall');
      if (e.type === 'wind_shelter') audio.play('shelter');
      if (e.type === 'fork_choice') { audio.play('fork'); forkTransition(e); }
      if (e.type === 'slide') audio.play('slide');
      if (e.type === 'avalanche_warn') {
        audio.play('serac_warn');
        if (world.mountain === 'k2' && e.lane >= 1020) {
          hud.radio('Лавина на траверсе! Перепрыгивай провалы — вершина уже близко!', 3600);
        }
      }
      if (e.type === 'avalanche_end') audio.play('unlock');
      if (e.type === 'litter_streak') audio.play('unlock');
      if (e.type === 'o2_low') audio.play('beep');
      if (e.type === 'weather' && e.phase === 'clear' && e.from) audio.play('prayer_chime');
      if (e.type === 'progress' && e.lane === world.o2From) setTimeout(() => hud.toast('Кислород', 'баллон тает — новые лежат на тропе', 2400), 1900);
      if (e.type === 'progress' && world.queueLanes.size && e.lane === Math.min(...world.queueLanes) - 1) setTimeout(() => hud.toast(world.mountain === 'k2' ? 'Перила штурмового гребня' : 'Пробка на ступени Хиллари', 'проскочи в просвет между связками', 2200), 300);
      if (e.type === 'shield') { audio.play('shield'); hitStopT = Math.max(hitStopT, 0.055); }
      if (e.type === 'shield' || (e.type === 'rope' && e.borrowed)) {
        const left = e.left > 0 ? `в связке осталось верёвок: ${e.left}` : 'верёвки кончились — ищите новые на тропе';
        if (e.borrowed) hud.toast(`🪢 ${pName()} ${verb('удержал', 'удержала')} тебя!`, `верёвка из общей связки · ${left}`, 1800);
        else hud.toast('🪢 Верёвка спасла!', e.left > 0 ? `осталось верёвок: ${e.left}` : 'верёвки кончились — ищи новые на тропе', 1400);
      }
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
        audio.play(c === 'stream' ? 'splash' : c === 'crevasse' || c === 'crumble' || c === 'swept' || c === 'wind' || c === 'chasm' || c === 'hole' || c === 'chasm_shard' || c === 'wind_hole' ? 'fall' : c === 'serac' || c === 'avalanche' ? 'avalanche' : c === 'vulture' ? 'vulture' : c === 'oxygen' ? 'gasp' : 'hit');
      }
    }
  }

  const dbg = document.getElementById('debug');
  if (DEBUG) dbg.style.display = 'block';

  let last = performance.now(), fpsT = 0, fpsN = 0, camX = 0, camZ = 0, bellT = 0, rumbleT = 0, wasCovered = false;
  const projV = new THREE.Vector3(), apV = new THREE.Vector3();
  // off-screen partner pill: horizontal screen position of the partner (clamped), from the live camera
  function partnerEdgePx(p) {
    if (!p) return null;
    apV.set(p.x, 0.5, -p.lane).project(camera);
    return Math.max(150, Math.min(window.innerWidth - 150, (apV.x * 0.5 + 0.5) * window.innerWidth));
  }
  // [E / Shift] chip: resolved K2 action → screen pixels (clamped inside the viewport). The generic anchor stays silent.
  function projectActionPrompt() {
    const st = sim?.state;
    if (mode !== 'play' || world?.mountain !== 'k2' || !st?.alive || st.summited || game.paused || campGiftPause || kitPick || tutorialActive
      || st.pendingCamp || shell.visible() || summitUI.isOpen()) return null;
    const p = st.actionPrompt;
    if (!p?.kind || (p.kind !== 'leap' && p.kind !== 'brace') || !p.worldPos) return null;
    // silent through the 5-lane spawn runway (lanes 0..4) unless an explicit leap/brace beat is active
    if (!st.axeSeen && st.maxLane < 5 && p.kind !== 'leap' && p.kind !== 'brace') return null;
    // a leap chip floats neatly over the gap midpoint
    const isLeap = p.kind === 'leap';
    const x = isLeap ? (p.gapX ?? p.worldPos.x) : p.worldPos.x;
    const z = isLeap ? -(p.gapLane ?? ((st.lane + p.targetLane) / 2)) : p.worldPos.z;
    apV.set(x, (p.worldPos.y ?? 1.15) + 0.35, z).project(camera);
    if (apV.z > 1) return null;
    const W = window.innerWidth, H = window.innerHeight;
    const scale = st.modifiers?.axeCooldownScale || 1;
    const cdMax = (isLeap ? LEAP_CD : BRACE_CD) * scale;
    const cdVal = isLeap ? (st.leapCd ?? st.anchorCd) : (st.braceCd ?? 0);
    return {
      kind: p.kind,
      state: p.active ? 'active' : p.ready ? 'ready' : 'cool',
      cd: cdMax > 0 ? 1 - Math.min(1, Math.max(0, cdVal) / cdMax) : 1,
      px: Math.max(115, Math.min(W - 115, (apV.x * 0.5 + 0.5) * W)),
      py: Math.max(72, Math.min(H - 28, (0.5 - apV.y * 0.5) * H)),
    };
  }
  function update(dt) {
    if (game.paused || campGiftPause || kitPick || tutorialActive || summitUI.isOpen() || qaFreeze) return;
    if (partnerHold && mode === 'play') return; // «Вместе»: the partner paused, so the shared mountain waits
    if (qaGod && sim.state.alive) sim.state.invuln = Math.max(sim.state.invuln, 0.3);
    if (hitStopT > 0) { hitStopT = Math.max(0, hitStopT - dt); return; }
    if (mode === 'play') {
      if (bot && !sim.state.pendingCamp) { const d = bot.decide(dt); if (d) sim.input(d); }
      sim.step(dt * tgRate);
    } else {
      sim.state.t += dt; // keep the world moving behind menus
    }
    liveTrack();
    const events = sim.drain();
    togetherEvents(events);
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
    summitUI.setExplore(onSummitNow() && !game.paused, save.get().summitFound || [], { desk: window.innerWidth >= 820, mountain: world?.mountain });
    const partnerSnap = liveFrame();
    setHoldBanner(partnerHold && mode === 'play' && !game.paused);
    const steps = gdt > MAX_SUBSTEP ? Math.ceil(gdt / MAX_SUBSTEP) : 1;
    const subDt = gdt / steps;
    for (let i = 0; i < steps; i++) update(subDt);
    // keep the world lane cache flat on long K2 climbs: drop lanes far below every 16 lanes climbed
    if (world?.mountain === 'k2' && world.evictBefore && sim?.state) {
      const ln = sim.state.lane;
      if (ln < lastEvictLane) lastEvictLane = ln;
      else if (ln - lastEvictLane >= 16) {
        lastEvictLane = ln;
        // keep a band around a placed «Вместе» partner cached so rendering them never regenerates lanes
        const pl = liveOn() && partnerNow?.connected && partnerNow?.placed ? partnerNow.laneInt : null;
        if (pl != null) world.keepRange?.(pl - 6, pl + 6); else world.keepRange?.(null, null);
        world.evictBefore(ln - 36);
      }
    }
    const p1 = performance.now();
    if (wardrobe.isOpen) { hud.setZoneWind?.(null, false); wardrobe.frame(dt); audio.resumeFromDeath('menu'); return; }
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
      const brightLantern = !!sim.state.modifiers?.softensWhiteout;
      const rawK = Math.max(wxRaw ? wxRaw.k : 0, squallK);
      const wk = brightLantern ? rawK * 0.52 : rawK;
      view.setWeather(wxRaw ? { ...wxRaw, k: wk } : (wk > 0 ? { phase: 'whiteout', k: wk } : null));
      const [fNear, fFar] = fogRange();
      scene.fog.near = fNear - wk * (fNear - 13.8);
      scene.fog.far = fFar - wk * (fFar - 19.2);
      fogBase.lerp(fogTarget, Math.min(1, dt * 1.6));
      scene.fog.color.copy(fogBase).lerp(fogWhite, wk * 0.72);
      // avalanche: a continuous rumble while it rolls
      const ch = sim.state.chase;
      if (ch && ch.phase === 'run' && sim.state.alive && !game.paused && !campGiftPause) { rumbleT -= dt; if (rumbleT <= 0) { rumbleT = 0.75; audio.play('rumble', Math.max(0.2, 1 - (sim.state.lane - ch.front) / 8)); } }
      const v = view.update(game.paused || campGiftPause || tutorialActive ? 0 : gdt, sim.state.t);
      p2 = performance.now();
      // menus: frame her cleanly above the lower title dock
      const menu = mode !== 'play' && shell.visible();
      // summit: pull back for the arrival and the binoculars, then a slightly wider view while she explores
      const onTop = !menu && sim.state.summited;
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
      checkTutorialTrigger();
      hud.setActionPrompt(menu ? null : projectActionPrompt());
      hud.setZoneWind?.(!menu && !shell.visible() && mode === 'play' && world?.mountain === 'k2' && sim?.state?.alive ? sim.state.zoneWind : null, !!sim?.state?.windSheltered);
      renderer.render(scene, camera);
    } else {
      hud.setZoneWind?.(null, false);
    }
    if (QA_PERF) {
      const p3 = performance.now(); qaPf.upd += p1 - p0; qaPf.view += p2 - p1; qaPf.render += p3 - p2; qaPf.n++; qaPf.worst = Math.max(qaPf.worst, p3 - p0);
      if (!covered) { qaPf.calls += renderer.info.render.calls; qaPf.tris += renderer.info.render.triangles; }
    }
    if (PERF) {
      const p3 = performance.now(); pf.upd += p1 - p0; pf.view += p2 - p1; pf.render += p3 - p2; pf.n++; pf.worst = Math.max(pf.worst, p3 - p0); pf.calls += renderer.info.render.calls; pf.tris += renderer.info.render.triangles;
      if (pf.n === 120) { const vp = view.perf; console.warn(`PERF upd ${(pf.upd / pf.n).toFixed(2)} view ${(pf.view / pf.n).toFixed(2)} render ${(pf.render / pf.n).toFixed(2)} worst ${pf.worst.toFixed(1)} calls ${(pf.calls / pf.n).toFixed(0)} tris ${(pf.tris / pf.n / 1000).toFixed(0)}k builds ${vp.builds} avgBuild ${(vp.buildMs / Math.max(1, vp.builds)).toFixed(2)} maxBuild ${vp.buildMax.toFixed(1)} geos ${renderer.info.memory.geometries} progs ${renderer.info.programs.length}`); Object.assign(pf, { upd: 0, view: 0, render: 0, n: 0, worst: 0, calls: 0, tris: 0 }); Object.assign(vp, { builds: 0, buildMs: 0, buildMax: 0 }); }
    }
    if (!covered) hud.update(sim.state, world, liveOn() && mode === 'play' ? { on: true, partner: partnerSnap, edgePx: partnerEdgePx(partnerSnap), acc: PARTNER_ACC[save.rival()] } : null);
    // music: menu theme in menus, trail loop lower down, «Icy Heights» higher up + dramatic altitude score layer!
    const ch = sim.state.chase;
    const climbFrac = Math.min(1, Math.max(0, sim.state.lane / world.summitLane));
    audio.setIntensity(climbFrac, {
      avalanche: !!(ch && ch.phase === 'run'),
      o2Low: !!sim.state.o2Low,
      inPlay: world.mountain !== 'k2' && mode === 'play' && sim.state.alive && !game.paused && !sim.state.summited,
      dt,
    });
    if ((game.frames & 15) === 0) {
      setRouteLook(mode === 'play' || mode === 'title' ? world?.biomeAt?.(Math.round(sim.state.lane)) : null);
      if (mode === 'play') audio.music(sim.state.summited ? 'summit' : musicTierFor(sim.state.lane, world));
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
