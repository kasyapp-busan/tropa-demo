// Player simulation: grid hops, riding ladders/floes, hazards, pickups, vulture, gate,
// plus K2 3-role Ice-Axe, Alpine Flow, systemic hazard chains, verb-changing cards, and summit finales.
// Pure logic (no three.js). Emits events for the renderer and audio.
import {
  COLS, GATE_LANE, SUMMIT_LANE, K2_SUNRISE_FROM,
  hazardAt, nearMissAt, platformAt, platformSpan, moverX, windState, chuteState,
  isPlatformLane, isSlideLane, isDeadlyType, findSafeShortcutTarget, altitudeAt,
  CHASE_LEN, O2_FROM, O2_BOTTLE, o2TankSeconds, weatherAt, WRAP,
} from './world.js';
import { MAX_TWISTS, CARD_BY_ID, rollCampCards } from './campcards.js';
import {
  deriveModifiers,
  resolveContextualAction,
  isPracticeOrRefugeLane,
  scanCrossedLanes,
  hasCrateAt,
  isObstacleBlocking,
  isCrateBroken,
  crateKey,
  gustDriftOffset,
  findHookPlatform,
} from './k2actions.js';

export const LAND_TOL = 0.42; // landing on a moving ladder/floe is forgiving: you get pulled onto it

export const HOP_TIME = 0.135;      // seconds per hop (snappy)
export const VAULT_TIME = 0.19;     // seconds for 2-lane Pick-Vault arc
export const HOOK_TIME = 0.17;      // seconds for wide-gap Platform Hook grapple arc
export const IDLE_VULTURE = 8.0;    // seconds without moving before the lammergeier comes
export const BACK_LIMIT = 5;        // lanes you may retreat below your best before it comes
export const SHIELD_INVULN = 1.2;
export const TEA_MAX = 3; // hot-tea thermoses you can carry at once
export const SLIDE_TIME = 0.052;    // seconds per cell sliding on glassy ice (crisp, responsive)
export const CRAMPON_ROWS = 30;     // crampons last this many new rows
export const ROPE_INVULN = 1.5;
export const CRUMBLE_TIME = 0.90;   // seconds a fragile snow cornice holds before collapsing
export const ANCHOR_MAX = 1.65;     // seconds you can hold the active ice-axe anchor (K2)
export const ANCHOR_CD = 1.8;       // snappy cooldown so hard E/Shift gates feel crisp and never stall
export const TOUCH_REVIVE_WINDOW = 5.0; // seconds a fallen K2 climber floats as spirit toward nearby partner
export const TOUCH_REVIVE_RANGE = 5;    // max lane gap for nearby 5 s touch-revive on K2
const PARTNER_NEAR_RANGE = 4;
const PARTNER_RECHARGE_MULT = 1.4;
const SPIRIT_DRIFT_SPEED = 2.2;
const TOUCH_REVIVE_DIST = 1.25;
const SHARED_CAMP_RANGE = 3;
// avalanche: rumbles for CHASE_WARN s, then rolls up from CHASE_START lanes behind at CHASE_SPEED lanes/s
export const GUIDE_ROWS = 10, GUIDE_PACE = 1.4; // Lantern Sherpa: rows he holds, max seconds he waits per row
export const CHASE_WARN = 1.15, CHASE_START = 3.0, CHASE_SPEED = 1.55;
const DZ_CHASE_SPEED = CHASE_SPEED * 0.6; // Everest Death Zone avalanches roll 40% slower
const FALLS = new Set(['crevasse', 'stream', 'swept', 'wind', 'crumble']); // what rope / piton catches

