// Titik masuk aplikasi: muat manifest, urus laluan hash dan delegasi peristiwa.

import { dateKey, isValidDateKey, todayKey } from "./calendar.js";
import {
  DEFAULT_COUNTDOWN_COLOR,
  defaultCountdowns,
  normalizeHexColor,
} from "./countdown.js";
import { fetchPopular, fetchRecentCreations, recordRead } from "./insights.js";
import {
  fetchKelas,
  isPastKelas,
  kelasReminderUrl,
  normalizeKelasItems,
  safeHttpUrl,
} from "./kelas.js";
import { buildIndex, loadManifest } from "./library.js";
import { fetchSoalan, normalizeSoalanItems } from "./soalan.js";
import { fileHash, folderHash, parseHash, searchHash } from "./router.js";
import { copyItemLink, copyText, shareItem } from "./share.js";
import {
  clearHistory,
  deleteCalendarNote,
  deleteCountdown,
  getCalendarDateColors,
  getCalendarNotes,
  getCountdowns,
  getFavorites,
  getHistory,
  getKelasCache,
  getLiveFolders,
  getSoalanCache,
  getSoalanSeen,
  markSoalanSeen,
  setSoalanCache,
  addRecentSearch,
  removeRecentSearch,
  getRootMeta,
  recordHistory,
  saveCalendarNote,
  saveCountdown,
  setCalendarDateColor,
  setFavorites,
  setHistory,
  setKelasCache,
  setLiveFolder,
  setRootMeta,
  toggleCalendarNoteDone,
  toggleFavorite,
} from "./storage.js";
import { initIntro } from "./intro.js";
import { initTheme } from "./theme.js";
import { h, openDownload, showToast } from "./ui.js";
import { closeViewer, isViewerOpen, openViewer } from "./viewer.js";
import {
  renderCalendar,
  renderCountdown,
  renderFavorites,
  renderFolder,
  renderHistory,
  renderHome,
  renderKelas,
  renderLoading,
  renderNotFound,
  renderSearch,
  renderSoalan,
} from "./views.js";

const SITE_TITLE = "Perpustakaan Trial SPM";
const app = document.getElementById("app");

const FILTER_FIELDS = ["subject", "state", "year", "material", "category"];

function emptyFilters() {
  return Object.fromEntries(FILTER_FIELDS.map((field) => [field, ""]));
}

function makeSearchState(query = "") {
  return {
    query,
    kind: "all",
    limit: 40,
    filters: emptyFilters(),
    sort: "relevance",
    filtersOpen: false,
  };
}

function makeCalendarState() {
  const today = todayKey();
  return {
    year: Number(today.slice(0, 4)),
    month: Number(today.slice(5, 7)) - 1,
    selectedDate: today,
    editingId: null,
    adding: false,
    draftColor: "amber",
  };
}

function calendarState() {
  if (!state.calendar) state.calendar = makeCalendarState();
  return state.calendar;
}

function refreshCalendar() {
  if (state.route?.name !== "calendar" || !state.index) return;
  renderCalendar(app, calendarState());
}

function makeCountdownState() {
  return { adding: false, editingId: null, draftColor: DEFAULT_COUNTDOWN_COLOR };
}

function countdownState() {
  if (!state.countdown) state.countdown = makeCountdownState();
  return state.countdown;
}

function refreshCountdown() {
  if (state.route?.name !== "countdown") return;
  renderCountdown(app, countdownState());
}

function makeKelasState() {
  return {
    items: null,
    fetchedAt: "",
    subject: "",
    hidePast: true,
    loading: false,
    error: false,
    loaded: false,
  };
}

function kelasState() {
  if (!state.kelas) state.kelas = makeKelasState();
  return state.kelas;
}

function refreshKelasView({ update = false } = {}) {
  if (state.route?.name !== "kelas") return;
  renderKelas(app, { ...kelasState(), update });
}

function makeSoalanState() {
  return {
    items: null,
    fetchedAt: "",
    query: "",
    subject: "",
    openGroups: [],
    loading: false,
    error: false,
    loaded: false,
    seen: null,
  };
}

function soalanState() {
  if (!state.soalan) state.soalan = makeSoalanState();
  return state.soalan;
}

function refreshSoalanView({ update = false, focusSearch = false } = {}) {
  if (state.route?.name !== "soalan") return;
  renderSoalan(app, { ...soalanState(), update, focusSearch });
}

let soalanRequest = 0;

async function ensureSoalanLoaded({ force = false } = {}) {
  const soalan = soalanState();
  if (!soalan.items) {
    const cache = getSoalanCache();
    if (cache) {
      soalan.items = cache.items;
      soalan.fetchedAt = cache.fetchedAt;
    }
  }
  if (!soalan.seen) soalan.seen = getSoalanSeen() || {};
  if (soalan.loading) return;
  if (!force && soalan.loaded && !soalan.error) return;

  const requestId = ++soalanRequest;
  soalan.loading = true;
  soalan.error = false;
  if (soalan.items) refreshSoalanView({ update: true });

  const payload = await fetchSoalan(LIVE_SYNC_EXEC_URL);
  if (requestId !== soalanRequest) return;
  soalan.loading = false;
  soalan.loaded = true;
  if (!payload) {
    soalan.error = true;
    refreshSoalanView({ update: true });
    return;
  }
  const items = normalizeSoalanItems(payload.items);
  soalan.items = items;
  soalan.fetchedAt = typeof payload.fetchedAt === "string" ? payload.fetchedAt : "";
  soalan.seen = markSoalanSeen(items.map((item) => item.id));
  setSoalanCache({ items, fetchedAt: soalan.fetchedAt });
  refreshSoalanView({ update: true });
}

async function shareSoalan(item) {
  if (!item) return;
  const url = safeHttpUrl(item.url);
  if (!url) return;
  const title = item.title || "Soalan";
  const text = `${title} — Soalan Trial SPM`;
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (error) {
      if (error && error.name === "AbortError") return;
    }
  }
  const ok = await copyText(`${text}\n${url}`);
  showToast(ok ? "Pautan soalan disalin." : "Pautan soalan tidak dapat disalin.");
}

async function shareKelas(item) {
  if (!item) return;
  const base = String(window.location.href || "").split("#")[0];
  const url = safeHttpUrl(item.joinUrl) || `${base}#/kelas`;
  const title = item.title || "Kelas Percuma";
  const text = `${title} — Kelas Percuma Trial SPM`;
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (error) {
      if (error && error.name === "AbortError") return;
    }
  }
  const ok = await copyText(`${text}\n${url}`);
  showToast(ok ? "Pautan kelas disalin." : "Pautan kelas tidak dapat disalin.");
}

function markCountdownColor(color) {
  const normalized = normalizeHexColor(color);
  if (!normalized) return;
  countdownState().draftColor = normalized;
  const hidden = document.getElementById("countdown-color");
  const hex = document.getElementById("countdown-color-hex");
  const picker = document.getElementById("countdown-color-picker");
  if (hidden) hidden.value = normalized;
  if (hex) hex.value = normalized;
  if (picker) picker.value = normalized.toLowerCase();
  for (const button of document.querySelectorAll("[data-countdown-color]")) {
    const active = button.dataset.countdownColor === normalized;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  }
}

let kelasRequest = 0;

async function ensureKelasLoaded({ force = false } = {}) {
  const kelas = kelasState();
  if (!kelas.items) {
    const cache = getKelasCache();
    if (cache) {
      kelas.items = cache.items;
      kelas.fetchedAt = cache.fetchedAt;
    }
  }
  if (kelas.loading) return;
  if (!force && kelas.loaded && !kelas.error) return;

  const requestId = ++kelasRequest;
  kelas.loading = true;
  kelas.error = false;
  if (kelas.items) refreshKelasView({ update: true });

  const payload = await fetchKelas(LIVE_SYNC_EXEC_URL);
  if (requestId !== kelasRequest) return;
  kelas.loading = false;
  kelas.loaded = true;
  if (!payload) {
    kelas.error = true;
    refreshKelasView({ update: true });
    return;
  }
  const items = normalizeKelasItems(payload.items);
  kelas.items = items;
  kelas.fetchedAt = typeof payload.fetchedAt === "string" ? payload.fetchedAt : "";
  kelas.subject = "";
  setKelasCache({ items, fetchedAt: kelas.fetchedAt });
  refreshKelasView({ update: true });
}

