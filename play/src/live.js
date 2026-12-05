// «Вместе» (Climb Together) live netcode. Pure logic, no Three.js / DOM, so it runs in Node tests.
//
// Seam: a LiveTransport moves two small JSON nodes between the climbers.
//   NullLiveTransport     — zero-network no-op. Always bound for ?qa=1 and when the browser is offline.
//   MockLiveTransport     — deterministic in-memory pair for Node tests (createMockLiveHub()).
//   FirebaseLiveTransport — Firebase RTDB modular SDK (WebSocket), imported lazily from gstatic
//                           only inside connect(), never on page boot or in solo runs.
// Transport contract (all methods safe to call in any state, none throw):
//   connect({ playerId, partnerId }) → Promise<boolean>, disconnect(),
//   publish(patch) → boolean (merge into /tropa/live/<me>), setRoom(room) → boolean (/tropa/room),
//   onPartner(cb(node|null)), onRoom(cb(room|null)), onStatus(cb('connected'|'disconnected'|'error')),
//   pump?(nowMs) (mock only: deliver due messages).
//
// Node written by each climber at /tropa/live/<me> (merged with update(), never set()):
//   { id, mode, outfit, spirit, chirpSeq, chirp:{ s, lane, x, tg }, hop:{ packet }, hb, ping:{ s, t0 }, pong:{ s, t0, th } }
// The RTDB rules only accept those field names, so every newer co-op field rides inside chirp.tg
// (the rules let a full chirp object carry extra children): tg = { ready:{ band, at }, run, end:{ run, cause, maxLane },
// brace, clk:{ t, at }, forks:{ idx: side } }. Never add a new top-level node field: the write is denied and the session drops.
// Room at /tropa/room: { host, mountain, seed, updatedAt } (the rules allow nothing else). The host proposes each shared run
// (fresh seed + a start moment on the host clock) by packing it into seed: 'tg|<runId>|<startAt>|<band>|<seed>';
// onRoom decodes it back to { runId, startAt, band, seed }. Neither climber can start alone.
import { WRAP, moverX, isPlatformLane } from './world.js';
import { gustDriftOffset } from './k2actions.js';

export const LIVE_PLAYERS = Object.freeze(['arailym', 'kasym']);
export const LIVE_NAMES = Object.freeze({ arailym: 'Арайлым', kasym: 'Касым' });
export const LIVE_DB_URL = 'https://tropa-climb-2026-default-rtdb.firebaseio.com'; // same as sync.js SYNC_DB_URL
export const FIREBASE_SDK_VERSION = '10.14.1';
export const D_INTERP_MS = 140;          // Gambetta interpolation buffer (starting value)
export const D_INTERP_MIN_MS = 110;      // adaptive buffer floor
export const D_INTERP_MAX_MS = 420;      // adaptive buffer ceiling (RTDB jitter spikes on phones)
const LATE_SAMPLES = 16;                 // recent hop arrival lateness samples used to size the buffer
export const STALE_TTL_MS = 12000;       // no packet/heartbeat for this long → stale
export const HEARTBEAT_MS = 5000;        // slow presence heartbeat, only while actively playing
export const CLOCK_PINGS = 7;            // Cristian's algorithm samples
export const MAX_SLEW = 0.002;           // ≤ 2 ms of clock correction per second
export const PING_TIMEOUT_MS = 1500;
export const RESYNC_MS = 60000;          // re-run the 7-ping burst while playing (drift check)
export const HOP_DUR_S = 0.135;          // default hop duration (sim.js HOP_TIME)
export const ACTIVE_MODES = Object.freeze(['climbing', 'spirit', 'summit']);
export const RESTING_MODES = Object.freeze(['paused', 'camp', 'title']);
const MODES = new Set([...ACTIVE_MODES, ...RESTING_MODES]);

const TG_KEYS = ['ready', 'run', 'end', 'brace', 'clk', 'forks', 'rope', 'took'];
// Room proposals travel inside the seed string (see header). Plain seeds pass through untouched.
export function decodeRoom(r) {
  if (!r || typeof r !== 'object') return null;
  const m = typeof r.seed === 'string' ? /^tg\|(\d+)\|(-?\d+)\|(-?\d+)\|(.*)$/.exec(r.seed) : null;
  return m ? { ...r, runId: Number(m[1]), startAt: Number(m[2]), band: Number(m[3]), seed: m[4] } : { ...r };
}
const partnerOf = (id) => (id === 'arailym' ? 'kasym' : id === 'kasym' ? 'arailym' : null);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (u) => (u < 0 ? 0 : u > 1 ? 1 : u);
const wrapX = (x) => ((((x + WRAP / 2) % WRAP) + WRAP) % WRAP) - WRAP / 2;
const defaultNow = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

// Hop arc height for a hop progress u ∈ [0,1] (matches the player's 0.42 arc in view.js).
export function hopArcY(u) {
  if (!isNum(u) || u <= 0 || u >= 1) return 0;
  return Math.sin(u * Math.PI) * 0.42;
}

