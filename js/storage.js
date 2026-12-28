// Storan setempat untuk ciri peribadi: kegemaran dan sejarah bacaan.
// Semua operasi dibalut supaya kegagalan localStorage (mod peribadi/kota penuh) tidak meruntuhkan laman.

const PREFIX = "perpustakaan-trial-spm:v1:";
export const STORAGE_KEYS = {
  favorites: PREFIX + "favorites",
  history: PREFIX + "history",
};

const HISTORY_LIMIT = 100;

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const value = JSON.parse(raw);
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function isItemType(type) {
  return type === "file" || type === "folder";
}

// ---------- Kegemaran ----------

export function getFavorites() {
  const value = readJson(STORAGE_KEYS.favorites, []);
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item) => item && isItemType(item.type) && typeof item.id === "string" && item.id,
  );
}

export function isFavorite(type, id) {
  return getFavorites().some((item) => item.type === type && item.id === id);
}

/** Togol kegemaran dan pulangkan true jika kini digemari. */
export function toggleFavorite(type, id) {
  if (!isItemType(type) || !id) return false;
  const favorites = getFavorites();
  const index = favorites.findIndex((item) => item.type === type && item.id === id);
  if (index >= 0) {
    favorites.splice(index, 1);
    writeJson(STORAGE_KEYS.favorites, favorites);
    return false;
  }
  favorites.unshift({ type, id: String(id), addedAt: Date.now() });
  writeJson(STORAGE_KEYS.favorites, favorites);
  return true;
}

// ---------- Sejarah bacaan ----------

export function getHistory() {
  const value = readJson(STORAGE_KEYS.history, []);
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item.id === "string" && item.id);
}

export function recordHistory(fileId) {
  if (!fileId) return;
  const history = getHistory().filter((item) => item.id !== fileId);
  history.unshift({ id: String(fileId), openedAt: Date.now() });
  writeJson(STORAGE_KEYS.history, history.slice(0, HISTORY_LIMIT));
}

export function clearHistory() {
  writeJson(STORAGE_KEYS.history, []);
}
