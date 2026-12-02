// Lightweight cloud sync over Firebase Realtime Database REST API (zero SDK dependencies, offline-safe).
// Preserves 100% of existing localStorage progress while syncing real ghosts, records & backups between Arailym and Kasym.
import { KASYM_BEST_LANE } from './personal.js';

export const SYNC_DB_URL = 'https://tropa-climb-2026-default-rtdb.firebaseio.com';
const RIVAL_CACHE_PREFIX = 'tropa.rival.v1.';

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
  let bk = null;
  if (typeof cloud.backup === 'string' && cloud.backup) {
    try { bk = JSON.parse(cloud.backup); } catch { bk = null; }
  }
  const cloudBest = Math.max(Number(cloud.best) || 0, Number(bk?.best) || 0);
  const cloudBestK2 = Math.max(Number(cloud.bestK2) || 0, Number(bk?.bestK2) || 0);
  const cloudGhostE = decodeGhost(cloud.ghostEverest);
  const cloudGhostK2 = decodeGhost(cloud.ghostK2);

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
    return { merged: patch, shouldPush: false };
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
    || (!!local.ghost?.everest && !cloud.ghostEverest)
    || (!!local.ghost?.k2 && !cloud.ghostK2);

  return { merged: changed ? patch : null, shouldPush: localAhead };
}

function hasMeaningfulProgress(d) {
  return (d.best || 0) > 0 || (d.bestK2 || 0) > 0 || (d.runs || 0) > 0 || (d.tokens || 0) > 0 || (d.unlocked?.length || 0) > 0 || (d.badges?.length || 0) > 0;
}

function buildPayload(d) {
  const { ghost, ...rest } = d;
  const payload = {
    best: Math.max(0, Math.min(620, Math.round(d.best || 0))),
    bestK2: Math.max(0, Math.min(540, Math.round(d.bestK2 || 0))),
    backup: JSON.stringify(rest).slice(0, 15800),
    updatedAt: Date.now(),
  };
  const gE = encodeGhost(ghost?.everest);
  const gK = encodeGhost(ghost?.k2);
  if (gE) payload.ghostEverest = gE;
  if (gK) payload.ghostK2 = gK;
  return payload;
}

export function createSync(save, { dbUrl = SYNC_DB_URL, onRivalUpdate, onMerged } = {}) {
  let state = 'idle'; // 'idle' | 'syncing' | 'synced' | 'offline'
  let lastFetch = 0;
  let pushTimer = null;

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
          bestK2: Number(parsed.bestK2) || 0,
          ghost: {
            everest: decodeGhost(parsed.ghostEverest),
            k2: decodeGhost(parsed.ghostK2),
          },
          updatedAt: Number(parsed.updatedAt) || 0,
          fromCloud: true,
        };
      }
    } catch { /* ignore */ }
    return base;
  }

  let rivalData = loadCachedRival(save.rival());

  async function fetchNode(playerId) {
    const res = await fetch(`${dbUrl}/tropa/players/${playerId}.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function pushMine(d = save.get()) {
    if (!hasMeaningfulProgress(d)) return false;
    const me = save.profile();
    try {
      const res = await fetch(`${dbUrl}/tropa/players/${me}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(d)),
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
    rivalData = loadCachedRival(rivalId);
    try {
      const [myCloud, rivCloud] = await Promise.all([fetchNode(me), fetchNode(rivalId)]);
      // 1. Safe merge for current player (never drops local progress; restores on fresh device)
      const { merged, shouldPush } = mergeSaveWithCloud(save.get(), myCloud);
      if (merged) {
        save.set(merged, { silent: true });
        onMerged?.(merged);
      }
      if (shouldPush) await pushMine(save.get());

      // 2. Update rival data & cache offline copy
      const meta = PROFILES[rivalId] || PROFILES.kasym;
      const fallbackEverest = rivalId === 'kasym' ? KASYM_BEST_LANE : 0;
      if (rivCloud && typeof rivCloud === 'object') {
        try { localStorage.setItem(RIVAL_CACHE_PREFIX + rivalId, JSON.stringify(rivCloud)); } catch { /* ignore */ }
        rivalData = {
          ...meta,
          best: Math.max(fallbackEverest, Number(rivCloud.best) || 0),
          bestK2: Number(rivCloud.bestK2) || 0,
          ghost: {
            everest: decodeGhost(rivCloud.ghostEverest),
            k2: decodeGhost(rivCloud.ghostK2),
          },
          updatedAt: Number(rivCloud.updatedAt) || 0,
          fromCloud: true,
        };
      } else {
        rivalData = { ...meta, best: fallbackEverest, bestK2: 0, ghost: { everest: null, k2: null }, updatedAt: 0, fromCloud: false };
      }
      state = 'synced';
      onRivalUpdate?.(rivalData);
    } catch {
      state = 'offline';
    }
    return rivalData;
  }

  save.onChange(() => schedulePush());

  return {
    syncNow,
    pushMine,
    getRival: () => rivalData,
    status: () => state,
    reloadProfile() {
      rivalData = loadCachedRival(save.rival());
      lastFetch = 0;
      return syncNow({ force: true });
    },
  };
}
