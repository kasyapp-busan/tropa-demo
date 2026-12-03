// Pure, deterministic world model: the South Col route on Mount Everest, lane by lane.
// No three.js here so it can be unit-tested in node and used by the fairness solver and bots.
import { makeRng, hashSeed } from './rng.js';

export const COLS = 4;            // playable columns −4..4
export const DECO = 8;            // decorative columns out to ±8
export const WRAP = 26;           // moving things wrap over x ∈ [−13, 13)
export const BASE_ALT = 5364;
export const SUMMIT_ALT = 8848;
export const SUMMIT_LANE = 600;
export const M_PER_LANE = (SUMMIT_ALT - BASE_ALT) / SUMMIT_LANE; // ≈ 5.8 m
export const FLAG_6650_LANE = Math.round((6650 - BASE_ALT) / M_PER_LANE); // 222
export const SUMMIT_OPEN = new Date(2026, 11, 31); // 31 Dec 2026 (local)

export const K2_BASE_ALT = 3600;
export const K2_SUMMIT_ALT = 8611;
export const K2_SUMMIT_LANE = 520;
export const K2_M_PER_LANE = (K2_SUMMIT_ALT - K2_BASE_ALT) / K2_SUMMIT_LANE; // ≈ 9.64 m
export const K2_O2_FROM = 400;
export const K2_QUEUE_LANES = new Set([496, 498, 500]);
const K2_QUEUE_GAPS = new Set([495, 497, 499, 501]);

export function altitudeAt(lane, mountain = 'everest') {
  if (mountain === 'k2') return Math.round(K2_BASE_ALT + Math.max(0, Math.min(lane, K2_SUMMIT_LANE)) * K2_M_PER_LANE);
  return Math.round(BASE_ALT + Math.max(0, Math.min(lane, SUMMIT_LANE)) * M_PER_LANE);
}

// Route on the mountain. Camps are checkpoint lanes (safe, wide, tents).
export const BIOMES = [
  { id: 'base_camp', name: 'Базовый лагерь', from: -8, to: 45, sky: 'day', ground: 'moraine' },
  { id: 'icefall', name: 'Ледопад Кхумбу', from: 46, to: 120, sky: 'dawn', ground: 'ice' },
  { id: 'camp1', name: 'Лагерь I', from: 121, to: 124, sky: 'day', ground: 'snow', camp: true },
  { id: 'cwm', name: 'Западный цирк', from: 125, to: 180, sky: 'day', ground: 'snow' },
  { id: 'camp2', name: 'Лагерь II', from: 181, to: 184, sky: 'day', ground: 'moraine', camp: true },
  { id: 'lhotse', name: 'Стена Лхоцзе', from: 185, to: 312, sky: 'day', ground: 'blueice' },
  { id: 'camp3', name: 'Лагерь III', from: 313, to: 316, sky: 'late', ground: 'snow', camp: true },
  { id: 'yellow_band', name: 'Жёлтый пояс', from: 317, to: 445, sky: 'late', ground: 'yellowrock' },
  { id: 'south_col', name: 'Южное седло', from: 446, to: 450, sky: 'dusk', ground: 'scree', camp: true },
  { id: 'death_zone', name: 'Зона смерти', from: 451, to: 599, sky: 'night', ground: 'snow' },
  { id: 'summit', name: 'Вершина', from: 600, to: 640, sky: 'sunrise', ground: 'snow', camp: true },
];
export const GATE_LANE = 450; // last South Col lane; above it opens on 31 Dec
export const SOUTH_COL_LANE = 446; // Camp IV · South Col (~7 950 m) — unlocks K2
export const BALCONY_LANE = 523;   // The Balcony (~8 400 m) — campfire stove, summit flare & Sherpa guide
export const STARLIGHT_BAND = { from: 472, to: 514 }; // Death Zone starlight stepping stones (~8 100–8 350 m)
export const RIDGE_BAND = { from: 558, to: 582 };     // Knife-edge sunrise ridge (~8 600–8 740 m)
// Everest summit plateau: lanes 600..608 are a walkable snow dome; past it the mountain ends in open sky.
// Five things to find up there (lane, column). The partner waits with flowers; the tripod is the true top.
export const SUMMIT_TOP = 608;
export const SUMMIT_POIS = [
  { id: 'book',    lane: 602, x: -3 },
  { id: 'scope',   lane: 603, x: 3 },
  { id: 'tripod',  lane: 605, x: 0 },
  { id: 'lungta',  lane: 607, x: -2 },
  { id: 'partner', lane: 607, x: 2 },
];

// Everest camp checkpoints (only real camps, unlocked in the main menu as you reach them).
export const CHECKPOINTS = [
  { at: 121, name: 'Лагерь I' },
  { at: 181, name: 'Лагерь II' },
  { at: 313, name: 'Лагерь III' },
  { at: 446, name: 'Лагерь IV · Южное седло' },
];

// K2 (Chogori — Abruzzi Spur): higher-difficulty mountain with randomized mid-biomes, events & varying camps.
// Mid-route camps are injected dynamically at each rolled checkpointSpec (no phantom static camp bands).
export const K2_BASE_BIOMES = [
  { id: 'k2_base', name: 'Базовый лагерь K2', from: -8, to: 36, sky: 'k2_day', ground: 'moraine' },
  { id: 'abruzzi', name: 'Ребро Абруцци', from: 37, to: 119, sky: 'k2_day', ground: 'obsidian' },
  { id: 'house_chimney', name: 'Дымоход Хауса', from: 120, to: 199, sky: 'dawn', ground: 'granite' },
  { id: 'black_pyramid', name: 'Чёрная пирамида', from: 200, to: 309, sky: 'ridge', ground: 'obsidian' },
  { id: 'serac_field', name: 'Плечо K2', from: 310, to: 400, sky: 'k2_dusk', ground: 'blueice' },
  { id: 'bottleneck', name: 'Бутылочное горлышко', from: 401, to: 519, sky: 'night', ground: 'deepice' },
  { id: 'k2_summit', name: 'Вершина K2', from: 520, to: 560, sky: 'sunrise', ground: 'snow', camp: true },
];

// K2 camp bands (camps only; each run rolls a slight camp offset & style variant).
export const K2_CHECKPOINT_BANDS = [
  { band: 1, at: 116, jitter: [-6, 10], variants: [
    { name: 'Лагерь I · Ребро', style: 'tents' },
    { name: 'Лагерь I · Карниз', style: 'bivouac' },
    { name: 'Лагерь I · Полка', style: 'ledge' },
  ] },
  { band: 2, at: 196, jitter: [-10, 10], variants: [
    { name: 'Лагерь II', style: 'tents' },
    { name: 'Лагерь II · Дымоход', style: 'bivouac' },
    { name: 'Лагерь II · Карман', style: 'shrine' },
  ] },
  { band: 3, at: 306, jitter: [-12, 10], variants: [
    { name: 'Лагерь III', style: 'tents' },
    { name: 'Лагерь III · Пирамида', style: 'ledge' },
    { name: 'Лагерь III · Бивак', style: 'bivouac' },
  ] },
  { band: 4, at: 396, jitter: [-8, 6], variants: [
    { name: 'Лагерь IV · Плечо', style: 'tents' },
    { name: 'Лагерь IV · Бивак', style: 'bivouac' },
    { name: 'Лагерь IV · Плато', style: 'ledge' },
  ] },
];

