// Deep module for K2 crisp 2-verb Ice-Axe actions (Brace / Leap + Anchor fallback),
// derived twist/starter-kit/Alpine Flow modifiers, refuge/practice lane detection, and multi-lane trigger scanning.
// Pure logic (no Three.js or DOM) so it can be unit-tested in Node and shared by sim/view/hud/main.
import {
  COLS,
  K2_SUMMIT_LANE,
  isPlatformLane,
  isChasmLane,
  isHoleAt,
  isBridgeAt,
  zoneWindAt,
  chuteState,
  seracState,
  hazardAt,
  platformAt,
  platformSpan,
} from './world.js';

export const ACTION_KEY_HINT = 'E / Shift';

export const ACTION_PRIORITY = Object.freeze([
  'brace',
  'leap',
  'anchor',
]);

export const ACTION_LABELS = Object.freeze({
  brace: 'Удержаться',
  leap: 'Перепрыгнуть',
  anchor: 'Ледоруб',
});

export const HOOK_REACH_TOL = 1.8;
export const HOOK_GAP_REACH_TOL = 2.6;

const DIR_DELTA = Object.freeze({
  up: [1, 0],
  down: [-1, 0],
  left: [0, -1],
  right: [0, 1],
});

const EMPTY_ACTION = Object.freeze({
  kind: null,
  label: null,
  keyHint: ACTION_KEY_HINT,
  targetLane: null,
  targetX: null,
  worldPos: null,
  ready: false,
  active: false,
  urgent: false,
  hardGate: false,
});

// Lightweight compatibility exports (kept so view.js / live.js / external callers never break)
export function crateKey(laneN, x) {
  return `${laneN}:${x}`;
}

export function isCrateBroken(state, laneN, x) {
  if (!state?.brokenCrates) return false;
  return state.brokenCrates.has(`${laneN}:${x}`) || state.brokenCrates.has(`${laneN},${x}`);
}

export function gustDriftOffset() {
  return 0;
}

export function hasCrateAt() {
  return false;
}

// True when a static obstacle occupies (laneN, x).
export function isObstacleBlocking(lane, laneN, x, state) {
  if (!lane?.obstacles?.has?.(x)) return false;
  const kind = lane.obstacles.get(x);
  if ((kind === 'frozen_crate' || kind === 'ice_crate') && isCrateBroken(state, laneN, x)) {
    return false;
  }
  return true;
}

// Lightweight compatibility helper for platform lookup.
export function findHookPlatform(lane, x, t, tol = HOOK_REACH_TOL) {
  if (!lane || !isPlatformLane(lane.type)) return null;
  const plat = platformAt(lane, x, t, tol);
  if (!plat) return null;
  const [a, b] = platformSpan(lane, plat, t);
  const clampedX = Math.max(-COLS, Math.min(COLS, Math.max(a + 0.25, Math.min(b - 0.25, x))));
  if (Math.abs(clampedX) > COLS + 0.35) return null;
  return { mover: plat, targetX: clampedX, span: [a, b], drift: 0 };
}

// Collect active modifier IDs from both state.twists (capped at MAX_TWISTS = 4)
// and state.starterKit (dedicated slot outside MAX_TWISTS).
export function activeModifierIds(state) {
  const ids = new Set();
  if (Array.isArray(state?.twists)) {
    for (const id of state.twists) {
      if (typeof id === 'string' && id) ids.add(id);
    }
  }
  const kit = state?.starterKit;
  if (typeof kit === 'string' && kit) {
    ids.add(kit);
  } else if (kit && typeof kit === 'object' && typeof kit.id === 'string' && kit.id) {
    ids.add(kit.id);
  }
  return ids;
}

