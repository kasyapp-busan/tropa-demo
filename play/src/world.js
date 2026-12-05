// Pure, deterministic world model delegating mountain-specific route logic to mountain adapters.
// No three.js here so it can be unit-tested in node and used by the fairness solver and bots.
import { makeRng, hashSeed } from './rng.js';
import {
  BASE_ALT, SUMMIT_ALT, SUMMIT_LANE, M_PER_LANE, FLAG_6650_LANE, SUMMIT_OPEN,
  GATE_LANE, SOUTH_COL_LANE, BALCONY_LANE, STARLIGHT_BAND, RIDGE_BAND,
  SUMMIT_TOP, SUMMIT_POIS, BIOMES, CHECKPOINTS, O2_FROM, QUEUE_LANES, STORM,
  o2TankSeconds as everestO2TankSeconds,
  everestAltitudeAt, everestBiomeAt, createEverestAdapter,
} from './mountains/everest.js';
import {
  K2_BASE_ALT, K2_SUMMIT_ALT, K2_SUMMIT_LANE, K2_SUMMIT_TOP, K2_M_PER_LANE,
  K2_O2_FROM, K2_QUEUE_LANES, K2_QUEUE_GAPS, K2_BASE_BIOMES, K2_CHECKPOINT_BANDS, K2_CHAPTERS,
  K2_SUNRISE_FROM, K2_CHUNK_SIZE, K2_PRACTICE_LANES, K2_CHUNKS, K2_LANDMARKS,
  k2O2TankSeconds, k2AltitudeAt, k2BiomeAt, createK2Adapter,
} from './mountains/k2.js';

export {
  BASE_ALT, SUMMIT_ALT, SUMMIT_LANE, M_PER_LANE, FLAG_6650_LANE, SUMMIT_OPEN,
  GATE_LANE, SOUTH_COL_LANE, BALCONY_LANE, STARLIGHT_BAND, RIDGE_BAND,
  SUMMIT_TOP, SUMMIT_POIS, BIOMES, CHECKPOINTS, O2_FROM, QUEUE_LANES, STORM,
  K2_BASE_ALT, K2_SUMMIT_ALT, K2_SUMMIT_LANE, K2_SUMMIT_TOP, K2_M_PER_LANE,
  K2_O2_FROM, K2_QUEUE_LANES, K2_QUEUE_GAPS, K2_BASE_BIOMES, K2_CHECKPOINT_BANDS, K2_CHAPTERS,
  K2_SUNRISE_FROM, K2_CHUNK_SIZE, K2_PRACTICE_LANES, K2_CHUNKS, K2_LANDMARKS,
};

export const COLS = 4;            // playable columns −4..4
export const DECO = 8;            // decorative columns out to ±8
export const WRAP = 26;           // moving things wrap over x ∈ [−13, 13)
export const CHASE_LEN = 12;      // lanes to climb to outrun an avalanche
export const O2_BOTTLE = 0.45;    // a bottle refills a bit under half the tank

const WEATHER = [['clear', 7], ['calm', 5], ['warn', 2.5], ['whiteout', 9]];
const WEATHER_PERIOD = WEATHER.reduce((a, [, d]) => a + d, 0);

const DEADLY = new Set(['yaks', 'porters', 'trekkers', 'sherpas', 'climbers', 'headlamps', 'falling_ice', 'falling_rock', 'snowballs', 'chute', 'stream', 'crevasse', 'crevasse_wide', 'chasm', 'serac', 'wind', 'queue']);
const MOVING_TYPES = new Set(['yaks', 'porters', 'trekkers', 'sherpas', 'climbers', 'headlamps', 'falling_ice', 'falling_rock', 'snowballs', 'stream', 'crevasse', 'crevasse_wide', 'queue']);
const PASSIVE_HAZARDS = new Set(['chute', 'wind', 'serac']);
const CALM_SAFE = new Set(['safe', 'safe_ice', 'safe_rock', 'rope']);
const PLATFORM = new Set(['stream', 'crevasse', 'crevasse_wide']);

