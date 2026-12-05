// K2 (Chogori — Abruzzi Spur) mountain adapter: 1,200-lane / 6-chapter / 5-camp adventure.
// Platformless chasms with timing ice-shards & cracking snow bridges, open floor holes,
// zone-wide alpine wind stretches, 16 hand-authored encounter chunks, and strict fairness invariants.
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

// Base biome spans aligned strictly with the 6 chapters (0, 180, 380, 580, 800, 1020, 1200).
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

// Clean 2-beat onboarding: first open chasm at lane 12, glassy ice from lane 18, first zone-wide wind stretch at lanes 24..44.
export const K2_PRACTICE_LANES = {
  chasmLead: 11,
  chasm: 12,
  chasmExit: 13,
  windStart: 24,
  windEnd: 44,
};
export const K2_HAZARD_GATE_FROM = 24;
const K2_SLIDE_FROM = 18;
const K2_HOLES_FROM = 8;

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

// 16 Hand-Authored 7–12-lane Encounter Chunks with strict Border Invariants:
// - Every chunk starts (idx 0) and ends (idx len-1) on a calm safe/refuge buffer lane.
// - Never >3 deadly lanes in a row; never consecutive chasm lanes (solid bank before & after every chasm).
// - Glassy ice slides always come in pairs (2–3 rows, never 1-row orphans).
// - Zero moving platforms, zero crate walls, zero vault walls, zero single-lane wind rows!
const r = (type, waveState, extra = {}) => ({ type, waveState, ...extra });