const state = {
  index: null,
  route: null,
  backgroundFolderId: null,
  viewerFileId: null,
  openedFromList: false,
  search: makeSearchState(),
  searchReturn: null,
  historyIndex: 0,
  replaceNavigation: false,
  calendar: null,
  countdown: null,
  kelas: null,
  soalan: null,
};

const LIVE_SYNC_EXEC_URL =
  "https://script.google.com/macros/s/AKfycbxtG4CLE2v1a5TjFK8fjZYKUnwE5dIMcW4SHK0VXf8pSsqdiqc14DTedFILjU5N8726/exec";

// Folder yang sudah diminta muat terkini; mengelakkan loop render -> refresh.
const liveRefreshRequested = new Set();

function formatUpdated(iso) {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return String(iso || "");
    return new Intl.DateTimeFormat("ms-MY", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kuala_Lumpur",
    }).format(date);
  } catch {
    return String(iso || "");
  }
}

function updateFooter(manifest) {
  const footer = document.getElementById("footer-updated");
  if (footer && manifest.generatedAt) {
    footer.textContent = `Senarai dikemas kini: ${formatUpdated(manifest.generatedAt)}`;
  }
}

function errorView(message) {
  return h(
    "section",
    { class: "error-state", attrs: { role: "alert" } },
    h("p", { class: "eyebrow", text: "Ralat" }),
    h("h1", { text: "Perpustakaan tidak dapat dimuatkan." }),
    h("p", { text: message }),
    h(
      "button",
      {
        class: "btn btn-primary",
        text: "Cuba lagi",
        attrs: { type: "button" },
        on: { click: () => window.location.reload() },
      },
    ),
  );
}

// Carian langsung (debounce ringan) untuk medan yang kekal: pengepala dan halaman carian.
// Medan hero tidak langsung menavigasi kerana paparan utama akan diganti semasa menaip.
let liveSearchTimer = null;

function makeCachedIndex(rootId, rootName, folders, files) {
  const pathCache = new Map();
  function getFolder(id) {
    return Object.prototype.hasOwnProperty.call(folders, id) ? folders[id] : null;
  }
  function getFile(id) {
    return Object.prototype.hasOwnProperty.call(files, id) ? files[id] : null;
  }
  function getFolderPath(id) {
    if (!getFolder(id)) return [];
    if (pathCache.has(id)) return pathCache.get(id);
    const chain = [];
    const seen = new Set();
    let current = id;
    while (current && getFolder(current) && !seen.has(current)) {
      seen.add(current);
      chain.push(current);
      current = getFolder(current).parentId;
    }
    chain.reverse();
    const path = chain.map((folderId) => ({ id: folderId, name: getFolder(folderId).name }));
    pathCache.set(id, path);
    return path;
  }
  function getFilePath(fileId) {
    const file = getFile(fileId);
    return file ? getFolderPath(file.folderId) : [];
  }
  function toMs(value) {
    const ms = Date.parse(String(value || ""));
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }
  function newestCreatedAt(type, id) {
    if (type === "file") return toMs(getFile(id)?.createdAt);
    const folder = getFolder(id);
    if (!folder) return 0;
    let latest = toMs(folder.createdAt);
    for (const child of folder.children || []) {
      if (child.type === "file") latest = Math.max(latest, toMs(getFile(child.id)?.createdAt));
      else if (child.type === "folder") {
        const childFolder = getFolder(child.id);
        if (childFolder) latest = Math.max(latest, toMs(childFolder.createdAt));
      }
    }
    return latest;
  }
  return {
    manifest: null,
    rootId,
    folders,
    files,
    searchDocs: [],
    facets: {},
    docById: new Map(),
    getFolder,
    getFile,
    getFolderPath,
    getFilePath,
    newestCreatedAt,
    getReads: () => 0,
    applyRecent: () => false,
    applyPopular: () => false,
    setReads: () => false,
    rebuildSearch() {},
    folderName: (id) => getFolder(id)?.name ?? "",
    filePathNames(fileId) {
      return getFilePath(fileId).filter((item) => item.id !== rootId).map((item) => item.name);
    },
  };
}

// Indeks sementara daripada data live tersimpan supaya senarai boleh dilukis sebelum
// manifest library.json selesai dimuatkan. Manifest lama tidak pernah digunakan di sini.
function buildCachedIndex(folderId, cache, rootMeta) {
  const rootId = rootMeta.rootId;
  if (!rootId || !cache[folderId]) return null;

  const parentOf = new Map();
  for (const [parentId, live] of Object.entries(cache)) {
    for (const entry of live.entries || []) {
      if (entry && entry.type === "folder") parentOf.set(entry.id, parentId);
    }
  }

  const chain = [];
  const seen = new Set();
  let current = folderId;
  while (current && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    if (current === rootId) break;
    const parent = parentOf.get(current);
    if (!parent) break;
    current = parent;
  }
  if (!chain.includes(rootId)) chain.push(rootId);
  chain.reverse();

  const folders = {};
  const files = {};

  function ensureEntryFolder(entry, parentId) {
    let folder = folders[entry.id];
    if (!folder) {
      folder = {
        id: entry.id,
        name: entry.name || "",
        parentId,
        children: [],
        folderCount: countOrUnknown(entry.folderCount),
        fileCount: countOrUnknown(entry.fileCount),
        createdAt: entry.createdAt || "",
      };
      folders[entry.id] = folder;
    } else {
      folder.name = entry.name || folder.name;
      folder.parentId = parentId;
      if (countOrUnknown(entry.folderCount) !== null) folder.folderCount = countOrUnknown(entry.folderCount);
      if (countOrUnknown(entry.fileCount) !== null) folder.fileCount = countOrUnknown(entry.fileCount);
      if (entry.createdAt) folder.createdAt = entry.createdAt;
    }
    return folder;
  }

  function populateFolder(folder, live) {
    if (!live) return;
    folder.name = live.folderName || folder.name;
    folder.folderCount = countOrUnknown(live.folderCount);
    folder.fileCount = countOrUnknown(live.fileCount);
    const children = [];
    let computedFolders = 0;
    let computedFiles = 0;
    let foldersKnown = true;
    let filesKnown = true;
    for (const entry of live.entries || []) {
      if (!entry || typeof entry.id !== "string") continue;
      if (entry.type === "folder") {
        ensureEntryFolder(entry, folder.id);
        children.push({ type: "folder", id: entry.id });
        const childFolders = countOrUnknown(entry.folderCount);
        const childFiles = countOrUnknown(entry.fileCount);
        computedFolders += 1;
        if (childFolders !== null) computedFolders += childFolders;
        else foldersKnown = false;
        if (childFiles !== null) computedFiles += childFiles;
        else filesKnown = false;
      } else if (entry.type === "file") {
        files[entry.id] = {
          id: entry.id,
          name: entry.name || "",
          folderId: folder.id,
          mime: entry.mimeType || "",
          kind: kindFromMime(entry.mimeType || ""),
          createdAt: entry.createdAt || "",
          modifiedAt: entry.modifiedAt || "",
        };
        children.push({ type: "file", id: entry.id });
        computedFiles += 1;
      }
    }
    folder.children = children;
    if (folder.folderCount === null) folder.folderCount = foldersKnown ? computedFolders : null;
    if (folder.fileCount === null) folder.fileCount = filesKnown ? computedFiles : null;
  }

  for (let i = 0; i < chain.length; i += 1) {
    const id = chain[i];
    const live = cache[id];
    const parentId = i === 0 ? null : chain[i - 1];
    let folder = folders[id];
    if (!folder) {
      folder = {
        id,
        name: live?.folderName || (id === rootId ? rootMeta.rootName || "Perpustakaan Trial SPM" : id),
        parentId,
        children: [],
        folderCount: countOrUnknown(live?.folderCount),
        fileCount: countOrUnknown(live?.fileCount),
        createdAt: "",
      };
      folders[id] = folder;
    }
    populateFolder(folder, live);
    if (i > 0) {
      const parent = folders[parentId];
      folder.parentId = parentId;
      if (!parent.children.some((child) => child.type === "folder" && child.id === id)) {
        parent.children.push({ type: "folder", id });
      }
    }
  }

  return makeCachedIndex(rootId, rootMeta.rootName || "", folders, files);
}