// Single source of truth for derived gameplay/UI/FX modifiers from twists + starterKit + Alpine Flow.
export function deriveModifiers(state) {
  const ids = activeModifierIds(state);
  const rawKit = typeof state?.starterKit === 'string'
    ? state.starterKit
    : (state?.starterKit?.id ?? null);
  // Normalize legacy starter kit IDs to kit_belay
  const starterKit = (rawKit === 'kit_thermos' || rawKit === 'kit_scout') ? 'kit_belay' : rawKit;

  const kitLeaper = ids.has('kit_leaper');
  const kitCrampons = ids.has('kit_crampons');
  const kitBelay = ids.has('kit_belay') || ids.has('kit_thermos') || ids.has('kit_scout');

  const leapSurge = ids.has('leap_surge');
  const perfectBraceCard = ids.has('perfect_brace');
  const windSail = ids.has('wind_sail') || ids.has('wind_sail_parka');
  const pitonTether = ids.has('piton_tether') || kitBelay;
  const cramponRhythm = ids.has('crampon_rhythm');
  const alpineLungs = ids.has('alpine_lungs');

  const blocksSlide = ids.has('grip_crampons') || kitCrampons;
  const blocksWind = false; // wind always stays interactive; crampons weaken shove & widen Perfect Brace!
  const heavyWindPoise = kitCrampons || ids.has('grip_crampons');
  const perfectBraceWindow = (kitCrampons || ids.has('grip_crampons')) ? 0.85 : 0.55;
  const perfectBraceFlags = kitCrampons ? 2 : 1;
  const curveLeap = kitLeaper;
  const leapFlagBonus = kitLeaper ? 1 : 0;
  const leapPoiseSec = leapSurge ? 0.55 : (kitLeaper ? 0.35 : 0);
  const leapSurgeFlowBonus = leapSurge ? 1 : 0;
  const softensWhiteout = ids.has('bright_lantern') || kitBelay;
  const highlightsHazards = ids.has('bright_lantern') || kitBelay;
  const widensNightCone = ids.has('bright_lantern') || kitBelay;
  const o2DrainScale = alpineLungs ? 0.70 : 1;
  const o2SkillGain = alpineLungs ? 0.22 : 0.08;
  const flowThreshold = cramponRhythm ? 2 : 3;
  const flowGraceSec = cramponRhythm ? 9.5 : 7.5;
  const baseCdScale = kitLeaper ? 0.58 : (cramponRhythm ? 0.78 : 1);
  const axeCooldownScale = state?.alpineFlow ? +(baseCdScale * 0.65).toFixed(4) : baseCdScale;
  const anchorDurationBonus = (kitCrampons || ids.has('grip_crampons')) ? 0.45 : 0;

  return {
    activeIds: [...ids],
    starterKit,
    // Starter kit flags
    kitLeaper,
    kitCrampons,
    kitBelay,
    // Campfire card flags
    sherpaScout: ids.has('sherpa_scout'),
    gripCrampons: ids.has('grip_crampons'),
    brightLantern: ids.has('bright_lantern') || kitBelay,
    luckyThermos: ids.has('lucky_thermos'),
    flagHunt: ids.has('flag_hunt'),
    leapSurge,
    perfectBraceCard,
    windSail,
    pitonTether,
    cramponRhythm,
    alpineLungs,
    // Derived gameplay & visual behaviors
    blocksSlide,
    blocksWind,
    heavyWindPoise,
    perfectBraceWindow,
    perfectBraceFlags,
    curveLeap,
    leapFlagBonus,
    leapPoiseSec,
    leapSurgeFlowBonus,
    softensWhiteout,
    highlightsHazards,
    widensNightCone,
    o2DrainScale,
    o2SkillGain,
    goldRiskyFlags: ids.has('flag_hunt'),
    riskyFlagMultiplier: ids.has('flag_hunt') ? 2 : 1,
    riskyFlagsBrewTea: ids.has('lucky_thermos'),
    flowThreshold,
    flowGraceSec,
    baseCdScale,
    axeCooldownScale,
    anchorDurationBonus,
  };
}

// True on K2 refuge tiles and K2 camps so IDLE_VULTURE pauses cleanly (never pauses on active hard-gate threats).
// Never matches standard Everest lanes, preserving Everest behavior identically.
export function isPracticeOrRefugeLane(lane) {
  if (!lane) return false;
  if (lane.hardGate) return false;
  if (lane.refuge || lane.pauseVulture) return true;
  if (lane.type === 'refuge') return true;
  if (lane.role === 'refuge') return true;
  if (lane.biome === 'k2_camp') return true;
  if (typeof lane.special === 'string' && lane.special.includes('refuge')) {
    return true;
  }
  return false;
}

