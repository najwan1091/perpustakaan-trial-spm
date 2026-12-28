// Storan setempat untuk ciri peribadi: kegemaran, koleksi dan sejarah bacaan.
// Semua operasi dibalut supaya kegagalan localStorage (mod peribadi/kota penuh) tidak meruntuhkan laman.

const PREFIX = "perpustakaan-trial-spm:v1:";
export const STORAGE_KEYS = {
  favorites: PREFIX + "favorites",
  collections: PREFIX + "collections",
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

// ---------- Koleksi saya ----------

function makeCollectionId() {
  const random = Math.random().toString(36).slice(2, 8);
  return `c-${Date.now().toString(36)}-${random}`;
}

export function getCollections() {
  const value = readJson(STORAGE_KEYS.collections, []);
  if (!Array.isArray(value)) return [];
  return value
    .filter((collection) => collection && typeof collection.id === "string" && typeof collection.name === "string")
    .map((collection) => ({
      ...collection,
      items: Array.isArray(collection.items)
        ? collection.items.filter(
            (item) => item && isItemType(item.type) && typeof item.id === "string" && item.id,
          )
        : [],
    }));
}

export function getCollection(id) {
  return getCollections().find((collection) => collection.id === id) || null;
}

export function createCollection(name) {
  const clean = String(name ?? "").trim();
  if (!clean) return null;
  const collections = getCollections();
  const collection = {
    id: makeCollectionId(),
    name: clean.slice(0, 80),
    createdAt: Date.now(),
    items: [],
  };
  collections.push(collection);
  writeJson(STORAGE_KEYS.collections, collections);
  return collection;
}

export function deleteCollection(id) {
  const collections = getCollections();
  const next = collections.filter((collection) => collection.id !== id);
  if (next.length === collections.length) return false;
  writeJson(STORAGE_KEYS.collections, next);
  return true;
}

export function collectionHasItem(collectionId, type, itemId) {
  const collection = getCollection(collectionId);
  if (!collection) return false;
  return collection.items.some((item) => item.type === type && item.id === itemId);
}

export function addItemToCollection(collectionId, type, itemId) {
  if (!isItemType(type) || !itemId) return false;
  const collections = getCollections();
  const collection = collections.find((entry) => entry.id === collectionId);
  if (!collection) return false;
  if (collection.items.some((item) => item.type === type && item.id === itemId)) return false;
  collection.items.push({ type, id: String(itemId), addedAt: Date.now() });
  writeJson(STORAGE_KEYS.collections, collections);
  return true;
}

export function removeItemFromCollection(collectionId, type, itemId) {
  const collections = getCollections();
  const collection = collections.find((entry) => entry.id === collectionId);
  if (!collection) return false;
  const before = collection.items.length;
  collection.items = collection.items.filter((item) => !(item.type === type && item.id === itemId));
  if (collection.items.length === before) return false;
  writeJson(STORAGE_KEYS.collections, collections);
  return true;
}

/** Togol keahlian item dalam koleksi dan pulangkan true jika kini terkandung. */
export function toggleCollectionItem(collectionId, type, itemId) {
  if (collectionHasItem(collectionId, type, itemId)) {
    removeItemFromCollection(collectionId, type, itemId);
    return false;
  }
  return addItemToCollection(collectionId, type, itemId);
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
