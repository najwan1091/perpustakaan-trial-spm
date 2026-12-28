// Titik masuk aplikasi: muat manifest, urus laluan hash dan delegasi peristiwa.

import { fetchPopular, fetchRecentCreations, recordRead } from "./insights.js";
import { buildIndex, loadManifest } from "./library.js";
import { fileHash, folderHash, parseHash, searchHash } from "./router.js";
import { copyItemLink, shareItem } from "./share.js";
import {
  addItemToCollection,
  clearHistory,
  createCollection,
  deleteCollection,
  recordHistory,
  removeItemFromCollection,
  toggleCollectionItem,
  toggleFavorite,
} from "./storage.js";
import { initTheme } from "./theme.js";
import { h, openDownload, showToast } from "./ui.js";
import { closeViewer, isViewerOpen, openViewer } from "./viewer.js";
import {
  renderCollection,
  renderCollectionPicker,
  renderCollections,
  renderFavorites,
  renderFolder,
  renderHistory,
  renderHome,
  renderNotFound,
  renderSearch,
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
  };
}

const state = {
  index: null,
  route: null,
  backgroundFolderId: null,
  viewerFileId: null,
  openedFromList: false,
  search: makeSearchState(),
  searchReturn: null,
  pickerItem: null,
  historyIndex: 0,
  replaceNavigation: false,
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
  }, 250);
}

function searchInputFromEvent(event) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.name !== "q") return null;
  if (target.id !== "search-page-input") return null;
  return target;
}

function onInput(event) {
  const target = searchInputFromEvent(event);
  if (!target || event.isComposing) return;
  scheduleLiveSearch(target);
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

function applyLiveFolder(folderId, live) {
  if (!state.index || !live || !Array.isArray(live.entries)) return;
  const index = state.index;
  const folder = index.getFolder(folderId);
  if (!folder) return;

  const oldChildIds = folder.children.map((child) => child.id);
  const newChildIds = live.entries.map((entry) => entry.id);

  // Gantikan senarai anak dengan data live (array objek, bukan id).
  folder.children = live.entries;
  folder.folderCount = live.entries.filter((entry) => entry.type === "folder").length;
  folder.fileCount = live.entries.filter((entry) => entry.type === "file").length;
  if (typeof live.folderName === "string" && live.folderName) {
    folder.name = live.folderName;
  }

  // Pastikan folder/fail baru wujud dalam indeks.
  for (const entry of live.entries) {
    if (entry.type === "folder") {
      if (!index.getFolder(entry.id)) {
        index.folders[entry.id] = {
          id: entry.id,
          name: entry.name,
          parentId: folderId,
          children: [],
          folderCount: 0,
          fileCount: 0,
          createdAt: entry.createdAt || "",
        };
      } else {
        const existingFolder = index.folders[entry.id];
        if (entry.createdAt) existingFolder.createdAt = entry.createdAt;
        if (entry.latestCreatedAt) existingFolder.latestCreatedAt = entry.latestCreatedAt;
      }
    } else if (entry.type === "file") {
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
        if (entry.createdAt) existingFile.createdAt = entry.createdAt;
        if (entry.modifiedAt) existingFile.modifiedAt = entry.modifiedAt;
      }
    }
  }

  // Buang anak lama yang tidak lagi ada.
  const newSet = new Set(newChildIds);
  for (const id of oldChildIds) {
    if (!newSet.has(id)) {
      delete index.folders[id];
      delete index.files[id];
    }
  }

  // Bina semula indeks carian selepas metadata ciptaan terkini digabungkan.
  index.rebuildSearch();
}

async function refreshLiveFolder(folderId) {
  if (!state.index || !state.index.getFolder(folderId)) return;
  try {
    const live = await fetchLiveFolder(folderId);
    if (live && Array.isArray(live.entries)) {
      applyLiveFolder(folderId, live);
      // Hanya render semula jika laluan semasa masih memaparkan folder itu.
      // Respons lewat tidak boleh mengganggu halaman carian atau pembaca fail.
      const current = parseHash(window.location.hash);
      const stillShowing =
        current.name === "home"
          ? folderId === state.index.rootId
          : current.name === "folder" && current.id === folderId;
      if (stillShowing) renderRoute();
    }
  } catch (error) {
    // Kalau gagal, kekal guna manifest.
  }
}

