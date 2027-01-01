// Storan setempat untuk ciri peribadi: kegemaran, sejarah bacaan, kalendar dan countdown.
// Semua operasi dibalut supaya kegagalan localStorage (mod peribadi/kota penuh) tidak meruntuhkan laman.

import { isValidDateKey } from "./calendar.js";
import {
  DEFAULT_COUNTDOWN_COLOR,
  defaultCountdowns,
  normalizeHexColor,
} from "./countdown.js";
import { normalizeKelasItems } from "./kelas.js";
import { normalizeSoalanItems } from "./soalan.js";

const PREFIX = "perpustakaan-trial-spm:v1:";
export const STORAGE_KEYS = {
  favorites: PREFIX + "favorites",
  history: PREFIX + "history",
  calendarNotes: PREFIX + "calendar-notes",
  calendarColors: PREFIX + "calendar-colors",
  countdowns: PREFIX + "countdowns",
  kelasCache: PREFIX + "kelas-cache",
  soalanCache: PREFIX + "soalan-cache",
  soalanSeen: PREFIX + "soalan-seen",
  liveFolders: PREFIX + "live-folders",
  rootMeta: PREFIX + "root-meta",
  recentSearches: PREFIX + "recent-searches",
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

export function setFavorites(items) {
  return writeJson(STORAGE_KEYS.favorites, items);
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

export function getRecentSearches() {
  const value = readJson(STORAGE_KEYS.recentSearches, []);
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string" && item.trim());
}

export function addRecentSearch(query) {
  if (!query || typeof query !== "string") return false;
  const trimmed = query.trim();
  if (!trimmed) return false;
  const searches = getRecentSearches();
  const next = [trimmed, ...searches.filter((item) => item !== trimmed)].slice(0, 8);
  return writeJson(STORAGE_KEYS.recentSearches, next);
}

export function removeRecentSearch(query) {
  const trimmed = String(query || "").trim();
  if (!trimmed) return false;
  const next = getRecentSearches().filter((item) => item !== trimmed);
  return writeJson(STORAGE_KEYS.recentSearches, next);
}

export function clearRecentSearches() {
  return writeJson(STORAGE_KEYS.recentSearches, []);
}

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

export function setHistory(items) {
  return writeJson(STORAGE_KEYS.history, items);
}

// ---------- Kalendar: acara dan warna tarikh ----------

const NOTE_CATEGORIES = new Set(["study", "exam", "school", "other"]);
const COLOR_IDS = new Set(["amber", "red", "green", "blue", "purple"]);
const NOTE_TITLE_LIMIT = 120;
const NOTE_TEXT_LIMIT = 1000;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function isDateKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ""));
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day;
}

function cleanTime(value) {
  const text = String(value ?? "").trim();
  return TIME_PATTERN.test(text) ? text : "";
}

function cleanColor(value) {
  return COLOR_IDS.has(value) ? value : "";
}

function makeNoteId() {
  const random = Math.random().toString(36).slice(2, 8);
  return `n-${Date.now().toString(36)}-${random}`;
}

/** Semua acara kalendar; rekod lama tanpa medan baharu tetap dimuatkan sebagai acara. */
export function getCalendarNotes() {
  const value = readJson(STORAGE_KEYS.calendarNotes, []);
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (note) =>
        note &&
        typeof note.id === "string" &&
        note.id &&
        isDateKey(note.date) &&
        typeof note.title === "string" &&
        note.title.trim(),
    )
    .map((note) => ({
      id: note.id,
      date: note.date,
      title: note.title.trim().slice(0, NOTE_TITLE_LIMIT),
      note: typeof note.note === "string" ? note.note.trim().slice(0, NOTE_TEXT_LIMIT) : "",
      startTime: cleanTime(note.startTime),
      endTime: cleanTime(note.endTime),
      color: cleanColor(note.color),
      category: NOTE_CATEGORIES.has(note.category) ? note.category : "study",
      done: Boolean(note.done),
      createdAt: Number(note.createdAt) || 0,
      updatedAt: Number(note.updatedAt) || 0,
    }));
}

function writeCalendarNotes(notes) {
  return writeJson(STORAGE_KEYS.calendarNotes, notes);
}

