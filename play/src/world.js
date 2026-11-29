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

export function altitudeAt(lane) {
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

// Optional checkpoints (settings toggle): camps + a few midpoints. Each resolves to the first calm lane
// at/after its target on the current route, so a restart never drops her into traffic.
export const CHECKPOINTS = [
  { at: 46, name: 'Ледопад Кхумбу' }, { at: 121, name: 'Лагерь I' }, { at: 181, name: 'Лагерь II' },
  { at: 222, name: 'Отметка 6 650 м' }, { at: 313, name: 'Лагерь III' }, { at: 380, name: 'Жёлтый пояс' },
  { at: 446, name: 'Южное седло' }, { at: 523, name: 'Балкон' }, { at: 583, name: 'Южная вершина' },
];

// ---------- special set pieces (one per section) ----------
// Icefall: once per run an avalanche rolls up from behind at a seeded lane; climb CHASE_LEN rows to outrun it.
export const CHASE_LEN = 12;
// Death Zone: an oxygen tank that runs down; bottles on the trodden route refill it.
export const O2_FROM = GATE_LANE + 1;
export const O2_BOTTLE = 0.45;                     // a bottle refills a bit under half the tank
export const o2TankSeconds = (lane) => 46 - 10 * Math.max(0, Math.min(1, (lane - O2_FROM) / (SUMMIT_LANE - O2_FROM)));
// Hillary Step: three stop-and-go queues of climbers on the fixed rope, a calm rope lane between each.
export const QUEUE_LANES = new Set([588, 590, 592]);
const QUEUE_GAPS = new Set([587, 589, 591, 593]);
// Geneva Spur: the one stretch with weather. Whiteouts come and go; the clear window after one pays double flags.
export const STORM = { from: 384, to: 440 };
const WEATHER = [['clear', 7], ['calm', 5], ['warn', 2.5], ['whiteout', 9]];
const WEATHER_PERIOD = WEATHER.reduce((a, [, d]) => a + d, 0);
export function weatherAt(world, lane, t) {
  if (lane < STORM.from || lane > STORM.to) return null;
  let p = ((t + world.stormPhase) % WEATHER_PERIOD + WEATHER_PERIOD) % WEATHER_PERIOD;
  for (const [phase, d] of WEATHER) {
    if (p < d) {
      let k = 0; // whiteout strength 0..1 (clouds gather during 'warn', clear over the last 1.5 s)
      if (phase === 'warn') k = 0.3 * (p / d);
      if (phase === 'whiteout') k = Math.min(1, 0.3 + 0.7 * p / 1.2, (d - p) / 1.5);
      return { phase, k, left: d - p, dur: d };
    }
    p -= d;
  }
  return { phase: 'calm', k: 0, left: 0, dur: 1 };
}
export function checkpointLanes(world) {
  return CHECKPOINTS.map((c) => {
    let lane = c.at;
    for (let k = c.at; k < c.at + 15; k++) { const t = world.getLane(k).type; if (!DEADLY.has(t) && t !== 'gate_closed') { lane = k; break; } }
    return { ...c, lane };
  });
}

export function biomeAt(lane) {
  for (const b of BIOMES) if (lane >= b.from && lane <= b.to) return b;
  return lane < 0 ? BIOMES[0] : BIOMES[BIOMES.length - 1];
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
  death_zone: [['safe', 3], ['headlamps', 2], ['serac', 2], ['wind', 2], ['rope', 3]],
};
const DEADLY = new Set(['yaks', 'porters', 'trekkers', 'sherpas', 'climbers', 'headlamps', 'falling_ice', 'falling_rock', 'stream', 'crevasse', 'crevasse_wide', 'serac', 'wind', 'queue']);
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

// ---------- lane generation ----------
export function createWorld(seed, opts = {}) {
  const lanes = new Map();
  const baseSeed = typeof seed === 'number' ? seed : hashSeed(String(seed));
  const pickSeed = opts.pickupSeed == null ? baseSeed ^ 0x5bd1e995 : hashSeed(String(opts.pickupSeed));
  const now = opts.now || new Date();
  const summitOpen = opts.nogate || now >= SUMMIT_OPEN;
  const YETI_FROM = ((baseSeed >>> 3) & 1) ? 26 + ((baseSeed >>> 5) % 50) : -1;
  const AVAL_LANE = 64 + ((baseSeed >>> 7) % 24);          // calm lane where the avalanche starts (64..87)
  const stormPhase = ((baseSeed >>> 11) % 1000) / 1000 * WEATHER_PERIOD;
  // Guaranteed walkable column per safe lane (random walk) so static props never wall you in.
  const pathCol = new Map();
  function pathAt(lane) {
    if (lane <= 0) return 0;
    if (pathCol.has(lane)) return pathCol.get(lane);
    const prev = pathAt(lane - 1);
    const r = makeRng(baseSeed ^ Math.imul(lane, 2654435761));
    const next = Math.max(-COLS + 1, Math.min(COLS - 1, prev + r.int(-1, 1)));
    pathCol.set(lane, next);
    return next;
  }

  // the type a lane will get, without generating it (typeFor only reads earlier lanes, so no recursion)
  function peekType(m) {
    if (lanes.has(m) && lanes.get(m).type) return lanes.get(m).type; // (a lane mid-generation has no type yet)
    const r = makeRng(baseSeed ^ Math.imul(m + 7919, 2246822519));
    let t = typeFor(m, r, biomeAt(m));
    if (!summitOpen && m > GATE_LANE) t = 'gate_closed';
    return t;
  }

  function typeFor(lane, rng, biome) {
    if (biome.camp) return 'camp';
    if (lane <= 2) return 'safe';
    if (lane === FLAG_6650_LANE) return 'rope_flag';
    if (QUEUE_LANES.has(lane)) return 'queue';
    if (QUEUE_GAPS.has(lane)) return 'rope';
    if (lane === AVAL_LANE) return 'safe_ice';
    const recipe = RECIPES[biome.id] || RECIPES.base_camp;
    // Never 4 deadly lanes in a row; after 2 deadly in a row, raise safe odds.
    const prev1 = lane > 0 ? getLane(lane - 1).type : 'safe';
    const prev2 = lane > 1 ? getLane(lane - 2).type : 'safe';
    const prev3 = lane > 2 ? getLane(lane - 3).type : 'safe';
    let [type] = weightedPick(rng, recipe);
    // Runs of the same moving type read like real traffic ("roads").
    if (DEADLY.has(prev1) && rng.chance(0.35) && prev1 !== prev2 && recipe.some(([t]) => t === prev1)) type = prev1;
    // ice fields: 2–3 glassy rows in a row
    let iceRun = 0; for (const p of [prev1, prev2, prev3]) { if (p === 'slide') iceRun++; else break; }
    if (iceRun === 1) type = 'slide';
    else if (iceRun >= 2) { if (iceRun === 2 && rng.chance(0.4)) type = 'slide'; else if (type === 'slide') type = biome.id === 'lhotse' ? 'rope' : 'safe'; }
    // the avalanche run-out: no crevasses or seracs to wait for while it chases you
    if (lane > AVAL_LANE && lane <= AVAL_LANE + CHASE_LEN && (PLATFORM.has(type) || type === 'serac')) type = rng.chance(0.65) ? 'safe_ice' : 'sherpas';
    // Hard cap: never 4 hazard lanes in a row (applied last so nothing overrides it).
    if (DEADLY.has(type) && DEADLY.has(prev1) && DEADLY.has(prev2) && DEADLY.has(prev3)) type = recipe.find(([t]) => !DEADLY.has(t))?.[0] || 'safe';
    return type;
  }

  function makeMovers(lane, type, rng, d) {
    if (type === 'queue') return makeQueue(lane, rng);
    const dir = rng.chance(0.5) ? 1 : -1;
    const spec = {
      yaks:        { kinds: ['yak', 'yak_light'], len: 1.5, gap: [2.5, 5.5], speed: [0.9, 1.6], group: [1, 3] },
      porters:     { kinds: ['porter'], len: 0.7, gap: [1.6, 3.6], speed: [0.7, 1.1], group: [1, 4] },
      trekkers:    { kinds: ['trekker_a', 'trekker_b', 'trekker_c'], len: 0.6, gap: [0.25, 0.4], speed: [0.65, 0.95], group: [3, 5], queue: true },
      sherpas:     { kinds: ['sherpa'], len: 0.7, gap: [4, 8], speed: [2.2, 3.2], group: [1, 1] },
      climbers:    { kinds: ['trekker_a', 'trekker_b', 'trekker_c', 'sherpa'], len: 0.6, gap: [0.3, 0.5], speed: [0.6, 0.95], group: [2, 4], queue: true },
      headlamps:   { kinds: ['climber_night'], len: 0.6, gap: [0.3, 0.5], speed: [0.55, 0.85], group: [2, 4], queue: true },
      falling_ice: { kinds: ['ice_chunk'], len: 0.8, gap: [3.5, 7], speed: [2.6, 4.0], group: [1, 2] },
      falling_rock:{ kinds: ['rock_chunk'], len: 0.7, gap: [3.5, 7], speed: [2.4, 3.6], group: [1, 2] },
      stream:      { kinds: ['ice_floe'], len: 1.6, gap: [1.2, 2.2], speed: [0.75, 1.3], group: [1, 1], platform: true },
      crevasse:    { kinds: ['ladder_short', 'ladder'], len: 2.0, gap: [1.4, 2.6], speed: [0.7, 1.2], group: [1, 1], platform: true },
      crevasse_wide:{ kinds: ['ladder'], len: 3.0, gap: [1.8, 3.0], speed: [0.65, 1.0], group: [1, 1], platform: true },
    }[type];
    if (!spec) return null;
    const speed = rng.range(spec.speed[0], spec.speed[1]) * (0.8 + 0.55 * d); // gentle at Base Camp, brisk up high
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
      x += spec.queue ? rng.range(2.8, 4.4) * (1.2 - 0.25 * d) : rng.range(spec.gap[0], spec.gap[1]) * (1.3 - 0.5 * d);
      const used = x - movers[0].x0;
      if (used > WRAP - 3) break;
    }
    // trim anything overlapping the wrap seam
    const start = movers[0].x0;
    const kept = movers.filter((m) => m.x0 + m.len - start <= WRAP - (spec.platform ? 1.2 : 2.2));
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

  // Pickups are rolled from a per-run seed, not the route seed: the daily route keeps its hazards,
  // but flags, tea and gear land somewhere new every run. Uneven on purpose: little lines of flags,
  // empty stretches, and now and then something tempting out in the traffic.
  const PICKUPS = [ // [kind, chance per free cell, from lane]
    ['token_flag', 0.032, 1], ['tea_thermos', 0.009, 1], ['litter', 0.018, 4],
    ['sherpa_rope', 0.005, 31], ['crampons', 0.004, 111], ['o2_bottle', 0.01, O2_FROM],
  ];
  function placePickups(lane, n, type, path, calm) {
    if (n <= 0 || PLATFORM.has(type) || type === 'queue' || type === 'gate_closed') return;
    const pr = makeRng(pickSeed ^ Math.imul(n + 104729, 2654435761));
    const k = calm ? 1 : 0.3;                        // hazard rows: fewer, riskier
    const free = []; for (let c = -COLS; c <= COLS; c++) if (!lane.obstacles.has(c)) free.push(c);
    if (pr.chance(0.045 * k) && free.length >= 3) {   // a short line of flags
      const len = pr.int(2, 4), i0 = pr.int(0, Math.max(0, free.length - len));
      for (let i = i0; i < i0 + len && i < free.length; i++) if (free[i] - free[i0] === i - i0) lane.pickups.set(free[i], 'token_flag');
    }
    const mood = 0.4 + pr.next() * 1.4;              // some rows are generous, some bare
    for (const c of free) {
      if (lane.pickups.has(c)) continue;
      let r = pr.next();
      for (const [kind, p, from] of PICKUPS) { if (n < from) continue; const q = p * k * (kind === 'token_flag' ? mood : 1); if (r < q) { lane.pickups.set(c, kind); break; } r -= q; }
    }
    // Death Zone: one oxygen bottle on the trodden route in every 10 lanes, on a random calm lane of the block
    // (from a random offset 0–5; never 4 hazard rows in a row, so one always comes), and one in each queue gap
    if (calm && n >= O2_FROM && n < SUMMIT_LANE) {
      const b0 = O2_FROM + Math.floor((n - O2_FROM) / 10) * 10;
      const from = b0 + makeRng(pickSeed ^ Math.imul(b0 + 3, 40503)).int(0, 5);
      let earlier = false; for (let m = from; m < n; m++) if (!DEADLY.has(getLane(m).type)) { earlier = true; break; }
      if ((n >= from && !earlier) || QUEUE_GAPS.has(n)) lane.pickups.set(path, 'o2_bottle');
    }
  }

  function getLane(n) {
    if (lanes.has(n)) return lanes.get(n);
    const rng = makeRng(baseSeed ^ Math.imul(n + 7919, 2246822519));
    const biome = biomeAt(n);
    const d = difficulty(n);
    const lane = { n, biome: biome.id, alt: altitudeAt(n), ground: biome.ground, sky: biome.sky, obstacles: new Map(), pickups: new Map(), deco: [], special: null };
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
      lane.warn = 1.25;        // seconds of warning before the sweep
      lane.sweepSpeed = 14;    // cells/s
      lane.dir = rng.chance(0.5) ? 1 : -1;
    }
    if (type === 'wind') {
      lane.period = rng.range(3.5, 5.5);
      lane.phase = rng.range(0, lane.period);
      lane.gust = 1.1;           // seconds a gust blows
      lane.warn = 0.9;
      lane.dir = rng.chance(0.5) ? 1 : -1;
    }

    // Static obstacles on safe-ish lanes, never on the guaranteed path column.
    const staticKinds = {
      safe: biome.id === 'base_camp' ? ['tent_orange', 'tent_yellow', 'boulder_a', 'boulder_b', 'gear_barrel', 'oxygen_stack', 'mani_stone', 'prayer_pole']
        : biome.id === 'death_zone' ? ['boulder_a', 'boulder_c', 'oxygen_stack'] : ['boulder_a', 'boulder_b', 'gear_barrel', 'ice_block_a'],
      safe_ice: ['ice_block_a', 'ice_block_b', 'serac_tall', 'ice_block_a'],
      safe_rock: ['boulder_a', 'boulder_b', 'boulder_c'],
      slide: ['ice_block_a', 'ice_block_b'],
      rope: ['rope_anchor', 'ice_block_a', 'boulder_c'],
      rope_flag: ['rope_anchor', 'ice_block_a'],
      camp: biome.id === 'south_col' ? ['tent_orange', 'tent_yellow', 'oxygen_stack', 'boulder_c'] : ['tent_orange', 'tent_yellow', 'tent_mess', 'gear_barrel', 'oxygen_stack', 'puja_chorten'],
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
    }
    // Banks: the rows right before/after a crevasse or stream stay clear, so stepping off a ladder or floe
    // (forward or back) is never blocked by a rock or ice block.
    const below = n > 0 ? peekType(n - 1) : 'safe', above = n > 0 ? peekType(n + 1) : 'safe';
    if (!PLATFORM.has(type) && n > 0 && (PLATFORM.has(below) || PLATFORM.has(above) || (type !== 'slide' && (below === 'slide' || above === 'slide')))) {
      for (const c of [...lane.obstacles.keys()]) if (Math.abs(c) <= COLS) lane.obstacles.delete(c);
    }
    placePickups(lane, n, type, path, !!staticKinds);
    if (type === 'rope_flag') lane.special = 'flag_6650';
    if (n === 3) lane.special = 'dog';
    if (n === -3) { lane.obstacles.set(2, 'snowman'); lane.pickups.delete(2); } // Easter egg: a snowman below Base Camp (hug = bump)
    if (n === SUMMIT_LANE) lane.special = 'summit';
    if (type === 'gate_closed' && n === GATE_LANE + 1) lane.special = 'gate';
    // Easter egg: on about half the routes a yeti waits on the first solid lane at/after YETI_FROM
    if (YETI_FROM > 0 && n >= YETI_FROM && n < YETI_FROM + 8 && !PLATFORM.has(type) && type !== 'camp' && !lane.special) {
      let earlier = false;
      for (let k = YETI_FROM; k < n; k++) if (getLane(k).special === 'yeti') { earlier = true; break; }
      if (!earlier) lane.special = 'yeti';
    }

    // Decorative columns beyond the playable area: always blocked visually (mountain walls)
    for (let c = COLS + 1; c <= DECO; c++) {
      for (const side of [-1, 1]) {
        if (rng.chance(0.55)) lane.deco.push({ x: side * c, kind: rng.pick(decoFor(biome.id, type)) });
      }
    }
    return lane;
  }

  return { getLane, pathAt, summitOpen, seed: baseSeed, yetiFrom: YETI_FROM, avalancheLane: AVAL_LANE, stormPhase };
}

function decoFor(biome, type) {
  if (biome === 'base_camp') return ['boulder_a', 'boulder_b', 'boulder_c', 'tent_orange', 'tent_yellow', 'prayer_pole', 'mani_stone'];
  if (biome === 'icefall' || biome === 'lhotse') return ['ice_block_a', 'ice_block_b', 'serac_tall', 'serac_tall'];
  if (biome === 'yellow_band') return ['boulder_a', 'boulder_c', 'boulder_b'];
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
export function hazardAt(lane, x, t) {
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
  if (lane.type === 'serac') {
    const s = seracState(lane, t);
    if (s.sweeping && Math.abs(x - s.x) < 1.1) return 'serac';
  }
  return null;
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