function cancelLiveSearch() {
  if (liveSearchTimer !== null) {
    window.clearTimeout(liveSearchTimer);
    liveSearchTimer = null;
  }
}

function applyLiveSearch(rawValue, inputId) {
  if (!state.index) return;
  const query = String(rawValue ?? "").trim();
  const onSearchPage = state.route?.name === "search";
  if (!query && !onSearchPage) return;

  if (query) addRecentSearch(query);

  const nextHash = searchHash(query);
  const currentHash = window.location.hash || "#/";
  if (!onSearchPage) {
    // Peralihan daripada halaman lain ke carian ialah entri sejarah baharu supaya Back berfungsi.
    if (currentHash !== nextHash) window.location.hash = nextHash;
    return;
  }

  // Penapisan halus ketika sudah di halaman carian menggantikan entri semasa sahaja.
  if (currentHash !== nextHash) {
    window.history.replaceState(null, "", nextHash);
  }
  state.route = parseHash(nextHash);
  if (state.search.query !== query) {
    state.search = {
      ...state.search,
      query,
      kind: "all",
      limit: 40,
      filters: state.search.filters || emptyFilters(),
      sort: state.search.sort || "relevance",
    };
  }

  const pageInput = document.getElementById("search-page-input");
  if (inputId !== "search-page-input" && pageInput) {
    pageInput.value = query;
  }

  if (state.route.name === "search") {
    state.backgroundFolderId = null;
    refreshSearchView();
  }
}

function scheduleLiveSearch(target) {
  const rawValue = target.value;
  const inputId = target.id;
  cancelLiveSearch();
  liveSearchTimer = window.setTimeout(() => {
    liveSearchTimer = null;
    applyLiveSearch(rawValue, inputId);
  }, 0);
}

function searchInputFromEvent(event) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.name !== "q") return null;
  if (target.id !== "search-page-input") return null;
  return target;
}

function onInput(event) {
  const target = event.target;
  if (target instanceof HTMLInputElement && target.id === "countdown-color-hex") {
    const color = normalizeHexColor(target.value);
    if (color) markCountdownColor(color);
    return;
  }
  if (target instanceof HTMLInputElement && target.id === "countdown-color-picker") {
    markCountdownColor(target.value);
    return;
  }
  if (target instanceof HTMLInputElement && target.id === "soalan-search") {
    if (event.isComposing) return;
    if (state.route?.name !== "soalan") return;
    soalanState().query = target.value;
    refreshSoalanView({ update: true, focusSearch: true });
    return;
  }
  const searchTarget = searchInputFromEvent(event);
  if (!searchTarget || event.isComposing) return;
  scheduleLiveSearch(searchTarget);
}

function onCompositionEnd(event) {
  const target = searchInputFromEvent(event);
  if (target) scheduleLiveSearch(target);
}

function scrollToTop() {
  window.scrollTo(0, 0);
}

function handleViewerClose() {
  const file = state.viewerFileId ? state.index.getFile(state.viewerFileId) : null;
  closeViewer();
  state.viewerFileId = null;

  const canGoBack = state.openedFromList && window.history.length > 1;
  state.openedFromList = false;

  if (canGoBack) {
    window.history.back();
    return;
  }

  // Pautan terus: gantikan entri fail dengan folder induk supaya Back tidak membuka semula modal.
  window.location.replace(folderHash(file ? file.folderId : state.index.rootId));
}

function showFileRoute(route) {
  const file = state.index.getFile(route.id);
  if (!file) {
    if (isViewerOpen()) closeViewer();
    state.viewerFileId = null;
    renderNotFound(app, "Fail tidak dijumpai.");
    state.backgroundFolderId = null;
    scrollToTop();
    return;
  }

  const folderVisible =
    state.backgroundFolderId === file.folderId && Boolean(document.getElementById("folder-view"));
  if (!folderVisible) {
    if (!renderFolder(app, state.index, file.folderId)) {
      renderNotFound(app, "Folder tidak dijumpai.");
      state.backgroundFolderId = null;
      state.viewerFileId = null;
      scrollToTop();
      return;
    }
    state.backgroundFolderId = file.folderId;
    scrollToTop();
  }

  state.viewerFileId = file.id;
  recordHistory(file.id);
  trackRead(file.id);
  openViewer({
    file,
    pathNames: state.index.filePathNames(file.id),
    onClose: handleViewerClose,
  }).catch((error) => {
    console.error("Pembaca fail gagal dibuka:", error);
  });
}

// Rekod bacaan di Apps Script (pusat) dan kemas kini paparan tanpa localStorage.
async function trackRead(fileId) {
  const result = await recordRead(LIVE_SYNC_EXEC_URL, fileId);
  if (!result || !state.index) return;
  state.index.setReads(result.id, result.reads);
  updateReadCountDisplays();
  if (state.route?.name === "search" && state.search.sort === "popular" && !isViewerOpen()) {
    refreshSearchView();
  }
}

function updateReadCountDisplays() {
  if (!state.index) return;
  for (const el of document.querySelectorAll("[data-read-count]")) {
    const holder = el.closest("[data-file-id]");
    if (!holder) continue;
    const reads = state.index.getReads(holder.dataset.fileId);
    if (reads > 0) el.textContent = `${Number(reads).toLocaleString("ms-MY")} bacaan`;
  }
}

function kindFromMime(mime) {
  const value = String(mime || "").toLowerCase();
  if (value === "application/pdf") return "pdf";
  if (value.startsWith("audio/")) return "audio";
  if (value.startsWith("image/")) return "image";
  if (value.startsWith("application/vnd.google-apps.")) return "slides";
  return "other";
}

async function fetchLiveFolder(folderId) {
  const url = `${LIVE_SYNC_EXEC_URL}?id=${encodeURIComponent(folderId)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Live folder request gagal (${response.status})`);
  return response.json();
}

const liveFolderIds = new Set();

function countOrUnknown(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.trunc(number) : null;
}

function isValidLiveEntry(entry) {
  return Boolean(
    entry &&
      typeof entry.id === "string" &&
      entry.id &&
      typeof entry.name === "string" &&
      (entry.type === "folder" || entry.type === "file"),
  );
}

function isCompleteLivePayload(folderId, live) {
  if (!live || typeof live !== "object" || !Array.isArray(live.entries)) return false;
  if (live.error || live.complete === false || live.partial === true) return false;
  if (live.folderId && live.folderId !== folderId) return false;
  return live.entries.every(isValidLiveEntry);
}

function pruneMissingItems() {
  if (!state.index) return;
  const ids = new Set([
    ...Object.keys(state.index.folders),
    ...Object.keys(state.index.files),
  ]);
  const favorites = getFavorites();
  const keptFavorites = favorites.filter((item) => ids.has(item.id));
  if (keptFavorites.length !== favorites.length) setFavorites(keptFavorites);

  const history = getHistory();
  const keptHistory = history.filter((item) => ids.has(item.id));
  if (keptHistory.length !== history.length) setHistory(keptHistory);
}

function removeFolderSubtree(folderId, removedIds) {
  const index = state.index;
  const folder = index.getFolder(folderId);
  removedIds.add(folderId);
  if (folder && Array.isArray(folder.children)) {
    for (const child of folder.children) {
      if (child.type === "folder") {
        removeFolderSubtree(child.id, removedIds);
      } else {
        removedIds.add(child.id);
        delete index.files[child.id];
      }
    }
  }
  delete index.folders[folderId];
}

