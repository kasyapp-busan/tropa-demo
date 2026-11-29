// Player simulation: grid hops, riding ladders/floes, hazards, pickups, vulture, gate,
// plus the set pieces: icefall avalanche chase, glassy ice slides, Geneva Spur weather, Death Zone oxygen.
// Pure logic (no three.js). Emits events for the renderer and audio.
import { COLS, GATE_LANE, SUMMIT_LANE, hazardAt, platformAt, platformSpan, moverX, windState, isPlatformLane, isSlideLane, altitudeAt,
  CHASE_LEN, O2_FROM, O2_BOTTLE, o2TankSeconds, weatherAt } from './world.js';

export const LAND_TOL = 0.42; // landing on a moving ladder/floe is forgiving: you get pulled onto it

export const HOP_TIME = 0.135;      // seconds per hop (snappy)
export const IDLE_VULTURE = 8.0;    // seconds without moving before the lammergeier comes
export const BACK_LIMIT = 5;        // lanes you may retreat below your best before it comes
export const SHIELD_INVULN = 1.2;
export const SLIDE_TIME = 0.07;     // seconds per cell sliding on glassy ice
export const CRAMPON_ROWS = 30;     // crampons last this many new rows
export const ROPE_INVULN = 1.5;
// avalanche: rumbles for CHASE_WARN s, then rolls up from CHASE_START lanes behind at CHASE_SPEED lanes/s
export const CHASE_WARN = 1.6, CHASE_START = 5, CHASE_SPEED = 1.5;
const FALLS = new Set(['crevasse', 'stream', 'swept', 'wind']); // what the Sherpa rope catches

