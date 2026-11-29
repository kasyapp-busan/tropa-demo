// Persistent per-device state (localStorage, always wrapped in try/catch).
const KEY = 'tropa.v1';
const DEFAULTS = {
  best: 0,                 // best lane ever on Everest
  bestK2: 0,               // best lane ever on K2
  bestDaily: {},           // date → best lane on «Маршрут дня»
  tokens: 0,               // prayer-flag tokens in the bank
  litter: 0,               // «Чистая гора» total
  runs: 0,
  unlocked: [],            // wardrobe item ids / character ids unlocked beyond defaults
  outfit: null,            // selection overrides
  character: 'arailym',
  settings: { sound: true, motion: true, checkpoints: false },
  checkpoints: {},         // Everest: mode → { seed, lane, name }
  checkpointsK2: null,     // K2: { seed, lane, name, band }
  lastGift: 0,             // timestamp of the last free gift
  lastMorningGift: '',     // date string of the last morning gift
  mode: 'daily',           // Everest: 'daily' | 'free' (K2 is always fresh every run)
  mountain: 'everest',     // 'everest' | 'k2'
  theme: 'alpine',         // 'alpine' | 'after_dark' | 'alpenglow' | 'aurora'
  startCp: { everest: 0, k2: 0 }, // chosen checkpoint band index in main menu (0 = Base Camp)
  badges: [],              // unlocked expedition badges
  ghost: { everest: null, k2: null }, // best run trace: [[lane, x, t], ...]
  seenIntro: false,
  eggs: [],                // found Easter egg ids
};

let data = structuredClone(DEFAULTS);
try {
  const raw = localStorage.getItem(KEY);
  if (raw) data = { ...structuredClone(DEFAULTS), ...JSON.parse(raw) };
} catch { /* private mode etc. */ }
// migrate: the owner's flag egg was once keyed 'kass' (his name is Касым)
if (Array.isArray(data.eggs)) data.eggs = data.eggs.map((e) => (e === 'kass' ? 'kasym' : e));

export const save = {
  get: () => data,
  set(patch) { Object.assign(data, patch); this.flush(); },
  flush() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* ignore */ } },
  reset() { data = structuredClone(DEFAULTS); this.flush(); },
};