function applyCachedLiveFolders() {
  const cache = getLiveFolders();
  let applied = 0;
  for (const [folderId, live] of Object.entries(cache)) {
    if (!isCompleteLivePayload(folderId, live)) continue;
    if (!state.index.getFolder(folderId)) continue;
    applyLiveFolder(folderId, live, { pruneRemoved: false, rebuildSearch: false });
    liveFolderIds.add(folderId);
    applied += 1;
  }
  if (applied > 0) state.index.rebuildSearch();
}

function applyLiveFolder(folderId, live, { pruneRemoved = false, rebuildSearch = true } = {}) {
  if (!state.index || !isCompleteLivePayload(folderId, live)) return;
  const index = state.index;
  const folder = index.getFolder(folderId);
  if (!folder) return;

  const oldChildren = Array.isArray(folder.children) ? [...folder.children] : [];
  const newChildIds = new Set(live.entries.map((entry) => entry.id));

  // Gantikan senarai anak dengan data live (array objek, bukan id).
  folder.children = live.entries;
  if (typeof live.folderName === "string" && live.folderName) {
    folder.name = live.folderName;
  }

  let folderTotal = 0;
  let fileTotal = 0;
  let foldersKnown = true;
  let filesKnown = true;

  // Pastikan folder/fail baru wujud dalam indeks dan simpan kiraan dari data live.
  for (const entry of live.entries) {
    if (entry.type === "folder") {
      const childFolders = countOrUnknown(entry.folderCount);
      const childFiles = countOrUnknown(entry.fileCount);
      let childFolder = index.getFolder(entry.id);
      if (!childFolder) {
        childFolder = {
          id: entry.id,
          name: entry.name,
          parentId: folderId,
          children: [],
          folderCount: childFolders,
          fileCount: childFiles,
          createdAt: entry.createdAt || "",
        };
        index.folders[entry.id] = childFolder;
      } else {
        childFolder.name = entry.name || childFolder.name;
        childFolder.parentId = folderId;
        if (childFolders !== null) childFolder.folderCount = childFolders;
        else if (!liveFolderIds.has(entry.id)) childFolder.folderCount = null;
        if (childFiles !== null) childFolder.fileCount = childFiles;
        else if (!liveFolderIds.has(entry.id)) childFolder.fileCount = null;
        if (entry.createdAt) childFolder.createdAt = entry.createdAt;
        if (entry.latestCreatedAt) childFolder.latestCreatedAt = entry.latestCreatedAt;
      }
      folderTotal += 1;
      if (childFolders !== null) folderTotal += childFolders;
      else foldersKnown = false;
      if (childFiles !== null) fileTotal += childFiles;
      else filesKnown = false;
    } else if (entry.type === "file") {
      fileTotal += 1;
      if (!index.getFile(entry.id)) {
        index.files[entry.id] = {
          id: entry.id,
          name: entry.name,
          folderId: folderId,
          mime: entry.mimeType || "",
          kind: kindFromMime(entry.mimeType || ""),
          modifiedAt: entry.modifiedAt || "",
          createdAt: entry.createdAt || "",
        };
      } else {
        const existingFile = index.files[entry.id];
        existingFile.name = entry.name || existingFile.name;
        existingFile.folderId = folderId;
        if (entry.mimeType) {
          existingFile.mime = entry.mimeType;
          existingFile.kind = kindFromMime(entry.mimeType);
        }
        if (entry.createdAt) existingFile.createdAt = entry.createdAt;
        if (entry.modifiedAt) existingFile.modifiedAt = entry.modifiedAt;
      }
    }
  }

  const topFolders = countOrUnknown(live.folderCount);
  const topFiles = countOrUnknown(live.fileCount);
  folder.folderCount = topFolders !== null ? topFolders : foldersKnown ? folderTotal : null;
  folder.fileCount = topFiles !== null ? topFiles : filesKnown ? fileTotal : null;

  // Buang anak lama (dan seluruh subtree folder) yang tidak lagi ada dalam data live.
  const removedIds = new Set();
  for (const child of oldChildren) {
    if (newChildIds.has(child.id)) continue;
    if (child.type === "folder") removeFolderSubtree(child.id, removedIds);
    else {
      removedIds.add(child.id);
      delete index.files[child.id];
    }
  }
  if (pruneRemoved) pruneMissingItems();

  // Bina semula indeks carian selepas metadata ciptaan terkini digabungkan.
  if (rebuildSearch) index.rebuildSearch();
}

async function refreshLiveFolder(folderId) {
  if (!state.index || !state.index.getFolder(folderId)) return;
  try {
    const live = await fetchLiveFolder(folderId);
    if (!isCompleteLivePayload(folderId, live)) return;
    liveFolderIds.add(folderId);
    setLiveFolder(folderId, live);
    applyLiveFolder(folderId, live, { pruneRemoved: true });
    // Hanya render semula jika laluan semasa masih memaparkan folder itu.
    // Respons lewat tidak boleh mengganggu halaman carian atau pembaca fail.
    const current = parseHash(window.location.hash);
    const stillShowing =
      current.name === "home"
        ? folderId === state.index.rootId
        : current.name === "folder" && current.id === folderId;
    if (stillShowing) updateShowingFolderView(folderId);
  } catch (error) {
    // Kalau gagal, kekal guna data live yang tersimpan (atau keadaan memuatkan).
  }
}

// Kemas kini paparan folder semasa di tempat tanpa melukis semula halaman atau
// menetapkan skrol ke atas. Nod yang tidak berubah dikekalkan.
function updateShowingFolderView(folderId) {
  if (!state.index) return;
  const route = parseHash(window.location.hash);
  if (route.name === "home" && folderId === state.index.rootId) {
    if (!liveFolderIds.has(folderId)) return;
    const hasView = Boolean(document.querySelector("#home"));
    renderHome(app, state.index, { update: hasView });
    state.backgroundFolderId = null;
    return;
  }
  if (route.name === "folder" && route.id === folderId) {
    if (!liveFolderIds.has(folderId) || !state.index.getFolder(folderId)) return;
    const currentView = document.querySelector("#folder-view");
    const hasView = Boolean(currentView && currentView.dataset.folderViewId === folderId);
    if (!hasView && currentView) return;
    renderFolder(app, state.index, folderId, { update: hasView });
    state.backgroundFolderId = folderId;
  }
}

function updateCurrentViewInPlace({ fallbackRenderRoute = false } = {}) {
  if (!state.index) return;
  const route = parseHash(window.location.hash);
  if (route.name === "home") {
    const view = document.querySelector("#home");
    if (view) renderHome(app, state.index, { update: true });
    else if (fallbackRenderRoute) renderRoute();
  } else if (route.name === "folder") {
    const view = document.querySelector("#folder-view");
    if (view && view.dataset.folderViewId === route.id) {
      renderFolder(app, state.index, route.id, { update: true });
    } else if (fallbackRenderRoute) {
      renderRoute();
    }
  } else if (route.name === "search") {
    if (document.querySelector("#search-view")) refreshSearchView();
    else if (fallbackRenderRoute) renderRoute();
  } else if (fallbackRenderRoute) {
    renderRoute();
  }
}

