// Storan setempat untuk ciri peribadi: kegemaran, sejarah bacaan dan kalendar.
// Semua operasi dibalut supaya kegagalan localStorage (mod peribadi/kota penuh) tidak meruntuhkan laman.

const PREFIX = "perpustakaan-trial-spm:v1:";
export const STORAGE_KEYS = {
  favorites: PREFIX + "favorites",
  history: PREFIX + "history",
  calendarNotes: PREFIX + "calendar-notes",
  spmDate: PREFIX + "spm-date",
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

// ---------- Kalendar dan countdown SPM ----------

const NOTE_CATEGORIES = new Set(["study", "exam", "school", "other"]);
const NOTE_TITLE_LIMIT = 120;

function isDateKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ""));
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day;
}

function makeNoteId() {
  const random = Math.random().toString(36).slice(2, 8);
  return `n-${Date.now().toString(36)}-${random}`;
}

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
      category: NOTE_CATEGORIES.has(note.category) ? note.category : "study",
      done: Boolean(note.done),
      createdAt: Number(note.createdAt) || 0,
      updatedAt: Number(note.updatedAt) || 0,
    }));
}

function writeCalendarNotes(notes) {
  return writeJson(STORAGE_KEYS.calendarNotes, notes);
}

/** Tambah catatan baharu atau kemas kini catatan sedia ada jika id diberi. */
export function saveCalendarNote({ id = null, date, title, category = "study" } = {}) {
  const cleanTitle = String(title ?? "").trim().slice(0, NOTE_TITLE_LIMIT);
  if (!isDateKey(date) || !cleanTitle) return null;
  const cleanCategory = NOTE_CATEGORIES.has(category) ? category : "study";
  const notes = getCalendarNotes();
  const now = Date.now();

  if (id) {
    const target = notes.find((note) => note.id === id);
    if (!target) return null;
    target.date = date;
    target.title = cleanTitle;
    target.category = cleanCategory;
    target.updatedAt = now;
    writeCalendarNotes(notes);
    return target;
  }

  const note = {
    id: makeNoteId(),
    date,
    title: cleanTitle,
    category: cleanCategory,
    done: false,
    createdAt: now,
    updatedAt: now,
  };
  notes.push(note);
  writeCalendarNotes(notes);
  return note;
}

export function toggleCalendarNoteDone(id) {
  const notes = getCalendarNotes();
  const target = notes.find((note) => note.id === id);
  if (!target) return null;
  target.done = !target.done;
  target.updatedAt = Date.now();
  writeCalendarNotes(notes);
  return target;
}

export function deleteCalendarNote(id) {
  const notes = getCalendarNotes();
  const next = notes.filter((note) => note.id !== id);
  if (next.length === notes.length) return false;
  writeCalendarNotes(next);
  return true;
}

export function getSpmDate() {
  const value = readJson(STORAGE_KEYS.spmDate, "");
  return typeof value === "string" && isDateKey(value) ? value : "";
}

export function setSpmDate(value) {
  const clean = typeof value === "string" ? value.trim() : "";
  if (clean && !isDateKey(clean)) return false;
  return writeJson(STORAGE_KEYS.spmDate, clean);
}