// Scan every lane crossed by a forward multi-lane move (e.g. 2-tile Leap).
// Clamps to the first forced trigger lane so fork_choice (fk.lane + 1), camp_choice (lane.campEntry),
// or summit can NEVER be skipped.
export function scanCrossedLanes(world, fromLane, toLane) {
  if (!world || toLane <= fromLane) {
    return {
      fromLane,
      requestedLane: toLane,
      landLane: toLane,
      clamped: false,
      reason: null,
      crossed: [],
      fork: null,
      campLane: null,
    };
  }

  const crossed = [];
  const forks = world.forks || [];
  const summitLane = world.summitLane ?? Infinity;

  for (let ln = fromLane + 1; ln <= toLane; ln++) {
    crossed.push(ln);
    const lane = world.getLane(ln);

    // 1. Unchosen route fork trigger: triggers on exact crossing lane fk.lane + 1
    const fork = forks.find((fk) => !fk.chosen && ln === fk.lane + 1) || null;
    if (fork) {
      return {
        fromLane,
        requestedLane: toLane,
        landLane: ln,
        clamped: ln !== toLane,
        reason: 'fork_choice',
        crossed,
        fork,
        campLane: null,
      };
    }

    // 2. Camp entry lane: triggers K2 campfire choice cards
    if (lane?.campEntry) {
      return {
        fromLane,
        requestedLane: toLane,
        landLane: ln,
        clamped: ln !== toLane,
        reason: 'camp_choice',
        crossed,
        fork: null,
        campLane: ln,
      };
    }

    // 3. Summit arrival line
    if (ln === summitLane) {
      return {
        fromLane,
        requestedLane: toLane,
        landLane: ln,
        clamped: ln !== toLane,
        reason: 'summit',
        crossed,
        fork: null,
        campLane: null,
      };
    }
  }

  return {
    fromLane,
    requestedLane: toLane,
    landLane: toLane,
    clamped: false,
    reason: null,
    crossed,
    fork: null,
    campLane: null,
  };
}

function makePrompt(kind, targetLane, targetX, state, worldY = 1.15, urgent = false) {
  const cdLeft = kind === 'leap'
    ? (state.leapCd ?? state.anchorCd ?? 0)
    : (state.braceCd ?? 0);
  return {
    kind,
    label: ACTION_LABELS[kind] ?? null,
    keyHint: ACTION_KEY_HINT,
    targetLane,
    targetX,
    worldPos: { x: targetX, y: worldY, z: -targetLane },
    ready: (state.anchor ?? 0) <= 0 && cdLeft <= 0,
    active: (state.anchor ?? 0) > 0,
    urgent: !!urgent,
    hardGate: !!urgent,
  };
}

function isOpenGapCell(laneObj, ln, col, state) {
  if (!laneObj || Math.abs(col) > COLS) return false;
  const tileKey = `${ln},${col}`;
  if (isChasmLane(laneObj.type)) {
    return !isBridgeAt(laneObj, col) || !!state.collapsed?.has?.(tileKey);
  }
  return isHoleAt(laneObj, col) || !!state.collapsed?.has?.(tileKey);
}

function isValidLeapLanding(world, laneObj, ln, col, state, hasLaneT, laneT, t) {
  if (!laneObj || ln < 0 || Math.abs(col) > COLS) return false;
  const maxTop = world.summitTop ?? (world.summitLane ?? K2_SUMMIT_LANE) + 6;
  if (ln > maxTop) return false;
  if (state.summitExplore && ln < (world.summitLane ?? K2_SUMMIT_LANE)) return false;
  const tileKey = `${ln},${col}`;
  if (state.collapsed?.has?.(tileKey)) return false;
  if (isChasmLane(laneObj.type)) {
    return isBridgeAt(laneObj, col);
  }
  const destT = hasLaneT ? laneT(ln) : t;
  if (isPlatformLane(laneObj.type)) {
    return !!findHookPlatform(laneObj, col, destT, 0.42);
  }
  if (isObstacleBlocking(laneObj, ln, col, state)) return false;
  if (isHoleAt(laneObj, col)) return false;
  // Never mark a landing tile as ready if a moving hazard, serac, or chute boulder occupies it at landing arrival (+0.21s)!
  if (hazardAt(laneObj, col, destT + 0.21)) return false;
  return true;
}

function leapableMidReason(laneObj, ln, col, state, tForLane) {
  if (!laneObj || Math.abs(col) > COLS) return null;
  if (isOpenGapCell(laneObj, ln, col, state)) return isChasmLane(laneObj.type) ? 'chasm' : 'hole';
  if (laneObj.type === 'chute' && laneObj.chutes) {
    for (const ch of laneObj.chutes) {
      if (ch.col !== col) continue;
      const st = chuteState(ch, tForLane);
      if (st.warning || st.falling) return 'chute';
    }
  }
  if (laneObj.type === 'serac') {
    const st = seracState(laneObj, tForLane);
    if (st.warning || st.sweeping) return 'serac';
  }
  return null;
}