function renderRoute() {
  if (!state.index) return;
  const route = parseHash(window.location.hash);
  const previousRoute = state.route;
  state.route = route;
  if (route.name !== "calendar" && state.calendar) {
    state.calendar.adding = false;
    state.calendar.editingId = null;
  }
  if (route.name !== "countdown" && state.countdown) {
    state.countdown.adding = false;
    state.countdown.editingId = null;
  }

  // Hashchange ke laluan bukan fail menutup modal tanpa memanggil onClose.
  if (route.name !== "file" && isViewerOpen()) {
    closeViewer();
    state.viewerFileId = null;
  }

  if (route.name === "search") {
    if (state.search.query !== route.query) {
      state.search = makeSearchState(route.query);
    }
  }
  if (route.name !== "file" && route.name !== "search") {
    state.searchReturn = null;
  }

  switch (route.name) {
    case "home":
      if (!liveFolderIds.has(state.index.rootId)) renderLoading(app);
      else renderHome(app, state.index);
      state.backgroundFolderId = null;
      scrollToTop();
      break;
    case "folder": {
      // Apabila modal ditutup dan folder di belakang masih sama, kekalkan paparan dan skrol.
      const keepBackground =
        previousRoute?.name === "file" &&
        state.backgroundFolderId === route.id &&
        Boolean(document.getElementById("folder-view"));
      if (!keepBackground) {
        if (!state.index.getFolder(route.id)) {
          renderNotFound(app, "Folder tidak dijumpai.");
          state.backgroundFolderId = null;
        } else if (!liveFolderIds.has(route.id)) {
          renderLoading(app);
          state.backgroundFolderId = null;
        } else {
          renderFolder(app, state.index, route.id);
          state.backgroundFolderId = route.id;
        }
        scrollToTop();
      }
      break;
    }
    case "search": {
      const restore =
        state.searchReturn && state.searchReturn.query === route.query ? state.searchReturn : null;
      state.searchReturn = null;
      renderSearch(app, state.index, {
        query: state.search.query,
        kind: state.search.kind,
        filters: state.search.filters,
        sort: state.search.sort,
        limit: state.search.limit,
        filtersOpen: state.search.filtersOpen,
      });
      state.backgroundFolderId = null;
      if (restore) {
        // Kembali daripada pembaca: pulihkan kedudukan skrol dan fokus pada hasil yang dibuka.
        const target = Array.from(app.querySelectorAll(".search-result[data-file-id]")).find(
          (el) => el.dataset.fileId === restore.fileId,
        );
        window.scrollTo({ top: restore.scrollY, left: 0, behavior: "instant" });
        if (target) target.focus({ preventScroll: true });
      } else {
        scrollToTop();
      }
      break;
    }
    case "favorites":
      renderFavorites(app, state.index);
      state.backgroundFolderId = null;
      scrollToTop();
      break;
    case "history":
      renderHistory(app, state.index);
      state.backgroundFolderId = null;
      scrollToTop();
      break;
    case "calendar":
      renderCalendar(app, calendarState());
      state.backgroundFolderId = null;
      scrollToTop();
      break;
    case "countdown":
      renderCountdown(app, countdownState());
      state.backgroundFolderId = null;
      scrollToTop();
      break;
    case "kelas":
      if (!state.kelas && !kelasState().items) {
        const cache = getKelasCache();
        if (cache) {
          state.kelas.items = cache.items;
          state.kelas.fetchedAt = cache.fetchedAt;
        }
      }
      renderKelas(app, kelasState());
      state.backgroundFolderId = null;
      scrollToTop();
      ensureKelasLoaded({ force: true });
      break;
    case "soalan":
      if (!state.soalan && !soalanState().items) {
        const cache = getSoalanCache();
        if (cache) {
          state.soalan.items = cache.items;
          state.soalan.fetchedAt = cache.fetchedAt;
        }
      }
      renderSoalan(app, soalanState());
      state.backgroundFolderId = null;
      scrollToTop();
      ensureSoalanLoaded({ force: true });
      break;
    case "file":
      showFileRoute(route);
      break;
    default:
      renderNotFound(app);
      state.backgroundFolderId = null;
      scrollToTop();
  }

  if (route.name !== "file") state.openedFromList = false;
  if (window.location.hash === "" || window.location.hash === "#") {
    document.title = SITE_TITLE;
  }
  updateNavigationState(route);

  // Muat terkini untuk folder yang sedang dipaparkan (root untuk home).
  let liveFolderId = null;
  if (route.name === "home") {
    liveFolderId = state.index ? state.index.rootId : null;
  } else if (route.name === "folder") {
    liveFolderId = route.id;
  }
  if (liveFolderId && !liveRefreshRequested.has(liveFolderId)) {
    liveRefreshRequested.add(liveFolderId);
    refreshLiveFolder(liveFolderId);
  }
}

function refreshSearchView() {
  if (!state.index || state.route?.name !== "search") return;
  renderSearch(app, state.index, {
    query: state.search.query,
    kind: state.search.kind,
    filters: state.search.filters,
    sort: state.search.sort,
    limit: state.search.limit,
    update: true,
    filtersOpen: state.search.filtersOpen,
  });
}

