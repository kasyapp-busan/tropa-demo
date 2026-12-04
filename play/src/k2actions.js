// Deep module for K2 active 3-role Ice-Axe actions, derived twist/starter-kit/flow modifiers,
// gust-drift math (shared with view.js), refuge/practice lane detection, and multi-lane trigger scanning.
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
import { K2_HAZARD_GATE_FROM } from './mountains/k2.js';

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

export const HOOK_REACH_TOL = 1.8;
export const HOOK_GAP_REACH_TOL = 2.6; // generous grapple reach across wide-gap Hook chasms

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

// Canonical key for crate state maps/sets (`state.brokenCrates`, `state.crateHits`).
export function crateKey(laneN, x) {
  return `${laneN}:${x}`;
}

export function isCrateBroken(state, laneN, x) {
  if (!state?.brokenCrates) return false;
  return state.brokenCrates.has(`${laneN}:${x}`) || state.brokenCrates.has(`${laneN},${x}`);
}

// Synchronized gust-drift offset for K2 Interaction #2 (shared identically between sim.js and view.js).
export function gustDriftOffset(lane, t) {
  const g = lane?.gustDrift;
  if (!g) return 0;
  const period = g.period || 4.8;
  const cyc = ((((t + (g.phase || 0)) % period) + period) % period);
  const dur = g.gust || 1.6;
  if (cyc >= dur) return 0;
  const env = Math.sin((cyc / dur) * Math.PI);
  return (g.dir || 1) * 1.15 * env;
}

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

// True when a static obstacle occupies (laneN, x) and is NOT an already-smashed crate.
export function isObstacleBlocking(lane, laneN, x, state) {
  if (!lane?.obstacles?.has?.(x)) return false;
  const kind = lane.obstacles.get(x);
  if (kind === 'frozen_crate' || kind === 'ice_crate') {
    if (isCrateBroken(state, laneN, x)) return false;
    if (Array.isArray(lane.crates)) {
      const entry = lane.crates.find((c) => c && c.x === x);
      if (entry?.smashed) return false;
    }
  }
  return true;
}

