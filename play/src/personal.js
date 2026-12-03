// Personal layer: Kasym's ghost flag, the bot's expedition altitude for today, gifts.
import { BASE_ALT, M_PER_LANE } from './world.js';

// Kasym updates this by hand when he beats it (lane number; altitude = 5364 + lane × 5.8 м).
export const KASYM_BEST_LANE = 140;

// Bot expedition altitude by December date (from telegram-bot/expedition_route.py milestones)
const BOT_POINTS = [[1, 5364], [2, 5520], [7, 6065], [13, 6520], [14, 6650], [15, 6880], [20, 7162], [25, 7950], [31, 8848]];
export function botAltitude(date = new Date()) {
  if (date.getMonth() !== 11 || date.getFullYear() !== 2026) return null; // only during the December expedition
  const d = date.getDate();
  for (let i = 1; i < BOT_POINTS.length; i++) {
    const [d0, a0] = BOT_POINTS[i - 1], [d1, a1] = BOT_POINTS[i];
    if (d <= d1) return Math.round(a0 + (a1 - a0) * ((d - d0) / (d1 - d0)));
  }
  return 8848;
}
export const laneForAltitude = (alt) => Math.round((alt - BASE_ALT) / M_PER_LANE);

// Route-map colours, shared by the 3D map, its legend chips and the Stats bars so they always match.
// Now = crimson, record = gold, partner = violet (Арайлым) or sky blue (Касым).
export const MAP_COLORS = { now: '#E04368', best: '#E8B23A' };
const PARTNER_COLORS = { arailym: '#9B6BE8', kasym: '#4A90E2' };
export const partnerColor = (id) => PARTNER_COLORS[id] || PARTNER_COLORS.kasym;

// The note tucked into the summit book (shown to Арайлым only). Kasym: edit freely, line breaks are kept.
export const SUMMIT_NOTE = 'Ты дошла.\nЧерез лавины, ветер, лёд и всех бородачей — до самого верха.\nЯ горжусь тобой больше, чем помещается в эту книгу.';
export const SUMMIT_NOTE_SIGN = '— К. ♥';

export const GIFT_EVERY_MS = 4 * 60 * 60 * 1000;
export const GIFT_TOKENS = 15;
export const MORNING_TOKENS = 25;
export const BAG_COST = 25;

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
