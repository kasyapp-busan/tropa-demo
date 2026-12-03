// K2 (Chogori — Abruzzi Spur) mountain adapter: 1,200-lane / 6-chapter / 5-camp adventure skeleton.
// Adheres to the shared Mountain Route Adapter interface (no three.js, no imports from world.js).
import { makeRng } from '../rng.js';

export const K2_BASE_ALT = 3600;
export const K2_SUMMIT_ALT = 8611;
export const K2_SUMMIT_LANE = 1200;
export const K2_SUMMIT_TOP = 1208; // interactive K2 summit plateau: 1200..1208, open sky above
export const K2_M_PER_LANE = (K2_SUMMIT_ALT - K2_BASE_ALT) / K2_SUMMIT_LANE; // ≈ 4.18 m
export const K2_O2_FROM = 800;     // Chapter 5: Death Zone & The Bottleneck (above Camp IV)
export const K2_O2_STEP = 10;
export const K2_SUNRISE_FROM = 1175; // Final 25 lanes: golden sunrise break before the summit
export const K2_CHUNK_SIZE = 10;   // Chunk alignment unit for fork invalidation & encounter chunks

export const K2_QUEUE_LANES = new Set([1152, 1154, 1156]);
export const K2_QUEUE_GAPS = new Set([1151, 1153, 1155, 1157]);

const WEATHER = [['clear', 7], ['calm', 5], ['warn', 2.5], ['whiteout', 9]];
const WEATHER_PERIOD = WEATHER.reduce((a, [, d]) => a + d, 0);

// 6 Kishōtenketsu chapters across 1,200 lanes
export const K2_CHAPTERS = [
  { id: 'baltoro_approach',      chapter: 1, name: 'Ледник Балторо',              from: 0,    to: 180,  campBand: 1 },
  { id: 'abruzzi_chimney',       chapter: 2, name: 'Ребро Абруцци и Дымоход',     from: 180,  to: 380,  campBand: 2 },
  { id: 'black_pyramid',         chapter: 3, name: 'Чёрная пирамида',             from: 380,  to: 580,  campBand: 3 },
  { id: 'shoulder_icefields',    chapter: 4, name: 'Плечо и Ледяные поля',        from: 580,  to: 800,  campBand: 4 },
  { id: 'death_zone_bottleneck', chapter: 5, name: 'Зона смерти и Горлышко',      from: 800,  to: 1020, campBand: 5 },
  { id: 'traverse_sunrise_push', chapter: 6, name: 'Траверс и рассветный штурм',  from: 1020, to: 1200, campBand: null },
];

// Base biome spans across 1,200 lanes (using biome IDs supported by view.js / sky.js / facts.js).
// Mid-route camps are injected dynamically at each rolled checkpointSpec (no phantom static camp bands).
export const K2_BASE_BIOMES = [
  { id: 'k2_base',       name: 'Базовый лагерь K2',   from: -8,   to: 60,   sky: 'k2_day',  ground: 'moraine',  chapter: 1 },
  { id: 'abruzzi',       name: 'Ребро Абруцци',       from: 61,   to: 240,  sky: 'k2_day',  ground: 'obsidian', chapter: 1 },
  { id: 'house_chimney', name: 'Дымоход Хауса',       from: 241,  to: 380,  sky: 'dawn',    ground: 'granite',  chapter: 2 },
  { id: 'black_pyramid', name: 'Чёрная пирамида',     from: 381,  to: 580,  sky: 'ridge',   ground: 'obsidian', chapter: 3 },
  { id: 'serac_field',   name: 'Плечо K2',            from: 581,  to: 800,  sky: 'k2_dusk', ground: 'blueice',  chapter: 4 },
  { id: 'bottleneck',    name: 'Бутылочное горлышко', from: 801,  to: 1199, sky: 'night',   ground: 'deepice',  chapter: 5 },
  { id: 'k2_summit',     name: 'Вершина K2',          from: 1200, to: 1240, sky: 'sunrise', ground: 'snow',     camp: true, chapter: 6 },
];

// 5 K2 camp bands mapping 1-to-1 to k2_1..k2_5 gift keys (each owns a 3-lane camp before chapter end).
export const K2_CHECKPOINT_BANDS = [
  { band: 1, chapter: 1, at: 174, jitter: [-6, 4], variants: [
    { name: 'Лагерь I · Балторо', style: 'tents' },
    { name: 'Лагерь I · Ребро', style: 'bivouac' },
    { name: 'Лагерь I · Карниз', style: 'ledge' },
  ] },
  { band: 2, chapter: 2, at: 374, jitter: [-8, 4], variants: [
    { name: 'Лагерь II', style: 'tents' },
    { name: 'Лагерь II · Дымоход', style: 'bivouac' },
    { name: 'Лагерь II · Карман', style: 'shrine' },
  ] },
  { band: 3, chapter: 3, at: 574, jitter: [-8, 4], variants: [
    { name: 'Лагерь III', style: 'tents' },
    { name: 'Лагерь III · Пирамида', style: 'ledge' },
    { name: 'Лагерь III · Бивак', style: 'bivouac' },
  ] },
  { band: 4, chapter: 4, at: 794, jitter: [-8, 4], variants: [
    { name: 'Лагерь IV · Плечо', style: 'tents' },
    { name: 'Лагерь IV · Бивак', style: 'bivouac' },
    { name: 'Лагерь IV · Плато', style: 'ledge' },
  ] },
  { band: 5, chapter: 5, at: 1014, jitter: [-6, 4], variants: [
    { name: 'Лагерь V · Высотный', style: 'bivouac' },
    { name: 'Лагерь V · Штурмовой', style: 'tents' },
    { name: 'Лагерь V · Горлышко', style: 'ledge' },
  ] },
];

