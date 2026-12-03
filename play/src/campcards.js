// K2 Campfire 1-of-3 Choice Cards & Partner Camp Gift presets.
// Plain, warm Russian copy — zero numbers or stat spreadsheets on cards.
import { findSafeShortcutTarget } from './world.js';
import { activeModifierIds } from './k2actions.js';

export const MAX_TWISTS = 3;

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
  // Automatic Tool / Companion (passive twist)
  {
    id: 'sherpa_scout',
    role: 'tool',
    twist: true,
    icon: '🏮',
    name: 'Шерпа-разведчик',
    desc: 'Проводник с фонарём идёт на ряд впереди: пока держишься за ним, ряды под фонарём замирают (10 рядов после каждого лагеря).',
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
  // Bold Twist (risk-reward)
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
];

export const CARD_BY_ID = new Map(CAMP_CARDS.map((c) => [c.id, c]));

export function rollCampCards(state, world, rand = Math.random) {
  const owned = activeModifierIds(state);
  const twistCount = Array.isArray(state?.twists) ? state.twists.length : 0;
  const canAddTwist = twistCount < MAX_TWISTS;
  const pickOne = (arr) => arr[Math.floor(rand() * arr.length)];
  const canShortcut = !!findSafeShortcutTarget(world, state.lane || 0);

  const safetyPool = CAMP_CARDS.filter((c) => c.role === 'safety');
  const toolPool = CAMP_CARDS.filter((c) => c.role === 'tool' && !owned.has(c.id));
  const boldPool = CAMP_CARDS.filter((c) => c.role === 'bold' && !owned.has(c.id) && (c.id !== 'bold_shortcut' || canShortcut));

  const picked = [];
  const used = new Set();
  const push = (card) => {
    if (!card || used.has(card.id)) return false;
    used.add(card.id);
    picked.push(card);
    return true;
  };

  // Slot 1: Safety / Recovery (favor campfire_rest in void-free segments; favor spare_rope only when voids lie ahead)
  const hasVoid = world?.segmentHasVoid ? world.segmentHasVoid(state.lane || 0) : true;
  const s1 = !hasVoid
    ? CARD_BY_ID.get('campfire_rest')
    : (state.shield > 0 && !state.rope)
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

export function giftNotePresets(fromProfile) {
  const leftVerb = fromProfile === 'kasym' ? 'Оставил' : 'Оставила';
  return [
    'Держи чай, дальше скользко ♥',
    'Ты справишься!',
    'Не спеши на ветру, я рядом ♥',
    `${leftVerb} припас на удачу`,
  ];
}
