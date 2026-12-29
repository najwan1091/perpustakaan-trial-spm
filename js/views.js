// Paparan halaman: utama, folder dan ralat. Semua data manifest masuk sebagai teks.

import {
  CALENDAR_COLORS,
  WEEKDAY_LABELS,
  formatFullDate,
  formatMonthLabel,
  formatTimeRange,
  monthCells,
  todayKey as getTodayKey,
} from "./calendar.js";
import { fileHash, folderHash } from "./router.js";
import { isNewItem } from "./recency.js";
import { FILTER_FIELDS, SORT_OPTIONS, activeFilters, searchLibrary } from "./search.js";
import {
  getCalendarDateColors,
  getCalendarNotes,
  getFavorites,
  getHistory,
  isFavorite,
} from "./storage.js";
import { KIND_LABEL, formatNumber, h, icon, kindIcon } from "./ui.js";

const SITE_TITLE = "Perpustakaan Trial SPM";
const SEARCH_FILTERS = [
  { kind: "all", label: "Semua" },
  { kind: "pdf", label: "PDF" },
  { kind: "audio", label: "Audio" },
  { kind: "image", label: "Gambar" },
  { kind: "other", label: "Lain-lain" },
];
const FILTER_LABELS = {
  subject: "Subjek",
  state: "Negeri",
  year: "Tahun",
  material: "Jenis bahan",
  category: "Kategori peperiksaan",
};
const SORT_LABELS = {
  relevance: "Paling relevan",
  az: "A-Z",
  newest: "Paling baharu",
  popular: "Paling popular",
};

function setTitle(pageTitle) {
  document.title = pageTitle ? `${pageTitle} — ${SITE_TITLE}` : SITE_TITLE;
}

function sectionHeading(eyebrow, titleText, id) {
  return h(
    "div",
    { class: "section-head" },
    h("p", { class: "eyebrow", text: eyebrow }),
    h("h2", { text: titleText, attrs: id ? { id } : null }),
  );
}

function newBadge() {
  return h("span", {
    class: "badge-new",
    dataset: { newBadge: "" },
    text: "NEW",
    attrs: { title: "Dicipta dalam 7 hari terakhir", "aria-label": "Baharu dalam 7 hari" },
  });
}

function readCountBadge(index, fileId) {
  const reads = typeof index?.getReads === "function" ? index.getReads(fileId) : 0;
  if (!reads) return null;
  return h("span", {
    class: "read-count",
    dataset: { readCount: "" },
    text: `${formatNumber(reads)} bacaan`,
    attrs: { title: `${formatNumber(reads)} kali dibaca` },
  });
}

function favoriteButton(type, id, name) {
  const active = isFavorite(type, id);
  const label = active ? `Buang ${name} daripada kegemaran` : `Tambah ${name} ke kegemaran`;
  return h(
    "button",
    {
      class: ["icon-action", "favorite-action", active ? "is-active" : ""],
      dataset: { favoriteToggle: "", itemType: type, itemId: id },
      attrs: {
        type: "button",
        "aria-pressed": active ? "true" : "false",
        "aria-label": label,
        title: label,
      },
    },
    icon("star"),
  );
}

function shareButton(type, id, name) {
  const label = `Kongsi ${name}`;
  return h(
    "button",
    {
      class: "icon-action share-action",
      dataset: { shareType: type, shareId: id, shareName: name },
      attrs: { type: "button", "aria-label": label, title: label },
    },
    icon("share"),
  );
}

function copyLinkButton(type, id, name) {
  const label = `Salin pautan ${name}`;
  return h(
    "button",
    {
      class: "icon-action copy-action",
      dataset: { copyType: type, copyId: id, copyName: name },
      attrs: { type: "button", "aria-label": label, title: label },
    },
    icon("link"),
  );
}

function emptyStateNode(message, iconName = "search") {
  return h(
    "div",
    { class: "empty-state", dataset: { empty: "" } },
    h("span", { class: "empty-icon", attrs: { "aria-hidden": "true" } }, icon(iconName)),
    h("p", { text: message }),
  );
}

export function folderCard(folder, index) {
  return h(
    "a",
    {
      class: "folder-card",
      dataset: { folderId: folder.id },
      attrs: { href: folderHash(folder.id) },
    },
    h("span", { class: "folder-card-icon", attrs: { "aria-hidden": "true" } }, icon("folder")),
    h(
      "span",
      { class: "folder-card-body" },
      h(
        "span",
        { class: "folder-card-title" },
        h("span", { class: "folder-card-name", text: folder.name }),
        isNewItem(index, "folder", folder.id) ? newBadge() : null,
      ),
      h(
        "span",
        {
          class: "folder-card-meta",
          text: `${formatCount(folder.folderCount)} folder · ${formatCount(folder.fileCount)} fail`,
        },
      ),
    ),
    h("span", { class: "folder-card-arrow", attrs: { "aria-hidden": "true" } }, icon("chevronRight")),
  );
}

