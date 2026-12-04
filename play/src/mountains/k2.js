// K2 (Chogori — Abruzzi Spur) mountain adapter: 1,200-lane / 6-chapter / 5-camp adventure.
// 16 hand-authored 6–14-lane encounter chunks, 4-state wave director (Build → Peak → Fade → Relax),
// silhouette contrast rule, 4 chunk-aligned forks, and baseline-WASD-solvable border invariants.
// Pure deterministic logic (no three.js, no imports from world.js).
import { makeRng } from '../rng.js';

export const K2_BASE_ALT = 3600;
export const K2_SUMMIT_ALT = 8611;
export const K2_SUMMIT_LANE = 1200;
export const K2_SUMMIT_TOP = 1208; // interactive K2 summit plateau: 1200..1208, open sky above
export const K2_M_PER_LANE = (K2_SUMMIT_ALT - K2_BASE_ALT) / K2_SUMMIT_LANE; // ≈ 4.18 m
export const K2_O2_FROM = 800;     // Chapter 5: Death Zone & The Bottleneck (above Camp IV)
export const K2_O2_STEP = 8;
export const K2_SUNRISE_FROM = 1175; // Final 25 lanes: golden sunrise break before the summit
export const K2_CHUNK_SIZE = 10;   // Chunk alignment unit for fork invalidation

export const K2_QUEUE_LANES = new Set([1152, 1154, 1156]);
export const K2_QUEUE_GAPS = new Set([1151, 1153, 1155, 1157]);

const WEATHER = [['clear', 7], ['calm', 5], ['warn', 2.5], ['whiteout', 9]];
const WEATHER_PERIOD = WEATHER.reduce((a, [, d]) => a + d, 0);

// 6 Kishōtenketsu chapters across 1,200 lanes
export const K2_CHAPTERS = [
  { id: 'baltoro_approach',      chapter: 1, name: 'Ледник Балторо',              from: 0,    to: 180,  campBand: 1 },
  { id: 'abruzzi_chimney',       chapter: 2, name: 'Ребро Абруцци и Дымоход',     from: 180,  to: 380,  campBand: 2 },
  { id: 'black_pyramid',         chapter: 3, name: 'Чёрная пирамида',             from: 380,  to: 580,  campBand: 3 },
  { id: 'shoulder_icefields',    chapter: 4, name: 'Плечо и Ледяные поля',        from: 580,  to: 800,  campBand: 4 },
  { id: 'death_zone_bottleneck', chapter: 5, name: 'Зона смерти и Горлышко',      from: 800,  to: 1020, campBand: 5 },
  { id: 'traverse_sunrise_push', chapter: 6, name: 'Траверс и рассветный штурм',  from: 1020, to: 1200, campBand: null },
];

// Base biome spans aligned strictly with the 6 Kishōtenketsu chapters (0, 180, 380, 580, 800, 1020, 1200).
export const K2_BASE_BIOMES = [
  { id: 'k2_base',        name: 'Базовый лагерь K2',   from: -8,   to: 60,   sky: 'k2_day',  ground: 'moraine',  chapter: 1 },
  { id: 'abruzzi',        name: 'Морена Балторо',      from: 61,   to: 180,  sky: 'k2_day',  ground: 'obsidian', chapter: 1 },
  { id: 'house_chimney',  name: 'Дымоход Хауса',       from: 181,  to: 380,  sky: 'dawn',    ground: 'granite',  chapter: 2 },
  { id: 'black_pyramid',  name: 'Чёрная пирамида',     from: 381,  to: 580,  sky: 'ridge',   ground: 'obsidian', chapter: 3 },
  { id: 'serac_field',    name: 'Плечо K2',            from: 581,  to: 800,  sky: 'k2_dusk', ground: 'blueice',  chapter: 4 },
  { id: 'bottleneck',     name: 'Бутылочное горлышко', from: 801,  to: 1020, sky: 'night',   ground: 'deepice',  chapter: 5 },
  { id: 'traverse_ridge', name: 'Траверс K2',          from: 1021, to: 1199, sky: 'k2_dusk', ground: 'traverse', chapter: 6 },
  { id: 'k2_summit',      name: 'Вершина K2',          from: 1200, to: 1240, sky: 'sunrise', ground: 'snow',     camp: true, chapter: 6 },
];

// 5 K2 camp bands mapping 1-to-1 to k2_1..k2_5 gift keys (each owns a 3-lane camp before chapter end).
export const K2_CHECKPOINT_BANDS = [
  { band: 1, chapter: 1, at: 174, jitter: [-6, 4], variants: [
    { name: 'Лагерь I · Балторо', style: 'tents' },
    { name: 'Лагерь I · Ребро', style: 'bivouac' },
    { name: 'Лагерь I · Карниз', style: 'ledge' },
  ] },
  { band: 2, chapter: 2, at: 374, jitter: [-8, 4], variants: [
    { name: 'Лагерь II', style: 'tents' },
    { name: 'Лагерь II · Дымоход', style: 'bivouac' },
    { name: 'Лагерь II · Карман', style: 'shrine' },
  ] },
  { band: 3, chapter: 3, at: 574, jitter: [-8, 4], variants: [
    { name: 'Лагерь III', style: 'tents' },
    { name: 'Лагерь III · Пирамида', style: 'ledge' },
    { name: 'Лагерь III · Бивак', style: 'bivouac' },
  ] },
  { band: 4, chapter: 4, at: 794, jitter: [-8, 4], variants: [
    { name: 'Лагерь IV · Плечо', style: 'tents' },
    { name: 'Лагерь IV · Бивак', style: 'bivouac' },
    { name: 'Лагерь IV · Плато', style: 'ledge' },
  ] },
  { band: 5, chapter: 5, at: 1014, jitter: [-6, 4], variants: [
    { name: 'Лагерь V · Высотный', style: 'bivouac' },
    { name: 'Лагерь V · Штурмовой', style: 'tents' },
    { name: 'Лагерь V · Горлышко', style: 'ledge' },
  ] },
];

// Early guaranteed hard-gate encounter lanes (Crate & Hook in lanes 5–49; Stabilize & Vault in lanes 50–80)
export const K2_PRACTICE_LANES = {
  crateLead: 11,
  crate: 12,
  crateExit: 13,
  hookLead: 23,
  hook: 24,
  hookExit: 25,
  stabilizeLead: 53,
  stabilize: 54,
  stabilizeExit: 55,
  vaultLead: 67,
  vault: 68,
  vaultExit: 69,
};
export const K2_HAZARD_GATE_FROM = 50; // Wind, glassy slides, fragile cornices, and Pick-Vault walls enter at lanes 50–80

// 3D Meso-Weenie Landmarks placed off the playable edge across all 6 chapters
export const K2_LANDMARKS = [
  { lane: 36,   kind: 'k2_baltoro_arch',   chapter: 1, name: 'Арка Балторо' },
  { lane: 112,  kind: 'k2_baltoro_arch',   chapter: 1, name: 'Каирны ледника' },
  { lane: 224,  kind: 'k2_chimney_slab',   chapter: 2, name: 'Плиты Дымохода Хауса' },
  { lane: 326,  kind: 'k2_chimney_slab',   chapter: 2, name: 'Щель Дымохода' },
  { lane: 420,  kind: 'k2_basalt_spire',   chapter: 3, name: 'Базальтовый шпиль' },
  { lane: 524,  kind: 'k2_basalt_spire',   chapter: 3, name: 'Монолит Пирамиды' },
  { lane: 630,  kind: 'k2_serac_wall',     chapter: 4, name: 'Ледяная стена Плеча' },
  { lane: 742,  kind: 'k2_serac_wall',     chapter: 4, name: 'Сераки Плеча' },
  { lane: 840,  kind: 'k2_bottleneck_arch', chapter: 5, name: 'Навес Горлышка' },
  { lane: 960,  kind: 'resting_climber',   chapter: 5, name: 'Привал в зоне смерти' },
  { lane: 1086, kind: 'k2_bottleneck_arch', chapter: 6, name: 'Ледяная арка траверса' },
  { lane: 1175, kind: 'k2_summit_beacon',  chapter: 6, name: 'Рассветный тур' },
  { lane: 1200, kind: 'k2_summit_beacon',  chapter: 6, name: 'Маяк вершины K2' },
];

// 16 Hand-Authored 6–14-lane Encounter Chunks with strict Border Invariants:
// - Every chunk starts (idx 0) and ends (idx len-1) on a calm safe/refuge buffer lane.
// - Never >3 deadly lanes in a row; never consecutive platform lanes (solid bank before & after every stream/crevasse).
// - Glassy ice slides always come in pairs (never 1-row orphans).
// - All 16 chunks carry distinct silhouettes so consecutive chunks never blur together.
// - Encodes the 3 systemic hazard interactions (boulder_shatter, gust_drift, snow_shelf) + Ch 2+ optional Frozen Cache dares.
const r = (type, waveState, extra = {}) => ({ type, waveState, ...extra });