/** Tambah acara baharu atau kemas kini acara sedia ada jika id diberi. */
export function saveCalendarNote({
  id = null,
  date,
  title,
  note = "",
  startTime = "",
  endTime = "",
  color = "",
  category = null,
} = {}) {
  const cleanTitle = String(title ?? "").trim().slice(0, NOTE_TITLE_LIMIT);
  if (!isDateKey(date) || !cleanTitle) return null;
  const cleanNote = String(note ?? "").trim().slice(0, NOTE_TEXT_LIMIT);
  const cleanStart = cleanTime(startTime);
  const cleanEnd = cleanTime(endTime);
  const cleanEventColor = cleanColor(color);
  const notes = getCalendarNotes();
  const now = Date.now();

  if (id) {
    const target = notes.find((item) => item.id === id);
    if (!target) return null;
    target.date = date;
    target.title = cleanTitle;
    target.note = cleanNote;
    target.startTime = cleanStart;
    target.endTime = cleanEnd;
    target.color = cleanEventColor;
    if (NOTE_CATEGORIES.has(category)) target.category = category;
    target.updatedAt = now;
    writeCalendarNotes(notes);
    return target;
  }

  const item = {
    id: makeNoteId(),
    date,
    title: cleanTitle,
    note: cleanNote,
    startTime: cleanStart,
    endTime: cleanEnd,
    color: cleanEventColor,
    category: NOTE_CATEGORIES.has(category) ? category : "study",
    done: false,
    createdAt: now,
    updatedAt: now,
  };
  notes.push(item);
  writeCalendarNotes(notes);
  return item;
}

export function toggleCalendarNoteDone(id) {
  const notes = getCalendarNotes();
  const target = notes.find((item) => item.id === id);
  if (!target) return null;
  target.done = !target.done;
  target.updatedAt = Date.now();
  writeCalendarNotes(notes);
  return target;
}

export function deleteCalendarNote(id) {
  const notes = getCalendarNotes();
  const next = notes.filter((item) => item.id !== id);
  if (next.length === notes.length) return false;
  writeCalendarNotes(next);
  return true;
}

/** Peta warna tarikh: { "YYYY-MM-DD": "amber" | ... }. */
export function getCalendarDateColors() {
  const value = readJson(STORAGE_KEYS.calendarColors, {});
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const colors = {};
  for (const [date, color] of Object.entries(value)) {
    if (isDateKey(date) && COLOR_IDS.has(color)) colors[date] = color;
  }
  return colors;
}

/** Tetapkan warna tarikh; color kosong/"none" membuang warna. */
export function setCalendarDateColor(date, color) {
  if (!isDateKey(date)) return false;
  const colors = getCalendarDateColors();
  const clean = cleanColor(color);
  if (clean) colors[date] = clean;
  else delete colors[date];
  return writeJson(STORAGE_KEYS.calendarColors, colors);
}

// ---------- Countdown SPM ----------

const COUNTDOWN_TITLE_LIMIT = 90;
const COUNTDOWN_EMOJI_LIMIT = 12;

function cleanCountdownEmoji(value, fallback = "📌") {
  const text = Array.from(String(value ?? "").trim()).slice(0, COUNTDOWN_EMOJI_LIMIT).join("");
  return text || fallback;
}

function makeCountdownId() {
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Senarai countdown; jika belum pernah disimpan, pulangkan 6 acara asal 2027. */
export function getCountdowns() {
  const value = readJson(STORAGE_KEYS.countdowns, null);
  if (!Array.isArray(value)) return defaultCountdowns();
  const result = [];
  const seen = new Set();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const title = String(item.title ?? "").trim().slice(0, COUNTDOWN_TITLE_LIMIT);
    if (!title || !isValidDateKey(item.date)) continue;
    let id = typeof item.id === "string" && item.id ? item.id : makeCountdownId();
    while (seen.has(id)) id = makeCountdownId();
    seen.add(id);
    result.push({
      id,
      title,
      date: item.date,
      emoji: cleanCountdownEmoji(item.emoji),
      color: normalizeHexColor(item.color) || DEFAULT_COUNTDOWN_COLOR,
      createdAt: Number(item.createdAt) || 0,
      updatedAt: Number(item.updatedAt) || 0,
    });
  }
  return result;
}

/** Tambah countdown baharu atau kemas kini jika id diberi. */
export function saveCountdown({ id = null, title, date, emoji = "", color = "" } = {}) {
  const cleanTitle = String(title ?? "").trim().slice(0, COUNTDOWN_TITLE_LIMIT);
  if (!cleanTitle || !isValidDateKey(date)) return null;
  const cleanEmoji = cleanCountdownEmoji(emoji);
  const cleanColor = normalizeHexColor(color) || DEFAULT_COUNTDOWN_COLOR;
  const items = getCountdowns();
  const now = Date.now();

  if (id) {
    const target = items.find((item) => item.id === id);
    if (!target) return null;
    target.title = cleanTitle;
    target.date = date;
    target.emoji = cleanEmoji;
    target.color = cleanColor;
    target.updatedAt = now;
    writeJson(STORAGE_KEYS.countdowns, items);
    return target;
  }

  const item = {
    id: makeCountdownId(),
    title: cleanTitle,
    date,
    emoji: cleanEmoji,
    color: cleanColor,
    createdAt: now,
    updatedAt: now,
  };
  items.push(item);
  writeJson(STORAGE_KEYS.countdowns, items);
  return item;
}