export function fileRow(file, index) {
  const downloadLabel = `Muat turun ${file.name}`;
  return h(
    "div",
    { class: "file-row", dataset: { fileId: file.id, kind: file.kind || "other" } },
    h(
      "button",
      {
        class: "file-open",
        dataset: { openFile: file.id },
        attrs: { type: "button" },
      },
      h("span", { class: "file-kind-icon", attrs: { "aria-hidden": "true" } }, kindIcon(file.kind)),
      h(
        "span",
        { class: "file-info" },
        h(
          "span",
          { class: "file-name-line" },
          h("span", { class: "file-name", text: file.name }),
          isNewItem(index, "file", file.id) ? newBadge() : null,
        ),
        h("span", { class: "file-kind-label", text: KIND_LABEL[file.kind] || KIND_LABEL.other }),
        readCountBadge(index, file.id),
      ),
      h("span", { class: "file-chevron", attrs: { "aria-hidden": "true" } }, icon("chevronRight")),
    ),
    h(
      "span",
      { class: "file-actions" },
      favoriteButton("file", file.id, file.name),
      shareButton("file", file.id, file.name),
      copyLinkButton("file", file.id, file.name),
      h(
        "button",
        {
          class: "file-download",
          dataset: { downloadId: file.id },
          attrs: { type: "button", "aria-label": downloadLabel, title: downloadLabel },
        },
        icon("download"),
        h("span", { class: "sr-only", text: "Muat turun" }),
      ),
    ),
  );
}

function childFolders(index, folder) {
  return folder.children
    .filter((child) => child.type === "folder")
    .map((child) => index.getFolder(child.id))
    .filter(Boolean);
}

function childFiles(index, folder) {
  return folder.children
    .filter((child) => child.type === "file")
    .map((child) => index.getFile(child.id))
    .filter(Boolean);
}

function formatCount(value) {
  if (value === null || value === undefined || value === "") return "…";
  const number = Number(value);
  return Number.isFinite(number) ? formatNumber(number) : "…";
}

export function renderLoading(el) {
  el.replaceChildren(
    h("p", {
      class: "loading",
      dataset: { loadingView: "" },
      attrs: { id: "memuatkan", role: "status" },
      text: "Memuatkan…",
    }),
  );
}

export function renderHome(el, index) {
  const root = index.getFolder(index.rootId);
  if (!root) {
    renderNotFound(el, "Perpustakaan tidak dijumpai.");
    return;
  }

  const folders = childFolders(index, root);
  const rootFiles = childFiles(index, root);

  const hero = h(
    "section",
    { class: "hero", attrs: { "aria-labelledby": "hero-title" } },
    h("p", { class: "eyebrow eyebrow-light", text: "Arkib kertas percubaan SPM" }),
    h("h1", { text: "Kertas percubaan SPM, terus dalam satu tempat.", attrs: { id: "hero-title" } }),
    h("p", {
      class: "hero-lead",
      text: "Cari, baca dan muat turun kertas trial mengikut tahun, subjek atau negeri — semuanya dalam pelayar.",
    }),
    h(
      "form",
      {
        class: "hero-search",
        attrs: { id: "hero-search-form", "data-search-form": "", role: "search" },
      },
      h("span", { class: "hero-search-icon", attrs: { "aria-hidden": "true" } }, icon("search")),
      h("label", { class: "sr-only", text: "Cari fail", attrs: { for: "hero-search-input" } }),
      h("input", {
        attrs: {
          id: "hero-search-input",
          name: "q",
          type: "search",
          placeholder: "Cari subjek, tahun, negeri atau nama fail",
          autocomplete: "off",
          enterkeyhint: "search",
        },
      }),
      h("button", { class: "btn btn-primary hero-search-button", text: "Cari", attrs: { type: "submit" } }),
    ),
    h(
      "p",
      { class: "hero-example" },
      "Cuba: ",
      h("span", { text: "kimia 2025 kedah skema" }),
    ),
    h("p", {
      class: "stats",
      attrs: { id: "statistik" },
      text: `${formatNumber(root.children.length)} koleksi · ${formatCount(root.folderCount)} folder · ${formatCount(root.fileCount)} fail`,
    }),
  );

  // Senaraikan semua folder akar secara data-driven; jangan andaikan nama koleksi.
  const foldersSection = h(
    "section",
    { class: "collection-section", attrs: { "aria-labelledby": "koleksi-utama-title" } },
    h(
      "div",
      { class: "section-head" },
      h("p", { class: "eyebrow", text: "Terokai perpustakaan" }),
      h("h2", { text: "Koleksi utama", attrs: { id: "koleksi-utama-title" } }),
    ),
    h(
      "div",
      { class: "folder-grid", attrs: { id: "koleksi-utama" } },
      folders.length > 0
        ? folders.map((folder) => folderCard(folder, index))
        : h("p", { class: "muted", text: "Tiada koleksi buat masa ini." }),
    ),
  );

  const rootFilesSection =
    rootFiles.length > 0
      ? h(
          "section",
          { class: "collection-section", attrs: { "aria-labelledby": "fail-akar-title" } },
          h(
            "div",
            { class: "section-head" },
            h("p", { class: "eyebrow", text: "Terus di utama" }),
            h("h2", { text: "Fail", attrs: { id: "fail-akar-title" } }),
          ),
          h("div", { class: "file-list" }, rootFiles.map((file) => fileRow(file, index))),
        )
      : null;

  el.replaceChildren(
    h(
      "section",
      { class: "home", attrs: { id: "home" } },
      hero,
      foldersSection,
      rootFilesSection,
    ),
  );
  setTitle("");
}

