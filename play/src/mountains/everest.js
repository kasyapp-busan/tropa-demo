// Everest (South Col route) mountain adapter — frozen bit-for-bit preservation of 608c649.
// Pure deterministic logic (no three.js, no imports from world.js to prevent circular ESM graphs).
import { makeRng } from '../rng.js';

export const BASE_ALT = 5364;
export const SUMMIT_ALT = 8848;
export const SUMMIT_LANE = 600;
export const M_PER_LANE = (SUMMIT_ALT - BASE_ALT) / SUMMIT_LANE; // ≈ 5.8 m
export const FLAG_6650_LANE = Math.round((6650 - BASE_ALT) / M_PER_LANE); // 222
export const SUMMIT_OPEN = new Date(2026, 11, 31); // 31 Dec 2026 (local)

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

// Everest camp checkpoints (only real camps, unlocked in the main menu as you reach them).
export const CHECKPOINTS = [
  { at: 121, name: 'Лагерь I' },
  { at: 181, name: 'Лагерь II' },
  { at: 313, name: 'Лагерь III' },
  { at: 446, name: 'Лагерь IV · Южное седло' },
];

export const O2_FROM = GATE_LANE + 1;
export const O2_STEP = 12;
export const o2TankSeconds = (lane) => 40 - 8 * Math.max(0, Math.min(1, (lane - O2_FROM) / (SUMMIT_LANE - O2_FROM)));
export const QUEUE_LANES = new Set([588, 590, 592]);
export const QUEUE_GAPS = new Set([587, 589, 591, 593]);
export const STORM = { from: 384, to: 440 };

const WEATHER = [['clear', 7], ['calm', 5], ['warn', 2.5], ['whiteout', 9]];
const WEATHER_PERIOD = WEATHER.reduce((a, [, d]) => a + d, 0);

export const EVEREST_RECIPES = {
  base_camp: [['safe', 4], ['yaks', 3], ['porters', 2], ['trekkers', 2], ['stream', 2]],
  icefall: [['safe_ice', 3], ['crevasse', 4], ['serac', 2], ['sherpas', 1]],
  cwm: [['safe', 3], ['crevasse_wide', 3], ['sherpas', 2], ['climbers', 2], ['stream', 1], ['slide', 1]],
  lhotse: [['rope', 3], ['falling_ice', 3], ['crevasse', 1], ['climbers', 2], ['safe_ice', 1], ['slide', 1]],
  yellow_band: [['rope', 2], ['climbers', 3], ['falling_rock', 3], ['safe_rock', 2], ['serac', 1]],
  // Death Zone: the Yellow Band's mix with night climbers and sliding ice instead of rocks; oxygen and two slower avalanches make it harder.
  death_zone: [['rope', 2], ['safe', 2], ['headlamps', 3], ['falling_ice', 3], ['serac', 1]],
};

const EVEREST_PICKUPS = [
  ['token_flag', 0.032, 1],
  ['tea_thermos', 0.0064, 1],
  ['litter', 0.018, 4],
  ['sherpa_rope', 0.0028, 31],
  ['crampons', 0.004, 111],
  ['o2_bottle', 0.01, O2_FROM],
];

const CAMP_BAND_BY_BIOME = { camp1: 1, camp2: 2, camp3: 3, south_col: 4 };

export function everestAltitudeAt(lane) {
  return Math.round(BASE_ALT + Math.max(0, Math.min(lane, SUMMIT_LANE)) * M_PER_LANE);
}

export function everestBiomeAt(lane) {
  for (const b of BIOMES) if (lane >= b.from && lane <= b.to) return b;
  return lane < 0 ? BIOMES[0] : BIOMES[BIOMES.length - 1];
}

