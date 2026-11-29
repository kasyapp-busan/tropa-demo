// Persistent per-device state (localStorage, always wrapped in try/catch).
const KEY = 'tropa.v1';
const DEFAULTS = {
  best: 0,                 // best lane ever
  bestDaily: {},           // date → best lane on «Маршрут дня»
  tokens: 0,               // prayer-flag tokens in the bank
  litter: 0,               // «Чистая гора» total
  runs: 0,
  unlocked: [],            // wardrobe item ids / character ids unlocked beyond defaults
  outfit: null,            // selection overrides
  character: 'arailym',
  settings: { sound: true, motion: true, checkpoints: false },
  checkpoints: {},         // mode → { seed, lane, name } (only used when settings.checkpoints is on)
  lastGift: 0,             // timestamp of the last free gift
  lastMorningGift: '',     // date string of the last morning gift
  mode: 'daily',           // 'daily' | 'free'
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