function breadcrumb(index, folder) {
  const path = index.getFolderPath(folder.id);
  const items = path.map((item) => {
    const isCurrent = item.id === folder.id;
    const label = item.id === index.rootId ? "Utama" : item.name;
    return h(
      "li",
      null,
      isCurrent
        ? h("span", { text: label, attrs: { "aria-current": "page" } })
        : h("a", { text: label, attrs: { href: folderHash(item.id) } }),
    );
  });
  return h(
    "nav",
    { class: "breadcrumb", attrs: { "aria-label": "Breadcrumb" } },
    h("ol", null, items),
  );
}

export function renderFolder(el, index, folderId) {
  const folder = index.getFolder(folderId);
  if (!folder) return false;

  const isRoot = folder.id === index.rootId;
  const folders = childFolders(index, folder);
  const files = childFiles(index, folder);
  const metaText = isRoot
    ? `${formatNumber(folders.length)} koleksi · ${formatCount(folder.folderCount)} folder · ${formatCount(folder.fileCount)} fail`
    : `${formatCount(folder.folderCount)} subfolder · ${formatCount(folder.fileCount)} fail`;

  const children = [
    breadcrumb(index, folder),
    h(
      "header",
      { class: "folder-head" },
      h(
        "div",
        { class: "folder-head-title" },
        h("h1", { text: isRoot ? "Semua Koleksi" : folder.name }),
        !isRoot && isNewItem(index, "folder", folder.id) ? newBadge() : null,
      ),
      h("p", { class: "folder-meta", text: metaText }),
      !isRoot
        ? h(
            "div",
            { class: "folder-actions" },
            favoriteButton("folder", folder.id, folder.name),
            shareButton("folder", folder.id, folder.name),
            copyLinkButton("folder", folder.id, folder.name),
          )
        : null,
    ),
    folders.length > 0
      ? h(
          "section",
          { class: "folder-section", attrs: { "aria-labelledby": "subfolder-title" } },
          sectionHeading("Terokai", `Subfolder (${formatNumber(folders.length)})`, "subfolder-title"),
          h("div", { class: "folder-grid" }, folders.map((folder) => folderCard(folder, index))),
        )
      : null,
    files.length > 0
      ? h(
          "section",
          { class: "folder-section", attrs: { "aria-labelledby": "fail-title" } },
          sectionHeading("Bahan bacaan", `Fail (${formatNumber(files.length)})`, "fail-title"),
          h("div", { class: "file-list" }, files.map((file) => fileRow(file, index))),
        )
      : null,
    folders.length === 0 && files.length === 0
      ? h(
          "div",
          { class: "empty-state", dataset: { empty: "" } },
          h("span", { class: "empty-icon", attrs: { "aria-hidden": "true" } }, icon("folder")),
          h("p", { text: "Folder ini kosong atau failnya belum dikongsi secara awam." }),
        )
      : null,
  ];

  el.replaceChildren(h("section", { class: "folder-view", attrs: { id: "folder-view" } }, children));
  setTitle(isRoot ? "Semua Koleksi" : folder.name);
  return true;
}

function metadataSummary(doc) {
  return [doc.subject, doc.state, doc.year, doc.material, doc.category].filter(Boolean).join(" · ");
}

function searchResultRow(doc, index) {
  const isFolder = doc.type === "folder";
  const badge = isFolder ? "Folder" : KIND_LABEL[doc.kind] || KIND_LABEL.other;
  const metadataDataset = {
    subject: doc.subject || "",
    state: doc.state || "",
    year: doc.year || "",
    material: doc.material || "",
    category: doc.category || "",
  };
  const metaText = metadataSummary(doc);
  return h(
    "a",
    {
      class: "search-result",
      dataset: isFolder
        ? { type: "folder", folderId: doc.id, ...metadataDataset }
        : { type: "file", fileId: doc.id, kind: doc.kind || "other", openFile: doc.id, ...metadataDataset },
      attrs: { href: isFolder ? folderHash(doc.id) : fileHash(doc.id) },
    },
    h(
      "span",
      {
        class: isFolder ? "search-result-icon search-result-icon-folder" : "search-result-icon",
        attrs: { "aria-hidden": "true" },
      },
      isFolder ? icon("folder") : kindIcon(doc.kind),
    ),
    h(
      "span",
      { class: "search-result-body" },
      h(
        "span",
        { class: "search-result-title" },
        h("span", { class: "search-result-name", text: doc.name }),
        isNewItem(index, doc.type, doc.id) ? newBadge() : null,
      ),
      h("span", { class: "search-result-path", text: doc.path }),
      metaText ? h("span", { class: "search-result-meta", text: metaText }) : null,
    ),
    isFolder ? null : readCountBadge(index, doc.id),
    h("span", { class: "search-result-badge", text: badge }),
    h("span", { class: "search-result-arrow", attrs: { "aria-hidden": "true" } }, icon("chevronRight")),
  );
}

