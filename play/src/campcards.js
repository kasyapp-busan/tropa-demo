// K2 Campfire 1-of-3 Choice Cards, Run 2+ Base Camp Starter Kits & Partner Camp Gift presets.
// Plain, warm Russian copy — zero numbers or stat spreadsheets on cards.
import { findSafeShortcutTarget } from './world.js';
import { activeModifierIds } from './k2actions.js';

export const MAX_TWISTS = 3;

// Run 2+ Base Camp 1-of-3 Starter Kits (sit in state.starterKit OUTSIDE MAX_TWISTS = 3).
export const K2_STARTER_KITS = Object.freeze([
  {
    id: 'kit_thermos',
    icon: '🫖',
    name: 'Тёплый термос',
    desc: 'Начинаешь восхождение с горячим чаем в рюкзаке — спасёт от первого столкновения.',
    chipTitle: 'Тёплый термос: горячий чай со старта',
  },
  {
    id: 'kit_crampons',
    icon: '🥾',
    name: 'Зубчатые кошки',
    desc: 'Свежие кошки со старта держат скользкий лёд и ускоряют заряд ледоруба.',
    chipTitle: 'Зубчатые кошки: держат лёд, быстрее ледоруб',
  },
  {
    id: 'kit_scout',
    icon: '🔦',
    name: 'Налобный фонарь',
    desc: 'Заряд самозадержания со старта, мягче буран и раньше видны камнепады.',
    chipTitle: 'Налобный фонарь: авто-ледоруб и ясный свет',
  },
]);

export const STARTER_KIT_BY_ID = new Map(K2_STARTER_KITS.map((k) => [k.id, k]));
export const DEFAULT_RUN1_KIT = 'kit_thermos';

export const CAMP_CARDS = [
  // Safety / Recovery (instant — does not consume a twist slot)
  {
    id: 'campfire_rest',
    role: 'safety',
    twist: false,
    icon: '☕',
    name: 'Привал у горелки',
    desc: 'Горячий чай, полный баллон кислорода и свежий заряд ледоруба.',
  },
  {
    id: 'spare_rope',
    role: 'safety',
    twist: false,
    icon: '🪢',
    name: 'Запасная верёвка',
    desc: 'Шерпа делится страховочной верёвкой и подтачивает ледоруб.',
  },
  // Automatic Tool / Companion (passive & verb-changing twists)
  {
    id: 'sherpa_scout',
    role: 'tool',
    twist: true,
    icon: '🏮',
    name: 'Шерпа-разведчик',
    desc: 'Проводник с фонарём идёт на ряд впереди: пока держишься за ним, ряды под фонарём замирают.',
    chipTitle: 'Шерпа-разведчик: проводник с фонарём',
  },
  {
    id: 'grip_crampons',
    role: 'tool',
    twist: true,
    icon: '🥾',
    name: 'Кошки-цеплялки',
    desc: 'Гладкий лёд больше не скользит, а порывы ветра не сдувают с тропы.',
    chipTitle: 'Кошки-цеплялки: держат лёд и ветер',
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
    minLane: 85,
    icon: '🪁',
    name: 'Парус ветра',
    desc: 'Порывы ветра не сдувают в пропасть, а мягко подталкивают шаг вперёд.',
    chipTitle: 'Парус ветра: ветер помогает шагнуть вперёд',
  },
  {
    id: 'piton_tether',
    role: 'tool',
    twist: true,
    minLane: 180,
    icon: '🪝',
    name: 'Крюк-страховка',
    desc: 'Раз за переход между лагерями страховка вытянет тебя обратно на твёрдый уступ при срыве.',
    chipTitle: 'Крюк-страховка: спасёт от срыва раз за участок',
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
    desc: 'Короткая тропа выведет заметно выше прямо в быстрый снежный заряд.',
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
    minLane: 180,
    icon: '⚡',
    name: 'Ритм кошек',
    desc: 'Поток альпиниста включается раньше, держится дольше, а ледоруб заряжается быстрее.',
    chipTitle: 'Ритм кошек: быстрее поток и ледоруб',
  },
  {
    id: 'thermal_pick',
    role: 'bold',
    twist: true,
    minLane: 30,
    icon: '🔥',
    name: 'Тёплый ледоруб',
    desc: 'Разбитые ящики согревают чаем или кислородом и растапливают хрупкий лёд рядом.',
    chipTitle: 'Тёплый ледоруб: ящики дарят тепло и чистят лёд',
  },
];

export const CARD_BY_ID = new Map(CAMP_CARDS.map((c) => [c.id, c]));

export function rollCampCards(state, world, rand = Math.random) {
  const lane = state?.lane || 0;
  const owned = activeModifierIds(state);
  const twistCount = Array.isArray(state?.twists) ? state.twists.length : 0;
  const canAddTwist = twistCount < MAX_TWISTS;
  const pickOne = (arr) => arr[Math.floor(rand() * arr.length)];
  const canShortcut = !!findSafeShortcutTarget(world, lane);
  const unlockedAtLane = (c) => c.minLane == null || lane >= c.minLane;

  const safetyPool = CAMP_CARDS.filter((c) => c.role === 'safety' && unlockedAtLane(c));
  const toolPool = CAMP_CARDS.filter((c) => c.role === 'tool' && unlockedAtLane(c) && !owned.has(c.id));
  const boldPool = CAMP_CARDS.filter(
    (c) => c.role === 'bold' && unlockedAtLane(c) && !owned.has(c.id) && (c.id !== 'bold_shortcut' || canShortcut),
  );

  const picked = [];
  const used = new Set();
  const push = (card) => {
    if (!card || used.has(card.id)) return false;
    used.add(card.id);
    picked.push(card);
    return true;
  };

  // Slot 1: Safety / Recovery (favor campfire_rest in void-free segments; favor spare_rope only when voids lie ahead)
  const hasVoid = world?.segmentHasVoid ? world.segmentHasVoid(lane) : true;
  const s1 = !hasVoid
    ? CARD_BY_ID.get('campfire_rest')
    : (state?.shield > 0 && !state?.rope)
      ? CARD_BY_ID.get('spare_rope')
      : pickOne(safetyPool);
  push(s1);

  // Slot 2: Automatic Tool / Companion (or second recovery card if at 3-twist cap)
  if (canAddTwist && toolPool.length) {
    push(pickOne(toolPool));
  } else {
    push(safetyPool.find((c) => !used.has(c.id)));
  }

  // Slot 3: Bold Twist (respect 3-twist cap — only instant bold_shortcut allowed at cap)
  const slot3Pool = canAddTwist ? boldPool : boldPool.filter((c) => !c.twist);
  if (slot3Pool.length) {
    push(pickOne(slot3Pool));
  }

  // Guarantee 3 distinct cards even at twist cap near the summit
  for (const fallback of CAMP_CARDS) {
    if (picked.length >= 3) break;
    if (!unlockedAtLane(fallback)) continue;
    if (fallback.twist && !canAddTwist) continue;
    if (fallback.id === 'bold_shortcut' && !canShortcut) continue;
    if (owned.has(fallback.id)) continue;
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
