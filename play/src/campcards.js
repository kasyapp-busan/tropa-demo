// K2 Campfire 1-of-3 Choice Cards, Base Camp 3-Style Starter Kits & Partner Camp Gift presets.
// Plain, warm Russian copy — zero numbers or stat spreadsheets on cards.
import { findSafeShortcutTarget } from './world.js';
import { activeModifierIds } from './k2actions.js';

export const MAX_TWISTS = 4;

// Base Camp 1-of-3 Starter Kits (sit in state.starterKit OUTSIDE MAX_TWISTS = 4).
// Each changes actual gameplay verbs from lane 1 to the summit.
export const K2_STARTER_KITS = Object.freeze([
  {
    id: 'kit_leaper',
    icon: '⛏',
    name: 'Ледоруб-крюк',
    desc: 'Прыжок через провалы быстрее заряжается, сам обходит преграды, дарит мгновение защиты на приземлении и лишний флажок.',
    chipTitle: 'Ледоруб-крюк: гибкий быстрый прыжок',
  },
  {
    id: 'kit_crampons',
    icon: '🥾',
    name: 'Стальные кошки',
    desc: 'Гладкий лёд больше не скользит, шквал сдвигает слабее, а точный упор на ветру щедро награждает.',
    chipTitle: 'Стальные кошки: твёрдый шаг на льду и ветру',
  },
  {
    id: 'kit_belay',
    icon: '🏮',
    name: 'Страховка и фонарь',
    desc: 'Раз за участок страховка вытянет из провала, фонарь ярче в темноте и буране, а камнепады видны раньше.',
    chipTitle: 'Страховка и фонарь: спасение из провала и широкий свет',
  },
]);

export const STARTER_KIT_BY_ID = new Map(K2_STARTER_KITS.map((k) => [k.id, k]));
// Map legacy saved kit IDs gracefully so existing players never lose selection
STARTER_KIT_BY_ID.set('kit_thermos', K2_STARTER_KITS[2]);
STARTER_KIT_BY_ID.set('kit_scout', K2_STARTER_KITS[2]);
export const DEFAULT_RUN1_KIT = 'kit_leaper';