// ---------- special set pieces (one per section) ----------
// Icefall: once per run an avalanche rolls up from behind at a seeded lane; climb CHASE_LEN rows to outrun it.
export const CHASE_LEN = 12;
// Death Zone: an oxygen tank that runs down; bottles on the trodden route refill it.
export const O2_FROM = GATE_LANE + 1;
export const O2_BOTTLE = 0.45;                     // a bottle refills a bit under half the tank
export const o2TankSeconds = (lane) => 40 - 8 * Math.max(0, Math.min(1, (lane - O2_FROM) / (SUMMIT_LANE - O2_FROM)));
// Hillary Step: three stop-and-go queues of climbers on the fixed rope, a calm rope lane between each.
export const QUEUE_LANES = new Set([588, 590, 592]);
const QUEUE_GAPS = new Set([587, 589, 591, 593]);
// Geneva Spur: the one stretch with weather. Whiteouts come and go; the clear window after one pays double flags.
export const STORM = { from: 384, to: 440 };
const WEATHER = [['clear', 7], ['calm', 5], ['warn', 2.5], ['whiteout', 9]];
const WEATHER_PERIOD = WEATHER.reduce((a, [, d]) => a + d, 0);
export function weatherAt(world, lane, t) {
  const storms = world.storms || [{ from: STORM.from, to: STORM.to, phase: world.stormPhase }];
  let active = null;
  for (const st of storms) if (lane >= st.from && lane <= st.to) { active = st; break; }
  if (!active) return null;
  let p = ((t + active.phase) % WEATHER_PERIOD + WEATHER_PERIOD) % WEATHER_PERIOD;
  for (let i = 0; i < WEATHER.length; i++) {
    const [phase, d] = WEATHER[i];
    if (p < d) {
      let k = 0; // whiteout strength 0..1 (clouds gather during 'warn', clear over the last 1.5 s)
      if (phase === 'warn') k = 0.3 * (p / d);
      if (phase === 'whiteout') k = Math.min(1, 0.3 + 0.7 * p / 1.2, (d - p) / 1.5);
      const nextPhase = WEATHER[(i + 1) % WEATHER.length][0];
      return { phase, nextPhase, k, left: d - p, dur: d };
    }
    p -= d;
  }
  return { phase: 'calm', nextPhase: 'warn', k: 0, left: 0, dur: 1 };
}
export function checkpointLanes(world) {
  if (world.checkpointSpecs) {
    return world.checkpointSpecs.map((c) => {
      let lane = c.at;
      for (let k = c.at; k < c.at + 15; k++) { const t = world.getLane(k).type; if (!DEADLY.has(t) && t !== 'gate_closed') { lane = k; break; } }
      return { ...c, lane, alt: world.altitudeAt(lane) };
    });
  }
  return CHECKPOINTS.map((c, i) => {
    let lane = c.at;
    for (let k = c.at; k < c.at + 15; k++) { const t = world.getLane(k).type; if (!DEADLY.has(t) && t !== 'gate_closed') { lane = k; break; } }
    return { band: i + 1, ...c, lane, alt: altitudeAt(lane) };
  });
}

export function biomeAt(lane, mountain = 'everest') {
  const list = mountain === 'k2' ? K2_BASE_BIOMES : BIOMES;
  for (const b of list) if (lane >= b.from && lane <= b.to) return b;
  return lane < 0 ? list[0] : list[list.length - 1];
}

// Difficulty 0..1 grows along the route (and a little inside each biome).
function difficulty(lane) {
  return Math.max(0, Math.min(1, lane / 420));
}

// Lane recipes per biome: [type, weight, params]
const RECIPES = {
  base_camp: [['safe', 4], ['yaks', 3], ['porters', 2], ['trekkers', 2], ['stream', 2]],
  icefall: [['safe_ice', 3], ['crevasse', 4], ['serac', 2], ['sherpas', 1]],
  cwm: [['safe', 3], ['crevasse_wide', 3], ['sherpas', 2], ['climbers', 2], ['stream', 1], ['slide', 1]],
  lhotse: [['rope', 3], ['falling_ice', 3], ['crevasse', 1], ['climbers', 2], ['safe_ice', 1], ['slide', 1]],
  yellow_band: [['rope', 2], ['climbers', 3], ['falling_rock', 3], ['safe_rock', 2], ['serac', 1]],
  // Death Zone: the Yellow Band's mix with night climbers and sliding ice instead of rocks; oxygen and two slower avalanches make it harder.
  death_zone: [['rope', 2], ['safe', 2], ['headlamps', 3], ['falling_ice', 3], ['serac', 1]],
  // K2 & randomized Karakoram biomes (lively moving-enemy pacing; chutes/wind/seracs act as crisp accents)
  k2_base: [['safe', 2], ['porters', 3], ['yaks', 3], ['stream', 2], ['snowballs', 2], ['chute', 1]],
  abruzzi: [['rope', 2], ['falling_rock', 3], ['climbers', 3], ['snowballs', 2], ['safe_rock', 1], ['chute', 1], ['wind', 1]],
  house_chimney: [['safe_rock', 2], ['climbers', 3], ['falling_rock', 3], ['crevasse', 2], ['snowballs', 2], ['chute', 1], ['rope', 1]],
  black_pyramid: [['safe_rock', 1], ['falling_rock', 3], ['snowballs', 3], ['climbers', 2], ['wind', 2], ['chute', 1], ['serac', 1], ['rope', 1]],
  blue_glacier: [['safe_ice', 1], ['slide', 2], ['crevasse', 3], ['snowballs', 3], ['falling_ice', 3], ['serac', 1]],
  karakoram_ridge: [['rope', 1], ['falling_rock', 3], ['snowballs', 3], ['climbers', 3], ['wind', 2], ['chute', 1], ['safe_rock', 1]],
  prayer_pass: [['safe', 2], ['yaks', 3], ['sherpas', 3], ['porters', 3], ['snowballs', 2], ['stream', 1]],
  serac_field: [['safe_ice', 1], ['falling_ice', 3], ['snowballs', 3], ['crevasse_wide', 3], ['slide', 2], ['serac', 2]],
  bottleneck: [['safe_ice', 1], ['headlamps', 3], ['falling_ice', 3], ['snowballs', 2], ['chute', 1], ['serac', 2], ['wind', 1], ['rope', 1]],
};
const DEADLY = new Set(['yaks', 'porters', 'trekkers', 'sherpas', 'climbers', 'headlamps', 'falling_ice', 'falling_rock', 'snowballs', 'chute', 'stream', 'crevasse', 'crevasse_wide', 'serac', 'wind', 'queue']);
const MOVING_TYPES = new Set(['yaks', 'porters', 'trekkers', 'sherpas', 'climbers', 'headlamps', 'falling_ice', 'falling_rock', 'snowballs', 'stream', 'crevasse', 'crevasse_wide', 'queue']);
const PASSIVE_HAZARDS = new Set(['chute', 'wind', 'serac']);
const CALM_SAFE = new Set(['safe', 'safe_ice', 'safe_rock', 'rope']);
const PLATFORM = new Set(['stream', 'crevasse', 'crevasse_wide']);
export const isPlatformLane = (t) => PLATFORM.has(t);
// glassy ice: a hop keeps sliding until a block, the edge, or the end of the ice field (crampons stop it)
export const isSlideLane = (t) => t === 'slide';

function weightedPick(rng, list) {
  let total = 0;
  for (const [, w] of list) total += w;
  let r = rng.next() * total;
  for (const item of list) { r -= item[1]; if (r <= 0) return item; }
  return list[list.length - 1];
}

const wrapX = (x) => ((((x + WRAP / 2) % WRAP) + WRAP) % WRAP) - WRAP / 2;