export function deleteCountdown(id) {
  const items = getCountdowns();
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return false;
  return writeJson(STORAGE_KEYS.countdowns, next);
}

// ---------- Cache Kelas Percuma ----------

export function getKelasCache() {
  const value = readJson(STORAGE_KEYS.kelasCache, null);
  if (!value || typeof value !== "object" || !Array.isArray(value.items)) return null;
  return {
    items: normalizeKelasItems(value.items),
    fetchedAt: typeof value.fetchedAt === "string" ? value.fetchedAt : "",
    savedAt: Number(value.savedAt) || 0,
  };
}

export function setKelasCache({ items, fetchedAt = "" } = {}) {
  if (!Array.isArray(items)) return false;
  return writeJson(STORAGE_KEYS.kelasCache, {
    items: normalizeKelasItems(items),
    fetchedAt: typeof fetchedAt === "string" ? fetchedAt : "",
    savedAt: Date.now(),
  });
}

// ---------- Cache Soalan ----------

export function getSoalanCache() {
  const value = readJson(STORAGE_KEYS.soalanCache, null);
  if (!value || typeof value !== "object" || !Array.isArray(value.items)) return null;
  return {
    items: normalizeSoalanItems(value.items),
    fetchedAt: typeof value.fetchedAt === "string" ? value.fetchedAt : "",
    savedAt: Number(value.savedAt) || 0,
  };
}

export function setSoalanCache({ items, fetchedAt = "" } = {}) {
  if (!Array.isArray(items)) return false;
  return writeJson(STORAGE_KEYS.soalanCache, {
    items: normalizeSoalanItems(items),
    fetchedAt: typeof fetchedAt === "string" ? fetchedAt : "",
    savedAt: Date.now(),
  });
}

/** Peta id -> masa pertama dilihat; 0 bermaksud baseline awal (bukan NEW). */
export function getSoalanSeen() {
  const value = readJson(STORAGE_KEYS.soalanSeen, null);
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value;
}

/** Tanda id baharu dengan masa sekarang; baseline pertama tidak ditanda NEW. */
export function markSoalanSeen(ids, now = Date.now()) {
  const previous = getSoalanSeen();
  const map = previous ? { ...previous } : {};
  for (const id of ids) {
    if (!Object.prototype.hasOwnProperty.call(map, id)) {
      map[id] = previous ? now : 0;
    }
  }
  writeJson(STORAGE_KEYS.soalanSeen, map);
  return map;
}

// ---------- Cache data live per folder ----------

/** Simpan respons live folder terakhir: { [folderId]: { entries: [...], ... } }. */
function sanitizeLiveFolder(folderId, live) {
  if (!folderId || !live || typeof live !== "object" || !Array.isArray(live.entries)) return null;
  if (live.folderId && live.folderId !== folderId) return null;
  if (live.error || live.complete === false) return null;
  const clean = { entries: live.entries };
  if (typeof live.folderName === "string" && live.folderName) clean.folderName = live.folderName;
  if (typeof live.fetchedAt === "string" && live.fetchedAt) clean.fetchedAt = live.fetchedAt;
  if (Number.isFinite(live.folderCount)) clean.folderCount = live.folderCount;
  if (Number.isFinite(live.fileCount)) clean.fileCount = live.fileCount;
  return clean;
}

export function getLiveFolders() {
  const value = readJson(STORAGE_KEYS.liveFolders, {});
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result = {};
  for (const [folderId, live] of Object.entries(value)) {
    const clean = sanitizeLiveFolder(folderId, live);
    if (clean) result[folderId] = clean;
  }
  return result;
}

export function setLiveFolder(folderId, live) {
  const clean = sanitizeLiveFolder(folderId, live);
  if (!clean) return false;
  const cache = getLiveFolders();
  cache[folderId] = clean;
  return writeJson(STORAGE_KEYS.liveFolders, cache);
}

/** Simpan akar perpustakaan supaya paparan cache awal tidak perlu menunggu manifest. */
export function getRootMeta() {
  const value = readJson(STORAGE_KEYS.rootMeta, null);
  if (!value || typeof value !== "object" || typeof value.rootId !== "string" || !value.rootId) {
    return null;
  }
  return {
    rootId: value.rootId,
    rootName: typeof value.rootName === "string" ? value.rootName : "",
  };
}

export function setRootMeta(rootId, rootName = "") {
  if (typeof rootId !== "string" || !rootId) return false;
  return writeJson(STORAGE_KEYS.rootMeta, {
    rootId,
    rootName: typeof rootName === "string" ? rootName : "",
  });
}