function submitSearch(form) {
  cancelLiveSearch();
  const input = form.querySelector('input[name="q"]');
  const query = (input?.value || "").trim();
  if (!query) {
    input?.focus();
    return;
  }
  addRecentSearch(query);
  const current = parseHash(window.location.hash);
  if (current.name === "search") {
    const nextHash = searchHash(query);
    state.search = {
      ...state.search,
      query,
      kind: "all",
      limit: 40,
      filters: state.search.filters || emptyFilters(),
      sort: state.search.sort || "relevance",
    };
    if ((window.location.hash || "#/") !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
    state.route = parseHash(nextHash);
    const pageInput = document.getElementById("search-page-input");
    if (pageInput && input !== pageInput) pageInput.value = query;
    refreshSearchView();
    input?.focus({ preventScroll: true });
    return;
  }
  window.location.hash = searchHash(query);
}

function refreshFavoriteButtons(type, id) {
  const routeName = state.route?.name;
  if (["favorites", "history"].includes(routeName)) {
    renderRoute();
    return;
  }
  for (const button of document.querySelectorAll("[data-favorite-toggle]")) {
    if (button.dataset.itemType !== type || button.dataset.itemId !== id) continue;
    const pressed = button.getAttribute("aria-pressed") === "true";
    const nextPressed = !pressed;
    button.setAttribute("aria-pressed", nextPressed ? "true" : "false");
    button.classList.toggle("is-active", nextPressed);
    const name = button.getAttribute("aria-label") || "";
    const nextLabel = nextPressed
      ? name.replace(/^Tambah (.+) ke kegemaran$/, "Buang $1 daripada kegemaran")
      : name.replace(/^Buang (.+) daripada kegemaran$/, "Tambah $1 ke kegemaran");
    button.setAttribute("aria-label", nextLabel);
    button.setAttribute("title", nextLabel);
  }
}

function onClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

  if (!target.closest(".file-menu")) {
    for (const menu of document.querySelectorAll(".file-menu[open]")) menu.removeAttribute("open");
  }

  const skip = target.closest('a.skip-link[href="#app"]');
  if (skip) {
    event.preventDefault();
    app.focus({ preventScroll: false });
    return;
  }

  const backButton = target.closest("#back-button");
  if (backButton) {
    event.preventDefault();
    goBack();
    return;
  }

  const clearButton = target.closest("#search-clear");
  if (clearButton) {
    event.preventDefault();
    const input = document.getElementById("search-page-input");
    if (input) input.value = "";
    cancelLiveSearch();
    applyLiveSearch("", "search-page-input");
    return;
  }

  const recentDelete = target.closest("[data-recent-delete]");
  if (recentDelete) {
    event.preventDefault();
    removeRecentSearch(recentDelete.dataset.recentDelete || "");
    if (state.route?.name === "search" && state.index) {
      renderSearch(app, state.index, { ...state.search, update: false });
    }
    return;
  }

  const recentBtn = target.closest("[data-search-suggestion]");
  if (recentBtn) {
    event.preventDefault();
    const q = recentBtn.dataset.searchSuggestion || "";
    const input = document.getElementById("search-page-input");
    if (input) input.value = q;
    cancelLiveSearch();
    applyLiveSearch(q, "search-page-input");
    return;
  }

  const subjectBtn = target.closest("[data-subject-suggestion]");
  if (subjectBtn) {
    event.preventDefault();
    const q = subjectBtn.dataset.subjectSuggestion || "";
    const input = document.getElementById("search-page-input");
    if (input) input.value = q;
    cancelLiveSearch();
    applyLiveSearch(q, "search-page-input");
    return;
  }

  const resetButton = target.closest("#search-reset");
  if (resetButton) {
    event.preventDefault();
    cancelLiveSearch();
    if (state.route?.name !== "search") return;
    state.search = {
      ...state.search,
      kind: "all",
      limit: 40,
      filters: emptyFilters(),
      sort: "relevance",
    };
    refreshSearchView();
    return;
  }

  const searchFiltersButton = target.closest("[data-search-filters]");
  if (searchFiltersButton) {
    event.preventDefault();
    if (state.route?.name !== "search") return;
    state.search.filtersOpen = !state.search.filtersOpen;
    refreshSearchView();
    return;
  }

  const filterReset = target.closest("[data-filter-reset]");
  if (filterReset) {
    event.preventDefault();
    cancelLiveSearch();
    if (state.route?.name !== "search") return;
    state.search = {
      ...state.search,
      kind: "all",
      limit: 40,
      filters: emptyFilters(),
      sort: "relevance",
      filtersOpen: false,
    };
    refreshSearchView();
    return;
  }

  const filterShow = target.closest("[data-filter-show]");
  if (filterShow) {
    event.preventDefault();
    if (state.route?.name !== "search") return;
    state.search.filtersOpen = false;
    refreshSearchView();
    return;
  }

  const kindFilter = target.closest("[data-kind-filter]");
  if (kindFilter) {
    event.preventDefault();
    cancelLiveSearch();
    if (state.route?.name !== "search") return;
    const nextKind = state.search.kind === kindFilter.dataset.kindFilter ? "all" : kindFilter.dataset.kindFilter;
    state.search.kind = nextKind;
    state.search.limit = 40;
    refreshSearchView();
    return;
  }

  const moreButton = target.closest("#search-more");
  if (moreButton) {
    event.preventDefault();
    cancelLiveSearch();
    if (state.route?.name !== "search") return;
    const previousCount = app.querySelectorAll(".search-result").length;
    state.search.limit += 40;
    refreshSearchView();
    if (!moreButton.isConnected) {
      // Butang hilang kerana semua keputusan sudah dipaparkan; pindahkan fokus ke hasil baharu.
      const rows = app.querySelectorAll(".search-result");
      const next = rows[previousCount] || rows[rows.length - 1];
      if (next) next.focus();
    }
    return;
  }

  const favorite = target.closest("[data-favorite-toggle]");
  if (favorite) {
    event.preventDefault();
    const type = favorite.dataset.itemType;
    const id = favorite.dataset.itemId;
    if (!type || !id) return;
    toggleFavorite(type, id);
    refreshFavoriteButtons(type, id);
    favorite.closest("details.file-menu")?.removeAttribute("open");
    return;
  }

  if (state.route?.name === "calendar") {
    const calendar = calendarState();
    const dayButton = target.closest("[data-calendar-day]");
    if (dayButton) {
      event.preventDefault();
      calendar.selectedDate = dayButton.dataset.date || null;
      if (calendar.selectedDate && dayButton.classList.contains("is-outside")) {
        const parts = calendar.selectedDate.split("-").map(Number);
        if (parts.length === 3 && parts.every((value) => Number.isFinite(value))) {
          calendar.year = parts[0];
          calendar.month = parts[1] - 1;
        }
      }
      calendar.editingId = null;
      calendar.adding = false;
      refreshCalendar();
      return;
    }
    if (target.closest("[data-calendar-prev]")) {
      event.preventDefault();
      calendar.month -= 1;
      if (calendar.month < 0) {
        calendar.month = 11;
        calendar.year -= 1;
      }
      calendar.selectedDate = dateKey(calendar.year, calendar.month, 1);
      calendar.editingId = null;
      calendar.adding = false;
      refreshCalendar();
      return;
    }
    if (target.closest("[data-calendar-next]")) {
      event.preventDefault();
      calendar.month += 1;
      if (calendar.month > 11) {
        calendar.month = 0;
        calendar.year += 1;
      }
      calendar.selectedDate = dateKey(calendar.year, calendar.month, 1);
      calendar.editingId = null;
      calendar.adding = false;
      refreshCalendar();
      return;
    }
    if (target.closest("[data-calendar-today]")) {
      event.preventDefault();
      const today = todayKey();
      calendar.year = Number(today.slice(0, 4));
      calendar.month = Number(today.slice(5, 7)) - 1;
      calendar.selectedDate = today;
      calendar.editingId = null;
      calendar.adding = false;
      refreshCalendar();
      return;
    }
    const eventColorButton = target.closest("[data-event-color]");
    if (eventColorButton) {
      event.preventDefault();
      const value = eventColorButton.dataset.eventColor;
      const hidden = document.getElementById("calendar-event-color");
      if (hidden) hidden.value = value === "none" ? "" : value;
      calendar.draftColor = value;
      const group = eventColorButton.closest("[role='group']");
      if (group) {
        for (const button of group.querySelectorAll("[data-event-color]")) {
          const active = button === eventColorButton;
          button.classList.toggle("is-active", active);
          button.setAttribute("aria-pressed", active ? "true" : "false");
        }
      }
      return;
    }
    if (target.closest("[data-calendar-add]")) {
      event.preventDefault();
      if (!calendar.selectedDate) {
        calendar.selectedDate = dateKey(calendar.year, calendar.month, 1);
      }
      const dateColors = getCalendarDateColors();
      calendar.adding = true;
      calendar.editingId = null;
      calendar.draftColor = dateColors[calendar.selectedDate] || "amber";
      refreshCalendar();
      const input = document.getElementById("calendar-event-title");
      if (input) input.focus();
      return;
    }
    const editButton = target.closest("[data-note-edit]");
    if (editButton) {
      event.preventDefault();
      calendar.adding = false;
      calendar.editingId = editButton.dataset.noteEdit || null;
      const note = getCalendarNotes().find((item) => item.id === calendar.editingId);
      const dateColors = getCalendarDateColors();
      calendar.draftColor = note
        ? note.color || dateColors[note.date] || "none"
        : "none";
      refreshCalendar();
      const input = document.getElementById("calendar-event-title");
      if (input) input.focus();
      return;
    }
    if (target.closest("[data-note-cancel], [data-sheet-close]")) {
      event.preventDefault();
      calendar.editingId = null;
      calendar.adding = false;
      refreshCalendar();
      return;
    }
    const deleteButton = target.closest("[data-note-delete]");
    if (deleteButton) {
      event.preventDefault();
      const id = deleteButton.dataset.noteDelete;
      if (id && deleteCalendarNote(id)) {
        if (calendar.editingId === id) {
          calendar.editingId = null;
          calendar.adding = false;
        }
        showToast("Acara dipadam.");
        refreshCalendar();
      }
      return;
    }
    const toggleButton = target.closest("[data-note-toggle]");
    if (toggleButton) {
      event.preventDefault();
      const note = toggleCalendarNoteDone(toggleButton.dataset.noteToggle);
      if (note) {
        showToast(note.done ? "Acara ditanda siap." : "Acara ditanda belum siap.");
        refreshCalendar();
      }
      return;
    }
  }

  if (state.route?.name === "countdown") {
    const countdown = countdownState();
    if (target.closest("[data-countdown-add]")) {
      event.preventDefault();
      countdown.adding = true;
      countdown.editingId = null;
      countdown.draftColor = DEFAULT_COUNTDOWN_COLOR;
      refreshCountdown();
      document.getElementById("countdown-title")?.focus();
      return;
    }
    const editCountdown = target.closest("[data-countdown-edit]");
    if (editCountdown) {
      event.preventDefault();
      countdown.adding = false;
      countdown.editingId = editCountdown.dataset.countdownEdit || null;
      const item = getCountdowns().find((entry) => entry.id === countdown.editingId);
      countdown.draftColor = item?.color || DEFAULT_COUNTDOWN_COLOR;
      refreshCountdown();
      document.getElementById("countdown-title")?.focus();
      return;
    }
    if (target.closest("[data-countdown-cancel]")) {
      event.preventDefault();
      countdown.adding = false;
      countdown.editingId = null;
      refreshCountdown();
      return;
    }
    const deleteCountdownButton = target.closest("[data-countdown-delete]");
    if (deleteCountdownButton) {
      event.preventDefault();
      const id = deleteCountdownButton.dataset.countdownDelete;
      if (id && deleteCountdown(id)) {
        if (countdown.editingId === id) {
          countdown.editingId = null;
          countdown.adding = false;
        }
        showToast("Countdown dipadam.");
        refreshCountdown();
      }
      return;
    }
    const colorButton = target.closest("[data-countdown-color]");
    if (colorButton) {
      event.preventDefault();
      markCountdownColor(colorButton.dataset.countdownColor);
      return;
    }
  }

  if (state.route?.name === "kelas") {
    const subjectButton = target.closest("[data-kelas-subject]");
    if (subjectButton) {
      event.preventDefault();
      kelasState().subject = subjectButton.dataset.kelasSubject || "";
      refreshKelasView({ update: true });
      return;
    }
    if (target.closest("[data-kelas-retry]")) {
      event.preventDefault();
      const kelas = kelasState();
      kelas.loaded = false;
      kelas.error = false;
      ensureKelasLoaded({ force: true });
      refreshKelasView({ update: true });
      return;
    }
    const infoToggle = target.closest("[data-kelas-info-toggle]");
    if (infoToggle) {
      event.preventDefault();
      const box = infoToggle.closest(".kelas-info");
      if (!box) return;
      const expanded = box.classList.toggle("is-expanded");
      infoToggle.setAttribute("aria-expanded", expanded ? "true" : "false");
      infoToggle.textContent = expanded ? "Tutup" : "Baca lagi";
      return;
    }
    const shareKelasButton = target.closest("[data-kelas-share]");
    if (shareKelasButton) {
      event.preventDefault();
      const item = (kelasState().items || []).find((entry) => entry.id === shareKelasButton.dataset.kelasShare);
      shareKelas(item);
      return;
    }
  }

  if (state.route?.name === "soalan") {
    const soalan = soalanState();
    if (target.closest("[data-soalan-clear]")) {
      event.preventDefault();
      soalan.query = "";
      refreshSoalanView({ update: true, focusSearch: true });
      return;
    }
    const subjectButton = target.closest("[data-soalan-subject]");
    if (subjectButton) {
      event.preventDefault();
      soalan.subject = subjectButton.dataset.soalanSubject || "";
      refreshSoalanView({ update: true });
      window.scrollTo(0, 0);
      return;
    }
    const groupToggle = target.closest("[data-soalan-group-toggle]");
    if (groupToggle) {
      event.preventDefault();
      const big = groupToggle.dataset.soalanGroupToggle || "";
      const open = new Set(soalan.openGroups);
      if (open.has(big)) open.delete(big);
      else open.add(big);
      soalan.openGroups = Array.from(open);
      refreshSoalanView({ update: true });
      return;
    }
    if (target.closest("[data-soalan-retry]")) {
      event.preventDefault();
      soalan.loaded = false;
      soalan.error = false;
      ensureSoalanLoaded({ force: true });
      refreshSoalanView({ update: true });
      return;
    }
    const shareSoalanButton = target.closest("[data-soalan-share]");
    if (shareSoalanButton) {
      event.preventDefault();
      const item = (soalan.items || []).find((entry) => entry.id === shareSoalanButton.dataset.soalanShare);
      shareSoalan(item);
      return;
    }
  }

  const historyClear = target.closest("[data-history-clear]");
  if (historyClear) {
    event.preventDefault();
    clearHistory();
    renderRoute();
    return;
  }

  const shareButton = target.closest("[data-share-type]");
  if (shareButton) {
    event.preventDefault();
    event.stopPropagation();
    const type = shareButton.dataset.shareType;
    const id = shareButton.dataset.shareId;
    const name = shareButton.dataset.shareName || "";
    if (!type || !id) return;
    shareButton.closest("details.file-menu")?.removeAttribute("open");
    shareItem({ type, id, name }).then((result) => {
      if (result === "copied") showToast("Pautan disalin.");
      else if (result === "failed") showToast("Pautan tidak dapat disalin.");
    });
    return;
  }

  const copyButton = target.closest("[data-copy-type]");
  if (copyButton) {
    event.preventDefault();
    event.stopPropagation();
    const type = copyButton.dataset.copyType;
    const id = copyButton.dataset.copyId;
    if (!type || !id) return;
    copyButton.closest("details.file-menu")?.removeAttribute("open");
    copyItemLink(type, id).then((ok) => {
      showToast(ok ? "Pautan disalin." : "Pautan tidak dapat disalin.");
    });
    return;
  }

  const downloadButton = target.closest("[data-download-id]");
  if (downloadButton) {
    event.preventDefault();
    const file = state.index.getFile(downloadButton.dataset.downloadId);
    if (file) openDownload(file);
    return;
  }

  const openButton = target.closest("[data-open-file], a.search-result[data-type='file']");
  if (openButton) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const fileId = openButton.dataset.openFile || openButton.dataset.fileId;
    if (!fileId) return;
    event.preventDefault();
    state.openedFromList = true;
    state.searchReturn =
      state.route?.name === "search"
        ? {
            query: state.search.query,
            fileId,
            scrollY: window.scrollY,
          }
        : null;
    window.location.hash = fileHash(fileId);
  }
}