export const K2_CHUNKS = [
  // 1. Baltoro Caravan (Ch 1, 8 lanes) — lively porter & yak approach rhythm with floor holes
  {
    id: 'baltoro_caravan', name: 'Караван Балторо', chapters: [1], silhouette: 'caravan', wave: 'build',
    tags: ['moraine', 'movers'],
    rows: [
      r('safe', 'relax'),
      r('porters', 'build'),
      r('yaks', 'build'),
      r('snowballs', 'peak'),
      r('safe', 'fade', { holes: 2, riskyTea: true }),
      r('yaks', 'peak'),
      r('porters', 'fade'),
      r('safe', 'relax', { refuge: true }),
    ],
  },
  // 2. Glacial Rift (Ch 1–2, 8 lanes) — platformless chasms with timing ice-shards & cracking bridges
  {
    id: 'glacial_rift', name: 'Ледниковый разлом', chapters: [1, 2], silhouette: 'stream_ford', wave: 'build',
    tags: ['void', 'ice'],
    rows: [
      r('safe', 'relax'),
      r('chasm', 'build', { bridges: 1 }),
      r('safe', 'fade'),
      r('climbers', 'build'),
      r('safe', 'build'),
      r('chasm', 'peak', { bridges: 1 }),
      r('safe', 'fade'),
      r('safe', 'relax', { refuge: true }),
    ],
  },
  // 3. Moraine Scree (Ch 1–2, 8 lanes) — boulder chutes, floor holes & risky tea detour
  {
    id: 'moraine_scree', name: 'Осыпь Балторо', chapters: [1, 2], silhouette: 'boulder_gate', wave: 'build',
    tags: ['rock', 'chute'],
    rows: [
      r('safe_rock', 'relax'),
      r('snowballs', 'build'),
      r('chute', 'peak', { riskyTea: true }),
      r('safe_rock', 'build', { holes: 2 }),
      r('falling_rock', 'peak'),
      r('snowballs', 'peak'),
      r('safe_rock', 'fade', { holes: 1 }),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 4. Abruzzi Ridge (Ch 1–3, 9 lanes) — granite cover boulders, holes, rockfall & climbers (shines in Wind Zones)
  {
    id: 'abruzzi_ridge', name: 'Ребро Абруцци', chapters: [1, 2, 3], silhouette: 'gust_alley', wave: 'peak',
    tags: ['rock', 'wind'],
    rows: [
      r('safe_rock', 'relax', { cover: true }),
      r('falling_rock', 'build'),
      r('snowballs', 'peak'),
      r('safe_rock', 'fade', { holes: 2, cover: true, riskyTea: true }),
      r('climbers', 'peak'),
      r('falling_rock', 'peak'),
      r('rope', 'fade', { holes: 1, cover: true }),
      r('snowballs', 'fade'),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 5. Chimney Squeeze (Ch 2–3, 9 lanes) — House's Chimney tight walls, holes & leapable boulder chutes
  {
    id: 'chimney_squeeze', name: 'Щель Дымохода', chapters: [2, 3], silhouette: 'chimney_slot', wave: 'peak',
    tags: ['rock', 'narrow'],
    rows: [
      r('safe_rock', 'relax'),
      r('climbers', 'build'),
      r('falling_rock', 'peak'),
      r('safe_rock', 'build', { narrow: true, holes: 1 }),
      r('chute', 'peak', { riskyTea: true }),
      r('safe_rock', 'fade', { narrow: true, holes: 1, cover: true }),
      r('falling_rock', 'peak'),
      r('snowballs', 'fade'),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 6. Glacier Mirror (Ch 1, 4, 9 lanes) — paired glassy ice slide with off-line holes + open chasm (Ch 2 stays rocky!)
  {
    id: 'glacier_mirror', name: 'Зеркало ледника', chapters: [1, 4], silhouette: 'ice_slide', wave: 'build',
    tags: ['ice', 'void', 'slide'],
    rows: [
      r('safe_ice', 'relax'),
      r('slide', 'build', { holes: 1 }),
      r('slide', 'peak', { holes: 2 }),
      r('snowballs', 'peak'),
      r('safe_ice', 'fade'),
      r('safe_ice', 'build'),
      r('chasm', 'peak'),
      r('safe_ice', 'fade', { riskyTea: true }),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 7. Rockfall Gallery (Ch 2–3, 9 lanes) — chute boulders shattering fragile cornices into leapable holes
  {
    id: 'rockfall_gallery', name: 'Галерея камнепада', chapters: [2, 3], silhouette: 'chute_cascade', wave: 'peak',
    tags: ['rock', 'chute'],
    rows: [
      r('safe_rock', 'relax'),
      r('falling_rock', 'build'),
      r('chute', 'peak', { fragile: true, riskyTea: true }),
      r('safe_rock', 'build', { holes: 1, cover: true }),
      r('snowballs', 'peak'),
      r('chute', 'peak', { fragile: true }),
      r('safe_rock', 'fade', { cover: true }),
      r('falling_rock', 'fade'),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 8. Pyramid Switchback (Ch 3, 11 lanes) — Black Pyramid basalt cover, leapable chutes & crisp chasm
  {
    id: 'pyramid_switchback', name: 'Серпантин Пирамиды', chapters: [3], silhouette: 'basalt_spire', wave: 'peak',
    tags: ['rock', 'wind', 'narrow'],
    rows: [
      r('safe_rock', 'relax'),
      r('climbers', 'build'),
      r('falling_rock', 'build'),
      r('safe_rock', 'fade', { narrow: true, holes: 1, cover: true }),
      r('falling_rock', 'peak'),
      r('chute', 'peak', { riskyTea: true }),
      r('safe_rock', 'build', { cover: true }),
      r('chasm', 'peak'),
      r('safe_rock', 'fade'),
      r('snowballs', 'fade'),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 9. Cornice Knife (Ch 3–5, 8 lanes) — fragile cornices beside crisp holes & rockfall
  {
    id: 'cornice_knife', name: 'Нож карниза', chapters: [3, 4, 5], silhouette: 'cornice_ridge', wave: 'peak',
    tags: ['rock', 'ridge'],
    rows: [
      r('safe_rock', 'relax'),
      r('falling_rock', 'build'),
      r('safe_rock', 'fade', { fragile: true, holes: 1, riskyTea: true }),
      r('climbers', 'peak'),
      r('falling_rock', 'peak'),
      r('safe_rock', 'fade', { fragile: true, cover: true }),
      r('snowballs', 'fade'),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 10. Prayer Terrace (Ch 1 ONLY, 7 lanes) — base-camp Baltoro approach caravan breather (zero yaks above Ch 1!)
  {
    id: 'prayer_terrace', name: 'Терраса флажков', chapters: [1], silhouette: 'prayer_arch', wave: 'fade',
    tags: ['breather', 'pass'],
    rows: [
      r('safe', 'relax', { refuge: true }),
      r('sherpas', 'build'),
      r('yaks', 'build'),
      r('safe', 'fade', { holes: 1, riskyTea: true }),
      r('porters', 'peak'),
      r('snowballs', 'fade'),
      r('safe', 'relax', { refuge: true }),
    ],
  },
  // 10b. Ridge Bivouac (Ch 2–4, 7 lanes) — high-altitude breather terrace (climbers & ropes only, zero base-camp yaks!)
  {
    id: 'ridge_bivouac', name: 'Уступ бивака', chapters: [2, 3, 4], silhouette: 'prayer_arch', wave: 'fade',
    tags: ['breather', 'rock', 'pass'],
    rows: [
      r('safe_rock', 'relax', { refuge: true, cover: true }),
      r('climbers', 'build'),
      r('rope', 'fade', { holes: 1, riskyTea: true }),
      r('snowballs', 'build'),
      r('falling_rock', 'peak'),
      r('climbers', 'fade'),
      r('safe_rock', 'relax', { refuge: true }),
    ],
  },
  // 11. Shoulder Chasms (Ch 4–5, 11 lanes) — dramatic platformless chasms, glassy slides & falling ice
  {
    id: 'shoulder_chasms', name: 'Трещины Плеча', chapters: [4, 5], silhouette: 'crevasse_bridge', wave: 'peak',
    tags: ['ice', 'void'],
    rows: [
      r('safe_ice', 'relax'),
      r('chasm', 'build', { bridges: 1 }),
      r('safe_ice', 'fade'),
      r('falling_ice', 'build'),
      r('safe_ice', 'build'),
      r('chasm', 'peak', { bridges: 0 }),
      r('safe_ice', 'fade', { riskyTea: true }),
      r('slide', 'peak', { holes: 2 }),
      r('slide', 'peak', { holes: 2 }),
      r('falling_ice', 'fade'),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 12. Serac Amphitheatre (Ch 4–6, 10 lanes) — serac sweeps, open chasm & ice holes
  {
    id: 'serac_amphitheatre', name: 'Амфитеатр сераков', chapters: [4, 5, 6], silhouette: 'serac_sweep', wave: 'peak',
    tags: ['ice', 'serac', 'void'],
    rows: [
      r('safe_ice', 'relax'),
      r('serac', 'build'),
      r('falling_ice', 'peak'),
      r('safe_ice', 'build'),
      r('chasm', 'peak'),
      r('safe_ice', 'fade', { riskyTea: true }),
      r('snowballs', 'peak'),
      r('serac', 'fade'),
      r('safe_ice', 'fade', { holes: 2 }),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 13. Blue Ice Cascade (Ch 3–6, 9 lanes) — paired glassy slide into serac & falling ice
  {
    id: 'blue_ice_cascade', name: 'Ледяной каскад', chapters: [3, 4, 5, 6], silhouette: 'snow_shelf', wave: 'build',
    tags: ['ice', 'slide'],
    rows: [
      r('safe_ice', 'relax'),
      r('falling_ice', 'build'),
      r('slide', 'build', { holes: 1 }),
      r('slide', 'peak', { holes: 2 }),
      r('safe_ice', 'fade', { cover: true, riskyTea: true }),
      r('falling_ice', 'peak'),
      r('serac', 'peak'),
      r('snowballs', 'fade'),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 14. Bottleneck Gauntlet (Ch 5–6, 12 lanes) — Death Zone headlamps, seracs, chutes & chasm
  {
    id: 'bottleneck_gauntlet', name: 'Коридор Горлышка', chapters: [5, 6], silhouette: 'bottleneck_arch', wave: 'peak',
    tags: ['night', 'serac', 'chute', 'void'],
    rows: [
      r('safe_ice', 'relax', { refuge: true }),
      r('headlamps', 'build'),
      r('falling_ice', 'build'),
      r('serac', 'peak'),
      r('rope', 'fade', { holes: 2, cover: true }),
      r('headlamps', 'peak'),
      r('chute', 'peak', { fragile: true, riskyTea: true }),
      r('safe_ice', 'build'),
      r('chasm', 'peak', { bridges: 0 }),
      r('safe_ice', 'fade'),
      r('headlamps', 'fade'),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 15. Death Zone Traverse (Ch 5–6, 11 lanes) — High-altitude night rope traverse with cornices & holes
  {
    id: 'death_zone_traverse', name: 'Ночной траверс', chapters: [5, 6], silhouette: 'headlamp_line', wave: 'peak',
    tags: ['night', 'wind'],
    rows: [
      r('safe_ice', 'relax'),
      r('headlamps', 'build'),
      r('falling_ice', 'peak'),
      r('serac', 'peak'),
      r('safe_ice', 'fade', { fragile: true, holes: 2, cover: true }),
      r('headlamps', 'peak'),
      r('snowballs', 'peak'),
      r('rope', 'fade', { holes: 2, riskyTea: true }),
      r('falling_ice', 'fade'),
      r('headlamps', 'fade'),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
  // 16. Sunrise Crest Push (Ch 6, 10 lanes) — Final rhythmic synthesis fading into sunrise catharsis
  {
    id: 'sunrise_crest_push', name: 'Штурм рассвета', chapters: [6], silhouette: 'sunrise_crest', wave: 'fade',
    tags: ['night', 'sunrise', 'finale'],
    rows: [
      r('safe_ice', 'relax', { refuge: true }),
      r('headlamps', 'build'),
      r('falling_ice', 'build'),
      r('rope', 'fade', { holes: 1 }),
      r('snowballs', 'peak'),
      r('headlamps', 'peak'),
      r('falling_ice', 'peak'),
      r('safe_ice', 'fade', { riskyTea: true }),
      r('snowballs', 'fade'),
      r('safe_ice', 'relax', { refuge: true }),
    ],
  },
];

const K2_WELCOME_END = 4; // Tight 5-lane spawn runway (0..4); lively K2 pace starts at lane 5

const K2_WELCOME_RECIPE = [
  ['safe', 1],
  ['porters', 3],
  ['yaks', 3],
  ['snowballs', 2],
];

// Zero moving platforms ('stream', 'crevasse', 'crevasse_wide') and zero single-lane 'wind' rows!
export const K2_RECIPES = {
  k2_base: [['safe', 2], ['porters', 3], ['yaks', 3], ['chasm', 2], ['snowballs', 2], ['chute', 1]],
  abruzzi: [['rope', 2], ['falling_rock', 3], ['climbers', 3], ['snowballs', 2], ['safe_rock', 1], ['chute', 2]],
  house_chimney: [['safe_rock', 2], ['climbers', 3], ['falling_rock', 3], ['chasm', 2], ['snowballs', 2], ['chute', 1], ['rope', 1]],
  black_pyramid: [['safe_rock', 1], ['falling_rock', 3], ['snowballs', 3], ['climbers', 2], ['chute', 2], ['serac', 1], ['rope', 1]],
  blue_glacier: [['safe_ice', 1], ['slide', 2], ['chasm', 2], ['snowballs', 3], ['falling_ice', 3], ['serac', 1]],
  karakoram_ridge: [['rope', 1], ['falling_rock', 3], ['snowballs', 3], ['climbers', 3], ['chute', 2], ['safe_rock', 1]],
  prayer_pass: [['safe_rock', 2], ['climbers', 3], ['sherpas', 3], ['rope', 2], ['snowballs', 2]],
  serac_field: [['safe_ice', 1], ['falling_ice', 3], ['snowballs', 3], ['chasm', 2], ['slide', 2], ['serac', 2]],
  bottleneck: [['safe_ice', 1], ['headlamps', 3], ['falling_ice', 3], ['snowballs', 2], ['chute', 1], ['serac', 2], ['rope', 1]],
  traverse_ridge: [['rope', 1], ['headlamps', 3], ['falling_ice', 3], ['snowballs', 3], ['serac', 2], ['safe_ice', 1]],
};

const K2_EXTRA_POOLS = {
  k2_base: ['snowballs', 'sherpas'],
  abruzzi: ['snowballs', 'falling_ice'],
  house_chimney: ['snowballs', 'sherpas'],
  black_pyramid: ['snowballs', 'chasm'],
  blue_glacier: ['falling_rock', 'climbers'],
  karakoram_ridge: ['falling_ice', 'sherpas'],
  prayer_pass: ['climbers', 'falling_rock'],
  serac_field: ['climbers', 'falling_rock'],
  bottleneck: ['snowballs', 'falling_rock'],
  traverse_ridge: ['falling_rock', 'chute'],
};

const K2_PICKUPS = [
  ['token_flag', 0.034, 1],
  ['sherpa_rope', 0.005, 1], // tea merged into the rope: same overall rate the tea had
  ['litter', 0.018, 4],
  ['crampons', 0.0042, 42],
  ['o2_bottle', 0.01, K2_O2_FROM],
];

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
  // K2 assumes Everest mastery: starts briskly at 50% on lane 0 and ramps to 110% by Death Zone (lane 800).
  return Math.min(1.10, 0.50 + 0.60 * Math.max(0, lane) / 800);
}

// Keep mid/high-altitude K2 projectile lanes intense yet readable.
function k2MoverSpecTransform(lane, type, spec) {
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

export const FORK_RUNUP = 4;      // calm rows before a K2 fork
export const FORK_CORRIDOR = 2;   // split rows after the fork gate (lane+2, lane+3); branches start at lane+4

export function alignToChunkBoundary(lane, chunkSize = K2_CHUNK_SIZE) {
  return Math.ceil(lane / chunkSize) * chunkSize;
}

const WAVE_CYCLE = ['build', 'peak', 'fade', 'relax'];

function fillChunkSpan(chunkMap, start, end, rng, { branchBiome = null, prevRef, avoidEnd = null } = {}) {
  let cursor = start;
  let waveIdx = 0;
  let lastId = prevRef?.id || null;
  let lastSil = prevRef?.silhouette || null;

  const allowAtCursor = (c, cur) => {
    if (c.chapters.every((ch) => ch === 1) && cur + c.rows.length > 180) return false;
    for (let i = 0; i < c.rows.length; i++) {
      const ln = cur + i;
      const row = c.rows[i];
      if (ln < K2_SLIDE_FROM && row.type === 'slide') return false;
      if (ln < K2_PRACTICE_LANES.chasm && row.type === 'chasm') return false;
      if (ln < 45 && row.fragile) return false;
    }
    return true;
  };

  while (cursor <= end) {
    const remaining = end - cursor + 1;
    if (remaining < 7) break;

    const chapter = k2ChapterAt(cursor).chapter;
    const targetWave = WAVE_CYCLE[waveIdx % WAVE_CYCLE.length];

    const highAltOk = (c) => chapter === 1 || !c.chapters.every((ch) => ch === 1);
    let pool = K2_CHUNKS.filter((c) => c.rows.length <= remaining && c.chapters.includes(chapter) && allowAtCursor(c, cursor));
    if (!pool.length) pool = K2_CHUNKS.filter((c) => c.rows.length <= remaining && highAltOk(c) && allowAtCursor(c, cursor));
    if (!pool.length) break;

    // Fork branch flavor filtering:
    // - blue_glacier / serac_field pull directly from ALL icy/serac/void chunks (so Ch 2 & Ch 3 Left forks ALWAYS play icy/serac!)
    // - karakoram_ridge / prayer_pass avoid chasms (favor rockfall, wind & chutes)
    if (branchBiome === 'karakoram_ridge') {
      const noVoid = pool.filter((c) => !c.tags.includes('void'));
      if (noVoid.length >= 2) pool = noVoid;
    } else if (branchBiome === 'blue_glacier') {
      const icy = K2_CHUNKS.filter((c) => c.rows.length <= remaining && highAltOk(c) && allowAtCursor(c, cursor) && (c.tags.includes('slide') || c.tags.includes('void') || c.tags.includes('ice')));
      if (icy.length >= 2) pool = icy;
    } else if (branchBiome === 'serac_field') {
      const seracy = K2_CHUNKS.filter((c) => c.rows.length <= remaining && highAltOk(c) && allowAtCursor(c, cursor) && (c.tags.includes('serac') || c.tags.includes('void') || c.tags.includes('ice')));
      if (seracy.length >= 2) pool = seracy;
    } else if (branchBiome === 'prayer_pass') {
      const warm = pool.filter((c) => !c.tags.includes('void'));
      if (warm.length >= 2) pool = warm;
    }

    const noPrevClash = (c) => c.id !== lastId && c.silhouette !== lastSil;
    const noEndClash = (c) => !avoidEnd || (remaining - c.rows.length >= 16) || (c.id !== avoidEnd.id && c.silhouette !== avoidEnd.silhouette);

    let contrasted = pool.filter((c) => noPrevClash(c) && noEndClash(c));
    if (!contrasted.length) {
      contrasted = K2_CHUNKS.filter((c) => c.rows.length <= remaining && highAltOk(c) && allowAtCursor(c, cursor) && noPrevClash(c) && noEndClash(c));
    }
    if (!contrasted.length) break;
    pool = contrasted;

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
      });
    }

    lastId = chosen.id;
    lastSil = chosen.silhouette;
    cursor += chosen.rows.length;
    waveIdx++;
  }
  if (prevRef) { prevRef.id = lastId; prevRef.silhouette = lastSil; }
}

// Build K2's randomized per-run biome table, 5 varying camps, 4 forks, 9 zone-wide Wind Zones, chunks, storms & avalanches.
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

  // 4 distinct tactical route forks (Ch 2, Ch 3, Ch 4, Ch 5) — both sides grant immediate entry perks + distinct terrain!
  const forks = [
    {
      idx: 0, chapter: 2, lane: 248, branchFrom: 252, len: 60, chosen: null,
      left:  { id: 'blue_glacier', name: 'Синий разлом', sky: 'glacier', ground: 'deepice', tag: 'верёвка и Поток', flagBonus: 1, bonusGear: true, entryPerk: 'rope_flow', music: 'cold', tint: '#5FB2EC' },
      right: { id: 'karakoram_ridge', name: 'Скальный кулуар', sky: 'ridge', ground: 'obsidian', tag: 'верёвка и флажки ×2', flagBonus: 2, entryPerk: 'tea', music: 'bold', tint: '#D2774E' },
    },
    {
      idx: 1, chapter: 3, lane: 448, branchFrom: 452, len: 60, chosen: null,
      left:  { id: 'serac_field', name: 'Лабиринт сераков', sky: 'glacier', ground: 'ice', tag: 'Поток и тайник', flagBonus: 1, bonusGear: true, entryPerk: 'flow', music: 'cold', tint: '#5FB2EC' },
      right: { id: 'prayer_pass', name: 'Алый перевал', sky: 'golden', ground: 'pass', tag: 'верёвка и флажки ×2', flagBonus: 2, entryPerk: 'tea', music: 'warm', tint: '#E9965A' },
    },
    {
      idx: 2, chapter: 4, lane: 668, branchFrom: 672, len: 60, chosen: null,
      left:  { id: 'blue_glacier', name: 'Ледяное зеркало', sky: 'glacier', ground: 'deepice', tag: 'верёвка и Поток', flagBonus: 1, bonusGear: true, entryPerk: 'rope_flow', music: 'cold', tint: '#5FB2EC' },
      right: { id: 'karakoram_ridge', name: 'Шквальный гребень', sky: 'k2_dusk', ground: 'obsidian', tag: 'Поток и флажки ×2', flagBonus: 2, entryPerk: 'flow', music: 'bold', tint: '#C45A7C' },
    },
    {
      idx: 3, chapter: 5, lane: 888, branchFrom: 892, len: 60, chosen: null,
      left:  { id: 'serac_field', name: 'Кислородная полка', sky: 'night', ground: 'blueice', tag: 'полный O₂ и тайник', flagBonus: 1, bonusGear: true, entryPerk: 'o2', music: 'night', tint: '#6C8CE6' },
      right: { id: 'karakoram_ridge', name: 'Ночной штурм', sky: 'night', ground: 'obsidian', tag: 'Поток и флажки ×2', flagBonus: 2, entryPerk: 'flow', music: 'bold', tint: '#D0587E' },
    },
  ];
  const forkByLane = new Map();
  const forkGateByLane = new Map();
  const forkReserved = new Set();
  const forkRunupByLane = new Map();   // 4 calm rows before the fork: time to read the signs and pick a side
  const forkCorridorByLane = new Map(); // 2 split rows after the gate: a rock spine keeps the two routes apart
  for (const fk of forks) {
    forkByLane.set(fk.lane, fk);
    forkGateByLane.set(fk.lane + 1, fk);
    for (let d = -FORK_RUNUP; d <= FORK_CORRIDOR + 1; d++) forkReserved.add(fk.lane + d);
    for (let d = 1; d <= FORK_RUNUP; d++) forkRunupByLane.set(fk.lane - d, fk);
    for (let d = 2; d <= FORK_CORRIDOR + 1; d++) forkCorridorByLane.set(fk.lane + d, fk);
  }
  const practiceSet = new Set([K2_PRACTICE_LANES.chasmLead, K2_PRACTICE_LANES.chasm, K2_PRACTICE_LANES.chasmExit]);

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

  // 3 avalanche sprints spaced across Ch 1, Ch 3, Ch 6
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
  const av1 = avoidAval(r.int(118, 142));
  const av2 = avoidAval(r.int(518, 544));
  const av3 = avoidAval(r.int(1080, 1118));
  const avalancheLanes = [av1, av2, av3];

  // 9 deterministic Zone-Wide Alpine Wind Stretches across Ch 1–6 (never overlapping camps, forks, or avalanche runouts!)
  const isWindUnsafe = (ln) => (
    cpForced.has(ln)
    || forkReserved.has(ln)
    || practiceSet.has(ln)
    || K2_QUEUE_LANES.has(ln)
    || K2_QUEUE_GAPS.has(ln)
    || avalancheLanes.some((av) => ln >= av - 1 && ln <= av + 13)
    || ln >= K2_SUNRISE_FROM - 2
  );
  const rawWindBands = [
    { from: 24,   to: 44,   period: 6.8, warn: 1.65, gust: 1.35, strength: 2 }, // Ch 1 guaranteed intro wind zone
    { from: 196,  to: 226,  period: 6.5, warn: 1.60, gust: 1.35, strength: 2 }, // Ch 2
    { from: 316,  to: 346,  period: 6.4, warn: 1.60, gust: 1.40, strength: 2 }, // Ch 2
    { from: 400,  to: 432,  period: 6.2, warn: 1.60, gust: 1.40, strength: 3 }, // Ch 3
    { from: 492,  to: 514,  period: 6.1, warn: 1.60, gust: 1.45, strength: 3 }, // Ch 3
    { from: 612,  to: 648,  period: 6.0, warn: 1.55, gust: 1.45, strength: 3 }, // Ch 4
    { from: 722,  to: 756,  period: 5.9, warn: 1.55, gust: 1.45, strength: 3 }, // Ch 4
    { from: 834,  to: 868,  period: 5.7, warn: 1.55, gust: 1.50, strength: 3 }, // Ch 5
    { from: 1034, to: 1070, period: 5.6, warn: 1.55, gust: 1.55, strength: 3 }, // Ch 6
  ];
  const windZones = [];
  for (let zi = 0; zi < rawWindBands.length; zi++) {
    const b = rawWindBands[zi];
    const jitter = zi === 0 ? 0 : r.int(-4, 4);
    let lo = b.from + jitter;
    let hi = b.to + jitter;
    // Trim cleanly if any endpoint collides with a camp, fork, or avalanche runout
    while (lo <= hi && isWindUnsafe(lo)) lo++;
    while (hi >= lo && isWindUnsafe(hi)) hi--;
    // Also split/trim before any interior unsafe lane so wind zones are contiguous and clean
    let curLo = lo;
    let bestSpan = null;
    for (let ln = lo; ln <= hi + 1; ln++) {
      if (ln > hi || isWindUnsafe(ln)) {
        if (ln - curLo >= 14 && (!bestSpan || (ln - curLo) > (bestSpan[1] - bestSpan[0] + 1))) {
          bestSpan = [curLo, ln - 1];
        }
        curLo = ln + 1;
      }
    }
    if (bestSpan) {
      windZones.push({
        from: bestSpan[0],
        to: bestSpan[1],
        dir: zi === 0 ? 1 : (r.chance(0.5) ? 1 : -1),
        period: b.period,
        warn: b.warn,
        gust: b.gust,
        phase: r.range(0, b.period),
        strength: b.strength,
      });
    }
  }
  // Golden Sunrise "Last Gust" climax band (lanes 1178..1189) right before the final sunlit chasm at 1192!
  windZones.push({
    from: 1178,
    to: 1189,
    dir: r.chance(0.5) ? 1 : -1,
    period: 5.8,
    warn: 1.55,
    gust: 1.35,
    phase: r.range(0, 5.8),
    strength: 2,
  });
  const windZoneAtLane = (ln) => {
    for (const z of windZones) if (ln >= z.from && ln <= z.to) return z;
    return null;
  };

  // 2 atmospheric weather squall / sunbreak pockets STRICTLY disjoint from all Wind Zones, camps, forks & avalanches!
  // Zero double-weather HUD pileups and zero whiteouts hiding holes during a wind shove.
  const isStormBlocked = (ln) => (
    cpForced.has(ln)
    || forkReserved.has(ln)
    || windZones.some((z) => ln >= z.from - 3 && ln <= z.to + 3)
    || avalancheLanes.some((av) => ln >= av - 2 && ln <= av + 13)
    || ln >= K2_SUNRISE_FROM - 2
  );
  const rawStormBands = [
    { from: 454, to: 486 }, // Ch 3 Black Pyramid sunbreak/squall (cleanly between Wind Zones 3 & 4)
    { from: 912, to: 954 }, // Ch 5 Death Zone high squall (cleanly between Wind Zones 7 & 8)
  ];
  const storms = [];
  for (const sb of rawStormBands) {
    let curLo = sb.from;
    let bestSpan = null;
    for (let ln = sb.from; ln <= sb.to + 1; ln++) {
      if (ln > sb.to || isStormBlocked(ln)) {
        if (ln - curLo >= 16 && (!bestSpan || (ln - curLo) > (bestSpan[1] - bestSpan[0] + 1))) {
          bestSpan = [curLo, ln - 1];
        }
        curLo = ln + 1;
      }
    }
    if (bestSpan) {
      storms.push({ from: bestSpan[0], to: bestSpan[1], phase: r.range(0, WEATHER_PERIOD) });
    }
  }

  // 5 supply caches (one per chapter 1..5)
  const avSet = new Set(avalancheLanes);
  const avoidAll = (ln) => {
    let x = avoidSpecial(ln);
    while (avSet.has(x)) x = avoidSpecial(x + 1);
    return x;
  };
  const cacheLanes = new Set([
    avoidAll(r.int(62, 78)),
    avoidAll(r.int(218, 238)),
    avoidAll(r.int(405, 434)),
    avoidAll(r.int(610, 650)),
    avoidAll(r.int(828, 868)),
  ]);

  // Per-run enemy & lane recipe perturbation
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

  // 3D Meso-Weenie Landmarks snapped onto calm lanes
  const CALM_LANDMARK_TYPES = new Set(['safe', 'safe_ice', 'safe_rock', 'rope', 'camp']);
  const isCalmForLandmark = (ln) => {
    if (ln >= K2_SUMMIT_LANE) return true;
    if (ln === K2_SUNRISE_FROM) return true;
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
    avalancheLanes, storms, windZones, windZoneAtLane, cacheLanes, forkBonusLanes, recipes, speedMul,
    forks, forkByLane, forkGateByLane, forkRunupByLane, forkCorridorByLane, landmarks, chunkMap,
  };
}

export function createK2Adapter(baseSeed, opts = {}) {
  const k2 = buildK2Layout(baseSeed);
  const camps = k2.checkpointSpecs.map((c) => ({ band: c.band, lane: c.at, name: c.name, key: `k2_${c.band}` }));

  // Per-world signposts for K2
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
  for (const z of k2.windZones) {
    if (!signs.has(z.from)) {
      signs.set(z.from, { text: 'Шквальный гребень', side: z.dir > 0 ? -1 : 1, color: '#4A8BC2' });
    }
  }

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
    const fkRun = k2.forkRunupByLane.get(n);
    if (fkRun) return { type: 'safe_rock', calm: true, special: 'fork_runup', fork: fkRun };
    const fkCor = k2.forkCorridorByLane.get(n);
    if (fkCor) return { type: 'safe_rock', calm: true, special: 'fork_corridor', fork: fkCor };
    if (n === K2_PRACTICE_LANES.chasmLead) return { type: 'safe', calm: true, practice: 'chasm_lead' };
    if (n === K2_PRACTICE_LANES.chasm) return { type: 'chasm', calm: false, practice: 'chasm' };
    if (n === K2_PRACTICE_LANES.chasmExit) return { type: 'safe', calm: true, practice: 'chasm_exit' };
    if (k2.cacheLanes.has(n)) return { type: 'safe_rock', calm: true, cache: true };
    if (K2_QUEUE_LANES.has(n)) return { type: 'queue', calm: false };
    if (K2_QUEUE_GAPS.has(n)) return { type: 'rope', calm: true, refuge: true };
    if (n === 1191) return { type: 'safe_ice', calm: true };
    if (n === 1192) return { type: 'chasm', calm: false };
    if (n === 1193) return { type: 'safe_ice', calm: true };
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

    const chSlot = k2.chunkMap.get(lane);
    if (chSlot) {
      let t = chSlot.row.type;
      if (chased && (t === 'chasm' || t === 'serac' || t === 'chute')) {
        t = rng.chance(0.45) ? 'safe_rock' : 'sherpas';
      }
      return t;
    }

    if (lane >= K2_SUNRISE_FROM && lane < K2_SUMMIT_LANE) {
      const off = lane - K2_SUNRISE_FROM;
      // 1175 calm break -> 1178..1189 golden-hour Last Gust -> 1191..1193 final sunlit chasm -> 1194..1199 summit dash
      if (off === 0 || off >= 21) return 'safe_ice';
      const pattern = ['safe_ice', 'snowballs', 'rope', 'falling_ice', 'safe_ice', 'headlamps', 'rope', 'snowballs'];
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

    // Defensive guard: never allow Everest moving platforms or old single-lane wind on K2
    if (PLATFORM.has(type) || type === 'wind') type = 'snowballs';

    if (MOVING_TYPES.has(prev1) && !PLATFORM.has(prev1) && rng.chance(0.35) && prev1 !== prev2 && recipe.some(([t]) => t === prev1)) type = prev1;

    // Never place chasm before intro chasm (lane 12), consecutively, or immediately before/after another chasm or forced lane
    const nextForcedSpec = forcedLaneAt(world, lane + 1);
    const nextChunk = k2.chunkMap.get(lane + 1);
    if (type === 'chasm') {
      const nextIsChasm = nextForcedSpec?.type === 'chasm' || nextChunk?.row?.type === 'chasm';
      if (lane < K2_PRACTICE_LANES.chasm || prev1 === 'chasm' || nextIsChasm || !CALM_SAFE.has(prev1)) {
        type = 'snowballs';
      }
    }

    // Keep glassy slides out until lane 38
    if (lane < K2_SLIDE_FROM && type === 'slide') type = 'snowballs';

    // Anti-empty-strip pacing outside welcome runway
    if (lane > K2_WELCOME_END) {
      const movingChoices = recipe.filter(([t]) => MOVING_TYPES.has(t) && !PLATFORM.has(t));
      const pickMover = () => (movingChoices.length ? weightedPick(rng, movingChoices)[0] : 'falling_rock');
      if (PASSIVE_HAZARDS.has(type) && PASSIVE_HAZARDS.has(prev1)) type = pickMover();
      const prevNoMover = !MOVING_TYPES.has(prev1) && prev1 !== 'camp' && prev1 !== 'chasm' && !MOVING_TYPES.has(prev2) && prev2 !== 'camp' && prev2 !== 'chasm';
      if (prevNoMover && !MOVING_TYPES.has(type) && type !== 'slide' && type !== 'chasm') type = pickMover();
    }

    // Ice fields: ALWAYS 2–3 glassy rows in a row (never a 1-row orphan)
    const nextLocked = !!nextForcedSpec || !!nextChunk;
    const next2Locked = !!forcedLaneAt(world, lane + 2) || k2.chunkMap.has(lane + 2);
    let iceRun = 0; for (const p of [prev1, prev2, prev3]) { if (p === 'slide') iceRun++; else break; }
    if (iceRun === 0 && type === 'slide' && (nextLocked || next2Locked || lane < K2_SLIDE_FROM || prev1 === 'chasm')) type = 'rope';
    else if (iceRun === 1) type = 'slide';
    else if (iceRun >= 2) { if (iceRun === 2 && !nextLocked && rng.chance(0.4)) type = 'slide'; else if (type === 'slide') type = 'rope'; }

    // Avalanche run-out: no chasms, seracs, or chutes while it chases you
    if (chased && (type === 'chasm' || type === 'serac' || type === 'chute')) {
      type = rng.chance(0.45) ? 'safe_rock' : 'sherpas';
    }

    // Never two calm rows in a row on fallback lanes (except calm takeoff bank right before a chasm)
    const nextIsChasm = nextForcedSpec?.type === 'chasm' || nextChunk?.row?.type === 'chasm';
    const nextFixedCalm = !!(nextForcedSpec && nextForcedSpec.calm) || !!(nextChunk && CALM_SAFE.has(nextChunk.row.type));
    if (CALM_SAFE.has(type) && !nextIsChasm && prev1 !== 'chasm' && (CALM_SAFE.has(prev1) || prev1 === 'camp' || nextFixedCalm)) {
      const hazards = recipe.filter(([t]) => DEADLY.has(t) && !PLATFORM.has(t) && t !== 'chasm' && t !== 'wind' && !(chased && (t === 'serac' || t === 'chute')));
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

  function segmentHasVoid(world, n) {
    // K2 segments above the welcome runway always contain chasms and/or open floor holes (so Sherpa ropes are always useful!)
    return n < K2_SUMMIT_LANE;
  }

  function generateLane(world, n, helpers) {
    const {
      lanes, pickSeed, pathAt, getLane, makeMovers, applyCampGift, campByLane,
      COLS, DECO, WRAP, DEADLY, CHASE_LEN,
    } = helpers;
    if (lanes.has(n)) return lanes.get(n);

    // Iterative predecessor warm-up: prevents call-stack overflow on cold jumps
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
    const windZone = k2.windZoneAtLane(n);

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
    } else if (String(forced?.special || '').startsWith('fork')) {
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
      obstacles: new Map(), pickups: new Map(), fragile: new Set(),
      holes: new Set(), bridges: new Set(),
      starlight: new Set(), deco: [], special: null,
    };
    if (forced?.refuge || rowSpec?.refuge) lane.refuge = true;
    if (forced?.practice) lane.practice = forced.practice;
    if (windZone) lane.inWindZone = true;

    lanes.set(n, lane);

    const type = typeFor(world, n, rng, biome, helpers);
    lane.type = type;

    const moving = type === 'chasm' ? null : makeMovers(n, type, rng, d, {
      speedMul: k2.speedMul,
      specTransform: (ln, tp, sp) => k2MoverSpecTransform(ln, tp, sp),
    });
    if (moving) Object.assign(lane, moving);

    const path = pathAt(n);
    const prevPath = n > 0 ? pathAt(n - 1) : path;
    const nextPath = n < K2_SUMMIT_LANE ? pathAt(n + 1) : path;
    const inAvalRunout = k2.avalancheLanes.some((av) => n >= av && n <= av + CHASE_LEN);
    const isProtected = (c) => c === path || c === prevPath || (inAvalRunout && c === nextPath);

    // Platformless Chasm lane: deep open abyss with sweeping timing ice-shards & optional cracking snow bridges
    if (type === 'chasm') {
      const prevChasmDir = n > 2 && lanes.get(n - 2)?.type === 'chasm' ? lanes.get(n - 2).dir : null;
      lane.dir = prevChasmDir ? -prevChasmDir : (rng.chance(0.5) ? 1 : -1);
      lane.speed = forced?.practice === 'chasm'
        ? 2.5
        : rng.range(3.0, 4.3) * (0.85 + 0.35 * d);
      const shardCount = forced?.practice === 'chasm' ? 2 : (chapter.chapter >= 5 ? 4 : 3);
      const spacing = WRAP / shardCount;
      const x0 = rng.range(-WRAP / 2, WRAP / 2);
      lane.chasmShards = [];
      for (let i = 0; i < shardCount; i++) {
        lane.chasmShards.push({ x0: x0 + i * spacing, len: 1.35, kind: 'ice_shard' });
      }
      // Cracking snow bridges (0–2 tiles; practice lane 12 always places 1 bridge 2 cols off-path so open chasm sits ahead!)
      if (forced?.practice === 'chasm') {
        const bCol = path >= 0 ? Math.max(-COLS + 1, path - 2) : Math.min(COLS - 1, path + 2);
        lane.bridges.add(bCol);
      } else {
        let wantBridges = rowSpec?.bridges;
        if (wantBridges == null) {
          wantBridges = n === 1192
            ? 1
            : chapter.chapter <= 2
              ? (rng.chance(0.65) ? 1 : 2)
              : (rng.chance(0.58) ? 1 : 0);
        }
        if (wantBridges > 0) {
          const cands = [];
          for (let c = -COLS + 1; c <= COLS - 1; c++) {
            if (c !== path) cands.push(c); // keep primary path column open to invite timing leaps
          }
          for (let i = 0; i < wantBridges && cands.length; i++) {
            const idx = rng.int(0, cands.length - 1);
            const col = cands.splice(idx, 1)[0];
            lane.bridges.add(col);
          }
        }
      }
    }

    if (type === 'serac') {
      lane.period = Math.max(4.8, rng.range(5.2, 7.4) * (1 - 0.18 * d));
      lane.phase = rng.range(0, lane.period);
      lane.warn = 1.25;
      lane.sweepSpeed = 14;
      lane.dir = rng.chance(0.5) ? 1 : -1;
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

    if (type === 'slide') lane.ground = 'glass';
    if (staticKinds) {
      const density = type === 'camp' ? 0.24 : type === 'slide' ? 0.14 : 0.14 + 0.08 * d;
      for (let c = -COLS; c <= COLS; c++) {
        if (isProtected(c) || n <= 0 || (n <= 1 && Math.abs(c) <= 1)) continue;
        if (type === 'slide' && (Math.abs(c) === COLS || Math.abs(c - path) <= 1)) continue;
        if (forced?.practice) continue;
        if (rng.chance(density)) {
          lane.obstacles.set(c, rng.pick(staticKinds));
        }
      }
      // Keep calm strips visually grounded (at least 2 props off corridor)
      if (n > 2 && type !== 'slide' && !forced?.practice && !inAvalRunout && lane.obstacles.size < 2) {
        const cands = [];
        for (let c = -COLS; c <= COLS; c++) if (!isProtected(c) && !lane.obstacles.has(c)) cands.push(c);
        while (lane.obstacles.size < 2 && cands.length) {
          const col = cands.splice(rng.int(0, cands.length - 1), 1)[0];
          lane.obstacles.set(col, rng.pick(staticKinds));
        }
      }
    }

    // Tactical windbreak boulders on calm lanes inside Wind Zones (gives real rock-cover & catch-bumper play!)
    if (windZone && staticKinds && type !== 'camp' && type !== 'slide' && !forced?.practice && !inAvalRunout) {
      const wantCover = rowSpec?.cover ? 2 : 1;
      let placed = 0;
      for (const offset of [-1, 1, -2, 2]) {
        if (placed >= wantCover || lane.obstacles.size >= 3) break;
        const col = path + offset;
        if (Math.abs(col) < COLS && !isProtected(col) && !lane.obstacles.has(col) && !lane.obstacles.has(col - 1) && !lane.obstacles.has(col + 1)) {
          lane.obstacles.set(col, 'slate_boulder');
          placed++;
        }
      }
    }

    // House's Chimney / narrow ridge walls: edge columns close in with rock walls (never blocking corridor)
    if ((biome.id === 'house_chimney' || biome.id === 'karakoram_ridge' || rowSpec?.narrow) && staticKinds && n > 4 && type !== 'camp' && type !== 'slide' && !forced?.practice && !inAvalRunout) {
      for (const edge of [-COLS, COLS]) {
        if (!isProtected(edge) && !lane.obstacles.has(edge) && (rowSpec?.narrow || rng.chance(0.65))) {
          lane.obstacles.set(edge, 'slate_boulder');
        }
      }
    }

    // Chasm takeoff & landing rims stay clean on corridor + bridge columns so every chasm leap & bridge is 100% fair!
    const below = n > 0 ? peekType(world, n - 1, helpers) : 'safe';
    const above = n > 0 ? peekType(world, n + 1, helpers) : 'safe';
    const isChasmBank = type !== 'chasm' && n > 0 && (below === 'chasm' || above === 'chasm');
    const isSlideBank = type !== 'slide' && n > 0 && (below === 'slide' || above === 'slide');
    if (isChasmBank || isSlideBank || forced?.practice === 'chasm_lead' || forced?.practice === 'chasm_exit') {
      for (const c of [...lane.obstacles.keys()]) {
        if (Math.abs(c) <= COLS) lane.obstacles.delete(c);
      }
    }

    // Structural corridor & anti-pocket invariant pass
    if (!forced?.practice && lane.obstacles.size > 0) {
      lane.obstacles.delete(path);
      lane.obstacles.delete(prevPath);
      if (inAvalRunout) lane.obstacles.delete(nextPath);

      const maxAdj = type === 'slide' ? 1 : 2;
      let run = 0;
      for (let c = -COLS; c <= COLS; c++) {
        if (lane.obstacles.has(c)) {
          run++;
          if (run > maxAdj) { lane.obstacles.delete(c); run = 0; }
        } else {
          run = 0;
        }
      }

      const maxObs = inAvalRunout ? 1 : type === 'slide' ? 2 : 3;
      if (lane.obstacles.size > maxObs) {
        const removable = [...lane.obstacles.keys()];
        removable.sort((a, b) => Math.abs(a - nextPath) - Math.abs(b - nextPath));
        for (const col of removable) {
          if (lane.obstacles.size <= maxObs) break;
          lane.obstacles.delete(col);
        }
      }
    }

    // Universal dead-end exit guard for predecessor lane (n - 1)
    const prevL = n > 0 ? lanes.get(n - 1) : null;
    const prev2L = n > 1 ? lanes.get(n - 2) : null;
    const cellSolid = (L, col) => !!L && L.type !== 'chasm' && Math.abs(col) <= COLS && !L.obstacles.has(col) && !L.fragile?.has(col) && !L.holes?.has(col);
    let mustStaySolid = null;
    if (type !== 'chasm' && prevL && prevL.type !== 'chasm' && n >= 2) {
      for (let c = -COLS; c <= COLS; c++) {
        if (prevL.obstacles.has(c) || prevL.holes?.has(c)) continue;
        const hasOtherSolidExit = cellSolid(prevL, c - 1) || cellSolid(prevL, c + 1) || cellSolid(prev2L, c);
        if (hasOtherSolidExit) continue;
        if (!mustStaySolid) mustStaySolid = new Set();
        mustStaySolid.add(c);
        lane.obstacles.delete(c);
      }
    }

    // Open Floor Holes (`lane.holes`): genuine spatial traps that synergize with Wind Shoves, Glassy Ice, and Gap Leaps!
    // Clutter cap: at most 1 hole on chute lanes or after a 2-hole predecessor row so Ch 3–5 read cleanly!
    // In Ch 3 & Ch 6 avalanche runouts (n >= 380) and the Golden Sunrise Last Gust (1178..1189), allow 1 jumpable hole so Leap surges shine!
    const holeEligibleType = staticKinds || type === 'chute';
    const avalHoleOk = inAvalRunout && n >= 380 && type !== 'chute';
    const sunriseHoleOk = n >= 1178 && n <= 1189 && windZone;
    const allowHoles = holeEligibleType && type !== 'camp' && !isChasmBank && (!inAvalRunout || avalHoleOk) && !lane.refuge
      && rowSpec?.waveState !== 'relax' && n >= K2_HOLES_FROM && (n < K2_SUNRISE_FROM || sunriseHoleOk) && !forced;
    if (allowHoles) {
      let targetHoles = rowSpec?.holes ?? 0;
      if (!targetHoles) {
        if (avalHoleOk) targetHoles = rng.chance(0.45) ? 1 : 0;
        else if (sunriseHoleOk) targetHoles = rng.chance(0.52) ? 1 : 0;
        else if (windZone && rng.chance(0.55)) targetHoles = rng.int(1, 2);
        else if (type === 'slide' && rng.chance(0.62)) targetHoles = rng.int(1, 2);
        else if (type !== 'chute' && rng.chance(0.24 + 0.10 * d)) targetHoles = rng.int(1, 2);
      }
      if (type === 'chute' || avalHoleOk || sunriseHoleOk) targetHoles = Math.min(targetHoles, 1);
      if (prevL?.holes?.size >= 2) targetHoles = Math.min(targetHoles, 1);
      if (targetHoles > 0) {
        const cands = [];
        for (let c = -COLS; c <= COLS; c++) {
          if (isProtected(c) || c === nextPath) continue;
          if (lane.obstacles.has(c)) continue;
          if (mustStaySolid && mustStaySolid.has(c)) continue;
          if (type === 'slide' && Math.abs(c - path) <= 1) continue;
          // Prioritize holes 2–3 tiles downwind inside Wind Zones so an unbraced shove is genuinely scary!
          const downwindBias = windZone && Math.sign(c - path) === windZone.dir && Math.abs(c - path) >= 2 && Math.abs(c - path) <= 3;
          cands.push({ col: c, prio: downwindBias ? 0 : 1 });
        }
        cands.sort((a, b) => a.prio - b.prio || (rng.next() - 0.5));
        for (const cand of cands) {
          if (lane.holes.size >= targetHoles) break;
          const c = cand.col;
          // Never adjacent to another hole (keeps every single hole leapable with E/Shift!)
          if (lane.holes.has(c - 1) || lane.holes.has(c + 1)) continue;
          // Never strip predecessor cell's only solid exit
          if (prevL && prevL.type !== 'chasm' && !prevL.obstacles.has(c) && !prevL.holes?.has(c)) {
            const hasOtherExit = cellSolid(prevL, c - 1) || cellSolid(prevL, c + 1) || cellSolid(prev2L, c);
            if (!hasOtherExit) continue;
          }
          // Ensure tile isn't boxing adjacent tiles into pockets
          const leftSolid = cellSolid(lane, c - 1);
          const rightSolid = cellSolid(lane, c + 1);
          if (!leftSolid && !rightSolid) continue;
          lane.holes.add(c);
        }
      }
    }

    // Crumbling snow cornices: roll in at lane 45+ (never stacked onto 2-hole rows, obstacles, refuges, banks, camps)
    const allowFragile = (staticKinds || type === 'chute') && type !== 'camp' && type !== 'slide' && !isChasmBank && !inAvalRunout
      && !lane.refuge && rowSpec?.waveState !== 'relax' && n >= 45 && n < K2_SUNRISE_FROM && !forced && lane.holes.size <= 1;
    if (allowFragile && (rowSpec?.fragile || (['abruzzi', 'house_chimney', 'black_pyramid', 'karakoram_ridge', 'serac_field', 'bottleneck', 'traverse_ridge'].includes(biome.id) && rng.chance(0.34)))) {
      for (let c = -COLS; c <= COLS; c++) {
        if (lane.obstacles.has(c) || lane.holes.has(c)) continue;
        if ((n < 60 && (c === path || c === prevPath)) || (mustStaySolid && mustStaySolid.has(c))) continue;
        if (!rng.chance(rowSpec?.fragile ? 0.40 : 0.24)) continue;
        if (prevL && prevL.type !== 'chasm' && !prevL.obstacles.has(c) && !prevL.holes?.has(c)) {
          const hasOtherExit = cellSolid(prevL, c - 1) || cellSolid(prevL, c + 1) || cellSolid(prev2L, c);
          if (!hasOtherExit) continue;
        }
        const hasSideRoom = cellSolid(lane, c - 1) || cellSolid(lane, c + 1);
        if (!hasSideRoom) continue;
        if (lane.fragile.has(c - 1) && !cellSolid(lane, c - 2)) continue;
        lane.fragile.add(c);
      }
    }

    // Pickups (per-run pickSeed; risk-reward placement beside holes, inside chutes, and behind open chasms!)
    const calm = !!staticKinds;
    if (n > 0 && type !== 'chasm' && type !== 'queue' && type !== 'gate_closed') {
      const pr = makeRng(pickSeed ^ Math.imul(n + 104729, 2654435761));
      const free = [];
      for (let c = -COLS; c <= COLS; c++) {
        if (!lane.obstacles.has(c) && !lane.holes.has(c)) free.push(c);
      }
      const k = calm ? 1 : 0.36;
      const flagK = calm ? 0.65 : 1.3;
      if (pr.chance(0.055 * flagK) && free.length >= 3) {
        const len = pr.int(2, 4), i0 = pr.int(0, Math.max(0, free.length - len));
        for (let i = i0; i < i0 + len && i < free.length; i++) {
          if (free[i] - free[i0] === i - i0) lane.pickups.set(free[i], 'token_flag');
        }
      }
      const mood = 0.4 + pr.next() * 1.4;
      for (const c of free) {
        if (lane.pickups.has(c)) continue;
        let rVal = pr.next();
        for (const [kind, p, from] of K2_PICKUPS) {
          if (n < from) continue;
          const mul = kind === 'token_flag' ? flagK * mood : k;
          const q = p * mul;
          if (rVal < q) { lane.pickups.set(c, kind); break; }
          rVal -= q;
        }
      }
      // Intro chasm landing reward right on path!
      if (forced?.practice === 'chasm_exit') {
        lane.pickups.set(prevPath, 'token_flag');
      }
      // Bold-leap reward on chasm landing lanes: place tea/flag opposite any snow bridge to reward timing the leap!
      if (below === 'chasm' && prevL && !forced?.practice) {
        const openLandingCols = free.filter((c) => !prevL.bridges?.has(c));
        if (openLandingCols.length) {
          const targetCol = openLandingCols.includes(path) ? path : pr.pick(openLandingCols);
          lane.pickups.set(targetCol, pr.chance(0.15) ? 'sherpa_rope' : 'token_flag');
        }
      }
      // Risky detour tea/flag placement (replaces boring crate walls with genuine risk/reward!)
      if (rowSpec?.riskyTea && free.length) {
        let spot = null;
        if (type === 'chute' && lane.chutes?.length) {
          spot = lane.chutes.find((ch) => free.includes(ch.col))?.col ?? null;
        }
        if (spot == null && lane.holes.size) {
          const besideHole = free.filter((c) => lane.holes.has(c - 1) || lane.holes.has(c + 1));
          if (besideHole.length) spot = pr.pick(besideHole);
        }
        if (spot == null) {
          const offLine = free.filter((c) => Math.abs(c - path) >= 2);
          spot = offLine.length ? pr.pick(offLine) : free[0];
        }
        if (spot != null) {
          lane.pickups.set(spot, pr.chance(0.3) ? 'sherpa_rope' : 'token_flag');
        }
      }
      // Supply caches & fork bonus-gear refuges (K2 uses sherpa_rope / crampons — zero legacy ice_axe_pickup!)
      if (calm && (k2.cacheLanes.has(n) || k2.forkBonusLanes.has(n)) && !lane.holes.has(path)) {
        const gear = pr.pick(['sherpa_rope', 'crampons', 'sherpa_rope']);
        lane.pickups.set(path, gear);
        for (const dc of [-1, 1]) {
          if (Math.abs(path + dc) <= COLS && !lane.obstacles.has(path + dc) && !lane.holes.has(path + dc)) {
            lane.pickups.set(path + dc, 'token_flag');
          }
        }
      }
      // Death Zone / Bottleneck / Summit Push: guaranteed O2 bottle per 8-lane block on calm rows + queue gaps + high camps
      // Never overwrite a supply/fork gear cache on `path`: place O2 beside it on an adjacent free column instead!
      if (calm && n >= K2_O2_FROM && n < K2_SUMMIT_LANE && !lane.obstacles.has(path) && !lane.holes.has(path)) {
        const b0 = K2_O2_FROM + Math.floor((n - K2_O2_FROM) / K2_O2_STEP) * K2_O2_STEP;
        const from = b0 + makeRng(pickSeed ^ Math.imul(b0 + 3, 40503)).int(0, 2);
        let earlier = false; for (let m = from; m < n; m++) if (!DEADLY.has(getLane(m).type)) { earlier = true; break; }
        if ((n >= from && !earlier) || K2_QUEUE_GAPS.has(n) || campByLane.has(n)) {
          const isCache = k2.cacheLanes.has(n) || k2.forkBonusLanes.has(n);
          let o2Col = path;
          if (isCache && lane.pickups.has(path)) {
            const alt = [path + 1, path - 1, path + 2, path - 2].find((c) => Math.abs(c) <= COLS && !lane.obstacles.has(c) && !lane.holes.has(c));
            if (alt != null) o2Col = alt;
          }
          lane.pickups.set(o2Col, 'o2_bottle');
        }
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
      lane.holes.clear();
    } else if (forced?.special === 'fork_gate' || forced?.special === 'fork_corridor') {
      // the split: a rock spine on the centre column, so you step left or right — never straight up the middle
      lane.special = forced.special;
      lane.fork = forced.fork;
      lane.obstacles.clear();
      lane.fragile.clear();
      lane.holes.clear();
      lane.obstacles.set(0, 'slate_boulder');
      lane.pickups?.delete?.(0);
    } else if (forced?.special === 'fork_runup') {
      lane.special = 'fork_runup';
      lane.fork = forced.fork;
      lane.fragile.clear();
      lane.holes.clear();
      for (const c of [...lane.obstacles.keys()]) if (Math.abs(c) <= 2) lane.obstacles.delete(c);
    }

    const hasCrossTraffic = (lane.movers && !lane.platform) || lane.type === 'serac' || lane.type === 'chasm';
    if (k2.landmarks.has(n) && (n >= K2_SUMMIT_LANE || !hasCrossTraffic)) {
      lane.landmark = k2.landmarks.get(n);
    }

    // Final 25-lane golden sunrise catharsis before K2 Summit (solid snow shoulders — no alternating drop-slits!)
    if (n >= K2_SUNRISE_FROM && n < K2_SUMMIT_LANE) {
      lane.sunriseBreak = true;
      lane.sky = 'sunrise';
      lane.ground = 'snow';
      lane.biomeName = 'Рассветный гребень';
    }

    // Interactive K2 Summit plateau (lanes 1200..1208; open sky above 1208)
    if (n === K2_SUMMIT_LANE) lane.special = 'summit';
    if (n >= K2_SUMMIT_LANE) {
      lane.obstacles.clear(); lane.pickups.clear(); lane.fragile.clear(); lane.holes.clear(); lane.bridges.clear(); lane.starlight.clear(); lane.deco = [];
      lane.partnerGift = null; lane.ground = 'snow'; lane.sky = 'sunrise';
      if (n > K2_SUMMIT_TOP) lane.summitVoid = true;
      else lane.summitZone = true;
    }

    // Decorative columns beyond the playable area
    if (!hasCrossTraffic && n < K2_SUMMIT_LANE) {
      for (let c = COLS + 1; c <= DECO; c++) {
        for (const side of [-1, 1]) {
          if (rng.chance(0.24)) lane.deco.push({ x: side * c, kind: rng.pick(decoForK2(biome.id, lane.silhouette)) });
        }
      }
    }
    return lane;
  }

  function onForkChoice(world, fork, branch, helpers) {
    if (!fork || !branch) return null;
    const invalidateFrom = Math.max(fork.branchFrom ?? 0, fork.lane + FORK_CORRIDOR + 2);
    const branchTo = invalidateFrom + fork.len - 1;
    const lookFrom = fork.lane + 2; // the split corridor already wears the new route's ground and sky

    for (let i = k2.forkOverrides.length - 1; i >= 0; i--) {
      const o = k2.forkOverrides[i];
      if (o.from <= branchTo && o.to >= lookFrom) k2.forkOverrides.splice(i, 1);
    }
    const entry = {
      id: branch.id,
      name: branch.name,
      sky: branch.sky,
      ground: branch.ground,
      from: lookFrom,
      to: branchTo,
      flagBonus: branch.flagBonus || 1,
      fork: true, music: branch.music || null, tint: branch.tint || null,
    };
    k2.forkOverrides.unshift(entry);
    for (let i = k2.overrides.length - 1; i >= 0; i--) {
      const o = k2.overrides[i];
      if (o.from >= lookFrom && o.to <= branchTo) k2.overrides.splice(i, 1);
    }
    k2.overrides.unshift(entry);

    k2.rescheduleForkChunks(fork, branch, invalidateFrom, branchTo);
    if (branch.bonusGear) {
      let bonusLane = null;
      for (let m = invalidateFrom + 6; m <= Math.min(branchTo, invalidateFrom + 30); m++) {
        const slot = k2.chunkMap.get(m);
        if (slot?.row?.refuge) { bonusLane = m; break; }
      }
      if (bonusLane == null) {
        const CALM_SET = new Set(['safe', 'safe_ice', 'safe_rock', 'rope']);
        for (let m = invalidateFrom + 6; m <= Math.min(branchTo, invalidateFrom + 30); m++) {
          const slot = k2.chunkMap.get(m);
          if (slot && CALM_SET.has(slot.row.type)) { bonusLane = m; break; }
        }
      }
      if (bonusLane != null) k2.forkBonusLanes.add(bonusLane);
    }

    const lanes = helpers?.lanes;
    if (lanes) {
      for (const ln of lanes.keys()) {
        if (ln >= lookFrom) lanes.delete(ln);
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
    windZones: k2.windZones,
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
