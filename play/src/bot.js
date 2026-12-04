// Autoplay bot: plans with the same analytic world queries the sim uses. Used for ?autoplay=1 demos,
// screenshots, and the bot-metrics test. style: 'cautious' | 'average' | 'reckless'.
import { hazardAt, platformAt, isPlatformLane, isChasmLane, isHoleAt, isBridgeAt, COLS, moverX } from './world.js';
import { HOP_TIME } from './sim.js';

const STYLES = {
  cautious: { look: 1.1, stay: 1.0, react: 0.12, patience: 5.5 },
  average:  { look: 0.8, stay: 0.7, react: 0.18, patience: 4.5 },
  reckless: { look: 0.45, stay: 0.4, react: 0.25, patience: 2.5 },
};

export function createBot(world, sim, style = 'average') {
  const P = STYLES[style] || STYLES.average;
  let think = 0;

  // Is cell (lane, x) survivable from t0 for dur seconds (incl. being carried on a platform)?
  function survivable(laneN, x, t0, dur) {
    const lane = world.getLane(laneN);
    if (Math.abs(x) > COLS || lane.obstacles.has(x)) return false;
    if (isHoleAt(lane, x)) return false;
    if (isChasmLane(lane.type) && !isBridgeAt(lane, x)) return false;
    if (sim.state?.collapsed?.has?.(`${laneN},${x}`)) return false;
    if (isPlatformLane(lane.type)) {
      const p = platformAt(lane, x, t0);
      if (!p) return false;
      const off = x - moverX(lane, p, t0);
      for (let t = t0; t <= t0 + dur; t += 0.05) if (Math.abs(moverX(lane, p, t) + off) > COLS + 0.2) return false;
      return true;
    }
    for (let t = t0; t <= t0 + dur; t += 0.03) if (hazardAt(lane, x, t)) return false;
    return true;
  }

  function decide(dt) {
    const s = sim.state;
    if (!s.alive || s.hop >= 0) return null;
    think -= dt; if (think > 0) return null;
    think = P.react * (0.6 + Math.random() * 0.8);
    const now = s.t, land = now + HOP_TIME * 0.75;
    const x = Math.round(s.x);
    const here = world.getLane(s.lane);
    // on a platform we are where the platform is; use the float x rounded for hops
    const stayOk = isPlatformLane(here.type)
      ? (() => { const p = s.riding; if (!p) return false; for (let t = now; t < now + P.stay; t += 0.05) if (Math.abs(moverX(here, p, t) + s.rideOffset) > COLS + 0.1) return false; return true; })()
      : survivable(s.lane, x, now, P.stay);
    const opts = [
      ['up', s.lane + 1, x, 10],
      ['left', s.lane, x - 1, 2 + (x > 0 ? 1 : 0)],
      ['right', s.lane, x + 1, 2 + (x < 0 ? 1 : 0)],
      ['down', s.lane - 1, x, 0],
    ];
    let best = null;
    for (const [dir, ln, cx, base] of opts) {
      if (!survivable(ln, cx, land, P.look)) continue;
      let sc = base;
      // look one more lane ahead from the candidate cell
      if (survivable(ln + 1, cx, land + HOP_TIME + 0.15, P.look * 0.6)) sc += 3;
      if (dir !== 'up' && !stayOk) sc += 4;
      const pk = world.getLane(ln).pickups.get(cx);
      if (pk === 'o2_bottle' && s.o2 < 0.8) sc += 9; // go for oxygen on the way
      // look for a bottle a lane or two ahead in this column when the tank runs low
      if (s.o2 < 0.55 && dir !== 'down') for (let k = 1; k <= 3; k++) if (world.getLane(ln + k).pickups.get(cx) === 'o2_bottle') { sc += 5 - k; break; }
      sc += Math.random() * 0.5;
      if (!best || sc > best.sc) best = { dir, sc };
    }
    if (!best) { if (s.idle > 7.2) return 'up'; return null; }
    if (best.dir === 'up') return 'up';
    if (!stayOk) return best.dir;
    if (s.chase?.phase === 'run' || s.o2 < 0.5) return best.dir; // no time to wait
    if (s.idle > P.patience) return best.dir; // reposition before the lammergeier comes
    return null;
  }
  return { decide };
}
