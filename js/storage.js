// Storan setempat untuk ciri peribadi: kegemaran, koleksi, sejarah bacaan dan
// pengesanan item baharu (label BARU selama 7 hari).
// Semua operasi dibalut supaya kegagalan localStorage (mod peribadi/kota penuh) tidak meruntuhkan laman.

const PREFIX = "perpustakaan-trial-spm:v1:";
export const STORAGE_KEYS = {
  favorites: PREFIX + "favorites",
  collections: PREFIX + "collections",
  history: PREFIX + "history",
  inventory: PREFIX + "inventory",
};

export const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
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

// ---------- Pengesanan item baharu (BARU 7 hari) ----------

let inventoryCache = null;

function loadInventory() {
  if (inventoryCache) return inventoryCache;
  const saved = readJson(STORAGE_KEYS.inventory, null);
  if (!saved || typeof saved !== "object" || typeof saved.rootId !== "string") {
    inventoryCache = null;
    return null;
  }
  const knownIds = Array.isArray(saved.knownIds) ? saved.knownIds.filter((id) => typeof id === "string") : [];
  const newItems = {};
  if (saved.newItems && typeof saved.newItems === "object") {
    for (const [id, timestamp] of Object.entries(saved.newItems)) {
      const value = Number(timestamp);
      if (id && Number.isFinite(value) && value > 0) newItems[id] = value;
    }
  }
  inventoryCache = { rootId: saved.rootId, knownSet: new Set(knownIds), newItems };
  return inventoryCache;
}

function saveInventory() {
  if (!inventoryCache) return;
  writeJson(STORAGE_KEYS.inventory, {
    rootId: inventoryCache.rootId,
    knownIds: Array.from(inventoryCache.knownSet),
    newItems: inventoryCache.newItems,
  });
}

function pruneNewItems(inventory, now = Date.now()) {
  let changed = false;
  for (const [id, timestamp] of Object.entries(inventory.newItems)) {
    if (now - timestamp >= NEW_WINDOW_MS) {
      delete inventory.newItems[id];
      changed = true;
    }
  }
  return changed;
}

/**
 * Mulakan pengesanan untuk root semasa. Kali pertama sesuatu root dilihat, semua item
 * sedia ada direkod sebagai asas tanpa dilabel baharu (termasuk selepas tukar root).
 * Item yang muncul kemudian (manifest baharu atau data live) dicap masa pertama dilihat.
 */
export function initTracking(rootId, ids, now = Date.now()) {
  const cleanIds = Array.from(ids || []).filter((id) => typeof id === "string" && id);
  const existing = loadInventory();
  if (!existing || existing.rootId !== rootId) {
    inventoryCache = { rootId, knownSet: new Set(cleanIds), newItems: {} };
    saveInventory();
    return;
  }
  let changed = pruneNewItems(inventoryCache, now);
  for (const id of cleanIds) {
    if (inventoryCache.knownSet.has(id)) continue;
    inventoryCache.knownSet.add(id);
    inventoryCache.newItems[id] = now;
    changed = true;
  }
  if (changed) saveInventory();
}

/** Daftar entri daripada respons live Apps Script; pulangkan id yang baru dikenal pasti. */
export function registerLiveEntries(entries, now = Date.now()) {
  const inventory = loadInventory();
  if (!inventory) return [];
  let changed = pruneNewItems(inventory, now);
  const added = [];
  for (const entry of entries || []) {
    const id = entry && entry.id ? String(entry.id) : "";
    if (!id || inventory.knownSet.has(id)) continue;
    inventory.knownSet.add(id);
    inventory.newItems[id] = now;
    added.push(id);
    changed = true;
  }
  if (changed) saveInventory();
  return added;
}

export function isNew(id, now = Date.now()) {
  const inventory = loadInventory();
  if (!inventory || !id) return false;
  const timestamp = inventory.newItems[id];
  return Boolean(timestamp) && now - timestamp < NEW_WINDOW_MS;
}

/** Senarai {id, timestamp} item baharu yang masih dalam tempoh 7 hari, terbaharu dahulu. */
export function getNewEntries(now = Date.now()) {
  const inventory = loadInventory();
  if (!inventory) return [];
  return Object.entries(inventory.newItems)
    .filter(([, timestamp]) => now - timestamp < NEW_WINDOW_MS)
    .map(([id, timestamp]) => ({ id, timestamp }))
    .sort((a, b) => b.timestamp - a.timestamp);
}
