// K2 progress resets. Bump K2_RESET_KEY to wipe every player's K2 progress again: each device wipes its own save once,
// and cloud records written before the reset (their backup lacks the key) no longer count for K2.
export const K2_RESET_KEY = 'k2ResetV3';
const K2_BADGES = new Set(['k2_abruzzi', 'k2_pyramid', 'k2_bottleneck', 'k2_summit', 'fork_explorer', 'wind_shelter', 'axe_master', 'ice_axe_master']);

export function wipeK2(d) {
  d.bestK2 = 0;
  d.mountain = 'everest';
  d.checkpointsK2 = null;
  if (d.startCp && typeof d.startCp === 'object') d.startCp = { ...d.startCp, k2: 0 };
  if (d.ghost && typeof d.ghost === 'object') d.ghost = { ...d.ghost, k2: null };
  if (Array.isArray(d.badges)) d.badges = d.badges.filter((b) => !K2_BADGES.has(b));
  d.k2ResetV1 = 1;
  d.k2ResetV2 = 1;
  d[K2_RESET_KEY] = 1;
  return d;
}

// a cloud record / backup made after the latest reset?
export const k2Fresh = (bk) => !!(bk && typeof bk === 'object' && bk[K2_RESET_KEY]);
export function parseBackup(node) {
  if (!node || typeof node.backup !== 'string' || !node.backup) return null;
  try { return JSON.parse(node.backup); } catch { return null; }
}
