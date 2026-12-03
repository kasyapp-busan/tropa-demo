// Deep module for K2 active Ice-Axe actions, derived twist/starter-kit modifiers,
// refuge/practice lane detection, and multi-lane trigger scanning.
// Pure logic (no Three.js or DOM) so it can be unit-tested in Node and shared by sim/view/hud/main.
import {
  COLS,
  K2_SUMMIT_LANE,
  isPlatformLane,
  isSlideLane,
  isDeadlyType,
  windState,
  platformAt,
  platformSpan,
} from './world.js';

export const ACTION_KEY_HINT = 'E / Shift';

export const ACTION_PRIORITY = Object.freeze([
  'crate',
  'stabilize',
  'vault',
  'hook',
  'anchor',
]);

export const ACTION_LABELS = Object.freeze({
  crate: 'Разбить ящик',
  stabilize: 'Удержаться',
  vault: 'Прыжок с ледорубом',
  hook: 'Зацепиться',
  anchor: 'Ледоруб',
});

export const HOOK_REACH_TOL = 1.35;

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
});

// Detect an unsmashed frozen supply crate on a lane tile.
// When lane.crates is an Array with an entry at x, its smashed state is authoritative
// (never falls through to stale lane.obstacles entries).
export function hasCrateAt(lane, x) {
  if (!lane) return false;
  if (Array.isArray(lane.crates)) {
    const entry = lane.crates.find((c) => c && c.x === x);
    if (entry) return !entry.smashed;
  } else if (lane.crates && typeof lane.crates.has === 'function' && lane.crates.has(x)) {
    return true;
  }
  const obs = lane.obstacles?.get?.(x);
  return obs === 'frozen_crate' || obs === 'ice_crate';
}

// Collect active modifier IDs from both state.twists (capped at MAX_TWISTS = 3)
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

// Single source of truth for derived gameplay/UI/FX modifiers from twists + starterKit.
// Eliminates `state.twists.includes(...)` leaks across sim.js, view.js, hud.js, and main.js.
export function deriveModifiers(state) {
  const ids = activeModifierIds(state);
  const starterKit = typeof state?.starterKit === 'string'
    ? state.starterKit
    : (state?.starterKit?.id ?? null);

  return {
    activeIds: [...ids],
    starterKit,
    // Campfire card flags
    sherpaScout: ids.has('sherpa_scout'),
    gripCrampons: ids.has('grip_crampons'),
    brightLantern: ids.has('bright_lantern'),
    luckyThermos: ids.has('lucky_thermos'),
    flagHunt: ids.has('flag_hunt'),
    // Phase 3 verb-changing card flags (wired into the seam early)
    windSail: ids.has('wind_sail_parka'),
    pitonTether: ids.has('piton_tether'),
    cramponRhythm: ids.has('crampon_rhythm'),
    thermalPick: ids.has('thermal_pick'),
    // Derived gameplay & visual behaviors
    blocksSlide: ids.has('grip_crampons') || ids.has('crampon_rhythm'),
    blocksWind: ids.has('grip_crampons'),
    softensWhiteout: ids.has('bright_lantern'),
    highlightsHazards: ids.has('bright_lantern'),
    goldRiskyFlags: ids.has('flag_hunt'),
    riskyFlagMultiplier: ids.has('flag_hunt') ? 2 : 1,
    riskyFlagsBrewTea: ids.has('lucky_thermos'),
    axeCooldownScale: ids.has('crampon_rhythm') ? 0.8 : 1,
    anchorDurationBonus: ids.has('thermal_pick') ? 0.35 : 0,
  };
}

// True on K2 practice beats, refuge tiles, and K2 camps so IDLE_VULTURE pauses cleanly.
// Never matches standard Everest lanes, preserving Everest behavior identically.
export function isPracticeOrRefugeLane(lane) {
  if (!lane) return false;
  if (lane.practice || lane.refuge || lane.pauseVulture) return true;
  if (lane.type === 'practice' || lane.type === 'refuge') return true;
  if (lane.role === 'practice' || lane.role === 'refuge') return true;
  if (lane.biome === 'k2_camp') return true;
  if (typeof lane.special === 'string' && (lane.special.includes('practice') || lane.special.includes('refuge'))) {
    return true;
  }
  return false;
}

// Scan every lane crossed by a forward multi-lane move (e.g. 2-lane Pick-Vault).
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

function makePrompt(kind, targetLane, targetX, state, worldY = 1.15) {
  return {
    kind,
    label: ACTION_LABELS[kind] ?? null,
    keyHint: ACTION_KEY_HINT,
    targetLane,
    targetX,
    worldPos: { x: targetX, y: worldY, z: -targetLane },
    ready: (state.anchor ?? 0) <= 0 && (state.anchorCd ?? 0) <= 0,
    active: (state.anchor ?? 0) > 0,
  };
}