function buildSearchResultNodes(hasCriteria, results, index) {
  if (!hasCriteria) {
    return [
      h(
        "div",
        { class: "search-initial", dataset: { searchInitial: "" } },
        h("span", { class: "empty-icon", attrs: { "aria-hidden": "true" } }, icon("search")),
        h("p", { text: "Taip untuk mencari fail." }),
      ),
    ];
  }
  if (results.totalFolders + results.totalFiles === 0) {
    return [
      h(
        "div",
        { class: "empty-state search-empty", dataset: { searchEmpty: "" } },
        h("span", { class: "empty-icon", attrs: { "aria-hidden": "true" } }, icon("search")),
        h("p", { text: "Tiada fail sepadan. Cuba nama subjek, tahun atau negeri." }),
      ),
    ];
  }
  const nodes = [];
  if (results.totalFolders > 0) {
    nodes.push(
      h(
        "section",
        { class: "search-group", attrs: { "aria-labelledby": "search-folder-title" } },
        h("h2", {
          class: "search-group-title",
          text: `Folder (${formatNumber(results.totalFolders)})`,
          attrs: { id: "search-folder-title" },
        }),
        h("div", { class: "search-list" }, results.folders.map((doc) => searchResultRow(doc, index))),
      ),
    );
  }
  if (results.totalFiles > 0) {
    nodes.push(
      h(
        "section",
        { class: "search-group", attrs: { "aria-labelledby": "search-file-title" } },
        h("h2", {
          class: "search-group-title",
          text: `Fail (${formatNumber(results.totalFiles)})`,
          attrs: { id: "search-file-title" },
        }),
        h("div", { class: "search-list" }, results.files.map((doc) => searchResultRow(doc, index))),
      ),
    );
  }
  return nodes;
}

function filterSelect(field, facets, selected) {
  const values = Array.isArray(facets?.[field]) ? facets[field] : [];
  const options = [h("option", { text: `Semua ${FILTER_LABELS[field].toLowerCase()}`, attrs: { value: "" } })];
  if (selected && !values.includes(selected)) {
    options.push(h("option", { text: selected, attrs: { value: selected } }));
  }
  for (const value of values) {
    options.push(h("option", { text: value, attrs: { value } }));
  }
  const select = h("select", { class: "filter-select", dataset: { filter: field }, attrs: { id: `filter-${field}` } }, ...options);
  select.value = selected || "";
  return h(
    "label",
    { class: "filter-field", attrs: { for: `filter-${field}` } },
    h("span", { class: "filter-label", text: FILTER_LABELS[field] }),
    select,
  );
}

function filterToolbar(index, selectedFilters, sort) {
  const activeSort = SORT_OPTIONS.includes(sort) ? sort : "relevance";
  const sortSelect = h(
    "select",
    { class: "filter-select", dataset: { sort: "" }, attrs: { id: "search-sort" } },
    ...SORT_OPTIONS.map((value) =>
      h("option", { text: SORT_LABELS[value], attrs: { value } }),
    ),
  );
  sortSelect.value = activeSort;
  return h(
    "div",
    { class: "metadata-filters", attrs: { role: "group", "aria-label": "Tapis dan susun carian" } },
    ...FILTER_FIELDS.map((field) => filterSelect(field, index.facets, selectedFilters[field] || "")),
    h(
      "label",
      { class: "filter-field", attrs: { for: "search-sort" } },
      h("span", { class: "filter-label", text: "Susun" }),
      sortSelect,
    ),
    h("button", {
      class: "btn btn-secondary search-reset",
      text: "Set semula",
      attrs: { id: "search-reset", type: "button" },
    }),
  );
}

