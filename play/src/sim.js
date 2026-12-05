// Player simulation: grid hops, riding ladders/floes, hazards, pickups, vulture, gate,
// plus K2 2-verb Ice-Axe (Brace / Leap), zone-wide wind-shove physics, chasm/hole leaping,
// starter kits, Alpine Flow, and summit finales.
// Pure logic (no three.js). Emits events for the renderer and audio.
import {
  COLS, GATE_LANE, SUMMIT_LANE, K2_SUNRISE_FROM,
  hazardAt, nearMissAt, platformAt, platformSpan, moverX, windState, chuteState, seracState,
  isPlatformLane, isSlideLane, isDeadlyType, isChasmLane, isHoleAt, isBridgeAt,
  chasmHazardAt, zoneWindAt, findSafeShortcutTarget, altitudeAt,
  CHASE_LEN, O2_FROM, O2_BOTTLE, o2TankSeconds, weatherAt, WRAP,
} from './world.js';
import { MAX_TWISTS, CARD_BY_ID, rollCampCards } from './campcards.js';
import {
  deriveModifiers,
  resolveContextualAction,
  isPracticeOrRefugeLane,
  scanCrossedLanes,
  isObstacleBlocking,
  gustDriftOffset,
  findHookPlatform,
} from './k2actions.js';

export const LAND_TOL = 0.42; // landing on a moving ladder/floe is forgiving: you get pulled onto it

export const HOP_TIME = 0.135;           // seconds per hop (snappy)
export const LEAP_TIME = 0.21;           // seconds for athletic 2-tile chasm/hole leap arc
export const VAULT_TIME = LEAP_TIME;     // compatibility alias imported by main.js
export const HOOK_TIME = 0.17;           // compatibility constant
export const BRIDGE_CRUMBLE_TIME = 0.65; // seconds a snow bridge across a chasm holds before collapsing
export const SHOVE_STEP_TIME = 0.17;     // human-reactable sideways wind shove per tile (~250ms reflex window)
export const LEAP_CD = 1.6;              // gap-leap cooldown (separate from brace so leaping never locks out brace)
export const BRACE_CD = 0.55;            // short brace cooldown (0 on Perfect Brace or unused tap)
export const IDLE_VULTURE = 8.0;         // seconds without moving before the lammergeier comes
export const BACK_LIMIT = 5;             // lanes you may retreat below your best before it comes
export const SHIELD_INVULN = 1.2;
export const ROPE_MAX = 3;               // Sherpa ropes you can carry at once: each one saves you from one fall or hit
export const TEA_MAX = ROPE_MAX;         // old name (tea merged into the rope)
export const SLIDE_TIME = 0.052;         // seconds per cell sliding on glassy ice (crisp, responsive)
export const CRAMPON_ROWS = 30;          // crampons last this many new rows
export const ROPE_INVULN = 1.5;
export const CRUMBLE_TIME = 0.90;        // seconds a fragile snow cornice holds before collapsing
export const ANCHOR_MAX = 2.2;           // seconds you can hold active ice-axe brace (outlasts 1.5s gusts)
export const ANCHOR_CD = LEAP_CD;        // compatibility alias for HUD/main.js progress scaling
export const TOUCH_REVIVE_WINDOW = 5.0;  // seconds a fallen K2 climber floats as spirit toward nearby partner
export const TOUCH_REVIVE_RANGE = 5;     // max lane gap for nearby 5 s touch-revive on K2
const PARTNER_NEAR_RANGE = 4;
const PARTNER_RECHARGE_MULT = 1.4;
// «Живой заслон»: a braced partner standing upwind on your row (0–2 tiles) breaks a gust like a rock does
export const WINDBREAK_REACH = 2.4;
const SPIRIT_DRIFT_SPEED = 2.2;
const TOUCH_REVIVE_DIST = 1.25;
const SHARED_CAMP_RANGE = 3;
// avalanche: rumbles for CHASE_WARN s, then rolls up from CHASE_START lanes behind at CHASE_SPEED lanes/s
export const GUIDE_ROWS = 10, GUIDE_PACE = 1.4; // Lantern Sherpa: rows he holds, max seconds he waits per row
export const CHASE_WARN = 1.15, CHASE_START = 3.0, CHASE_SPEED = 1.55;
const DZ_CHASE_SPEED = CHASE_SPEED * 0.6; // Everest Death Zone avalanches roll 40% slower
const FALLS = new Set(['crevasse', 'stream', 'swept', 'wind', 'wind_hole', 'crumble', 'chasm', 'hole', 'chasm_shard']); // what rope / piton catches