function onSubmit(event) {
  const form = event.target instanceof Element ? event.target.closest("form") : null;
  if (!form) return;

  if (form.hasAttribute("data-search-form")) {
    event.preventDefault();
    submitSearch(form);
    return;
  }

  if (form.hasAttribute("data-soalan-search-form")) {
    event.preventDefault();
    return;
  }

  if (form.hasAttribute("data-countdown-form")) {
    event.preventDefault();
    const countdown = countdownState();
    const titleInput = form.querySelector("#countdown-title");
    const dateInput = form.querySelector("#countdown-date");
    const emojiInput = form.querySelector("#countdown-emoji");
    const colorInput = form.querySelector("#countdown-color");
    const title = titleInput ? titleInput.value.trim() : "";
    const date = dateInput ? dateInput.value : "";
    if (!title) {
      showToast("Masukkan tajuk countdown.");
      titleInput?.focus();
      return;
    }
    if (!isValidDateKey(date)) {
      showToast("Pilih tarikh countdown.");
      dateInput?.focus();
      return;
    }
    const color = normalizeHexColor(colorInput ? colorInput.value : "") || countdown.draftColor;
    const editing = Boolean(countdown.editingId);
    const saved = saveCountdown({
      id: editing ? countdown.editingId : null,
      title,
      date,
      emoji: emojiInput ? emojiInput.value : "",
      color,
    });
    if (!saved) {
      showToast("Countdown tidak dapat disimpan.");
      return;
    }
    countdown.editingId = null;
    countdown.adding = false;
    countdown.draftColor = saved.color;
    showToast(editing ? "Countdown dikemas kini." : "Countdown ditambah.");
    refreshCountdown();
    return;
  }

  if (form.hasAttribute("data-calendar-event-form")) {
    event.preventDefault();
    const calendar = calendarState();
    const titleInput = form.querySelector("#calendar-event-title");
    const dateInput = form.querySelector("#calendar-event-date");
    const noteInput = form.querySelector("#calendar-event-note");
    const startInput = form.querySelector("#calendar-event-start");
    const endInput = form.querySelector("#calendar-event-end");
    const colorInput = form.querySelector("#calendar-event-color");
    const title = titleInput ? titleInput.value.trim() : "";
    const date = dateInput ? dateInput.value : "";
    const color = colorInput ? colorInput.value : "";
    if (!date) {
      showToast("Pilih tarikh acara.");
      if (dateInput) dateInput.focus();
      return;
    }
    const editing = Boolean(calendar.editingId);
    if (!title && editing) {
      showToast("Masukkan tajuk acara.");
      if (titleInput) titleInput.focus();
      return;
    }

    let saved = null;
    let message = "";
    if (!title) {
      if (!setCalendarDateColor(date, color)) {
        showToast("Warna tarikh tidak dapat disimpan.");
        return;
      }
      message = color ? "Warna tarikh disimpan." : "Warna tarikh dibuang.";
    } else {
      saved = saveCalendarNote({
        id: editing ? calendar.editingId : null,
        date,
        title,
        note: noteInput ? noteInput.value : "",
        startTime: startInput ? startInput.value : "",
        endTime: endInput ? endInput.value : "",
        color,
      });
      if (!saved) {
        showToast("Acara tidak dapat disimpan.");
        return;
      }
      setCalendarDateColor(saved.date, color);
      message = editing ? "Acara dikemas kini." : "Acara ditambah.";
    }

    calendar.editingId = null;
    calendar.adding = false;
    const targetDate = saved ? saved.date : date;
    const [savedYear, savedMonth] = targetDate.split("-").map(Number);
    calendar.year = savedYear;
    calendar.month = savedMonth - 1;
    calendar.selectedDate = targetDate;
    showToast(message);
    refreshCalendar();
  }
}

