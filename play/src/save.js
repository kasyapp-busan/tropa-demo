// Persistent per-device state (localStorage, always wrapped in try/catch).
// Arailym (default) keeps the original 'tropa.v1' key so existing progress is 100% preserved.
// Kasym gets an isolated 'tropa.v1.kasym' slot so switching profiles never clobbers her save.
import { K2_RESET_KEY, wipeK2 } from './k2reset.js';

const PROFILE_KEY = 'tropa.me';
const VALID_PROFILES = ['arailym', 'kasym'];
const keyFor = (p) => (p === 'kasym' ? 'tropa.v1.kasym' : 'tropa.v1');

const DEFAULTS = {
  best: 0,                 // best lane ever on Everest
  bestK2: 0,               // best lane ever on K2
  bestDaily: {},           // date → best lane on «Маршрут дня»
  tokens: 0,               // prayer-flag tokens in the bank
  litter: 0,               // «Чистая гора» total
  litterMilestones: [],    // triggered Base Camp karma milestones (10, 25, 50)
  runs: 0,
  unlocked: [],            // wardrobe item ids / character ids unlocked beyond defaults
  outfit: null,            // selection overrides (active character)
  outfitsByChar: {},       // per-character outfit overrides (arailym, kasym, sherpa, yak, dog)
  character: 'arailym',
  settings: { sound: true, motion: true, checkpoints: false, ghosts: false, calmView: true },
  checkpoints: {},         // Everest: mode → { seed, lane, name }
  checkpointsK2: null,     // K2: { seed, lane, name, band }
  lastGift: 0,             // timestamp of the last free gift
  lastMorningGift: '',     // date string of the last morning gift
  mode: 'daily',           // Everest: 'daily' | 'free' (K2 is always fresh every run)
  mountain: 'everest',     // 'everest' | 'k2'
  theme: 'alpine',         // 'alpine' | 'after_dark' | 'alpenglow' | 'aurora'
  startCp: { everest: 0, k2: 0 }, // chosen checkpoint band index in main menu (0 = Base Camp)
  badges: [],              // unlocked expedition badges
  summitPostcardAt: 0,     // timestamp when twin flags were planted on Everest summit
  summitAt: 0,             // timestamp of the first Everest summit
  summitRuns: 0,           // how many runs it took to reach the summit the first time
  summitFound: [],         // summit secrets found: book, scope, tripod, lungta, partner
  summitV2Seen: false,     // one-time "the summit has new things" welcome shown
  ghost: { everest: null, k2: null }, // best run trace: [[lane, x, t], ...]
  seenIntro: false,
  k2Tutorial: true,        // K2 just-in-time visual tutorial pop-ups (auto-ON first run, toggleable on K2 title)
  k2TutSeen: [],           // subset of ['crate', 'hook', 'stabilize', 'vault'] already shown
  eggs: [],                // found Easter egg ids
  k2ResetV1: 1,            // one-time wipe of pre-3600m K2 test stats
  k2ResetV2: 1,
  [K2_RESET_KEY]: 1,
};

function detectProfile() {
  try {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('me') : null;
    if (VALID_PROFILES.includes(q)) {
      localStorage.setItem(PROFILE_KEY, q);
      return q;
    }
    const stored = localStorage.getItem(PROFILE_KEY);
    if (VALID_PROFILES.includes(stored)) return stored;
  } catch { /* private mode / node */ }
  return 'arailym';
}

function loadProfile(p) {
  let d = structuredClone(DEFAULTS);
  if (p === 'kasym') d.character = 'kasym';
  try {
    const raw = localStorage.getItem(keyFor(p));
    if (raw) d = { ...d, ...JSON.parse(raw) };
  } catch { /* private mode etc. */ }
  // migrate: the owner's flag egg was once keyed 'kass' (his name is Касым)
  if (Array.isArray(d.eggs)) d.eggs = d.eggs.map((e) => (e === 'kass' ? 'kasym' : e));
  // one-time K2 progress wipes (see k2reset.js) so old browser caches never re-push wiped K2 progress
  if (!d[K2_RESET_KEY]) {
    wipeK2(d);
    try { localStorage.setItem(keyFor(p), JSON.stringify(d)); } catch { /* ignore */ }
  }
  return d;
}

let activeProfile = detectProfile();
try {
  if (typeof location !== 'undefined') {
    const sp = new URLSearchParams(location.search);
    if (sp.get('resync') === '1') {
      localStorage.removeItem(keyFor(activeProfile));
      sp.delete('resync');
      const qs = sp.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
    }
  }
} catch { /* private mode / node */ }
let data = loadProfile(activeProfile);
const listeners = new Set();

export const save = {
  get: () => data,
  profile: () => activeProfile,
  rival: () => (activeProfile === 'kasym' ? 'arailym' : 'kasym'),
  hasChosenProfile() {
    try {
      const stored = localStorage.getItem(PROFILE_KEY);
      if (VALID_PROFILES.includes(stored)) return true;
      if (localStorage.getItem('tropa.v1') || localStorage.getItem('tropa.v1.kasym')) return true;
    } catch { /* ignore */ }
    return false;
  },
  setProfile(p) {
    if (!VALID_PROFILES.includes(p)) return activeProfile;
    try { localStorage.setItem(PROFILE_KEY, p); } catch { /* ignore */ }
    if (p === activeProfile) return activeProfile;
    activeProfile = p;
    data = loadProfile(activeProfile);
    return activeProfile;
  },
  set(patch, { silent = false } = {}) {
    Object.assign(data, patch);
    this.flush();
    if (!silent) for (const fn of listeners) fn(data, patch);
  },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  flush() { try { localStorage.setItem(keyFor(activeProfile), JSON.stringify(data)); } catch { /* ignore */ } },
  reset() { data = structuredClone(DEFAULTS); this.flush(); },
};