// ---------- live ladder-frame attachment ----------
// Every platform mover on a lane shares one displacement, so the lane itself is the frame:
//   ladderX(lane, t) = moverX(lane, {x0: 0}, t) + gustDrift(lane, t)   (exactly how sim.js moves a rider)
// relX = x − ladderX(lane, t) identifies "which ladder + where on it" without a mover index;
// x_render(t) = wrap(ladderX(lane, t) + relX) keeps a rider glued to that ladder in the viewer's own clock.
const FRAME_ORIGIN = Object.freeze({ x0: 0, len: 0 });
export function ladderX(lane, t) {
  if (!lane) return 0;
  return moverX(lane, FRAME_ORIGIN, t) + (lane.gustDrift ? gustDriftOffset(lane, t) : 0);
}
export function computeLadderRelX(lane, x, t) {
  if (!lane || !isPlatformLane(lane.type) || !isNum(x) || !isNum(t)) return null;
  return wrapX(x - ladderX(lane, t));
}
export function resolveLadderWorldX(lane, relX, t) {
  if (!lane || !isNum(relX) || !isNum(t)) return null;
  return wrapX(ladderX(lane, t) + relX);
}

// Build a hop packet from the local sim right after it starts a hop (sim events 'hop', 'pick_vault',
// 'platform_hook', 'slide'). laneT(n) → that lane's sim clock (sim.laneT). dur in seconds.
export function makeHopPacket(world, state, { laneT = null, dur = HOP_DUR_S, mode = 'climbing', axe = null, chirpSeq = null, spirit = null } = {}) {
  if (!world || !state) return null;
  const lt = (n) => (typeof laneT === 'function' ? laneT(n) : (state.t ?? 0));
  const fromLane = state.fromLane ?? state.lane, toLane = state.toLane ?? state.lane;
  const fromX = state.fromX ?? state.x, toX = state.toX ?? state.x;
  const fromObj = world.getLane(fromLane), toObj = world.getLane(toLane);
  const pkt = {
    fromLane, fromX, toLane, toX, dur,
    fromLadderRelX: computeLadderRelX(fromObj, fromX, lt(fromLane)),
    // the landing frame is sampled at the moment of landing so the rider stays glued afterwards
    toLadderRelX: computeLadderRelX(toObj, toX, lt(toLane) + dur),
    axe: axe ?? (state.axe != null ? Number(state.axe) : null),
    mode,
  };
  if (chirpSeq != null) pkt.chirpSeq = chirpSeq;
  if (spirit != null) pkt.spirit = !!spirit;
  return pkt;
}

// ---------- 7-ping host-authority clock sync (Cristian's algorithm) ----------
// offset = tHost + rtt/2 − t3, keeping the sample with the smallest rtt. The first lock snaps; later
// bursts only slew towards the new target at ≤ maxSlew ms per ms (2 ms/s) so remote motion never jumps.
export function createClockSync({ now = defaultNow, samples = CLOCK_PINGS, maxSlew = MAX_SLEW } = {}) {
  let offset = 0, target = 0, locked = false, lastTick = null, best = null, count = 0, rtt = null;
  return {
    addSample(t0, tHost, t3) {
      if (!isNum(t0) || !isNum(tHost) || !isNum(t3) || t3 < t0) return false;
      const r = t3 - t0;
      const off = tHost + r / 2 - t3;
      count++;
      if (!best || r < best.rtt) best = { rtt: r, offset: off };
      if (count >= samples) this.finish();
      return true;
    },
    finish() {
      if (!best) return false;
      rtt = best.rtt;
      target = best.offset;
      if (!locked) { offset = target; locked = true; }
      best = null; count = 0;
      return true;
    },
    setHost() { offset = 0; target = 0; locked = true; best = null; count = 0; rtt = 0; },
    tick(localNow = now()) {
      if (lastTick != null && locked) {
        const dt = Math.max(0, localNow - lastTick);
        const step = maxSlew * dt, d = target - offset;
        offset += d > step ? step : d < -step ? -step : d;
      }
      lastTick = localNow;
      return offset;
    },
    now(localNow = now()) { return localNow + offset; },
    reset() { offset = 0; target = 0; locked = false; best = null; count = 0; rtt = null; lastTick = null; },
    get offset() { return offset; },
    get target() { return target; },
    get rtt() { return rtt; },
    get locked() { return locked; },
    get pending() { return count; },
  };
}

// ---------- transports ----------
export class NullLiveTransport {
  constructor() { this.kind = 'null'; this.writes = 0; }
  async connect() { return false; }
  disconnect() {}
  publish() { return false; }
  setRoom() { return false; }
  onPartner() {}
  onRoom() {}
  onStatus() {}
  pump() {}
}

const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
function mergePatch(node, patch) {
  const out = node ? { ...node } : {};
  for (const [k, v] of Object.entries(patch || {})) {
    if (v === null || v === undefined) delete out[k];
    else out[k] = clone(v);
  }
  return out;
}
// RTDB rejects undefined and NaN: drop them recursively.
export function sanitizeForDb(v) {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.map(sanitizeForDb).map((x) => (x === undefined ? null : x));
  if (typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) { const s = sanitizeForDb(x); if (s !== undefined) o[k] = s; }
    return o;
  }
  return undefined;
}

