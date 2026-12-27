// Titik masuk aplikasi: muat manifest, urus laluan hash dan delegasi peristiwa.

import { buildIndex, loadManifest } from "./library.js";
import { fileHash, folderHash, parseHash, searchHash } from "./router.js";
import { h, openDownload } from "./ui.js";
import { closeViewer, isViewerOpen, openViewer } from "./viewer.js";
import { renderFolder, renderHome, renderNotFound, renderSearch } from "./views.js";

const SITE_TITLE = "Perpustakaan Trial SPM";
const app = document.getElementById("app");

const state = {
  index: null,
  route: null,
  backgroundFolderId: null,
  viewerFileId: null,
  openedFromList: false,
  search: { query: "", kind: "all", limit: 40 },
};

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

function syncHeaderSearch(query) {
  const input = document.getElementById("site-search-input");
  if (input) input.value = query || "";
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

function applyLiveSearch(query, inputId) {
  if (!state.index) return;
  const onSearchPage = state.route?.name === "search";
  if (!query && !onSearchPage) return;

  const nextHash = searchHash(query);
  if ((window.location.hash || "#/") !== nextHash) {
    window.history.replaceState(null, "", nextHash);
  }
  state.route = parseHash(nextHash);
  if (state.search.query !== query) {
    state.search = { query, kind: "all", limit: 40 };
  }
  if (state.route.name === "search") {
    state.backgroundFolderId = null;
    refreshSearchView();
  }

  if (inputId === "search-page-input") {
    const input = document.getElementById("search-page-input");
    if (input) {
      input.focus({ preventScroll: true });
      const end = input.value.length;
      try {
        input.setSelectionRange(end, end);
      } catch {
        // Input type=search mungkin tidak menyokong setSelectionRange pada sesetengah pelayar.
      }
    }
  }
}

function onInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.name !== "q") return;
  if (target.id !== "site-search-input" && target.id !== "search-page-input") return;
  if (event.isComposing) return;
  const query = target.value.trim();
  const inputId = target.id;
  cancelLiveSearch();
  liveSearchTimer = window.setTimeout(() => {
    liveSearchTimer = null;
    applyLiveSearch(query, inputId);
  }, 250);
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
  openViewer({
    file,
    pathNames: state.index.filePathNames(file.id),
    onClose: handleViewerClose,
  }).catch((error) => {
    console.error("Pembaca fail gagal dibuka:", error);
  });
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
      state.search = { query: route.query, kind: "all", limit: 40 };
    }
    syncHeaderSearch(route.query);
  } else {
    syncHeaderSearch("");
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
    case "search":
      renderSearch(app, state.index, {
        query: state.search.query,
        kind: state.search.kind,
        limit: state.search.limit,
      });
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
}

function refreshSearchView() {
  if (!state.index || state.route?.name !== "search") return;
  renderSearch(app, state.index, {
    query: state.search.query,
    kind: state.search.kind,
    limit: state.search.limit,
  });
  syncHeaderSearch(state.search.query);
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
  if (current.name === "search" && current.query === query) {
    state.search = { query, kind: "all", limit: 40 };
    refreshSearchView();
    return;
  }
  window.location.hash = searchHash(query);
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
    state.search.limit += 40;
    refreshSearchView();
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
    window.location.hash = fileHash(fileId);
  }
}

function onSubmit(event) {
  const form = event.target instanceof Element ? event.target.closest("form[data-search-form]") : null;
  if (!form) return;
  event.preventDefault();
  submitSearch(form);
}

function onHashChange() {
  cancelLiveSearch();
  renderRoute();
}

function wireEvents() {
  document.addEventListener("click", onClick);
  document.addEventListener("submit", onSubmit);
  document.addEventListener("input", onInput);
  window.addEventListener("hashchange", onHashChange);
}

async function init() {
  try {
    const manifest = await loadManifest();
    state.index = buildIndex(manifest);
    updateFooter(manifest);
    wireEvents();
    renderRoute();
  } catch (error) {
    console.error("Gagal memuatkan perpustakaan:", error);
    app.replaceChildren(errorView("Sambungan ke senarai fail gagal. Semak sambungan internet anda dan cuba sekali lagi."));
    document.title = "Ralat — Perpustakaan Trial SPM";
  }
}

init();