export function createSim(world, opts = {}) {
  const summitLane = world.summitLane ?? SUMMIT_LANE;
  const o2From = world.o2From ?? O2_FROM;
  const altOf = (n) => (world.altitudeAt ? world.altitudeAt(n) : altitudeAt(n));
  const o2Sec = (n) => (world.o2TankSeconds ? world.o2TankSeconds(n) : o2TankSeconds(n));
  const s = {
    t: 0, x: 0, lane: 0, fromX: 0, fromLane: 0, toX: 0, toLane: 0, hop: -1, facing: 'up',
    riding: null, rideOffset: 0, alive: true, cause: null, maxLane: 0, tokens: 0, litter: 0,
    shield: 0, invuln: 0, idle: 0, queue: null, events: [], windGust: new Map(), vultureWarned: false,
    started: false, collected: new Set(), deathT: 0, summited: false,
    sliding: false, crampons: 0, rope: 0, axe: 0, o2: 1, o2Low: false, o2Pause: 0, coldBuf: 0,
    anchor: 0, anchorCd: 0, anchorHeld: false, anchorAction: null, anchorUsed: false, // active K2 ice-axe anchor/action (Shift/E)
    vaulting: false, hooking: false, // K2 Pick-Vault & Platform Hook active arc flags (read by view.js)
    alpineFlow: false, flowStreak: 0, flowTimer: 0, // meterless Alpine Flow momentum
    brokenCrates: new Set(), crateHits: new Map(), // 'lane:x' keys for Frozen Crates & Caches
    clearedShelves: new Set(), clearedTiles: new Set(), // Interaction #3 snow-shelf clear & Thermal Pick melts
    pitonUsedInSeg: false, lastSafeLane: 0, lastSafeX: 0, // Piton Tether once-per-camp-segment save
    axeSeen: false, sunriseSent: false, // K2 onboarding & sunrise break one-shots
    nearMissCd: 0, nearMisses: 0, nearMissLanes: new Set(), // close-call bonus cooldown, count & once-per-lane guard
    starlightCount: 0, starlightUsed: new Set(), // Everest Death Zone Starlight Stepping Stones
    balconyDone: false, // Everest Balcony campfire
    guide: null, guideDone: false, hold: new Map(), // Lantern Sherpa crossing guard: { lane, end, wait }; held rows -> { off, since }
    goldenYakCaught: false, // Geneva Spur clear-window Golden Sherpa Yak bonus
    summitWait: false, summitPlanted: false, summitPlantT: 0, // interactive summit flag planting
    summitExplore: false, // after the flags, free roam on the summit plateau until choosing to finish
    chase: null,          // { phase: 'warn' | 'run' | 'done', front (lane float), t0, start }
    chasesDone: new Set(),
    crumble: new Map(),   // "lane,x" -> elapsed seconds since stepped on
    collapsed: new Set(), // "lane,x" already fallen into void
    weather: null,        // Geneva Spur + K2 weather pockets: { phase, k, left, dur }
    twists: [],           // K2 active campfire twists (capped at MAX_TWISTS = 3)
    starterKit: opts.starterKit ?? null, // Run 2+ Base Camp starter kit (own slot outside MAX_TWISTS)
    modifiers: null,      // cached derived modifiers from twists + starterKit + alpineFlow
    actionPrompt: null,   // resolved contextual [E / Shift] prompt (updated via k2actions)
    campCardsDone: new Set(),
    pendingCamp: null,    // { band, lane, name, key, cards } while K2 campfire modal is open
    riskyFlags: 0,        // counter for lucky_thermos twist
    squallT: 0,           // brief snow squall timer after bold_shortcut
    giftsClaimed: new Set(),
    partner: null,        // live co-op partner snapshot from live.js (null in solo/offline)
    partnerNear: false,   // true when connected, non-stale partner is within 4 lanes
    reviveSpirit: null,   // { active, remaining, cause, startLane, startX, lane, x, targetLane, targetX }
    reviveCd: 0,          // short anti-loop cooldown after a touch-revive
    sharedCamps: new Set(), // camp keys where shared campfire tea bonus already fired this run
  };

  const emit = (type, data = {}) => s.events.push({ type, t: s.t, ...data });
  // Lantern Sherpa (crossing guard): the row he stands on and the one behind it stand still while you follow him.
  // Each row keeps its own clock; a held row's clock stops, so movers freeze in place and resume where they were.
  const laneT = (n, t = s.t) => { const h = s.hold.get(n); return h ? t - h.off - (h.since != null ? s.t - h.since : 0) : t; };
  const isHeld = (n) => s.hold.get(n)?.since != null;
  const setHeld = (n, on) => {
    let h = s.hold.get(n);
    if (on) { if (!h) s.hold.set(n, h = { off: 0, since: null }); if (h.since == null) h.since = s.t; }
    else if (h && h.since != null) { h.off += s.t - h.since; h.since = null; }
  };
  function startGuide() { s.guide = { lane: s.lane + 1, end: s.lane + GUIDE_ROWS, wait: 0 }; s.guideDone = true; emit('guide', { rows: GUIDE_ROWS }); }
  const laneObj = (n) => world.getLane(n);

  // Cached derived modifiers (zero-alloc scalar comparison on hot path; recomputes only on change)
  let cTLen = -1, cT0 = null, cT1 = null, cT2 = null, cKit = null, cFlow = false;
  const getModifiers = () => {
    const tw = s.twists;
    const len = tw.length;
    const t0 = len > 0 ? tw[0] : null;
    const t1 = len > 1 ? tw[1] : null;
    const t2 = len > 2 ? tw[2] : null;
    const kit = typeof s.starterKit === 'string' ? s.starterKit : (s.starterKit?.id ?? null);
    const fl = !!s.alpineFlow;
    if (!s.modifiers || len !== cTLen || t0 !== cT0 || t1 !== cT1 || t2 !== cT2 || kit !== cKit || fl !== cFlow) {
      cTLen = len; cT0 = t0; cT1 = t1; cT2 = t2; cKit = kit; cFlow = fl;
      s.modifiers = deriveModifiers(s);
    }
    return s.modifiers;
  };
  const getActionPrompt = (t = s.t) => {
    const ltFn = t === s.t ? laneT : (n) => laneT(n, t);
    s.actionPrompt = resolveContextualAction(world, s, t, ltFn, getModifiers());
    return s.actionPrompt;
  };

  // Prune per-lane Maps/Sets well behind s.maxLane (-40 lanes; BACK_LIMIT is 5) so 1,200-lane climbs stay O(1) memory.
  let lastPruneLane = 0;
  function pruneStrKeyed(col, sep, cut) {
    if (!col.size) return;
    for (const k of col.keys()) {
      const idx = k.indexOf(sep);
      const ln = idx > 0 ? +k.slice(0, idx) : +k;
      if (ln < cut) col.delete(k);
    }
  }
  function pruneNumKeyed(col, cut) {
    if (!col.size) return;
    for (const ln of col.keys()) {
      if (ln < cut) col.delete(ln);
    }
  }
  function maybePruneOldLaneState() {
    if (s.maxLane < lastPruneLane + 20) return;
    lastPruneLane = s.maxLane;
    const cut = s.maxLane - 40;
    if (cut <= 0) return;
    pruneStrKeyed(s.collapsed, ',', cut);
    pruneStrKeyed(s.crumble, ',', cut);
    pruneStrKeyed(s.collected, ',', cut);
    pruneStrKeyed(s.starlightUsed, ',', cut);
    pruneStrKeyed(s.brokenCrates, ':', cut);
    pruneStrKeyed(s.crateHits, ':', cut);
    pruneStrKeyed(s.clearedTiles, ':', cut);
    pruneNumKeyed(s.clearedShelves, cut);
    pruneNumKeyed(s.windGust, cut);
    pruneNumKeyed(s.nearMissLanes, cut);
    if (s.hold.size) {
      for (const [ln, h] of s.hold) {
        if (ln < cut && h.since == null) s.hold.delete(ln);
      }
    }
  }

  function applyStarterKitGear(kitId) {
    const id = typeof kitId === 'string' ? kitId : (kitId?.id ?? null);
    if (id === 'kit_thermos') s.shield = Math.max(s.shield, 1);
    else if (id === 'kit_crampons') s.crampons = Math.max(s.crampons, 20);
    else if (id === 'kit_scout') s.axe = Math.max(s.axe, 1);
  }
  function setStarterKit(kitId) {
    s.starterKit = kitId ?? null;
    if (s.starterKit) applyStarterKitGear(s.starterKit);
    return getModifiers();
  }
  function updatePartnerNear() {
    const p = s.partner;
    const pLane = p ? (p.laneInt ?? Math.round(p.lane ?? 0)) : 0;
    const myLane = Math.round(s.lane);
    s.partnerNear = !!(p?.connected && !p.stale && Math.abs(pLane - myLane) <= PARTNER_NEAR_RANGE);
    return s.partnerNear;
  }
  function checkSharedCampfire() {
    if (!s.alive || s.reviveSpirit?.active || world.mountain !== 'k2') return false;
    const p = s.partner;
    if (!p?.connected || p.stale || p.spirit) return false;
    const ln = Math.round(s.lane);
    const L = laneObj(ln);
    if (!L || (!L.campEntry && L.biome !== 'k2_camp')) return false;
    const pLaneInt = p.laneInt ?? Math.round(p.lane ?? 0);
    if (Math.abs(pLaneInt - ln) > SHARED_CAMP_RANGE) return false;
    const campKey = L.campKey || (L.campBand != null ? `k2_${L.campBand}` : `camp_${ln}`);
    if (s.sharedCamps.has(campKey)) return false;
    s.sharedCamps.add(campKey);
    addTea();
    emit('shared_campfire', { lane: ln, campKey, partnerName: p.name || '' });
    return true;
  }
  function setPartner(partner) {
    s.partner = partner || null;
    updatePartnerNear();
    checkSharedCampfire();
    return s.partner;
  }
  if (s.starterKit) applyStarterKitGear(s.starterKit);
  getModifiers();
  getActionPrompt(0);

  function resetFlow() {
    const wasOn = s.alpineFlow;
    s.flowStreak = 0;
    s.flowTimer = 0;
    if (wasOn) {
      s.alpineFlow = false;
      getModifiers();
      emit('alpine_flow_off', {});
    }
  }

  function isTileFragile(lane, ln, col) {
    if (!lane?.fragile?.has?.(col)) return false;
    if (s.clearedShelves.has(ln) || s.clearedTiles.has(`${ln}:${col}`)) return false;
    return true;
  }

  function findCrateMeta(lane, x) {
    if (Array.isArray(lane?.crates)) {
      const cr = lane.crates.find((c) => c && c.x === x);
      if (cr) return cr;
    }
    return null;
  }

  function smashCrate(cl, cx, { byBoulder = false } = {}) {
    const k = crateKey(cl, cx);
    if (isCrateBroken(s, cl, cx)) return false;
    const L = laneObj(cl);
    const cr = findCrateMeta(L, cx);
    const kind = cr?.kind || (L?.obstacles?.get?.(cx) === 'ice_crate' ? 'cache' : 'supply');
    const reward = cr?.reward || (kind === 'cache' ? 'cache_pack' : 'tea_thermos');

    s.brokenCrates.add(k);
    s.crateHits.delete(k);
    if (cr) cr.smashed = true;

    if (byBoulder) {
      emit('boulder_shatter', { lane: cl, x: cx, target: 'crate' });
      return true;
    }

    if (kind === 'cache') {
      // Off-line Frozen Cache dare: rich reward (+3 flags + tea/crampons + Death Zone O2 boost)
      s.tokens += 3;
      if (s.shield < TEA_MAX) addTea();
      else s.crampons = Math.max(s.crampons, 12);
      if (cl >= o2From && !s.summited) s.o2 = Math.min(1, s.o2 + 0.18);
    } else if (reward === 'none') {
      // Barricade breach tile: opens the passage cleanly without letting players farm infinite tea
    } else if (reward === 'token_flag') {
      s.tokens += 2;
    } else {
      addTea();
      s.tokens += 1;
      if (cl >= o2From && !s.summited) s.o2 = Math.min(1, s.o2 + 0.15);
    }

    // Thermal Pick synergy: bonus warmth (+0.25 O2 in Death Zone or +1 tea) + melts adjacent fragile cornices
    if (getModifiers().thermalPick) {
      if (s.lane >= o2From && !s.summited) s.o2 = Math.min(1, s.o2 + 0.25);
      else addTea();
      for (const [dl, dx] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nl = cl + dl;
        const nx = cx + dx;
        if (nl < 0 || Math.abs(nx) > COLS) continue;
        s.clearedTiles.add(`${nl}:${nx}`);
        s.crumble.delete(`${nl},${nx}`);
      }
    }

    emit('crate_smash', { lane: cl, x: cx, kind, reward });
    return true;
  }

  // Hard gate: bumping a Frozen Crate with WASD shakes it and hints E / Shift — only E / Shift (or falling boulders) smashes it!
  function bumpCrate(cl, cx) {
    const k = crateKey(cl, cx);
    const L = laneObj(cl);
    const cr = findCrateMeta(L, cx);
    const kind = cr?.kind || (L?.obstacles?.get?.(cx) === 'ice_crate' ? 'cache' : 'supply');
    const hits = Math.min(1, (s.crateHits.get(k) || 0) + 1);
    if (cr) cr.hits = hits;
    s.crateHits.set(k, hits);
    emit('crate_bump', { lane: cl, x: cx, kind });
  }

  function clearSnowShelf(shelfLane, x) {
    if (s.clearedShelves.has(shelfLane)) return false;
    s.clearedShelves.add(shelfLane);
    // Also clear fragile tiles / snowballs on the immediate next lane swept by the controlled snow-shelf slide
    const nextLn = shelfLane + 1;
    const nextL = nextLn < summitLane ? laneObj(nextLn) : null;
    if (nextL && (nextL.fragile?.size || nextL.type === 'snowballs')) {
      s.clearedShelves.add(nextLn);
    }
    for (const key of [...s.crumble.keys()]) {
      const [cl] = key.split(',').map(Number);
      if (cl === shelfLane || cl === nextLn) s.crumble.delete(key);
    }
    s.anchorUsed = true;
    emit('snow_shelf_clear', { lane: shelfLane, x });
    return true;
  }

  function input(dir) {
    if (!s.alive || s.pendingCamp || s.reviveSpirit?.active) return;
    if (s.summitWait) { plantSummitFlag(); return; }
    s.started = true;
    if (s.anchor > 0) {
      const used = s.anchorUsed;
      s.anchor = 0;
      s.anchorHeld = false;
      s.anchorAction = null;
      s.anchorUsed = false;
      if (used) s.anchorCd = Math.max(s.anchorCd, +(ANCHOR_CD * getModifiers().axeCooldownScale).toFixed(3));
      emit('anchor_off', { cancelled: true, used });
    }
    if (s.hop >= 0) { s.queue = dir; return; } // buffer one input during a hop
    startHop(dir);
  }

  function plantSummitFlag() {
    if (!s.alive || !s.summitWait || s.summitPlanted) return false;
    s.summitPlanted = true;
    s.summitWait = false;
    s.summitPlantT = s.t;
    s.summitExplore = true;
    emit('summit_plant', { lane: s.lane, x: s.x });
    return true;
  }

  // Start the run already standing on the summit (menu checkpoint «Вершина»): flags are planted, free roam.
  function startOnSummit() {
    s.summited = true; s.summitT = s.t; s.summitPlanted = true; s.summitExplore = true; s.summitWait = false;
    s.o2 = 1; s.o2Low = false;
  }
  // Leave the summit: ends the run as a summit finish (results screen with the summit stamps).
  function finishSummit() {
    if (!s.alive || !s.summitExplore) return false;
    s.alive = false; s.cause = 'summit'; s.deathT = s.t; s.riding = null; s.hop = -1;
    s.vaulting = false; s.hooking = false;
    emit('death', { cause: 'summit', lane: s.lane, x: s.x, alt: altOf(s.maxLane) });
    return true;
  }

  // K2 3-role context-sensitive Ice-Axe (Shift/E or touch button):
  // Instant keydown dispatch (zero hold-timer lag): Frozen Crate -> Stabilize -> Platform Hook / Pick-Vault -> Anchor.
  function setAnchor(held) {
    if (!s.alive || s.pendingCamp || s.reviveSpirit?.active || world.mountain !== 'k2') return;
    s.anchorHeld = !!held;
    const mods = getModifiers();
    if (held && s.anchor <= 0 && s.anchorCd <= 0) {
      const action = getActionPrompt(s.t);
      s.started = true;
      s.axeSeen = true;

      // Role 1: Instant Frozen Crate / Frozen Cache smash
      if (action.kind === 'crate' && action.targetLane != null && action.targetX != null) {
        s.anchorAction = 'crate';
        smashCrate(action.targetLane, action.targetX);
        s.anchorCd = +(ANCHOR_CD * 0.3 * mods.axeCooldownScale).toFixed(3);
        s.anchorAction = null;
        getActionPrompt(s.t);
        return;
      }

      // Role 3a: Instant 2-lane Pick-Vault (pre-clamped via scanCrossedLanes so forks/camps are NEVER skipped)
      if (action.kind === 'vault' && s.hop < 0) {
        const scan = scanCrossedLanes(world, s.lane, s.lane + 2);
        const destLane = scan.landLane;
        const tx = Math.max(-COLS, Math.min(COLS, Math.round(s.x)));
        const destObj = laneObj(destLane);
        const destPlat = isPlatformLane(destObj.type);
        const destBlocked = !destPlat && (isObstacleBlocking(destObj, destLane, tx, s) || s.collapsed.has(`${destLane},${tx}`));
        const destPlatOk = !destPlat || !!findHookPlatform(destObj, tx, laneT(destLane), LAND_TOL);
        if (destLane > s.lane && !destBlocked && destPlatOk) {
          s.fromX = s.x; s.fromLane = s.lane; s.toX = tx; s.toLane = destLane; s.hop = 0;
          s.riding = null; s.sliding = false; s.vaulting = true; s.hooking = false;
          s.facing = 'up'; s.idle = 0; s.queue = null;
          s.anchorAction = 'vault';
          s.anchorCd = +(ANCHOR_CD * mods.axeCooldownScale).toFixed(3);
          emit('pick_vault', { fromLane: s.fromLane, toLane: destLane, x: tx });
          getActionPrompt(s.t);
          return;
        }
      }

      // Role 3b: Instant Platform Hook pull from solid bank onto nearby moving floe/ladder
      if (action.kind === 'hook' && action.targetLane != null && action.targetLane !== s.lane && s.hop < 0) {
        s.fromX = s.x; s.fromLane = s.lane; s.toX = action.targetX; s.toLane = action.targetLane; s.hop = 0;
        s.riding = null; s.sliding = false; s.hooking = true; s.vaulting = false;
        s.facing = 'up'; s.idle = 0; s.queue = null;
        s.anchorAction = 'hook';
        s.anchorCd = +(ANCHOR_CD * mods.axeCooldownScale).toFixed(3);
        emit('platform_hook', { lane: action.targetLane, fromX: s.fromX, toX: action.targetX });
        getActionPrompt(s.t);
        return;
      }

      // Role 2: Stabilize (wind / slide / crumble / snow-shelf clear) OR on-platform hook hold OR fallback anchor
      s.anchor = ANCHOR_MAX + mods.anchorDurationBonus;
      s.anchorAction = action.kind || 'anchor';
      s.anchorUsed = false;
      if (s.sliding) {
        // Immediately brake a glassy slide cleanly onto the target/current cell
        s.sliding = false; s.hop = -1; s.lane = s.toLane; s.x = Math.round(s.toX); s.queue = null;
        s.anchorUsed = true;
      }
      // Interaction #3: Planting the Ice-Axe on a snowShelf triggers a controlled snow-shelf clear ahead
      const curL = laneObj(s.lane);
      if (curL.snowShelf && !s.clearedShelves.has(s.lane)) {
        clearSnowShelf(s.lane, Math.round(s.x));
      } else if (s.lane + 1 < summitLane && laneObj(s.lane + 1)?.snowShelf && !s.clearedShelves.has(s.lane + 1)) {
        clearSnowShelf(s.lane + 1, Math.round(s.x));
      }
      emit('anchor_on', { lane: s.lane, x: s.x, action: s.anchorAction, onPlatform: isPlatformLane(curL.type) });
    } else if (!held && s.anchor > 0) {
      const used = s.anchorUsed;
      s.anchor = 0;
      s.anchorAction = null;
      s.anchorUsed = false;
      s.anchorCd = used ? +(ANCHOR_CD * mods.axeCooldownScale).toFixed(3) : 0;
      emit('anchor_off', { used });
    }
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
      s.alive = false; s.cause = 'gate'; s.deathT = s.t; emit('death', { cause: 'gate', lane: s.lane, x: s.x, alt: altOf(s.maxLane) });
      return;
    }
    if (tl > (world.summitTop ?? summitLane + 6)) { emit('bump', { dir, edge: true }); return; }
    // exploring the summit: the way down is roped off (the climb is over; finish it with the button)
    if (s.summitExplore && tl < summitLane) { emit('bump', { dir, edge: true }); return; }
    const target = laneObj(tl);
    if (!targetPlat && isObstacleBlocking(target, tl, tx, s)) {
      // Friendly 2-bump forgiveness on K2 Frozen Crates (so players never stall at ~lane 28 before pressing E/Shift)
      if (world.mountain === 'k2' && hasCrateAt(target, tx) && !isCrateBroken(s, tl, tx)) {
        bumpCrate(tl, tx);
        getActionPrompt(s.t);
        return;
      }
      emit('bump', { dir, prop: target.obstacles.get(tx) });
      return;
    }
    s.fromX = s.x; s.fromLane = s.lane; s.toX = tx; s.toLane = tl; s.hop = 0;
    s.riding = null; s.sliding = false; s.vaulting = false; s.hooking = false;
    emit('hop', { dir, fromLane: s.lane, toLane: tl });
  }

  // on glassy ice (no crampons) keep going the way she hopped: until a block, the edge, or the end of the ice
  function nextSlide() {
    if (s.crampons > 0 || getModifiers().blocksSlide || !isSlideLane(laneObj(s.lane).type)) return null;
    const d = s.facing;
    if (d === 'left' || d === 'right') {
      const nx = s.x + (d === 'left' ? -1 : 1);
      return Math.abs(nx) <= COLS && !isObstacleBlocking(laneObj(s.lane), s.lane, nx, s) ? [s.lane, nx] : null;
    }
    const nl = s.lane + (d === 'up' ? 1 : -1), L = laneObj(nl);
    return isSlideLane(L.type) && !isObstacleBlocking(L, nl, s.x, s) ? [nl, s.x] : null;
  }

  function land() {
    const wasSliding = s.sliding;
    const wasHooking = s.hooking;
    const fromLane = s.fromLane;
    if (s.toLane > s.fromLane + 1) {
      const scan = scanCrossedLanes(world, s.fromLane, s.toLane);
      if (scan.clamped) {
        s.toLane = scan.landLane;
        const clampedLane = laneObj(s.toLane);
        if (!isPlatformLane(clampedLane.type)) {
          const rx = Math.max(-COLS, Math.min(COLS, Math.round(s.toX)));
          if (isObstacleBlocking(clampedLane, s.toLane, rx, s) || s.collapsed.has(`${s.toLane},${rx}`)) {
            for (let d = 1; d <= COLS * 2; d++) {
              let freeCol = null;
              for (const cand of [rx - d, rx + d]) {
                if (Math.abs(cand) <= COLS && !isObstacleBlocking(clampedLane, s.toLane, cand, s) && !s.collapsed.has(`${s.toLane},${cand}`)) {
                  freeCol = cand;
                  break;
                }
              }
              if (freeCol != null) { s.toX = freeCol; break; }
            }
          }
        }
      }
    }
    s.hop = -1; s.x = s.toX; s.lane = s.toLane; s.sliding = false; s.vaulting = false; s.hooking = false;
    const lane = laneObj(s.lane);
    const rx = Math.round(s.x);
    const tileKey = `${s.lane},${rx}`;
    if (s.collapsed.has(tileKey)) return die('crumble');
    if (isTileFragile(lane, s.lane, rx) && !s.crumble.has(tileKey)) {
      s.crumble.set(tileKey, 0);
      emit('crumble_warn', { lane: s.lane, x: rx });
    }
    if (isPlatformLane(lane.type)) {
      // Hard gate: wide-gap Hook chasms cannot be crossed from the south bank with a plain WASD hop — E / Shift Hook required!
      if (lane.hookRequired && !wasHooking && fromLane < s.lane) {
        return die(lane.type === 'stream' ? 'stream' : 'crevasse');
      }
      const lt = laneT(s.lane);
      const drift = lane.gustDrift ? gustDriftOffset(lane, lt) : 0;
      const tol = wasHooking ? Math.max(LAND_TOL, 1.05) : LAND_TOL;
      const p = platformAt(lane, s.x - drift, lt, tol);
      if (!p) return die(lane.type === 'stream' ? 'stream' : 'crevasse');
      const [a0, b0] = platformSpan(lane, p, lt);
      const a = a0 + drift;
      const b = b0 + drift;
      s.x = Math.max(a + 0.2, Math.min(b - 0.2, s.x)); // pulled safely onto it
      s.riding = p;
      s.rideOffset = s.x - (moverX(lane, p, lt) + drift);
    } else if (!isTileFragile(lane, s.lane, rx) && !s.collapsed.has(tileKey)) {
      // Track last solid safe tile for Piton Tether rescue
      s.lastSafeLane = s.lane;
      s.lastSafeX = rx;
    }

    // Meterless Alpine Flow tracking on K2
    if (world.mountain === 'k2' && s.started && !s.summited) {
      const mods = getModifiers();
      if (s.lane > fromLane) {
        const isHazardRow = isDeadlyType(lane.type) || isSlideLane(lane.type) || isTileFragile(lane, s.lane, rx) || !!lane.snowShelf;
        if (isHazardRow && !wasSliding) {
          s.flowStreak++;
          s.flowTimer = mods.flowGraceSec;
          if (!s.alpineFlow && s.flowStreak >= mods.flowThreshold) {
            s.alpineFlow = true;
            getModifiers();
            emit('alpine_flow_on', { streak: s.flowStreak });
          }
        } else if (s.flowStreak > 0) {
          // Breathers/camps preserve flow grace rather than punishing calm rows
          s.flowTimer = Math.max(s.flowTimer, mods.flowGraceSec);
        }
      } else if (s.lane < fromLane) {
        resetFlow();
      }
    }

    if (s.lane > s.maxLane) {
      s.maxLane = s.lane;
      maybePruneOldLaneState();
      if (s.crampons > 0 && --s.crampons === 0) emit('crampons_off');
      emit('progress', { lane: s.lane, alt: altOf(s.lane), biome: lane.biome });

      if (world.mountain === 'k2') {
        if (!s.axeSeen && s.lane >= 5) {
          s.axeSeen = true;
        }
        if (!s.sunriseSent && s.lane >= K2_SUNRISE_FROM) {
          s.sunriseSent = true;
          emit('sunrise_break', { lane: s.lane });
        }
      }

      // K2 live route fork: crossing above a fork lane locks in left or right branch dynamically!
      if (world.forks?.length) {
        for (const fk of world.forks) {
          if (!fk.chosen && s.lane === fk.lane + 1) {
            const side = s.x < 0 ? 'left' : 'right';
            const branch = world.chooseFork?.(fk.idx, side);
            if (branch) emit('fork_choice', { fork: fk.idx, side, branch });
          }
        }
      }
      if (s.lane >= summitLane && !s.summited) {
        s.summited = true; s.summitT = s.t;
        s.summitWait = true; // interactive flag-planting & explorable summit plateau (Everest 600..608 & K2 1200..1208)
        emit('summit', { interactive: true });
      }
      // Everest Balcony campfire (8 400 m): full O2 refill, red summit flare, and lantern Sherpa guide for 20 lanes!
      if (lane.special === 'balcony' && !s.balconyDone) {
        s.balconyDone = true;
        s.o2 = 1; s.o2Low = false; s.o2Pause = Math.max(s.o2Pause, 2.0);
        emit('balcony', { lane: s.lane, x: lane.balconyStoveX ?? s.x });
      }
      const avLanes = world.avalancheLanes || [world.avalancheLane];
      if (avLanes.includes(s.lane) && !s.chasesDone.has(s.lane) && (!s.chase || s.chase.phase === 'done')) {
        s.chase = { phase: 'warn', t0: s.t, front: s.lane - CHASE_START, start: s.lane };
        emit('avalanche_warn', { lane: s.lane });
      }
      if (s.chase && s.chase.phase !== 'done' && s.lane >= s.chase.start + CHASE_LEN) {
        s.chase.phase = 'done'; s.chase.t0 = s.t; s.chasesDone.add(s.chase.start); s.tokens += 5;
        emit('avalanche_end', { bonus: 5 });
      }
      // K2 Campfire 1-of-3 Choice Cards: triggers once per K2 camp (Camp I..V) when climbing in
      if (world.mountain === 'k2' && lane.campEntry) {
        s.pitonUsedInSeg = false; // recharge once-per-segment Piton Tether at every camp!
        if (!opts.noCampCards && !s.campCardsDone.has(lane.campBand)) {
          s.campCardsDone.add(lane.campBand);
          if (getModifiers().sherpaScout) startGuide();
          const cards = rollCampCards(s, world);
          s.pendingCamp = { band: lane.campBand, lane: s.lane, name: lane.campName, key: lane.campKey, cards };
          s.queue = null;
          s.idle = 0;
          emit('camp_choice', s.pendingCamp);
        }
      }
    }
    // Partner Camp Gift parcel sitting beside the path on Everest & K2 camps
    if (lane.partnerGift && !s.giftsClaimed.has(lane.partnerGift.key) && rx === lane.partnerGift.col) {
      const g = lane.partnerGift;
      s.giftsClaimed.add(g.key);
      if (g.kind === 'tea') addTea();
      else if (g.kind === 'rope') s.rope = 1;
      emit('partner_gift', { ...g, lane: s.lane, x: rx });
    }
    const key = `${s.lane},${s.x}`;
    const pk = lane.pickups.get(s.x);
    if (pk && !s.collected.has(key)) {
      s.collected.add(key);
      const mods = getModifiers();
      const wxBonus = s.weather?.phase === 'clear' ? 2 : 1;
      const forkBonus = world.flagBonusAt ? world.flagBonusAt(s.lane) : 1;
      const risky = isDeadlyType(lane.type);
      const huntBonus = risky ? mods.riskyFlagMultiplier : 1;
      const bonus = pk === 'token_flag' ? Math.max(wxBonus, forkBonus, huntBonus) : 1;
      if (pk === 'token_flag') {
        s.tokens += bonus;
        if (risky && mods.riskyFlagsBrewTea) {
          s.riskyFlags++;
          if (s.riskyFlags % 5 === 0) {
            addTea();
            emit('thermos_brew', { lane: s.lane, x: s.x, count: s.riskyFlags });
          }
        }
      }
      if (pk === 'tea_thermos') addTea();
      if (pk === 'litter') {
        s.litter++;
        s.tokens += 1; // +1 flag for every piece of litter picked up
        if (s.litter % 3 === 0) {
          s.tokens += 5; // +5 flag streak bonus every 3 pieces in a run
          let buff = 'warmth';
          if (s.lane >= o2From && !s.summited) {
            s.o2 = Math.min(1, s.o2 + 0.22);
            buff = 'o2';
          } else {
            s.coldBuf = Math.max(s.coldBuf, 12);
          }
          emit('litter_streak', { count: s.litter, bonus: 5, buff, lane: s.lane, x: s.x });
        }
      }
      if (pk === 'o2_bottle') s.o2 = Math.min(1, s.o2 + O2_BOTTLE);
      if (pk === 'crampons') s.crampons = CRAMPON_ROWS;
      if (pk === 'sherpa_rope') s.rope = 1;
      if (pk === 'ice_axe_pickup') { s.axe = 1; s.anchorCd = 0; }
      emit('pickup', { kind: pk, lane: s.lane, x: s.x, bonus });
    }
    // Everest Starlight Stepping Stones: chime + 2.8 s O2 pause on glowing Death Zone tiles
    const starKey = `${s.lane},${rx}`;
    if (lane.starlight?.has(rx) && !s.starlightUsed.has(starKey)) {
      s.starlightUsed.add(starKey);
      s.o2Pause = Math.max(s.o2Pause, 2.8);
      emit('starlight', { lane: s.lane, x: rx, idx: s.starlightCount++ });
    }
    // Close call ("Близко!"): reward bold forward timing once per lane (prevents sideways farming)
    if (s.started && s.alive && s.facing === 'up' && s.nearMissCd <= 0 && !wasSliding && !s.nearMissLanes.has(s.lane)) {
      const lt = laneT(s.lane);
      const drift = lane.gustDrift ? gustDriftOffset(lane, lt) : 0;
      const nm = isHeld(s.lane) ? null : nearMissAt(lane, s.x - drift, lt);
      if (nm) {
        s.nearMissLanes.add(s.lane);
        s.nearMissCd = 1.05;
        s.nearMisses++;
        s.tokens += 1;
        emit('near_miss', { lane: s.lane, x: s.x, kind: nm, bonus: 1 });
      }
    }
    // Let the player actively break out of a multi-cell ice slide with a new direction input so ice feels crisp, not sticky
    const steerOut = wasSliding && s.queue && s.queue !== s.facing;
    const next = steerOut ? null : nextSlide();
    if (next) {
      // keep sliding: a flat, fast "hop" to the next cell
      s.fromX = s.x; s.fromLane = s.lane; s.toLane = next[0]; s.toX = next[1]; s.hop = 0; s.sliding = true;
      if (!wasSliding) emit('slide', { lane: s.lane, x: s.x, dir: s.facing });
      return;
    }
    updatePartnerNear();
    checkSharedCampfire();
    emit('land', { lane: s.lane, x: s.x, ground: lane.ground, riding: !!s.riding, slid: wasSliding });
    if (world.mountain === 'k2') getActionPrompt(s.t);
    if (s.queue) { const q = s.queue; s.queue = null; startHop(q); }
  }

  // Piton Tether (K2 verb-changing card): once per camp segment, pulls climber back to previous safe tile on fall
  function pitonRescue() {
    const fromLane = s.lane;
    const fromX = s.x;
    const minSafeLane = Math.max(0, s.maxLane - BACK_LIMIT + 1);
    const tryPlace = (k, col) => {
      if (k < minSafeLane) return false;
      const L = laneObj(k);
      if (isPlatformLane(L.type)) return false;
      if (Math.abs(col) > COLS || isObstacleBlocking(L, k, col, s) || s.collapsed.has(`${k},${col}`) || isTileFragile(L, k, col)) return false;
      s.pitonUsedInSeg = true;
      s.invuln = ROPE_INVULN;
      s.riding = null; s.hop = -1; s.sliding = false; s.vaulting = false; s.hooking = false; s.queue = null;
      emit('piton_save', { fromLane, fromX, lane: k, x: col });
      s.fromLane = fromLane; s.fromX = fromX;
      s.lane = k; s.x = col; s.toLane = k; s.toX = col; s.idle = 0;
      return true;
    };
    if (tryPlace(s.lastSafeLane, s.lastSafeX)) return true;
    const want = Math.max(-COLS, Math.min(COLS, Math.round(s.x)));
    for (let k = s.lane - (isPlatformLane(laneObj(s.lane).type) ? 1 : 0); k >= minSafeLane; k--) {
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        if (tryPlace(k, want + dx)) return true;
      }
    }
    return false;
  }

  // Sherpa rope: a fall is caught and she's pulled back onto the nearest solid ground behind
  function rescue() {
    const want = Math.max(-COLS, Math.min(COLS, Math.round(s.x)));
    for (let k = s.lane - (isPlatformLane(laneObj(s.lane).type) ? 1 : 0); k >= s.lane - 4; k--) {
      const L = laneObj(k);
      if (isPlatformLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8]) {
        const x = want + dx;
        if (Math.abs(x) > COLS || isObstacleBlocking(L, k, x, s)) continue;
        s.rope = 0; s.invuln = ROPE_INVULN; s.riding = null; s.hop = -1; s.sliding = false; s.vaulting = false; s.hooking = false; s.queue = null;
        s.lane = k; s.x = x; s.idle = 0;
        emit('rope', { lane: k, x });
        return true;
      }
    }
    return false;
  }

  // Ice-axe self-arrest (K2): catches a crumbling cornice or edge gust, anchoring you to solid ground
  function axeArrest(cause) {
    const want = Math.max(-COLS, Math.min(COLS, Math.round(s.x)));
    if (cause === 'wind') {
      s.axe = 0; s.invuln = ROPE_INVULN; s.hop = -1; s.vaulting = false; s.hooking = false; s.queue = null; s.idle = 0;
      emit('axe_save', { lane: s.lane, x: want, cause });
      return true;
    }
    for (let k = s.lane; k >= s.lane - 3; k--) {
      const L = laneObj(k);
      if (isPlatformLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const x = want + dx;
        if (Math.abs(x) > COLS || isObstacleBlocking(L, k, x, s) || s.collapsed.has(`${k},${x}`) || isTileFragile(L, k, x)) continue;
        s.axe = 0; s.invuln = ROPE_INVULN; s.riding = null; s.hop = -1; s.sliding = false; s.vaulting = false; s.hooking = false; s.queue = null;
        s.lane = k; s.x = x; s.idle = 0;
        emit('axe_save', { lane: k, x, cause });
        return true;
      }
    }
    return false;
  }

  // Tea stacks: each thermos saves you from one hit, up to TEA_MAX carried at once.
  function addTea() { s.shield = Math.min(TEA_MAX, (s.shield || 0) + 1); }

  function findSafeReviveSpot(targetLaneInt, targetX) {
    const minSafeLane = Math.max(0, s.maxLane - BACK_LIMIT + 1);
    const baseLane = Math.max(minSafeLane, Math.min(summitLane, Math.round(targetLaneInt)));
    const want = Math.max(-COLS, Math.min(COLS, Math.round(targetX)));
    const candidateLanes = baseLane - 1 < minSafeLane
      ? [baseLane, baseLane + 1]
      : [baseLane, baseLane - 1, baseLane + 1];
    for (const ln of candidateLanes) {
      if (ln < minSafeLane || ln > summitLane) continue;
      const L = laneObj(ln);
      if (isPlatformLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const col = want + dx;
        if (Math.abs(col) > COLS) continue;
        if (isObstacleBlocking(L, ln, col, s) || s.collapsed.has(`${ln},${col}`) || isTileFragile(L, ln, col)) continue;
        return { lane: ln, x: col, onPlatform: false };
      }
    }
    const pLaneObj = laneObj(baseLane);
    if (isPlatformLane(pLaneObj.type)) {
      const lt = laneT(baseLane);
      const drift = pLaneObj.gustDrift ? gustDriftOffset(pLaneObj, lt) : 0;
      const plat = platformAt(pLaneObj, targetX - drift, lt, Math.max(LAND_TOL, 0.85));
      if (plat) {
        const [a0, b0] = platformSpan(pLaneObj, plat, lt);
        const cx = Math.max(a0 + drift + 0.2, Math.min(b0 + drift - 0.2, targetX));
        return { lane: baseLane, x: cx, onPlatform: true, plat, rideOffset: cx - (moverX(pLaneObj, plat, lt) + drift) };
      }
    }
    for (let ln = baseLane; ln >= minSafeLane; ln--) {
      const L = laneObj(ln);
      if (isPlatformLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const col = want + dx;
        if (Math.abs(col) > COLS || isObstacleBlocking(L, ln, col, s) || s.collapsed.has(`${ln},${col}`)) continue;
        return { lane: ln, x: col, onPlatform: false };
      }
    }
    for (let ln = baseLane + 1; ln <= Math.min(summitLane, baseLane + 4); ln++) {
      const L = laneObj(ln);
      if (isPlatformLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const col = want + dx;
        if (Math.abs(col) > COLS || isObstacleBlocking(L, ln, col, s) || s.collapsed.has(`${ln},${col}`)) continue;
        return { lane: ln, x: col, onPlatform: false };
      }
    }
    return { lane: baseLane, x: want, onPlatform: false };
  }

  function stepReviveSpirit(dt) {
    const sp = s.reviveSpirit;
    const p = s.partner;
    if (!p?.connected || p.stale || p.spirit) {
      const cause = sp.cause;
      s.reviveSpirit = null;
      s.lane = Math.round(sp.startLane);
      s.x = sp.startX;
      die(cause, { skipSpirit: true });
      return;
    }
    sp.remaining = Math.max(0, sp.remaining - dt);
    const targetLane = p.lane ?? p.laneInt ?? sp.targetLane;
    const targetX = p.x ?? 0;
    sp.targetLane = targetLane;
    sp.targetX = targetX;

    let dLane = targetLane - sp.lane;
    let dX = targetX - sp.x;
    let dist = Math.hypot(dX, dLane);
    if (dist > 1e-4) {
      const stepDist = Math.min(dist, SPIRIT_DRIFT_SPEED * dt);
      sp.lane += (dLane / dist) * stepDist;
      sp.x += (dX / dist) * stepDist;
      dLane = targetLane - sp.lane;
      dX = targetX - sp.x;
      dist = Math.hypot(dX, dLane);
    }

    // Track spirit position for camera while never advancing s.maxLane
    s.lane = sp.lane;
    s.x = sp.x;

    if (dist <= TOUCH_REVIVE_DIST) {
      const pLaneInt = p.laneInt ?? Math.round(targetLane);
      const spot = findSafeReviveSpot(pLaneInt, targetX);
      s.reviveSpirit = null;
      s.lane = spot.lane;
      s.x = spot.x;
      s.fromLane = spot.lane; s.toLane = spot.lane;
      s.fromX = spot.x; s.toX = spot.x;
      s.hop = -1; s.sliding = false; s.vaulting = false; s.hooking = false; s.queue = null;
      s.riding = spot.onPlatform ? spot.plat : null;
      s.rideOffset = spot.onPlatform ? spot.rideOffset : 0;
      s.invuln = ROPE_INVULN;
      s.reviveCd = 2.0;
      s.idle = 0;
      s.vultureWarned = false;
      if (s.chase && s.chase.phase !== 'done') {
        s.chase.front = Math.min(s.chase.front, s.lane - CHASE_START);
      }
      if (s.lane >= o2From && !s.summited) {
        s.o2 = Math.max(s.o2, 0.35);
        if (s.o2 >= 0.28) s.o2Low = false;
      }
      if (!spot.onPlatform) {
        s.lastSafeLane = spot.lane;
        s.lastSafeX = Math.round(spot.x);
      }
      updatePartnerNear();
      emit('touch_revive', { lane: s.lane, x: s.x, partnerName: p.name || '' });
      checkSharedCampfire();
      if (world.mountain === 'k2') getActionPrompt(s.t);
      return;
    }

    if (sp.remaining <= 0) {
      const cause = sp.cause;
      s.reviveSpirit = null;
      s.lane = Math.round(sp.startLane);
      s.x = sp.startX;
      die(cause, { skipSpirit: true });
    }
  }

  function die(cause, opts = {}) {
    if (!s.alive) return;
    if (!opts.skipSpirit) {
      if (s.axe && (cause === 'crumble' || cause === 'wind') && axeArrest(cause)) return;
      if (world.mountain === 'k2' && getModifiers().pitonTether && !s.pitonUsedInSeg && FALLS.has(cause) && pitonRescue()) return;
      if (s.rope && FALLS.has(cause) && rescue()) return;
      if (s.shield && !FALLS.has(cause) && !['vulture', 'avalanche', 'oxygen'].includes(cause)) {
        s.shield -= 1; s.invuln = SHIELD_INVULN; emit('shield', { left: s.shield }); return;
      }
      // K2 Climb Together: 5 s nearby Touch-Revive floating spirit when partner is connected within TOUCH_REVIVE_RANGE
      const p = s.partner;
      const pLaneInt = p ? (p.laneInt ?? Math.round(p.lane ?? 0)) : 0;
      if (
        world.mountain === 'k2'
        && cause !== 'gate'
        && cause !== 'summit'
        && s.reviveCd <= 0
        && !s.reviveSpirit?.active
        && p?.connected && !p.stale && !p.spirit
        && Math.abs(pLaneInt - Math.round(s.lane)) <= TOUCH_REVIVE_RANGE
      ) {
        resetFlow();
        s.riding = null; s.hop = -1; s.sliding = false; s.vaulting = false; s.hooking = false;
        s.queue = null; s.anchor = 0; s.anchorHeld = false; s.anchorAction = null; s.anchorUsed = false;
        s.reviveSpirit = {
          active: true,
          remaining: TOUCH_REVIVE_WINDOW,
          cause,
          startLane: s.lane,
          startX: s.x,
          lane: s.lane,
          x: s.x,
          targetLane: p.lane ?? pLaneInt,
          targetX: p.x ?? 0,
        };
        emit('revive_spirit_start', { lane: s.lane, x: s.x, cause, remaining: TOUCH_REVIVE_WINDOW });
        getActionPrompt(s.t);
        return;
      }
    }
    resetFlow();
    s.reviveSpirit = null;
    s.alive = false; s.cause = cause; s.deathT = s.t; s.riding = null; s.hop = -1;
    s.vaulting = false; s.hooking = false;
    emit('death', { cause, lane: s.lane, x: s.x, alt: altOf(s.maxLane) });
  }

  function chooseCampCard(cardId) {
    if (!s.pendingCamp && !cardId) return null;
    const card = cardId ? CARD_BY_ID.get(cardId) : null;
    s.pendingCamp = null;
    s.idle = 0;
    s.queue = null;
    if (!card) {
      emit('camp_close', { skipped: true });
      return null;
    }
    if (card.twist && !s.twists.includes(card.id) && s.twists.length < MAX_TWISTS) {
      s.twists.push(card.id);
    }
    getModifiers();
    let jumped = false;
    if (card.id === 'campfire_rest') {
      s.shield = Math.max(1, s.shield); s.o2 = 1; s.o2Low = false; s.axe = 1; s.anchorCd = 0;
    } else if (card.id === 'spare_rope') {
      s.rope = 1; s.axe = 1; s.anchorCd = 0;
    } else if (card.id === 'sherpa_scout') {
      startGuide();
    } else if (card.id === 'bold_shortcut') {
      const target = findSafeShortcutTarget(world, s.lane);
      if (target) {
        s.lane = target.lane;
        s.maxLane = Math.max(s.maxLane, target.lane);
        s.x = target.x; s.fromX = target.x; s.toX = target.x; s.fromLane = target.lane; s.toLane = target.lane;
        s.hop = -1; s.riding = null; s.sliding = false; s.vaulting = false; s.hooking = false; s.queue = null;
        s.invuln = Math.max(s.invuln, 1.8);
        s.squallT = 7.5;
        jumped = true;
      }
    }
    emit('camp_pick', { card, lane: s.lane, x: s.x, jumped });
    return card;
  }

  // Interaction #1: Falling chute boulders shatter unsmashed crates or intact fragile cornices in their column
  function stepBoulderShatter() {
    if (world.mountain !== 'k2') return;
    const lo = Math.max(0, s.lane - 8);
    const hi = Math.min(summitLane - 1, s.lane + 8);
    for (let ln = lo; ln <= hi; ln++) {
      const L = laneObj(ln);
      if (!L || L.type !== 'chute' || !L.chutes) continue;
      if (L.hazardInteraction !== 'boulder_shatter' && !L.crates?.length && !L.fragile?.size) continue;
      const lt = laneT(ln);
      for (const ch of L.chutes) {
        const st = chuteState(ch, lt);
        if (!st.falling || st.progress < 0.65) continue;
        if (hasCrateAt(L, ch.col) && !isCrateBroken(s, ln, ch.col)) {
          smashCrate(ln, ch.col, { byBoulder: true });
        } else if (isTileFragile(L, ln, ch.col) && !s.collapsed.has(`${ln},${ch.col}`)) {
          s.crumble.delete(`${ln},${ch.col}`);
          s.collapsed.add(`${ln},${ch.col}`);
          emit('boulder_shatter', { lane: ln, x: ch.col, target: 'cornice' });
          if (s.hop < 0 && s.lane === ln && Math.round(s.x) === ch.col) {
            die('crumble');
            if (!s.alive) return;
          }
        }
      }
    }
  }

  function step(dt) {
    if (s.pendingCamp) return;
    s.t += dt;
    if (!s.alive) return;
    updatePartnerNear();
    if (s.reviveSpirit?.active) {
      stepReviveSpirit(dt);
      return;
    }
    maybePruneOldLaneState();
    checkSharedCampfire();
    // Summit ending: both Everest & K2 wait for flag planting, then enter explorable summit plateau
    if (s.summited && !s.summitWait && !s.summitExplore) {
      const doneAt = s.summitPlanted ? s.summitPlantT + 2.6 : s.summitT + 3.5;
      if (s.t >= doneAt) { s.alive = false; s.cause = 'summit'; s.deathT = s.t; emit('death', { cause: 'summit', lane: s.lane, x: s.x, alt: altOf(s.maxLane) }); return; }
    }
    if (s.invuln > 0) s.invuln -= dt;
    if (s.reviveCd > 0) s.reviveCd = Math.max(0, s.reviveCd - dt);
    if (s.coldBuf > 0) s.coldBuf = Math.max(0, s.coldBuf - dt);
    if (s.o2Pause > 0) s.o2Pause = Math.max(0, s.o2Pause - dt);
    if (s.squallT > 0) s.squallT = Math.max(0, s.squallT - dt);
    if (s.nearMissCd > 0) s.nearMissCd = Math.max(0, s.nearMissCd - dt);
    const idlePaused = isPracticeOrRefugeLane(laneObj(s.lane));
    if (s.started && !s.summited && !idlePaused) s.idle += dt;

    // Alpine Flow grace timer (pauses gracefully on practice/refuge/camp tiles and during hops)
    if (world.mountain === 'k2' && s.flowStreak > 0 && !idlePaused && s.hop < 0 && !s.summited) {
      s.flowTimer -= dt;
      if (s.flowTimer <= 0) resetFlow();
    }

    // Active ice-axe anchor timer & cooldown (K2)
    if (s.anchor > 0) {
      s.anchor -= dt;
      if (s.anchor <= 0 || !s.anchorHeld) {
        const used = s.anchorUsed;
        s.anchor = 0;
        s.anchorAction = null;
        s.anchorUsed = false;
        s.anchorCd = used ? +(ANCHOR_CD * getModifiers().axeCooldownScale).toFixed(3) : 0;
        emit('anchor_off', { used });
      }
    } else if (s.anchorCd > 0) {
      const rechargeMult = (world.mountain === 'k2' && s.partnerNear) ? PARTNER_RECHARGE_MULT : 1;
      s.anchorCd = Math.max(0, s.anchorCd - dt * rechargeMult);
    }

    // Crumbling snow cornices (K2): once stepped on, collapse after CRUMBLE_TIME (slowed while anchored!)
    if (s.crumble.size > 0) {
      const rate = s.anchor > 0 ? 0.35 : 1;
      if (s.anchor > 0 && s.hop < 0 && s.crumble.has(`${s.lane},${Math.round(s.x)}`)) s.anchorUsed = true;
      for (const [k, elapsed] of s.crumble) {
        const next = elapsed + dt * rate;
        if (next >= CRUMBLE_TIME) {
          s.crumble.delete(k);
          s.collapsed.add(k);
          const [cl, cx] = k.split(',').map(Number);
          emit('crumble_drop', { lane: cl, x: cx });
          if (s.hop < 0 && s.lane === cl && Math.round(s.x) === cx) { die('crumble'); if (!s.alive) return; }
        } else {
          s.crumble.set(k, next);
        }
      }
    }

    // Interaction #1: Falling chute boulders shatter crates & cornices near player
    stepBoulderShatter();
    if (!s.alive) return;

    if (s.hop >= 0) {
      const dur = s.sliding ? SLIDE_TIME : s.vaulting ? VAULT_TIME : s.hooking ? HOOK_TIME : HOP_TIME;
      s.hop += dt / dur;
      const k = Math.min(1, s.hop);
      s.x = s.fromX + (s.toX - s.fromX) * k;
      if (s.hop >= 1) land();
    } else if (s.riding) {
      const lane = laneObj(s.lane);
      const lt = laneT(s.lane);
      const drift = lane.gustDrift ? gustDriftOffset(lane, lt) : 0;
      s.x = moverX(lane, s.riding, lt) + drift + s.rideOffset;
      if (Math.abs(s.x) > COLS + 0.55) die('swept');
    }
    if (!s.alive) return;

    // Lantern Sherpa: appears in a few Everest runs (and from the K2 scout card), walks a row ahead for GUIDE_ROWS rows.
    // He steps up shortly after you reach his row, or after GUIDE_PACE s anyway, so you have to keep his rhythm.
    if (world.guideLane >= 0 && !s.guideDone && s.started && s.lane >= world.guideLane && s.lane < summitLane - GUIDE_ROWS) startGuide();
    if (s.guide) {
      const g = s.guide; g.wait += dt;
      if ((s.lane >= g.lane && g.wait >= 0.35) || g.wait >= GUIDE_PACE) { g.lane++; g.wait = 0; }
      if (g.lane > g.end) { s.guide = null; emit('guide_end'); }
    }
    for (const n of s.hold.keys()) if (!s.guide || (n !== s.guide.lane && n !== s.guide.lane - 1)) setHeld(n, false);
    if (s.guide) { setHeld(s.guide.lane, true); setHeld(s.guide.lane - 1, true); }

    // Hazards on the lane we're (mostly) in
    // Pick-Vault clears over the vaulted intermediate lane mid-air (hop in (0.15, 0.85))
    const midVaultAir = s.vaulting && s.hop > 0.15 && s.hop < 0.85;
    const curLane = s.hop >= 0 && s.hop > 0.8 ? s.toLane : (s.hop >= 0 ? s.fromLane : s.lane);
    const lane = laneObj(curLane);
    if (s.invuln <= 0 && !midVaultAir) {
      const shelfSweptSnowballs = s.clearedShelves.has(curLane) && lane.type === 'snowballs';
      if (!shelfSweptSnowballs) {
        const lt = laneT(curLane);
        const drift = lane.gustDrift ? gustDriftOffset(lane, lt) : 0;
        const h = hazardAt(lane, s.x - drift, lt, isHeld(curLane));
        if (h) die(h === 'serac' ? 'serac' : lane.type === 'queue' ? 'queue' : 'hit:' + h);
      }
    }
    if (!s.alive) return;

    // Icefall avalanche: rumble, then a wall of snow rolls up the lanes behind her
    const ch = s.chase;
    if (ch && ch.phase !== 'done') {
      if (ch.phase === 'warn' && s.t - ch.t0 >= CHASE_WARN) { ch.phase = 'run'; emit('avalanche_run'); }
      if (ch.phase === 'run') {
        ch.front += (world.mountain !== 'k2' && ch.start >= O2_FROM ? DZ_CHASE_SPEED : CHASE_SPEED) * dt;
        if (ch.front >= laneF() - 0.3) { die('avalanche'); return; }
      }
    }

    // Geneva Spur weather (pure function of time; the sim only needs it for the double-flag window)
    const wNow = weatherAt(world, s.lane, s.t);
    if ((wNow?.phase || null) !== (s.weather?.phase || null)) emit('weather', { phase: wNow?.phase || null, from: s.weather?.phase || null });
    s.weather = wNow;

    // Geneva Spur Golden Sherpa Yak (active during clear sunbreak): touching/brushing grants hot tea + 3 bonus flags!
    if (lane.goldenYak && !s.goldenYakCaught && s.weather?.phase === 'clear') {
      const gy = lane.goldenYak;
      const gx = ((((gy.x0 + gy.dir * gy.speed * s.t + WRAP / 2) % WRAP) + WRAP) % WRAP) - WRAP / 2;
      if (Math.abs(s.x - gx) < 1.15) {
        s.goldenYakCaught = true;
        addTea();
        s.tokens += 3;
        emit('golden_yak', { lane: curLane, x: s.x, bonus: 3 });
      }
    }
    // Death Zone / K2 Bottleneck oxygen: the tank runs down while she climbs (paused on Starlight Stepping Stones!)
    if (s.started && s.lane >= o2From && s.lane < summitLane && !s.summited && s.o2Pause <= 0) {
      s.o2 -= dt / o2Sec(s.lane);
      if (s.o2 < 0.28 && !s.o2Low) { s.o2Low = true; emit('o2_low'); }
      if (s.o2 > 0.4) s.o2Low = false;
      if (s.o2 <= 0) { s.o2 = 0; die('oxygen'); return; }
    }

    // Wind gusts push you one column (Death Zone & K2 ridges). Crampons, grip twist, wind_sail, cold buffer, active anchor, or standing leeward of a boulder shields you!
    const mods = getModifiers();
    if (lane.type === 'wind' && s.hop < 0 && !isHeld(curLane) && !(s.crampons > 0) && !mods.blocksWind && !(s.coldBuf > 0)) {
      const w = windState(lane, s.t);
      const gustId = Math.floor((s.t + lane.phase) / lane.period);
      if (w.blowing && s.windGust.get(curLane) !== gustId) {
        s.windGust.set(curLane, gustId);
        const curX = Math.round(s.x);
        if (s.anchor > 0) {
          s.anchorUsed = true;
          emit('wind_shelter', { lane: curLane, x: curX, anchored: true });
        } else if (mods.windSail) {
          // Wind-Sail Parka: gusts never kill you and smoothly boost 1 tile forward if unobstructed
          const fwdLn = curLane + 1;
          const fwdObj = fwdLn <= (world.summitTop ?? summitLane) ? laneObj(fwdLn) : null;
          const canBoost = !!fwdObj && !isPlatformLane(fwdObj.type) && !isObstacleBlocking(fwdObj, fwdLn, curX, s) && !s.collapsed.has(`${fwdLn},${curX}`);
          if (canBoost) {
            s.fromX = s.x; s.fromLane = s.lane; s.toX = curX; s.toLane = fwdLn; s.hop = 0; s.facing = 'up';
            emit('wind_shelter', { lane: curLane, x: curX, sail: true, boosted: true });
          } else {
            emit('wind_shelter', { lane: curLane, x: curX, sail: true, boosted: false });
          }
        } else if (!lane.exposedWind && isObstacleBlocking(lane, curLane, curX - w.dir, s)) {
          emit('wind_shelter', { lane: curLane, x: curX });
        } else if (lane.exposedWind) {
          // Hard gate: exposed gale ridge throws unanchored climbers off unless holding E/Shift (or crampons/wind_sail)
          die('wind');
        } else {
          const nx = curX + w.dir;
          if (Math.abs(nx) > COLS) die('wind');
          else if (!isObstacleBlocking(lane, curLane, nx, s)) { s.fromX = s.x; s.fromLane = s.lane; s.toX = nx; s.toLane = s.lane; s.hop = 0; emit('gust', { dir: w.dir }); }
        }
      }
    }

    // The lammergeier: too idle, or retreated too far (paused on K2 practice/refuge tiles)
    const curIdlePaused = isPracticeOrRefugeLane(laneObj(s.lane));
    if (s.started && ((!curIdlePaused && s.idle > IDLE_VULTURE - 1.6) || s.lane < s.maxLane - BACK_LIMIT + 1) && !s.vultureWarned) { s.vultureWarned = true; emit('vulture_warn'); }
    if ((curIdlePaused || s.idle < IDLE_VULTURE - 1.6) && s.lane >= s.maxLane - BACK_LIMIT + 1) s.vultureWarned = false;
    if (s.started && !s.summited && ((!curIdlePaused && s.idle > IDLE_VULTURE) || s.lane < s.maxLane - BACK_LIMIT)) die('vulture');
    if (s.alive && world.mountain === 'k2') getActionPrompt(s.t);
  }

  function drain() { const e = s.events; s.events = []; return e; }
  return {
    state: s, laneT, input, setAnchor, triggerAction: setAnchor,
    setPartner, setStarterKit, getModifiers, getActionPrompt,
    plantSummitFlag, startOnSummit, finishSummit, chooseCampCard, step, drain,
  };
}