// Field names the live RTDB rules accept (probed 2026-12-05): anything else is denied.
export const RTDB_NODE_KEYS = new Set(['id', 'mode', 'outfit', 'spirit', 'chirpSeq', 'chirp', 'hop', 'hb', 'ping', 'pong', 'axe']);
export const RTDB_ROOM_KEYS = new Set(['host', 'mountain', 'seed', 'updatedAt']);
// Deterministic in-memory pair. Messages arrive after rtt/2 ± jitter (seeded), in send order.
export class MockLiveTransport {
  constructor(hub, id) {
    this.kind = 'mock'; this.hub = hub; this.id = id; this.writes = 0; this.connected = false;
    this._partner = null; this._room = null; this._status = null; this._lastDue = 0;
  }
  async connect() {
    if (this.hub.offline.has(this.id)) { this._status?.('error'); return false; }
    this.connected = true;
    this.hub.connected.add(this.id);
    this._status?.('connected');
    const other = this.hub.peerOf(this.id);
    if (other && this.hub.nodes[other.id]) this.hub.deliver(this, 'partner', this.hub.nodes[other.id]);
    if (this.hub.room) this.hub.deliver(this, 'room', this.hub.room);
    return true;
  }
  disconnect() {
    if (!this.connected) return;
    this.connected = false;
    this.hub.connected.delete(this.id);
    this.hub.drop(this.id); // like onDisconnect(ref).remove()
    this._status?.('disconnected');
  }
  publish(patch) {
    if (!this.connected) return false;
    for (const k of Object.keys(patch || {})) {
      if (!RTDB_NODE_KEYS.has(k)) { this.hub.denied = (this.hub.denied || 0) + 1; this._status?.('error'); return true; } // like RTDB: async denial
    }
    this.writes++;
    this.hub.nodes[this.id] = mergePatch(this.hub.nodes[this.id], { ...sanitizeForDb(patch), id: this.id });
    const other = this.hub.peerOf(this.id);
    if (other?.connected) this.hub.deliver(other, 'partner', this.hub.nodes[this.id], this);
    return true;
  }
  setRoom(room) {
    if (!this.connected) return false;
    for (const k of Object.keys(room || {})) {
      if (!RTDB_ROOM_KEYS.has(k)) { this.hub.denied = (this.hub.denied || 0) + 1; this._status?.('error'); return true; }
    }
    this.writes++;
    this.hub.room = room ? clone(sanitizeForDb(room)) : null;
    for (const t of [this, this.hub.peerOf(this.id)]) if (t?.connected) this.hub.deliver(t, 'room', this.hub.room, this);
    return true;
  }
  onPartner(cb) { this._partner = cb; }
  onRoom(cb) { this._room = cb; }
  onStatus(cb) { this._status = cb; }
  pump() { this.hub.pump(); } // hub clock, never the session's local clock (peers' clocks differ)
}

// Dev only (?live=local&me=…): two tabs of one browser talk over a BroadcastChannel, so «Вместе» and
// «Токсичные отношения» can be tested end to end without touching the real database.
export class LocalLiveTransport {
  constructor(name = 'tropa-live-local') {
    this.kind = 'local'; this.name = name; this.writes = 0; this.connected = false;
    this._partner = null; this._room = null; this._status = null; this._mine = null; this._roomVal = null; this.ch = null;
  }
  async connect({ playerId, partnerId } = {}) {
    if (typeof BroadcastChannel === 'undefined' || !playerId) return false;
    this.id = playerId; this.pid = partnerId;
    this.ch = new BroadcastChannel(this.name);
    this.ch.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === 'node' && m.id === this.pid) this._partner?.(m.node ? clone(m.node) : null);
      else if (m.type === 'room') { this._roomVal = m.room; this._room?.(m.room ? clone(m.room) : null); }
      else if (m.type === 'hello' && m.id === this.pid) {
        if (this._mine) this.ch.postMessage({ type: 'node', id: this.id, node: this._mine });
        if (this._roomVal) this.ch.postMessage({ type: 'room', room: this._roomVal });
      }
    };
    this._bye = () => { try { this.ch?.postMessage({ type: 'node', id: this.id, node: null }); } catch { /* ignore */ } };
    try { addEventListener('pagehide', this._bye); } catch { /* ignore */ }
    this.connected = true;
    this.ch.postMessage({ type: 'hello', id: this.id });
    setTimeout(() => { if (this.connected) this._status?.('connected'); }, 0);
    return true;
  }
  disconnect(silent = false) {
    if (!this.ch) return;
    this._bye(); this.ch.close(); this.ch = null; this._mine = null;
    const was = this.connected; this.connected = false;
    if (was && !silent) this._status?.('disconnected');
  }
  publish(patch) {
    if (!this.connected || !this.ch) return false;
    this.writes++;
    this._mine = mergePatch(this._mine, { ...sanitizeForDb(patch), id: this.id });
    this.ch.postMessage({ type: 'node', id: this.id, node: this._mine });
    return true;
  }
  setRoom(room) {
    if (!this.connected || !this.ch) return false;
    this.writes++;
    this._roomVal = room ? clone(sanitizeForDb(room)) : null;
    this.ch.postMessage({ type: 'room', room: this._roomVal });
    const r = this._roomVal;
    setTimeout(() => this._room?.(r ? clone(r) : null), 0); // like RTDB: my own room write comes back to me
    return true;
  }
  onPartner(cb) { this._partner = cb; }
  onRoom(cb) { this._room = cb; }
  onStatus(cb) { this._status = cb; }
  pump() {}
}