export const CAMP_CARDS = [
  // Safety / Recovery (instant — does not consume a twist slot)
  {
    id: 'campfire_rest',
    role: 'safety',
    twist: false,
    icon: '☕',
    name: 'Привал у горелки',
    desc: 'Горячий чай в термос (до 3), заряд Потока и полный кислород в Зоне смерти.',
  },
  {
    id: 'spare_rope',
    role: 'safety',
    twist: false,
    icon: '🪢',
    name: 'Запасная верёвка',
    desc: 'Шерпа делится страховочной верёвкой, заряжает Поток и освежает ледоруб.',
  },
  // Automatic Tool / Companion (passive & verb-changing twists)
  {
    id: 'sherpa_scout',
    role: 'tool',
    twist: true,
    icon: '🏮',
    name: 'Шерпа-разведчик',
    desc: 'Проводник с фонарём ведёт после каждого лагеря: ряды под его светом замирают.',
    chipTitle: 'Шерпа-разведчик: проводник с фонарём после лагеря',
  },
  {
    id: 'grip_crampons',
    role: 'tool',
    twist: true,
    icon: '🥾',
    name: 'Кошки-цеплялки',
    desc: 'Гладкий лёд больше не скользит, шквал сдвигает слабее, а поймать идеальный упор заметно проще.',
    chipTitle: 'Кошки-цеплялки: держат лёд и ослабляют шквал',
  },
  {
    id: 'bright_lantern',
    role: 'tool',
    twist: true,
    icon: '🔦',
    name: 'Ясный фонарь',
    desc: 'Буран меньше слепит глаза, а камнепады подсвечиваются ярче и раньше.',
    chipTitle: 'Ясный фонарь: мягче буран, заметнее камни',
  },
  // Verb-changing K2 Cards (gated by minLane so each appears only after its base hazard!)
  {
    id: 'wind_sail',
    role: 'tool',
    twist: true,
    minLane: 34,
    icon: '🪁',
    name: 'Парус ветра',
    desc: 'Шквалы ветра не сносят в сторону, а мягко подталкивают шаг вперёд.',
    chipTitle: 'Парус ветра: шквал помогает шагнуть вперёд',
  },
  {
    id: 'piton_tether',
    role: 'tool',
    twist: true,
    minLane: 160,
    icon: '🪝',
    name: 'Крюк-страховка',
    desc: 'Раз за переход между лагерями страховка вытянет тебя обратно на твёрдый уступ при срыве.',
    chipTitle: 'Крюк-страховка: спасёт от срыва раз за участок',
  },
  {
    id: 'alpine_lungs',
    role: 'tool',
    twist: true,
    minLane: 740,
    icon: '🫧',
    name: 'Горное дыхание',
    desc: 'Кислород в Зоне смерти тает медленнее, а чистые прыжки и идеальный упор возвращают дыхание.',
    chipTitle: 'Горное дыхание: медленнее расход O₂ и приток от прыжков/упоров',
  },
  // Bold Twist (risk-reward & tempo)
  {
    id: 'lucky_thermos',
    role: 'bold',
    twist: true,
    icon: '🫖',
    name: 'Счастливый термос',
    desc: 'Флажки на опасных рядах сами заваривают свежий горячий чай.',
    chipTitle: 'Счастливый термос: флажки на риске заваривают чай',
  },
  {
    id: 'bold_shortcut',
    role: 'bold',
    twist: false,
    icon: '⚡',
    name: 'Рисковый срез',
    desc: 'Короткая тропа выведет выше в снежный заряд, но сразу даст Поток и +8 флажков.',
  },
  {
    id: 'flag_hunt',
    role: 'bold',
    twist: true,
    icon: '✨',
    name: 'Охота за флагами',
    desc: 'Флажки на опасных рядах сияют золотом и приносят щедрую добычу.',
    chipTitle: 'Охота за флагами: золотые флажки на риске',
  },
  {
    id: 'crampon_rhythm',
    role: 'bold',
    twist: true,
    minLane: 140,
    icon: '⚡',
    name: 'Ритм альпиниста',
    desc: 'Поток включается раньше, держится дольше, а ледоруб заряжается быстрее.',
    chipTitle: 'Ритм альпиниста: быстрее поток и ледоруб',
  },
  {
    id: 'leap_surge',
    role: 'bold',
    twist: true,
    minLane: 25,
    icon: '⛏',
    name: 'Импульс прыжка',
    desc: 'Чистый прыжок через провал дарит мгновение защиты, ускоряет поток и укрепляет хрупкий снег под ногами.',
    chipTitle: 'Импульс прыжка: защита и поток после прыжка',
  },
  {
    id: 'perfect_brace',
    role: 'bold',
    twist: true,
    minLane: 40,
    icon: '🔥',
    name: 'Стальной упор',
    desc: 'Удержись точно перед началом шквала: серия идеальных упоров заваривает горячий чай.',
    chipTitle: 'Стальной упор: точный упор на ветру заваривает чай',
  },
  {
    id: 'summit_push',
    role: 'bold',
    twist: false,
    minLane: 740,
    icon: '🏔',
    name: 'Штурмовой порыв',
    desc: 'Сразу включает долгий Поток ×2, наполняет кислород, заваривает чай и даёт верёвку.',
  },
];

export const CARD_BY_ID = new Map(CAMP_CARDS.map((c) => [c.id, c]));