export function createSim(world, opts = {}) {
  const summitLane = world.summitLane ?? SUMMIT_LANE;
  const o2From = world.o2From ?? O2_FROM;
  const altOf = (n) => (world.altitudeAt ? world.altitudeAt(n) : altitudeAt(n));
  const o2Sec = (n) => (world.o2TankSeconds ? world.o2TankSeconds(n) : o2TankSeconds(n));
  const s = {
    t: 0, x: 0, lane: 0, fromX: 0, fromLane: 0, toX: 0, toLane: 0, hop: -1, facing: 'up',
    riding: null, rideOffset: 0, alive: true, cause: null, maxLane: 0, tokens: 0, litter: 0,
    invuln: 0, idle: 0, queue: null, events: [], windGust: new Map(), vultureWarned: false,
    started: false, collected: new Set(), deathT: 0, summited: false,
    sliding: false, crampons: 0, rope: 0, ropeBorrowed: 0, partnerRope: 0, axe: 0, o2: 1, o2Low: false, o2Pause: 0, o2PausedNow: false, coldBuf: 0,
    anchor: 0, anchorCd: 0, leapCd: 0, braceCd: 0, anchorHeld: false, anchorAction: null, anchorUsed: false, // active K2 ice-axe brace/leap
    braceStartedAt: -99, braceRefunded: false, perfectBraces: 0, cleanLeaps: 0, lastBraceRewardLane: -99, lastLeapRewardLane: -99,
    leaping: false, leapQueued: false, leapDir: 'up', leapGapLane: null, leapGapX: null, leapDeflected: false, leapPoise: 0,
    vaulting: false, hooking: false, // view.js compatibility flags (`vaulting` mirrors `leaping`)
    zoneWind: null, windSheltered: false, windShove: null, shoving: false, windGustId: -1, windWarnId: -1, gustRewardedId: -1, gustShovedId: -1,
    alpineFlow: false, flowStreak: 0, flowTimer: 0, flowEvents: 0, // skill-charged Alpine Flow momentum (×2 flags on K2)
    brokenCrates: new Set(), crateHits: new Map(), // compatibility fields
    clearedShelves: new Set(), clearedTiles: new Set(), // snow-shelf clears & leap_surge reinforced tiles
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
    twists: [],           // K2 active campfire twists (capped at MAX_TWISTS = 4)
    starterKit: opts.starterKit ?? null, // Base Camp starter kit (own slot outside MAX_TWISTS)
    modifiers: null,      // cached derived modifiers from twists + starterKit + alpineFlow
    actionPrompt: null,   // resolved contextual [E / Shift] prompt (updated via k2actions)
    campCardsDone: new Set(),
    pendingCamp: null,    // { band, lane, name, key, cards } while K2 campfire modal is open
    riskyFlags: 0,        // counter for lucky_thermos twist
    squallT: 0,           // brief snow squall timer after bold_shortcut
    giftsClaimed: new Set(),
    partner: null,        // live co-op partner snapshot from live.js (null in solo/offline)
    partnerNear: false,   // true when connected, non-stale partner is within 4 lanes
    windByPartner: false, // gust cover comes from a braced partner («Живой заслон»), not a rock
    windbreakGivenId: -1, windbreaks: 0, // gusts I broke for my partner this run
    ridgesSeen: new Set(), ridgeZone: null, // «Гребни связки» (co-op only wind ridges)
    forksEntered: new Set(), // fork gates already crossed this run (perk granted once)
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
  function startGuide() {
    let startLn = s.lane + 1;
    if (world.mountain === 'k2') {
      while (startLn < summitLane - 2 && laneObj(startLn)?.biome === 'k2_camp') startLn++;
    }
    s.guide = { lane: startLn, end: startLn + GUIDE_ROWS - 1, wait: 0 };
    s.guideDone = true;
    emit('guide', { rows: GUIDE_ROWS });
  }
  const laneObj = (n) => world.getLane(n);

  // Cached derived modifiers (zero-alloc scalar comparison on hot path; recomputes only on change)
  let cTLen = -1, cT0 = null, cT1 = null, cT2 = null, cT3 = null, cKit = null, cFlow = false;
  const getModifiers = () => {
    const tw = s.twists;
    const len = tw.length;
    const t0 = len > 0 ? tw[0] : null;
    const t1 = len > 1 ? tw[1] : null;
    const t2 = len > 2 ? tw[2] : null;
    const t3 = len > 3 ? tw[3] : null;
    const kit = typeof s.starterKit === 'string' ? s.starterKit : (s.starterKit?.id ?? null);
    const fl = !!s.alpineFlow;
    if (!s.modifiers || len !== cTLen || t0 !== cT0 || t1 !== cT1 || t2 !== cT2 || t3 !== cT3 || kit !== cKit || fl !== cFlow) {
      cTLen = len; cT0 = t0; cT1 = t1; cT2 = t2; cT3 = t3; cKit = kit; cFlow = fl;
      s.modifiers = deriveModifiers(s);
    }
    return s.modifiers;
  };
  const getActionPrompt = (t = s.t) => {
    const ltFn = t === s.t ? laneT : (n) => laneT(n, t);
    s.actionPrompt = resolveContextualAction(world, s, t, ltFn, getModifiers());
    s.anchorCd = s.actionPrompt?.kind === 'leap' ? s.leapCd : s.braceCd;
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
    void kitId;
    // All 3 K2 starter kits derive their permanent run-long abilities cleanly via deriveModifiers:
    // - kit_leaper: faster leap CD, smart curve-leap, brief landing poise, +1 clean leap flag
    // - kit_crampons: permanent no-slide on ice, heavy wind poise (max 1-tile shove), generous Perfect Brace (+2 flags)
    // - kit_belay: recharging segment Auto-Belay Piton + Bright Lantern (softer whiteouts & brighter chute telegraphs)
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
    addRope();
    emit('shared_campfire', { lane: ln, campKey, partnerName: p.name || '' });
    return true;
  }
  // partner (live snapshot) braced on my row, upwind of me by 0..WINDBREAK_REACH tiles
  function partnerWindbreak(zw) {
    const p = s.partner;
    if (!zw || zw.phase !== 'gust' || !p?.connected || p.stale || p.spirit || !p.brace || p.resting) return false;
    if ((p.laneInt ?? Math.round(p.lane ?? 0)) !== Math.round(s.lane) || (p.hopU ?? 1) < 1) return false;
    const k = (s.x - (p.x ?? 0)) * zw.dir; // > 0 when the partner stands on the side the wind comes from
    return k >= -0.3 && k <= WINDBREAK_REACH + (zw.coop ? 1 : 0);
  }
  // I am braced and the (unbraced) partner stands in my lee on the same row
  function partnerInMyLee(zw) {
    const p = s.partner;
    if (!zw || !p?.connected || p.stale || p.spirit || p.brace || p.resting) return false;
    if ((p.laneInt ?? Math.round(p.lane ?? 0)) !== Math.round(s.lane)) return false;
    const k = ((p.x ?? 0) - s.x) * zw.dir;
    return k >= -0.3 && k <= WINDBREAK_REACH + (zw.coop ? 1 : 0);
  }
  // «Гребень связки» (co-op only): announce on entry; a cache opens once both climbers are past the ridge
  function stepCoopRidge(zw) {
    if (zw?.coop && !s.ridgesSeen.has(zw.zoneFrom)) {
      s.ridgesSeen.add(zw.zoneFrom);
      s.ridgeZone = { from: zw.zoneFrom, to: zw.zoneTo };
      emit('ridge_enter', { from: zw.zoneFrom, to: zw.zoneTo });
    }
    const rz = s.ridgeZone;
    if (!rz || Math.round(s.lane) <= rz.to) return;
    if (Math.round(s.lane) > rz.to + 30) { s.ridgeZone = null; return; } // partner never made it across
    const p = s.partner;
    if (!p?.connected || p.stale || p.spirit) return;
    if ((p.laneInt ?? Math.round(p.lane ?? 0)) <= rz.to) return; // wait for the partner to cross too
    s.ridgeZone = null;
    addRope();
    s.tokens += 3;
    emit('ridge_cache', { from: rz.from, lane: s.lane, x: s.x, partnerName: p.name || '' });
  }
  // «Вместе» shared life: the partner fell or dropped out, so this climber goes down too (no saves, no spirit)
  function forceDie(cause) {
    if (!s.alive) return false;
    s.reviveSpirit = null; s.windShove = null; s.pendingCamp = null;
    die(cause, { skipSpirit: true });
    return true;
  }
  let borrowTimes = []; // sim times of shared-rope borrows (see partnerRopes)
  function setPartner(partner) {
    s.partner = partner || null;
    s.partnerRope = partnerRopes();
    updatePartnerNear();
    checkSharedCampfire();
    return s.partner;
  }
  if (s.starterKit) applyStarterKitGear(s.starterKit);
  getModifiers();
  getActionPrompt(0);

  function addFlowCharge(reason) {
    if (world.mountain !== 'k2' || !s.alive || s.summited) return;
    const mods = getModifiers();
    s.flowStreak++;
    s.flowEvents++;
    s.flowTimer = mods.flowGraceSec;
    if (!s.alpineFlow && s.flowStreak >= mods.flowThreshold) {
      s.alpineFlow = true;
      getModifiers();
      emit('alpine_flow_on', { streak: s.flowStreak, reason });
    }
  }

  function gainDeathZoneO2(reason) {
    if (world.mountain !== 'k2' || !s.alive || s.summited || s.lane < o2From || s.lane >= summitLane) return;
    const mods = getModifiers();
    const gain = mods.o2SkillGain ?? 0.08;
    if (gain <= 0) return;
    s.o2 = Math.min(1, s.o2 + gain);
    if (s.o2 >= 0.28) s.o2Low = false;
    s.o2Pause = Math.max(s.o2Pause, mods.alpineLungs ? 1.8 : 0.65);
    emit('o2_breath', { amount: gain, reason, lane: s.lane, x: Math.round(s.x) });
  }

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

  function endAnchor(cancelled = false) {
    const used = s.anchorUsed;
    const refunded = s.braceRefunded;
    s.anchor = 0;
    if (cancelled) s.anchorHeld = false;
    s.anchorAction = null;
    s.anchorUsed = false;
    s.braceRefunded = false;
    if (refunded) {
      s.braceCd = 0;
    } else if (used) {
      if (s.braceCd <= 0) s.braceCd = +(BRACE_CD * getModifiers().axeCooldownScale).toFixed(3);
    } else {
      s.braceCd = 0;
    }
    emit('anchor_off', cancelled ? { cancelled: true, used } : { used });
  }

  function isTileFragile(lane, ln, col) {
    if (!lane?.fragile?.has?.(col)) return false;
    if (s.clearedShelves.has(ln) || s.clearedTiles.has(`${ln}:${col}`)) return false;
    return true;
  }

  function isSolidSafeCell(ln, col) {
    if (ln < 0 || Math.abs(col) > COLS) return false;
    const L = laneObj(ln);
    if (!L) return false;
    if (isChasmLane(L.type)) return isBridgeAt(L, col) && !s.collapsed.has(`${ln},${col}`);
    return !isObstacleBlocking(L, ln, col, s) && !isHoleAt(L, col) && !s.collapsed.has(`${ln},${col}`);
  }

  function input(dir) {
    if (!s.alive || s.pendingCamp || s.reviveSpirit?.active) return;
    if (s.summitWait) {
      if (world.mountain !== 'k2') plantSummitFlag();
      return;
    }
    s.started = true;
    if (s.anchor > 0) {
      endAnchor(true);
    }
    if (s.hop >= 0 || s.windShove) { s.queue = dir; return; } // buffer one input during a hop or wind shove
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
    s.leaping = false; s.vaulting = false; s.hooking = false; s.shoving = false; s.windShove = null;
    emit('death', { cause: 'summit', lane: s.lane, x: s.x, alt: altOf(s.maxLane) });
    return true;
  }

  // K2 2-verb context-sensitive Ice-Axe (Shift/E or touch button):
  // Instant keydown dispatch: Emergency Wind-Shove Arrest -> Glassy Ice Brake -> Gap Leap -> Brace / Anchor.
  function setAnchor(held) {
    if (!s.alive || s.pendingCamp || s.reviveSpirit?.active || world.mountain !== 'k2') return;
    s.anchorHeld = !!held;
    const mods = getModifiers();
    if (held) {
      s.started = true;
      s.axeSeen = true;

      // 1. Emergency Wind-Shove Arrest: stops remaining wind shove & snaps safely to last solid tile (never into a hole/cliff!)
      if ((s.windShove || s.shoving) && s.braceCd <= 0) {
        s.windShove = null;
        if (s.shoving && s.hop >= 0) {
          const toCol = Math.round(s.toX);
          const fromCol = Math.max(-COLS, Math.min(COLS, Math.round(s.fromX)));
          const safeCol = isSolidSafeCell(s.toLane, toCol) ? toCol : fromCol;
          s.lane = s.toLane;
          s.x = safeCol;
          s.hop = -1;
          s.shoving = false;
          s.queue = null;
        }
        const rx = Math.max(-COLS, Math.min(COLS, Math.round(s.x)));
        s.x = rx;
        s.anchor = 0.65;
        s.anchorAction = 'brace';
        s.anchorUsed = true;
        s.braceRefunded = false;
        s.braceStartedAt = s.t;
        s.idle = 0;
        s.braceCd = +(BRACE_CD * mods.axeCooldownScale).toFixed(3);
        emit('shove_arrest', { lane: s.lane, x: rx });
        getActionPrompt(s.t);
        return;
      }

      // 2. Glassy Ice Brake: arrest slide cleanly onto solid tile (never snaps forward into a hole!)
      if (s.sliding && s.anchor <= 0 && s.braceCd <= 0) {
        const toLane = s.toLane;
        const toCol = Math.round(s.toX);
        const fromLane = s.fromLane;
        const fromCol = Math.max(-COLS, Math.min(COLS, Math.round(s.fromX)));
        const snapToTarget = isSolidSafeCell(toLane, toCol);
        s.sliding = false;
        s.hop = -1;
        s.lane = snapToTarget ? toLane : fromLane;
        s.x = snapToTarget ? toCol : fromCol;
        s.queue = null;
        const rx = Math.round(s.x);
        const [dl, dx] = s.facing === 'up' ? [1, 0] : s.facing === 'down' ? [-1, 0] : s.facing === 'left' ? [0, -1] : [0, 1];
        const nl = s.lane + dl;
        const nx = rx + dx;
        let clutch = !snapToTarget;
        if (!clutch) {
          if (Math.abs(nx) > COLS || nl < 0) {
            clutch = true;
          } else {
            const nextL = laneObj(nl);
            if (
              !nextL
              || isHoleAt(nextL, nx)
              || (isChasmLane(nextL.type) && !isBridgeAt(nextL, nx))
              || s.collapsed.has(`${nl},${nx}`)
              || isDeadlyType(nextL.type)
              || !!hazardAt(nextL, nx, laneT(nl))
            ) {
              clutch = true;
            }
          }
        }
        s.anchor = 0.45;
        s.anchorAction = 'brace';
        s.anchorUsed = true;
        s.braceRefunded = false;
        s.braceStartedAt = s.t;
        s.idle = 0;
        s.braceCd = +(BRACE_CD * mods.axeCooldownScale).toFixed(3);
        emit('ice_brake', { lane: s.lane, x: rx, clutch });
        if (clutch) addFlowCharge('ice_brake');
        getActionPrompt(s.t);
        return;
      }

      if (s.anchor <= 0) {
        // Mid-hop Leap buffer: pressing E / Shift near the end of a normal hop buffers Leap for landing instead of misfiring Brace!
        if (s.hop >= 0 && !s.sliding && !s.shoving && !s.leaping) {
          s.leapQueued = true;
          return;
        }
        const action = getActionPrompt(s.t);

        // 3. Gap Leap: athletic 2-tile jump ONLY across open holes, chasms, active chutes, or sweeping seracs (uses its own leapCd!)
        if (action.kind === 'leap' && s.hop < 0 && s.leapCd <= 0) {
          const dir = action.dir || 'up';
          const destLane = action.targetLane;
          const origX = action.targetX;
          let destX = origX;
          let deflected = false;

          // Wind-Shear Deflection: leaping while UNSHELTERED during an active Wind Zone gust deflects destX downwind
          const zw = s.zoneWind || zoneWindAt(world, s.lane, s.t);
          if (
            zw?.phase === 'gust'
            && !s.windSheltered
            && !mods.windSail
            && !isPracticeOrRefugeLane(laneObj(s.lane))
          ) {
            const defDist = (mods.heavyWindPoise || s.crampons > 0) ? 1 : 2;
            destX += zw.dir * defDist;
            deflected = true;
            if (Math.abs(destX) > COLS) {
              destX = Math.sign(destX) * (COLS + 0.6);
            } else {
              const destL = laneObj(destLane);
              if (isObstacleBlocking(destL, destLane, Math.round(destX), s)) {
                const backX = Math.round(destX) - zw.dir;
                if (Math.abs(backX) <= COLS && !isObstacleBlocking(destL, destLane, backX, s)) {
                  destX = backX;
                }
              }
            }
          }

          s.fromX = s.x;
          s.fromLane = s.lane;
          s.toX = destX;
          s.toLane = destLane;
          s.hop = 0;
          s.riding = null;
          s.sliding = false;
          s.shoving = false;
          s.leaping = true;
          s.vaulting = true;
          s.hooking = false;
          s.leapDir = dir;
          s.leapGapLane = action.gapLane ?? null;
          s.leapGapX = action.gapX ?? null;
          s.leapDeflected = deflected;
          s.facing = dir;
          s.idle = 0;
          s.queue = null;
          s.anchorAction = 'leap';
          s.leapCd = +(LEAP_CD * mods.axeCooldownScale).toFixed(3);
          emit('gap_leap', {
            fromLane: s.fromLane,
            toLane: destLane,
            fromX: s.fromX,
            toX: destX,
            curved: !!action.curved,
            deflected,
          });
          getActionPrompt(s.t);
          return;
        }

        // 4. Brace / Anchor (uses separate braceCd so leaping NEVER locks you out of bracing!)
        if (s.braceCd <= 0) {
          s.anchor = ANCHOR_MAX + mods.anchorDurationBonus;
          s.anchorAction = action.kind || 'brace';
          s.anchorUsed = false;
          s.braceRefunded = false;
          s.braceStartedAt = s.t;
          const curL = laneObj(s.lane);
          emit('anchor_on', { lane: s.lane, x: s.x, action: s.anchorAction, onPlatform: isPlatformLane(curL.type) });
          emit('brace_on', { lane: s.lane, x: s.x, action: s.anchorAction });
        }
      }
    } else if (!held && s.anchor > 0) {
      endAnchor(false);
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
      emit('bump', { dir, prop: target.obstacles.get(tx) });
      return;
    }
    s.fromX = s.x; s.fromLane = s.lane; s.toX = tx; s.toLane = tl; s.hop = 0;
    s.riding = null; s.sliding = false; s.leaping = false; s.vaulting = false; s.hooking = false; s.shoving = false;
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
    const wasLeaping = s.leaping;
    const wasDeflected = s.leapDeflected;
    const wasShoving = s.shoving;
    const wasHooking = s.hooking;
    const fromLane = s.fromLane;
    if (s.toLane > s.fromLane + 1) {
      const scan = scanCrossedLanes(world, s.fromLane, s.toLane);
      if (scan.clamped) {
        s.toLane = scan.landLane;
        const clampedLane = laneObj(s.toLane);
        if (!isPlatformLane(clampedLane.type)) {
          const rx = Math.max(-COLS, Math.min(COLS, Math.round(s.toX)));
          if (isObstacleBlocking(clampedLane, s.toLane, rx, s) || s.collapsed.has(`${s.toLane},${rx}`) || isHoleAt(clampedLane, rx)) {
            for (let d = 1; d <= COLS * 2; d++) {
              let freeCol = null;
              for (const cand of [rx - d, rx + d]) {
                if (
                  Math.abs(cand) <= COLS
                  && !isObstacleBlocking(clampedLane, s.toLane, cand, s)
                  && !s.collapsed.has(`${s.toLane},${cand}`)
                  && !isHoleAt(clampedLane, cand)
                ) {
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
    s.hop = -1; s.x = s.toX; s.lane = s.toLane;
    s.sliding = false; s.leaping = false; s.vaulting = false; s.hooking = false; s.shoving = false;
    s.leapDeflected = false; s.leapGapLane = null; s.leapGapX = null;

    if (world.mountain === 'k2' && Math.abs(s.x) > COLS + 0.35) return die('wind');

    const lane = laneObj(s.lane);
    const rx = Math.round(s.x);
    const tileKey = `${s.lane},${rx}`;
    const mods = getModifiers();

    // K2 platformless chasm landing check (snow bridges crack and collapse in BRIDGE_CRUMBLE_TIME)
    if (isChasmLane(lane.type)) {
      if (isBridgeAt(lane, rx) && !s.collapsed.has(tileKey)) {
        if (mods.leapSurge && wasLeaping && !wasDeflected) {
          s.clearedTiles.add(`${s.lane}:${rx}`);
          s.crumble.delete(tileKey);
        } else if (!s.crumble.has(tileKey)) {
          s.crumble.set(tileKey, Math.max(0, CRUMBLE_TIME - BRIDGE_CRUMBLE_TIME));
          emit('crumble_warn', { lane: s.lane, x: rx, bridge: true });
        }
      } else {
        return die('chasm');
      }
    }

    if (s.collapsed.has(tileKey)) return die(wasShoving ? 'wind_hole' : 'crumble');
    if (isHoleAt(lane, rx)) return die(wasShoving ? 'wind_hole' : 'hole');

    // Clean Leap rewards (K2 only): Leaper/Leap Surge landing poise + reinforce;
    // bonus flags, Alpine Flow charge & Death Zone O2 recovery require forward progress (no sideways hole farming!)
    if (wasLeaping && !wasDeflected && world.mountain === 'k2') {
      if (mods.leapPoiseSec > 0) {
        s.leapPoise = Math.max(s.leapPoise, mods.leapPoiseSec);
      }
      if (mods.leapSurge) {
        s.clearedTiles.add(`${s.lane}:${rx}`);
        s.crumble.delete(tileKey);
      }
      const leapProgressed = s.lane > s.lastLeapRewardLane;
      let bonus = 0;
      if (leapProgressed) {
        s.lastLeapRewardLane = s.lane;
        s.cleanLeaps++;
        bonus = mods.leapFlagBonus * (s.alpineFlow ? 2 : 1);
        if (bonus > 0) s.tokens += bonus;
        addFlowCharge('clean_leap');
        if (mods.leapSurgeFlowBonus > 0) {
          addFlowCharge('leap_surge');
          s.flowTimer = Math.max(s.flowTimer, mods.flowGraceSec + 2.5);
        }
        gainDeathZoneO2('clean_leap');
      }
      emit('clean_leap', { lane: s.lane, x: rx, bonus, progressed: leapProgressed });
    }

    if (isTileFragile(lane, s.lane, rx) && !s.crumble.has(tileKey)) {
      s.crumble.set(tileKey, 0);
      emit('crumble_warn', { lane: s.lane, x: rx });
    }

    if (isPlatformLane(lane.type)) {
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
    } else if (!isChasmLane(lane.type) && !isHoleAt(lane, rx) && !isTileFragile(lane, s.lane, rx) && !s.collapsed.has(tileKey)) {
      // Track last solid safe tile for Piton Tether rescue
      s.lastSafeLane = s.lane;
      s.lastSafeX = rx;
    }

    // Retreating on K2 resets Alpine Flow
    if (world.mountain === 'k2' && s.started && !s.summited && s.lane < fromLane) {
      resetFlow();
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

      // K2 live route fork: crossing above a fork lane locks in left or right branch dynamically + grants its entry perk!
      if (world.forks?.length) {
        for (const fk of world.forks) {
          if (s.lane === fk.lane + 1 && !s.forksEntered.has(fk.idx)) {
            // «Вместе»: the partner may already have picked this route for the team — then you follow it
            const followed = !!fk.chosen;
            const side = followed ? fk.chosen : (s.x < 0 ? 'left' : 'right');
            const branch = followed ? fk[side] : world.chooseFork?.(fk.idx, side);
            s.forksEntered.add(fk.idx);
            if (branch) {
              if (branch.entryPerk === 'tea') {
                addRope();
              } else if (branch.entryPerk === 'rope_flow' || branch.entryPerk === 'axe_rope') {
                addRope(); s.leapCd = 0; s.braceCd = 0; s.anchorCd = 0;
                const m2 = getModifiers();
                s.flowStreak = Math.max(s.flowStreak, m2.flowThreshold);
                s.flowTimer = Math.max(s.flowTimer, m2.flowGraceSec + 3);
                if (!s.alpineFlow) { s.alpineFlow = true; getModifiers(); emit('alpine_flow_on', { streak: s.flowStreak, reason: 'fork' }); }
              } else if (branch.entryPerk === 'flow') {
                const m2 = getModifiers();
                s.flowStreak = Math.max(s.flowStreak, m2.flowThreshold);
                s.flowTimer = Math.max(s.flowTimer, m2.flowGraceSec + 4);
                if (!s.alpineFlow) { s.alpineFlow = true; getModifiers(); emit('alpine_flow_on', { streak: s.flowStreak, reason: 'fork' }); }
              } else if (branch.entryPerk === 'o2') {
                s.o2 = 1; s.o2Low = false; s.o2Pause = Math.max(s.o2Pause, 3.0);
              }
              emit('fork_choice', { fork: fk.idx, side, branch, followed });
            }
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
        const avBonus = (world.mountain === 'k2' && s.alpineFlow) ? 10 : 5;
        s.chase.phase = 'done'; s.chase.t0 = s.t; s.chasesDone.add(s.chase.start); s.tokens += avBonus;
        emit('avalanche_end', { bonus: avBonus });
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
      if (g.kind === 'tea' || g.kind === 'rope') addRope();
      emit('partner_gift', { ...g, lane: s.lane, x: rx });
    }
    const key = `${s.lane},${s.x}`;
    const pk = lane.pickups.get(s.x);
    if (pk && !s.collected.has(key)) {
      s.collected.add(key);
      const flowMul = (world.mountain === 'k2' && s.alpineFlow) ? 2 : 1;
      const wxBonus = s.weather?.phase === 'clear' ? 2 : 1;
      const forkBonus = world.flagBonusAt ? world.flagBonusAt(s.lane) : 1;
      const risky = isDeadlyType(lane.type);
      const huntBonus = risky ? mods.riskyFlagMultiplier : 1;
      let bonus = pk === 'token_flag' ? Math.max(wxBonus, forkBonus, huntBonus) * flowMul : 1;
      let converted = false;
      if (pk === 'token_flag') {
        s.tokens += bonus;
        if (risky && mods.riskyFlagsBrewTea) {
          s.riskyFlags++;
          if (s.riskyFlags % 5 === 0) {
            addRope();
            emit('thermos_brew', { lane: s.lane, x: s.x, count: s.riskyFlags });
          }
        }
      }
      if (pk === 'tea_thermos') addRope();
      if (pk === 'litter') {
        s.litter++;
        s.tokens += 1 * flowMul; // +1 flag (×2 in K2 Alpine Flow) for every piece of litter picked up
        if (s.litter % 3 === 0) {
          const streakBonus = 5 * flowMul;
          s.tokens += streakBonus; // +5 flag streak bonus every 3 pieces in a run
          let buff = 'warmth';
          if (s.lane >= o2From && !s.summited) {
            s.o2 = Math.min(1, s.o2 + 0.22);
            if (s.o2 >= 0.28) s.o2Low = false;
            buff = 'o2';
          } else if (world.mountain === 'k2') {
            addFlowCharge('litter_streak');
            s.leapCd = 0; s.braceCd = 0; s.anchorCd = 0;
            buff = 'flow';
          } else {
            s.coldBuf = Math.max(s.coldBuf, 12);
          }
          emit('litter_streak', { count: s.litter, bonus: streakBonus, buff, lane: s.lane, x: s.x });
        }
      }
      if (pk === 'o2_bottle') { s.o2 = Math.min(1, s.o2 + O2_BOTTLE); if (s.o2 >= 0.28) s.o2Low = false; }
      if (pk === 'crampons') {
        if (world.mountain === 'k2' && mods.blocksSlide) {
          bonus = 3 * flowMul;
          converted = true;
          s.tokens += bonus;
          addFlowCharge('crampon_bonus');
        } else {
          s.crampons = CRAMPON_ROWS;
        }
      }
      if (pk === 'sherpa_rope') addRope();
      if (pk === 'ice_axe_pickup') { s.axe = 1; s.leapCd = 0; s.braceCd = 0; s.anchorCd = 0; }
      emit('pickup', converted ? { kind: pk, lane: s.lane, x: s.x, bonus, converted: true } : { kind: pk, lane: s.lane, x: s.x, bonus });
    }
    // Everest Starlight Stepping Stones: chime + 2.8 s O2 pause on glowing Death Zone tiles
    const starKey = `${s.lane},${rx}`;
    if (lane.starlight?.has(rx) && !s.starlightUsed.has(starKey)) {
      s.starlightUsed.add(starKey);
      s.o2Pause = Math.max(s.o2Pause, 2.8);
      emit('starlight', { lane: s.lane, x: rx, idx: s.starlightCount++ });
    }
    // Close call ("Близко!"): reward bold forward timing once per lane (prevents sideways farming)
    if (s.started && s.alive && s.facing === 'up' && s.nearMissCd <= 0 && !wasSliding && !wasShoving && !s.nearMissLanes.has(s.lane)) {
      const lt = laneT(s.lane);
      const drift = lane.gustDrift ? gustDriftOffset(lane, lt) : 0;
      const nm = isHeld(s.lane) ? null : nearMissAt(lane, s.x - drift, lt);
      if (nm) {
        s.nearMissLanes.add(s.lane);
        s.nearMissCd = 1.05;
        s.nearMisses++;
        const nmBonus = (world.mountain === 'k2' && s.alpineFlow) ? 2 : 1;
        s.tokens += nmBonus;
        if (world.mountain === 'k2') addFlowCharge('near_miss');
        emit('near_miss', { lane: s.lane, x: s.x, kind: nm, bonus: nmBonus });
      }
    }
    // Finish active wind shove cleanly if no remaining tiles; otherwise let step() drive remaining shove steps
    if (wasShoving && s.windShove) {
      if (s.windShove.remaining <= 0) {
        s.windShove = null;
      } else {
        updatePartnerNear();
        checkSharedCampfire();
        if (world.mountain === 'k2') getActionPrompt(s.t);
        return;
      }
    }
    // Let the player actively break out of a multi-cell ice slide with a new direction input so ice feels crisp, not sticky
    const steerOut = wasSliding && s.queue && s.queue !== s.facing;
    const next = (wasShoving || steerOut) ? null : nextSlide();
    if (next) {
      // keep sliding: a flat, fast "hop" to the next cell
      s.fromX = s.x; s.fromLane = s.lane; s.toLane = next[0]; s.toX = next[1]; s.hop = 0; s.sliding = true;
      if (!wasSliding) emit('slide', { lane: s.lane, x: s.x, dir: s.facing });
      return;
    }
    updatePartnerNear();
    checkSharedCampfire();
    emit('land', { lane: s.lane, x: s.x, ground: lane.ground, riding: !!s.riding, slid: wasSliding });
    if (world.mountain === 'k2') {
      const lp = getActionPrompt(s.t);
      if (s.leapQueued) {
        s.leapQueued = false;
        if (lp?.kind === 'leap' && s.leapCd <= 0) {
          s.queue = null;
          setAnchor(true);
          s.anchorHeld = false;
          return;
        }
      }
    }
    if (s.queue) { const q = s.queue; s.queue = null; startHop(q); }
  }

  // Piton Tether (K2 card & Belay starter kit): once per camp segment, pulls climber back to previous safe tile on fall
  function pitonRescue() {
    const fromLane = s.lane;
    const fromX = s.x;
    const minSafeLane = Math.max(0, s.maxLane - BACK_LIMIT + 1);
    const tryPlace = (k, col) => {
      if (k < minSafeLane) return false;
      const L = laneObj(k);
      if (isPlatformLane(L.type) || isChasmLane(L.type)) return false;
      if (Math.abs(col) > COLS || isObstacleBlocking(L, k, col, s) || isHoleAt(L, col) || s.collapsed.has(`${k},${col}`) || isTileFragile(L, k, col)) return false;
      s.pitonUsedInSeg = true;
      s.invuln = ROPE_INVULN;
      s.riding = null; s.hop = -1; s.sliding = false; s.leaping = false; s.vaulting = false; s.hooking = false;
      s.shoving = false; s.windShove = null; s.queue = null;
      emit('piton_save', { fromLane, fromX, lane: k, x: col });
      s.fromLane = fromLane; s.fromX = fromX;
      s.lane = k; s.x = col; s.toLane = k; s.toX = col; s.idle = 0;
      return true;
    };
    if (tryPlace(s.lastSafeLane, s.lastSafeX)) return true;
    const want = Math.max(-COLS, Math.min(COLS, Math.round(s.x)));
    const curL = laneObj(s.lane);
    const startOffset = (isPlatformLane(curL.type) || isChasmLane(curL.type)) ? 1 : 0;
    for (let k = s.lane - startOffset; k >= minSafeLane; k--) {
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        if (tryPlace(k, want + dx)) return true;
      }
    }
    return false;
  }

  // Sherpa rope: a fall is caught and she's pulled back onto the nearest solid ground behind
  function rescue() { // caller checked hasRope()
    const want = Math.max(-COLS, Math.min(COLS, Math.round(s.x)));
    const curL = laneObj(s.lane);
    const startOffset = (isPlatformLane(curL.type) || isChasmLane(curL.type)) ? 1 : 0;
    for (let k = s.lane - startOffset; k >= s.lane - 4; k--) {
      const L = laneObj(k);
      if (isPlatformLane(L.type) || isChasmLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8]) {
        const x = want + dx;
        if (Math.abs(x) > COLS || isObstacleBlocking(L, k, x, s) || isHoleAt(L, x) || s.collapsed.has(`${k},${x}`)) continue;
        const borrowed = spendRope(); s.invuln = ROPE_INVULN; s.riding = null; s.hop = -1; s.sliding = false;
        s.leaping = false; s.vaulting = false; s.hooking = false; s.shoving = false; s.windShove = null; s.queue = null;
        s.lane = k; s.x = x; s.idle = 0;
        emit('rope', { lane: k, x, left: teamRopes(), borrowed });
        return true;
      }
    }
    return false;
  }

  // Ice-axe self-arrest (K2): catches a crumbling cornice or wind fall, anchoring you to solid ground
  function axeArrest(cause) {
    const want = Math.max(-COLS, Math.min(COLS, Math.round(s.x)));
    for (let k = s.lane; k >= s.lane - 3; k--) {
      const L = laneObj(k);
      if (isPlatformLane(L.type) || isChasmLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const x = want + dx;
        if (Math.abs(x) > COLS || isObstacleBlocking(L, k, x, s) || isHoleAt(L, x) || s.collapsed.has(`${k},${x}`) || isTileFragile(L, k, x)) continue;
        s.axe = 0; s.invuln = ROPE_INVULN; s.riding = null; s.hop = -1; s.sliding = false;
        s.leaping = false; s.vaulting = false; s.hooking = false; s.shoving = false; s.windShove = null; s.queue = null;
        s.lane = k; s.x = x; s.idle = 0;
        emit('axe_save', { lane: k, x, cause });
        return true;
      }
    }
    return false;
  }

  // Sherpa ropes stack: each one saves you once (a fall pulls you back, a hit is absorbed), up to ROPE_MAX carried.
  // «Вместе»: the rope team shares one stack — the cap counts both climbers' ropes, and when you have none
  // left your partner's rope catches you (their count drops when they see it).
  function partnerRopes() {
    const p = s.partner;
    if (world.mountain !== 'k2' || !p?.connected || p.stale || !(p.rope > 0)) return 0;
    borrowTimes = borrowTimes.filter((t) => s.t - t < 3); // borrows the partner hasn't counted yet
    return Math.max(0, Math.min(ROPE_MAX, p.rope | 0) - borrowTimes.length);
  }
  function addRope() { s.rope = Math.max(s.rope || 0, Math.min(ROPE_MAX - partnerRopes(), (s.rope || 0) + 1)); }
  function teamRopes() { return (s.rope || 0) + partnerRopes(); }
  function hasRope() { return s.rope > 0 || partnerRopes() > 0; }
  // spend one rope: mine first, else the partner's; true when it was the partner's
  function spendRope() {
    if (s.rope > 0) { s.rope -= 1; return false; }
    s.ropeBorrowed++; borrowTimes.push(s.t);
    s.partnerRope = partnerRopes();
    return true;
  }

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
      if (isPlatformLane(L.type) || isChasmLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const col = want + dx;
        if (Math.abs(col) > COLS) continue;
        if (isObstacleBlocking(L, ln, col, s) || isHoleAt(L, col) || s.collapsed.has(`${ln},${col}`) || isTileFragile(L, ln, col)) continue;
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
      if (isPlatformLane(L.type) || isChasmLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const col = want + dx;
        if (Math.abs(col) > COLS || isObstacleBlocking(L, ln, col, s) || isHoleAt(L, col) || s.collapsed.has(`${ln},${col}`)) continue;
        return { lane: ln, x: col, onPlatform: false };
      }
    }
    for (let ln = baseLane + 1; ln <= Math.min(summitLane, baseLane + 4); ln++) {
      const L = laneObj(ln);
      if (isPlatformLane(L.type) || isChasmLane(L.type)) continue;
      for (const dx of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const col = want + dx;
        if (Math.abs(col) > COLS || isObstacleBlocking(L, ln, col, s) || isHoleAt(L, col) || s.collapsed.has(`${ln},${col}`)) continue;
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
      s.hop = -1; s.sliding = false; s.leaping = false; s.vaulting = false; s.hooking = false;
      s.shoving = false; s.windShove = null; s.queue = null;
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
      if (s.axe && (cause === 'crumble' || cause === 'wind' || cause === 'wind_hole') && axeArrest(cause)) return;
      if (world.mountain === 'k2' && getModifiers().pitonTether && !s.pitonUsedInSeg && FALLS.has(cause) && pitonRescue()) return;
      // Sherpa rope: a fall is caught and pulled back to solid ground; any other hit is absorbed.
      // It can't outrun the avalanche, the lammergeier or empty oxygen.
      if (hasRope() && FALLS.has(cause) && rescue()) return;
      if (hasRope() && !FALLS.has(cause) && !['vulture', 'avalanche', 'oxygen'].includes(cause)) {
        const borrowed = spendRope(); s.invuln = SHIELD_INVULN;
        if (world.mountain === 'k2') resetFlow();
        emit('shield', { left: teamRopes(), borrowed });
        return;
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
        s.riding = null; s.hop = -1; s.sliding = false; s.leaping = false; s.vaulting = false; s.hooking = false;
        s.shoving = false; s.windShove = null;
        s.queue = null; s.anchor = 0; s.anchorHeld = false; s.anchorAction = null; s.anchorUsed = false; s.braceRefunded = false;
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
    s.leaping = false; s.vaulting = false; s.hooking = false; s.shoving = false; s.windShove = null;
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
      addRope(); s.o2 = 1; s.o2Low = false; s.leapCd = 0; s.braceCd = 0; s.anchorCd = 0;
      if (s.lane < 740) addFlowCharge('campfire_rest');
    } else if (card.id === 'spare_rope') {
      addRope(); s.leapCd = 0; s.braceCd = 0; s.anchorCd = 0;
      addFlowCharge('spare_rope');
    } else if (card.id === 'sherpa_scout') {
      startGuide();
    } else if (card.id === 'summit_push') {
      s.o2 = 1; s.o2Low = false; s.o2Pause = Math.max(s.o2Pause, 3.5);
      addRope(); addRope(); s.pitonUsedInSeg = false;
      s.leapCd = 0; s.braceCd = 0; s.anchorCd = 0;
      const mNow = getModifiers();
      s.flowStreak = Math.max(s.flowStreak, mNow.flowThreshold);
      s.flowTimer = Math.max(s.flowTimer, 14.0);
      if (!s.alpineFlow) { s.alpineFlow = true; getModifiers(); emit('alpine_flow_on', { streak: s.flowStreak, reason: 'summit_push' }); }
    } else if (card.id === 'bold_shortcut') {
      const target = findSafeShortcutTarget(world, s.lane);
      if (target) {
        s.lane = target.lane;
        s.maxLane = Math.max(s.maxLane, target.lane);
        s.x = target.x; s.fromX = target.x; s.toX = target.x; s.fromLane = target.lane; s.toLane = target.lane;
        s.hop = -1; s.riding = null; s.sliding = false; s.leaping = false; s.vaulting = false; s.hooking = false;
        s.shoving = false; s.windShove = null; s.queue = null;
        s.invuln = Math.max(s.invuln, 1.8);
        s.squallT = 7.5;
        s.tokens += 8;
        const mNow = getModifiers();
        s.flowStreak = Math.max(s.flowStreak, mNow.flowThreshold);
        s.flowTimer = Math.max(s.flowTimer, mNow.flowGraceSec + 3);
        if (!s.alpineFlow) { s.alpineFlow = true; getModifiers(); emit('alpine_flow_on', { streak: s.flowStreak, reason: 'bold_shortcut' }); }
        jumped = true;
      }
    }
    emit('camp_pick', { card, lane: s.lane, x: s.x, jumped });
    return card;
  }

  // Falling chute boulders shatter intact fragile cornices in their column
  function stepBoulderShatter() {
    if (world.mountain !== 'k2') return;
    const lo = Math.max(0, s.lane - 8);
    const hi = Math.min(summitLane - 1, s.lane + 8);
    for (let ln = lo; ln <= hi; ln++) {
      const L = laneObj(ln);
      if (!L || L.type !== 'chute' || !L.chutes || !L.fragile?.size) continue;
      const lt = laneT(ln);
      for (const ch of L.chutes) {
        const st = chuteState(ch, lt);
        if (!st.falling || st.progress < 0.65) continue;
        if (isTileFragile(L, ln, ch.col) && !s.collapsed.has(`${ln},${ch.col}`)) {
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
    if (s.leapPoise > 0) s.leapPoise = Math.max(0, s.leapPoise - dt);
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

    // Active ice-axe brace timer & separate leap/brace cooldowns (K2)
    const rechargeMult = (world.mountain === 'k2' && s.partnerNear) ? PARTNER_RECHARGE_MULT : 1;
    if (s.leapCd > 0) {
      s.leapCd = Math.max(0, s.leapCd - dt * rechargeMult);
    }
    if (s.anchor > 0) {
      s.anchor -= dt;
      // Keep an active held Brace alive while waiting for an incoming/sweeping serac on our lane so obeying the prompt never expires early!
      if (world.mountain === 'k2' && s.anchorHeld && s.hop < 0) {
        const aLane = laneObj(s.lane);
        if (aLane?.type === 'serac') {
          const st = seracState(aLane, laneT(s.lane));
          if (st.warning || st.sweeping) s.anchor = Math.max(s.anchor, 0.35);
        }
      }
      if (s.anchor <= 0 || !s.anchorHeld) {
        endAnchor(false);
      }
    } else if (s.braceCd > 0) {
      s.braceCd = Math.max(0, s.braceCd - dt * rechargeMult);
    }

    // Crumbling snow cornices & chasm snow bridges (K2): once stepped on, collapse after CRUMBLE_TIME (slowed while braced!)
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

    // Falling chute boulders shatter fragile cornices near player
    stepBoulderShatter();
    if (!s.alive) return;

    const mods = getModifiers();

    // K2 Continuous Zone-Wide Wind Physics (calm -> warn -> continuous gust with hold-to-survive, rock cover, & cliff-edge teeter)
    if (world.mountain === 'k2') {
      const zw = zoneWindAt(world, s.lane, s.t);
      s.zoneWind = zw;
      const windLaneObj = laneObj(s.lane);
      const rockCover = !!(zw && isObstacleBlocking(windLaneObj, s.lane, Math.round(s.x) - zw.dir, s));
      const partnerCover = !rockCover && partnerWindbreak(zw);
      s.windSheltered = rockCover || partnerCover;
      s.windByPartner = partnerCover;
      stepCoopRidge(zw);

      if (zw?.phase === 'warn' && zw.gustId !== s.windWarnId) {
        s.windWarnId = zw.gustId;
        emit('wind_warn', { dir: zw.dir, gustId: zw.gustId, zoneFrom: zw.zoneFrom, zoneTo: zw.zoneTo });
      }

      if (zw?.phase === 'gust') {
        if (zw.gustId !== s.windGustId) {
          s.windGustId = zw.gustId;
          emit('wind_gust_start', { dir: zw.dir, gustId: zw.gustId, strength: zw.strength });
        }
        const calmSafe = isPracticeOrRefugeLane(windLaneObj) || s.summited;
        if (!calmSafe) {
          const curX = Math.round(s.x);
          // 1. Active Brace checked FIRST (crampons widen Perfect Brace, never disable wind!)
          if (s.anchor > 0) {
            s.anchorUsed = true;
            s.idle = 0;
            if (zw.gustId !== s.windbreakGivenId && partnerInMyLee(zw)) {
              s.windbreakGivenId = zw.gustId;
              s.windbreaks++;
              s.tokens += 1;
              emit('windbreak_give', { lane: s.lane, x: curX, partnerName: s.partner?.name || '', count: s.windbreaks });
            }
            if (zw.gustId !== s.gustRewardedId) {
              s.gustRewardedId = zw.gustId;
              const braceAge = s.t - s.braceStartedAt;
              const pbWin = s.crampons > 0 ? Math.max(mods.perfectBraceWindow, 0.85) : mods.perfectBraceWindow;
              if (braceAge >= 0 && braceAge <= pbWin + 0.25) {
                s.braceRefunded = true;
                s.braceCd = 0;
                const progressed = s.maxLane >= s.lastBraceRewardLane + 2;
                let bonus = 0;
                if (progressed) {
                  s.lastBraceRewardLane = s.maxLane;
                  s.perfectBraces++;
                  bonus = mods.perfectBraceFlags * (s.alpineFlow ? 2 : 1);
                  s.tokens += bonus;
                  addFlowCharge('perfect_brace');
                  gainDeathZoneO2('perfect_brace');
                  if (mods.perfectBraceCard && s.perfectBraces % 3 === 0) {
                    addRope();
                    emit('thermos_brew', { lane: s.lane, x: curX, count: s.perfectBraces, perfectBrace: true });
                  }
                }
                emit('perfect_brace', { lane: s.lane, x: curX, bonus, count: s.perfectBraces });
              } else {
                emit('wind_shelter', { lane: s.lane, x: curX, anchored: true });
              }
            }
          } else if (mods.windSail) {
            if (zw.gustId !== s.gustRewardedId) {
              s.gustRewardedId = zw.gustId;
              const fwdLn = s.lane + 1;
              const fwdObj = fwdLn <= (world.summitTop ?? summitLane) ? laneObj(fwdLn) : null;
              const canBoost = !!fwdObj
                && !isPlatformLane(fwdObj.type)
                && !isChasmLane(fwdObj.type)
                && !isHoleAt(fwdObj, curX)
                && !isObstacleBlocking(fwdObj, fwdLn, curX, s)
                && !isTileFragile(fwdObj, fwdLn, curX)
                && !s.collapsed.has(`${fwdLn},${curX}`)
                && !hazardAt(fwdObj, curX, laneT(fwdLn) + HOP_TIME);
              if (canBoost && s.hop < 0) {
                s.fromX = s.x; s.fromLane = s.lane; s.toX = curX; s.toLane = fwdLn; s.hop = 0; s.facing = 'up';
                emit('wind_shelter', { lane: s.lane, x: curX, sail: true, boosted: true });
              } else {
                emit('wind_shelter', { lane: s.lane, x: curX, sail: true, boosted: false });
              }
            }
          } else if (s.windSheltered) {
            if (zw.gustId !== s.gustRewardedId) {
              s.gustRewardedId = zw.gustId;
              emit('wind_shelter', s.windByPartner
                ? { lane: s.lane, x: curX, partner: true, partnerName: s.partner?.name || '' }
                : { lane: s.lane, x: curX, rock: true });
            }
          } else if (zw.gustId !== s.gustShovedId && !s.windShove && !s.leaping && s.leapPoise <= 0) {
            // Releasing Brace early OR stepping out of rock cover mid-gust catches you immediately!
            s.gustShovedId = zw.gustId;
            const dist = (mods.heavyWindPoise || s.crampons > 0) ? 1 : (zw.strength || 2);
            resetFlow();
            s.windShove = { dir: zw.dir, remaining: dist, total: dist, edgeTeeter: 0 };
            emit('gust', { dir: zw.dir, dist });
          }
        }
      }

      // Step active physical windShove tile-by-tile when grounded (with human-reactable cliff-edge teeter!)
      if (s.windShove && s.hop < 0) {
        if (s.windShove.edgeTeeter > 0) {
          s.windShove.edgeTeeter -= dt;
          if (s.windShove.edgeTeeter <= 0) {
            s.windShove = null;
            die('wind');
            return;
          }
        } else if (s.windShove.remaining <= 0) {
          s.windShove = null;
        } else {
          const curL = laneObj(s.lane);
          const dir = s.windShove.dir;
          const nx = Math.round(s.x) + dir;
          if (Math.abs(nx) > COLS) {
            // Give a clutch 0.17s cliff-edge teeter window so a player can hit E / Shift to self-arrest at the rim!
            s.windShove.edgeTeeter = SHOVE_STEP_TIME;
            emit('wind_shove', { lane: s.lane, fromX: Math.round(s.x), toX: nx, dir, edge: true });
          } else if (isObstacleBlocking(curL, s.lane, nx, s)) {
            s.windShove = null;
            emit('bump', { dir: dir > 0 ? 'right' : 'left', windBump: true });
          } else {
            s.fromX = s.x;
            s.fromLane = s.lane;
            s.toX = nx;
            s.toLane = s.lane;
            s.hop = 0;
            s.riding = null;
            s.sliding = false;
            s.shoving = true;
            s.leaping = false;
            s.vaulting = false;
            s.hooking = false;
            s.windShove.remaining--;
            emit('wind_shove', { lane: s.lane, fromX: Math.round(s.fromX), toX: nx, dir });
          }
        }
      }
    }

    if (s.hop >= 0) {
      const dur = s.shoving ? SHOVE_STEP_TIME
        : s.sliding ? SLIDE_TIME
        : s.leaping ? LEAP_TIME
        : s.vaulting ? VAULT_TIME
        : s.hooking ? HOOK_TIME
        : HOP_TIME;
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

    // Mid-air chasm shard collision during K2 Gap Leap
    if (s.leaping && s.hop > 0.25 && s.hop < 0.75 && s.leapGapLane != null) {
      const gapL = laneObj(s.leapGapLane);
      if (gapL && isChasmLane(gapL.type) && s.invuln <= 0 && s.leapPoise <= 0) {
        const ch = chasmHazardAt(gapL, s.x, laneT(s.leapGapLane));
        if (ch) {
          die('chasm_shard');
          if (!s.alive) return;
        }
      }
    }

    // Hazards on the lane we're (mostly) in
    // During K2 Gap Leap, skip ground hazards only while mid-air (< 0.78); landing into a moving hazard on s.toLane still hits!
    const midLeapAir = s.leaping && s.hop > 0.15 && s.hop < 0.78;
    const hopSwitch = s.leaping ? 0.78 : 0.8;
    const curLane = s.hop >= 0 && s.hop >= hopSwitch ? s.toLane : (s.hop >= 0 ? s.fromLane : s.lane);
    const lane = laneObj(curLane);
    if (s.invuln <= 0 && !midLeapAir) {
      const shelfSweptSnowballs = s.clearedShelves.has(curLane) && lane.type === 'snowballs';
      if (!shelfSweptSnowballs) {
        const lt = laneT(curLane);
        const drift = lane.gustDrift ? gustDriftOffset(lane, lt) : 0;
        const h = hazardAt(lane, s.x - drift, lt, isHeld(curLane));
        if (h) {
          // K2 Serac Clutch Brace: bracing with ice-axe deflects a serac sweep safely inside the lane (never off the cliff or into a hole)!
          if (world.mountain === 'k2' && h === 'serac' && s.anchor > 0) {
            const curCol = Math.round(s.x);
            const wantPush = mods.heavyWindPoise ? 1 : 2;
            const sDir = lane.dir || 1;
            let safeSteps = 0;
            for (let stepIdx = 1; stepIdx <= wantPush; stepIdx++) {
              const cand = curCol + sDir * stepIdx;
              if (Math.abs(cand) > COLS || !isSolidSafeCell(curLane, cand)) break;
              safeSteps = stepIdx;
            }
            s.anchor = s.anchorHeld ? 1.1 : 0;
            s.anchorAction = s.anchorHeld ? 'brace' : null;
            s.anchorUsed = false;
            s.braceRefunded = true;
            s.braceCd = 0;
            s.invuln = 0.9;
            if (safeSteps > 0) {
              s.windShove = { dir: sDir, remaining: safeSteps, total: safeSteps, edgeTeeter: 0 };
            }
            addFlowCharge('serac_brace');
            gainDeathZoneO2('serac_brace');
            emit('serac_brace', { lane: curLane, x: curCol, dir: sDir, pushed: safeSteps });
          } else {
            die(h === 'serac' ? 'serac' : lane.type === 'queue' ? 'queue' : 'hit:' + h);
          }
        }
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
        addRope();
        s.tokens += 3;
        emit('golden_yak', { lane: curLane, x: s.x, bonus: 3 });
      }
    }
    // Death Zone / K2 Bottleneck oxygen: pauses fairly while Bracing, taking rock shelter in a gust,
    // waiting on fixed-rope queue gaps, or standing on a camp/refuge (and on Everest Starlight Stepping Stones).
    const curO2LaneObj = laneObj(s.lane);
    const k2O2Hold = world.mountain === 'k2' && (
      s.anchor > 0
      || (s.windSheltered && s.zoneWind?.phase === 'gust')
      || !!world.queueGaps?.has?.(s.lane)
      || isPracticeOrRefugeLane(curO2LaneObj)
    );
    s.o2PausedNow = s.o2Pause > 0 || k2O2Hold;
    if (s.started && s.lane >= o2From && s.lane < summitLane && !s.summited && !s.o2PausedNow) {
      s.o2 -= (dt / o2Sec(s.lane)) * (mods.o2DrainScale ?? 1);
      if (s.o2 < 0.28 && !s.o2Low) { s.o2Low = true; emit('o2_low'); }
      if (s.o2 > 0.4) s.o2Low = false;
      if (s.o2 <= 0) { s.o2 = 0; die('oxygen'); return; }
    }

    // Everest Death Zone per-lane wind gusts (untouched for Everest; K2 uses zone-wide wind above)
    if (world.mountain !== 'k2' && lane.type === 'wind' && s.hop < 0 && !isHeld(curLane) && !(s.crampons > 0) && !mods.blocksWind && !(s.coldBuf > 0)) {
      const w = windState(lane, s.t);
      const gustId = Math.floor((s.t + lane.phase) / lane.period);
      if (w.blowing && s.windGust.get(curLane) !== gustId) {
        s.windGust.set(curLane, gustId);
        const curX = Math.round(s.x);
        if (isObstacleBlocking(lane, curLane, curX - w.dir, s)) {
          emit('wind_shelter', { lane: curLane, x: curX });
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
    setPartner, setStarterKit, getModifiers, getActionPrompt, forceDie,
    plantSummitFlag, startOnSummit, finishSummit, chooseCampCard, step, drain,
  };
}