export function createMockLiveHub({ now = () => 0, rttMs = 0, jitterMs = 0, seed = 7 } = {}) {
  let rng = seed >>> 0 || 1;
  const rand = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng / 4294967296; };
  const queue = [];
  const hub = {
    now, rttMs, jitterMs, nodes: {}, room: null, connected: new Set(), offline: new Set(), dropped: 0,
    peerOf(id) { return id === 'arailym' ? hub.kasym : id === 'kasym' ? hub.arailym : null; },
    deliver(target, kind, payload, from = null) {
      const base = from && from !== target ? hub.rttMs / 2 + (hub.jitterMs ? (rand() * 2 - 1) * hub.jitterMs : 0) : 0;
      // per-target FIFO: RTDB delivers one client's writes in order
      const due = Math.max(target._lastDue, hub.now() + Math.max(0, base));
      target._lastDue = due;
      queue.push({ due, target, kind, payload: clone(payload) });
      if (due <= hub.now()) hub.pump();
    },
    drop(id) {
      delete hub.nodes[id];
      const other = hub.peerOf(id);
      if (other?.connected) hub.deliver(other, 'partner', null);
    },
    pump(nowMs = hub.now()) {
      queue.sort((a, b) => a.due - b.due);
      while (queue.length && queue[0].due <= nowMs) {
        const m = queue.shift();
        if (!m.target.connected) { hub.dropped++; continue; }
        if (m.kind === 'partner') m.target._partner?.(m.payload);
        else m.target._room?.(m.payload);
      }
    },
    // simulate a hard network loss (no onDisconnect delivery, packets lost) for stale-TTL tests
    sever(id) { const t = hub[id]; if (t) { t.connected = false; hub.connected.delete(id); } },
    get pending() { return queue.length; },
  };
  hub.arailym = new MockLiveTransport(hub, 'arailym');
  hub.kasym = new MockLiveTransport(hub, 'kasym');
  return hub;
}

let firebaseImports = 0;
// The RTDB app/socket is shared by every FirebaseLiveTransport instance; only the newest claimant may set it up,
// remove /tropa/live/<me> or take the socket offline (a stale in-flight connect never touches a newer session).
let fbOwnerToken = 0;
export const getFirebaseImportCount = () => firebaseImports;
const defaultImporter = (url) => import(/* @vite-ignore */ url);

export class FirebaseLiveTransport {
  constructor({ dbUrl = LIVE_DB_URL, importer = defaultImporter, version = FIREBASE_SDK_VERSION } = {}) {
    this.kind = 'firebase'; this.dbUrl = dbUrl; this.importer = importer; this.version = version;
    this.writes = 0; this.connected = false; this.failed = false;
    this._partner = null; this._room = null; this._status = null; this._unsubs = []; this._db = null; this._me = null;
  }
  async connect({ playerId, partnerId } = {}) {
    if (!LIVE_PLAYERS.includes(playerId) || !LIVE_PLAYERS.includes(partnerId)) return false;
    const token = ++fbOwnerToken;
    this._token = token;
    const stale = () => token !== fbOwnerToken || this._token !== token;
    try {
      firebaseImports++;
      const base = `https://www.gstatic.com/firebasejs/${this.version}`;
      const [appMod, dbMod] = await Promise.all([this.importer(`${base}/firebase-app.js`), this.importer(`${base}/firebase-database.js`)]);
      const name = 'tropa-live';
      const app = appMod.getApps?.().find((a) => a.name === name) || appMod.initializeApp({ databaseURL: this.dbUrl }, name);
      if (stale()) return false;
      const db = dbMod.getDatabase(app);
      if (dbMod.goOnline) dbMod.goOnline(db);
      this._mod = dbMod; this._db = db;
      this._me = dbMod.ref(db, `tropa/live/${playerId}`);
      this._roomRef = dbMod.ref(db, 'tropa/room');
      await dbMod.onDisconnect(this._me).remove();
      if (stale()) { this._me = null; return false; }
      const guard = (fn) => (...a) => { try { fn(...a); } catch { /* never let a callback break the socket */ } };
      const warn = (tag, err) => { try { console.warn(`[tropa-live] ${tag}:`, err?.code || err?.message || err); } catch { /* ignore */ } };
      this._unsubs.push(dbMod.onValue(dbMod.ref(db, `tropa/live/${partnerId}`), guard((snap) => this._partner?.(snap.val())), guard((err) => { warn('partner listener', err); this._fail(); })));
      this._unsubs.push(dbMod.onValue(this._roomRef, guard((snap) => this._room?.(snap.val())), guard((err) => { warn('room listener', err); this._fail(); })));
      let everConnected = false;
      this._unsubs.push(dbMod.onValue(dbMod.ref(db, '.info/connected'), guard((snap) => {
        const on = !!snap.val();
        if (on) {
          everConnected = true;
          if (!this.connected) { this.connected = true; this._status?.('connected'); }
          if (this._me) dbMod.onDisconnect(this._me).remove().catch(() => {}); // re-arm after a reconnect
        } else if (everConnected && this.connected) {
          this.connected = false;
          this._status?.('disconnected');
        }
      })));
      this.connected = true;
      return true;
    } catch (err) {
      try { console.warn('[tropa-live] connect:', err?.code || err?.message || err); } catch { /* ignore */ }
      if (!stale()) this._fail();
      return false;
    }
  }
  _fail() {
    this.failed = true;
    this.disconnect(true);
    this._status?.('error');
  }
  disconnect(silent = false) {
    for (const u of this._unsubs) { try { u(); } catch { /* ignore */ } }
    this._unsubs = [];
    const mod = this._mod, me = this._me, db = this._db;
    const owned = !!this._token && this._token === fbOwnerToken;
    this._token = 0;
    if (owned) {
      const released = ++fbOwnerToken; // invalidates any in-flight connect of this instance
      if (mod && me) {
        // let remove() reach the server before the socket goes offline (never race them)
        Promise.resolve()
          .then(() => mod.remove(me))
          .catch(() => {})
          .then(() => { if (fbOwnerToken === released) { try { mod.goOffline?.(db); } catch { /* ignore */ } } });
      }
    }
    const was = this.connected;
    this.connected = false; this._me = null;
    if (was && !silent) this._status?.('disconnected');
  }
  publish(patch) {
    if (!this._me) return false; // RTDB queues writes across brief socket drops, so gate on setup only
    const clean = sanitizeForDb(patch);
    if (!clean || !Object.keys(clean).length) return false;
    this.writes++;
    try { this._mod.update(this._me, clean).catch((err) => { try { console.warn('[tropa-live] publish:', err?.code || err?.message || err); } catch { /* ignore */ } this._status?.('error'); }); } catch { return false; }
    return true;
  }
  setRoom(room) {
    if (!this._me || !this._roomRef) return false;
    this.writes++;
    try { this._mod.set(this._roomRef, room ? sanitizeForDb(room) : null).catch((err) => { try { console.warn('[tropa-live] setRoom:', err?.code || err?.message || err); } catch { /* ignore */ } this._status?.('error'); }); } catch { return false; }
    return true;
  }
  onPartner(cb) { this._partner = cb; }
  onRoom(cb) { this._room = cb; }
  onStatus(cb) { this._status = cb; }
  pump() {}
}

