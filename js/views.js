// Paparan halaman: utama, folder dan ralat. Semua data manifest masuk sebagai teks.

import { fileHash, folderHash } from "./router.js";
import { FILTER_FIELDS, SORT_OPTIONS, activeFilters, searchLibrary } from "./search.js";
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

export function folderCard(folder) {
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
      h("span", { class: "folder-card-name", text: folder.name }),
      h(
        "span",
        {
          class: "folder-card-meta",
          text: `${formatNumber(folder.folderCount)} folder · ${formatNumber(folder.fileCount)} fail`,
        },
      ),
    ),
    h("span", { class: "folder-card-arrow", attrs: { "aria-hidden": "true" } }, icon("chevronRight")),
  );
}

export function fileRow(file) {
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
        h("span", { class: "file-name", text: file.name }),
        h("span", { class: "file-kind-label", text: KIND_LABEL[file.kind] || KIND_LABEL.other }),
      ),
      h("span", { class: "file-chevron", attrs: { "aria-hidden": "true" } }, icon("chevronRight")),
    ),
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
      text: `${formatNumber(root.children.length)} koleksi · ${formatNumber(root.folderCount)} folder · ${formatNumber(root.fileCount)} fail`,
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
        ? folders.map(folderCard)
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
          h("div", { class: "file-list" }, rootFiles.map(fileRow)),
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
    ? `${formatNumber(folders.length)} koleksi · ${formatNumber(folder.folderCount)} folder · ${formatNumber(folder.fileCount)} fail`
    : `${formatNumber(folder.folderCount)} subfolder · ${formatNumber(folder.fileCount)} fail`;

  const children = [
    breadcrumb(index, folder),
    h(
      "header",
      { class: "folder-head" },
      h("h1", { text: isRoot ? "Semua Koleksi" : folder.name }),
      h("p", { class: "folder-meta", text: metaText }),
    ),
    folders.length > 0
      ? h(
          "section",
          { class: "folder-section", attrs: { "aria-labelledby": "subfolder-title" } },
          sectionHeading("Terokai", `Subfolder (${formatNumber(folders.length)})`, "subfolder-title"),
          h("div", { class: "folder-grid" }, folders.map(folderCard)),
        )
      : null,
    files.length > 0
      ? h(
          "section",
          { class: "folder-section", attrs: { "aria-labelledby": "fail-title" } },
          sectionHeading("Bahan bacaan", `Fail (${formatNumber(files.length)})`, "fail-title"),
          h("div", { class: "file-list" }, files.map(fileRow)),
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

function searchResultRow(doc) {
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
      h("span", { class: "search-result-name", text: doc.name }),
      h("span", { class: "search-result-path", text: doc.path }),
      metaText ? h("span", { class: "search-result-meta", text: metaText }) : null,
    ),
    h("span", { class: "search-result-badge", text: badge }),
    h("span", { class: "search-result-arrow", attrs: { "aria-hidden": "true" } }, icon("chevronRight")),
  );
}

function buildSearchResultNodes(hasCriteria, results) {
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
        h("div", { class: "search-list" }, results.folders.map(searchResultRow)),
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
        h("div", { class: "search-list" }, results.files.map(searchResultRow)),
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
    if (resultsEl) resultsEl.replaceChildren(...buildSearchResultNodes(hasCriteria, results));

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
    buildSearchResultNodes(hasCriteria, results),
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
