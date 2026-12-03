// Lightweight cloud sync over Firebase Realtime Database REST API (zero SDK dependencies, offline-safe).
// Preserves 100% of existing localStorage progress while syncing real ghosts, records & backups between Arailym and Kasym.
import { KASYM_BEST_LANE } from './personal.js';
import { wipeK2, k2Fresh, parseBackup } from './k2reset.js';

export const SYNC_DB_URL = 'https://tropa-climb-2026-default-rtdb.firebaseio.com';
const RIVAL_CACHE_PREFIX = 'tropa.rival.v1.';
const MINE_CACHE_PREFIX = 'tropa.mine.v1.';
const GIFT_CACHE_PREFIX = 'tropa.gifts.v1.';
const GIFT_SEEN_THANKED_PREFIX = 'tropa.gifts.thanked.v1.';

export const VALID_GIFT_KEYS = new Set([
  'everest_1', 'everest_2', 'everest_3', 'everest_4',
  'k2_1', 'k2_2', 'k2_3', 'k2_4', 'k2_5',
]);

export const GIFT_CAMP_GENITIVE = {
  everest_1: 'Лагеря I',
  everest_2: 'Лагеря II',
  everest_3: 'Лагеря III',
  everest_4: 'Южного седла',
  k2_1: 'Лагеря I (K2)',
  k2_2: 'Лагеря II (K2)',
  k2_3: 'Лагеря III (K2)',
  k2_4: 'Лагеря IV (K2)',
  k2_5: 'Лагеря V (K2)',
};

export function sanitizeGift(raw, toPlayer) {
  if (!raw || typeof raw !== 'object') return null;
  const from = raw.from;
  if ((from !== 'arailym' && from !== 'kasym') || from === toPlayer) return null;
  const kind = raw.kind === 'rope' ? 'rope' : raw.kind === 'tea' ? 'tea' : null;
  if (!kind) return null;
  const note = String(raw.note ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60);
  const at = Number(raw.at);
  if (!Number.isFinite(at) || at <= 0) return null;
  return { from, kind, note, at: Math.round(at), thanked: !!raw.thanked };
}

export function mergeGiftMaps(localMap, cloudMap, toPlayer) {
  const merged = {};
  const localAheadKeys = [];
  for (const key of VALID_GIFT_KEYS) {
    const loc = sanitizeGift(localMap?.[key], toPlayer);
    const cld = sanitizeGift(cloudMap?.[key], toPlayer);
    if (!loc && !cld) continue;
    if (loc && !cld) {
      merged[key] = loc;
      localAheadKeys.push(key);
    } else if (!loc && cld) {
      merged[key] = cld;
    } else if (loc.at > cld.at) {
      merged[key] = loc;
      localAheadKeys.push(key);
    } else if (cld.at > loc.at) {
      merged[key] = cld;
    } else {
      const thanked = loc.thanked || cld.thanked;
      merged[key] = { ...cld, thanked };
      if (loc.thanked && !cld.thanked) localAheadKeys.push(key);
    }
  }
  return { merged, localAheadKeys };
}

export function findNewThankedGifts(sentMap, seenTokens = new Set()) {
  const fresh = [];
  for (const [key, gift] of Object.entries(sentMap || {})) {
    if (!VALID_GIFT_KEYS.has(key) || !gift?.thanked) continue;
    const token = `${key}:${gift.at}`;
    if (seenTokens.has(token)) continue;
    fresh.push({ key, gift, token });
  }
  return fresh;
}

export function checkRivalOvertake({ lane, rivalLane, startLane = 0, alreadyPassed = false, qaMode = false }) {
  return !qaMode && !alreadyPassed && rivalLane > 4 && startLane < rivalLane && lane > rivalLane;
}

export const PROFILES = {
  arailym: { id: 'arailym', name: 'Арайлым', color: '#E87A9E', ghostColor: '#F59BB8' },
  kasym: { id: 'kasym', name: 'Касым', color: '#5B8FD0', ghostColor: '#74B8F0' },
};