export function createSim(world, opts = {}) {
  const s = {
    t: 0, x: 0, lane: 0, fromX: 0, fromLane: 0, toX: 0, toLane: 0, hop: -1, facing: 'up',
    riding: null, rideOffset: 0, alive: true, cause: null, maxLane: 0, tokens: 0, litter: 0,
    shield: 0, invuln: 0, idle: 0, queue: null, events: [], windGust: new Map(), vultureWarned: false,
    started: false, collected: new Set(), deathT: 0, summited: false,
    sliding: false, crampons: 0, rope: 0, o2: 1, o2Low: false,
    chase: null,          // { phase: 'warn' | 'run' | 'done', front (lane float), t0 }
    weather: null,        // Geneva Spur only: { phase, k, left, dur }
  };

  const emit = (type, data = {}) => s.events.push({ type, t: s.t, ...data });
  const laneObj = (n) => world.getLane(n);

  function input(dir) {
    if (!s.alive) return;
    s.started = true;
    if (s.hop >= 0) { s.queue = dir; return; } // buffer one input during a hop
    startHop(dir);
  }

  // the lane she's (mostly) in as a float, for the avalanche front
  const laneF = () => (s.hop >= 0 ? s.fromLane + (s.toLane - s.fromLane) * Math.min(1, s.hop) : s.lane);

  function startHop(dir) {
    // On a ladder/floe your position is continuous. Hops onto another platform (or along this one) keep it;
    // hops onto solid ground snap to the nearest column. (Rounding everything made ladder-to-ladder hops miss.)
    const vertical = dir === 'up' || dir === 'down';
    let tl = s.lane + (dir === 'up' ? 1 : dir === 'down' ? -1 : 0);
    const targetPlat = isPlatformLane(laneObj(tl).type);
    const fromX = s.riding ? s.x : Math.round(s.x);
    let tx = vertical ? fromX : fromX + (dir === 'left' ? -1 : 1);
    if (!targetPlat) tx = vertical ? Math.max(-COLS, Math.min(COLS, Math.round(tx))) : Math.round(tx);
    s.facing = dir;
    s.idle = 0;
    if (Math.abs(tx) > COLS + (targetPlat ? 0.45 : 0)) { emit('bump', { dir }); return; }
    if (tl > GATE_LANE && !world.summitOpen) {
      emit('bump', { dir, gate: true }); emit('gate');
      // a calm ending, not a death: the summit opens with the expedition on 31 Dec
      s.alive = false; s.cause = 'gate'; s.deathT = s.t; emit('death', { cause: 'gate', lane: s.lane, x: s.x, alt: altitudeAt(s.maxLane) });
      return;
    }
    if (tl > SUMMIT_LANE + 6) { emit('bump', { dir }); return; }
    const target = laneObj(tl);
    if (!targetPlat && target.obstacles.has(tx)) { emit('bump', { dir, prop: target.obstacles.get(tx) }); return; }
    s.fromX = s.x; s.fromLane = s.lane; s.toX = tx; s.toLane = tl; s.hop = 0;
    s.riding = null; s.sliding = false;
    emit('hop', { dir, fromLane: s.lane, toLane: tl });
  }

  // on glassy ice (no crampons) keep going the way she hopped: until a block, the edge, or the end of the ice
  function nextSlide() {
    if (s.crampons > 0 || !isSlideLane(laneObj(s.lane).type)) return null;
    const d = s.facing;
    if (d === 'left' || d === 'right') {
      const nx = s.x + (d === 'left' ? -1 : 1);
      return Math.abs(nx) <= COLS && !laneObj(s.lane).obstacles.has(nx) ? [s.lane, nx] : null;
    }
    const nl = s.lane + (d === 'up' ? 1 : -1), L = laneObj(nl);
    return isSlideLane(L.type) && !L.obstacles.has(s.x) ? [nl, s.x] : null;
  }

  function land() {
    const wasSliding = s.sliding;
    s.hop = -1; s.x = s.toX; s.lane = s.toLane; s.sliding = false;
    const lane = laneObj(s.lane);
    if (isPlatformLane(lane.type)) {
      const p = platformAt(lane, s.x, s.t, LAND_TOL);
      if (!p) return die(lane.type === 'stream' ? 'stream' : 'crevasse');
      const [a, b] = platformSpan(lane, p, s.t);
      s.x = Math.max(a + 0.2, Math.min(b - 0.2, s.x)); // pulled safely onto it
      s.riding = p;
      s.rideOffset = s.x - moverX(lane, p, s.t);
    }
    if (s.lane > s.maxLane) {
      s.maxLane = s.lane;
      if (s.crampons > 0 && --s.crampons === 0) emit('crampons_off');
      emit('progress', { lane: s.lane, alt: altitudeAt(s.lane), biome: lane.biome });
      if (s.lane >= SUMMIT_LANE && !s.summited) { s.summited = true; s.summitT = s.t; emit('summit'); }
      if (s.lane === world.avalancheLane && !s.chase) { s.chase = { phase: 'warn', t0: s.t, front: s.lane - CHASE_START }; emit('avalanche_warn'); }
      if (s.chase && s.chase.phase !== 'done' && s.lane >= world.avalancheLane + CHASE_LEN) { s.chase.phase = 'done'; s.chase.t0 = s.t; s.tokens += 5; emit('avalanche_end', { bonus: 5 }); }
    }
    const key = `${s.lane},${s.x}`;
    const pk = lane.pickups.get(s.x);
    if (pk && !s.collected.has(key)) {
      s.collected.add(key);
      const bonus = pk === 'token_flag' && s.weather?.phase === 'clear' ? 2 : 1; // Geneva Spur clear window: double flags
      if (pk === 'token_flag') s.tokens += bonus;
      if (pk === 'tea_thermos') s.shield = 1;
      if (pk === 'litter') s.litter++;
      if (pk === 'o2_bottle') s.o2 = Math.min(1, s.o2 + O2_BOTTLE);
      if (pk === 'crampons') s.crampons = CRAMPON_ROWS;
      if (pk === 'sherpa_rope') s.rope = 1;
      emit('pickup', { kind: pk, lane: s.lane, x: s.x, bonus });
    }
    const next = nextSlide();
    if (next) {
      // keep sliding: a flat, fast "hop" to the next cell (inputs buffer until she stops)
      s.fromX = s.x; s.fromLane = s.lane; s.toLane = next[0]; s.toX = next[1]; s.hop = 0; s.sliding = true;
      if (!wasSliding) emit('slide', { lane: s.lane, x: s.x, dir: s.facing });
      return;
    }
    emit('land', { lane: s.lane, x: s.x, ground: lane.ground, riding: !!s.riding, slid: wasSliding });
    if (s.queue) { const q = s.queue; s.queue = null; startHop(q); }
  }

  // Sherpa rope: a fall is caught and she's pulled back onto the nearest solid ground behind
  function rescue() {
    const want = Math.max(-COLS, Math.min(COLS, Math.round(s.x)));
    for (let k = s.lane - (isPlatformLane(laneObj(s.lane).type) ? 1 : 0); k >= s.lane - 4; k--) {
      const L = laneObj(k);
      if (isPlatformLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8]) {
        const x = want + dx;
        if (Math.abs(x) > COLS || L.obstacles.has(x)) continue;
        s.rope = 0; s.invuln = ROPE_INVULN; s.riding = null; s.hop = -1; s.sliding = false; s.queue = null;
        s.lane = k; s.x = x; s.idle = 0;
        emit('rope', { lane: k, x });
        return true;
      }
    }
    return false;
  }

  function die(cause) {
    if (!s.alive) return;
    if (s.rope && FALLS.has(cause) && rescue()) return;
    if (s.shield && !FALLS.has(cause) && !['vulture', 'avalanche', 'oxygen'].includes(cause)) {
      s.shield = 0; s.invuln = SHIELD_INVULN; emit('shield'); return;
    }
    s.alive = false; s.cause = cause; s.deathT = s.t; s.riding = null; s.hop = -1;
    emit('death', { cause, lane: s.lane, x: s.x, alt: altitudeAt(s.maxLane) });
  }

  function step(dt) {
    s.t += dt;
    if (!s.alive) return;
    if (s.summited && s.t - s.summitT > 3.5) { s.alive = false; s.cause = 'summit'; s.deathT = s.t; emit('death', { cause: 'summit', lane: s.lane, x: s.x, alt: altitudeAt(s.maxLane) }); return; }
    if (s.invuln > 0) s.invuln -= dt;
    if (s.started) s.idle += dt;

    if (s.hop >= 0) {
      s.hop += dt / (s.sliding ? SLIDE_TIME : HOP_TIME);
      const k = Math.min(1, s.hop);
      s.x = s.fromX + (s.toX - s.fromX) * k;
      if (s.hop >= 1) land();
    } else if (s.riding) {
      const lane = laneObj(s.lane);
      s.x = moverX(lane, s.riding, s.t) + s.rideOffset;
      if (Math.abs(s.x) > COLS + 0.55) die('swept');
    }
    if (!s.alive) return;

    // Hazards on the lane we're (mostly) in
    // forgiving: you count as being in the new lane only near the end of the hop
    const curLane = s.hop >= 0 && s.hop > 0.8 ? s.toLane : (s.hop >= 0 ? s.fromLane : s.lane);
    const lane = laneObj(curLane);
    if (s.invuln <= 0) {
      const h = hazardAt(lane, s.x, s.t);
      if (h) die(h === 'serac' ? 'serac' : lane.type === 'queue' ? 'queue' : 'hit:' + h);
    }
    if (!s.alive) return;

    // Icefall avalanche: rumble, then a wall of snow rolls up the lanes behind her
    const ch = s.chase;
    if (ch && ch.phase !== 'done') {
      if (ch.phase === 'warn' && s.t - ch.t0 >= CHASE_WARN) { ch.phase = 'run'; emit('avalanche_run'); }
      if (ch.phase === 'run') {
        ch.front += CHASE_SPEED * dt;
        if (ch.front >= laneF() - 0.3) { die('avalanche'); return; }
      }
    }

    // Geneva Spur weather (pure function of time; the sim only needs it for the double-flag window)
    const wNow = weatherAt(world, s.lane, s.t);
    if ((wNow?.phase || null) !== (s.weather?.phase || null)) emit('weather', { phase: wNow?.phase || null, from: s.weather?.phase || null });
    s.weather = wNow;

    // Death Zone oxygen: the tank runs down while she climbs; empty = the end of the run
    if (s.started && s.lane >= O2_FROM && s.lane < SUMMIT_LANE && !s.summited) {
      s.o2 -= dt / o2TankSeconds(s.lane);
      if (s.o2 < 0.28 && !s.o2Low) { s.o2Low = true; emit('o2_low'); }
      if (s.o2 > 0.4) s.o2Low = false;
      if (s.o2 <= 0) { s.o2 = 0; die('oxygen'); return; }
    }

    // Wind gusts push you one column (Death Zone)
    if (lane.type === 'wind' && s.hop < 0 && !(s.crampons > 0)) {
      const w = windState(lane, s.t);
      const gustId = Math.floor((s.t + lane.phase) / lane.period);
      if (w.blowing && s.windGust.get(curLane) !== gustId) {
        s.windGust.set(curLane, gustId);
        const nx = Math.round(s.x) + w.dir;
        if (Math.abs(nx) > COLS) die('wind');
        else if (!lane.obstacles.has(nx)) { s.fromX = s.x; s.fromLane = s.lane; s.toX = nx; s.toLane = s.lane; s.hop = 0; emit('gust', { dir: w.dir }); }
      }
    }

    // The lammergeier: too idle, or retreated too far
    if (s.started && (s.idle > IDLE_VULTURE - 1.6 || s.lane < s.maxLane - BACK_LIMIT + 1) && !s.vultureWarned) { s.vultureWarned = true; emit('vulture_warn'); }
    if (s.idle < IDLE_VULTURE - 1.6 && s.lane >= s.maxLane - BACK_LIMIT + 1) s.vultureWarned = false;
    if (s.started && !s.summited && (s.idle > IDLE_VULTURE || s.lane < s.maxLane - BACK_LIMIT)) die('vulture');
  }

  function drain() { const e = s.events; s.events = []; return e; }
  return { state: s, input, step, drain };
}