function evalStormWeather(storms, lane, t) {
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

function decoForEverest(biome) {
  if (biome === 'base_camp') return ['boulder_a', 'boulder_b', 'boulder_c', 'tent_orange', 'tent_yellow', 'prayer_pole', 'mani_stone'];
  if (biome === 'icefall' || biome === 'lhotse') return ['ice_block_a', 'ice_block_b', 'serac_tall', 'serac_tall'];
  if (biome === 'yellow_band') return ['crag_snow', 'boulder_a', 'boulder_c'];
  return ['boulder_a', 'boulder_b', 'ice_block_a', 'serac_tall'];
}

function difficulty(lane) {
  return Math.max(0, Math.min(1, lane / 420));
}

function everestMoverSpecTransform(lane, type, spec) {
  // Death Zone ice slides across like the Yellow Band rocks, tuned so its hazards alone match 7–8k (bot-measured); oxygen and avalanches add the rest
  if (lane >= O2_FROM && type === 'falling_ice') {
    return { ...spec, speed: [2.0, 3.0], gap: [5, 9], group: [1, 1] };
  }
  return spec;
}

export function createEverestAdapter(baseSeed, opts = {}) {
  const summitOpen = true; // Everest summit is open year-round (no 31 Dec restriction above South Col)
  const camps = CHECKPOINTS.map((c, i) => ({ band: i + 1, lane: c.at, name: c.name, key: `everest_${i + 1}` }));
  const yetiFrom = ((baseSeed >>> 3) & 1) ? 26 + ((baseSeed >>> 5) % 50) : -1;
  const avalancheLane = 64 + ((baseSeed >>> 7) % 24);
  const dzAvalEarly = 457 + ((baseSeed >>> 17) % 12);
  const dzAvalLane = 528 + ((baseSeed >>> 13) % 16);
  const avalancheLanes = [avalancheLane, dzAvalEarly, dzAvalLane];
  const guideLane = ((baseSeed >>> 19) % 100) < 10 ? 110 + ((baseSeed >>> 9) % 440) : -1;
  const stormPhase = ((baseSeed >>> 11) % 1000) / 1000 * WEATHER_PERIOD;
  const storms = [{ from: STORM.from, to: STORM.to, phase: stormPhase }];
  const goldenYakLane = STORM.from + 12 + ((baseSeed >>> 9) % 24);

  function forcedLaneAt(world, n) {
    if (!summitOpen && n > GATE_LANE) return { type: 'gate_closed', calm: true };
    const biome = everestBiomeAt(n);
    if (biome.camp) return { type: 'camp', calm: true };
    if (n <= 2) return { type: 'safe', calm: true };
    if (n === FLAG_6650_LANE) return { type: 'rope_flag', calm: true, special: 'flag_6650' };
    if (n === BALCONY_LANE) return { type: 'safe', calm: true, special: 'balcony' };
    if (QUEUE_LANES.has(n)) return { type: 'queue', calm: false };
    if (QUEUE_GAPS.has(n)) return { type: 'rope', calm: true };
    if (avalancheLanes.includes(n)) return { type: 'safe_ice', calm: true, avalancheStart: true };
    return null;
  }

  function recipeFor(biomeId) {
    return EVEREST_RECIPES[biomeId] || EVEREST_RECIPES.base_camp;
  }

  function typeFor(world, lane, rng, biome, helpers) {
    const { getLane, weightedPick, DEADLY, MOVING_TYPES, CALM_SAFE, PLATFORM, CHASE_LEN } = helpers;
    const forced = forcedLaneAt(world, lane);
    if (forced) return forced.type;

    const recipe = recipeFor(biome.id);
    // Never 4 deadly lanes in a row; after 2 deadly in a row, raise safe odds.
    const prev1 = lane > 0 ? getLane(lane - 1).type : 'safe';
    const prev2 = lane > 1 ? getLane(lane - 2).type : 'safe';
    const prev3 = lane > 2 ? getLane(lane - 3).type : 'safe';
    // Fewer breather safe lines the higher you climb (while keeping the 4-hazard hard cap intact).
    const altFrac = Math.max(0, Math.min(1, lane / SUMMIT_LANE));
    const safeMul = Math.max(0.06, (1 - altFrac) * (1 - altFrac));
    const scaledRecipe = safeMul < 0.99 ? recipe.map(([t, w, p]) => [t, CALM_SAFE.has(t) ? w * safeMul : w, p]) : recipe;
    let [type] = weightedPick(rng, scaledRecipe);
    // Runs of the same moving type read like real traffic ("roads"); preserve exact short-circuit RNG order.
    if (MOVING_TYPES.has(prev1) && rng.chance(0.35) && prev1 !== prev2 && recipe.some(([t]) => t === prev1)) type = prev1;

    // ice fields: always 2–3 glassy rows in a row (never leave a 1-row orphan right before a forced lane)
    const nextForcedSpec = forcedLaneAt(world, lane + 1);
    const nextForced = !!nextForcedSpec;
    let iceRun = 0; for (const p of [prev1, prev2, prev3]) { if (p === 'slide') iceRun++; else break; }
    if (iceRun === 0 && type === 'slide' && nextForced) type = biome.id === 'lhotse' ? 'rope' : 'safe';
    else if (iceRun === 1) type = 'slide';
    else if (iceRun >= 2) { if (iceRun === 2 && rng.chance(0.4)) type = 'slide'; else if (type === 'slide') type = biome.id === 'lhotse' ? 'rope' : 'safe'; }

    // the avalanche run-out: no crevasses, seracs or chutes to wait for while it chases you
    for (const av of avalancheLanes) {
      if (lane > av && lane <= av + CHASE_LEN && (PLATFORM.has(type) || type === 'serac' || type === 'chute')) {
        type = rng.chance(0.45) ? 'safe_ice' : 'sherpas';
      }
    }

    // Never two calm rows in a row (a camp or the 6 650 m flag row counts as calm): swap in a hazard from this biome.
    const nextFixedCalm = !!(nextForcedSpec && nextForcedSpec.calm);
    if (CALM_SAFE.has(type) && (CALM_SAFE.has(prev1) || prev1 === 'camp' || prev1 === 'rope_flag' || nextFixedCalm)) {
      const chased = avalancheLanes.some((av) => lane > av && lane <= av + CHASE_LEN);
      const hazards = recipe.filter(([t]) => DEADLY.has(t) && !(chased && (PLATFORM.has(t) || t === 'serac' || t === 'chute')));
      type = hazards.length ? weightedPick(rng, hazards)[0] : 'sherpas';
    }

    // Hard cap: never 4 hazard lanes in a row (applied last so nothing overrides it).
    if (DEADLY.has(type) && DEADLY.has(prev1) && DEADLY.has(prev2) && DEADLY.has(prev3)) {
      type = recipe.find(([t]) => !DEADLY.has(t))?.[0] || 'safe';
    }
    return type;
  }

  function peekType(world, m, helpers) {
    const { lanes } = helpers;
    if (lanes.has(m) && lanes.get(m).type) return lanes.get(m).type;
    const r = makeRng(baseSeed ^ Math.imul(m + 7919, 2246822519));
    let t = typeFor(world, m, r, everestBiomeAt(m), helpers);
    if (!summitOpen && m > GATE_LANE) t = 'gate_closed';
    return t;
  }

  function segmentHasVoid(world, n, helpers) {
    const { PLATFORM } = helpers;
    if (n >= SUMMIT_LANE) return false;
    let segStart = 0, segEnd = SUMMIT_LANE;
    for (let i = 0; i < camps.length; i++) {
      const cl = camps[i].lane;
      if (cl <= n) segStart = cl;
      else { segEnd = cl; break; }
    }
    const seenBiomes = new Set();
    for (let m = Math.max(0, segStart); m < segEnd; m++) {
      const b = everestBiomeAt(m);
      if (b.camp || seenBiomes.has(b.id)) continue;
      seenBiomes.add(b.id);
      const recipe = recipeFor(b.id);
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
    const biome = everestBiomeAt(n);
    const d = difficulty(n);
    const lane = {
      n, biome: biome.id, biomeName: biome.name, alt: everestAltitudeAt(n),
      ground: biome.ground, sky: biome.sky,
      obstacles: new Map(), pickups: new Map(), fragile: new Set(), starlight: new Set(), deco: [], special: null,
    };
    lanes.set(n, lane); // set early: typeFor reads previous lanes only
    let type = typeFor(world, n, rng, biome, helpers);
    if (!summitOpen && n > GATE_LANE) type = 'gate_closed';
    lane.type = type;

    const moving = makeMovers(n, type, rng, d, { speedMul: 1, specTransform: everestMoverSpecTransform });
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
      safe: biome.id === 'base_camp'
        ? ['tent_orange', 'tent_yellow', 'boulder_a', 'boulder_b', 'gear_barrel', 'oxygen_stack', 'mani_stone', 'prayer_pole']
        : biome.id === 'death_zone'
          ? ['boulder_a', 'boulder_c', 'oxygen_stack']
          : ['boulder_a', 'boulder_b', 'gear_barrel', 'ice_block_a'],
      safe_ice: ['ice_block_a', 'ice_block_b', 'serac_tall', 'ice_block_a'],
      safe_rock: ['crag_snow', 'boulder_a', 'boulder_c'],
      slide: ['ice_block_a', 'ice_block_b'],
      rope: ['rope_anchor', 'ice_block_a', 'boulder_c'],
      rope_flag: ['rope_anchor', 'ice_block_a'],
      camp: biome.id === 'south_col'
        ? ['tent_orange', 'tent_yellow', 'oxygen_stack', 'boulder_c']
        : ['tent_orange', 'tent_yellow', 'tent_mess', 'gear_barrel', 'oxygen_stack', 'puja_chorten'],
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
          if (kind === 'tent_mess') {
            if (c < COLS && c + 1 !== path && !lane.obstacles.has(c)) {
              lane.obstacles.set(c, kind);
              lane.obstacles.set(c + 1, 'tent_mess_tail');
              c++;
            }
            continue;
          }
          lane.obstacles.set(c, kind);
        }
      }
    }

    // Banks: the rows right before/after a crevasse or stream stay clear
    const below = n > 0 ? peekType(world, n - 1, helpers) : 'safe';
    const above = n > 0 ? peekType(world, n + 1, helpers) : 'safe';
    const isBank = !PLATFORM.has(type) && n > 0 && (PLATFORM.has(below) || PLATFORM.has(above) || (type !== 'slide' && (below === 'slide' || above === 'slide')));
    if (isBank) {
      for (const c of [...lane.obstacles.keys()]) if (Math.abs(c) <= COLS) lane.obstacles.delete(c);
    }

    // Pickups (exact 608c649 PRNG stream)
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
        for (const [kind, p, from] of EVEREST_PICKUPS) {
          if (n < from) continue;
          const effKind = (kind === 'sherpa_rope' && !hasVoid) ? 'tea_thermos' : kind;
          const mul = kind === 'token_flag' ? flagK * mood : k;
          const q = p * mul;
          if (r < q) { lane.pickups.set(c, effKind); break; }
          r -= q;
        }
      }
      if (calm && n >= O2_FROM && n < SUMMIT_LANE) {
        const b0 = O2_FROM + Math.floor((n - O2_FROM) / O2_STEP) * O2_STEP;
        const from = b0 + makeRng(pickSeed ^ Math.imul(b0 + 3, 40503)).int(0, Math.min(5, O2_STEP - 2));
        let earlier = false; for (let m = from; m < n; m++) if (!DEADLY.has(getLane(m).type)) { earlier = true; break; }
        if ((n >= from && !earlier) || QUEUE_GAPS.has(n)) lane.pickups.set(path, 'o2_bottle');
      }
    }

    const campMeta = campByLane.get(n);
    if (campMeta) {
      lane.campBand = campMeta.band;
      lane.campKey = campMeta.key;
      lane.campName = campMeta.name;
      lane.campEntry = true;
      applyCampGift(lane, campMeta);
    } else if (biome.camp) {
      const bandIdx = CAMP_BAND_BY_BIOME[biome.id];
      if (bandIdx) {
        const cm = camps[bandIdx - 1];
        if (cm) { lane.campBand = cm.band; lane.campKey = cm.key; lane.campName = cm.name; }
      }
    }

    if (type === 'rope_flag') lane.special = 'flag_6650';
    // Everest Death Zone respectful historical landmarks (Green Boots ~8 500 m + memorial cairn)
    if (n === 540) lane.landmark = 'resting_climber';
    if (n === 498) lane.landmark = 'memorial_cairn';

    if (n === BALCONY_LANE) {
      lane.special = 'balcony';
      lane.obstacles.clear();
      const stoveCol = path >= 2 ? path - 1 : path + 1;
      lane.balconyStoveX = stoveCol;
      lane.obstacles.set(stoveCol, 'camp_stove');
    }
    // Everest Death Zone Starlight Stepping Stones (8 100–8 350 m)
    if (n >= STARLIGHT_BAND.from && n <= STARLIGHT_BAND.to && staticKinds && !PLATFORM.has(type) && type !== 'camp' && type !== 'gate_closed' && rng.chance(0.55)) {
      lane.starlight.add(path);
      const altC = path + (rng.chance(0.5) ? 1 : -1);
      if (Math.abs(altC) <= COLS && !lane.obstacles.has(altC) && rng.chance(0.45)) lane.starlight.add(altC);
    }
    // Everest Knife-Edge Sunrise Ridge (8 600–8 740 m)
    if (n >= RIDGE_BAND.from && n <= RIDGE_BAND.to) {
      lane.ridge = true;
      if (n >= RIDGE_BAND.from + 12) lane.sky = 'dusk';
    }
    // Everest Geneva Spur Golden Sherpa Yak
    if (n === goldenYakLane && !PLATFORM.has(type) && type !== 'serac' && type !== 'camp' && !lane.special) {
      lane.goldenYak = { dir: rng.chance(0.5) ? 1 : -1, speed: 1.35, x0: rng.range(-4, 4) };
    }
    if (n === 3) lane.special = 'dog';
    if (n === -3) { lane.obstacles.set(2, 'snowman'); lane.pickups.delete(2); }
    if (n === SUMMIT_LANE) lane.special = 'summit';
    // Everest summit plateau: a clean snow dome with five things to find, then nothing but sky
    if (n >= SUMMIT_LANE) {
      lane.obstacles.clear(); lane.pickups.clear(); lane.fragile.clear(); lane.starlight.clear(); lane.deco = [];
      lane.partnerGift = null; lane.ground = 'snow';
      if (n > SUMMIT_TOP) lane.summitVoid = true;
      else {
        lane.summitZone = true;
        for (const p of SUMMIT_POIS) if (p.lane === n) lane.obstacles.set(p.x, 'summit_' + p.id);
      }
    }
    if (type === 'gate_closed' && n === GATE_LANE + 1) lane.special = 'gate';
    // Easter egg: on about half the Everest routes a yeti waits on the first solid lane at/after yetiFrom
    if (yetiFrom > 0 && n >= yetiFrom && n < yetiFrom + 8 && !PLATFORM.has(type) && type !== 'camp' && !lane.special) {
      let earlier = false;
      for (let k = yetiFrom; k < n; k++) if (getLane(k).special === 'yeti') { earlier = true; break; }
      if (!earlier) lane.special = 'yeti';
    }

    // Decorative columns beyond the playable area (exact 608c649 placement order)
    const hasCrossTraffic = (lane.movers && !lane.platform) || lane.type === 'serac';
    if (!hasCrossTraffic) {
      for (let c = COLS + 1; c <= DECO; c++) {
        for (const side of [-1, 1]) {
          if (rng.chance(0.24)) lane.deco.push({ x: side * c, kind: rng.pick(decoForEverest(biome.id)) });
        }
      }
    }
    return lane;
  }

  return {
    id: 'everest',
    baseAlt: BASE_ALT,
    summitAlt: SUMMIT_ALT,
    summitLane: SUMMIT_LANE,
    summitTop: SUMMIT_TOP,
    mPerLane: M_PER_LANE,
    o2From: O2_FROM,
    o2Step: O2_STEP,
    queueLanes: QUEUE_LANES,
    queueGaps: QUEUE_GAPS,
    biomes: BIOMES,
    checkpoints: CHECKPOINTS,
    chapters: null,
    chunkSize: null,

    summitOpen,
    camps,
    checkpointSpecs: null,
    avalancheLane,
    avalancheLanes,
    yetiFrom,
    guideLane,
    stormPhase,
    storms,
    signs: null,
    overrides: [],
    forks: [],
    speedMul: 1,
    pickups: EVEREST_PICKUPS,

    altitudeAt: everestAltitudeAt,
    biomeAt: everestBiomeAt,
    chapterAt: () => null,
    o2TankSeconds,
    weatherAt: (world, lane, t) => evalStormWeather(world?.storms || storms, lane, t),
    checkpointLanes(world, deadlySet) {
      return CHECKPOINTS.map((c, i) => {
        let lane = c.at;
        for (let k = c.at; k < c.at + 15; k++) {
          const t = world.getLane(k).type;
          if (!deadlySet.has(t) && t !== 'gate_closed') { lane = k; break; }
        }
        return { band: i + 1, ...c, lane, alt: everestAltitudeAt(lane) };
      });
    },
    forcedLaneAt,
    recipeFor,
    flagBonusAt: () => 1,
    segmentHasVoid,
    peekType,
    generateLane,
    onForkChoice: () => null,
    chooseFork: () => null,
  };
}