// In-world onboarding practice lanes (Ch 1 & early Ch 2)
export const K2_PRACTICE_LANES = {
  crate: 28,
  stabilizeLead: 84,
  stabilize: 85,
  vault: 210,
};

const K2_WELCOME_END = 25; // Lanes 0..25: pure WASD welcome (no wind/chute/serac/slide/fragile)

const K2_WELCOME_RECIPE = [
  ['safe', 3],
  ['porters', 3],
  ['yaks', 3],
  ['stream', 2],
  ['snowballs', 2],
];

export const K2_RECIPES = {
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

const K2_EXTRA_POOLS = {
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

const K2_PICKUPS = [
  ['token_flag', 0.032, 1],
  ['tea_thermos', 0.0064, 1],
  ['litter', 0.018, 4],
  ['sherpa_rope', 0.0028, 18],
  ['ice_axe_pickup', 0.0035, 36],
  ['crampons', 0.004, 60],
  ['o2_bottle', 0.01, K2_O2_FROM],
];

export function k2AltitudeAt(lane) {
  return Math.round(K2_BASE_ALT + Math.max(0, Math.min(lane, K2_SUMMIT_LANE)) * K2_M_PER_LANE);
}

export function k2BiomeAt(lane) {
  for (const b of K2_BASE_BIOMES) if (lane >= b.from && lane <= b.to) return b;
  return lane < 0 ? K2_BASE_BIOMES[0] : K2_BASE_BIOMES[K2_BASE_BIOMES.length - 1];
}

export function k2ChapterAt(lane) {
  for (const ch of K2_CHAPTERS) if (lane >= ch.from && lane < ch.to) return ch;
  return lane < 0 ? K2_CHAPTERS[0] : K2_CHAPTERS[K2_CHAPTERS.length - 1];
}

export function k2O2TankSeconds(lane) {
  return 42 - 10 * Math.max(0, Math.min(1, (lane - K2_O2_FROM) / (K2_SUMMIT_LANE - K2_O2_FROM)));
}

function evalStormWeather(storms, lane, t) {
  let active = null;
  for (const st of storms) if (lane >= st.from && lane <= st.to) { active = st; break; }
  if (!active) return null;
  let p = ((t + active.phase) % WEATHER_PERIOD + WEATHER_PERIOD) % WEATHER_PERIOD;
  for (let i = 0; i < WEATHER.length; i++) {
    const [phase, d] = WEATHER[i];
    if (p < d) {
      let k = 0;
      if (phase === 'warn') k = 0.3 * (p / d);
      if (phase === 'whiteout') k = Math.min(1, 0.3 + 0.7 * p / 1.2, (d - p) / 1.5);
      const nextPhase = WEATHER[(i + 1) % WEATHER.length][0];
      return { phase, nextPhase, k, left: d - p, dur: d };
    }
    p -= d;
  }
  return { phase: 'calm', nextPhase: 'warn', k: 0, left: 0, dur: 1 };
}

function decoForK2(biome) {
  if (biome === 'k2_base') return ['boulder_a', 'boulder_b', 'boulder_c', 'tent_orange', 'tent_yellow', 'prayer_pole', 'mani_stone'];
  if (biome === 'prayer_pass') return ['puja_chorten', 'mani_stone', 'prayer_pole', 'boulder_a', 'tent_yellow'];
  if (biome === 'blue_glacier' || biome === 'serac_field' || biome === 'bottleneck') return ['ice_block_a', 'ice_block_b', 'serac_tall', 'serac_tall'];
  if (biome === 'abruzzi' || biome === 'house_chimney' || biome === 'black_pyramid' || biome === 'karakoram_ridge') return ['slate_boulder', 'boulder_c', 'slate_boulder', 'ice_block_b'];
  return ['boulder_a', 'boulder_b', 'ice_block_a', 'serac_tall'];
}

function difficulty(lane) {
  // Smooth 0..1 curve over the 1,200-lane ascent (reaches 1.0 entering Ch 5/6 Death Zone).
  return Math.max(0, Math.min(1, lane / 960));
}

// Align a lane upward to the next chunk boundary (strictly after fork.lane + 1).
export function alignToChunkBoundary(lane, chunkSize = K2_CHUNK_SIZE) {
  return Math.ceil(lane / chunkSize) * chunkSize;
}

// Build K2's randomized per-run biome table, 5 varying camps, 4 chunk-aligned forks, storms, avalanches & perturbed recipes.
function buildK2Layout(baseSeed) {
  const r = makeRng(baseSeed ^ 0x9e3779b9);

  // Mid-chapter optional biome swaps (disjoint from all 4 fork windows and 5 camp bands)
  const swapSpecs = [
    { from: 100, to: 158, choices: [
      { id: 'prayer_pass', name: 'Перевал Каракорума', sky: 'golden', ground: 'pass' },
      { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice' },
    ], p: 0.65 },
    { from: 314, to: 358, choices: [
      { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice' },
      { id: 'serac_field', name: 'Лабиринт сераков', sky: 'glacier', ground: 'ice' },
    ], p: 0.68 },
    { from: 514, to: 558, choices: [
      { id: 'karakoram_ridge', name: 'Нож Каракорума', sky: 'ridge', ground: 'obsidian' },
      { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice' },
    ], p: 0.68 },
    { from: 734, to: 778, choices: [
      { id: 'karakoram_ridge', name: 'Скальный гребень', sky: 'k2_dusk', ground: 'obsidian' },
      { id: 'prayer_pass', name: 'Алый перевал', sky: 'golden', ground: 'pass' },
    ], p: 0.64 },
    { from: 954, to: 998, choices: [
      { id: 'serac_field', name: 'Ледяной амфитеатр', sky: 'k2_dusk', ground: 'blueice' },
      { id: 'karakoram_ridge', name: 'Гребень Бутылочного', sky: 'night', ground: 'obsidian' },
    ], p: 0.64 },
  ];

  const baseOverrides = [];
  for (const s of swapSpecs) {
    if (r.chance(s.p)) {
      const pick = r.pick(s.choices);
      const padA = r.int(0, 6), padB = r.int(0, 6);
      baseOverrides.push({ ...pick, from: s.from + padA, to: s.to - padB });
    }
  }
  // Guarantee at least 3 random biome swaps across the 1,200-lane expedition
  if (baseOverrides.length < 3) {
    for (const idx of [0, 2, 4]) {
      const sp = swapSpecs[idx];
      if (!baseOverrides.some((o) => o.from >= sp.from && o.to <= sp.to)) {
        baseOverrides.push({ ...r.pick(sp.choices), from: sp.from, to: sp.to });
      }
      if (baseOverrides.length >= 3) break;
    }
  }
  // Fork branch overrides kept separate so pre-fork segmentHasVoid never mutates retroactively!
  const forkOverrides = [];
  const overrides = [...baseOverrides];

  // 5 varying camps (k2_1..k2_5); each owns a 3-lane camp before its chapter's end
  const checkpointSpecs = K2_CHECKPOINT_BANDS.map((b) => {
    const v = r.pick(b.variants);
    const at = Math.max(40, Math.min(K2_SUMMIT_LANE - 30, b.at + r.int(b.jitter[0], b.jitter[1])));
    return { band: b.band, chapter: b.chapter, at, name: v.name, style: v.style };
  });
  const cpForced = new Set();
  const cpZone = new Map();
  for (const c of checkpointSpecs) {
    const baseB = k2BiomeAt(c.at);
    const campBiome = { id: 'k2_camp', name: c.name, sky: baseB.sky, ground: c.band % 2 ? 'snow' : 'moraine', camp: true, band: c.band, chapter: c.chapter };
    for (let k = 0; k < 3; k++) {
      cpForced.add(c.at + k);
      cpZone.set(c.at + k, campBiome);
    }
  }

  // 4 structural chunk-aligned route forks (one each in Ch 2, Ch 3, Ch 4, Ch 5).
  // fk.lane sits at (branchFrom - 2), fk.lane + 1 is the immutable decision lane, and branchFrom is a multiple of K2_CHUNK_SIZE!
  const forks = [
    {
      idx: 0, chapter: 2, lane: 248, branchFrom: 250, len: 60, chosen: null,
      left:  { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice', tag: '← Синий ледник · ×2 флажки', flagBonus: 2 },
      right: { id: 'karakoram_ridge', name: 'Нож Каракорума', sky: 'ridge', ground: 'obsidian', tag: 'Нож Каракорума · без трещин →', flagBonus: 1 },
    },
    {
      idx: 1, chapter: 3, lane: 448, branchFrom: 450, len: 60, chosen: null,
      left:  { id: 'serac_field', name: 'Лабиринт сераков', sky: 'glacier', ground: 'ice', tag: '← Сераки · снаряжение', flagBonus: 1, bonusGear: true },
      right: { id: 'prayer_pass', name: 'Алый перевал', sky: 'golden', ground: 'pass', tag: 'Алый перевал · ×2 флажки →', flagBonus: 2 },
    },
    {
      idx: 2, chapter: 4, lane: 668, branchFrom: 670, len: 60, chosen: null,
      left:  { id: 'blue_glacier', name: 'Ледяной карниз', sky: 'glacier', ground: 'deepice', tag: '← Ледяной карниз · снаряжение', flagBonus: 1, bonusGear: true },
      right: { id: 'karakoram_ridge', name: 'Гребень Плеча', sky: 'k2_dusk', ground: 'obsidian', tag: 'Гребень Плеча · ×2 флажки →', flagBonus: 2 },
    },
    {
      idx: 3, chapter: 5, lane: 888, branchFrom: 890, len: 60, chosen: null,
      left:  { id: 'serac_field', name: 'Ледяной кулуар', sky: 'night', ground: 'blueice', tag: '← Ледяной кулуар · снаряжение', flagBonus: 1, bonusGear: true },
      right: { id: 'karakoram_ridge', name: 'Ночной траверс', sky: 'night', ground: 'obsidian', tag: 'Ночной траверс · ×2 флажки →', flagBonus: 2 },
    },
  ];
  const forkByLane = new Map();
  const forkGateByLane = new Map();
  const forkReserved = new Set();
  for (const fk of forks) {
    forkByLane.set(fk.lane, fk);
    forkGateByLane.set(fk.lane + 1, fk);
    forkReserved.add(fk.lane);
    forkReserved.add(fk.lane + 1);
  }
  const practiceSet = new Set(Object.values(K2_PRACTICE_LANES));

  const avoidSpecial = (ln) => {
    let x = ln;
    while (
      cpForced.has(x) || cpForced.has(x + 1)
      || forkReserved.has(x) || forkReserved.has(x + 1)
      || practiceSet.has(x) || practiceSet.has(x + 1)
      || K2_QUEUE_LANES.has(x) || K2_QUEUE_GAPS.has(x)
    ) x++;
    return x;
  };

  // 3 avalanche sprints spaced across Ch 1, Ch 3, Ch 6
  const av1 = avoidSpecial(r.int(118, 146));
  const av2 = avoidSpecial(r.int(518, 546));
  const av3 = avoidSpecial(r.int(1055, 1105));
  const avalancheLanes = [av1, av2, av3];

  // 3 weather squall pockets spaced across Ch 2, Ch 4, Ch 6
  const st1From = r.int(316, 336);
  const st2From = r.int(600, 628);
  const st3From = r.int(1040, 1085);
  const storms = [
    { from: st1From, to: st1From + r.int(26, 36), phase: r.range(0, WEATHER_PERIOD) },
    { from: st2From, to: st2From + r.int(28, 38), phase: r.range(0, WEATHER_PERIOD) },
    { from: st3From, to: st3From + r.int(28, 40), phase: r.range(0, WEATHER_PERIOD) },
  ];

  // 5 supply caches (one per chapter 1..5, never colliding with camps/forks/practice/avalanches)
  const avSet = new Set(avalancheLanes);
  const avoidAll = (ln) => {
    let x = avoidSpecial(ln);
    while (avSet.has(x)) x = avoidSpecial(x + 1);
    return x;
  };
  const cacheLanes = new Set([
    avoidAll(r.int(58, 76)),
    avoidAll(r.int(218, 238)),
    avoidAll(r.int(405, 434)),
    avoidAll(r.int(610, 650)),
    avoidAll(r.int(828, 868)),
  ]);

  // Per-run enemy & lane recipe perturbation
  const recipes = {};
  for (const [id, list] of Object.entries(K2_RECIPES)) {
    const mod = list.map(([t, w]) => [t, Math.max(1, Math.round(w * r.range(0.65, 1.55)))]);
    if (K2_EXTRA_POOLS[id] && r.chance(0.65)) mod.push([r.pick(K2_EXTRA_POOLS[id]), r.int(1, 2)]);
    recipes[id] = mod;
  }
  const speedMul = r.range(0.95, 1.08);

  // Respectful high-altitude landmarks off the playable edge (Phase 2 expands with 3D meso-weenies)
  const landmarks = new Map([
    [52, 'memorial_cairn'],
    [420, 'memorial_cairn'],
    [742, 'memorial_cairn'],
    [960, 'resting_climber'],
    [1086, 'memorial_cairn'],
  ]);

  function worldBiomeAt(lane) {
    if (cpZone.has(lane)) return cpZone.get(lane);
    for (const o of forkOverrides) if (lane >= o.from && lane <= o.to) return o;
    for (const o of baseOverrides) if (lane >= o.from && lane <= o.to) return o;
    return k2BiomeAt(lane);
  }

  // Biome lookup for segmentHasVoid(refLane): only consults fork overrides whose branch started at or before refLane,
  // ensuring pre-fork lanes NEVER change pickups when a downstream fork is chosen!
  function segmentBiomeAt(lane, refLane) {
    if (cpZone.has(lane)) return cpZone.get(lane);
    for (const o of forkOverrides) if (refLane >= o.from && lane >= o.from && lane <= o.to) return o;
    for (const o of baseOverrides) if (lane >= o.from && lane <= o.to) return o;
    return k2BiomeAt(lane);
  }

  return {
    worldBiomeAt, segmentBiomeAt,
    baseOverrides, forkOverrides, overrides,
    checkpointSpecs, cpForced, cpZone,
    avalancheLanes, storms, cacheLanes, recipes, speedMul,
    forks, forkByLane, forkGateByLane, landmarks,
  };
}

export function createK2Adapter(baseSeed, opts = {}) {
  const k2 = buildK2Layout(baseSeed);
  const camps = k2.checkpointSpecs.map((c) => ({ band: c.band, lane: c.at, name: c.name, key: `k2_${c.band}` }));

  // Per-world signposts for K2 (6 chapters + randomized swaps + 5 varying camps + sunrise push)
  const signs = new Map([
    [1, { text: 'K2 · Ледник Балторо · 3 600 м', side: 1, color: '#182744', big: true }],
    [61, { text: 'Ребро Абруцци', side: -1, color: '#5E6690' }],
    [241, { text: 'Дымоход Хауса', side: 1, color: '#5E6690' }],
    [381, { text: 'Чёрная пирамида', side: -1, color: '#3B4254' }],
    [581, { text: 'Плечо K2', side: 1, color: '#5B8FD0' }],
    [801, { text: 'Зона смерти · Горлышко', side: -1, color: '#7A2338' }],
    [K2_SUNRISE_FROM, { text: 'Рассветный гребень', side: 1, color: '#E9A95B' }],
    [K2_SUMMIT_LANE, { text: 'Вершина K2 · 8 611 м', side: 1, color: '#F2C872', big: true }],
  ]);
  for (const o of k2.baseOverrides) {
    signs.set(o.from, {
      text: o.name,
      side: o.from % 2 ? 1 : -1,
      color: o.id === 'blue_glacier' ? '#4A9CD6' : o.id === 'prayer_pass' ? '#D98E4A' : '#3E4663',
    });
  }
  for (const c of k2.checkpointSpecs) {
    signs.set(c.at, { text: `${c.name} · ${k2AltitudeAt(c.at)} м`, side: c.band % 2 ? -1 : 1, color: '#C84664' });
  }

  // Unified deterministic forced-lane lookup: camps, forks, fork gates, onboarding practice, caches, queues, avalanches, summit
  function forcedLaneAt(world, n) {
    if (n >= K2_SUMMIT_LANE) {
      return { type: 'camp', calm: true, special: n === K2_SUMMIT_LANE ? 'summit' : null };
    }
    if (n <= 2) return { type: 'safe', calm: true };
    if (k2.cpForced.has(n)) return { type: 'camp', calm: true, camp: true };
    const fk = k2.forkByLane.get(n);
    if (fk) return { type: 'safe_rock', calm: true, special: 'fork', fork: fk };
    const fkGate = k2.forkGateByLane.get(n);
    if (fkGate) return { type: 'safe_rock', calm: true, special: 'fork_gate', fork: fkGate };
    if (n === K2_PRACTICE_LANES.crate) return { type: 'safe', calm: true, practice: 'crate' };
    if (n === K2_PRACTICE_LANES.stabilizeLead) return { type: 'safe_rock', calm: true, practice: 'stabilize_lead' };
    if (n === K2_PRACTICE_LANES.stabilize) return { type: 'wind', calm: false, practice: 'stabilize' };
    if (n === K2_PRACTICE_LANES.vault) return { type: 'safe_rock', calm: true, practice: 'vault' };
    if (k2.cacheLanes.has(n)) return { type: 'safe_rock', calm: true, cache: true };
    if (K2_QUEUE_LANES.has(n)) return { type: 'queue', calm: false };
    if (K2_QUEUE_GAPS.has(n)) return { type: 'rope', calm: true };
    if (k2.avalancheLanes.includes(n)) return { type: 'safe_rock', calm: true, avalancheStart: true };
    return null;
  }

  function recipeFor(biomeId, lane = 100) {
    if (lane >= 0 && lane <= K2_WELCOME_END) return K2_WELCOME_RECIPE;
    return k2.recipes[biomeId] || K2_RECIPES.k2_base;
  }

  function typeFor(world, lane, rng, biome, helpers) {
    const { getLane, weightedPick, DEADLY, MOVING_TYPES, PASSIVE_HAZARDS, CALM_SAFE, PLATFORM, CHASE_LEN } = helpers;
    const forced = forcedLaneAt(world, lane);
    if (forced) return forced.type;

    const recipe = recipeFor(biome.id, lane);
    const prev1 = lane > 0 ? getLane(lane - 1).type : 'safe';
    const prev2 = lane > 1 ? getLane(lane - 2).type : 'safe';
    const prev3 = lane > 2 ? getLane(lane - 3).type : 'safe';

    const altFrac = Math.max(0, Math.min(1, lane / K2_SUMMIT_LANE));
    const safeMul = lane <= K2_WELCOME_END ? 1 : Math.max(0.08, (1 - altFrac) * (1 - altFrac));
    const scaledRecipe = safeMul < 0.99 ? recipe.map(([t, w, p]) => [t, CALM_SAFE.has(t) ? w * safeMul : w, p]) : recipe;
    let [type] = weightedPick(rng, scaledRecipe);

    if (MOVING_TYPES.has(prev1) && rng.chance(0.35) && prev1 !== prev2 && recipe.some(([t]) => t === prev1)) type = prev1;

    // K2 anti-empty-strip pacing: never place passive hazards back-to-back, and guarantee a mover after 2 non-mover rows.
    const movingChoices = recipe.filter(([t]) => MOVING_TYPES.has(t));
    const pickMover = () => (movingChoices.length ? weightedPick(rng, movingChoices)[0] : 'falling_rock');
    if (PASSIVE_HAZARDS.has(type) && PASSIVE_HAZARDS.has(prev1)) type = pickMover();
    const prevNoMover = !MOVING_TYPES.has(prev1) && prev1 !== 'camp' && !MOVING_TYPES.has(prev2) && prev2 !== 'camp';
    if (prevNoMover && !MOVING_TYPES.has(type) && type !== 'slide') type = pickMover();

    // Ice fields: always 2–3 glassy rows in a row (never leave a 1-row orphan right before a forced lane)
    const nextForcedSpec = forcedLaneAt(world, lane + 1);
    const nextForced = !!nextForcedSpec;
    let iceRun = 0; for (const p of [prev1, prev2, prev3]) { if (p === 'slide') iceRun++; else break; }
    if (iceRun === 0 && type === 'slide' && nextForced) type = 'rope';
    else if (iceRun === 1) type = 'slide';
    else if (iceRun >= 2) { if (iceRun === 2 && rng.chance(0.4)) type = 'slide'; else if (type === 'slide') type = 'rope'; }

    // Avalanche run-out: no crevasses, seracs or chutes to wait for while it chases you
    for (const av of k2.avalancheLanes) {
      if (lane > av && lane <= av + CHASE_LEN && (PLATFORM.has(type) || type === 'serac' || type === 'chute')) {
        type = rng.chance(0.45) ? 'safe_rock' : 'sherpas';
      }
    }

    // Never two calm rows in a row (unless inside pure WASD welcome lane 0..2)
    const nextFixedCalm = !!(nextForcedSpec && nextForcedSpec.calm);
    if (CALM_SAFE.has(type) && (CALM_SAFE.has(prev1) || prev1 === 'camp' || prev1 === 'rope_flag' || nextFixedCalm)) {
      const chased = k2.avalancheLanes.some((av) => lane > av && lane <= av + CHASE_LEN);
      const hazards = recipe.filter(([t]) => DEADLY.has(t) && !(chased && (PLATFORM.has(t) || t === 'serac' || t === 'chute')));
      type = hazards.length ? weightedPick(rng, hazards)[0] : 'sherpas';
    }

    // Hard cap: never 4 hazard lanes in a row (applied last so nothing overrides it)
    if (DEADLY.has(type) && DEADLY.has(prev1) && DEADLY.has(prev2) && DEADLY.has(prev3)) {
      type = recipe.find(([t]) => !DEADLY.has(t))?.[0] || 'safe_rock';
    }
    return type;
  }

  function peekType(world, m, helpers) {
    const { lanes } = helpers;
    if (lanes.has(m) && lanes.get(m).type) return lanes.get(m).type;
    const r = makeRng(baseSeed ^ Math.imul(m + 7919, 2246822519));
    return typeFor(world, m, r, k2.worldBiomeAt(m), helpers);
  }

  function segmentHasVoid(world, n, helpers) {
    const { PLATFORM } = helpers;
    if (n >= K2_SUMMIT_LANE) return false;
    let segStart = 0, segEnd = K2_SUMMIT_LANE;
    for (let i = 0; i < camps.length; i++) {
      const cl = camps[i].lane;
      if (cl <= n) segStart = cl;
      else { segEnd = cl; break; }
    }
    const seenBiomes = new Set();
    for (let m = Math.max(0, segStart); m < segEnd; m++) {
      const b = k2.segmentBiomeAt(m, n);
      if (b.camp || seenBiomes.has(b.id)) continue;
      seenBiomes.add(b.id);
      const recipe = recipeFor(b.id, m);
      if (recipe.some(([t, w]) => w > 0 && PLATFORM.has(t))) return true;
    }
    return false;
  }

  function generateLane(world, n, helpers) {
    const {
      lanes, pickSeed, pathAt, getLane, makeMovers, applyCampGift, campByLane,
      COLS, DECO, DEADLY, PLATFORM,
    } = helpers;
    if (lanes.has(n)) return lanes.get(n);

    const rng = makeRng(baseSeed ^ Math.imul(n + 7919, 2246822519));
    const biome = k2.worldBiomeAt(n);
    const chapter = k2ChapterAt(n);
    const d = difficulty(n);
    const forced = forcedLaneAt(world, n);

    const lane = {
      n, biome: biome.id, biomeName: biome.name, alt: k2AltitudeAt(n),
      chapter: chapter.chapter, chapterId: chapter.id,
      ground: biome.ground, sky: biome.sky,
      obstacles: new Map(), pickups: new Map(), fragile: new Set(), starlight: new Set(), deco: [], special: null,
    };
    lanes.set(n, lane);

    const type = typeFor(world, n, rng, biome, helpers);
    lane.type = type;
    if (forced?.practice) lane.practice = forced.practice;

    const moving = makeMovers(n, type, rng, d, { speedMul: k2.speedMul });
    if (moving) Object.assign(lane, moving);

    if (type === 'serac') {
      lane.period = rng.range(4.5, 7.0) * (1 - 0.25 * d);
      lane.phase = rng.range(0, lane.period);
      lane.warn = 1.25;
      lane.sweepSpeed = 14;
      lane.dir = rng.chance(0.5) ? 1 : -1;
    }
    if (type === 'wind') {
      lane.period = rng.range(3.5, 5.5);
      lane.phase = rng.range(0, lane.period);
      lane.gust = 1.1;
      lane.warn = 0.9;
      lane.dir = rng.chance(0.5) ? 1 : -1;
    }
    if (type === 'chute') {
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

    const staticKinds = {
      safe: biome.id === 'k2_base'
        ? ['tent_orange', 'tent_yellow', 'boulder_a', 'boulder_b', 'gear_barrel', 'oxygen_stack', 'mani_stone', 'prayer_pole']
        : biome.id === 'prayer_pass'
          ? ['puja_chorten', 'mani_stone', 'prayer_pole', 'boulder_a']
          : ['boulder_a', 'boulder_b', 'gear_barrel', 'ice_block_a'],
      safe_ice: ['ice_block_a', 'ice_block_b', 'serac_tall', 'ice_block_a'],
      safe_rock: ['slate_boulder', 'boulder_c', 'boulder_a'],
      slide: ['ice_block_a', 'ice_block_b'],
      rope: ['rope_anchor', 'slate_boulder', 'ice_block_a'],
      camp: ['bivouac_tent', 'tent_orange', 'oxygen_stack', 'slate_boulder', 'gear_barrel'],
    }[type];

    const path = pathAt(n);
    if (type === 'slide') lane.ground = 'glass';
    if (staticKinds) {
      const density = type === 'camp' ? 0.32 : type === 'slide' ? 0.2 : 0.18 + 0.12 * d;
      for (let c = -COLS; c <= COLS; c++) {
        if (c === path || n <= 0 || (n <= 1 && Math.abs(c) <= 1)) continue;
        if (type === 'slide' && Math.abs(c) === COLS) continue;
        if (rng.chance(density)) {
          const kind = rng.pick(staticKinds);
          lane.obstacles.set(c, kind);
        }
      }
      // Never leave a non-start calm/camp strip completely bare (at least 2 props off the path)
      if (n > 2 && type !== 'slide' && !forced?.practice && lane.obstacles.size < 2) {
        const cands = [];
        for (let c = -COLS; c <= COLS; c++) if (c !== path && !lane.obstacles.has(c)) cands.push(c);
        while (lane.obstacles.size < 2 && cands.length) {
          const col = cands.splice(rng.int(0, cands.length - 1), 1)[0];
          lane.obstacles.set(col, rng.pick(staticKinds));
        }
      }
    }

    // Tactical wind shelter: place granite rocks on wind lanes so standing leeward blocks gusts
    if (type === 'wind' && n > 3) {
      for (const c of [-3, 0, 3]) {
        const col = c + rng.int(-1, 1);
        if (Math.abs(col) <= COLS && col !== path && !lane.obstacles.has(col) && (forced?.practice === 'stabilize' || rng.chance(0.75))) {
          lane.obstacles.set(col, 'slate_boulder');
        }
      }
    }

    // House's Chimney / narrow ridge walls: edge columns close in with rock walls on select rows
    if ((biome.id === 'house_chimney' || biome.id === 'karakoram_ridge') && staticKinds && n > 4 && type !== 'camp' && type !== 'slide' && !forced?.practice) {
      for (const edge of [-COLS, COLS]) {
        if (edge !== path && !lane.obstacles.has(edge) && rng.chance(0.65)) lane.obstacles.set(edge, 'slate_boulder');
      }
    }

    // Banks: rows right before/after a crevasse, stream, or ice slide stay clear
    const below = n > 0 ? peekType(world, n - 1, helpers) : 'safe';
    const above = n > 0 ? peekType(world, n + 1, helpers) : 'safe';
    const isBank = !PLATFORM.has(type) && n > 0 && (PLATFORM.has(below) || PLATFORM.has(above) || (type !== 'slide' && (below === 'slide' || above === 'slide')));
    if (isBank) {
      for (const c of [...lane.obstacles.keys()]) if (Math.abs(c) <= COLS) lane.obstacles.delete(c);
    }

    // Crumbling snow cornices: fragile tiles on steep rock/ridge/bottleneck rows (never during welcome, camps, practice, forks, or banks)
    if (
      staticKinds && type !== 'camp' && type !== 'slide' && !isBank && n > 90
      && !forced
      && ['abruzzi', 'black_pyramid', 'karakoram_ridge', 'serac_field', 'bottleneck'].includes(biome.id)
    ) {
      if (rng.chance(0.42)) {
        for (let c = -COLS; c <= COLS; c++) {
          if (lane.obstacles.has(c)) continue;
          if (c === path && !rng.chance(0.25)) continue;
          if (rng.chance(0.3)) lane.fragile.add(c);
        }
      }
    }

    // Pickups (per-run pickSeed; pre-fork lanes immune to downstream fork changes)
    const calm = !!staticKinds;
    if (n > 0 && !PLATFORM.has(type) && type !== 'queue' && type !== 'gate_closed') {
      const pr = makeRng(pickSeed ^ Math.imul(n + 104729, 2654435761));
      const hasVoid = segmentHasVoid(world, n, helpers);
      const k = calm ? 1 : 0.34;
      const flagK = calm ? 0.65 : 1.25;
      const free = []; for (let c = -COLS; c <= COLS; c++) if (!lane.obstacles.has(c)) free.push(c);
      if (pr.chance(0.055 * flagK) && free.length >= 3) {
        const len = pr.int(2, 4), i0 = pr.int(0, Math.max(0, free.length - len));
        for (let i = i0; i < i0 + len && i < free.length; i++) if (free[i] - free[i0] === i - i0) lane.pickups.set(free[i], 'token_flag');
      }
      const mood = 0.4 + pr.next() * 1.4;
      for (const c of free) {
        if (lane.pickups.has(c)) continue;
        let r = pr.next();
        for (const [kind, p, from] of K2_PICKUPS) {
          if (n < from) continue;
          const effKind = (kind === 'sherpa_rope' && !hasVoid) ? 'tea_thermos' : kind;
          const mul = kind === 'token_flag' ? flagK * mood : k;
          const q = p * mul;
          if (r < q) { lane.pickups.set(c, effKind); break; }
          r -= q;
        }
      }
      // K2 supply caches: guaranteed gear + flags on seeded supply lanes
      if (calm && k2.cacheLanes.has(n)) {
        const gear = pr.pick(hasVoid ? ['ice_axe_pickup', 'sherpa_rope', 'crampons', 'tea_thermos'] : ['ice_axe_pickup', 'tea_thermos', 'crampons', 'tea_thermos']);
        lane.pickups.set(path, gear);
        for (const dc of [-1, 1]) if (Math.abs(path + dc) <= COLS && !lane.obstacles.has(path + dc)) lane.pickups.set(path + dc, 'token_flag');
      }
      // Death Zone / Bottleneck / Summit Push: guaranteed O2 bottle per 10-lane block on calm rows + queue gaps
      if (calm && n >= K2_O2_FROM && n < K2_SUMMIT_LANE) {
        const b0 = K2_O2_FROM + Math.floor((n - K2_O2_FROM) / K2_O2_STEP) * K2_O2_STEP;
        const from = b0 + makeRng(pickSeed ^ Math.imul(b0 + 3, 40503)).int(0, Math.min(5, K2_O2_STEP - 2));
        let earlier = false; for (let m = from; m < n; m++) if (!DEADLY.has(getLane(m).type)) { earlier = true; break; }
        if ((n >= from && !earlier) || K2_QUEUE_GAPS.has(n)) lane.pickups.set(path, 'o2_bottle');
      }
    }

    // Camp metadata (5 camps -> k2_1..k2_5)
    const campMeta = campByLane.get(n);
    if (campMeta) {
      lane.campBand = campMeta.band;
      lane.campKey = campMeta.key;
      lane.campName = campMeta.name;
      lane.campEntry = true;
      applyCampGift(lane, campMeta);
    } else if (biome.camp && biome.band) {
      const cm = camps[biome.band - 1];
      if (cm) { lane.campBand = cm.band; lane.campKey = cm.key; lane.campName = cm.name; }
    }

    // Forks & fork decision gates (always clear & unobstructed)
    if (forced?.special === 'fork') {
      lane.special = 'fork';
      lane.fork = forced.fork;
      lane.obstacles.clear();
      lane.fragile.clear();
    } else if (forced?.special === 'fork_gate') {
      lane.special = 'fork_gate';
      lane.fork = forced.fork;
      lane.obstacles.clear();
      lane.fragile.clear();
    }

    if (k2.landmarks.has(n)) lane.landmark = k2.landmarks.get(n);

    // Final 25-lane golden sunrise catharsis before K2 Summit
    if (n >= K2_SUNRISE_FROM && n < K2_SUMMIT_LANE) {
      lane.ridge = true;
      lane.sunriseBreak = true;
      lane.sky = 'sunrise';
      lane.ground = 'snow';
      lane.biomeName = 'Рассветный гребень';
    }

    // Interactive K2 Summit plateau (lanes 1200..1208; open sky above 1208)
    if (n === K2_SUMMIT_LANE) lane.special = 'summit';
    if (n >= K2_SUMMIT_LANE) {
      lane.obstacles.clear(); lane.pickups.clear(); lane.fragile.clear(); lane.starlight.clear(); lane.deco = [];
      lane.partnerGift = null; lane.ground = 'snow'; lane.sky = 'sunrise';
      if (n > K2_SUMMIT_TOP) lane.summitVoid = true;
      else lane.summitZone = true;
    }

    // Decorative columns beyond the playable area
    const hasCrossTraffic = (lane.movers && !lane.platform) || lane.type === 'serac';
    if (!hasCrossTraffic && n < K2_SUMMIT_LANE) {
      for (let c = COLS + 1; c <= DECO; c++) {
        for (const side of [-1, 1]) {
          if (rng.chance(0.24)) lane.deco.push({ x: side * c, kind: rng.pick(decoForK2(biome.id)) });
        }
      }
    }
    return lane;
  }

  // Chunk-aligned fork invalidation: NEVER invalidates fork.lane, fork.lane + 1, or any pre-fork chunk!
  function onForkChoice(world, fork, branch, helpers) {
    if (!fork || !branch) return null;
    const minBranchStart = Math.max(fork.branchFrom ?? 0, fork.lane + 2);
    const invalidateFrom = alignToChunkBoundary(minBranchStart, K2_CHUNK_SIZE);
    const branchTo = invalidateFrom + fork.len - 1;

    // Remove any overlapping overrides strictly inside the branch window
    for (let i = k2.forkOverrides.length - 1; i >= 0; i--) {
      const o = k2.forkOverrides[i];
      if (o.from <= branchTo && o.to >= invalidateFrom) k2.forkOverrides.splice(i, 1);
    }
    const entry = {
      id: branch.id,
      name: branch.name,
      sky: branch.sky,
      ground: branch.ground,
      from: invalidateFrom,
      to: branchTo,
      flagBonus: branch.flagBonus || 1,
    };
    k2.forkOverrides.unshift(entry);
    // Keep public overrides array synchronized without mutating any pre-fork range
    for (let i = k2.overrides.length - 1; i >= 0; i--) {
      const o = k2.overrides[i];
      if (o.from >= invalidateFrom && o.to <= branchTo) k2.overrides.splice(i, 1);
    }
    k2.overrides.unshift(entry);

    if (branch.bonusGear) k2.cacheLanes.add(invalidateFrom + 14);

    // Strictly chunk-aligned cache invalidation: only delete lanes >= invalidateFrom
    const lanes = helpers?.lanes;
    if (lanes) {
      for (const ln of [...lanes.keys()]) {
        if (ln >= invalidateFrom) lanes.delete(ln);
      }
    }

    signs.set(invalidateFrom, {
      text: branch.name,
      side: fork.chosen === 'left' ? -1 : 1,
      color: branch.flagBonus > 1 ? '#E9C24F' : '#5B8FD0',
    });
    return { branch, invalidatedFrom: invalidateFrom, branchTo };
  }

  function chooseFork(world, forkIdx, side, helpers) {
    const fk = k2.forks[forkIdx];
    if (!fk || fk.chosen) return null;
    const branch = side === 'left' ? fk.left : fk.right;
    fk.chosen = side;
    onForkChoice(world, fk, branch, helpers);
    return branch;
  }

  return {
    id: 'k2',
    baseAlt: K2_BASE_ALT,
    summitAlt: K2_SUMMIT_ALT,
    summitLane: K2_SUMMIT_LANE,
    summitTop: K2_SUMMIT_TOP,
    mPerLane: K2_M_PER_LANE,
    o2From: K2_O2_FROM,
    o2Step: K2_O2_STEP,
    queueLanes: K2_QUEUE_LANES,
    queueGaps: K2_QUEUE_GAPS,
    biomes: K2_BASE_BIOMES,
    checkpoints: K2_CHECKPOINT_BANDS,
    chapters: K2_CHAPTERS,
    chunkSize: K2_CHUNK_SIZE,

    summitOpen: true,
    camps,
    checkpointSpecs: k2.checkpointSpecs,
    avalancheLane: k2.avalancheLanes[0],
    avalancheLanes: k2.avalancheLanes,
    yetiFrom: -1,
    guideLane: -1,
    stormPhase: k2.storms[0]?.phase ?? 0,
    storms: k2.storms,
    signs,
    overrides: k2.overrides,
    forks: k2.forks,
    speedMul: k2.speedMul,
    pickups: K2_PICKUPS,

    altitudeAt: k2AltitudeAt,
    biomeAt: k2.worldBiomeAt,
    chapterAt: k2ChapterAt,
    o2TankSeconds: k2O2TankSeconds,
    weatherAt: (world, lane, t) => evalStormWeather(world?.storms || k2.storms, lane, t),
    checkpointLanes(world, deadlySet) {
      return k2.checkpointSpecs.map((c) => {
        let lane = c.at;
        for (let k = c.at; k < c.at + 15; k++) {
          const t = world.getLane(k).type;
          if (!deadlySet.has(t) && t !== 'gate_closed') { lane = k; break; }
        }
        return { ...c, lane, alt: k2AltitudeAt(lane) };
      });
    },
    forcedLaneAt,
    recipeFor,
    flagBonusAt: (lane) => k2.worldBiomeAt(lane).flagBonus || 1,
    segmentHasVoid,
    peekType,
    generateLane,
    onForkChoice,
    chooseFork,
  };
}