export const isPlatformLane = (t) => PLATFORM.has(t);
export const isChasmLane = (t) => t === 'chasm';
export const isHoleAt = (lane, col) => !!lane?.holes?.has(col);
export const isBridgeAt = (lane, col) => !!lane?.bridges?.has(col);
// glassy ice: a hop keeps sliding until a block, the edge, or the end of the ice field (crampons stop it)
export const isSlideLane = (t) => t === 'slide';
export const isDeadlyType = (t) => DEADLY.has(t);

export function altitudeAt(lane, mountain = 'everest') {
  return mountain === 'k2' ? k2AltitudeAt(lane) : everestAltitudeAt(lane);
}

export function biomeAt(lane, mountain = 'everest') {
  return mountain === 'k2' ? k2BiomeAt(lane) : everestBiomeAt(lane);
}

export function o2TankSeconds(lane, mountain = 'everest') {
  return mountain === 'k2' ? k2O2TankSeconds(lane) : everestO2TankSeconds(lane);
}

function evalWeather(storms, lane, t) {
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

export function weatherAt(world, lane, t) {
  if (world?.adapter?.weatherAt) return world.adapter.weatherAt(world, lane, t);
  const storms = world?.storms || [{ from: STORM.from, to: STORM.to, phase: world?.stormPhase || 0 }];
  return evalWeather(storms, lane, t);
}

export function checkpointLanes(world) {
  if (world?.adapter?.checkpointLanes) return world.adapter.checkpointLanes(world, DEADLY);
  if (world?.checkpointSpecs) {
    return world.checkpointSpecs.map((c) => {
      let lane = c.at;
      for (let k = c.at; k < c.at + 15; k++) { const t = world.getLane(k).type; if (!DEADLY.has(t) && t !== 'gate_closed') { lane = k; break; } }
      return { ...c, lane, alt: world.altitudeAt(lane) };
    });
  }
  return CHECKPOINTS.map((c, i) => {
    let lane = c.at;
    for (let k = c.at; k < c.at + 15; k++) { const t = world.getLane(k).type; if (!DEADLY.has(t) && t !== 'gate_closed') { lane = k; break; } }
    return { band: i + 1, ...c, lane, alt: everestAltitudeAt(lane) };
  });
}

function weightedPick(rng, list) {
  let total = 0;
  for (const [, w] of list) total += w;
  let r = rng.next() * total;
  for (const item of list) { r -= item[1]; if (r <= 0) return item; }
  return list[list.length - 1];
}

const wrapX = (x) => ((((x + WRAP / 2) % WRAP) + WRAP) % WRAP) - WRAP / 2;

const MOVER_SPECS = {
  yaks:          { kinds: ['yak', 'yak_light'], len: 1.5, gap: [2.5, 5.5], speed: [0.9, 1.6], group: [1, 3] },
  porters:       { kinds: ['porter'], len: 0.7, gap: [1.6, 3.6], speed: [0.7, 1.1], group: [1, 4] },
  trekkers:      { kinds: ['trekker_a', 'trekker_b', 'trekker_c'], len: 0.6, gap: [0.25, 0.4], speed: [0.65, 0.95], group: [3, 5], queue: true },
  sherpas:       { kinds: ['sherpa'], len: 0.7, gap: [4, 8], speed: [2.2, 3.2], group: [1, 1] },
  climbers:      { kinds: ['trekker_a', 'trekker_b', 'trekker_c', 'sherpa'], len: 0.6, gap: [0.3, 0.5], speed: [0.6, 0.95], group: [2, 4], queue: true },
  headlamps:     { kinds: ['climber_night'], len: 0.6, gap: [0.3, 0.5], speed: [0.55, 0.85], group: [2, 4], queue: true },
  falling_ice:   { kinds: ['ice_chunk'], len: 0.8, gap: [3.5, 7], speed: [2.6, 4.0], group: [1, 2] },
  falling_rock:  { kinds: ['rock_chunk'], len: 0.7, gap: [3.5, 7], speed: [2.4, 3.6], group: [1, 2] },
  snowballs:     { kinds: ['snowball'], len: 0.85, gap: [3.2, 6.2], speed: [2.1, 3.3], group: [1, 2] },
  stream:        { kinds: ['ice_floe'], len: 1.6, gap: [1.2, 2.2], speed: [0.75, 1.3], group: [1, 1], platform: true },
  crevasse:      { kinds: ['ladder_short', 'ladder'], len: 2.0, gap: [1.4, 2.6], speed: [0.7, 1.2], group: [1, 1], platform: true },
  crevasse_wide: { kinds: ['ladder'], len: 3.0, gap: [1.8, 3.0], speed: [0.65, 1.0], group: [1, 1], platform: true },
};

// Fixed-rope queue: a tight line of climbers with headlamps that shuffles forward a step, then stands.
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

// ---------- world factory ----------
export function createWorld(seed, opts = {}) {
  const lanes = new Map();
  const baseSeed = typeof seed === 'number' ? seed : hashSeed(String(seed));
  const pickSeed = opts.pickupSeed == null ? baseSeed ^ 0x5bd1e995 : hashSeed(String(opts.pickupSeed));
  const adapter = opts.mountain === 'k2'
    ? createK2Adapter(baseSeed, opts)
    : createEverestAdapter(baseSeed, opts);

  // «Вместе» only: the inner K2 wind bands become «Гребни связки» — gusts come faster and last longer,
  // and a braced partner shelters you from further away. Same seed → same ridges for both climbers.
  if (opts.coop && opts.mountain === 'k2' && adapter.windZones?.length > 2) {
    adapter.windZones.forEach((z, i) => {
      if (i === 0 || i >= adapter.windZones.length - 1 || i % 2 === 0) return;
      z.coop = true;
      z.period = Math.max(z.warn + z.gust + 1.4, z.period - 0.5);
      z.gust += 0.3;
    });
  }
  const campByLane = new Map(adapter.camps.map((c) => [c.lane, c]));
  let partnerGifts = { ...(opts.partnerGifts || {}) };

  // Guaranteed walkable column per safe lane (random walk) so static props never wall you in.
  // Flat Int8Array avoids 1,200+ boxed Map entries and prevents stack overflow on cold jumps (Camp V 1014+).
  let pathCols = new Int8Array(1280);
  let maxPathLane = 0;
  function pathAt(lane) {
    if (lane <= 0) return 0;
    if (lane <= maxPathLane) return pathCols[lane];
    if (lane >= pathCols.length) {
      const next = new Int8Array(Math.max(lane + 64, pathCols.length * 2));
      next.set(pathCols);
      pathCols = next;
    }
    const maxC = COLS - 1;
    let prev = pathCols[maxPathLane];
    for (let m = maxPathLane + 1; m <= lane; m++) {
      const r = makeRng(baseSeed ^ Math.imul(m, 2654435761));
      prev = Math.max(-maxC, Math.min(maxC, prev + r.int(-1, 1)));
      pathCols[m] = prev;
    }
    maxPathLane = lane;
    return prev;
  }

  function makeMovers(lane, type, rng, d, { speedMul = 1, specTransform } = {}) {
    if (type === 'queue') return makeQueue(lane, rng);
    const prevL = lane > 0 ? getLane(lane - 1) : null;
    // Always alternate direction on consecutive moving lanes so adjacent streams never phase-lock into an impassable wall
    const dir = (prevL && prevL.movers && prevL.dir) ? -prevL.dir : (rng.chance(0.5) ? 1 : -1);
    let spec = MOVER_SPECS[type];
    if (!spec) return null;
    if (specTransform) spec = specTransform(lane, type, spec);
    const speed = rng.range(spec.speed[0], spec.speed[1]) * (0.8 + 0.55 * d) * (spec.platform ? 1 : speedMul); // keep platforms fair
    if (spec.platform) {
      // Even spacing so a ladder/floe always comes by soon; hookGap chasms use wider spacing tailored for E/Shift Hook.
      const kind0 = rng.pick(spec.kinds);
      const len = spec.hookGap ? spec.len : (kind0 === 'ladder_short' ? 2.0 : kind0 === 'ladder' ? 3.0 : spec.len);
      const gap = spec.hookGap
        ? rng.range(spec.gap[0], spec.gap[1])
        : Math.max(0.9, rng.range(spec.gap[0], spec.gap[1]) * (1 - 0.2 * d));
      const count = Math.max(2, Math.floor(WRAP / (len + gap)));
      const spacing = WRAP / count;
      const x0 = rng.range(-WRAP / 2, WRAP / 2);
      const movers = [];
      for (let i = 0; i < count; i++) movers.push({ x0: x0 + i * spacing, len, kind: kind0 });
      return { dir, speed, movers, platform: true };
    }
    const movers = [];
    let x = rng.range(-WRAP / 2, WRAP / 2);
    let guard = 0;
    while (guard++ < 40) {
      const g = rng.int(spec.group[0], spec.group[1]);
      for (let i = 0; i < g; i++) {
        const kind = rng.pick(spec.kinds);
        const len = kind === 'ladder_short' ? 2.0 : kind === 'ladder' ? 3.0 : spec.len;
        movers.push({ x0: x, len, kind });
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
    for (const cm of adapter.camps) {
      const existing = lanes.get(cm.lane);
      if (existing) {
        applyCampGift(existing, cm);
        touched.push(cm.lane);
      }
    }
    return touched;
  }

  const isK2 = adapter.id === 'k2';
  let keepLo = null;
  let keepHi = null;
  function keepRange(lo, hi) {
    if (lo == null || hi == null || !Number.isFinite(lo) || !Number.isFinite(hi)) {
      keepLo = null;
      keepHi = null;
      return;
    }
    keepLo = Math.floor(Math.min(lo, hi));
    keepHi = Math.ceil(Math.max(lo, hi));
  }
  const inKeepRange = (k) => keepLo != null && k >= keepLo && k <= keepHi;
  function evictBefore(minLane) {
    const cut = Math.floor(minLane);
    if (!Number.isFinite(cut)) return 0;
    let removed = 0;
    for (const k of lanes.keys()) {
      if (k < cut && !inKeepRange(k)) {
        lanes.delete(k);
        removed++;
      }
    }
    return removed;
  }
  function autoEvictK2(curN) {
    if (!isK2 || lanes.size <= 110) return;
    const cut = curN - 44;
    for (const k of lanes.keys()) {
      if (k < cut && !inKeepRange(k)) lanes.delete(k);
    }
  }
  function cacheSize() {
    return lanes.size;
  }

  const helpers = {
    lanes, baseSeed, pickSeed, pathAt, getLane, makeMovers, applyCampGift, campByLane,
    autoEvict: isK2 ? autoEvictK2 : null,
    weightedPick, COLS, DECO, WRAP, CHASE_LEN, DEADLY, MOVING_TYPES, PASSIVE_HAZARDS, CALM_SAFE, PLATFORM,
  };

  function getLane(n) {
    const lane = adapter.generateLane(world, n, helpers);
    if (isK2 && lanes.size > 110) autoEvictK2(n);
    return lane;
  }

  const world = {
    adapter,
    mountain: adapter.id,
    baseAlt: adapter.baseAlt,
    summitAlt: adapter.summitAlt,
    summitLane: adapter.summitLane,
    summitTop: adapter.summitTop,
    o2From: adapter.o2From,
    queueLanes: adapter.queueLanes,
    queueGaps: adapter.queueGaps || null,
    chapters: adapter.chapters,
    getLane,
    evictBefore,
    keepRange,
    cacheSize,
    pathAt,
    biomeAt: (n) => adapter.biomeAt(n),
    altitudeAt: (n) => adapter.altitudeAt(n),
    chapterAt: (n) => adapter.chapterAt(n),
    o2TankSeconds: (n) => adapter.o2TankSeconds(n),
    segmentHasVoid: (n) => adapter.segmentHasVoid(world, n, helpers),
    forcedLaneAt: (n) => adapter.forcedLaneAt(world, n),
    summitOpen: adapter.summitOpen,
    seed: baseSeed,
    yetiFrom: adapter.yetiFrom,
    avalancheLane: adapter.avalancheLane,
    avalancheLanes: adapter.avalancheLanes,
    guideLane: adapter.guideLane,
    stormPhase: adapter.stormPhase,
    storms: adapter.storms,
    windZones: adapter.windZones || [],
    zoneWindAt: (lane, t) => zoneWindAt(world, lane, t),
    checkpointSpecs: adapter.checkpointSpecs,
    camps: adapter.camps,
    attachPartnerGifts,
    signs: adapter.signs,
    overrides: adapter.overrides,
    forks: adapter.forks,
    chooseFork: (forkIdx, side) => adapter.chooseFork(world, forkIdx, side, helpers),
    flagBonusAt: (n) => adapter.flagBonusAt(n),
  };

  return world;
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

// Deadly overlap with moving things at column-float x (player half-width 0.30)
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

// Mid-air sweeping ice-shard hazard inside K2 platformless chasm lanes.
export function chasmHazardAt(lane, x, t) {
  if (!lane || lane.type !== 'chasm' || !lane.chasmShards?.length) return null;
  const half = 0.30;
  for (const m of lane.chasmShards) {
    const mx = moverX(lane, m, t);
    const a = lane.dir > 0 ? mx - m.len : mx;
    const b = lane.dir > 0 ? mx : mx + m.len;
    if (x + half > a + 0.08 && x - half < b - 0.08) return 'ice_shard';
  }
  return null;
}

// Zone-wide K2 alpine wind rhythm: calm -> warn (unmistakable telegraph) -> gust (physical shove).
export function zoneWindAt(world, lane, t) {
  const zones = world?.windZones;
  if (!zones?.length) return null;
  for (let zi = 0; zi < zones.length; zi++) {
    const z = zones[zi];
    if (lane < z.from || lane > z.to) continue;
    const calmDur = Math.max(1.0, z.period - z.warn - z.gust);
    const shifted = t + z.phase;
    const cyc = ((shifted % z.period) + z.period) % z.period;
    const cycleIdx = Math.floor(shifted / z.period);
    const gustId = cycleIdx * 1000 + zi;
    const strength = z.strength || 2;
    if (cyc < calmDur) {
      return { phase: 'calm', dir: z.dir, k: 0, warnFrac: 0, left: calmDur - cyc, dur: calmDur, gustId, strength, zoneFrom: z.from, zoneTo: z.to, coop: !!z.coop };
    }
    if (cyc < calmDur + z.warn) {
      const warnFrac = Math.max(0, Math.min(1, (cyc - calmDur) / z.warn));
      return { phase: 'warn', dir: z.dir, k: 0.25 + 0.45 * warnFrac, warnFrac, left: calmDur + z.warn - cyc, dur: z.warn, gustId, strength, zoneFrom: z.from, zoneTo: z.to, coop: !!z.coop };
    }
    return { phase: 'gust', dir: z.dir, k: 1, warnFrac: 1, left: z.period - cyc, dur: z.gust, gustId, strength, zoneFrom: z.from, zoneTo: z.to, coop: !!z.coop };
  }
  return null;
}

// Find a strictly calm, obstacle-free, non-fragile, non-hole landing tile for K2 Bold Shortcut.
// Never lands on hazards/wind/slide/crevasse/chasm/avalanche, and never skips over an upcoming camp or unchosen fork.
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
      if (!CALM.has(L.type) || L.type === 'chasm') continue;
      const pathX = world.pathAt(cand);
      const colOrder = [pathX];
      for (const dx of [1, -1, 2, -2, 3, -3, 4, -4]) {
        if (Math.abs(pathX + dx) <= COLS) colOrder.push(pathX + dx);
      }
      for (const x of colOrder) {
        if (!L.obstacles.has(x) && !L.fragile?.has(x) && !L.holes?.has(x)) return { lane: cand, x };
      }
    }
  }
  return null;
}