// ---------- live session ----------
const SNAPSHOT_OFF = Object.freeze({
  connected: false, stale: false, id: null, name: null, lane: 0, laneInt: 0, x: 0, hopU: 1,
  mode: 'title', axe: null, spirit: false, chirpSeq: 0, outfit: null, resting: true, hopSeq: 0, placed: false, brace: false,
});
const HOP_BUFFER = 8;

export function createLiveSession({
  playerId, dbUrl = LIVE_DB_URL, qaMode = false, transport = null, now = defaultNow,
  onPartnerChirp = null, onRoomChange = null, onStatusChange = null,
} = {}) {
  const me = LIVE_PLAYERS.includes(playerId) ? playerId : null;
  const partnerId = partnerOf(me);
  const isOffline = () => typeof navigator !== 'undefined' && !!navigator && navigator.onLine === false;
  const forceNull = !!qaMode || !me; // ?qa=1 (or no valid player) is Null forever; offline is re-checked on every connect()
  let tp = forceNull || isOffline() ? new NullLiveTransport() : (transport || new FirebaseLiveTransport({ dbUrl }));
  let connectGen = 0; // bumped by connect/disconnect/fallBack: a stale in-flight connect() tears itself down
  const clock = createClockSync({ now });

  let status = 'off', connected = false, room = null, isHost = false, wantRoom = null;
  let writes = 0, mySeq = 0, myChirp = 0, lastWriteAt = -Infinity, lastSyncAt = -Infinity;
  const mine = { mode: null, outfit: null, spirit: false, axe: null, ready: null, run: null, end: null, brace: null, clk: null, forks: null, rope: null, took: null };
  let chirpPos = { lane: 0, x: 0 };
  // the full chirp object (rules require s/lane/x) with the co-op fields riding along in tg
  function chirpNode() {
    const tg = {};
    for (const k of TG_KEYS) if (mine[k] != null) tg[k] = mine[k];
    return { s: myChirp, lane: chirpPos.lane, x: chirpPos.x, ...(Object.keys(tg).length ? { tg } : {}) };
  }
  // adaptive interpolation delay: sized from how late recent hop packets arrived (in the synced timeline)
  let late = [], delayTarget = D_INTERP_MS, delayCur = D_INTERP_MS, lastDelayAt = null;
  // partner
  let pNode = null, lastRecvAt = -Infinity, hops = [], lastHopSeq = 0, lastChirpSeen = null, lastPongSeen = 0, lastPingServed = 0;
  // ping burst (non-host)
  let ping = null; // { s, t0, sentAt, left }
  let pingSeq = 0;

  const setStatus = (s) => { if (s === status) return; status = s; try { onStatusChange?.(s); } catch { /* ignore */ } };
  function write(patch) {
    if (!connected) return false;
    const ok = tp.publish(patch);
    if (ok) { writes++; lastWriteAt = now(); }
    return ok;
  }

  function startPingBurst() {
    if (isHost || !connected) return;
    pingSeq++;
    ping = { left: CLOCK_PINGS, s: 0, t0: 0, sentAt: 0 };
    sendNextPing();
  }
  function sendNextPing() {
    if (!ping || ping.left <= 0) { ping = null; clock.finish(); lastSyncAt = now(); if (status === 'syncing') setStatus('live'); return; }
    ping.left--;
    ping.s = pingSeq * 100 + (CLOCK_PINGS - ping.left);
    ping.t0 = now();
    ping.sentAt = ping.t0;
    write({ ping: { s: ping.s, t0: ping.t0 } });
  }

  // partner (re)joins from scratch: forget their hop sequence and our clock-sync handshake state
  function resetPartnerSession() {
    pNode = null; hops = []; lastHopSeq = 0; lastChirpSeen = null;
    late = []; delayTarget = D_INTERP_MS; delayCur = D_INTERP_MS; lastDelayAt = null;
    lastPingServed = 0; lastPongSeen = 0; ping = null;
    if (!isHost) clock.reset();
  }
  function onPartnerNode(node) {
    const t3 = now();
    if (!node) { // partner left: onDisconnect removed the node
      resetPartnerSession();
      if (connected) setStatus('waiting');
      return;
    }
    lastRecvAt = t3;
    const first = !pNode;
    const tg = node.chirp && typeof node.chirp.tg === 'object' && node.chirp.tg ? node.chirp.tg : null;
    pNode = tg ? { ...node, ...tg } : node;
    // host answers pings with its own clock
    if (isHost && node.ping && isNum(node.ping.s) && node.ping.s !== lastPingServed) {
      lastPingServed = node.ping.s;
      write({ pong: { s: node.ping.s, t0: node.ping.t0, th: clock.now(t3) } });
    }
    // non-host collects pongs
    if (!isHost && ping && node.pong && node.pong.s === ping.s && node.pong.s !== lastPongSeen) {
      lastPongSeen = node.pong.s;
      clock.addSample(node.pong.t0, node.pong.th, t3);
      sendNextPing();
    }
    // hop buffer (packet carries from + to, so a missed packet never desyncs)
    const h = node.hop;
    // seq went backwards: the partner hard-reloaded and overwrote the node before onDisconnect fired
    if (h && isNum(h.seq) && h.seq < lastHopSeq) {
      hops = []; lastHopSeq = 0;
      if (!isHost) { clock.reset(); ping = null; lastPongSeen = 0; startPingBurst(); }
    }
    if (h && isNum(h.seq) && h.seq > lastHopSeq && isNum(h.startT)) {
      lastHopSeq = h.seq;
      if (isHost || clock.locked) {
        const l = clock.now(t3) - h.startT;
        if (isNum(l) && l > -500 && l < 5000) {
          late.push(Math.max(0, l));
          if (late.length > LATE_SAMPLES) late.shift();
          const peak = late.reduce((a, b) => (b > a ? b : a), 0);
          delayTarget = Math.min(D_INTERP_MAX_MS, Math.max(D_INTERP_MIN_MS, peak + 35));
        }
      }
      hops.push(h);
      hops.sort((a, b) => a.startT - b.startT);
      if (hops.length > HOP_BUFFER) hops.splice(0, hops.length - HOP_BUFFER);
    }
    // chirp
    const cs = isNum(node.chirpSeq) ? node.chirpSeq : 0;
    if (lastChirpSeen == null || first) lastChirpSeen = cs;
    else if (cs > lastChirpSeen) {
      lastChirpSeen = cs;
      try { onPartnerChirp?.({ id: partnerId, name: LIVE_NAMES[partnerId], chirpSeq: cs, lane: node.chirp?.lane ?? null, x: node.chirp?.x ?? null }); } catch { /* ignore */ }
    }
    if (status === 'waiting' || status === 'stale') setStatus(isHost || clock.locked ? 'live' : 'syncing');
    if (!isHost && !clock.locked && !ping && connected) startPingBurst();
  }

  function onRoom(r) {
    room = decodeRoom(r);
    if (room?.host) {
      const hostNow = room.host === me;
      if (hostNow !== isHost) {
        isHost = hostNow;
        if (isHost) clock.setHost(); else { clock.reset(); if (pNode) startPingBurst(); }
      }
    }
    try { onRoomChange?.(room); } catch { /* ignore */ }
  }

  async function connect({ mountain = 'k2', seed = null, isHost: host = false } = {}) {
    if (connected || status === 'connecting') return connected;
    if (forceNull) { setStatus(qaMode ? 'qa' : 'off'); return false; }
    if (isOffline()) { setStatus('offline'); return false; }
    // fresh transport per attempt (an injected test transport is reused); recovers after an earlier fallBack()
    tp = transport || new FirebaseLiveTransport({ dbUrl });
    const gen = ++connectGen, myTp = tp;
    const live = (fn) => (...a) => { if (gen === connectGen) fn(...a); };
    setStatus('connecting');
    isHost = !!host;
    if (isHost) clock.setHost(); else clock.reset();
    wantRoom = isHost ? { host: me, mountain, seed: seed == null ? null : String(seed), updatedAt: Date.now() } : null;
    myTp.onPartner(live(onPartnerNode));
    myTp.onRoom(live(onRoom));
    myTp.onStatus(live((s) => {
      if (s === 'connected') { if (!connected) return; setStatus(pNode ? (isHost || clock.locked ? 'live' : 'syncing') : 'waiting'); }
      else if (s === 'disconnected') { if (connected) setStatus('reconnecting'); }
      else if (s === 'error') { fallBack(); }
    }));
    let ok = false;
    try { ok = await myTp.connect({ playerId: me, partnerId }); } catch { ok = false; }
    if (gen !== connectGen) { // toggled off / profile switched / failed while connecting: publish nothing
      if (ok) { try { myTp.disconnect(); } catch { /* ignore */ } }
      return false;
    }
    if (!ok) { fallBack(); return false; }
    connected = true;
    setStatus(pNode ? 'syncing' : 'waiting');
    if (isHost && tp.setRoom(wantRoom)) writes++;
    mine.mode = mine.mode || 'title';
    write({ id: me, mode: mine.mode, chirpSeq: myChirp, chirp: chirpNode(), ...(mine.outfit ? { outfit: mine.outfit } : {}) });
    if (pNode && !isHost) startPingBurst();
    if (pNode && (isHost || clock.locked)) setStatus('live');
    return true;
  }
  function fallBack() {
    connectGen++;
    try { tp.disconnect(); } catch { /* ignore */ }
    tp = new NullLiveTransport(); // the next explicit connect() builds a fresh transport again
    connected = false; resetPartnerSession();
    setStatus('offline');
  }
  function disconnect() {
    const wasConnecting = status === 'connecting';
    connectGen++;
    if (connected || wasConnecting) { try { tp.disconnect(); } catch { /* ignore */ } }
    connected = false; resetPartnerSession(); room = null;
    setStatus(forceNull ? (qaMode ? 'qa' : 'off') : 'off');
  }

  function sendHop(pkt) {
    if (!connected || !pkt) return false;
    const h = {
      seq: ++mySeq,
      fromLane: Number(pkt.fromLane) || 0, fromX: Number(pkt.fromX) || 0,
      toLane: Number(pkt.toLane) || 0, toX: Number(pkt.toX) || 0,
      fromLadderRelX: isNum(pkt.fromLadderRelX) ? pkt.fromLadderRelX : null,
      toLadderRelX: isNum(pkt.toLadderRelX) ? pkt.toLadderRelX : null,
      startT: isNum(pkt.startT) ? pkt.startT : clock.now(),
      dur: isNum(pkt.dur) && pkt.dur > 0 ? Math.min(2, pkt.dur) : HOP_DUR_S,
      axe: pkt.axe ?? null,
      mode: MODES.has(pkt.mode) ? pkt.mode : (mine.mode || 'climbing'),
      chirpSeq: myChirp,
      spirit: !!(pkt.spirit ?? mine.spirit),
    };
    const patch = { hop: h };
    if (h.mode !== mine.mode) { mine.mode = h.mode; patch.mode = h.mode; }
    if (h.spirit !== mine.spirit) { mine.spirit = h.spirit; patch.spirit = h.spirit; }
    if (pkt.outfit && JSON.stringify(pkt.outfit) !== JSON.stringify(mine.outfit)) { mine.outfit = clone(pkt.outfit); patch.outfit = mine.outfit; }
    return write(patch);
  }
  function sendChirp(pos = null) {
    myChirp++;
    if (!connected) return false;
    if (pos && isNum(pos.lane) && isNum(pos.x)) chirpPos = { lane: pos.lane, x: pos.x };
    return write({ chirpSeq: myChirp, chirp: chirpNode() });
  }
  // Only writes fields that actually changed (0 Hz idle writes).
  function sendState(patch = {}) {
    const out = {};
    if (patch.mode != null && MODES.has(patch.mode) && patch.mode !== mine.mode) { mine.mode = patch.mode; out.mode = patch.mode; }
    if (patch.spirit != null && !!patch.spirit !== mine.spirit) { mine.spirit = !!patch.spirit; out.spirit = mine.spirit; }
    if (patch.axe !== undefined && patch.axe !== mine.axe) { mine.axe = patch.axe; out.axe = patch.axe; }
    if (patch.outfit && JSON.stringify(patch.outfit) !== JSON.stringify(mine.outfit)) { mine.outfit = clone(patch.outfit); out.outfit = mine.outfit; }
    // lobby + shared-run fields: null clears them on the server
    let tgDirty = false;
    for (const k of TG_KEYS) {
      if (!(k in patch)) continue;
      const v = patch[k] ?? null;
      if (JSON.stringify(v) === JSON.stringify(mine[k] ?? null)) continue;
      mine[k] = clone(v); tgDirty = true;
    }
    if (tgDirty) out.chirp = chirpNode();
    if (!Object.keys(out).length || !connected) return false;
    return write(out);
  }

  const partnerActive = () => !!pNode && !RESTING_MODES.includes(pNode.mode);
  function tick(nowMs = now()) {
    tp.pump?.(nowMs);
    clock.tick(nowMs);
    if (!connected) return;
    // ping retry/timeout (a lost pong never stalls the burst)
    if (ping && nowMs - ping.sentAt > PING_TIMEOUT_MS) sendNextPing();
    const active = ACTIVE_MODES.includes(mine.mode);
    if (active && pNode && !isHost && !ping && clock.locked && nowMs - lastSyncAt > RESYNC_MS) startPingBurst();
    if (active && nowMs - lastWriteAt >= HEARTBEAT_MS) write({ hb: Math.round(clock.now(nowMs)) });
    // stale TTL: only an actively climbing partner is expected to talk; a resting one stays quiet by design
    if (pNode && partnerActive() && nowMs - lastRecvAt > STALE_TTL_MS) { if (status !== 'stale') setStatus('stale'); }
  }

  // Partner snapshot for this frame. simT: my sim time, or a function(lane) → that lane's sim clock.
  function samplePartner(world, nowMs = now(), simT = 0) {
    if (!connected || !pNode) return { ...SNAPSHOT_OFF, id: partnerId, name: LIVE_NAMES[partnerId] || null };
    const stale = partnerActive() && nowMs - lastRecvAt > STALE_TTL_MS;
    const mode = MODES.has(pNode.mode) ? pNode.mode : 'climbing';
    const lt = (n) => (typeof simT === 'function' ? simT(n) : simT);
    // slew the adaptive delay: grow at ≤ 0.25 ms/ms (brief slow-mo), shrink at ≤ 0.03 ms/ms (imperceptible)
    if (lastDelayAt != null) {
      const dt = Math.max(0, Math.min(100, nowMs - lastDelayAt)), d = delayTarget - delayCur;
      delayCur += d > 0 ? Math.min(d, dt * 0.25) : Math.max(d, -dt * 0.03);
    }
    lastDelayAt = nowMs;
    const tR = clock.now(nowMs) - delayCur; // render time in the partner's (synced) timeline
    let h = null;
    for (let i = hops.length - 1; i >= 0; i--) if (hops[i].startT <= tR) { h = hops[i]; break; }
    let u = 1;
    if (!h && hops.length) { h = hops[0]; u = 0; } // buffer still in the future: hold at its start, never extrapolate
    else if (h) u = clamp01((tR - h.startT) / (h.dur * 1000));
    // drop packets that are fully played and superseded
    while (hops.length > 2 && hops[1].startT <= tR) hops.shift();
    let lane = 0, x = 0, laneInt = 0, hopSeq = 0;
    if (h) {
      hopSeq = h.seq;
      // only touch the world for ladder frames (a far-behind partner must not regenerate evicted lanes)
      const fromObj = isNum(h.fromLadderRelX) ? world?.getLane?.(h.fromLane) : null;
      const toObj = isNum(h.toLadderRelX) ? world?.getLane?.(h.toLane) : null;
      const fx = isNum(h.fromLadderRelX) ? resolveLadderWorldX(fromObj, h.fromLadderRelX, lt(h.fromLane)) : h.fromX;
      const tx = isNum(h.toLadderRelX) ? resolveLadderWorldX(toObj, h.toLadderRelX, lt(h.toLane)) : h.toX;
      const a = isNum(fx) ? fx : h.fromX, b = isNum(tx) ? tx : h.toX;
      // a ladder frame can wrap across ±13 between endpoints: interpolate the short way
      let d = b - a; if (d > WRAP / 2) d -= WRAP; else if (d < -WRAP / 2) d += WRAP;
      x = u >= 1 ? b : a + d * u;
      lane = h.fromLane + (h.toLane - h.fromLane) * u;
      laneInt = u >= 0.5 ? h.toLane : h.fromLane;
    }
    return {
      connected: !stale, stale, id: partnerId, name: LIVE_NAMES[partnerId],
      lane, laneInt, x, hopU: u, mode,
      axe: pNode.axe ?? h?.axe ?? null,
      spirit: !!(pNode.spirit ?? h?.spirit),
      brace: !!pNode.brace,
      rope: isNum(pNode.rope) ? pNode.rope : 0, // «Вместе» shared rope stack: the partner's share
      chirpSeq: isNum(pNode.chirpSeq) ? pNode.chirpSeq : 0,
      outfit: pNode.outfit || null,
      resting: mode === 'paused' || mode === 'camp' || mode === 'title',
      hopSeq,
      placed: !!h, // false until the first hop packet (send a zero-length hop from == to on connect / camp start)
    };
  }

  // host only: propose the next shared run (both climbers start it at startAt on the host clock)
  function proposeRun({ runId, seed, band = 0, startAt } = {}) {
    if (!connected || !isHost || !isNum(runId) || seed == null || !isNum(startAt)) return false;
    const r = { host: me, mountain: 'k2', seed: `tg|${Math.round(runId)}|${Math.round(startAt)}|${Number(band) || 0}|${String(seed)}`, updatedAt: Date.now() };
    const ok = tp.setRoom(r);
    if (ok) writes++;
    return ok;
  }

  return {
    connect, disconnect, sendHop, sendChirp, sendState, tick, samplePartner, proposeRun,
    getPartnerNode: () => pNode,
    partnerStale: (nowMs = now()) => !!pNode && partnerActive() && nowMs - lastRecvAt > STALE_TTL_MS,
    getInterpDelay: () => delayCur,
    getStatus: () => status,
    getRoomSeed: () => (room?.seed ?? null),
    getRoom: () => room,
    getWriteCount: () => writes,
    isConnected: () => connected,
    isHost: () => isHost,
    clock,
    get transport() { return tp; },
    get playerId() { return me; },
    get partnerId() { return partnerId; },
  };
}