// Compact ghost trace serializer: [[lane, x, t], ...] <-> "lane,x,t;..." (capped to <=260 points, ~3 KB)
export function encodeGhost(trace) {
  if (!Array.isArray(trace) || trace.length < 2) return '';
  const maxPts = 260;
  const step = trace.length > maxPts ? (trace.length - 1) / (maxPts - 1) : 1;
  const out = [];
  const count = trace.length > maxPts ? maxPts : trace.length;
  for (let i = 0; i < count; i++) {
    const pt = trace[Math.min(trace.length - 1, Math.round(i * step))];
    if (!Array.isArray(pt) || pt.length < 3) continue;
    const lane = Math.round(pt[0] * 10) / 10;
    const x = Math.round(pt[1] * 100) / 100;
    const t = Math.round(pt[2] * 10) / 10;
    out.push(`${lane},${x},${t}`);
  }
  return out.join(';');
}

export function decodeGhost(str) {
  if (typeof str !== 'string' || !str) return null;
  const parts = str.split(';');
  const out = [];
  for (const seg of parts) {
    const [a, b, c] = seg.split(',').map(Number);
    if (Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c)) out.push([a, b, c]);
  }
  return out.length >= 2 ? out : null;
}

const union = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])];

// Safe monotonic merge: NEVER drops local progress, restores full cloud backup on a brand-new device!
export function mergeSaveWithCloud(local, cloud) {
  if (!cloud || typeof cloud !== 'object') return { merged: null, shouldPush: hasMeaningfulProgress(local) };
  let bk = parseBackup(cloud);
  // a record from before the latest K2 reset: its K2 progress no longer counts, and we push our wiped save over it
  const k2Stale = !k2Fresh(bk);
  if (bk && k2Stale) bk = wipeK2({ ...bk });
  const cloudBest = Math.max(Number(cloud.best) || 0, Number(bk?.best) || 0);
  // the top-level bestK2 can only go up (database rule), so after a K2 reset the backup holds the real K2 record
  const cloudBestK2 = k2Stale ? 0 : Number(bk?.bestK2) || 0;
  const cloudGhostE = decodeGhost(cloud.ghostEverest);
  const cloudGhostK2 = cloudBestK2 > 0 ? decodeGhost(cloud.ghostK2) : null;

  const localEmpty = (local.best || 0) === 0 && (local.bestK2 || 0) === 0 && (local.runs || 0) === 0
    && (local.tokens || 0) === 0 && !(local.unlocked?.length) && !(local.badges?.length);

  if (localEmpty && (bk || cloudBest > 0 || cloudBestK2 > 0)) {
    const patch = {
      ...(bk && typeof bk === 'object' ? bk : {}),
      best: cloudBest,
      bestK2: cloudBestK2,
      ghost: {
        everest: cloudGhostE || local.ghost?.everest || null,
        k2: cloudGhostK2 || local.ghost?.k2 || null,
      },
    };
    delete patch.mountain;
    delete patch.startCp;
    return { merged: patch, shouldPush: k2Stale, clearK2Ghost: k2Stale };
  }

  const patch = {};
  let changed = false;
  if (cloudBest > (local.best || 0)) { patch.best = cloudBest; changed = true; }
  if (cloudBestK2 > (local.bestK2 || 0)) { patch.bestK2 = cloudBestK2; changed = true; }
  if (bk) {
    if ((bk.litter || 0) > (local.litter || 0)) { patch.litter = bk.litter; changed = true; }
    if ((bk.runs || 0) > (local.runs || 0)) { patch.runs = bk.runs; changed = true; }
    const uUnl = union(local.unlocked, bk.unlocked);
    if (uUnl.length > (local.unlocked?.length || 0)) { patch.unlocked = uUnl; changed = true; }
    const uBad = union(local.badges, bk.badges);
    if (uBad.length > (local.badges?.length || 0)) { patch.badges = uBad; changed = true; }
    const uEgg = union(local.eggs, bk.eggs);
    if (uEgg.length > (local.eggs?.length || 0)) { patch.eggs = uEgg; changed = true; }
    const uLm = union(local.litterMilestones, bk.litterMilestones);
    if (uLm.length > (local.litterMilestones?.length || 0)) { patch.litterMilestones = uLm; changed = true; }
    if ((bk.summitPostcardAt || 0) > 0 && !(local.summitPostcardAt || 0)) { patch.summitPostcardAt = bk.summitPostcardAt; changed = true; }
    if ((bk.summitAt || 0) > 0 && (!(local.summitAt || 0) || bk.summitAt < local.summitAt)) { patch.summitAt = bk.summitAt; changed = true; }
    if ((bk.summitRuns || 0) > 0 && !(local.summitRuns || 0)) { patch.summitRuns = bk.summitRuns; changed = true; }
    const uSf = union(local.summitFound, bk.summitFound);
    if (uSf.length > (local.summitFound?.length || 0)) { patch.summitFound = uSf; changed = true; }
    if (bk.summitV2Seen && !local.summitV2Seen) { patch.summitV2Seen = true; changed = true; }
  }
  // Keep ghost trace for the best run (or adopt cloud ghost if local doesn't have one)
  const gE = (cloudBest > (local.best || 0) && cloudGhostE) ? cloudGhostE : (local.ghost?.everest || cloudGhostE || null);
  const gK = (cloudBestK2 > (local.bestK2 || 0) && cloudGhostK2) ? cloudGhostK2 : (local.ghost?.k2 || cloudGhostK2 || null);
  if ((gE && !local.ghost?.everest) || (gK && !local.ghost?.k2) || (cloudBest > (local.best || 0) && cloudGhostE) || (cloudBestK2 > (local.bestK2 || 0) && cloudGhostK2)) {
    patch.ghost = { everest: gE, k2: gK };
    changed = true;
  }

  const localAhead = (local.best || 0) > cloudBest
    || (local.bestK2 || 0) > cloudBestK2
    || (local.runs || 0) > (bk?.runs || 0)
    || (local.tokens || 0) !== (bk?.tokens || 0)
    || (local.unlocked?.length || 0) > (bk?.unlocked?.length || 0)
    || (local.badges?.length || 0) > (bk?.badges?.length || 0)
    || (local.eggs?.length || 0) > (bk?.eggs?.length || 0)
    || (local.summitFound?.length || 0) > (bk?.summitFound?.length || 0)
    || (!!local.summitV2Seen && !bk?.summitV2Seen)
    || (!!local.ghost?.everest && !cloud.ghostEverest)
    || (!!local.ghost?.k2 && !cloud.ghostK2)
    || (k2Stale && ((Number(cloud.bestK2) || 0) > 0 || !!cloud.ghostK2 || !!bk));

  return { merged: changed ? patch : null, shouldPush: localAhead, clearK2Ghost: k2Stale };
}