// Locate a moving platform (ladder/floe) within lateral hook tolerance, accounting for gustDriftOffset.
export function findHookPlatform(lane, x, t, tol = HOOK_REACH_TOL) {
  if (!lane || !isPlatformLane(lane.type)) return null;
  const drift = gustDriftOffset(lane, t);
  const plat = platformAt(lane, x - drift, t, tol);
  if (!plat) return null;
  const [a0, b0] = platformSpan(lane, plat, t);
  const a = a0 + drift;
  const b = b0 + drift;
  const clampedX = Math.max(-COLS, Math.min(COLS, Math.max(a + 0.25, Math.min(b - 0.25, x))));
  if (Math.abs(clampedX) > COLS + 0.35) return null;
  return { mover: plat, targetX: clampedX, span: [a, b], drift };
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

// Single source of truth for derived gameplay/UI/FX modifiers from twists + starterKit + Alpine Flow.
// Eliminates `state.twists.includes(...)` leaks across sim.js, view.js, hud.js, and main.js.
export function deriveModifiers(state) {
  const ids = activeModifierIds(state);
  const starterKit = typeof state?.starterKit === 'string'
    ? state.starterKit
    : (state?.starterKit?.id ?? null);

  const windSail = ids.has('wind_sail') || ids.has('wind_sail_parka');
  const pitonTether = ids.has('piton_tether');
  const cramponRhythm = ids.has('crampon_rhythm');
  const thermalPick = ids.has('thermal_pick');
  const kitScout = ids.has('kit_scout');
  const kitCrampons = ids.has('kit_crampons');
  const kitThermos = ids.has('kit_thermos');

  const baseCdScale = cramponRhythm ? 0.78 : (kitCrampons ? 0.9 : 1);
  const axeCooldownScale = state?.alpineFlow ? +(baseCdScale * 0.65).toFixed(4) : baseCdScale;

  return {
    activeIds: [...ids],
    starterKit,
    // Campfire card flags
    sherpaScout: ids.has('sherpa_scout'),
    gripCrampons: ids.has('grip_crampons'),
    brightLantern: ids.has('bright_lantern') || kitScout,
    luckyThermos: ids.has('lucky_thermos'),
    flagHunt: ids.has('flag_hunt'),
    // Phase 3 verb-changing card flags
    windSail,
    pitonTether,
    cramponRhythm,
    thermalPick,
    // Starter kit flags
    kitThermos,
    kitCrampons,
    kitScout,
    // Derived gameplay & visual behaviors
    blocksSlide: ids.has('grip_crampons') || cramponRhythm,
    blocksWind: ids.has('grip_crampons'),
    softensWhiteout: ids.has('bright_lantern') || kitScout,
    highlightsHazards: ids.has('bright_lantern') || kitScout,
    goldRiskyFlags: ids.has('flag_hunt'),
    riskyFlagMultiplier: ids.has('flag_hunt') ? 2 : 1,
    riskyFlagsBrewTea: ids.has('lucky_thermos'),
    flowThreshold: cramponRhythm ? 3 : 4,
    flowGraceSec: cramponRhythm ? 3.0 : 2.2,
    axeCooldownScale,
    anchorDurationBonus: thermalPick ? 0.35 : 0,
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

function makePrompt(kind, targetLane, targetX, state, worldY = 1.15, hardGate = false) {
  return {
    kind,
    label: ACTION_LABELS[kind] ?? null,
    keyHint: ACTION_KEY_HINT,
    targetLane,
    targetX,
    worldPos: { x: targetX, y: worldY, z: -targetLane },
    ready: (state.anchor ?? 0) <= 0 && (state.anchorCd ?? 0) <= 0,
    active: (state.anchor ?? 0) > 0,
    hardGate: !!hardGate,
  };
}

function crateKindAt(lane, x) {
  if (Array.isArray(lane?.crates)) {
    const entry = lane.crates.find((c) => c && c.x === x);
    if (entry) return entry.kind || 'supply';
  }
  const obs = lane?.obstacles?.get?.(x);
  return obs === 'ice_crate' ? 'cache' : 'supply';
}

function checkCrate(world, state, cl, cx) {
  if (Math.abs(cx) > COLS || isCrateBroken(state, cl, cx)) return null;
  const lane = world.getLane(cl);
  return hasCrateAt(lane, cx) ? { lane: cl, x: cx, kind: crateKindAt(lane, cx) } : null;
}

function findAdjacentCrate(world, state, curLane, curX) {
  const [dl, dx] = DIR_DELTA[state.facing] || DIR_DELTA.up;
  let hit = checkCrate(world, state, curLane + dl, curX + dx);
  if (hit) return hit;
  if (dl !== 1 || dx !== 0) {
    hit = checkCrate(world, state, curLane + 1, curX);
    if (hit) return hit;
  }
  // Also check immediate left/right tiles so off-line Frozen Cache dares beside the player are easy to smash
  if (dl !== 0 || dx !== -1) {
    hit = checkCrate(world, state, curLane, curX - 1);
    if (hit) return hit;
  }
  if (dl !== 0 || dx !== 1) {
    hit = checkCrate(world, state, curLane, curX + 1);
    if (hit) return hit;
  }
  return null;
}

function needsStabilize(lane, state, curLane, curX, t, mods) {
  if (state.sliding) return true;
  if (!lane) return false;
  if (isSlideLane(lane.type) && !(state.crampons > 0) && !mods.blocksSlide) return true;
  if (lane.snowShelf && !state.clearedShelves?.has?.(curLane)) return true;
  const tileCleared = state.clearedShelves?.has?.(curLane) || state.clearedTiles?.has?.(`${curLane}:${curX}`);
  if (!tileCleared && (state.crumble?.has?.(`${curLane},${curX}`) || lane.fragile?.has?.(curX))) return true;
  if (lane.type === 'wind' && !(state.crampons > 0) && !mods.blocksWind && !mods.windSail && !(state.coldBuf > 0)) {
    const w = windState(lane, t);
    if (lane.exposedWind) {
      if (w.warning || w.blowing) return true;
    } else {
      const blockedUpwind = isObstacleBlocking(lane, curLane, curX - w.dir, state);
      const blockedDownwind = isObstacleBlocking(lane, curLane, curX + w.dir, state);
      if ((w.warning || w.blowing) && !blockedUpwind && !blockedDownwind) return true;
    }
  }
  return false;
}

// Resolve the single active contextual [E / Shift] action for K2.
// Priority: Welcome Gate (0..26 pure WASD before axeSeen) -> Active Stabilize vs straight-ahead Supply Crate
// -> Off-path/Side Crate -> Upcoming Platform Hook -> Pick-Vault -> Fallback Anchor.
export function resolveContextualAction(world, state, t = state?.t ?? 0, laneT = null, precomputedMods = null) {
  if (!world || !state || !state.alive || world.mountain !== 'k2' || state.pendingCamp || state.reviveSpirit?.active) {
    return { ...EMPTY_ACTION };
  }

  const curLane = state.lane;
  const curX = Math.round(state.x);
  const curLaneObj = world.getLane(curLane);
  const mods = precomputedMods || deriveModifiers(state);
  const hasLaneT = typeof laneT === 'function';
  const welcomeGate = curLane <= 4 && !state.axeSeen;

  // Evaluate live Stabilize need BEFORE adjacent crates so off-path caches/side crates never steal E/Shift
  const stabilize = needsStabilize(curLaneObj, state, curLane, curX, t, mods);

  // 1. Frozen Crate smash: wins when !stabilize, OR when an unbroken 'supply' crate sits directly straight ahead in facing dir
  if (!welcomeGate) {
    const crate = findAdjacentCrate(world, state, curLane, curX);
    if (crate) {
      const straightSupply = (!state.facing || state.facing === 'up')
        && crate.lane === curLane + 1
        && crate.x === curX
        && crate.kind === 'supply';
      if (!stabilize || straightSupply) {
        const cLaneObj = world.getLane(crate.lane);
        return makePrompt('crate', crate.lane, crate.x, state, 1.15, cLaneObj?.hardGate === 'crate');
      }
    }
  }

  // 2. Active-Hazard Stabilize (wind gust / glassy ice slide / crumbling cornice / snow-shelf clear)
  if (stabilize) {
    return makePrompt('stabilize', curLane, curX, state, 1.15, !!(curLaneObj?.exposedWind || curLaneObj?.hardGate === 'stabilize' || isSlideLane(curLaneObj?.type)));
  }

  // 3a. Upcoming Platform Hook (bank or floe -> nearby floe/ladder on midLane within hook reach).
  // Uses continuous state.x and laneT(midLane) for sherpa_scout hold sync; never spams a permanent chip while safely riding.
  const midLane = curLane + 1;
  const midLaneObj = world.getLane(midLane);
  if (!welcomeGate && midLaneObj && isPlatformLane(midLaneObj.type)) {
    const reach = midLaneObj.hookRequired ? HOOK_GAP_REACH_TOL : HOOK_REACH_TOL;
    const hook = findHookPlatform(midLaneObj, state.x, hasLaneT ? laneT(midLane) : t, reach);
    if (hook) {
      return makePrompt('hook', midLane, hook.targetX, state, 1.15, !!midLaneObj.hookRequired);
    }
  }

  // 3b. Pick-Vault (2-lane leap over 1 blocking obstacle, fragile tile, or hazard row — enters at lane 50+).
  // Suppresses vault on wind lanes between gusts so bracing slightly early never misfires a vault forward.
  let curWindBetweenGusts = false;
  if (curLaneObj?.type === 'wind' && !mods.blocksWind && !mods.windSail && !(state.crampons > 0)) {
    const w = windState(curLaneObj, t);
    curWindBetweenGusts = !w.warning && !w.blowing;
  }
  const maxTop = world.summitTop ?? (world.summitLane ?? K2_SUMMIT_LANE) + 6;
  const vaultTarget = curLane + 2;
  const midTileFragile = midLaneObj?.fragile?.has?.(curX)
    && !state.clearedShelves?.has?.(midLane)
    && !state.clearedTiles?.has?.(`${midLane}:${curX}`);
  // Vaultable targets: full-width Pick-Vault walls, blocking obstacles, fragile cornices, or moving/falling/sweeping hazard rows.
  // Excludes noVault rows (Crate Barricades & Wide-Gap Hook Chasms) and bare wind rows!
  const worthVaulting = !!midLaneObj && midLane >= K2_HAZARD_GATE_FROM && !midLaneObj.noVault && (
    midLaneObj.hardGate === 'vault'
    || isObstacleBlocking(midLaneObj, midLane, curX, state)
    || midTileFragile
    || (isPlatformLane(midLaneObj.type) && !midLaneObj.hookRequired)
    || (!!midLaneObj.movers && !midLaneObj.platform)
    || midLaneObj.type === 'serac'
    || midLaneObj.type === 'chute'
  );
  if (!welcomeGate && !curWindBetweenGusts && worthVaulting && vaultTarget <= maxTop) {
    const scan = scanCrossedLanes(world, curLane, vaultTarget);
    if (!scan.clamped && scan.landLane === vaultTarget) {
      const destObj = world.getLane(vaultTarget);
      const blocked = isObstacleBlocking(destObj, vaultTarget, curX, state) || state.collapsed?.has?.(`${vaultTarget},${curX}`);
      const platOk = !destObj || !isPlatformLane(destObj.type) || (!destObj.hookRequired && !!findHookPlatform(destObj, curX, hasLaneT ? laneT(vaultTarget) : t, 0.42));
      if (!blocked && platOk) {
        return makePrompt('vault', vaultTarget, curX, state, 1.15, midLaneObj.hardGate === 'vault');
      }
    }
  }

  // 4. Fallback K2 Ice-Axe anchor (keeps existing K2 anchor always responsive)
  return makePrompt('anchor', curLane, curX, state);
}