export function renderSearch(
  el,
  index,
  { query = "", kind = "all", filters = {}, sort = "relevance", limit = 40, update = false } = {},
) {
  const q = String(query ?? "");
  const activeKind = SEARCH_FILTERS.some((filter) => filter.kind === kind) ? kind : "all";
  const selectedFilters = activeFilters(filters);
  const hasFilters = Object.keys(selectedFilters).length > 0;
  const activeSort = SORT_OPTIONS.includes(sort) ? sort : "relevance";
  const trimmed = q.trim();
  const hasCriteria = Boolean(trimmed) || hasFilters;
  const results = searchLibrary(index, q, {
    kind: activeKind,
    filters: selectedFilters,
    sort: activeSort,
    limit,
  });
  const hasMore = results.folders.length < results.totalFolders || results.files.length < results.totalFiles;
  const activeLabel = SEARCH_FILTERS.find((filter) => filter.kind === activeKind)?.label || "Semua";
  const summaryText = hasCriteria
    ? `${formatNumber(results.totalFolders + results.totalFiles)} keputusan${trimmed ? ` untuk “${q}”` : ""} · Penapis: ${activeLabel}`
    : "Taip kata kunci untuk mula mencari.";

  const existing = update ? el.querySelector("#search-view") : null;
  if (existing) {
    // Kemas kini di tempat: borang, input dan butang penapis tidak diganti supaya fokus,
    // kursor dan ruang yang baru ditaip dikekalkan.
    for (const chip of existing.querySelectorAll("[data-kind-filter]")) {
      chip.setAttribute("aria-pressed", chip.dataset.kindFilter === activeKind ? "true" : "false");
    }
    for (const select of existing.querySelectorAll("select[data-filter]")) {
      const field = select.dataset.filter;
      select.value = selectedFilters[field] || "";
    }
    const sortSelect = existing.querySelector("select[data-sort]");
    if (sortSelect) sortSelect.value = activeSort;
    const summary = existing.querySelector("#search-summary");
    if (summary) summary.textContent = summaryText;
    const resultsEl = existing.querySelector("#search-results");
    if (resultsEl) resultsEl.replaceChildren(...buildSearchResultNodes(hasCriteria, results, index));

    let moreWrap = existing.querySelector(".search-more-wrap");
    if (hasCriteria && hasMore) {
      if (!moreWrap) {
        moreWrap = h(
          "div",
          { class: "search-more-wrap" },
          h("button", {
            class: "btn btn-secondary",
            text: "Tunjuk lebih banyak",
            attrs: { id: "search-more", type: "button" },
          }),
        );
        existing.append(moreWrap);
      }
    } else if (moreWrap) {
      moreWrap.remove();
    }
    setTitle(trimmed ? `Carian: ${q}` : "Carian");
    return;
  }

  const form = h(
    "form",
    {
      class: "search-page-form",
      attrs: { id: "search-page-form", "data-search-form": "", role: "search" },
    },
    h("span", { class: "search-page-icon", attrs: { "aria-hidden": "true" } }, icon("search")),
    h("label", { class: "sr-only", text: "Cari fail", attrs: { for: "search-page-input" } }),
    h("input", {
      attrs: {
        id: "search-page-input",
        name: "q",
        type: "search",
        placeholder: "Cari subjek, tahun, negeri atau nama fail",
        autocomplete: "off",
        enterkeyhint: "search",
        value: q,
      },
    }),
    h("button", { class: "btn btn-primary", text: "Cari", attrs: { type: "submit" } }),
  );

  const kindFilters = h(
    "div",
    { class: "kind-filters", attrs: { role: "group", "aria-label": "Tapis mengikut jenis" } },
    SEARCH_FILTERS.map((filter) =>
      h("button", {
        class: "filter-chip",
        dataset: { kindFilter: filter.kind },
        text: filter.label,
        attrs: { type: "button", "aria-pressed": filter.kind === activeKind ? "true" : "false" },
      }),
    ),
  );

  const toolbar = filterToolbar(index, selectedFilters, activeSort);
  const resultsEl = h(
    "div",
    { class: "search-results", attrs: { id: "search-results" } },
    buildSearchResultNodes(hasCriteria, results, index),
  );
  const children = [
    h(
      "header",
      { class: "search-head" },
      h("p", { class: "eyebrow", text: "Carian perpustakaan" }),
      h("h1", { text: "Cari fail" }),
      form,
      kindFilters,
      toolbar,
    ),
    h("p", { class: "search-summary", text: summaryText, attrs: { id: "search-summary", "aria-live": "polite" } }),
    resultsEl,
  ];

  if (hasCriteria && hasMore) {
    children.push(
      h("div", { class: "search-more-wrap" }, h("button", {
        class: "btn btn-secondary",
        text: "Tunjuk lebih banyak",
        attrs: { id: "search-more", type: "button" },
      })),
    );
  }

  el.replaceChildren(h("section", { class: "search-view", attrs: { id: "search-view" } }, children));
  setTitle(trimmed ? `Carian: ${q}` : "Carian");
}

// ---------- Fasa 2: halaman peribadi ----------

function resolveDocs(index, entries, expectedType = null) {
  const docs = [];
  for (const entry of entries) {
    const doc = index.docById?.get(entry.id);
    if (!doc) continue;
    if (expectedType && doc.type !== expectedType) continue;
    if (entry.type && doc.type !== entry.type) continue;
    docs.push(doc);
  }
  return docs;
}

function savedItemRow(doc, index, action = null) {
  return h(
    "div",
    {
      class: "saved-item",
      dataset: { savedItem: "", type: doc.type, itemId: doc.id },
    },
    searchResultRow(doc, index),
    action ? h("div", { class: "saved-item-action" }, action) : null,
  );
}

function personalHead(eyebrow, title, description) {
  return h(
    "header",
    { class: "personal-head" },
    h("p", { class: "eyebrow", text: eyebrow }),
    h("h1", { text: title }),
    description ? h("p", { class: "personal-lead", text: description }) : null,
  );
}