function hasMeaningfulProgress(d) {
  return (d.best || 0) > 0 || (d.bestK2 || 0) > 0 || (d.runs || 0) > 0 || (d.tokens || 0) > 0 || (d.unlocked?.length || 0) > 0 || (d.badges?.length || 0) > 0;
}

function buildPayload(d, { clearK2Ghost = false, k2Floor = 0 } = {}) {
  const { ghost, ...rest } = d;
  const payload = {
    best: Math.max(0, Math.min(620, Math.round(d.best || 0))),
    bestK2: Math.max(0, Math.min(1250, Math.max(Math.round(d.bestK2 || 0), k2Floor))), // never below the cloud value: the rule only lets it rise
    backup: JSON.stringify(rest).slice(0, 15800),
    updatedAt: Date.now(),
  };
  const gE = encodeGhost(ghost?.everest);
  const gK = encodeGhost(ghost?.k2);
  if (gE) payload.ghostEverest = gE;
  if (gK) payload.ghostK2 = gK;
  else if (clearK2Ghost) payload.ghostK2 = null; // PATCH null deletes a K2 ghost left over from before a K2 reset
  return payload;
}

export function createSync(save, { dbUrl = SYNC_DB_URL, qaMode = false, onRivalUpdate, onMerged, onGiftsUpdate, onGiftThanked } = {}) {
  let state = 'idle'; // 'idle' | 'syncing' | 'synced' | 'offline'
  let lastFetch = 0;
  let pushTimer = null;
  let profileEpoch = 0;

  async function fetchJson(url, opts = {}, timeoutMs = 8000) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, ctl ? { ...opts, signal: ctl.signal } : opts);
      return res;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function loadGiftCache(toPlayer) {
    try {
      const raw = localStorage.getItem(GIFT_CACHE_PREFIX + toPlayer);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      const clean = {};
      for (const key of VALID_GIFT_KEYS) {
        const g = sanitizeGift(parsed?.[key], toPlayer);
        if (g) clean[key] = g;
      }
      return clean;
    } catch { return {}; }
  }
  function saveGiftCache(toPlayer, map) {
    if (qaMode) return;
    try { localStorage.setItem(GIFT_CACHE_PREFIX + toPlayer, JSON.stringify(map)); } catch { /* ignore */ }
  }
  function loadSeenThanked(me) {
    try {
      const raw = localStorage.getItem(GIFT_SEEN_THANKED_PREFIX + me);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch { return new Set(); }
  }
  function saveSeenThanked(me, set) {
    if (qaMode) return;
    try { localStorage.setItem(GIFT_SEEN_THANKED_PREFIX + me, JSON.stringify([...set].slice(-40))); } catch { /* ignore */ }
  }

  let incomingGifts = loadGiftCache(save.profile());
  let sentGifts = loadGiftCache(save.rival());

  async function fetchGiftNode(toPlayer) {
    const res = await fetchJson(`${dbUrl}/tropa/gifts/${toPlayer}.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }
  async function fetchSingleGift(toPlayer, giftKey) {
    const res = await fetchJson(`${dbUrl}/tropa/gifts/${toPlayer}/${giftKey}.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }
  async function putGiftNode(toPlayer, giftKey, gift) {
    if (qaMode) return false;
    try {
      const res = await fetchJson(`${dbUrl}/tropa/gifts/${toPlayer}/${giftKey}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(gift),
      });
      return res.ok;
    } catch { return false; }
  }

  async function syncGifts(me, rivalId, epoch = profileEpoch) {
    try {
      const [inCloud, outCloud] = await Promise.all([fetchGiftNode(me), fetchGiftNode(rivalId)]);
      if (epoch !== profileEpoch || save.profile() !== me) return;
      const inRes = mergeGiftMaps(incomingGifts, inCloud, me);
      incomingGifts = inRes.merged;
      saveGiftCache(me, incomingGifts);
      for (const k of inRes.localAheadKeys) putGiftNode(me, k, incomingGifts[k]);

      const outRes = mergeGiftMaps(sentGifts, outCloud, rivalId);
      sentGifts = outRes.merged;
      saveGiftCache(rivalId, sentGifts);
      for (const k of outRes.localAheadKeys) putGiftNode(rivalId, k, sentGifts[k]);

      onGiftsUpdate?.(getActiveIncomingGifts());

      const seen = loadSeenThanked(me);
      const newlyThanked = findNewThankedGifts(sentGifts, seen);
      if (newlyThanked.length) {
        for (const item of newlyThanked) seen.add(item.token);
        saveSeenThanked(me, seen);
        onGiftThanked?.(newlyThanked);
      }
    } catch {
      if (epoch !== profileEpoch || save.profile() !== me) return;
      // Gifts node may be offline or DB rules not deployed yet; keep local fallback silently.
      onGiftsUpdate?.(getActiveIncomingGifts());
    }
  }

  function getActiveIncomingGifts() {
    const active = {};
    for (const [k, g] of Object.entries(incomingGifts)) {
      if (g && !g.thanked) active[k] = g;
    }
    return active;
  }

  async function leaveCampGift(giftKey, { kind, note = '' }) {
    if (!VALID_GIFT_KEYS.has(giftKey)) return { ok: false, synced: false, gift: null };
    const me = save.profile();
    const rivalId = save.rival();
    const gift = sanitizeGift({ from: me, kind, note, at: Date.now(), thanked: false }, rivalId);
    if (!gift) return { ok: false, synced: false, gift: null };
    sentGifts = { ...sentGifts, [giftKey]: gift };
    saveGiftCache(rivalId, sentGifts);
    const synced = await putGiftNode(rivalId, giftKey, gift);
    return { ok: true, synced, gift };
  }

  async function claimCampGift(giftKey) {
    const me = save.profile();
    const epoch = profileEpoch;
    const cur = incomingGifts?.[giftKey];
    if (!cur || cur.thanked) return false;
    const updated = { ...cur, thanked: true };
    incomingGifts = { ...incomingGifts, [giftKey]: updated };
    saveGiftCache(me, incomingGifts);
    onGiftsUpdate?.(getActiveIncomingGifts());
    if (qaMode) return false;
    try {
      const remoteRaw = await fetchSingleGift(me, giftKey);
      const remote = sanitizeGift(remoteRaw, me);
      if (remote && remote.at > cur.at) {
        // Partner already left a newer gift at this camp; adopt it instead of overwriting!
        if (epoch === profileEpoch && save.profile() === me) {
          incomingGifts = { ...incomingGifts, [giftKey]: remote };
          saveGiftCache(me, incomingGifts);
          onGiftsUpdate?.(getActiveIncomingGifts());
        }
        return false;
      }
    } catch {
      // Offline or unreachable — fall through to best-effort PUT (which will fail cleanly if offline).
    }
    return putGiftNode(me, giftKey, updated);
  }

  function loadCachedRival(rivalId) {
    const meta = PROFILES[rivalId] || PROFILES.kasym;
    const base = {
      ...meta,
      best: rivalId === 'kasym' ? KASYM_BEST_LANE : 0,
      bestK2: 0,
      ghost: { everest: null, k2: null },
      updatedAt: 0,
      fromCloud: false,
    };
    try {
      const raw = localStorage.getItem(RIVAL_CACHE_PREFIX + rivalId);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...base,
          best: Math.max(base.best, Number(parsed.best) || 0),
          bestK2: k2Fresh(parseBackup(parsed)) ? Number(parseBackup(parsed).bestK2) || 0 : 0,
          ghost: {
            everest: decodeGhost(parsed.ghostEverest),
            k2: k2Fresh(parseBackup(parsed)) ? decodeGhost(parsed.ghostK2) : null,
          },
          updatedAt: Number(parsed.updatedAt) || 0,
          fromCloud: true,
        };
      }
    } catch { /* ignore */ }
    return base;
  }

  let rivalData = loadCachedRival(save.rival());
  function loadCachedMine() {
    try { return JSON.parse(localStorage.getItem(MINE_CACHE_PREFIX + save.profile()) || 'null'); } catch { return null; }
  }

  async function fetchNode(playerId) {
    const res = await fetch(`${dbUrl}/tropa/players/${playerId}.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  let cloudK2Floor = Number(loadCachedMine()?.bestK2) || 0; // last seen top-level bestK2 of my own cloud record
  async function pushMine(d = save.get(), opts = {}) {
    if (qaMode || !hasMeaningfulProgress(d)) return false;
    const me = save.profile();
    try {
      const res = await fetch(`${dbUrl}/tropa/players/${me}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(d, { k2Floor: cloudK2Floor, ...opts })),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state = 'synced';
      return true;
    } catch {
      state = 'offline';
      return false;
    }
  }

  function schedulePush() {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { pushMine(); }, 700);
  }

  async function syncNow({ force = false } = {}) {
    const now = Date.now();
    if (!force && now - lastFetch < 18000) return rivalData;
    lastFetch = now;
    state = 'syncing';
    const me = save.profile();
    const rivalId = save.rival();
    const epoch = profileEpoch;
    rivalData = loadCachedRival(rivalId);
    try {
      const [myCloud, rivCloud] = await Promise.all([fetchNode(me), fetchNode(rivalId)]);
      if (epoch !== profileEpoch || save.profile() !== me) return rivalData;
      cloudK2Floor = Number(myCloud?.bestK2) || 0;
      try { localStorage.setItem(MINE_CACHE_PREFIX + me, JSON.stringify({ bestK2: cloudK2Floor })); } catch { /* ignore */ }
      // 1. Safe merge for current player (never drops local progress; restores on fresh device)
      const { merged, shouldPush, clearK2Ghost } = mergeSaveWithCloud(save.get(), myCloud);
      if (merged) {
        save.set(merged, { silent: true });
        onMerged?.(merged);
      }
      if (shouldPush && !qaMode) await pushMine(save.get(), { clearK2Ghost });
      if (epoch !== profileEpoch || save.profile() !== me) return rivalData;

      // 2. Update rival data & cache offline copy
      const meta = PROFILES[rivalId] || PROFILES.kasym;
      const fallbackEverest = rivalId === 'kasym' ? KASYM_BEST_LANE : 0;
      if (rivCloud && typeof rivCloud === 'object') {
        try { localStorage.setItem(RIVAL_CACHE_PREFIX + rivalId, JSON.stringify(rivCloud)); } catch { /* ignore */ }
        rivalData = {
          ...meta,
          best: Math.max(fallbackEverest, Number(rivCloud.best) || 0),
          bestK2: k2Fresh(parseBackup(rivCloud)) ? Number(parseBackup(rivCloud).bestK2) || 0 : 0, // rival's K2 comes from the backup; counts only after the reset
          ghost: {
            everest: decodeGhost(rivCloud.ghostEverest),
            k2: k2Fresh(parseBackup(rivCloud)) ? decodeGhost(rivCloud.ghostK2) : null,
          },
          updatedAt: Number(rivCloud.updatedAt) || 0,
          fromCloud: true,
        };
      } else {
        rivalData = { ...meta, best: fallbackEverest, bestK2: 0, ghost: { everest: null, k2: null }, updatedAt: 0, fromCloud: false };
      }
      state = 'synced';
      onRivalUpdate?.(rivalData);
      await syncGifts(me, rivalId, epoch);
    } catch {
      if (epoch !== profileEpoch || save.profile() !== me) return rivalData;
      state = 'offline';
      onGiftsUpdate?.(getActiveIncomingGifts());
    }
    return rivalData;
  }

  save.onChange(() => { if (!qaMode) schedulePush(); });

  return {
    syncNow,
    pushMine,
    getRival: () => rivalData,
    status: () => state,
    getIncomingGifts: getActiveIncomingGifts,
    getSentGifts: () => ({ ...sentGifts }),
    leaveCampGift,
    claimCampGift,
    reloadProfile() {
      profileEpoch++;
      clearTimeout(pushTimer);
      rivalData = loadCachedRival(save.rival());
      cloudK2Floor = Number(loadCachedMine()?.bestK2) || 0;
      incomingGifts = loadGiftCache(save.profile());
      sentGifts = loadGiftCache(save.rival());
      lastFetch = 0;
      return syncNow({ force: true });
    },
  };
}