function onChange(event) {
  const target = event.target;
  if (target instanceof HTMLInputElement && target.id === "kelas-hide-past") {
    if (state.route?.name !== "kelas") return;
    kelasState().hidePast = target.checked;
    refreshKelasView({ update: true });
    return;
  }
  if (!(target instanceof HTMLSelectElement)) return;
  if (state.route?.name !== "search") return;
  if (target.dataset.filter) {
    const field = target.dataset.filter;
    if (!FILTER_FIELDS.includes(field)) return;
    cancelLiveSearch();
    state.search.filters = { ...emptyFilters(), ...(state.search.filters || {}), [field]: target.value };
    state.search.limit = 40;
    refreshSearchView();
    return;
  }
  if (target.hasAttribute("data-sort")) {
    cancelLiveSearch();
    state.search.sort = target.value;
    state.search.limit = 40;
    refreshSearchView();
  }
}

function syncHistoryIndex() {
  if (state.replaceNavigation) {
    state.replaceNavigation = false;
    window.history.replaceState(
      { ...(window.history.state || {}), appIndex: state.historyIndex },
      "",
      window.location.href,
    );
    return;
  }
  const stored = window.history.state && Number.isInteger(window.history.state.appIndex)
    ? window.history.state.appIndex
    : null;
  if (stored !== null) {
    state.historyIndex = stored;
    return;
  }
  state.historyIndex += 1;
  window.history.replaceState(
    { ...(window.history.state || {}), appIndex: state.historyIndex },
    "",
    window.location.href,
  );
}

function onHashChange() {
  syncHistoryIndex();
  cancelLiveSearch();
  renderRoute();
}

function setActiveNav(route) {
  let active = "home";
  if (route?.name === "search") active = "search";
  else if (route?.name === "favorites") active = "favorites";
  else if (route?.name === "history") active = "history";
  else if (route?.name === "calendar" || route?.name === "countdown") active = "calendar";
  else if (route?.name === "kelas") active = "kelas";
  else if (route?.name === "soalan") active = "soalan";

  for (const link of document.querySelectorAll(".bottom-nav [data-nav]")) {
    const isActive = link.dataset.nav === active;
    link.classList.toggle("is-active", isActive);
    if (isActive) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const link of document.querySelectorAll(".header-action[data-header-nav]")) {
    const isActive = link.dataset.headerNav === active;
    link.classList.toggle("is-active", isActive);
    if (isActive) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function updateBackButton(route) {
  const nav = document.getElementById("back-nav");
  if (nav) nav.hidden = route?.name === "home";
}

function updateNavigationState(route) {
  setActiveNav(route);
  updateBackButton(route);
}

function replaceRoute(hash) {
  const current = window.location.hash || "#/";
  if (current === hash) {
    renderRoute();
    return;
  }
  state.replaceNavigation = true;
  window.location.replace(hash);
}

function goBack() {
  if (state.historyIndex > 0) {
    window.history.back();
    return;
  }
  const route = state.route;
  let fallback = "#/";
  if (route?.name === "folder" && state.index) {
    const folder = state.index.getFolder(route.id);
    fallback = folder && folder.parentId ? folderHash(folder.parentId) : "#/";
  } else if (route?.name === "file" && state.index) {
    const file = state.index.getFile(route.id);
    fallback = file ? folderHash(file.folderId) : "#/";
  }
  replaceRoute(fallback);
}

async function loadInsights() {
  if (!state.index) return;
  const [recent, popular] = await Promise.all([
    fetchRecentCreations(LIVE_SYNC_EXEC_URL),
    fetchPopular(LIVE_SYNC_EXEC_URL),
  ]);
  let changed = false;
  if (recent && state.index.applyRecent(recent)) changed = true;
  if (popular && state.index.applyPopular(popular)) changed = true;
  if (!changed) return;
  state.index.rebuildSearch();
  if (isViewerOpen()) return;
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return;
  updateCurrentViewInPlace({ fallbackRenderRoute: false });
}

function deferAfterPaint(callback) {
  window.setTimeout(callback, 0);
}

function wireEvents() {
  document.addEventListener("click", onClick);
  document.addEventListener("submit", onSubmit);
  document.addEventListener("change", onChange);
  document.addEventListener("input", onInput);
  document.addEventListener("compositionend", onCompositionEnd);
  window.addEventListener("hashchange", onHashChange);
}

const LIVE_SYNC_INTERVAL_MS = 60 * 60 * 1000;

function scheduleLiveSync() {
  window.setInterval(() => {
    if (!state.index) return;
    const folderIds = new Set(Object.keys(getLiveFolders()));
    const route = parseHash(window.location.hash);
    if (route.name === "home") folderIds.add(state.index.rootId);
    else if (route.name === "folder") folderIds.add(route.id);
    for (const folderId of folderIds) {
      if (state.index.getFolder(folderId)) refreshLiveFolder(folderId);
    }
  }, LIVE_SYNC_INTERVAL_MS);
}

function prepareHistoryState() {
  const storedIndex = window.history.state && Number.isInteger(window.history.state.appIndex)
    ? window.history.state.appIndex
    : 0;
  state.historyIndex = Math.max(0, storedIndex);
  window.history.replaceState(
    { ...(window.history.state || {}), appIndex: state.historyIndex },
    "",
    window.location.href,
  );
}

function showFatalLoadError() {
  state.index = null;
  app.replaceChildren(errorView("Sambungan ke senarai fail gagal. Semak sambungan internet anda dan cuba sekali lagi."));
  document.title = "Ralat — Perpustakaan Trial SPM";
}

async function loadManifestInBackground() {
  try {
    const manifest = await loadManifest();
    state.index = buildIndex(manifest);
    applyCachedLiveFolders();
    setRootMeta(manifest.rootId, manifest.rootName || "");
    updateFooter(manifest);
    updateCurrentViewInPlace({ fallbackRenderRoute: true });
    deferAfterPaint(loadInsights);
  } catch (error) {
    console.error("Gagal memuatkan perpustakaan:", error);
    showFatalLoadError();
  }
}

async function init() {
  prepareHistoryState();
  wireEvents();
  scheduleLiveSync();

  const initialRoute = parseHash(window.location.hash);
  const rootMeta = getRootMeta();
  const cachedLive = getLiveFolders();
  const cachedFolderId =
    initialRoute.name === "home"
      ? rootMeta?.rootId
      : initialRoute.name === "folder"
        ? initialRoute.id
        : null;

  if (cachedFolderId && rootMeta && cachedLive[cachedFolderId]) {
    const cachedIndex = buildCachedIndex(cachedFolderId, cachedLive, rootMeta);
    if (cachedIndex) {
      state.index = cachedIndex;
      liveFolderIds.add(cachedFolderId);
      // Lukis senarai daripada data live tersimpan serta-merta; manifest dan rangkaian
      // disembunyikan selepas lukisan pertama supaya pembukaan awal tidak tertunggu.
      renderRoute();
      deferAfterPaint(loadManifestInBackground);
      return;
    }
  }

  try {
    const manifest = await loadManifest();
    state.index = buildIndex(manifest);
    applyCachedLiveFolders();
    setRootMeta(manifest.rootId, manifest.rootName || "");
    updateFooter(manifest);
    renderRoute();
    deferAfterPaint(loadInsights);
  } catch (error) {
    console.error("Gagal memuatkan perpustakaan:", error);
    showFatalLoadError();
  }
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (!window.isSecureContext) return;
  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.warn("Pendaftaran service worker gagal:", error);
  });
}

initTheme();
initIntro();
registerServiceWorker();
init();