function findAdjacentCrate(world, state, curLane, curX) {
  const [dl, dx] = DIR_DELTA[state.facing] || DIR_DELTA.up;
  const candidates = [[curLane + dl, curX + dx]];
  if (dl !== 1 || dx !== 0) candidates.push([curLane + 1, curX]);

  for (const [cl, cx] of candidates) {
    if (Math.abs(cx) > COLS) continue;
    if (state.brokenCrates?.has?.(`${cl},${cx}`)) continue;
    const lane = world.getLane(cl);
    if (hasCrateAt(lane, cx)) return { lane: cl, x: cx };
  }
  return null;
}

function isObstacleBlocking(lane, laneN, x, state) {
  if (!lane?.obstacles?.has?.(x)) return false;
  const kind = lane.obstacles.get(x);
  if (kind === 'frozen_crate' || kind === 'ice_crate') {
    if (state?.brokenCrates?.has?.(`${laneN},${x}`)) return false;
    if (Array.isArray(lane.crates)) {
      const entry = lane.crates.find((c) => c && c.x === x);
      if (entry?.smashed) return false;
    }
  }
  return true;
}

function needsStabilize(lane, state, curLane, curX, t, mods) {
  if (state.sliding) return true;
  if (!lane) return false;
  if (isSlideLane(lane.type) && !(state.crampons > 0) && !mods.blocksSlide) return true;
  if (state.crumble?.has?.(`${curLane},${curX}`) || lane.fragile?.has?.(curX)) return true;
  if (lane.type === 'wind' && !(state.crampons > 0) && !mods.blocksWind && !(state.coldBuf > 0)) {
    const w = windState(lane, t);
    const blockedUpwind = isObstacleBlocking(lane, curLane, curX - w.dir, state);
    const blockedDownwind = isObstacleBlocking(lane, curLane, curX + w.dir, state);
    if ((w.warning || w.blowing) && !blockedUpwind && !blockedDownwind) return true;
  }
  return false;
}

// Resolve the single active contextual [E / Shift] action for K2.
// Priority: Frozen Crate -> Active-Hazard Stabilize -> Platform Hook / Pick-Vault -> Fallback Anchor.
export function resolveContextualAction(world, state, t = state?.t ?? 0) {
  if (!world || !state || !state.alive || world.mountain !== 'k2' || state.pendingCamp) {
    return { ...EMPTY_ACTION };
  }

  const curLane = state.lane;
  const curX = Math.round(state.x);
  const curLaneObj = world.getLane(curLane);
  const mods = deriveModifiers(state);

  // 1. Frozen Crate smash (highest priority)
  const crate = findAdjacentCrate(world, state, curLane, curX);
  if (crate) {
    return makePrompt('crate', crate.lane, crate.x, state);
  }

  // 2. Active-Hazard Stabilize (wind gust / glassy ice slide / crumbling cornice)
  if (needsStabilize(curLaneObj, state, curLane, curX, t, mods)) {
    return makePrompt('stabilize', curLane, curX, state);
  }

  // 3a. Platform Hook while standing/riding on a platform lane (stream / crevasse)
  if (curLaneObj && isPlatformLane(curLaneObj.type)) {
    return makePrompt('hook', curLane, state.x, state);
  }

  // 3b. Upcoming Platform Hook or Pick-Vault (2-lane leap over obstacle/hazard/gap)
  const midLane = curLane + 1;
  const midLaneObj = world.getLane(midLane);
  if (midLaneObj && isPlatformLane(midLaneObj.type)) {
    const plat = platformAt(midLaneObj, curX, t, HOOK_REACH_TOL);
    if (plat) {
      const [a, b] = platformSpan(midLaneObj, plat, t);
      const hx = Math.max(-COLS, Math.min(COLS, Math.max(a + 0.25, Math.min(b - 0.25, curX))));
      return makePrompt('hook', midLane, hx, state);
    }
  }

  const maxTop = world.summitTop ?? (world.summitLane ?? K2_SUMMIT_LANE) + 6;
  const vaultTarget = curLane + 2;
  const worthVaulting = !!midLaneObj && (
    isObstacleBlocking(midLaneObj, midLane, curX, state)
    || midLaneObj.fragile?.has?.(curX)
    || isPlatformLane(midLaneObj.type)
    || isDeadlyType(midLaneObj.type)
  );
  if (worthVaulting && vaultTarget <= maxTop) {
    const scan = scanCrossedLanes(world, curLane, vaultTarget);
    if (!scan.clamped && scan.landLane === vaultTarget) {
      const destObj = world.getLane(vaultTarget);
      const blocked = isObstacleBlocking(destObj, vaultTarget, curX, state) || state.collapsed?.has?.(`${vaultTarget},${curX}`);
      const platOk = !destObj || !isPlatformLane(destObj.type) || !!platformAt(destObj, curX, t, 0.42);
      if (!blocked && platOk) {
        return makePrompt('vault', vaultTarget, curX, state);
      }
    }
  }

  // 4. Fallback K2 Ice-Axe anchor (keeps existing K2 anchor always responsive)
  return makePrompt('anchor', curLane, curX, state);
}