export function renderFavorites(el, index) {
  const docs = resolveDocs(index, getFavorites());
  const rows = docs.map((doc) => savedItemRow(doc, index, favoriteButton(doc.type, doc.id, doc.name)));
  el.replaceChildren(
    h(
      "section",
      { class: "personal-view", attrs: { id: "favorites-view" } },
      personalHead("Ruang saya", "Kegemaran", "Fail dan folder yang anda simpan untuk rujukan pantas."),
      docs.length > 0
        ? h("div", { class: "saved-list" }, rows)
        : emptyStateNode("Belum ada kegemaran. Tekan butang bintang pada fail atau folder untuk menyimpannya.", "star"),
    ),
  );
  setTitle("Kegemaran");
}

export function renderHistory(el, index) {
  const docs = resolveDocs(index, getHistory(), "file");
  const clearButton = h(
    "button",
    {
      class: "btn btn-secondary personal-tool",
      dataset: { historyClear: "" },
      attrs: { id: "history-clear", type: "button" },
    },
    icon("trash"),
    h("span", { text: "Padam sejarah" }),
  );
  el.replaceChildren(
    h(
      "section",
      { class: "personal-view", attrs: { id: "history-view" } },
      personalHead("Ruang saya", "Sejarah bacaan", "Fail yang baru dibuka dalam pelayar ini."),
      docs.length > 0
        ? h("div", { class: "personal-tools" }, clearButton)
        : null,
      docs.length > 0
        ? h("div", { class: "saved-list" }, docs.map((doc) => savedItemRow(doc, index)))
        : emptyStateNode("Belum ada sejarah bacaan. Fail yang anda buka akan dipaparkan di sini.", "clock"),
    ),
  );
  setTitle("Sejarah bacaan");
}

const DATE_COLOR_OPTIONS = [{ id: "none", label: "Tiada warna" }, ...CALENDAR_COLORS];

function calendarDayButton(cell, { today, selectedDate, color, eventCount }) {
  if (!cell) {
    return h("span", {
      class: "calendar-day calendar-day-empty",
      attrs: { "aria-hidden": "true" },
    });
  }
  const isToday = cell.key === today;
  const isSelected = cell.key === selectedDate;
  const classes = [
    "calendar-day",
    isToday ? "is-today" : "",
    isSelected ? "is-selected" : "",
  ];
  const label = [
    formatFullDate(cell.key),
    eventCount > 0 ? `${eventCount} acara` : "",
    color ? "berwarna" : "",
  ]
    .filter(Boolean)
    .join(", ");
  return h(
    "button",
    {
      class: classes,
      dataset: {
        calendarDay: "",
        date: cell.key,
        ...(color ? { color } : {}),
      },
      attrs: {
        type: "button",
        "aria-pressed": isSelected ? "true" : "false",
        "aria-label": label,
        title: label,
      },
    },
    h("span", { class: "calendar-day-number", text: String(cell.day) }),
    eventCount > 0
      ? h("span", { class: "calendar-day-dot", attrs: { "aria-hidden": "true" } })
      : null,
  );
}

function colorSwatchButtons(datasetKey, active, { includeNone = true } = {}) {
  const buttons = [];
  if (includeNone) {
    const none = DATE_COLOR_OPTIONS[0];
    buttons.push(
      h(
        "button",
        {
          class: ["calendar-swatch", "calendar-swatch-none", active === "none" ? "is-active" : ""],
          dataset: { [datasetKey]: "none" },
          attrs: {
            type: "button",
            "aria-pressed": active === "none" ? "true" : "false",
            "aria-label": none.label,
            title: none.label,
          },
        },
        h("span", { class: "calendar-swatch-none-mark", attrs: { "aria-hidden": "true" } }),
        h("span", { class: "calendar-swatch-none-text", text: none.label }),
      ),
    );
  }
  for (const color of CALENDAR_COLORS) {
    buttons.push(
      h("button", {
        class: ["calendar-swatch", active === color.id ? "is-active" : ""],
        dataset: { color: color.id, [datasetKey]: color.id },
        attrs: {
          type: "button",
          "aria-pressed": active === color.id ? "true" : "false",
          "aria-label": color.label,
          title: color.label,
        },
      }),
    );
  }
  return buttons;
}

function calendarEventRow(note) {
  const timeText = formatTimeRange(note.startTime, note.endTime);
  const toggleLabel = note.done
    ? `Tandakan ${note.title} belum siap`
    : `Tandakan ${note.title} siap`;
  return h(
    "article",
    {
      class: ["calendar-event", note.done ? "is-done" : ""],
      dataset: {
        noteId: note.id,
        ...(note.color ? { color: note.color } : {}),
      },
    },
    h(
      "button",
      {
        class: "calendar-event-main",
        dataset: { noteEdit: note.id },
        attrs: { type: "button", "aria-label": `Edit acara ${note.title}` },
      },
      timeText ? h("span", { class: "calendar-event-time", text: timeText }) : null,
      h("span", { class: "calendar-event-title", text: note.title }),
      note.note ? h("span", { class: "calendar-event-note", text: note.note }) : null,
    ),
    h(
      "div",
      { class: "calendar-event-actions" },
      h("button", {
        class: "calendar-event-toggle",
        dataset: { noteToggle: note.id },
        text: note.done ? "✓" : "○",
        attrs: {
          type: "button",
          "aria-pressed": note.done ? "true" : "false",
          "aria-label": toggleLabel,
          title: toggleLabel,
        },
      }),
      h("button", {
        class: "calendar-event-delete",
        dataset: { noteDelete: note.id },
        text: "Padam",
        attrs: { type: "button", "aria-label": `Padam acara ${note.title}` },
      }),
    ),
  );
}