function renderRoute() {
  if (!state.index) return;
  const route = parseHash(window.location.hash);
  const previousRoute = state.route;
  state.route = route;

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
      renderHome(app, state.index);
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
        if (!renderFolder(app, state.index, route.id)) {
          renderNotFound(app, "Folder tidak dijumpai.");
          state.backgroundFolderId = null;
        } else {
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
    case "collections":
      renderCollections(app, state.index);
      state.backgroundFolderId = null;
      scrollToTop();
      break;
    case "collection":
      if (!renderCollection(app, state.index, route.id)) {
        renderNotFound(app, "Koleksi tidak dijumpai.");
      }
      state.backgroundFolderId = null;
      scrollToTop();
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

function closeCollectionPicker({ restoreFocus = true } = {}) {
  const root = document.getElementById("modal-root");
  const picker = document.getElementById("collection-picker");
  state.pickerItem = null;
  if (root && picker && root.contains(picker)) root.replaceChildren();
  document.documentElement.classList.remove("modal-open");
  document.body.classList.remove("modal-open");
  const active = document.activeElement;
  if (restoreFocus && active === document.body) {
    const skip = document.querySelector(".skip-link");
    if (skip instanceof HTMLElement) skip.focus({ preventScroll: true });
  }
}

function refreshFavoriteButtons(type, id) {
  const routeName = state.route?.name;
  if (["favorites", "history", "collection", "collections"].includes(routeName)) {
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

function resolveItem(type, id) {
  if (!state.index) return null;
  if (type === "folder") {
    const folder = state.index.getFolder(id);
    return folder ? { type: "folder", id: folder.id, name: folder.name } : null;
  }
  const file = state.index.getFile(id);
  return file ? { type: "file", id: file.id, name: file.name } : null;
}

function onClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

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

  const kindFilter = target.closest("[data-kind-filter]");
  if (kindFilter) {
    event.preventDefault();
    cancelLiveSearch();
    if (state.route?.name !== "search") return;
    state.search.kind = kindFilter.dataset.kindFilter;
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
    return;
  }

  const pickerClose = target.closest("#collection-picker-close");
  if (pickerClose) {
    event.preventDefault();
    closeCollectionPicker();
    return;
  }

  if (target.id === "collection-picker") {
    event.preventDefault();
    closeCollectionPicker();
    return;
  }

  const collectionOpen = target.closest("[data-collection-open]");
  if (collectionOpen) {
    event.preventDefault();
    const item = resolveItem(collectionOpen.dataset.itemType, collectionOpen.dataset.itemId);
    if (!item) return;
    state.pickerItem = item;
    renderCollectionPicker(item);
    const first = document.getElementById("collection-picker-name");
    if (first instanceof HTMLInputElement) first.focus({ preventScroll: true });
    return;
  }

  const collectionToggle = target.closest("[data-collection-toggle]");
  if (collectionToggle && state.pickerItem) {
    event.preventDefault();
    const collectionId = collectionToggle.dataset.collectionToggle;
    toggleCollectionItem(collectionId, state.pickerItem.type, state.pickerItem.id);
    renderCollectionPicker(state.pickerItem);
    return;
  }

  const collectionRemove = target.closest("[data-collection-remove]");
  if (collectionRemove) {
    event.preventDefault();
    removeItemFromCollection(
      collectionRemove.dataset.collectionId,
      collectionRemove.dataset.itemType,
      collectionRemove.dataset.itemId,
    );
    renderRoute();
    return;
  }

  const collectionDelete = target.closest("[data-collection-delete]");
  if (collectionDelete) {
    event.preventDefault();
    deleteCollection(collectionDelete.dataset.collectionDelete);
    window.location.hash = "#/koleksi";
    if (parseHash(window.location.hash).name === "collections") renderRoute();
    return;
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

  if (form.hasAttribute("data-collection-picker-create-form")) {
    event.preventDefault();
    const input = form.querySelector("#collection-picker-name");
    const collection = createCollection(input?.value || "");
    if (!collection) {
      input?.focus();
      return;
    }
    if (state.pickerItem) {
      addItemToCollection(collection.id, state.pickerItem.type, state.pickerItem.id);
    }
    closeCollectionPicker();
    showToast(`Koleksi "${collection.name}" dicipta.`);
    return;
  }

  if (form.hasAttribute("data-collection-create-form")) {
    event.preventDefault();
    const input = form.querySelector("#collection-name");
    const collection = createCollection(input?.value || "");
    if (!collection) {
      input?.focus();
      return;
    }
    renderRoute();
    return;
  }
}

function onChange(event) {
  const target = event.target;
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

function onKeyDown(event) {
  if (event.key === "Escape" && document.getElementById("collection-picker")) {
    event.preventDefault();
    closeCollectionPicker();
  }
}

function setActiveNav(route) {
  let active = "home";
  if (route?.name === "search") active = "search";
  else if (route?.name === "favorites") active = "favorites";
  else if (route?.name === "collections" || route?.name === "collection") active = "collections";
  else if (route?.name === "history") active = "history";

  for (const link of document.querySelectorAll(".bottom-nav [data-nav]")) {
    const isActive = link.dataset.nav === active;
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
  } else if (route?.name === "collection") {
    fallback = "#/koleksi";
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
  const scrollY = window.scrollY;
  renderRoute();
  window.scrollTo(0, scrollY);
}

function wireEvents() {
  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("submit", onSubmit);
  document.addEventListener("change", onChange);
  document.addEventListener("input", onInput);
  document.addEventListener("compositionend", onCompositionEnd);
  window.addEventListener("hashchange", onHashChange);
}

async function init() {
  try {
    const manifest = await loadManifest();
    state.index = buildIndex(manifest);
    updateFooter(manifest);
    const storedIndex = window.history.state && Number.isInteger(window.history.state.appIndex)
      ? window.history.state.appIndex
      : 0;
    state.historyIndex = Math.max(0, storedIndex);
    window.history.replaceState(
      { ...(window.history.state || {}), appIndex: state.historyIndex },
      "",
      window.location.href,
    );
    wireEvents();
    renderRoute();
    loadInsights();
  } catch (error) {
    console.error("Gagal memuatkan perpustakaan:", error);
    app.replaceChildren(errorView("Sambungan ke senarai fail gagal. Semak sambungan internet anda dan cuba sekali lagi."));
    document.title = "Ralat — Perpustakaan Trial SPM";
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
registerServiceWorker();
init();
