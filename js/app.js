// Titik masuk aplikasi: muat manifest, urus laluan hash dan delegasi peristiwa.

import { buildIndex, loadManifest } from "./library.js";
import { fileHash, parseHash, searchHash } from "./router.js";
import { h, openDownload } from "./ui.js";
import { renderFolder, renderHome, renderNotFound } from "./views.js";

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

function scrollToTop() {
  window.scrollTo(0, 0);
}

function renderRoute() {
  if (!state.index) return;
  const route = parseHash(window.location.hash);
  state.route = route;

  if (route.name === "search") {
    state.search = { query: route.query, kind: "all", limit: 40 };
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
    case "folder":
      if (!renderFolder(app, state.index, route.id)) {
        renderNotFound(app, "Folder tidak dijumpai.");
        state.backgroundFolderId = null;
      } else {
        state.backgroundFolderId = route.id;
      }
      scrollToTop();
      break;
    case "search":
      // Paparan carian lengkap ditambah dalam Task 3.
      renderNotFound(app);
      state.backgroundFolderId = null;
      scrollToTop();
      break;
    case "file":
      // Pembaca fail ditambah dalam Task 4; buat masa ini fail tidak dijumpai.
      renderNotFound(app, "Fail tidak dijumpai.");
      state.backgroundFolderId = null;
      scrollToTop();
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

function submitSearch(form) {
  const input = form.querySelector('input[name="q"]');
  const query = (input?.value || "").trim();
  if (!query) {
    input?.focus();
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

  const downloadButton = target.closest("[data-download-id]");
  if (downloadButton) {
    event.preventDefault();
    const file = state.index.getFile(downloadButton.dataset.downloadId);
    if (file) openDownload(file);
    return;
  }

  const openButton = target.closest("[data-open-file]");
  if (openButton) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    state.openedFromList = true;
    window.location.hash = fileHash(openButton.dataset.openFile);
  }
}

function onSubmit(event) {
  const form = event.target instanceof Element ? event.target.closest("form[data-search-form]") : null;
  if (!form) return;
  event.preventDefault();
  submitSearch(form);
}

function wireEvents() {
  document.addEventListener("click", onClick);
  document.addEventListener("submit", onSubmit);
  window.addEventListener("hashchange", renderRoute);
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