function sortEvents(notes) {
  return [...notes].sort((a, b) => {
    const aTime = a.startTime || "99:99";
    const bTime = b.startTime || "99:99";
    if (aTime !== bTime) return aTime.localeCompare(bTime);
    return a.createdAt - b.createdAt;
  });
}

export function renderCalendar(el, calendarState) {
  const today = getTodayKey();
  const year = Number.isInteger(calendarState?.year)
    ? calendarState.year
    : Number(today.slice(0, 4));
  const month = Number.isInteger(calendarState?.month)
    ? calendarState.month
    : Number(today.slice(5, 7)) - 1;
  const selectedDate = calendarState?.selectedDate || today;
  const editingId = calendarState?.editingId || null;

  const allNotes = getCalendarNotes();
  const dateColors = getCalendarDateColors();
  const notesByDate = new Map();
  for (const note of allNotes) {
    if (!notesByDate.has(note.date)) notesByDate.set(note.date, []);
    notesByDate.get(note.date).push(note);
  }
  const selectedNotes = sortEvents(notesByDate.get(selectedDate) || []);
  const editingNote = editingId ? allNotes.find((note) => note.id === editingId) || null : null;
  const showForm = Boolean(calendarState?.adding || editingNote);
  const draftColor = editingNote
    ? editingNote.color || dateColors[editingNote.date] || "none"
    : calendarState?.draftColor || "amber";

  const cells = monthCells(year, month);
  const grid = h(
    "div",
    {
      class: "calendar-grid",
      attrs: { role: "grid", "aria-labelledby": "calendar-month-label" },
    },
    ...cells.map((cell) =>
      calendarDayButton(cell, {
        today,
        selectedDate,
        color: cell ? dateColors[cell.key] : "",
        eventCount: cell ? (notesByDate.get(cell.key) || []).length : 0,
      }),
    ),
  );

  const weekdays = h(
    "div",
    { class: "calendar-weekdays", attrs: { "aria-hidden": "true" } },
    ...WEEKDAY_LABELS.map((label) => h("span", { text: label })),
  );

  const toolbar = h(
    "div",
    { class: "calendar-toolbar" },
    h("button", {
      class: "calendar-nav-btn",
      dataset: { calendarPrev: "" },
      text: "‹",
      attrs: { type: "button", "aria-label": "Bulan sebelumnya", title: "Bulan sebelumnya" },
    }),
    h("h2", {
      class: "calendar-month-label",
      text: formatMonthLabel(year, month),
      attrs: { id: "calendar-month-label" },
    }),
    h("button", {
      class: "calendar-nav-btn",
      dataset: { calendarNext: "" },
      text: "›",
      attrs: { type: "button", "aria-label": "Bulan seterusnya", title: "Bulan seterusnya" },
    }),
    h("button", {
      class: "calendar-today-btn",
      dataset: { calendarToday: "" },
      text: "Hari ini",
      attrs: { type: "button" },
    }),
    h("button", {
      class: "calendar-add-btn",
      dataset: { calendarAdd: "" },
      text: "+",
      attrs: { type: "button", "aria-label": "Tambah acara", title: "Tambah acara" },
    }),
  );

  const calendarCard = h(
    "section",
    { class: "calendar-card", attrs: { "aria-labelledby": "calendar-month-label" } },
    toolbar,
    weekdays,
    grid,
  );

  let eventForm = null;
  if (showForm) {
    const formDate = editingNote ? editingNote.date : selectedDate;
    const titleValue = editingNote ? editingNote.title : "";
    const noteValue = editingNote ? editingNote.note : "";
    const startValue = editingNote ? editingNote.startTime : "";
    const endValue = editingNote ? editingNote.endTime : "";
    const activeEventColor = draftColor === "none" ? "none" : draftColor;

    eventForm = h(
      "form",
      {
        class: "calendar-event-form calendar-sheet-form",
        dataset: { calendarEventForm: "" },
        attrs: { id: "calendar-event-form" },
      },
      h(
        "header",
        { class: "calendar-sheet-head" },
        h("h3", {
          text: editingNote ? "Edit acara" : "Tambah acara",
          attrs: { id: "calendar-event-form-title" },
        }),
        h("button", {
          class: "calendar-sheet-close",
          dataset: { sheetClose: "" },
          text: "×",
          attrs: { type: "button", "aria-label": "Tutup borang", title: "Tutup" },
        }),
      ),
      h(
        "div",
        { class: "calendar-sheet-body" },
        h(
          "label",
          { class: "calendar-field" },
          h("span", { class: "calendar-field-label", text: "Tajuk (pilihan)" }),
          h("input", {
            attrs: {
              id: "calendar-event-title",
              name: "title",
              type: "text",
              maxlength: "120",
              placeholder: "Contoh: Ulang kaji Biologi Bab 5",
              autocomplete: "off",
              value: titleValue,
            },
          }),
          h("span", {
            class: "calendar-field-hint",
            text: "Kosongkan tajuk untuk warnakan tarikh sahaja.",
          }),
        ),
        h(
          "label",
          { class: "calendar-field" },
          h("span", { class: "calendar-field-label", text: "Tarikh" }),
          h("input", {
            attrs: {
              id: "calendar-event-date",
              name: "date",
              type: "date",
              required: "",
              value: formDate,
            },
          }),
        ),
        h(
          "div",
          { class: "calendar-time-row" },
          h(
            "label",
            { class: "calendar-field" },
            h("span", { class: "calendar-field-label", text: "Masa mula (pilihan)" }),
            h("input", {
              attrs: {
                id: "calendar-event-start",
                name: "startTime",
                type: "time",
                value: startValue,
              },
            }),
          ),
          h(
            "label",
            { class: "calendar-field" },
            h("span", { class: "calendar-field-label", text: "Masa tamat (pilihan)" }),
            h("input", {
              attrs: {
                id: "calendar-event-end",
                name: "endTime",
                type: "time",
                value: endValue,
              },
            }),
          ),
        ),
        h(
          "label",
          { class: "calendar-field" },
          h("span", { class: "calendar-field-label", text: "Nota (pilihan)" }),
          h("textarea", {
            class: "calendar-event-note-input",
            attrs: {
              id: "calendar-event-note",
              name: "note",
              rows: "2",
              maxlength: "1000",
              placeholder: "Butiran tambahan…",
            },
          }, noteValue),
        ),
        h("input", {
          attrs: {
            id: "calendar-event-color",
            name: "color",
            type: "hidden",
            value: activeEventColor === "none" ? "" : activeEventColor,
          },
        }),
        h(
          "div",
          { class: "calendar-color-field" },
          h("span", { class: "calendar-color-label", text: "Warna acara" }),
          h(
            "div",
            {
              class: "calendar-color-options",
              attrs: { role: "group", "aria-label": "Warna acara" },
            },
            ...colorSwatchButtons("eventColor", activeEventColor),
          ),
          h("span", {
            class: "calendar-field-hint",
            text: "Warna ini juga digunakan pada tarikh.",
          }),
        ),
      ),
      h(
        "div",
        { class: "calendar-form-actions" },
        h("button", {
          class: "btn btn-primary",
          text: editingNote ? "Simpan" : "Tambah",
          attrs: { type: "submit" },
        }),
        h("button", {
          class: "btn btn-secondary",
          dataset: { noteCancel: "" },
          text: "Batal",
          attrs: { type: "button" },
        }),
      ),
    );
  }

  const dayPanel = h(
    "section",
    {
      class: "calendar-day-panel",
      attrs: { id: "calendar-day-panel", "aria-labelledby": "calendar-day-title" },
    },
    h(
      "header",
      { class: "calendar-day-head" },
      h("h2", { text: formatFullDate(selectedDate), attrs: { id: "calendar-day-title" } }),
    ),
    selectedNotes.length > 0
      ? h("div", { class: "calendar-events-list" }, ...selectedNotes.map(calendarEventRow))
      : h("p", {
          class: "muted calendar-empty-note",
          text: "Tiada acara untuk tarikh ini.",
        }),
  );

  const calendarView = h(
    "section",
    { class: "calendar-view", attrs: { id: "calendar-view" } },
    h(
      "header",
      { class: "calendar-head" },
      h("p", { class: "eyebrow", text: "Ruang saya" }),
      h("h1", { text: "Kalendar" }),
    ),
    calendarCard,
    dayPanel,
  );

  if (showForm) {
    const backdrop = h("div", {
      class: "calendar-sheet-backdrop",
      dataset: { sheetClose: "" },
      attrs: { "aria-hidden": "true" },
    });
    const sheet = h(
      "section",
      {
        class: "calendar-sheet",
        attrs: {
          role: "dialog",
          "aria-modal": "true",
          "aria-labelledby": "calendar-event-form-title",
        },
      },
      eventForm,
    );
    el.replaceChildren(calendarView, backdrop, sheet);
  } else {
    el.replaceChildren(calendarView);
  }
  setTitle("Kalendar");
}

export function renderNotFound(el, message = "Halaman tidak dijumpai.") {
  el.replaceChildren(
    h(
      "section",
      { class: "not-found", attrs: { id: "not-found" } },
      h("span", { class: "not-found-icon", attrs: { "aria-hidden": "true" } }, icon("search")),
      h("p", { class: "eyebrow", text: "404" }),
      h("h1", { text: message }),
      h("p", {
        class: "not-found-text",
        text: "Semak pautan atau kembali ke halaman utama untuk meneruskan carian.",
      }),
      h(
        "a",
        { class: "btn btn-primary", attrs: { href: "#/" } },
        icon("arrowLeft"),
        h("span", { text: "Kembali ke utama" }),
      ),
    ),
  );
  setTitle(message);
}