export const K2_CHUNKS = [
  // 1. Baltoro Caravan (Ch 1, 8 lanes) — lively porter & yak approach rhythm
  {
    id: 'baltoro_caravan', name: 'Караван Балторо', chapters: [1], silhouette: 'caravan', wave: 'build',
    interaction: null, dare: false, tags: ['moraine', 'movers'],
    rows: [
      r('safe', 'relax'),
      r('porters', 'build'),
      r('yaks', 'build'),
      r('snowballs', 'peak'),
      r('safe', 'fade'),
      r('yaks', 'peak'),
      r('porters', 'fade'),
      r('safe', 'relax', { refuge: true }),
    ],
  },
  // 2. Glacial Ford (Ch 1–2, 8 lanes) — stream floes + wide-gap Hook chasm with guaranteed solid banks
  {
    id: 'glacial_ford', name: 'Ледниковый брод', chapters: [1, 2], silhouette: 'stream_ford', wave: 'build',
    interaction: null, dare: false, tags: ['void', 'ice'],
    rows: [
      r('safe', 'relax'),
      r('stream', 'build'),
      r('safe', 'fade'),
      r('porters', 'build'),
      r('safe', 'build'),
      r('stream', 'peak', { hardGate: 'hook' }),
      r('safe', 'fade'),
      r('safe', 'relax', { refuge: true }),
    ],
  },
  // 3. Moraine Crates (Ch 1–2, 8 lanes) — Frozen Crate barricade + Interaction #1 boulder_shatter
  {
    id: 'moraine_crates', name: 'Осыпь и ящики', chapters: [1, 2], silhouette: 'boulder_gate', wave: 'build',
    interaction: 'boulder_shatter', dare: false, tags: ['rock', 'crate'],
    rows: [
      r('safe_rock', 'relax'),
      r('snowballs', 'build'),
      r('chute', 'peak', { interaction: 'boulder_shatter', crate: 'supply', guaranteeCrate: true }),
      r('safe_rock', 'build'),
      r('safe_rock', 'peak', { hardGate: 'crate' }),
      r('snowballs', 'peak'),
      r('falling_rock', 'fade'),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 4. Abruzzi Gust Step (Ch 1–3, 9 lanes) — Exposed wind gale + gust-drifted snowballs
  {
    id: 'abruzzi_gust_step', name: 'Ветровая ступень', chapters: [1, 2, 3], silhouette: 'gust_alley', wave: 'peak',
    interaction: 'gust_drift', dare: false, tags: ['rock', 'wind'],
    rows: [
      r('safe_rock', 'relax'),
      r('wind', 'build', { shelter: true }),
      r('snowballs', 'peak', { interaction: 'gust_drift' }),
      r('climbers', 'peak'),
      r('rope', 'fade'),
      r('wind', 'peak', { hardGate: 'stabilize', exposedWind: true }),
      r('snowballs', 'peak', { interaction: 'gust_drift' }),
      r('falling_rock', 'fade'),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 5. Chimney Squeeze (Ch 2–3, 9 lanes) — House's Chimney narrow walls + full-width Pick-Vault barricade
  {
    id: 'chimney_squeeze', name: 'Щель Дымохода', chapters: [2, 3], silhouette: 'chimney_slot', wave: 'peak',
    interaction: null, dare: true, tags: ['rock', 'narrow'],
    rows: [
      r('safe_rock', 'relax'),
      r('climbers', 'build'),
      r('falling_rock', 'peak'),
      r('safe_rock', 'build'),
      r('safe_rock', 'peak', { hardGate: 'vault' }),
      r('safe_rock', 'fade', { narrow: true, crate: 'cache' }),
      r('falling_rock', 'peak'),
      r('snowballs', 'fade'),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 6. Glacier Mirror (Ch 2, 4, 9 lanes) — paired glassy ice slide into hazard + wide-gap Hook crevasse
  {
    id: 'glacier_mirror', name: 'Зеркало ледника', chapters: [2, 4], silhouette: 'ice_slide', wave: 'build',
    interaction: null, dare: true, tags: ['ice', 'void', 'slide'],
    rows: [
      r('safe_ice', 'relax'),
      r('slide', 'build'),
      r('slide', 'peak'),
      r('snowballs', 'peak'),
      r('safe_ice', 'fade'),
      r('safe_ice', 'build'),
      r('crevasse', 'peak', { hardGate: 'hook' }),
      r('safe_ice', 'fade', { crate: 'cache' }),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 7. Rockfall Gallery (Ch 2–4, 9 lanes) — Interaction #1: boulder chutes shatter crates & cornices
  {
    id: 'rockfall_gallery', name: 'Галерея камнепада', chapters: [2, 3, 4], silhouette: 'chute_cascade', wave: 'peak',
    interaction: 'boulder_shatter', dare: true, tags: ['rock', 'chute'],
    rows: [
      r('safe_rock', 'relax'),
      r('falling_rock', 'build'),
      r('chute', 'peak', { interaction: 'boulder_shatter', crate: 'supply', guaranteeCrate: true }),
      r('safe_rock', 'build'),
      r('safe_rock', 'peak', { hardGate: 'vault' }),
      r('safe_rock', 'fade', { crate: 'cache' }),
      r('chute', 'peak', { interaction: 'boulder_shatter', crate: 'supply', guaranteeCrate: true }),
      r('snowballs', 'fade'),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 8. Pyramid Switchback (Ch 3–4, 11 lanes) — Black Pyramid basalt walls, wind & chutes
  {
    id: 'pyramid_switchback', name: 'Серпантин Пирамиды', chapters: [3, 4], silhouette: 'basalt_spire', wave: 'peak',
    interaction: 'gust_drift', dare: true, tags: ['rock', 'wind', 'narrow'],
    rows: [
      r('safe_rock', 'relax'),
      r('climbers', 'build'),
      r('falling_rock', 'build'),
      r('wind', 'peak', { shelter: true }),
      r('safe_rock', 'fade', { narrow: true }),
      r('falling_rock', 'peak'),
      r('chute', 'peak'),
      r('wind', 'peak', { hardGate: 'stabilize', exposedWind: true }),
      r('snowballs', 'fade', { interaction: 'gust_drift' }),
      r('rope', 'fade', { crate: 'cache' }),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 9. Cornice Knife (Ch 3–5, 8 lanes) — Interaction #3: anchor snow-shelf clear + fragile ridge
  {
    id: 'cornice_knife', name: 'Нож карниза', chapters: [3, 4, 5], silhouette: 'cornice_ridge', wave: 'peak',
    interaction: 'snow_shelf', dare: true, tags: ['rock', 'ridge', 'shelf'],
    rows: [
      r('safe_rock', 'relax'),
      r('falling_rock', 'build'),
      r('wind', 'peak', { shelter: true }),
      r('safe_rock', 'fade', { fragile: true, snowShelf: true, interaction: 'snow_shelf', crate: 'cache' }),
      r('climbers', 'peak'),
      r('falling_rock', 'peak'),
      r('wind', 'fade', { shelter: true }),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 10. Prayer Terrace (Ch 1, 3, 4, 7 lanes) — rhythmic anti-fatigue breather terrace
  {
    id: 'prayer_terrace', name: 'Терраса флажков', chapters: [1, 3, 4], silhouette: 'prayer_arch', wave: 'fade',
    interaction: null, dare: false, tags: ['breather', 'pass'],
    rows: [
      r('safe', 'relax', { refuge: true }),
      r('sherpas', 'build'),
      r('yaks', 'build'),
      r('safe', 'fade', { crate: 'supply' }),
      r('porters', 'peak'),
      r('snowballs', 'fade'),
      r('safe', 'relax', { refuge: true }),
    ],
  },
  // 11. Shoulder Bridges (Ch 4–5, 11 lanes) — wide crevasse ladders & gust-drifted glacial floes with clean banks
  {
    id: 'shoulder_bridges', name: 'Мосты Плеча', chapters: [4, 5], silhouette: 'crevasse_bridge', wave: 'peak',
    interaction: 'gust_drift', dare: true, tags: ['ice', 'void'],
    rows: [
      r('safe_ice', 'relax'),
      r('crevasse', 'build'),
      r('safe_ice', 'fade'),
      r('falling_ice', 'build'),
      r('safe_ice', 'build'),
      r('crevasse_wide', 'peak', { hardGate: 'hook' }),
      r('safe_ice', 'fade', { crate: 'cache' }),
      r('wind', 'peak', { hardGate: 'stabilize', exposedWind: true }),
      r('safe_ice', 'build'),
      r('stream', 'peak', { interaction: 'gust_drift' }),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 12. Serac Amphitheatre (Ch 4–6, 9 lanes) — Interaction #2: serac sweeps + wind-drifted snowballs
  {
    id: 'serac_amphitheatre', name: 'Амфитеатр сераков', chapters: [4, 5, 6], silhouette: 'serac_sweep', wave: 'peak',
    interaction: 'gust_drift', dare: true, tags: ['ice', 'serac', 'wind'],
    rows: [
      r('safe_ice', 'relax'),
      r('serac', 'build'),
      r('falling_ice', 'peak'),
      r('safe_ice', 'build'),
      r('safe_ice', 'peak', { hardGate: 'vault' }),
      r('safe_ice', 'fade', { crate: 'cache' }),
      r('wind', 'peak', { shelter: true }),
      r('snowballs', 'peak', { interaction: 'gust_drift' }),
      r('serac', 'fade'),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 13. Snow-Shelf Cascade (Ch 3–6, 8 lanes) — Interaction #3: snow-shelf anchor clear + supply crate
  {
    id: 'snow_shelf_cascade', name: 'Снежная полка', chapters: [3, 4, 5, 6], silhouette: 'snow_shelf', wave: 'build',
    interaction: 'snow_shelf', dare: false, tags: ['ice', 'shelf', 'crate'],
    rows: [
      r('safe_ice', 'relax'),
      r('falling_ice', 'build'),
      r('wind', 'peak', { shelter: true }),
      r('safe_ice', 'fade', { snowShelf: true, interaction: 'snow_shelf', crate: 'supply' }),
      r('falling_ice', 'peak'),
      r('serac', 'peak'),
      r('snowballs', 'fade'),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 14. Bottleneck Gauntlet (Ch 5–6, 12 lanes) — Death Zone headlamps, seracs, chutes & O2 breathers
  {
    id: 'bottleneck_gauntlet', name: 'Коридор Горлышка', chapters: [5, 6], silhouette: 'bottleneck_arch', wave: 'peak',
    interaction: 'boulder_shatter', dare: true, tags: ['night', 'serac', 'chute'],
    rows: [
      r('safe_ice', 'relax', { refuge: true }),
      r('headlamps', 'build'),
      r('falling_ice', 'build'),
      r('serac', 'peak'),
      r('rope', 'fade'),
      r('headlamps', 'peak'),
      r('chute', 'peak', { interaction: 'boulder_shatter', crate: 'supply', guaranteeCrate: true }),
      r('wind', 'peak', { hardGate: 'stabilize', exposedWind: true }),
      r('safe_ice', 'fade', { hardGate: 'crate' }),
      r('falling_ice', 'peak'),
      r('headlamps', 'fade'),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 15. Death Zone Traverse (Ch 5–6, 11 lanes) — High-altitude night rope traverse with cornices & drift
  {
    id: 'death_zone_traverse', name: 'Ночной траверс', chapters: [5, 6], silhouette: 'headlamp_line', wave: 'peak',
    interaction: 'gust_drift', dare: true, tags: ['night', 'shelf', 'wind'],
    rows: [
      r('safe_ice', 'relax'),
      r('headlamps', 'build'),
      r('falling_ice', 'peak'),
      r('serac', 'peak'),
      r('safe_ice', 'fade', { fragile: true, snowShelf: true, interaction: 'snow_shelf' }),
      r('headlamps', 'peak'),
      r('wind', 'peak', { shelter: true }),
      r('snowballs', 'peak', { interaction: 'gust_drift' }),
      r('rope', 'fade', { crate: 'cache' }),
      r('falling_ice', 'fade'),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 16. Sunrise Crest Push (Ch 6, 10 lanes) — Final rhythmic synthesis fading into sunrise catharsis
  {
    id: 'sunrise_crest_push', name: 'Штурм рассвета', chapters: [6], silhouette: 'sunrise_crest', wave: 'fade',
    interaction: null, dare: false, tags: ['night', 'sunrise', 'finale'],
    rows: [
      r('safe_ice', 'relax', { refuge: true }),
      r('headlamps', 'build'),
      r('falling_ice', 'build'),
      r('rope', 'fade'),
      r('snowballs', 'peak'),
      r('headlamps', 'peak'),
      r('falling_ice', 'peak'),
      r('safe_ice', 'fade', { crate: 'supply' }),
      r('snowballs', 'fade'),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
];

const K2_WELCOME_END = 4; // Tight 5-lane spawn runway (0..4); serious K2 pace starts at lane 5

const K2_WELCOME_RECIPE = [
  ['safe', 1],
  ['porters', 3],
  ['yaks', 3],
  ['snowballs', 2],
];

export const K2_RECIPES = {
  k2_base: [['safe', 2], ['porters', 3], ['yaks', 3], ['stream', 2], ['snowballs', 2], ['chute', 1]],
  abruzzi: [['rope', 2], ['falling_rock', 3], ['climbers', 3], ['snowballs', 2], ['safe_rock', 1], ['chute', 1], ['wind', 1]],
  house_chimney: [['safe_rock', 2], ['climbers', 3], ['falling_rock', 3], ['crevasse', 2], ['snowballs', 2], ['chute', 1], ['rope', 1]],
  black_pyramid: [['safe_rock', 1], ['falling_rock', 3], ['snowballs', 3], ['climbers', 2], ['wind', 2], ['chute', 1], ['serac', 1], ['rope', 1]],
  blue_glacier: [['safe_ice', 1], ['slide', 2], ['crevasse', 3], ['snowballs', 3], ['falling_ice', 3], ['serac', 1]],
  karakoram_ridge: [['rope', 1], ['falling_rock', 3], ['snowballs', 3], ['climbers', 3], ['wind', 2], ['chute', 1], ['safe_rock', 1]],
  prayer_pass: [['safe', 2], ['yaks', 3], ['sherpas', 3], ['porters', 3], ['snowballs', 2], ['stream', 1]],
  serac_field: [['safe_ice', 1], ['falling_ice', 3], ['snowballs', 3], ['crevasse_wide', 3], ['slide', 2], ['serac', 2]],
  bottleneck: [['safe_ice', 1], ['headlamps', 3], ['falling_ice', 3], ['snowballs', 2], ['chute', 1], ['serac', 2], ['wind', 1], ['rope', 1]],
  traverse_ridge: [['rope', 1], ['headlamps', 3], ['falling_ice', 3], ['snowballs', 3], ['serac', 2], ['wind', 1], ['safe_ice', 1]],
};

const K2_EXTRA_POOLS = {
  k2_base: ['snowballs', 'sherpas'],
  abruzzi: ['snowballs', 'falling_ice'],
  house_chimney: ['snowballs', 'sherpas'],
  black_pyramid: ['snowballs', 'crevasse'],
  blue_glacier: ['falling_rock', 'climbers'],
  karakoram_ridge: ['falling_ice', 'sherpas'],
  prayer_pass: ['climbers', 'falling_rock'],
  serac_field: ['climbers', 'falling_rock'],
  bottleneck: ['snowballs', 'falling_rock'],
  traverse_ridge: ['falling_rock', 'chute'],
};

const K2_PICKUPS = [
  ['token_flag', 0.032, 1],
  ['tea_thermos', 0.0064, 1],
  ['litter', 0.018, 4],
  ['sherpa_rope', 0.0028, 18],
  ['ice_axe_pickup', 0.0035, 36],
  ['crampons', 0.004, 60],
  ['o2_bottle', 0.01, K2_O2_FROM],
];

// Attach a non-enumerable .has(x) lookup to crate arrays so both Array consumers and k2actions.hasCrateAt work seamlessly.
function makeCrateList(items) {
  Object.defineProperty(items, 'has', {
    value(col) { return items.some((c) => !c.smashed && c.x === col); },
    enumerable: false,
    configurable: true,
  });
  return items;
}

export function k2AltitudeAt(lane) {
  return Math.round(K2_BASE_ALT + Math.max(0, Math.min(lane, K2_SUMMIT_LANE)) * K2_M_PER_LANE);
}

export function k2BiomeAt(lane) {
  for (const b of K2_BASE_BIOMES) if (lane >= b.from && lane <= b.to) return b;
  return lane < 0 ? K2_BASE_BIOMES[0] : K2_BASE_BIOMES[K2_BASE_BIOMES.length - 1];
}

export function k2ChapterAt(lane) {
  for (const ch of K2_CHAPTERS) if (lane >= ch.from && lane < ch.to) return ch;
  return lane < 0 ? K2_CHAPTERS[0] : K2_CHAPTERS[K2_CHAPTERS.length - 1];
}

export function k2O2TankSeconds(lane) {
  return 42 - 10 * Math.max(0, Math.min(1, (lane - K2_O2_FROM) / (K2_SUMMIT_LANE - K2_O2_FROM)));
}

function evalStormWeather(storms, lane, t) {
  let active = null;
  for (const st of storms) if (lane >= st.from && lane <= st.to) { active = st; break; }
  if (!active) return null;
  let p = ((t + active.phase) % WEATHER_PERIOD + WEATHER_PERIOD) % WEATHER_PERIOD;
  for (let i = 0; i < WEATHER.length; i++) {
    const [phase, d] = WEATHER[i];
    if (p < d) {
      let k = 0;
      if (phase === 'warn') k = 0.3 * (p / d);
      if (phase === 'whiteout') k = Math.min(1, 0.3 + 0.7 * p / 1.2, (d - p) / 1.5);
      const nextPhase = WEATHER[(i + 1) % WEATHER.length][0];
      return { phase, nextPhase, k, left: d - p, dur: d };
    }
    p -= d;
  }
  return { phase: 'calm', nextPhase: 'warn', k: 0, left: 0, dur: 1 };
}

function decoForK2(biome, silhouette = null) {
  if (silhouette === 'prayer_arch') return ['puja_chorten', 'prayer_pole', 'mani_stone', 'tent_yellow'];
  if (silhouette === 'caravan') return ['tent_orange', 'tent_yellow', 'mani_stone', 'gear_barrel', 'boulder_a'];
  if (silhouette === 'chimney_slot' || silhouette === 'basalt_spire') return ['slate_boulder', 'slate_boulder', 'boulder_c', 'rope_anchor'];
  if (silhouette === 'serac_sweep' || silhouette === 'bottleneck_arch' || silhouette === 'crevasse_bridge') return ['serac_tall', 'serac_tall', 'ice_block_a', 'ice_block_b'];
  if (silhouette === 'ice_slide' || silhouette === 'snow_shelf') return ['ice_block_a', 'ice_block_b', 'serac_tall'];
  if (silhouette === 'sunrise_crest') return ['crag_snow', 'prayer_pole', 'ice_block_b', 'boulder_a'];
  if (silhouette === 'gust_alley' || silhouette === 'cornice_ridge' || silhouette === 'chute_cascade') return ['slate_boulder', 'boulder_c', 'crag_snow'];
  if (biome === 'k2_base') return ['boulder_a', 'boulder_b', 'boulder_c', 'tent_orange', 'tent_yellow', 'prayer_pole', 'mani_stone'];
  if (biome === 'prayer_pass') return ['puja_chorten', 'mani_stone', 'prayer_pole', 'boulder_a', 'tent_yellow'];
  if (biome === 'blue_glacier' || biome === 'serac_field' || biome === 'bottleneck' || biome === 'traverse_ridge') return ['ice_block_a', 'ice_block_b', 'serac_tall', 'serac_tall'];
  if (biome === 'abruzzi' || biome === 'house_chimney' || biome === 'black_pyramid' || biome === 'karakoram_ridge') return ['slate_boulder', 'boulder_c', 'slate_boulder', 'ice_block_b'];
  return ['boulder_a', 'boulder_b', 'ice_block_a', 'serac_tall'];
}

function difficulty(lane) {
  // K2 assumes Everest mastery: starts at 50% (Camp III+ pace) on lane 0 and ramps smoothly to 110% by Death Zone (lane 800).
  return Math.min(1.10, 0.50 + 0.60 * Math.max(0, lane) / 800);
}

// Keep mid/high-altitude K2 projectile lanes intense yet readable, and give Hook chasms wider spaced floes/ladders.
function k2MoverSpecTransform(lane, type, spec, extra = null) {
  if (extra?.hookRequired && (type === 'stream' || type === 'crevasse' || type === 'crevasse_wide')) {
    return { ...spec, hookGap: true, len: type === 'stream' ? 1.85 : 2.2, gap: [3.2, 4.2], speed: [1.15, 1.55] };
  }
  if (type === 'falling_ice' && lane >= 580) {
    return { ...spec, speed: [2.2, 3.1], gap: [4.6, 7.6], group: [1, 1] };
  }
  if (type === 'falling_rock' && lane >= 380) {
    return { ...spec, speed: [2.1, 3.0], gap: [4.4, 7.2], group: [1, 1] };
  }
  if (type === 'snowballs' && lane >= 580) {
    return { ...spec, speed: [2.0, 2.9], gap: [4.2, 6.8], group: [1, 1] };
  }
  return spec;
}

export function alignToChunkBoundary(lane, chunkSize = K2_CHUNK_SIZE) {
  return Math.ceil(lane / chunkSize) * chunkSize;
}

// 4-state wave cycle: Build Up → Sustain Peak → Peak Fade → Relax
const WAVE_CYCLE = ['build', 'peak', 'fade', 'relax'];

// Fill a contiguous lane range [start..end] with hand-authored encounter chunks honoring:
// 1) Teach-before-test onboarding (no wind or slide rows at or before lane 85 Stabilize practice)
// 2) Chapter eligibility & optional fork branch bias (e.g., no crevasses on karakoram_ridge)
// 3) Strict silhouette contrast rule (never back-to-back same chunkId or same silhouette, including fork exits!)
// 4) 4-state wave pacing progression
function fillChunkSpan(chunkMap, start, end, rng, { branchBiome = null, prevRef, avoidEnd = null } = {}) {
  let cursor = start;
  let waveIdx = 0;
  let lastId = prevRef?.id || null;
  let lastSil = prevRef?.silhouette || null;

  const allowAtCursor = (c, cur) => {
    for (let i = 0; i < c.rows.length; i++) {
      const ln = cur + i;
      const row = c.rows[i];
      // Keep wind, glassy slides, fragile cornices, and Pick-Vault walls strictly at/after their 50–80 rollout!
      if (ln < K2_PRACTICE_LANES.stabilize && (row.type === 'wind' || row.type === 'slide' || row.fragile)) {
        return false;
      }
      if (ln < K2_PRACTICE_LANES.vault && row.hardGate === 'vault') {
        return false;
      }
      if (ln < K2_PRACTICE_LANES.crate && row.hardGate === 'crate') {
        return false;
      }
      if (ln < K2_PRACTICE_LANES.hook && row.hardGate === 'hook') {
        return false;
      }
    }
    return true;
  };

  while (cursor <= end) {
    const remaining = end - cursor + 1;
    if (remaining < 7) break; // tiny gap before forced anchor falls back cleanly to biome recipe

    const chapter = k2ChapterAt(cursor).chapter;
    const targetWave = WAVE_CYCLE[waveIdx % WAVE_CYCLE.length];

    let pool = K2_CHUNKS.filter((c) => c.rows.length <= remaining && c.chapters.includes(chapter) && allowAtCursor(c, cursor));
    if (!pool.length) pool = K2_CHUNKS.filter((c) => c.rows.length <= remaining && allowAtCursor(c, cursor));
    if (!pool.length) break;

    // Fork branch flavor filtering (e.g., Ridge has no crevasses; Glacier favors ice; Pass favors breathers/movers)
    if (branchBiome === 'karakoram_ridge') {
      const noVoid = pool.filter((c) => !c.tags.includes('void'));
      if (noVoid.length >= 2) pool = noVoid;
    } else if (branchBiome === 'blue_glacier' || branchBiome === 'serac_field') {
      const icy = pool.filter((c) => c.tags.includes('ice') || c.tags.includes('serac') || c.tags.includes('shelf') || c.tags.includes('night'));
      if (icy.length >= 2) pool = icy;
    } else if (branchBiome === 'prayer_pass') {
      const warm = pool.filter((c) => !c.tags.includes('void'));
      if (warm.length >= 2) pool = warm;
    }

    const noPrevClash = (c) => c.id !== lastId && c.silhouette !== lastSil;
    // If < 16 lanes remain after placing c, c could become the final chunk in this span (e.g. only 7 lanes left
    // and the sole 7-lane chunk clashes with c/avoidEnd), so enforce avoidEnd contrast strictly below 16!
    const noEndClash = (c) => !avoidEnd || (remaining - c.rows.length >= 16) || (c.id !== avoidEnd.id && c.silhouette !== avoidEnd.silhouette);

    // Strict silhouette contrast rule: NEVER pick same chunkId OR same silhouette back-to-back (including span exit!)
    let contrasted = pool.filter((c) => noPrevClash(c) && noEndClash(c));
    if (!contrasted.length) {
      contrasted = K2_CHUNKS.filter((c) => c.rows.length <= remaining && allowAtCursor(c, cursor) && noPrevClash(c) && noEndClash(c));
    }
    if (!contrasted.length) break;
    pool = contrasted;

    // Soft wave-director preference (keeps entropy high while steering Build → Peak → Fade)
    const waveMatch = targetWave === 'relax'
      ? pool.filter((c) => c.wave === 'fade' || c.wave === 'build')
      : pool.filter((c) => c.wave === targetWave);
    const chosen = (waveMatch.length && rng.chance(0.65)) ? rng.pick(waveMatch) : rng.pick(pool);

    for (let i = 0; i < chosen.rows.length; i++) {
      chunkMap.set(cursor + i, {
        chunkId: chosen.id,
        chunkName: chosen.name,
        silhouette: chosen.silhouette,
        chunkLaneIdx: i,
        chunkLen: chosen.rows.length,
        row: chosen.rows[i],
        chapter,
        interaction: chosen.rows[i].interaction || null,
      });
    }

    lastId = chosen.id;
    lastSil = chosen.silhouette;
    cursor += chosen.rows.length;
    waveIdx++;
  }
  if (prevRef) { prevRef.id = lastId; prevRef.silhouette = lastSil; }
}

// Build K2's randomized per-run biome table, 5 varying camps, 4 chunk-aligned forks, 16-chunk schedule, storms & avalanches.
function buildK2Layout(baseSeed) {
  const r = makeRng(baseSeed ^ 0x9e3779b9);

  // Mid-chapter optional biome swaps (disjoint from all 4 fork windows and 5 camp bands)
  const swapSpecs = [
    { from: 100, to: 158, choices: [
      { id: 'prayer_pass', name: 'Перевал Каракорума', sky: 'golden', ground: 'pass' },
      { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice' },
    ], p: 0.65 },
    { from: 314, to: 358, choices: [
      { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice' },
      { id: 'serac_field', name: 'Лабиринт сераков', sky: 'glacier', ground: 'ice' },
    ], p: 0.68 },
    { from: 514, to: 558, choices: [
      { id: 'karakoram_ridge', name: 'Нож Каракорума', sky: 'ridge', ground: 'obsidian' },
      { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice' },
    ], p: 0.68 },
    { from: 734, to: 778, choices: [
      { id: 'karakoram_ridge', name: 'Скальный гребень', sky: 'k2_dusk', ground: 'obsidian' },
      { id: 'prayer_pass', name: 'Алый перевал', sky: 'golden', ground: 'pass' },
    ], p: 0.64 },
    { from: 954, to: 998, choices: [
      { id: 'serac_field', name: 'Ледяной амфитеатр', sky: 'k2_dusk', ground: 'blueice' },
      { id: 'karakoram_ridge', name: 'Гребень Бутылочного', sky: 'night', ground: 'obsidian' },
    ], p: 0.64 },
  ];

  const baseOverrides = [];
  for (const s of swapSpecs) {
    if (r.chance(s.p)) {
      const pick = r.pick(s.choices);
      const padA = r.int(0, 6), padB = r.int(0, 6);
      baseOverrides.push({ ...pick, from: s.from + padA, to: s.to - padB });
    }
  }
  if (baseOverrides.length < 3) {
    for (const idx of [0, 2, 4]) {
      const sp = swapSpecs[idx];
      if (!baseOverrides.some((o) => o.from >= sp.from && o.to <= sp.to)) {
        baseOverrides.push({ ...r.pick(sp.choices), from: sp.from, to: sp.to });
      }
      if (baseOverrides.length >= 3) break;
    }
  }
  const forkOverrides = [];
  const overrides = [...baseOverrides];

  // 5 varying camps (k2_1..k2_5); each owns a 3-lane camp before its chapter's end
  const checkpointSpecs = K2_CHECKPOINT_BANDS.map((b) => {
    const v = r.pick(b.variants);
    const at = Math.max(40, Math.min(K2_SUMMIT_LANE - 30, b.at + r.int(b.jitter[0], b.jitter[1])));
    return { band: b.band, chapter: b.chapter, at, name: v.name, style: v.style };
  });
  const cpForced = new Set();
  const cpZone = new Map();
  for (const c of checkpointSpecs) {
    const baseB = k2BiomeAt(c.at);
    const campBiome = { id: 'k2_camp', name: c.name, sky: baseB.sky, ground: c.band % 2 ? 'snow' : 'moraine', camp: true, band: c.band, chapter: c.chapter };
    for (let k = 0; k < 3; k++) {
      cpForced.add(c.at + k);
      cpZone.set(c.at + k, campBiome);
    }
  }

  // 4 structural chunk-aligned route forks (Ch 2, Ch 3, Ch 4, Ch 5)
  const forks = [
    {
      idx: 0, chapter: 2, lane: 248, branchFrom: 250, len: 60, chosen: null,
      left:  { id: 'blue_glacier', name: 'Синий ледник', sky: 'glacier', ground: 'deepice', tag: '← Синий ледник · ×2 флажки', flagBonus: 2 },
      right: { id: 'karakoram_ridge', name: 'Нож Каракорума', sky: 'ridge', ground: 'obsidian', tag: 'Нож Каракорума · без трещин →', flagBonus: 1 },
    },
    {
      idx: 1, chapter: 3, lane: 448, branchFrom: 450, len: 60, chosen: null,
      left:  { id: 'serac_field', name: 'Лабиринт сераков', sky: 'glacier', ground: 'ice', tag: '← Сераки · снаряжение', flagBonus: 1, bonusGear: true },
      right: { id: 'prayer_pass', name: 'Алый перевал', sky: 'golden', ground: 'pass', tag: 'Алый перевал · ×2 флажки →', flagBonus: 2 },
    },
    {
      idx: 2, chapter: 4, lane: 668, branchFrom: 670, len: 60, chosen: null,
      left:  { id: 'blue_glacier', name: 'Ледяной карниз', sky: 'glacier', ground: 'deepice', tag: '← Ледяной карниз · снаряжение', flagBonus: 1, bonusGear: true },
      right: { id: 'karakoram_ridge', name: 'Гребень Плеча', sky: 'k2_dusk', ground: 'obsidian', tag: 'Гребень Плеча · ×2 флажки →', flagBonus: 2 },
    },
    {
      idx: 3, chapter: 5, lane: 888, branchFrom: 890, len: 60, chosen: null,
      left:  { id: 'serac_field', name: 'Ледяной кулуар', sky: 'night', ground: 'blueice', tag: '← Ледяной кулуар · снаряжение', flagBonus: 1, bonusGear: true },
      right: { id: 'karakoram_ridge', name: 'Ночной траверс', sky: 'night', ground: 'obsidian', tag: 'Ночной траверс · ×2 флажки →', flagBonus: 2 },
    },
  ];
  const forkByLane = new Map();
  const forkGateByLane = new Map();
  const forkReserved = new Set();
  for (const fk of forks) {
    forkByLane.set(fk.lane, fk);
    forkGateByLane.set(fk.lane + 1, fk);
    forkReserved.add(fk.lane);
    forkReserved.add(fk.lane + 1);
  }
  const practiceSet = new Set(Object.values(K2_PRACTICE_LANES));

  const avoidSpecial = (ln) => {
    let x = ln;
    while (
      cpForced.has(x) || cpForced.has(x + 1)
      || forkReserved.has(x) || forkReserved.has(x + 1)
      || practiceSet.has(x) || practiceSet.has(x + 1)
      || K2_QUEUE_LANES.has(x) || K2_QUEUE_GAPS.has(x)
    ) x++;
    return x;
  };

  // 3 avalanche sprints spaced across Ch 1, Ch 3, Ch 6 (keep 13-lane run-out clear of camps/forks/practice/queues)
  const avoidAval = (ln) => {
    let x = ln;
    for (let guard = 0; guard < 60; guard++) {
      let bad = false;
      for (let k = 0; k <= 13; k++) {
        const m = x + k;
        if (cpForced.has(m) || forkReserved.has(m) || practiceSet.has(m) || K2_QUEUE_LANES.has(m) || K2_QUEUE_GAPS.has(m)) {
          bad = true; break;
        }
      }
      if (!bad) return x;
      x++;
    }
    return avoidSpecial(ln);
  };
  const av1 = avoidAval(r.int(118, 146));
  const av2 = avoidAval(r.int(518, 546));
  const av3 = avoidAval(r.int(1055, 1105));
  const avalancheLanes = [av1, av2, av3];

  // 3 weather squall pockets spaced across Ch 2, Ch 4, Ch 6
  const st1From = r.int(316, 336);
  const st2From = r.int(600, 628);
  const st3From = r.int(1040, 1085);
  const storms = [
    { from: st1From, to: st1From + r.int(26, 36), phase: r.range(0, WEATHER_PERIOD) },
    { from: st2From, to: st2From + r.int(28, 38), phase: r.range(0, WEATHER_PERIOD) },
    { from: st3From, to: st3From + r.int(28, 40), phase: r.range(0, WEATHER_PERIOD) },
  ];

  // 5 supply caches (one per chapter 1..5, never colliding with camps/forks/practice/avalanches)
  const avSet = new Set(avalancheLanes);
  const avoidAll = (ln) => {
    let x = avoidSpecial(ln);
    while (avSet.has(x)) x = avoidSpecial(x + 1);
    return x;
  };
  const cacheLanes = new Set([
    avoidAll(r.int(58, 76)),
    avoidAll(r.int(218, 238)),
    avoidAll(r.int(405, 434)),
    avoidAll(r.int(610, 650)),
    avoidAll(r.int(828, 868)),
  ]);

  // Per-run enemy & lane recipe perturbation (for transition & welcome rows)
  const recipes = {};
  for (const [id, list] of Object.entries(K2_RECIPES)) {
    const mod = list.map(([t, w]) => [t, Math.max(1, Math.round(w * r.range(0.65, 1.55)))]);
    if (K2_EXTRA_POOLS[id] && r.chance(0.65)) mod.push([r.pick(K2_EXTRA_POOLS[id]), r.int(1, 2)]);
    recipes[id] = mod;
  }
  const speedMul = r.range(0.95, 1.08);

  // Build deterministic 16-chunk layout across open spans between forced anchors, strictly aligned at fork boundaries!
  const chunkMap = new Map();
  const blocked = new Set();
  for (let n = 0; n <= K2_WELCOME_END; n++) blocked.add(n);
  for (const n of practiceSet) blocked.add(n);
  for (const n of cpForced) blocked.add(n);
  for (const n of forkReserved) blocked.add(n);
  for (const n of cacheLanes) blocked.add(n);
  for (const n of avalancheLanes) blocked.add(n);
  for (const n of K2_QUEUE_LANES) blocked.add(n);
  for (const n of K2_QUEUE_GAPS) blocked.add(n);
  for (let n = K2_SUNRISE_FROM; n <= K2_SUMMIT_TOP; n++) blocked.add(n);

  // Fork branch boundary cuts ensure chunks NEVER straddle fk.branchFrom or fk.branchFrom + fk.len
  const hardCuts = new Set();
  for (const fk of forks) {
    hardCuts.add(fk.branchFrom);
    hardCuts.add(fk.branchFrom + fk.len);
  }

  const chunkRng = makeRng(baseSeed ^ 0x6c8e9cf5);
  const prevRef = { id: null, silhouette: null };
  let spanStart = -1;
  for (let n = K2_WELCOME_END + 1; n <= K2_SUNRISE_FROM; n++) {
    const isCut = blocked.has(n) || hardCuts.has(n) || n === K2_SUNRISE_FROM;
    if (isCut) {
      if (spanStart >= 0 && n - 1 >= spanStart) {
        fillChunkSpan(chunkMap, spanStart, n - 1, chunkRng, { prevRef });
      }
      spanStart = (!blocked.has(n) && n < K2_SUNRISE_FROM) ? n : -1;
    } else if (spanStart < 0) {
      spanStart = n;
    }
  }

  // 3D Meso-Weenie Landmarks map (lane -> landmark kind), snapped cleanly onto calm non-mover/non-platform lanes!
  const CALM_LANDMARK_TYPES = new Set(['safe', 'safe_ice', 'safe_rock', 'rope', 'camp']);
  const isCalmForLandmark = (ln) => {
    if (ln >= K2_SUMMIT_LANE) return true;
    if (ln === K2_SUNRISE_FROM) return true; // sunrise start is always safe_ice
    if (cpForced.has(ln) || cacheLanes.has(ln) || forkReserved.has(ln) || K2_QUEUE_GAPS.has(ln)) return true;
    const slot = chunkMap.get(ln);
    if (slot) return CALM_LANDMARK_TYPES.has(slot.row.type);
    return false;
  };
  const landmarks = new Map();
  for (const lm of K2_LANDMARKS) {
    if (lm.lane >= K2_SUMMIT_LANE) {
      landmarks.set(lm.lane, lm.kind);
      continue;
    }
    let placed = lm.lane;
    if (!isCalmForLandmark(placed) || landmarks.has(placed)) {
      for (let d = 1; d <= 12; d++) {
        if (lm.lane + d < K2_SUMMIT_LANE && isCalmForLandmark(lm.lane + d) && !landmarks.has(lm.lane + d)) { placed = lm.lane + d; break; }
        if (lm.lane - d > K2_WELCOME_END && isCalmForLandmark(lm.lane - d) && !landmarks.has(lm.lane - d)) { placed = lm.lane - d; break; }
      }
    }
    landmarks.set(placed, lm.kind);
  }
  const forkBonusLanes = new Set();

  function worldBiomeAt(lane) {
    if (cpZone.has(lane)) return cpZone.get(lane);
    for (const o of forkOverrides) if (lane >= o.from && lane <= o.to) return o;
    for (const o of baseOverrides) if (lane >= o.from && lane <= o.to) return o;
    return k2BiomeAt(lane);
  }

  function segmentBiomeAt(lane, refLane) {
    if (cpZone.has(lane)) return cpZone.get(lane);
    for (const o of forkOverrides) if (refLane >= o.from && lane >= o.from && lane <= o.to) return o;
    for (const o of baseOverrides) if (lane >= o.from && lane <= o.to) return o;
    return k2BiomeAt(lane);
  }

  function rescheduleForkChunks(fork, branch, invalidateFrom, branchTo) {
    for (let n = invalidateFrom; n <= branchTo; n++) chunkMap.delete(n);
    // Find previous chunk before invalidateFrom and first chunk at/after branchTo + 1 for strict contrast
    let prevChunk = null;
    for (let m = invalidateFrom - 1; m >= Math.max(0, invalidateFrom - 48); m--) {
      if (chunkMap.has(m)) { prevChunk = chunkMap.get(m); break; }
    }
    let nextChunk = null;
    for (let m = branchTo + 1; m <= Math.min(K2_SUMMIT_LANE, branchTo + 48); m++) {
      if (chunkMap.has(m)) { nextChunk = chunkMap.get(m); break; }
    }
    const prev = { id: prevChunk?.chunkId || null, silhouette: prevChunk?.silhouette || null };
    const avoidEnd = nextChunk ? { id: nextChunk.chunkId, silhouette: nextChunk.silhouette } : null;
    const fRng = makeRng(baseSeed ^ Math.imul(fork.idx + 17, 2654435761) ^ (fork.chosen === 'left' ? 0x51a3 : 0x9b7c));

    // Split [invalidateFrom..branchTo] cleanly around blocked/cache/avalanche lanes so no rescheduled chunk is ever sliced!
    // Drop sub-spans shorter than the minimum chunk length (7) BEFORE marking isLast so avoidEnd applies to the true final span.
    const spans = [];
    let curStart = -1;
    for (let n = invalidateFrom; n <= branchTo + 1; n++) {
      const cut = n > branchTo || blocked.has(n) || cacheLanes.has(n) || avalancheLanes.includes(n);
      if (cut) {
        if (curStart >= 0 && n - curStart >= 7) spans.push([curStart, n - 1]);
        curStart = -1;
      } else if (curStart < 0) {
        curStart = n;
      }
    }
    for (let si = 0; si < spans.length; si++) {
      const [s0, s1] = spans[si];
      const isLast = si === spans.length - 1;
      fillChunkSpan(chunkMap, s0, s1, fRng, { branchBiome: branch.id, prevRef: prev, avoidEnd: isLast ? avoidEnd : null });
    }
  }

  return {
    worldBiomeAt, segmentBiomeAt, rescheduleForkChunks,
    baseOverrides, forkOverrides, overrides,
    checkpointSpecs, cpForced, cpZone,
    avalancheLanes, storms, cacheLanes, forkBonusLanes, recipes, speedMul,
    forks, forkByLane, forkGateByLane, landmarks, chunkMap,
  };
}

export function createK2Adapter(baseSeed, opts = {}) {
  const k2 = buildK2Layout(baseSeed);
  const camps = k2.checkpointSpecs.map((c) => ({ band: c.band, lane: c.at, name: c.name, key: `k2_${c.band}` }));

  // Per-world signposts for K2 (strictly aligned with the 6 chapters + randomized swaps + 5 varying camps + sunrise push)
  const signs = new Map([
    [1, { text: 'K2 · Ледник Балторо · 3 600 м', side: 1, color: '#182744', big: true }],
    [61, { text: 'Морена Балторо', side: -1, color: '#5E6690' }],
    [181, { text: 'Дымоход Хауса', side: 1, color: '#5E6690' }],
    [381, { text: 'Чёрная пирамида', side: -1, color: '#3B4254' }],
    [581, { text: 'Плечо K2', side: 1, color: '#5B8FD0' }],
    [801, { text: 'Зона смерти · Горлышко', side: -1, color: '#7A2338' }],
    [1021, { text: 'Траверс K2 · Штурм', side: 1, color: '#6E78A8' }],
    [K2_SUNRISE_FROM, { text: 'Рассветный гребень', side: 1, color: '#E9A95B' }],
    [K2_SUMMIT_LANE, { text: 'Вершина K2 · 8 611 м', side: 1, color: '#F2C872', big: true }],
  ]);
  for (const o of k2.baseOverrides) {
    signs.set(o.from, {
      text: o.name,
      side: o.from % 2 ? 1 : -1,
      color: o.id === 'blue_glacier' ? '#4A9CD6' : o.id === 'prayer_pass' ? '#D98E4A' : '#3E4663',
    });
  }
  for (const c of k2.checkpointSpecs) {
    signs.set(c.at, { text: `${c.name} · ${k2AltitudeAt(c.at)} м`, side: c.band % 2 ? -1 : 1, color: '#C84664' });
  }

  // Unified deterministic forced-lane lookup: camps, forks, fork gates, onboarding practice, caches, queues, avalanches, summit
  function forcedLaneAt(world, n) {
    if (n >= K2_SUMMIT_LANE) {
      return { type: 'camp', calm: true, refuge: true, special: n === K2_SUMMIT_LANE ? 'summit' : null };
    }
    if (n <= 2) return { type: 'safe', calm: true, refuge: n === 0 };
    if (k2.cpForced.has(n)) return { type: 'camp', calm: true, camp: true, refuge: true };
    const fk = k2.forkByLane.get(n);
    if (fk) return { type: 'safe_rock', calm: true, refuge: true, special: 'fork', fork: fk };
    const fkGate = k2.forkGateByLane.get(n);
    if (fkGate) return { type: 'safe_rock', calm: true, special: 'fork_gate', fork: fkGate };
    if (n === K2_PRACTICE_LANES.crateLead) return { type: 'safe', calm: true, practice: 'crate_lead' };
    if (n === K2_PRACTICE_LANES.crate) return { type: 'safe', calm: true, practice: 'crate', hardGate: 'crate' };
    if (n === K2_PRACTICE_LANES.crateExit) return { type: 'safe', calm: true, practice: 'crate_exit' };
    if (n === K2_PRACTICE_LANES.hookLead) return { type: 'safe', calm: true, practice: 'hook_lead' };
    if (n === K2_PRACTICE_LANES.hook) return { type: 'crevasse', calm: false, practice: 'hook', hardGate: 'hook' };
    if (n === K2_PRACTICE_LANES.hookExit) return { type: 'safe', calm: true, practice: 'hook_exit' };
    if (n === K2_PRACTICE_LANES.stabilizeLead) return { type: 'safe_rock', calm: true, practice: 'stabilize_lead' };
    if (n === K2_PRACTICE_LANES.stabilize) return { type: 'wind', calm: false, practice: 'stabilize', hardGate: 'stabilize', exposedWind: true };
    if (n === K2_PRACTICE_LANES.stabilizeExit) return { type: 'safe_rock', calm: true, practice: 'stabilize_exit' };
    if (n === K2_PRACTICE_LANES.vaultLead) return { type: 'safe_rock', calm: true, practice: 'vault_lead' };
    if (n === K2_PRACTICE_LANES.vault) return { type: 'safe_rock', calm: true, practice: 'vault', hardGate: 'vault' };
    if (n === K2_PRACTICE_LANES.vaultExit) return { type: 'safe_rock', calm: true, practice: 'vault_exit' };
    if (k2.cacheLanes.has(n)) return { type: 'safe_rock', calm: true, cache: true };
    if (K2_QUEUE_LANES.has(n)) return { type: 'queue', calm: false };
    if (K2_QUEUE_GAPS.has(n)) return { type: 'rope', calm: true };
    if (k2.avalancheLanes.includes(n)) return { type: 'safe_rock', calm: true, avalancheStart: true };
    return null;
  }

  function recipeFor(biomeId, lane = 100) {
    if (lane >= 0 && lane <= K2_WELCOME_END) return K2_WELCOME_RECIPE;
    return k2.recipes[biomeId] || K2_RECIPES.k2_base;
  }

  function typeFor(world, lane, rng, biome, helpers) {
    const { getLane, weightedPick, DEADLY, MOVING_TYPES, PASSIVE_HAZARDS, CALM_SAFE, PLATFORM, CHASE_LEN } = helpers;
    const forced = forcedLaneAt(world, lane);
    if (forced) return forced.type;

    const chased = k2.avalancheLanes.some((av) => lane > av && lane <= av + CHASE_LEN);

    // Handcrafted encounter chunk row (with avalanche chase safety override: no stalling hazards during sprint!)
    const chSlot = k2.chunkMap.get(lane);
    if (chSlot) {
      let t = chSlot.row.type;
      if (chased && (PLATFORM.has(t) || t === 'serac' || t === 'chute' || t === 'wind')) {
        t = rng.chance(0.45) ? 'safe_rock' : 'sherpas';
      }
      return t;
    }

    // Final 25-lane Golden Sunrise catharsis (1175..1199): rhythmic, joyful, readable finale fading into calm summit approach
    if (lane >= K2_SUNRISE_FROM && lane < K2_SUMMIT_LANE) {
      const off = lane - K2_SUNRISE_FROM;
      if (off === 0 || off >= 22) return 'safe_ice';
      const pattern = ['safe_ice', 'headlamps', 'rope', 'snowballs', 'falling_ice', 'safe_ice', 'headlamps', 'rope'];
      return pattern[off % pattern.length];
    }

    const recipe = recipeFor(biome.id, lane);
    const prev1 = lane > 0 ? getLane(lane - 1).type : 'safe';
    const prev2 = lane > 1 ? getLane(lane - 2).type : 'safe';
    const prev3 = lane > 2 ? getLane(lane - 3).type : 'safe';

    const altFrac = Math.max(0, Math.min(1, lane / K2_SUMMIT_LANE));
    const safeMul = lane <= K2_WELCOME_END ? 1 : Math.max(0.08, 0.42 * (1 - altFrac) * (1 - altFrac));
    const scaledRecipe = safeMul < 0.99 ? recipe.map(([t, w, p]) => [t, CALM_SAFE.has(t) ? w * safeMul : w, p]) : recipe;
    let [type] = weightedPick(rng, scaledRecipe);

    if (MOVING_TYPES.has(prev1) && rng.chance(0.35) && prev1 !== prev2 && recipe.some(([t]) => t === prev1)) type = prev1;

    // Never place two platform lanes consecutively on fallback/welcome lanes
    if (PLATFORM.has(type) && PLATFORM.has(prev1)) type = 'safe';

    // Keep wind and glassy ice slides out until lane 50–80 rollout (lane 54 first Stabilize gate)
    if (lane < K2_PRACTICE_LANES.stabilize) {
      if (type === 'wind') type = 'falling_rock';
      if (type === 'slide') type = 'snowballs';
    }

    // K2 anti-empty-strip pacing (outside pure WASD welcome)
    if (lane > K2_WELCOME_END) {
      const movingChoices = recipe.filter(([t]) => MOVING_TYPES.has(t) && !PLATFORM.has(t));
      const pickMover = () => (movingChoices.length ? weightedPick(rng, movingChoices)[0] : 'falling_rock');
      if (PASSIVE_HAZARDS.has(type) && PASSIVE_HAZARDS.has(prev1)) type = pickMover();
      const prevNoMover = !MOVING_TYPES.has(prev1) && prev1 !== 'camp' && !MOVING_TYPES.has(prev2) && prev2 !== 'camp';
      if (prevNoMover && !MOVING_TYPES.has(type) && type !== 'slide') type = pickMover();
    }

    // Ice fields: ALWAYS 2–3 glassy rows in a row (never leave a 1-row orphan before a forced or chunk lane!)
    const nextForcedSpec = forcedLaneAt(world, lane + 1);
    const nextChunk = k2.chunkMap.get(lane + 1);
    const nextLocked = !!nextForcedSpec || !!nextChunk;
    const next2Locked = !!forcedLaneAt(world, lane + 2) || k2.chunkMap.has(lane + 2);
    let iceRun = 0; for (const p of [prev1, prev2, prev3]) { if (p === 'slide') iceRun++; else break; }
    if (iceRun === 0 && type === 'slide' && (nextLocked || next2Locked || lane < K2_PRACTICE_LANES.stabilize)) type = 'rope';
    else if (iceRun === 1) type = 'slide';
    else if (iceRun >= 2) { if (iceRun === 2 && !nextLocked && rng.chance(0.4)) type = 'slide'; else if (type === 'slide') type = 'rope'; }

    // Avalanche run-out: no crevasses, seracs, chutes, or stalling wind gusts while it chases you
    if (chased && (PLATFORM.has(type) || type === 'serac' || type === 'chute' || type === 'wind')) {
      type = rng.chance(0.45) ? 'safe_rock' : 'sherpas';
    }

    // Never two calm rows in a row on fallback lanes (keeps welcome/transition lively without locking)
    const nextFixedCalm = !!(nextForcedSpec && nextForcedSpec.calm) || !!(nextChunk && CALM_SAFE.has(nextChunk.row.type));
    if (CALM_SAFE.has(type) && (CALM_SAFE.has(prev1) || prev1 === 'camp' || prev1 === 'rope_flag' || nextFixedCalm)) {
      const hazards = recipe.filter(([t]) => DEADLY.has(t) && !PLATFORM.has(t) && !(lane < K2_PRACTICE_LANES.stabilize && t === 'wind') && !(chased && (t === 'serac' || t === 'chute' || t === 'wind')));
      type = hazards.length ? weightedPick(rng, hazards)[0] : 'sherpas';
    }

    // Hard cap: never 4 hazard lanes in a row
    if (DEADLY.has(type) && DEADLY.has(prev1) && DEADLY.has(prev2) && DEADLY.has(prev3)) {
      type = recipe.find(([t]) => !DEADLY.has(t))?.[0] || 'safe_rock';
    }
    return type;
  }

  function peekType(world, m, helpers) {
    const { lanes } = helpers;
    if (lanes.has(m) && lanes.get(m).type) return lanes.get(m).type;
    const r = makeRng(baseSeed ^ Math.imul(m + 7919, 2246822519));
    return typeFor(world, m, r, k2.worldBiomeAt(m), helpers);
  }

  const segVoidCache = new Map();
  function segmentHasVoid(world, n, helpers) {
    const { PLATFORM } = helpers;
    if (n >= K2_SUMMIT_LANE) return false;
    let segStart = 0, segEnd = K2_SUMMIT_LANE;
    for (let i = 0; i < camps.length; i++) {
      const cl = camps[i].lane;
      if (cl <= n) segStart = cl;
      else { segEnd = cl; break; }
    }
    let ovMask = 0;
    for (let i = 0; i < k2.forkOverrides.length; i++) {
      if (n >= k2.forkOverrides[i].from) ovMask |= (1 << i);
    }
    const cacheKey = `${segStart}:${k2.forkOverrides.length}:${ovMask}`;
    if (segVoidCache.has(cacheKey)) return segVoidCache.get(cacheKey);
    const seenBiomes = new Set();
    let found = false;
    for (let m = Math.max(0, segStart); m < segEnd; m++) {
      const chSlot = k2.chunkMap.get(m);
      if (chSlot && PLATFORM.has(chSlot.row.type)) { found = true; break; }
      const b = k2.segmentBiomeAt(m, n);
      if (b.camp || seenBiomes.has(b.id)) continue;
      seenBiomes.add(b.id);
      const recipe = recipeFor(b.id, m);
      if (recipe.some(([t, w]) => w > 0 && PLATFORM.has(t))) { found = true; break; }
    }
    segVoidCache.set(cacheKey, found);
    return found;
  }

  function generateLane(world, n, helpers) {
    const {
      lanes, pickSeed, pathAt, getLane, makeMovers, applyCampGift, campByLane,
      COLS, DECO, DEADLY, PLATFORM, CHASE_LEN,
    } = helpers;
    if (lanes.has(n)) return lanes.get(n);

    // Iterative predecessor warm-up: prevents call-stack overflow on cold jumps (e.g. Camp V start at lane 1014+)
    if (n > 0 && !lanes.has(n - 1)) {
      let m = n - 1;
      while (m > 0 && !lanes.has(m - 1)) m--;
      for (; m < n; m++) {
        if (!lanes.has(m)) {
          generateLane(world, m, helpers);
          helpers.autoEvict?.(m);
        }
      }
    }

    const rng = makeRng(baseSeed ^ Math.imul(n + 7919, 2246822519));
    const biome = k2.worldBiomeAt(n);
    const chapter = k2ChapterAt(n);
    const d = difficulty(n);
    const forced = forcedLaneAt(world, n);
    const chSlot = forced ? null : (k2.chunkMap.get(n) || null);
    const rowSpec = chSlot?.row || null;

    // Derive clean pacing, chunk, and silhouette metadata on every K2 lane
    let waveState = 'build';
    let chunkId = 'transition';
    let chunkLaneIdx = 0;
    let silhouette = biome.id;
    if (chSlot) {
      waveState = rowSpec.waveState;
      chunkId = chSlot.chunkId;
      chunkLaneIdx = chSlot.chunkLaneIdx;
      silhouette = chSlot.silhouette;
    } else if (n >= K2_SUMMIT_LANE) {
      waveState = 'relax'; chunkId = 'summit'; chunkLaneIdx = n - K2_SUMMIT_LANE; silhouette = 'summit_plateau';
    } else if (n >= K2_SUNRISE_FROM) {
      waveState = n >= K2_SUMMIT_LANE - 3 ? 'relax' : 'fade';
      chunkId = 'sunrise_finale'; chunkLaneIdx = n - K2_SUNRISE_FROM; silhouette = 'sunrise_crest';
    } else if (forced?.camp) {
      waveState = 'relax'; chunkId = `camp_${biome.band || 0}`; silhouette = 'camp_refuge';
    } else if (forced?.special === 'fork' || forced?.special === 'fork_gate') {
      waveState = 'relax'; chunkId = `fork_${forced.fork.idx}`; silhouette = 'route_fork';
    } else if (forced?.practice) {
      waveState = 'relax'; chunkId = `practice_${forced.practice}`; silhouette = 'onboarding_beat';
    } else if (K2_QUEUE_LANES.has(n) || K2_QUEUE_GAPS.has(n)) {
      waveState = 'peak'; chunkId = 'bottleneck_queue'; chunkLaneIdx = n - 1151; silhouette = 'fixed_rope_queue';
    } else if (n >= 0 && n <= K2_WELCOME_END) {
      waveState = n <= 4 ? 'relax' : 'build';
      chunkId = 'welcome_baltoro'; chunkLaneIdx = n; silhouette = 'welcome_trail';
    }

    const lane = {
      n, biome: biome.id, biomeName: biome.name, alt: k2AltitudeAt(n),
      chapter: chapter.chapter, chapterId: chapter.id,
      waveState, chunkId, chunkLaneIdx, silhouette,
      ground: biome.ground, sky: biome.sky,
      obstacles: new Map(), pickups: new Map(), fragile: new Set(), starlight: new Set(), deco: [], special: null,
    };
    if (forced?.refuge || rowSpec?.refuge) lane.refuge = true;
    if (forced?.practice) lane.practice = forced.practice;
    if (chSlot?.interaction) lane.hazardInteraction = chSlot.interaction;
    if (rowSpec?.snowShelf) lane.snowShelf = true;

    const inAvalRunoutEarly = k2.avalancheLanes.some((av) => n >= av && n <= av + CHASE_LEN);
    const hardGate = !inAvalRunoutEarly ? (forced?.hardGate || rowSpec?.hardGate || null) : null;
    if (hardGate) {
      lane.hardGate = hardGate;
      if (hardGate === 'hook') { lane.hookRequired = true; lane.noVault = true; }
      if (hardGate === 'crate') { lane.noVault = true; }
      if (hardGate === 'stabilize' || forced?.exposedWind || rowSpec?.exposedWind) { lane.exposedWind = true; }
    } else if (forced?.exposedWind || rowSpec?.exposedWind) {
      lane.exposedWind = true;
    }

    lanes.set(n, lane);

    const type = typeFor(world, n, rng, biome, helpers);
    lane.type = type;

    const moving = makeMovers(n, type, rng, d, {
      speedMul: k2.speedMul,
      specTransform: (ln, tp, sp) => k2MoverSpecTransform(ln, tp, sp, lane.hookRequired ? { hookRequired: true } : null),
    });
    if (moving) Object.assign(lane, moving);

    if (type === 'serac') {
      // Guarantee >= 1.4s calm window between sweeps (sweepDur ≈ 2.14s + warn 1.25s = 3.39s) even at d = 1.1
      lane.period = Math.max(4.8, rng.range(5.2, 7.4) * (1 - 0.18 * d));
      lane.phase = rng.range(0, lane.period);
      lane.warn = 1.25;
      lane.sweepSpeed = 14;
      lane.dir = rng.chance(0.5) ? 1 : -1;
    }
    if (type === 'wind') {
      if (lane.exposedWind) {
        // Exposed gale crest: short calm window (~0.95s) + clear 0.95s warning + 1.2s blast -> requires E/Shift Stabilize
        lane.period = 3.1;
        lane.phase = rng.range(0, lane.period);
        lane.gust = 1.2;
        lane.warn = 0.95;
        lane.dir = rng.chance(0.5) ? 1 : -1;
      } else {
        lane.period = rng.range(3.5, 5.2);
        lane.phase = rng.range(0, lane.period);
        lane.gust = 1.15;
        lane.warn = 0.9;
        lane.dir = rng.chance(0.5) ? 1 : -1;
      }
    }
    if (type === 'chute') {
      const count = rng.int(2, 3);
      const cols = [];
      for (let c = -COLS; c <= COLS; c++) cols.push(c);
      const picked = [];
      for (let i = 0; i < count && cols.length > 2; i++) {
        const idx = rng.int(0, cols.length - 1);
        picked.push(cols.splice(idx, 1)[0]);
      }
      lane.chutes = picked.map((col, i) => ({
        col,
        period: rng.range(3.3, 4.7),
        phase: rng.range(0, 4.5) + i * 0.9,
        warn: 1.25,
        fall: 0.55,
      }));
    }

    const staticKinds = {
      safe: biome.id === 'k2_base'
        ? ['tent_orange', 'tent_yellow', 'boulder_a', 'boulder_b', 'gear_barrel', 'oxygen_stack', 'mani_stone', 'prayer_pole']
        : biome.id === 'prayer_pass'
          ? ['puja_chorten', 'mani_stone', 'prayer_pole', 'boulder_a']
          : ['boulder_a', 'boulder_b', 'gear_barrel', 'ice_block_a'],
      safe_ice: ['ice_block_a', 'ice_block_b', 'serac_tall', 'ice_block_a'],
      safe_rock: ['slate_boulder', 'boulder_c', 'boulder_a'],
      slide: ['ice_block_a', 'ice_block_b'],
      rope: ['rope_anchor', 'slate_boulder', 'ice_block_a'],
      camp: ['bivouac_tent', 'tent_orange', 'oxygen_stack', 'slate_boulder', 'gear_barrel'],
    }[type];

    const path = pathAt(n);
    const prevPath = n > 0 ? pathAt(n - 1) : path;
    const nextPath = n < K2_SUMMIT_LANE ? pathAt(n + 1) : path;
    const inAvalRunout = k2.avalancheLanes.some((av) => n >= av && n <= av + CHASE_LEN);
    const isProtected = (c) => c === path || c === prevPath || (inAvalRunout && c === nextPath);

    if (type === 'slide') lane.ground = 'glass';
    if (staticKinds) {
      const density = type === 'camp' ? 0.24 : type === 'slide' ? 0.14 : 0.14 + 0.08 * d;
      for (let c = -COLS; c <= COLS; c++) {
        if (isProtected(c) || n <= 0 || (n <= 1 && Math.abs(c) <= 1)) continue;
        if (type === 'slide' && (Math.abs(c) === COLS || Math.abs(c - path) <= 1)) continue;
        if (forced?.practice) continue; // practice beats control their own clean layout
        if (rng.chance(density)) {
          lane.obstacles.set(c, rng.pick(staticKinds));
        }
      }
      // Keep calm strips visually grounded (at least 2 props off the corridor, except start/slide/practice/avalanche)
      if (n > 2 && type !== 'slide' && !forced?.practice && !inAvalRunout && lane.obstacles.size < 2) {
        const cands = [];
        for (let c = -COLS; c <= COLS; c++) if (!isProtected(c) && !lane.obstacles.has(c)) cands.push(c);
        while (lane.obstacles.size < 2 && cands.length) {
          const col = cands.splice(rng.int(0, cands.length - 1), 1)[0];
          lane.obstacles.set(col, rng.pick(staticKinds));
        }
      }
    }

    // Tactical wind shelter: exposedWind hard gates have NO free boulder shelter (E/Shift Stabilize required!).
    // Regular wind lanes keep at most 1–2 granite boulders off the corridor.
    if (type === 'wind' && n > 3 && !lane.exposedWind) {
      for (const c of [-2, 0, 2]) {
        if (lane.obstacles.size >= 2) break;
        const col = c + rng.int(-1, 1);
        if (
          Math.abs(col) < COLS && !isProtected(col)
          && !lane.obstacles.has(col) && !lane.obstacles.has(col - 1) && !lane.obstacles.has(col + 1)
          && (rowSpec?.shelter || rng.chance(0.55))
        ) {
          lane.obstacles.set(col, 'slate_boulder');
        }
      }
    }

    // House's Chimney / narrow ridge walls: edge columns close in with rock walls (never blocking corridor!)
    if ((biome.id === 'house_chimney' || biome.id === 'karakoram_ridge' || rowSpec?.narrow) && staticKinds && n > 4 && type !== 'camp' && type !== 'slide' && !forced?.practice && !inAvalRunout) {
      for (const edge of [-COLS, COLS]) {
        if (!isProtected(edge) && !lane.obstacles.has(edge) && (rowSpec?.narrow || rng.chance(0.65))) {
          lane.obstacles.set(edge, 'slate_boulder');
        }
      }
    }

    // Banks & hard-gate takeoff/landing buffers stay obstacle-free so Hook and Pick-Vault are always 100% fair!
    const below = n > 0 ? peekType(world, n - 1, helpers) : 'safe';
    const above = n > 0 ? peekType(world, n + 1, helpers) : 'safe';
    const prevWasVault = n > 0 && lanes.get(n - 1)?.hardGate === 'vault';
    const nextIsHardGate = (() => {
      const nf = forcedLaneAt(world, n + 1);
      if (nf?.hardGate === 'vault' || nf?.hardGate === 'crate' || nf?.hardGate === 'hook') return true;
      const nc = k2.chunkMap.get(n + 1);
      return !!(nc?.row?.hardGate === 'vault' || nc?.row?.hardGate === 'crate' || nc?.row?.hardGate === 'hook');
    })();
    const isBank = !PLATFORM.has(type) && n > 0 && (PLATFORM.has(below) || PLATFORM.has(above) || (type !== 'slide' && (below === 'slide' || above === 'slide')));
    if (isBank || prevWasVault || nextIsHardGate) {
      for (const c of lane.obstacles.keys()) if (Math.abs(c) <= COLS) lane.obstacles.delete(c);
    }

    // True hard E / Shift gates (no free WASD bypass!)
    if (lane.hardGate === 'crate') {
      // Full-width Frozen Crate barricade across all playable columns (-COLS..COLS); noVault prevents vaulting around it
      lane.obstacles.clear();
      const crateItems = [];
      for (let c = -COLS; c <= COLS; c++) {
        lane.obstacles.set(c, 'frozen_crate');
        crateItems.push({ x: c, kind: 'supply', hits: 0, smashed: false, reward: c === path ? 'token_flag' : 'none' });
      }
      lane.crates = makeCrateList(crateItems);
    } else if (lane.hardGate === 'vault') {
      // Full-width rock/ice barricade across ALL playable columns (-COLS..COLS) -> requires 2-lane E/Shift Pick-Vault!
      lane.obstacles.clear();
      const wallKind = (biome.ground === 'ice' || biome.ground === 'blueice' || biome.ground === 'deepice') ? 'ice_block_a' : 'slate_boulder';
      for (let c = -COLS; c <= COLS; c++) {
        lane.obstacles.set(c, wallKind);
      }
    } else if (forced?.practice === 'crate_lead' || forced?.practice === 'crate_exit' || forced?.practice === 'hook_lead' || forced?.practice === 'hook_exit' || forced?.practice === 'stabilize_lead' || forced?.practice === 'stabilize_exit' || forced?.practice === 'vault_lead') {
      lane.obstacles.clear();
    } else if (forced?.practice === 'vault_exit') {
      // Clear landing row + reward flag right behind the L68 vault wall
      lane.obstacles.clear();
      lane.pickups.set(prevPath, 'token_flag');
    }

    // Place chunk-authored Frozen Supply Crates & Ch 2+ optional off-line Frozen Cache dares (skip on hard-gate/bank/vault landing rows)
    const wantsCrate = rowSpec?.crate && !lane.hardGate && !isBank && !prevWasVault && !nextIsHardGate && !PLATFORM.has(type) && !inAvalRunout
      && (rowSpec.guaranteeCrate || rng.chance(rowSpec.crate === 'cache' ? 0.42 : 0.48));
    if (wantsCrate) {
      const kind = (rowSpec.crate === 'cache' && n >= 180) ? 'cache' : 'supply';
      let cx = null;
      if (kind === 'cache') {
        const pref = path <= 0 ? [COLS - 1, COLS, -COLS + 1] : [-(COLS - 1), -COLS, COLS - 1];
        for (const cand of pref) {
          if (Math.abs(cand) <= COLS && Math.abs(cand - path) >= 2 && cand !== prevPath) { cx = cand; break; }
        }
      } else if (type === 'chute' && lane.chutes?.length) {
        const chCol = lane.chutes.find((ch) => !isProtected(ch.col))?.col;
        if (chCol != null) cx = chCol;
      } else {
        for (const dc of [2, -2, 1, -1]) {
          const cand = path + dc;
          if (Math.abs(cand) <= COLS && !isProtected(cand)) { cx = cand; break; }
        }
      }
      if (cx != null && !isProtected(cx)) {
        const obsKind = kind === 'cache' ? 'ice_crate' : 'frozen_crate';
        lane.obstacles.set(cx, obsKind);
        // Clear both neighbors beside the crate so it NEVER forms a dead-end wall with an adjacent boulder
        for (const nb of [cx - 1, cx + 1]) {
          if (Math.abs(nb) <= COLS) {
            const nk = lane.obstacles.get(nb);
            if (nk && nk !== 'frozen_crate' && nk !== 'ice_crate') lane.obstacles.delete(nb);
          }
        }
        const reward = kind === 'cache' ? 'cache_pack' : 'tea_thermos';
        if (!lane.crates) lane.crates = makeCrateList([]);
        lane.crates.push({ x: cx, kind, hits: 0, smashed: false, reward });
      }
    }

    // Structural corridor & anti-pocket invariant pass on every non-hard-gate lane:
    // (Intentional full-width Crate Barricades and Pick-Vault Walls stay sealed across all columns!)
    const isSealedGate = lane.hardGate === 'crate' || lane.hardGate === 'vault';
    if (!forced?.practice && !isSealedGate && lane.obstacles.size > 0) {
      const isCrateCol = (c) => {
        const k = lane.obstacles.get(c);
        return k === 'frozen_crate' || k === 'ice_crate';
      };
      if (!isCrateCol(path)) lane.obstacles.delete(path);
      if (!isCrateCol(prevPath)) lane.obstacles.delete(prevPath);
      if (inAvalRunout && !isCrateCol(nextPath)) lane.obstacles.delete(nextPath);

      // Break any multi-tile walls (max 1 adjacent on slide/wind, max 2 adjacent on calm/camp)
      const maxAdj = (type === 'slide' || type === 'wind') ? 1 : 2;
      let run = 0;
      for (let c = -COLS; c <= COLS; c++) {
        if (lane.obstacles.has(c)) {
          run++;
          if (run > maxAdj) {
            const victim = !isCrateCol(c) ? c : (!isCrateCol(c - 1) ? c - 1 : null);
            if (victim != null) { lane.obstacles.delete(victim); run = victim === c ? 0 : run - 1; }
          }
        } else {
          run = 0;
        }
      }

      const maxObs = inAvalRunout ? 1 : (type === 'slide' || type === 'wind') ? 2 : 3;
      if (lane.obstacles.size > maxObs) {
        const removable = [...lane.obstacles.keys()].filter((c) => !isCrateCol(c));
        // Prefer removing obstacles nearest to nextPath first so forward flow stays wide open
        removable.sort((a, b) => Math.abs(a - nextPath) - Math.abs(b - nextPath));
        for (const col of removable) {
          if (lane.obstacles.size <= maxObs) break;
          lane.obstacles.delete(col);
        }
      }
    }

    // Universal dead-end / fragile-only exit guard for predecessor lane (n - 1):
    // If any free cell (n - 1, c) has NO solid orthogonal exit left/right/down (blocked by obstacles/walls or fragile),
    // guarantee (n, c) stays a solid (non-obstacle, non-fragile) forward exit so zero dead-end pockets can ever form.
    const prevL = n > 0 ? lanes.get(n - 1) : null;
    const prev2L = n > 1 ? lanes.get(n - 2) : null;
    const cellSolid = (L, col) => !!L && (L.platform || (Math.abs(col) <= COLS && !L.obstacles.has(col) && !L.fragile?.has(col)));
    let mustStaySolid = null;
    if (!lane.platform && !isSealedGate && prevL && !prevL.platform && n >= 2) {
      for (let c = -COLS; c <= COLS; c++) {
        if (prevL.obstacles.has(c)) continue;
        const hasOtherSolidExit = cellSolid(prevL, c - 1) || cellSolid(prevL, c + 1) || cellSolid(prev2L, c);
        if (hasOtherSolidExit) continue;
        if (!mustStaySolid) mustStaySolid = new Set();
        mustStaySolid.add(c);
        if (lane.obstacles.has(c) && (!forced?.practice || c !== path)) {
          lane.obstacles.delete(c);
          if (lane.crates?.length) lane.crates = lane.crates.filter((cr) => cr.x !== c);
        }
      }
    }

    // Crumbling snow cornices: fragile tiles roll in at lane 52+ (in the 50–80 hazard band)
    // NEVER on refuges, relax rows, sunrise break, camps, banks, vault landings/takeoffs, hard gates, or where (n-1, c) has no other exit!
    const allowFragile = staticKinds && type !== 'camp' && type !== 'slide' && !isBank && !prevWasVault && !nextIsHardGate && !isSealedGate && !inAvalRunout
      && !lane.refuge && rowSpec?.waveState !== 'relax' && n >= 52 && n < K2_SUNRISE_FROM && !forced;
    if (allowFragile && (rowSpec?.fragile || (['abruzzi', 'house_chimney', 'black_pyramid', 'karakoram_ridge', 'serac_field', 'bottleneck', 'traverse_ridge'].includes(biome.id) && rng.chance(0.42)))) {
      for (let c = -COLS; c <= COLS; c++) {
        if (lane.obstacles.has(c)) continue;
        if ((n < 60 && (c === path || c === prevPath)) || (mustStaySolid && mustStaySolid.has(c))) continue;
        if (!rng.chance(rowSpec?.fragile ? 0.42 : 0.28)) continue;
        // Never create a fragile-only dead-end exit for predecessor cell (n-1, c)
        if (prevL && !prevL.platform && !prevL.obstacles.has(c)) {
          const hasOtherExit = cellSolid(prevL, c - 1) || cellSolid(prevL, c + 1) || cellSolid(prev2L, c);
          if (!hasOtherExit) continue;
        }
        // Also ensure (n, c) itself is not walled on both sides, and adding c doesn't strip (n, c-1)'s only solid neighbor
        const hasSideRoom = cellSolid(lane, c - 1) || cellSolid(lane, c + 1);
        if (!hasSideRoom) continue;
        if (lane.fragile.has(c - 1) && !cellSolid(lane, c - 2)) continue;
        lane.fragile.add(c);
      }
    }

    // Refine systemic hazard interaction metadata:
    // 1) boulder_shatter applies STRICTLY to chute rows carrying a crate or fragile cornice
    // 2) gust_drift attaches explicit gust direction/timing metadata (inheriting from adjacent wind lane or seeded for floes)
    if (lane.hazardInteraction === 'boulder_shatter') {
      if (type !== 'chute' || (!lane.crates?.length && lane.fragile.size === 0)) {
        delete lane.hazardInteraction;
      }
    } else if (lane.hazardInteraction === 'gust_drift') {
      const prevL = n > 0 ? lanes.get(n - 1) : null;
      if (prevL && prevL.type === 'wind') {
        lane.gustDrift = { dir: prevL.dir, period: prevL.period, phase: prevL.phase, gust: prevL.gust, warn: prevL.warn };
      } else {
        lane.gustDrift = { dir: lane.dir || (rng.chance(0.5) ? 1 : -1), period: rng.range(3.8, 5.2), phase: rng.range(0, 4.5), gust: 1.1, warn: 0.9 };
      }
    }

    // Pickups (per-run pickSeed; pre-fork lanes immune to downstream fork changes)
    const calm = !!staticKinds;
    if (n > 0 && !PLATFORM.has(type) && type !== 'queue' && type !== 'gate_closed') {
      const pr = makeRng(pickSeed ^ Math.imul(n + 104729, 2654435761));
      const hasVoid = segmentHasVoid(world, n, helpers);
      const k = calm ? 1 : 0.34;
      const flagK = calm ? 0.65 : 1.25;
      const free = []; for (let c = -COLS; c <= COLS; c++) if (!lane.obstacles.has(c)) free.push(c);
      if (pr.chance(0.055 * flagK) && free.length >= 3) {
        const len = pr.int(2, 4), i0 = pr.int(0, Math.max(0, free.length - len));
        for (let i = i0; i < i0 + len && i < free.length; i++) if (free[i] - free[i0] === i - i0) lane.pickups.set(free[i], 'token_flag');
      }
      const mood = 0.4 + pr.next() * 1.4;
      for (const c of free) {
        if (lane.pickups.has(c)) continue;
        let r = pr.next();
        for (const [kind, p, from] of K2_PICKUPS) {
          if (n < from) continue;
          const effKind = (kind === 'sherpa_rope' && !hasVoid) ? 'tea_thermos' : kind;
          const mul = kind === 'token_flag' ? flagK * mood : k;
          const q = p * mul;
          if (r < q) { lane.pickups.set(c, effKind); break; }
          r -= q;
        }
      }
      // K2 supply caches & fork bonus-gear refuges: guaranteed gear + flags on calm lanes
      if (calm && (k2.cacheLanes.has(n) || k2.forkBonusLanes.has(n))) {
        const gear = pr.pick(hasVoid ? ['ice_axe_pickup', 'sherpa_rope', 'crampons', 'tea_thermos'] : ['ice_axe_pickup', 'tea_thermos', 'crampons', 'tea_thermos']);
        lane.pickups.set(path, gear);
        for (const dc of [-1, 1]) if (Math.abs(path + dc) <= COLS && !lane.obstacles.has(path + dc)) lane.pickups.set(path + dc, 'token_flag');
      }
      // Death Zone / Bottleneck / Summit Push: guaranteed O2 bottle per 8-lane block on calm rows + queue gaps + high camps
      if (calm && n >= K2_O2_FROM && n < K2_SUMMIT_LANE && !lane.obstacles.has(path)) {
        const b0 = K2_O2_FROM + Math.floor((n - K2_O2_FROM) / K2_O2_STEP) * K2_O2_STEP;
        const from = b0 + makeRng(pickSeed ^ Math.imul(b0 + 3, 40503)).int(0, 2);
        let earlier = false; for (let m = from; m < n; m++) if (!DEADLY.has(getLane(m).type)) { earlier = true; break; }
        if ((n >= from && !earlier) || K2_QUEUE_GAPS.has(n) || campByLane.has(n)) lane.pickups.set(path, 'o2_bottle');
      }
    }

    // Camp metadata (5 camps -> k2_1..k2_5)
    const campMeta = campByLane.get(n);
    if (campMeta) {
      lane.campBand = campMeta.band;
      lane.campKey = campMeta.key;
      lane.campName = campMeta.name;
      lane.campEntry = true;
      applyCampGift(lane, campMeta);
    } else if (biome.camp && biome.band) {
      const cm = camps[biome.band - 1];
      if (cm) { lane.campBand = cm.band; lane.campKey = cm.key; lane.campName = cm.name; }
    }

    // Forks & fork decision gates (always clear & unobstructed)
    if (forced?.special === 'fork') {
      lane.special = 'fork';
      lane.fork = forced.fork;
      lane.obstacles.clear();
      lane.fragile.clear();
      lane.crates = undefined;
    } else if (forced?.special === 'fork_gate') {
      lane.special = 'fork_gate';
      lane.fork = forced.fork;
      lane.obstacles.clear();
      lane.fragile.clear();
      lane.crates = undefined;
    }

    const hasCrossTraffic = (lane.movers && !lane.platform) || lane.type === 'serac';
    if (k2.landmarks.has(n) && (n >= K2_SUMMIT_LANE || (!PLATFORM.has(type) && !hasCrossTraffic))) {
      lane.landmark = k2.landmarks.get(n);
    }

    // Final 25-lane golden sunrise catharsis before K2 Summit
    if (n >= K2_SUNRISE_FROM && n < K2_SUMMIT_LANE) {
      lane.ridge = true;
      lane.sunriseBreak = true;
      lane.sky = 'sunrise';
      lane.ground = 'snow';
      lane.biomeName = 'Рассветный гребень';
    }

    // Interactive K2 Summit plateau (lanes 1200..1208; open sky above 1208)
    if (n === K2_SUMMIT_LANE) lane.special = 'summit';
    if (n >= K2_SUMMIT_LANE) {
      lane.obstacles.clear(); lane.pickups.clear(); lane.fragile.clear(); lane.starlight.clear(); lane.deco = [];
      lane.crates = undefined;
      lane.partnerGift = null; lane.ground = 'snow'; lane.sky = 'sunrise';
      if (n > K2_SUMMIT_TOP) lane.summitVoid = true;
      else lane.summitZone = true;
    }

    // Decorative columns beyond the playable area (keyed by silhouette for distinct 3D edge contrast!)
    if (!hasCrossTraffic && n < K2_SUMMIT_LANE) {
      for (let c = COLS + 1; c <= DECO; c++) {
        for (const side of [-1, 1]) {
          if (rng.chance(0.24)) lane.deco.push({ x: side * c, kind: rng.pick(decoForK2(biome.id, lane.silhouette)) });
        }
      }
    }
    return lane;
  }

  // Chunk-aligned fork invalidation: NEVER invalidates fork.lane, fork.lane + 1, or any pre-fork chunk!
  function onForkChoice(world, fork, branch, helpers) {
    if (!fork || !branch) return null;
    const minBranchStart = Math.max(fork.branchFrom ?? 0, fork.lane + 2);
    const invalidateFrom = alignToChunkBoundary(minBranchStart, K2_CHUNK_SIZE);
    const branchTo = invalidateFrom + fork.len - 1;

    for (let i = k2.forkOverrides.length - 1; i >= 0; i--) {
      const o = k2.forkOverrides[i];
      if (o.from <= branchTo && o.to >= invalidateFrom) k2.forkOverrides.splice(i, 1);
    }
    const entry = {
      id: branch.id,
      name: branch.name,
      sky: branch.sky,
      ground: branch.ground,
      from: invalidateFrom,
      to: branchTo,
      flagBonus: branch.flagBonus || 1,
    };
    k2.forkOverrides.unshift(entry);
    for (let i = k2.overrides.length - 1; i >= 0; i--) {
      const o = k2.overrides[i];
      if (o.from >= invalidateFrom && o.to <= branchTo) k2.overrides.splice(i, 1);
    }
    k2.overrides.unshift(entry);

    // Reschedule chunks cleanly first (splitting around blocked/cache/avalanche lanes), then attach branch bonusGear
    // onto an existing calm chunk-exit refuge row so no rescheduled chunk is ever sliced in half!
    k2.rescheduleForkChunks(fork, branch, invalidateFrom, branchTo);
    if (branch.bonusGear) {
      let bonusLane = null;
      for (let m = invalidateFrom + 6; m <= Math.min(branchTo, invalidateFrom + 28); m++) {
        const slot = k2.chunkMap.get(m);
        if (slot?.row?.refuge) { bonusLane = m; break; }
      }
      if (bonusLane != null) k2.forkBonusLanes.add(bonusLane);
    }

    segVoidCache.clear();
    const lanes = helpers?.lanes;
    if (lanes) {
      for (const ln of lanes.keys()) {
        if (ln >= invalidateFrom) lanes.delete(ln);
      }
    }

    signs.set(invalidateFrom, {
      text: branch.name,
      side: fork.chosen === 'left' ? -1 : 1,
      color: branch.flagBonus > 1 ? '#E9C24F' : '#5B8FD0',
    });
    return { branch, invalidatedFrom: invalidateFrom, branchTo };
  }

  function chooseFork(world, forkIdx, side, helpers) {
    const fk = k2.forks[forkIdx];
    if (!fk || fk.chosen) return null;
    const branch = side === 'left' ? fk.left : fk.right;
    fk.chosen = side;
    onForkChoice(world, fk, branch, helpers);
    return branch;
  }

  return {
    id: 'k2',
    baseAlt: K2_BASE_ALT,
    summitAlt: K2_SUMMIT_ALT,
    summitLane: K2_SUMMIT_LANE,
    summitTop: K2_SUMMIT_TOP,
    mPerLane: K2_M_PER_LANE,
    o2From: K2_O2_FROM,
    o2Step: K2_O2_STEP,
    queueLanes: K2_QUEUE_LANES,
    queueGaps: K2_QUEUE_GAPS,
    biomes: K2_BASE_BIOMES,
    checkpoints: K2_CHECKPOINT_BANDS,
    chapters: K2_CHAPTERS,
    chunks: K2_CHUNKS,
    chunkSize: K2_CHUNK_SIZE,

    summitOpen: true,
    camps,
    checkpointSpecs: k2.checkpointSpecs,
    avalancheLane: k2.avalancheLanes[0],
    avalancheLanes: k2.avalancheLanes,
    yetiFrom: -1,
    guideLane: -1,
    stormPhase: k2.storms[0]?.phase ?? 0,
    storms: k2.storms,
    signs,
    overrides: k2.overrides,
    forks: k2.forks,
    speedMul: k2.speedMul,
    pickups: K2_PICKUPS,

    altitudeAt: k2AltitudeAt,
    biomeAt: k2.worldBiomeAt,
    chapterAt: k2ChapterAt,
    o2TankSeconds: k2O2TankSeconds,
    weatherAt: (world, lane, t) => evalStormWeather(world?.storms || k2.storms, lane, t),
    checkpointLanes(world, deadlySet) {
      return k2.checkpointSpecs.map((c) => {
        let lane = c.at;
        for (let k = c.at; k < c.at + 15; k++) {
          const t = world.getLane(k).type;
          if (!deadlySet.has(t) && t !== 'gate_closed') { lane = k; break; }
        }
        return { ...c, lane, alt: k2AltitudeAt(lane) };
      });
    },
    forcedLaneAt,
    recipeFor,
    flagBonusAt: (lane) => k2.worldBiomeAt(lane).flagBonus || 1,
    segmentHasVoid,
    peekType,
    generateLane,
    onForkChoice,
    chooseFork,
  };
}