export function rollCampCards(state, world, rand = Math.random) {
  const lane = state?.lane || 0;
  const owned = activeModifierIds(state);
  const hasCramponsKit = owned.has('kit_crampons');
  const hasBelayKit = owned.has('kit_belay') || owned.has('kit_thermos') || owned.has('kit_scout');
  const isRedundant = (id) => {
    if (owned.has(id)) return true;
    if (hasCramponsKit && (id === 'grip_crampons' || id === 'wind_sail')) return true;
    if (hasBelayKit && (id === 'piton_tether' || id === 'bright_lantern')) return true;
    if (owned.has('wind_sail') && id === 'perfect_brace') return true;
    if (owned.has('perfect_brace') && id === 'wind_sail') return true;
    return false;
  };

  const twistCount = Array.isArray(state?.twists) ? state.twists.length : 0;
  const canAddTwist = twistCount < MAX_TWISTS;
  const pickOne = (arr) => arr[Math.floor(rand() * arr.length)];
  const canShortcut = !!findSafeShortcutTarget(world, lane);
  const unlockedAtLane = (c) => c.minLane == null || lane >= c.minLane;

  const safetyPool = CAMP_CARDS.filter((c) => c.role === 'safety' && unlockedAtLane(c));
  const toolPool = CAMP_CARDS.filter((c) => c.role === 'tool' && unlockedAtLane(c) && !isRedundant(c.id));
  const boldPool = CAMP_CARDS.filter(
    (c) => c.role === 'bold' && unlockedAtLane(c) && !isRedundant(c.id) && (c.id !== 'bold_shortcut' || canShortcut),
  );

  const picked = [];
  const used = new Set();
  const push = (card) => {
    if (!card || used.has(card.id)) return false;
    used.add(card.id);
    picked.push(card);
    return true;
  };

  // Slot 1: Safety / Recovery
  const hasVoid = world?.segmentHasVoid ? world.segmentHasVoid(lane) : true;
  const s1 = !hasVoid
    ? CARD_BY_ID.get('campfire_rest')
    : (state?.shield > 0 && !state?.rope)
      ? CARD_BY_ID.get('spare_rope')
      : pickOne(safetyPool);
  push(s1);

  // Slot 2: Automatic Tool / Companion (or second recovery card if at 4-twist cap)
  if (canAddTwist && toolPool.length) {
    // At Camp IV–V (lane >= 740, right at the Death Zone), give alpine_lungs a healthy priority if not owned
    const lungs = lane >= 740 ? toolPool.find((c) => c.id === 'alpine_lungs') : null;
    push((lungs && rand() < 0.45) ? lungs : pickOne(toolPool));
  } else {
    push(safetyPool.find((c) => !used.has(c.id)));
  }

  // Slot 3: Bold Twist (at twist cap or Camp V, always highlight high-tempo summit_push / bold_shortcut!)
  const slot3Pool = canAddTwist ? boldPool : boldPool.filter((c) => !c.twist);
  if (slot3Pool.length) {
    const pushCard = !canAddTwist ? slot3Pool.find((c) => c.id === 'summit_push') : null;
    push(pushCard || pickOne(slot3Pool));
  }

  // Guarantee 3 distinct cards even at twist cap near the summit
  for (const fallback of CAMP_CARDS) {
    if (picked.length >= 3) break;
    if (!unlockedAtLane(fallback)) continue;
    if (fallback.twist && !canAddTwist) continue;
    if (fallback.id === 'bold_shortcut' && !canShortcut) continue;
    if (isRedundant(fallback.id)) continue;
    push(fallback);
  }
  for (const fallback of safetyPool) {
    if (picked.length >= 3) break;
    push(fallback);
  }

  return picked.slice(0, 3);
}

export const offerCampCards = rollCampCards;

export function giftNotePresets(fromProfile) {
  const leftVerb = fromProfile === 'kasym' ? 'Оставил' : 'Оставила';
  return [
    'Держи чай, дальше скользко ♥',
    'Ты справишься!',
    'Не спеши на ветру, я рядом ♥',
    `${leftVerb} припас на удачу`,
  ];
}