// Resolve the single active contextual [E / Shift] action for K2.
// Priority: 1. Active emergencies (slide / wind shove / imminent gust / active serac under feet)
//           -> 2. Leap (over open hole, chasm, active boulder chute, or sweeping serac lane)
//           -> 3. Early wind warning Brace -> 4. Fallback anchor.
export function resolveContextualAction(world, state, t = state?.t ?? 0, laneT = null, precomputedMods = null) {
  if (!world || !state || !state.alive || world.mountain !== 'k2' || state.pendingCamp || state.reviveSpirit?.active || state.summited || state.summitExplore) {
    return { ...EMPTY_ACTION };
  }

  const curLane = state.lane;
  const curX = Math.round(state.x);
  const curLaneObj = world.getLane(curLane);
  const mods = precomputedMods || deriveModifiers(state);
  const hasLaneT = typeof laneT === 'function';
  const curT = hasLaneT ? laneT(curLane) : t;
  const zw = zoneWindAt(world, curLane, t);

  // Helper: locate a valid Gap Leap over an open hole, unbridged chasm, active boulder chute, or sweeping serac.
  function findLeapPrompt() {
    const candidates = [];
    const nextLaneObj = world.getLane(curLane + 1);
    const nextT = hasLaneT ? laneT(curLane + 1) : t;
    if (nextLaneObj && leapableMidReason(nextLaneObj, curLane + 1, curX, state, nextT)) {
      candidates.push('up');
    }
    const facing = DIR_DELTA[state.facing] ? state.facing : 'up';
    if (!candidates.includes(facing)) candidates.push(facing);
    if ((facing === 'left' || facing === 'right') && !candidates.includes('up')) {
      candidates.push('up');
    }

    for (const dir of candidates) {
      const [dl, dx] = DIR_DELTA[dir];
      const midLane = curLane + dl;
      const midX = curX + dx;
      if (midLane < 0 || Math.abs(midX) > COLS) continue;
      const midL = world.getLane(midLane);
      const midT = hasLaneT ? laneT(midLane) : t;
      const reason = leapableMidReason(midL, midLane, midX, state, midT);
      if (!reason) continue;

      let destLane = curLane + 2 * dl;
      const rawTx = curX + 2 * dx;
      if (dl > 0) {
        const scan = scanCrossedLanes(world, curLane, destLane);
        if (scan.clamped) {
          if (scan.landLane === midLane) continue;
          destLane = scan.landLane;
        }
      }
      const destL = world.getLane(destLane);
      let landX = null;
      if (isValidLeapLanding(world, destL, destLane, rawTx, state, hasLaneT, laneT, t)) {
        landX = rawTx;
      } else if (mods.curveLeap && dl !== 0) {
        for (const candX of [rawTx - 1, rawTx + 1]) {
          if (isValidLeapLanding(world, destL, destLane, candX, state, hasLaneT, laneT, t)) {
            landX = candX;
            break;
          }
        }
      }
      if (landX != null) {
        return {
          ...makePrompt('leap', destLane, landX, state, 1.15, reason === 'chasm' || reason === 'serac'),
          dir,
          leapReason: reason,
          gapLane: midLane,
          gapX: midX,
          curved: landX !== rawTx,
        };
      }
    }
    return null;
  }

  // Priority 1 — Active emergencies (ice slide, active wind shove, gust imminent, or serac sweeping our current lane!)
  const windExposed = !!(
    zw
    && (zw.phase === 'warn' || zw.phase === 'gust')
    && !isPracticeOrRefugeLane(curLaneObj)
    && !mods.windSail
    && !isObstacleBlocking(curLaneObj, curLane, curX - zw.dir, state)
  );
  const gustImminent = windExposed && (zw.phase === 'gust' || zw.warnFrac >= 0.62);
  const seracUnderFeet = !!(curLaneObj?.type === 'serac' && (() => {
    const st = seracState(curLaneObj, curT);
    return st.warning || st.sweeping;
  })());

  if (state.sliding || !!state.windShove || gustImminent || seracUnderFeet) {
    return makePrompt('brace', curLane, curX, state, 1.15, true);
  }

  // Priority 2 — Gap Leap over open hole/chasm (works even on cracking snow bridges or during early wind warn!)
  const leapPrompt = findLeapPrompt();
  if (leapPrompt) {
    return leapPrompt;
  }

  // Priority 3 — Early wind warning Brace when NOT standing at an open gap
  if (windExposed) {
    return makePrompt('brace', curLane, curX, state, 1.15, false);
  }

  // Priority 4 — Fallback anchor
  return makePrompt('anchor', curLane, curX, state);
}