// Build K2's randomized per-run biome table, varying checkpoints, events & perturbed recipes.
function buildK2Layout(baseSeed) {
  const r = makeRng(baseSeed ^ 0x9e3779b9);
  const swapSpecs = [
    { from: 54, to: 102, choices: [
      { id: 'prayer_pass', name: 'Перевал Каракорума', sky: 'golden', ground: 'pass' },
      { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice' },
    ], p: 0.62 },
    { from: 132, to: 186, choices: [
      { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice' },
      { id: 'serac_field', name: 'Лабиринт сераков', sky: 'glacier', ground: 'ice' },
    ], p: 0.68 },
    { from: 220, to: 286, choices: [
      { id: 'karakoram_ridge', name: 'Нож Каракорума', sky: 'ridge', ground: 'obsidian' },
      { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice' },
    ], p: 0.68 },
    { from: 322, to: 382, choices: [
      { id: 'karakoram_ridge', name: 'Скальный гребень', sky: 'k2_dusk', ground: 'obsidian' },
      { id: 'prayer_pass', name: 'Алый перевал', sky: 'golden', ground: 'pass' },
    ], p: 0.62 },
  ];
  const overrides = [];
  for (const s of swapSpecs) {
    if (r.chance(s.p)) {
      const pick = r.pick(s.choices);
      const padA = r.int(0, 6), padB = r.int(0, 6);
      overrides.push({ ...pick, from: s.from + padA, to: s.to - padB });
    }
  }
  // guarantee at least 2 random biome swaps on every K2 run
  if (overrides.length < 2) {
    const s0 = swapSpecs[r.int(0, 1)], s1 = swapSpecs[r.int(2, 3)];
    if (!overrides.some((o) => o.from < 200)) overrides.push({ ...r.pick(s0.choices), from: s0.from, to: s0.to });
    if (!overrides.some((o) => o.from >= 200)) overrides.push({ ...r.pick(s1.choices), from: s1.from, to: s1.to });
  }
  // Varying checkpoints: roll variant + lane offset per altitude band; each owns a 3-lane camp (no phantom bands)
  const checkpointSpecs = K2_CHECKPOINT_BANDS.map((b) => {
    const v = r.pick(b.variants);
    const at = Math.max(20, Math.min(K2_SUMMIT_LANE - 24, b.at + r.int(b.jitter[0], b.jitter[1])));
    return { band: b.band, at, name: v.name, style: v.style };
  });
  const cpForced = new Set();
  const cpZone = new Map();
  for (const c of checkpointSpecs) {
    const baseB = biomeAt(c.at, 'k2');
    const campBiome = { id: 'k2_camp', name: c.name, sky: baseB.sky, ground: c.band % 2 ? 'snow' : 'moraine', camp: true, band: c.band };
    for (let k = 0; k < 3; k++) {
      cpForced.add(c.at + k);
      cpZone.set(c.at + k, campBiome);
    }
  }
  function worldBiomeAt(lane) {
    if (cpZone.has(lane)) return cpZone.get(lane);
    for (const o of overrides) if (lane >= o.from && lane <= o.to) return o;
    return biomeAt(lane, 'k2');
  }

  // Live Route Forks: twice per K2 run the trail physically splits left vs right, cleanly between camps
  const forks = [
    {
      idx: 0, lane: 130, len: 50, chosen: null,
      left:  { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice', tag: '← Синий ледник · ×2 флажки', flagBonus: 2 },
      right: { id: 'karakoram_ridge', name: 'Нож Каракорума', sky: 'ridge', ground: 'obsidian', tag: 'Нож Каракорума · без трещин →', flagBonus: 1 },
    },
    {
      idx: 1, lane: 242, len: 46, chosen: null,
      left:  { id: 'serac_field', name: 'Лабиринт сераков', sky: 'glacier', ground: 'ice', tag: '← Сераки · снаряжение', flagBonus: 1, bonusGear: true },
      right: { id: 'prayer_pass', name: 'Алый перевал', sky: 'golden', ground: 'pass', tag: 'Алый перевал · ×2 флажки →', flagBonus: 2 },
    },
  ];
  const forkLanes = new Set(forks.map((f) => f.lane));
  const avoidSpecial = (ln) => {
    let x = ln;
    while (cpForced.has(x) || forkLanes.has(x) || cpForced.has(x + 1)) x++;
    return x;
  };

  // Randomized events: 1–2 avalanche zones + 2 weather squall pockets + 3 supply caches (never colliding with camps/forks)
  const av1 = avoidSpecial(r.int(72, 102));
  const av2 = r.chance(0.75) ? avoidSpecial(r.int(215, 280)) : -1;
  const avalancheLanes = av2 > 0 ? [av1, av2] : [av1];
  const st1From = r.int(140, 235), st2From = r.int(330, 425);
  const storms = [
    { from: st1From, to: st1From + r.int(26, 38), phase: r.range(0, WEATHER_PERIOD) },
    { from: st2From, to: st2From + r.int(28, 42), phase: r.range(0, WEATHER_PERIOD) },
  ];
  const cacheLanes = new Set([avoidSpecial(r.int(50, 102)), avoidSpecial(r.int(160, 230)), avoidSpecial(r.int(320, 380))]);

  // Per-run enemy & lane recipe perturbation (boost active movers, never flood passive empty strips)
  const recipes = {};
  const extraPools = {
    k2_base: ['snowballs', 'sherpas'],
    abruzzi: ['snowballs', 'falling_ice'],
    house_chimney: ['snowballs', 'sherpas'],
    black_pyramid: ['snowballs', 'crevasse'],
    blue_glacier: ['falling_rock', 'climbers'],
    karakoram_ridge: ['falling_ice', 'sherpas'],
    prayer_pass: ['climbers', 'falling_rock'],
    serac_field: ['climbers', 'falling_rock'],
    bottleneck: ['snowballs', 'falling_rock'],
  };
  for (const [id, list] of Object.entries(RECIPES)) {
    const mod = list.map(([t, w]) => [t, Math.max(1, Math.round(w * r.range(0.65, 1.55)))]);
    if (extraPools[id] && r.chance(0.65)) mod.push([r.pick(extraPools[id]), r.int(1, 2)]);
    recipes[id] = mod;
  }
  const speedMul = r.range(0.95, 1.08);
  // Tasteful high-altitude memorials / resting silhouettes (non-scary voxel landmarks off the playable edge)
  const landmarks = new Map([
    [342, 'memorial_cairn'],
    [426, 'resting_climber'],
    [474, 'memorial_cairn'],
  ]);
  return { worldBiomeAt, overrides, checkpointSpecs, cpForced, cpZone, avalancheLanes, storms, cacheLanes, recipes, speedMul, forks, landmarks };
}

// ---------- lane generation ----------
export function createWorld(seed, opts = {}) {
  const mountain = opts.mountain === 'k2' ? 'k2' : 'everest';
  const isK2 = mountain === 'k2';
  const lanes = new Map();
  const baseSeed = typeof seed === 'number' ? seed : hashSeed(String(seed));
  const pickSeed = opts.pickupSeed == null ? baseSeed ^ 0x5bd1e995 : hashSeed(String(opts.pickupSeed));
  const now = opts.now || new Date();
  const summitLane = isK2 ? K2_SUMMIT_LANE : SUMMIT_LANE;
  const baseAlt = isK2 ? K2_BASE_ALT : BASE_ALT;
  const summitAlt = isK2 ? K2_SUMMIT_ALT : SUMMIT_ALT;
  const o2From = isK2 ? K2_O2_FROM : O2_FROM;
  const queueLanes = isK2 ? K2_QUEUE_LANES : QUEUE_LANES;
  const queueGaps = isK2 ? K2_QUEUE_GAPS : QUEUE_GAPS;
  const summitOpen = true; // Everest summit is open year-round (no 31 Dec restriction above South Col)
  const k2 = isK2 ? buildK2Layout(baseSeed) : null;
  const camps = isK2
    ? k2.checkpointSpecs.map((c) => ({ band: c.band, lane: c.at, name: c.name, key: `k2_${c.band}` }))
    : CHECKPOINTS.map((c, i) => ({ band: i + 1, lane: c.at, name: c.name, key: `everest_${i + 1}` }));
  const campByLane = new Map(camps.map((c) => [c.lane, c]));
  let partnerGifts = { ...(opts.partnerGifts || {}) };
  const worldBiomeAt = isK2 ? k2.worldBiomeAt : (n) => biomeAt(n, 'everest');
  const worldAltAt = (n) => altitudeAt(n, mountain);
  const worldO2Sec = (lane) => (isK2 ? 42 - 10 * Math.max(0, Math.min(1, (lane - o2From) / (summitLane - o2From))) : o2TankSeconds(lane));
  const YETI_FROM = isK2 ? -1 : (((baseSeed >>> 3) & 1) ? 26 + ((baseSeed >>> 5) % 50) : -1);
  const AVAL_LANE = isK2 ? k2.avalancheLanes[0] : (64 + ((baseSeed >>> 7) % 24)); // calm lane where Icefall avalanche starts
  const DZ_AVAL_LANE = !isK2 ? (528 + ((baseSeed >>> 13) % 16)) : -1;            // second sprint: Death Zone night avalanche past Balcony
  const GUIDE_LANE = !isK2 && ((baseSeed >>> 19) % 100) < 10 ? 110 + ((baseSeed >>> 9) % 440) : -1; // Lantern Sherpa shows up in ~1 run in 10
  const DZ_AVAL_EARLY = !isK2 ? (457 + ((baseSeed >>> 17) % 12)) : -1;          // first Death Zone sprint, just past South Col
  const avalancheLanes = isK2 ? k2.avalancheLanes : [AVAL_LANE, DZ_AVAL_EARLY, DZ_AVAL_LANE];
  const stormPhase = ((baseSeed >>> 11) % 1000) / 1000 * WEATHER_PERIOD;
  const storms = isK2 ? k2.storms : [{ from: STORM.from, to: STORM.to, phase: stormPhase }];
  // Guaranteed walkable column per safe lane (random walk) so static props never wall you in.
  const pathCol = new Map();
  function pathAt(lane) {
    if (lane <= 0) return 0;
    if (pathCol.has(lane)) return pathCol.get(lane);
    const prev = pathAt(lane - 1);
    const r = makeRng(baseSeed ^ Math.imul(lane, 2654435761));
    const maxC = isK2 ? COLS - 1 : COLS - 1;
    const next = Math.max(-maxC, Math.min(maxC, prev + r.int(-1, 1)));
    pathCol.set(lane, next);
    return next;
  }

  // the type a lane will get, without generating it (typeFor only reads earlier lanes, so no recursion)
  function peekType(m) {
    if (lanes.has(m) && lanes.get(m).type) return lanes.get(m).type; // (a lane mid-generation has no type yet)
    const r = makeRng(baseSeed ^ Math.imul(m + 7919, 2246822519));
    let t = typeFor(m, r, worldBiomeAt(m));
    if (!summitOpen && m > GATE_LANE) t = 'gate_closed';
    return t;
  }

  function typeFor(lane, rng, biome) {
    if (biome.camp) return 'camp';
    if (lane <= 2) return 'safe';
    if (!isK2 && lane === FLAG_6650_LANE) return 'rope_flag';
    if (!isK2 && lane === BALCONY_LANE) return 'safe';
    if (isK2 && k2.forks.some((f) => f.lane === lane)) return 'safe_rock';
    if (isK2 && k2.cpForced.has(lane)) return 'camp';
    if (isK2 && k2.cacheLanes.has(lane)) return 'safe_rock';
    if (queueLanes.has(lane)) return 'queue';
    if (queueGaps.has(lane)) return 'rope';
    if (avalancheLanes.includes(lane)) return isK2 ? 'safe_rock' : 'safe_ice';
    const recipe = (isK2 ? k2.recipes[biome.id] : RECIPES[biome.id]) || RECIPES.base_camp;
    // Never 4 deadly lanes in a row; after 2 deadly in a row, raise safe odds.
    const prev1 = lane > 0 ? getLane(lane - 1).type : 'safe';
    const prev2 = lane > 1 ? getLane(lane - 2).type : 'safe';
    const prev3 = lane > 2 ? getLane(lane - 3).type : 'safe';
    // Fewer breather safe lines the higher you climb (while keeping the 4-hazard hard cap intact).
    const altFrac = Math.max(0, Math.min(1, lane / summitLane));
    const safeMul = Math.max(0.06, (1 - altFrac) * (1 - altFrac));
    const scaledRecipe = safeMul < 0.99 ? recipe.map(([t, w, p]) => [t, CALM_SAFE.has(t) ? w * safeMul : w, p]) : recipe;
    let [type] = weightedPick(rng, scaledRecipe);
    // Runs of the same moving type read like real traffic ("roads"); never chain passive empty-looking hazards (chute/wind/serac).
    if (MOVING_TYPES.has(prev1) && rng.chance(0.35) && prev1 !== prev2 && recipe.some(([t]) => t === prev1)) type = prev1;
    // K2 anti-empty-strip pacing: never place passive hazards back-to-back, and guarantee a moving-enemy lane after 2 non-mover rows.
    if (isK2) {
      const movingChoices = recipe.filter(([t]) => MOVING_TYPES.has(t));
      const pickMover = () => (movingChoices.length ? weightedPick(rng, movingChoices)[0] : 'falling_rock');
      if (PASSIVE_HAZARDS.has(type) && PASSIVE_HAZARDS.has(prev1)) type = pickMover();
      const prevNoMover = !MOVING_TYPES.has(prev1) && prev1 !== 'camp' && !MOVING_TYPES.has(prev2) && prev2 !== 'camp';
      if (prevNoMover && !MOVING_TYPES.has(type) && type !== 'slide') type = pickMover();
    }
    // ice fields: always 2–3 glassy rows in a row (never leave a 1-row orphan right before a forced lane like 6 650 m or a camp)
    const nextForced = worldBiomeAt(lane + 1).camp || (!isK2 && (lane + 1 === FLAG_6650_LANE || lane + 1 === BALCONY_LANE)) || (!summitOpen && lane + 1 > GATE_LANE)
      || avalancheLanes.includes(lane + 1) || queueLanes.has(lane + 1) || queueGaps.has(lane + 1)
      || (isK2 && (k2.cpForced.has(lane + 1) || k2.cacheLanes.has(lane + 1) || k2.forks.some((f) => f.lane === lane + 1)));
    let iceRun = 0; for (const p of [prev1, prev2, prev3]) { if (p === 'slide') iceRun++; else break; }
    if (iceRun === 0 && type === 'slide' && nextForced) type = (biome.id === 'lhotse' || isK2) ? 'rope' : 'safe';
    else if (iceRun === 1) type = 'slide';
    else if (iceRun >= 2) { if (iceRun === 2 && rng.chance(0.4)) type = 'slide'; else if (type === 'slide') type = (biome.id === 'lhotse' || isK2) ? 'rope' : 'safe'; }
    // the avalanche run-out: no crevasses, seracs or chutes to wait for while it chases you
    for (const av of avalancheLanes) {
      if (lane > av && lane <= av + CHASE_LEN && (PLATFORM.has(type) || type === 'serac' || type === 'chute')) {
        type = rng.chance(0.45) ? (isK2 ? 'safe_rock' : 'safe_ice') : 'sherpas';
      }
    }
    // Never two calm rows in a row (a camp or the 6 650 m flag row counts as calm): swap in a hazard from this biome.
    // The same goes for the row just before a fixed calm row (camp, cache, avalanche start, queue gap…).
    const nextFixedCalm = nextForced && !queueLanes.has(lane + 1);
    if (CALM_SAFE.has(type) && (CALM_SAFE.has(prev1) || prev1 === 'camp' || prev1 === 'rope_flag' || nextFixedCalm)) {
      const chased = avalancheLanes.some((av) => lane > av && lane <= av + CHASE_LEN);
      const hazards = recipe.filter(([t]) => DEADLY.has(t) && !(chased && (PLATFORM.has(t) || t === 'serac' || t === 'chute')));
      type = hazards.length ? weightedPick(rng, hazards)[0] : 'sherpas';
    }
    // Hard cap: never 4 hazard lanes in a row (applied last so nothing overrides it).
    if (DEADLY.has(type) && DEADLY.has(prev1) && DEADLY.has(prev2) && DEADLY.has(prev3)) type = recipe.find(([t]) => !DEADLY.has(t))?.[0] || 'safe';
    return type;
  }

  function makeMovers(lane, type, rng, d) {
    if (type === 'queue') return makeQueue(lane, rng);
    const prevL = lane > 0 ? getLane(lane - 1) : null;
    // Always alternate direction on consecutive moving lanes so adjacent streams never phase-lock into an impassable wall
    const dir = (prevL && prevL.movers && prevL.dir) ? -prevL.dir : (rng.chance(0.5) ? 1 : -1);
    let spec = {
      yaks:        { kinds: ['yak', 'yak_light'], len: 1.5, gap: [2.5, 5.5], speed: [0.9, 1.6], group: [1, 3] },
      porters:     { kinds: ['porter'], len: 0.7, gap: [1.6, 3.6], speed: [0.7, 1.1], group: [1, 4] },
      trekkers:    { kinds: ['trekker_a', 'trekker_b', 'trekker_c'], len: 0.6, gap: [0.25, 0.4], speed: [0.65, 0.95], group: [3, 5], queue: true },
      sherpas:     { kinds: ['sherpa'], len: 0.7, gap: [4, 8], speed: [2.2, 3.2], group: [1, 1] },
      climbers:    { kinds: ['trekker_a', 'trekker_b', 'trekker_c', 'sherpa'], len: 0.6, gap: [0.3, 0.5], speed: [0.6, 0.95], group: [2, 4], queue: true },
      headlamps:   { kinds: ['climber_night'], len: 0.6, gap: [0.3, 0.5], speed: [0.55, 0.85], group: [2, 4], queue: true },
      falling_ice: { kinds: ['ice_chunk'], len: 0.8, gap: [3.5, 7], speed: [2.6, 4.0], group: [1, 2] },
      falling_rock:{ kinds: ['rock_chunk'], len: 0.7, gap: [3.5, 7], speed: [2.4, 3.6], group: [1, 2] },
      snowballs:   { kinds: ['snowball'], len: 0.85, gap: [3.2, 6.2], speed: [2.1, 3.3], group: [1, 2] },
      stream:      { kinds: ['ice_floe'], len: 1.6, gap: [1.2, 2.2], speed: [0.75, 1.3], group: [1, 1], platform: true },
      crevasse:    { kinds: ['ladder_short', 'ladder'], len: 2.0, gap: [1.4, 2.6], speed: [0.7, 1.2], group: [1, 1], platform: true },
      crevasse_wide:{ kinds: ['ladder'], len: 3.0, gap: [1.8, 3.0], speed: [0.65, 1.0], group: [1, 1], platform: true },
    }[type];
    if (!spec) return null;
    // Death Zone ice slides across like the Yellow Band rocks, tuned so its hazards alone match 7–8k (bot-measured); oxygen and avalanches add the rest
    if (!isK2 && lane >= O2_FROM && type === 'falling_ice') spec = { ...spec, speed: [2.0, 3.0], gap: [5, 9], group: [1, 1] };
    const spMul = isK2 ? k2.speedMul : 1;
    const speed = rng.range(spec.speed[0], spec.speed[1]) * (0.8 + 0.55 * d) * (spec.platform ? 1 : spMul); // keep platforms fair
    if (spec.platform) {
      // Even spacing so a ladder/floe always comes by soon (fairness)
      const kind0 = rng.pick(spec.kinds);
      const len = kind0 === 'ladder_short' ? 2.0 : kind0 === 'ladder' ? 3.0 : spec.len;
      const gap = rng.range(spec.gap[0], spec.gap[1]) * (1 - 0.2 * d);
      const count = Math.max(2, Math.floor(WRAP / (len + gap)));
      const spacing = WRAP / count;
      const x0 = rng.range(-WRAP / 2, WRAP / 2);
      const movers = [];
      for (let i = 0; i < count; i++) movers.push({ x0: x0 + i * spacing, len, kind: kind0 });
      return { dir, speed, movers, platform: true };
    }
    const movers = [];
    let x = rng.range(-WRAP / 2, WRAP / 2);
    const placed = [];
    let guard = 0;
    while (guard++ < 40) {
      const g = rng.int(spec.group[0], spec.group[1]);
      for (let i = 0; i < g; i++) {
        const kind = rng.pick(spec.kinds);
        const len = kind === 'ladder_short' ? 2.0 : kind === 'ladder' ? 3.0 : spec.len;
        movers.push({ x0: x, len, kind });
        placed.push(len);
        x += len + (spec.queue ? rng.range(spec.gap[0], spec.gap[1]) : 0.25);
      }
      x += spec.queue
        ? Math.max(2.4, rng.range(2.8, 4.4) * (1.2 - 0.25 * d))
        : Math.max(2.2, rng.range(spec.gap[0], spec.gap[1]) * (1.3 - 0.5 * d));
      const used = x - movers[0].x0;
      if (used > WRAP - 3) break;
    }
    // trim anything overlapping the wrap seam (keep at least a 2.4-cell seam pocket on moving hazard lanes)
    const start = movers[0].x0;
    const kept = movers.filter((m) => m.x0 + m.len - start <= WRAP - (spec.platform ? 1.2 : 2.4));
    return { dir, speed, movers: kept, platform: !!spec.platform };
  }

  // Hillary Step queue: a tight line of climbers with headlamps that shuffles forward a step, then stands.
  // Gaps between rope teams are the only way through.
  function makeQueue(n, rng) {
    const dir = n % 4 === 0 ? 1 : -1;
    const movers = [];
    let x = rng.range(-WRAP / 2, WRAP / 2);
    const start = x;
    for (;;) {
      const g = rng.int(3, 5);
      if (x + g * 0.86 - start > WRAP - 2.2) break;
      for (let i = 0; i < g; i++) { movers.push({ x0: x, len: 0.6, kind: 'climber_night' }); x += 0.86; }
      x += rng.range(2.0, 2.6); // the gap: a clear 2.2–2.8 cells between rope teams
    }
    const period = rng.range(1.7, 2.1), move = 0.55, step = rng.range(1.0, 1.25);
    return { dir, movers, platform: false, speed: step / period, stepper: { period, move, step, phase: rng.range(0, period) } };
  }

  // True if the checkpoint-to-checkpoint segment containing lane n has any void/chasm hazard (crevasse or stream).
  // In void-free stretches (e.g. Yellow Band, Death Zone, K2 Bottleneck), Sherpa rope spawns are redirected to hot tea.
  function segmentHasVoid(n) {
    if (n >= summitLane) return false;
    let segStart = 0, segEnd = summitLane;
    for (let i = 0; i < camps.length; i++) {
      const cl = camps[i].lane;
      if (cl <= n) segStart = cl;
      else { segEnd = cl; break; }
    }
    const seenBiomes = new Set();
    for (let m = Math.max(0, segStart); m < segEnd; m++) {
      const b = worldBiomeAt(m);
      if (b.camp || seenBiomes.has(b.id)) continue;
      seenBiomes.add(b.id);
      const recipe = (isK2 ? k2.recipes[b.id] : RECIPES[b.id]) || RECIPES.base_camp;
      if (recipe.some(([t, w]) => w > 0 && PLATFORM.has(t))) return true;
    }
    return false;
  }

  // Pickups are rolled from a per-run seed, not the route seed: the daily route keeps its hazards,
  // but flags, tea and gear land somewhere new every run. Uneven on purpose: little lines of flags,
  // empty stretches, and now and then something tempting out in the traffic.
  const PICKUPS = [ // [kind, chance per free cell, from lane]
    ['token_flag', 0.032, 1], ['tea_thermos', 0.0064, 1], ['litter', 0.018, 4],
    ['sherpa_rope', 0.0028, isK2 ? 18 : 31], ['crampons', 0.004, isK2 ? 60 : 111],
    ...(isK2 ? [['ice_axe_pickup', 0.0035, 36]] : []),
    ['o2_bottle', 0.01, o2From],
  ];
  function placePickups(lane, n, type, path, calm) {
    if (n <= 0 || PLATFORM.has(type) || type === 'queue' || type === 'gate_closed') return;
    const pr = makeRng(pickSeed ^ Math.imul(n + 104729, 2654435761));
    const hasVoid = segmentHasVoid(n);
    const k = calm ? 1 : 0.34;                       // survival gear mostly on calm rows
    const flagK = calm ? 0.65 : 1.25;                // flags reward bold crossings on hazard rows
    const free = []; for (let c = -COLS; c <= COLS; c++) if (!lane.obstacles.has(c)) free.push(c);
    if (pr.chance(0.055 * flagK) && free.length >= 3) { // tempting short line of flags (richer on traffic rows)
      const len = pr.int(2, 4), i0 = pr.int(0, Math.max(0, free.length - len));
      for (let i = i0; i < i0 + len && i < free.length; i++) if (free[i] - free[i0] === i - i0) lane.pickups.set(free[i], 'token_flag');
    }
    const mood = 0.4 + pr.next() * 1.4;              // some rows are generous, some bare
    for (const c of free) {
      if (lane.pickups.has(c)) continue;
      let r = pr.next();
      for (const [kind, p, from] of PICKUPS) {
        if (n < from) continue;
        const effKind = (kind === 'sherpa_rope' && !hasVoid) ? 'tea_thermos' : kind;
        const mul = kind === 'token_flag' ? flagK * mood : k;
        const q = p * mul;
        if (r < q) { lane.pickups.set(c, effKind); break; }
        r -= q;
      }
    }
    // K2 supply caches: guaranteed gear + flags on seeded supply lanes
    if (isK2 && calm && k2.cacheLanes.has(n)) {
      const gear = pr.pick(hasVoid ? ['ice_axe_pickup', 'sherpa_rope', 'crampons', 'tea_thermos'] : ['ice_axe_pickup', 'tea_thermos', 'crampons', 'tea_thermos']);
      lane.pickups.set(path, gear);
      for (const dc of [-1, 1]) if (Math.abs(path + dc) <= COLS && !lane.obstacles.has(path + dc)) lane.pickups.set(path + dc, 'token_flag');
    }
    // Death Zone / Bottleneck: one oxygen bottle on the trodden route per block, on a random calm lane of the block
    if (calm && n >= o2From && n < summitLane) {
      const o2Step = isK2 ? 10 : 12;
      const b0 = o2From + Math.floor((n - o2From) / o2Step) * o2Step;
      const from = b0 + makeRng(pickSeed ^ Math.imul(b0 + 3, 40503)).int(0, Math.min(5, o2Step - 2));
      let earlier = false; for (let m = from; m < n; m++) if (!DEADLY.has(getLane(m).type)) { earlier = true; break; }
      if ((n >= from && !earlier) || queueGaps.has(n)) lane.pickups.set(path, 'o2_bottle');
    }
  }

  function getLane(n) {
    if (lanes.has(n)) return lanes.get(n);
    const rng = makeRng(baseSeed ^ Math.imul(n + 7919, 2246822519));
    const biome = worldBiomeAt(n);
    const d = difficulty(isK2 ? n * 1.15 : n);
    const lane = { n, biome: biome.id, biomeName: biome.name, alt: worldAltAt(n), ground: biome.ground, sky: biome.sky, obstacles: new Map(), pickups: new Map(), fragile: new Set(), starlight: new Set(), deco: [], special: null };
    lanes.set(n, lane); // set early: typeFor reads previous lanes only
    let type = typeFor(n, rng, biome);
    if (!summitOpen && n > GATE_LANE) type = 'gate_closed';
    lane.type = type;

    const moving = makeMovers(n, type, rng, d);
    if (moving) Object.assign(lane, moving);

    if (type === 'serac') {
      // A serac collapse sweeps the lane fast; telegraphed by a warning flag + rumble.
      lane.period = rng.range(4.5, 7.0) * (1 - 0.25 * d);
      lane.phase = rng.range(0, lane.period);
      lane.warn = 1.25; // seconds of warning before the sweep
      lane.sweepSpeed = 14; // cells/s
      lane.dir = rng.chance(0.5) ? 1 : -1;
    }
    if (type === 'wind') {
      lane.period = rng.range(3.5, 5.5);
      lane.phase = rng.range(0, lane.period);
      lane.gust = 1.1;           // seconds a gust blows
      lane.warn = 0.9;
      lane.dir = rng.chance(0.5) ? 1 : -1;
    }
    if (type === 'chute') {
      // K2 vertical column rockfall/icefall chutes: 2–3 columns drop boulders after a 1.25 s warning telegraph.
      const count = rng.int(2, 3);
      const cols = [];
      for (let c = -COLS; c <= COLS; c++) cols.push(c);
      const picked = [];
      for (let i = 0; i < count && cols.length > 2; i++) {
        const idx = rng.int(0, cols.length - 1);
        picked.push(cols.splice(idx, 1)[0]);
      }
      lane.chutes = picked.map((col, i) => ({
        col,
        period: rng.range(3.3, 4.7),
        phase: rng.range(0, 4.5) + i * 0.9,
        warn: 1.25,
        fall: 0.55,
      }));
    }

    // Static obstacles on safe-ish lanes, never on the guaranteed path column.
    const staticKinds = {
      safe: biome.id === 'base_camp' || biome.id === 'k2_base' ? ['tent_orange', 'tent_yellow', 'boulder_a', 'boulder_b', 'gear_barrel', 'oxygen_stack', 'mani_stone', 'prayer_pole']
        : biome.id === 'prayer_pass' ? ['puja_chorten', 'mani_stone', 'prayer_pole', 'boulder_a']
        : biome.id === 'death_zone' ? ['boulder_a', 'boulder_c', 'oxygen_stack'] : ['boulder_a', 'boulder_b', 'gear_barrel', 'ice_block_a'],
      safe_ice: ['ice_block_a', 'ice_block_b', 'serac_tall', 'ice_block_a'],
      safe_rock: isK2 ? ['slate_boulder', 'boulder_c', 'boulder_a'] : ['crag_snow', 'boulder_a', 'boulder_c'],
      slide: ['ice_block_a', 'ice_block_b'],
      rope: isK2 ? ['rope_anchor', 'slate_boulder', 'ice_block_a'] : ['rope_anchor', 'ice_block_a', 'boulder_c'],
      rope_flag: ['rope_anchor', 'ice_block_a'],
      camp: biome.id === 'south_col' ? ['tent_orange', 'tent_yellow', 'oxygen_stack', 'boulder_c']
        : isK2 ? ['bivouac_tent', 'tent_orange', 'oxygen_stack', 'slate_boulder', 'gear_barrel']
        : ['tent_orange', 'tent_yellow', 'tent_mess', 'gear_barrel', 'oxygen_stack', 'puja_chorten'],
    }[type];
    const path = pathAt(n);
    if (type === 'slide') lane.ground = 'glass';
    if (staticKinds) {
      const density = type === 'camp' ? 0.32 : type === 'slide' ? 0.2 : 0.18 + 0.12 * d;
      for (let c = -COLS; c <= COLS; c++) {
        if (c === path || n <= 0 || (n <= 1 && Math.abs(c) <= 1)) continue;
        if (type === 'slide' && Math.abs(c) === COLS) continue; // the edges of an ice field are always free: a sure way up
        if (rng.chance(density)) {
          const kind = rng.pick(staticKinds);
          if (kind === 'tent_mess') { if (c < COLS && c + 1 !== path && !lane.obstacles.has(c)) { lane.obstacles.set(c, kind); lane.obstacles.set(c + 1, 'tent_mess_tail'); c++; } continue; }
          lane.obstacles.set(c, kind);
        }
      }
      // On K2, never leave a non-start calm/camp strip completely bare (guarantee at least 2 props off the path)
      if (isK2 && n > 2 && type !== 'slide' && lane.obstacles.size < 2) {
        const cands = [];
        for (let c = -COLS; c <= COLS; c++) if (c !== path && !lane.obstacles.has(c)) cands.push(c);
        while (lane.obstacles.size < 2 && cands.length) {
          const col = cands.splice(rng.int(0, cands.length - 1), 1)[0];
          const kind = rng.pick(staticKinds);
          if (kind !== 'tent_mess') lane.obstacles.set(col, kind);
        }
      }
    }
    // K2 tactical wind shelter: place 2 granite rocks on wind lanes so standing leeward blocks gusts
    if (isK2 && type === 'wind' && n > 3) {
      for (const c of [-3, 0, 3]) {
        const col = c + rng.int(-1, 1);
        if (Math.abs(col) <= COLS && col !== path && !lane.obstacles.has(col) && rng.chance(0.75)) {
          lane.obstacles.set(col, 'slate_boulder');
        }
      }
    }
    // K2 House's Chimney / narrow ridge walls: edge columns close in with rock walls on select rows
    if (isK2 && (biome.id === 'house_chimney' || biome.id === 'karakoram_ridge') && staticKinds && n > 4 && type !== 'camp' && type !== 'slide') {
      for (const edge of [-COLS, COLS]) {
        if (edge !== path && !lane.obstacles.has(edge) && rng.chance(0.65)) lane.obstacles.set(edge, 'slate_boulder');
      }
    }
    // Banks: the rows right before/after a crevasse or stream stay clear, so stepping off a ladder or floe
    // (forward or back) is never blocked by a rock or ice block.
    const below = n > 0 ? peekType(n - 1) : 'safe', above = n > 0 ? peekType(n + 1) : 'safe';
    const isBank = !PLATFORM.has(type) && n > 0 && (PLATFORM.has(below) || PLATFORM.has(above) || (type !== 'slide' && (below === 'slide' || above === 'slide')));
    if (isBank) {
      for (const c of [...lane.obstacles.keys()]) if (Math.abs(c) <= COLS) lane.obstacles.delete(c);
    }
    // K2 crumbling snow cornices: fragile tiles on steep rock/ridge/bottleneck rows (never on camps, checkpoints, or banks)
    if (isK2 && staticKinds && type !== 'camp' && type !== 'slide' && !isBank && n > 40 && !k2.cpForced.has(n) && ['abruzzi', 'black_pyramid', 'karakoram_ridge', 'serac_field', 'bottleneck'].includes(biome.id)) {
      if (rng.chance(0.45)) {
        for (let c = -COLS; c <= COLS; c++) {
          if (lane.obstacles.has(c)) continue;
          if (c === path && !rng.chance(0.28)) continue; // keep path mostly solid, sometimes exciting
          if (rng.chance(0.32)) lane.fragile.add(c);
        }
      }
    }
    placePickups(lane, n, type, path, !!staticKinds);
    const campMeta = campByLane.get(n);
    if (campMeta) {
      lane.campBand = campMeta.band;
      lane.campKey = campMeta.key;
      lane.campName = campMeta.name;
      lane.campEntry = true;
      applyCampGift(lane, campMeta);
    } else if (biome.camp) {
      const bandIdx = isK2 ? biome.band : { camp1: 1, camp2: 2, camp3: 3, south_col: 4 }[biome.id];
      if (bandIdx) {
        const cm = camps[bandIdx - 1];
        if (cm) { lane.campBand = cm.band; lane.campKey = cm.key; lane.campName = cm.name; }
      }
    }
    if (type === 'rope_flag') lane.special = 'flag_6650';
    if (isK2) {
      const fk = k2.forks.find((f) => f.lane === n);
      if (fk) {
        lane.special = 'fork'; lane.fork = fk;
        lane.obstacles.clear(); lane.fragile.clear();
      }
      if (k2.landmarks.has(n)) lane.landmark = k2.landmarks.get(n);
    } else {
      // Everest Death Zone respectful historical landmarks (Green Boots ~8 500 m + memorial cairn)
      if (n === 540) lane.landmark = 'resting_climber';
      if (n === 498) lane.landmark = 'memorial_cairn';
    }
    if (!isK2 && n === BALCONY_LANE) {
      lane.special = 'balcony';
      lane.obstacles.clear();
      // Place glowing campfire stove right beside the guaranteed path (never blocking it)
      const stoveCol = path >= 2 ? path - 1 : path + 1;
      lane.balconyStoveX = stoveCol;
      lane.obstacles.set(stoveCol, 'camp_stove');
    }
    // Everest Death Zone Starlight Stepping Stones (8 100–8 350 m): glowing safe tiles that pause O2 drain & chime
    if (!isK2 && n >= STARLIGHT_BAND.from && n <= STARLIGHT_BAND.to && staticKinds && !PLATFORM.has(type) && type !== 'camp' && type !== 'gate_closed' && rng.chance(0.55)) {
      lane.starlight.add(path);
      const altC = path + (rng.chance(0.5) ? 1 : -1);
      if (Math.abs(altC) <= COLS && !lane.obstacles.has(altC) && rng.chance(0.45)) lane.starlight.add(altC);
    }
    // Everest Knife-Edge Sunrise Ridge (8 600–8 740 m): dramatic rose-gold sky transition & cloud drop-offs on both sides
    if (!isK2 && n >= RIDGE_BAND.from && n <= RIDGE_BAND.to) {
      lane.ridge = true;
      if (n >= RIDGE_BAND.from + 12) lane.sky = 'dusk';
    }
    // Everest Geneva Spur Golden Sherpa Yak: friendly bonus yak trotting on one calm spur lane during clear sunbreaks!
    const GOLDEN_YAK_LANE = !isK2 ? (STORM.from + 12 + ((baseSeed >>> 9) % 24)) : -1;
    if (!isK2 && n === GOLDEN_YAK_LANE && !PLATFORM.has(type) && type !== 'serac' && type !== 'camp' && !lane.special) {
      lane.goldenYak = { dir: rng.chance(0.5) ? 1 : -1, speed: 1.35, x0: rng.range(-4, 4) };
    }
    if (!isK2 && n === 3) lane.special = 'dog';
    if (!isK2 && n === -3) { lane.obstacles.set(2, 'snowman'); lane.pickups.delete(2); } // Easter egg: a snowman below Base Camp (hug = bump)
    if (n === summitLane) lane.special = 'summit';
    // Everest summit plateau: a clean snow dome with five things to find, then nothing but sky
    if (!isK2 && n >= summitLane) {
      lane.obstacles.clear(); lane.pickups.clear(); lane.fragile.clear(); lane.starlight.clear(); lane.deco = [];
      lane.partnerGift = null; lane.ground = 'snow';
      if (n > SUMMIT_TOP) lane.summitVoid = true;
      else {
        lane.summitZone = true;
        for (const p of SUMMIT_POIS) if (p.lane === n) lane.obstacles.set(p.x, 'summit_' + p.id);
      }
    }
    if (type === 'gate_closed' && n === GATE_LANE + 1) lane.special = 'gate';
    // Easter egg: on about half the Everest routes a yeti waits on the first solid lane at/after YETI_FROM
    if (YETI_FROM > 0 && n >= YETI_FROM && n < YETI_FROM + 8 && !PLATFORM.has(type) && type !== 'camp' && !lane.special) {
      let earlier = false;
      for (let k = YETI_FROM; k < n; k++) if (getLane(k).special === 'yeti') { earlier = true; break; }
      if (!earlier) lane.special = 'yeti';
    }

    // Decorative columns beyond the playable area: sparser for visual focus, never on cross-traffic lanes
    const hasCrossTraffic = (lane.movers && !lane.platform) || lane.type === 'serac';
    if (!hasCrossTraffic) {
      for (let c = COLS + 1; c <= DECO; c++) {
        for (const side of [-1, 1]) {
          if (rng.chance(0.24)) lane.deco.push({ x: side * c, kind: rng.pick(decoFor(biome.id, type)) });
        }
      }
    }
    return lane;
  }

  // Per-world signposts for K2 (reflecting randomized biomes & varying checkpoints!)
  let signs = null;
  if (isK2) {
    signs = new Map([
      [1, { text: 'K2 · 3 600 м', side: 1, color: '#182744', big: true }],
      [37, { text: 'Ребро Абруцци', side: -1, color: '#5E6690' }],
      [120, { text: 'Дымоход Хауса', side: 1, color: '#5E6690' }],
      [200, { text: 'Чёрная пирамида', side: -1, color: '#3B4254' }],
      [310, { text: 'Плечо K2', side: 1, color: '#5B8FD0' }],
      [401, { text: 'Бутылочное горлышко', side: -1, color: '#7A2338' }],
      [K2_SUMMIT_LANE, { text: 'Вершина K2 · 8 611 м', side: 1, color: '#F2C872', big: true }],
    ]);
    for (const o of k2.overrides) signs.set(o.from, { text: o.name, side: o.from % 2 ? 1 : -1, color: o.id === 'blue_glacier' ? '#4A9CD6' : o.id === 'prayer_pass' ? '#D98E4A' : '#3E4663' });
    for (const c of k2.checkpointSpecs) signs.set(c.at, { text: `${c.name} · ${altitudeAt(c.at, 'k2')} м`, side: c.band % 2 ? -1 : 1, color: '#C84664' });
  }

  // Live Route Fork selection on K2: dynamically rewrites the upcoming 56-lane stretch into the chosen branch!
  function chooseFork(forkIdx, side) {
    if (!isK2) return null;
    const fk = k2.forks[forkIdx];
    if (!fk || fk.chosen) return null;
    const branch = side === 'left' ? fk.left : fk.right;
    fk.chosen = side;
    // Remove any overlapping overrides inside the fork window and push the chosen branch on top
    for (let i = k2.overrides.length - 1; i >= 0; i--) {
      const o = k2.overrides[i];
      if (o.from <= fk.lane + fk.len && o.to >= fk.lane + 1) k2.overrides.splice(i, 1);
    }
    k2.overrides.unshift({ id: branch.id, name: branch.name, sky: branch.sky, ground: branch.ground, from: fk.lane + 1, to: fk.lane + fk.len, flagBonus: branch.flagBonus || 1 });
    if (branch.bonusGear) k2.cacheLanes.add(fk.lane + 14);
    // Clear any cached lanes above the fork so they regenerate with the chosen biome immediately
    for (const ln of [...lanes.keys()]) if (ln > fk.lane) lanes.delete(ln);
    signs?.set(fk.lane + 1, { text: branch.name, side: side === 'left' ? -1 : 1, color: branch.flagBonus > 1 ? '#E9C24F' : '#5B8FD0' });
    return branch;
  }

  function applyCampGift(lane, campMeta) {
    const g = partnerGifts?.[campMeta.key];
    if (!g || g.thanked) { lane.partnerGift = null; return; }
    const path = pathAt(campMeta.lane);
    const candidates = [path + 1, path - 1, path + 2, path - 2, path];
    let col = path;
    for (const c of candidates) {
      if (Math.abs(c) <= COLS && !lane.obstacles.has(c)) { col = c; break; }
    }
    lane.pickups.delete(col);
    lane.partnerGift = {
      key: campMeta.key,
      col,
      from: g.from,
      kind: g.kind,
      note: g.note || '',
      at: g.at || 0,
      campName: campMeta.name,
    };
  }

  function attachPartnerGifts(giftsMap) {
    partnerGifts = { ...(giftsMap || {}) };
    const touched = [];
    for (const cm of camps) {
      const existing = lanes.get(cm.lane);
      if (existing) {
        applyCampGift(existing, cm);
        touched.push(cm.lane);
      }
    }
    return touched;
  }

  function flagBonusAt(lane) {
    if (!isK2) return 1;
    const b = worldBiomeAt(lane);
    return b.flagBonus || 1;
  }

  return {
    mountain, baseAlt, summitAlt, summitLane, o2From, queueLanes,
    summitTop: isK2 ? summitLane + 6 : SUMMIT_TOP,
    getLane, pathAt, biomeAt: worldBiomeAt, altitudeAt: worldAltAt, o2TankSeconds: worldO2Sec, segmentHasVoid,
    summitOpen, seed: baseSeed, yetiFrom: YETI_FROM,
    avalancheLane: AVAL_LANE, avalancheLanes, guideLane: GUIDE_LANE, stormPhase, storms,
    checkpointSpecs: isK2 ? k2.checkpointSpecs : null,
    camps, attachPartnerGifts,
    signs,
    overrides: isK2 ? k2.overrides : [],
    forks: isK2 ? k2.forks : [],
    chooseFork, flagBonusAt,
  };
}

function decoFor(biome, type) {
  if (biome === 'base_camp' || biome === 'k2_base') return ['boulder_a', 'boulder_b', 'boulder_c', 'tent_orange', 'tent_yellow', 'prayer_pole', 'mani_stone'];
  if (biome === 'prayer_pass') return ['puja_chorten', 'mani_stone', 'prayer_pole', 'boulder_a', 'tent_yellow'];
  if (biome === 'icefall' || biome === 'lhotse' || biome === 'blue_glacier' || biome === 'serac_field' || biome === 'bottleneck') return ['ice_block_a', 'ice_block_b', 'serac_tall', 'serac_tall'];
  if (biome === 'abruzzi' || biome === 'house_chimney' || biome === 'black_pyramid' || biome === 'karakoram_ridge') return ['slate_boulder', 'boulder_c', 'slate_boulder', 'ice_block_b'];
  if (biome === 'yellow_band') return ['crag_snow', 'boulder_a', 'boulder_c'];
  return ['boulder_a', 'boulder_b', 'ice_block_a', 'serac_tall'];
}

// ---------- dynamic queries (time-based, analytic) ----------
export function moverX(lane, m, t) {
  return wrapX(m.x0 + lane.dir * (lane.stepper ? stepDisp(lane.stepper, t) : lane.speed * t));
}
// stop-and-go: shuffle `step` cells over `move` seconds (eased), then stand for the rest of the period
function stepDisp(st, t) {
  const u = (t + st.phase) / st.period, k = Math.floor(u), f = Math.min(1, (u - k) * st.period / st.move);
  return (k + f * f * (3 - 2 * f)) * st.step;
}
export const queueMoving = (lane, t) => ((((t + lane.stepper.phase) % lane.stepper.period) + lane.stepper.period) % lane.stepper.period) < lane.stepper.move;

// Deadly overlap with moving things at column-float x (player half-width 0.32)
export function hazardAt(lane, x, t, moversOnly = false) {
  if (!lane) return null;
  const half = 0.30;
  if (lane.movers && !lane.platform) {
    for (const m of lane.movers) {
      const mx = moverX(lane, m, t);
      // mover spans [mx, mx+len) in its travel direction
      const a = lane.dir > 0 ? mx - m.len : mx;
      const b = lane.dir > 0 ? mx : mx + m.len;
      if (x + half > a + 0.08 && x - half < b - 0.08) return m.kind;
    }
  }
  if (moversOnly) return null; // a row held by the Lantern Sherpa: stopped climbers still block, seracs and boulders wait
  if (lane.type === 'serac') {
    const s = seracState(lane, t);
    if (s.sweeping && Math.abs(x - s.x) < 1.1) return 'serac';
  }
  if (lane.type === 'chute' && lane.chutes) {
    for (const ch of lane.chutes) {
      const st = chuteState(ch, t);
      if (st.falling && st.progress >= 0.4 && st.progress <= 0.95 && Math.abs(x - ch.col) < 0.56) return 'chute_boulder';
    }
  }
  return null;
}

// Close call ("Близко!"): returns hazard kind if a moving hazard/serac/boulder passed just beside x without hitting
export function nearMissAt(lane, x, t) {
  if (!lane || hazardAt(lane, x, t)) return null;
  const half = 0.30, margin = 0.42;
  if (lane.movers && !lane.platform) {
    if (lane.stepper && !queueMoving(lane, t)) return null; // never trigger beside stationary Hillary Step climbers
    for (const m of lane.movers) {
      const mx = moverX(lane, m, t);
      const a = lane.dir > 0 ? mx - m.len : mx;
      const b = lane.dir > 0 ? mx : mx + m.len;
      if (x + half + margin > a + 0.08 && x - half - margin < b - 0.08) return m.kind;
    }
  }
  if (lane.type === 'serac') {
    const s = seracState(lane, t);
    if (s.sweeping && Math.abs(x - s.x) < 1.85) return 'serac';
  }
  if (lane.type === 'chute' && lane.chutes) {
    for (const ch of lane.chutes) {
      const st = chuteState(ch, t);
      if (st.falling && st.progress >= 0.4 && st.progress <= 0.95 && Math.abs(x - ch.col) < 1.05) return 'chute_boulder';
    }
  }
  return null;
}

export function chuteState(ch, t) {
  const p = ((t + ch.phase) % ch.period + ch.period) % ch.period;
  const warnStart = ch.period - ch.warn - ch.fall;
  const warning = p >= warnStart && p < warnStart + ch.warn;
  const falling = p >= warnStart + ch.warn;
  const progress = falling ? (p - (warnStart + ch.warn)) / ch.fall : warning ? (p - warnStart) / ch.warn : 0;
  return { warning, falling, progress };
}

// Platform under x (for crevasse ladders / ice floes); returns the mover or null.
export function platformAt(lane, x, t, tol = 0.12) {
  if (!lane || !lane.platform) return null;
  for (const m of lane.movers) {
    const mx = moverX(lane, m, t);
    const a = lane.dir > 0 ? mx - m.len : mx;
    const b = lane.dir > 0 ? mx : mx + m.len;
    if (x >= a - tol && x <= b + tol) return m;
  }
  return null;
}
// extent [a, b] of a platform mover right now
export function platformSpan(lane, m, t) {
  const mx = moverX(lane, m, t);
  return lane.dir > 0 ? [mx - m.len, mx] : [mx, mx + m.len];
}

export function seracState(lane, t) {
  const p = ((t + lane.phase) % lane.period + lane.period) % lane.period;
  const sweepDur = (WRAP + 4) / lane.sweepSpeed;
  const warnStart = lane.period - lane.warn - sweepDur;
  const warning = p >= warnStart && p < warnStart + lane.warn;
  const sweeping = p >= warnStart + lane.warn;
  const sp = p - (warnStart + lane.warn);
  const x = lane.dir > 0 ? -WRAP / 2 - 2 + sp * lane.sweepSpeed : WRAP / 2 + 2 - sp * lane.sweepSpeed;
  return { warning, sweeping, x, phase: p };
}

export function windState(lane, t) {
  const p = ((t + lane.phase) % lane.period + lane.period) % lane.period;
  const gustStart = lane.period - lane.gust;
  return { warning: p >= gustStart - lane.warn && p < gustStart, blowing: p >= gustStart, dir: lane.dir };
}

export const isDeadlyType = (t) => DEADLY.has(t);

// Find a strictly calm, obstacle-free, non-fragile landing tile for K2 Bold Shortcut.
// Never lands on hazards/wind/slide/crevasse/avalanche, and never skips over an upcoming camp or unchosen fork.
export function findSafeShortcutTarget(world, fromLane) {
  if (!world) return null;
  const summitLane = world.summitLane ?? K2_SUMMIT_LANE;
  const nextCamp = world.camps?.find((c) => c.lane > fromLane)?.lane;
  const nextFork = world.forks?.find((f) => !f.chosen && f.lane > fromLane)?.lane;
  let maxTarget = summitLane - 8;
  if (nextCamp) maxTarget = Math.min(maxTarget, nextCamp - 2);
  if (nextFork) maxTarget = Math.min(maxTarget, nextFork - 1);
  const minTarget = fromLane + 4;
  if (maxTarget < minTarget) return null;

  const want = Math.max(minTarget, Math.min(maxTarget, fromLane + 18));
  const CALM = new Set(['safe', 'safe_ice', 'safe_rock', 'rope', 'camp']);
  const maxDist = Math.max(want - minTarget, maxTarget - want);
  for (let d = 0; d <= maxDist; d++) {
    const cands = d === 0 ? [want] : [want + d, want - d];
    for (const cand of cands) {
      if (cand < minTarget || cand > maxTarget) continue;
      if (world.avalancheLanes?.includes(cand)) continue;
      const L = world.getLane(cand);
      if (!CALM.has(L.type)) continue;
      const pathX = world.pathAt(cand);
      const colOrder = [pathX];
      for (const dx of [1, -1, 2, -2, 3, -3, 4, -4]) {
        if (Math.abs(pathX + dx) <= COLS) colOrder.push(pathX + dx);
      }
      for (const x of colOrder) {
        if (!L.obstacles.has(x) && !L.fragile?.has(x)) return { lane: cand, x };
      }
    }
  }
  return null;
}
