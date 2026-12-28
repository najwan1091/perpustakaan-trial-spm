// Label NEW berdasarkan masa ciptaan sebenar di Google Drive (7 hari), bukan baseline pelayar.
// Folder dianggap NEW jika ia sendiri atau mana-mana kandungan di bawahnya dicipta dalam 7 hari.

export const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function isRecentTimestamp(value, now = Date.now()) {
  const ms = typeof value === "number" ? value : Date.parse(String(value || ""));
  if (!Number.isFinite(ms) || ms <= 0) return false;
  return now - ms < NEW_WINDOW_MS;
}

export function isNewItem(index, type, id, now = Date.now()) {
  if (!index || !id || typeof index.newestCreatedAt !== "function") return false;
  return isRecentTimestamp(index.newestCreatedAt(type, id), now);
}
