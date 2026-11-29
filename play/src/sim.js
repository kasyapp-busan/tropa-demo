// Player simulation: grid hops, riding ladders/floes, hazards, pickups, vulture, gate.
// Pure logic (no three.js). Emits events for the renderer and audio.
import { COLS, GATE_LANE, SUMMIT_LANE, hazardAt, platformAt, moverX, windState, isPlatformLane, altitudeAt } from './world.js';

export const HOP_TIME = 0.135;      // seconds per hop (snappy)
export const IDLE_VULTURE = 8.0;    // seconds without moving before the lammergeier comes
export const BACK_LIMIT = 5;        // lanes you may retreat below your best before it comes
export const SHIELD_INVULN = 1.2;

export function createSim(world, opts = {}) {
  const s = {
    t: 0, x: 0, lane: 0, fromX: 0, fromLane: 0, toX: 0, toLane: 0, hop: -1, facing: 'up',
    riding: null, rideOffset: 0, alive: true, cause: null, maxLane: 0, tokens: 0, litter: 0,
    shield: 0, invuln: 0, idle: 0, queue: null, events: [], windGust: new Map(), vultureWarned: false,
    started: false, collected: new Set(), deathT: 0, summited: false,
  };

  const emit = (type, data = {}) => s.events.push({ type, t: s.t, ...data });
  const laneObj = (n) => world.getLane(n);

  function input(dir) {
    if (!s.alive) return;
    s.started = true;
    if (s.hop >= 0) { s.queue = dir; return; } // buffer one input during a hop
    startHop(dir);
  }

  function startHop(dir) {
    const baseX = Math.round(s.x);
    let tx = baseX, tl = s.lane;
    if (dir === 'up') tl++; else if (dir === 'down') tl--; else if (dir === 'left') tx--; else if (dir === 'right') tx++;
    s.facing = dir;
    s.idle = 0;
    if (Math.abs(tx) > COLS) { emit('bump', { dir }); return; }
    if (tl > GATE_LANE && !world.summitOpen) {
      emit('bump', { dir, gate: true }); emit('gate');
      // a calm ending, not a death: the summit opens with the expedition on 31 Dec
      s.alive = false; s.cause = 'gate'; s.deathT = s.t; emit('death', { cause: 'gate', lane: s.lane, x: s.x, alt: altitudeAt(s.maxLane) });
      return;
    }
    if (tl > SUMMIT_LANE + 6) { emit('bump', { dir }); return; }
    const target = laneObj(tl);
    if (target.obstacles.has(tx)) { emit('bump', { dir, prop: target.obstacles.get(tx) }); return; }
    s.fromX = s.x; s.fromLane = s.lane; s.toX = tx; s.toLane = tl; s.hop = 0;
    s.riding = null;
    emit('hop', { dir, fromLane: s.lane, toLane: tl });
  }

  function land() {
    s.hop = -1; s.x = s.toX; s.lane = s.toLane;
    const lane = laneObj(s.lane);
    if (isPlatformLane(lane.type)) {
      const p = platformAt(lane, s.x, s.t);
      if (!p) return die(lane.type === 'stream' ? 'stream' : 'crevasse');
      s.riding = p;
      s.rideOffset = s.x - moverX(lane, p, s.t);
    }
    if (s.lane > s.maxLane) {
      s.maxLane = s.lane;
      emit('progress', { lane: s.lane, alt: altitudeAt(s.lane), biome: lane.biome });
      if (s.lane >= SUMMIT_LANE && !s.summited) { s.summited = true; s.summitT = s.t; emit('summit'); }
    }
    const key = `${s.lane},${s.x}`;
    const pk = lane.pickups.get(s.x);
    if (pk && !s.collected.has(key)) {
      s.collected.add(key);
      if (pk === 'token_flag') s.tokens++;
      if (pk === 'tea_thermos') s.shield = 1;
      if (pk === 'litter') s.litter++;
      emit('pickup', { kind: pk, lane: s.lane, x: s.x });
    }
    emit('land', { lane: s.lane, x: s.x, ground: lane.ground, riding: !!s.riding });
    if (s.queue) { const q = s.queue; s.queue = null; startHop(q); }
  }

  function die(cause) {
    if (!s.alive) return;
    if (s.shield && cause !== 'crevasse' && cause !== 'stream' && cause !== 'vulture' && cause !== 'swept') {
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
      s.hop += dt / HOP_TIME;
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
      if (h) die(h === 'serac' ? 'serac' : 'hit:' + h);
    }
    if (!s.alive) return;

    // Wind gusts push you one column (Death Zone)
    if (lane.type === 'wind' && s.hop < 0) {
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
