// Paparan halaman: utama, folder dan ralat. Semua data manifest masuk sebagai teks.

import {
  CALENDAR_COLORS,
  WEEKDAY_LABELS,
  formatFullDate,
  formatMonthLabel,
  formatTimeRange,
  monthCells,
  parseDateKey,
  todayKey as getTodayKey,
} from "./calendar.js";
import {
  COUNTDOWN_COLOR_OPTIONS,
  DEFAULT_COUNTDOWN_COLOR,
  countdownPalette,
  daysUntil,
  formatCountdownDate,
  normalizeHexColor,
} from "./countdown.js";
import {
  filterSoalan,
  groupSoalan,
  soalanSubjects,
} from "./soalan.js";
import {
  filterKelas,
  formatKelasDate,
  isPastKelas,
  kelasReminderUrl,
  kelasSubjects,
} from "./kelas.js";
import { fileHash, folderHash } from "./router.js";
import { isNewItem, isRecentTimestamp } from "./recency.js";
import { FILTER_FIELDS, SORT_OPTIONS, activeFilters, searchLibrary } from "./search.js";
import {
  getCalendarDateColors,
  getCalendarNotes,
  getCountdowns,
  getFavorites,
  getHistory,
  getKelasCache,
  getRecentSearches,
  getSoalanSeen,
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

// Tab Kongsi dalam halaman Kalendar: Kalendar | Countdown.
function workspaceTabs(active) {
  const tab = (name, label, iconName, href) => {
    const isActive = active === name;
    return h(
      "a",
      {
        class: ["workspace-tab", isActive ? "is-active" : ""],
        dataset: { workspaceTab: name },
        attrs: isActive ? { href, "aria-current": "page" } : { href },
      },
      icon(iconName),
      h("span", { text: label }),
    );
  };
  return h(
    "nav",
    { class: "workspace-tabs", attrs: { "aria-label": "Paparan kalendar dan countdown" } },
    tab("calendar", "Kalendar", "calendar", "#/kalendar"),
    tab("countdown", "Countdown", "clock", "#/countdown"),
  );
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

function folderCardSignature(folder, index) {
  return [
    folderHash(folder.id),
    folder.name,
    formatCount(folder.folderCount),
    formatCount(folder.fileCount),
    isNewItem(index, "folder", folder.id) ? "1" : "0",
  ].join("|");
}

export function folderCard(folder, index) {
  return h(
    "a",
    {
      class: "folder-card",
      dataset: { folderId: folder.id, renderSig: folderCardSignature(folder, index) },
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

function fileRowSignature(file, index) {
  const reads = typeof index?.getReads === "function" ? index.getReads(file.id) : 0;
  return [
    file.name,
    file.kind || "other",
    KIND_LABEL[file.kind] || KIND_LABEL.other,
    isNewItem(index, "file", file.id) ? "1" : "0",
    reads,
  ].join("|");
}

function fileMenuButtonLabel(button, text) {
  button.append(h("span", { class: "file-menu-text", text }));
  return button;
}

function fileMenu(file) {
  const favorite = fileMenuButtonLabel(
    favoriteButton("file", file.id, file.name),
    "Kegemaran",
  );
  const share = fileMenuButtonLabel(shareButton("file", file.id, file.name), "Kongsi");
  const copy = fileMenuButtonLabel(
    copyLinkButton("file", file.id, file.name),
    "Salin pautan",
  );
  return h(
    "details",
    { class: "file-menu" },
    h("summary", {
      class: "file-menu-btn",
      attrs: { "aria-label": `Menu fail ${file.name}`, title: "Menu fail" },
      text: "⋮",
    }),
    h("div", { class: "file-menu-list" }, favorite, share, copy),
  );
}

export function fileRow(file, index) {
  const downloadLabel = `Muat turun ${file.name}`;
  const doc = index?.docById?.get?.(file.id);
  const subMeta = [doc?.subject, doc?.category].filter(Boolean).join(" · ");
  return h(
    "div",
    {
      class: "file-row",
      dataset: { fileId: file.id, kind: file.kind || "other", renderSig: fileRowSignature(file, index) },
    },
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
        subMeta ? h("span", { class: "file-submeta", text: subMeta }) : null,
        h(
          "span",
          { class: "file-meta-line" },
          h("span", { class: "file-kind-label", text: KIND_LABEL[file.kind] || KIND_LABEL.other }),
          isNewItem(index, "file", file.id) ? newBadge() : null,
          readCountBadge(index, file.id),
        ),
      ),
      h("span", { class: "file-chevron", attrs: { "aria-hidden": "true" } }, icon("chevronRight")),
    ),
    h(
      "span",
      { class: "file-actions" },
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
      fileMenu(file),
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

// Kemas kini senarai berkunci di tempat: nod yang tidak berubah dikekalkan supaya
// fokus, kedudukan skrol dan pelayar tidak terjejas semasa muat semula latar.
function patchKeyedContainer(container, desired, keyOf) {
  const existing = new Map();
  for (const child of Array.from(container.children)) {
    const key = keyOf(child);
    if (key) existing.set(key, child);
  }
  const used = new Set();
  for (let i = 0; i < desired.length; i += 1) {
    const node = desired[i];
    const key = keyOf(node);
    const old = existing.get(key);
    const reuse = old && old.dataset.renderSig === node.dataset.renderSig ? old : null;
    const next = reuse || node;
    const at = container.children[i] || null;
    if (at !== next) container.insertBefore(next, at);
    if (old && old !== next && old.parentNode === container) old.remove();
    used.add(next);
  }
  for (const child of Array.from(container.children)) {
    if (!used.has(child)) child.remove();
  }
}

function sameText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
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

function heroNode(root) {
  return h(
    "section",
    { class: "hero hero-intro", attrs: { "aria-labelledby": "hero-title" } },
    h("h1", { text: "Jom ulang kaji!", attrs: { id: "hero-title" } }),
    h("p", {
      class: "hero-lead",
      text: "Kertas trial, nota dan latihan dalam satu tempat.",
    }),
    h("p", {
      class: "stats",
      attrs: { id: "statistik" },
      text: `${formatNumber(root.children.length)} koleksi · ${formatCount(root.folderCount)} folder · ${formatCount(root.fileCount)} fail`,
    }),
  );
}

function nearestCountdown(today) {
  const items = getCountdowns();
  if (items.length === 0) return null;
  const withDiff = items
    .map((item) => ({ item, diff: daysUntil(item.date, today) }))
    .filter((entry) => entry.diff !== null);
  if (withDiff.length === 0) return null;
  const upcoming = withDiff.filter((entry) => entry.diff >= 0).sort((a, b) => a.diff - b.diff);
  if (upcoming.length > 0) return upcoming[0];
  return withDiff.sort((a, b) => b.diff - a.diff)[0];
}

function nextKelas() {
  const cache = getKelasCache();
  const items = Array.isArray(cache?.items) ? cache.items : [];
  if (items.length === 0) return null;
  return (
    items
      .filter((item) => !isPastKelas(item))
      .sort((a, b) => {
        const dateCompare = String(a.dateKey || "").localeCompare(String(b.dateKey || ""));
        if (dateCompare !== 0) return dateCompare;
        return String(a.time || "").localeCompare(String(b.time || ""));
      })[0] || null
  );
}

function homeStrips() {
  const today = getTodayKey();
  const nodes = [];
  const countdown = nearestCountdown(today);
  if (countdown) {
    const { item, diff } = countdown;
    const dateText = formatCountdownDate(item.date) || item.date || "";
    nodes.push(
      h(
        "a",
        {
          class: "home-strip home-strip-countdown",
          href: "#/countdown",
          dataset: { homeStrip: "countdown" },
        },
        h("span", { class: "home-strip-label", text: "Countdown terdekat" }),
        h(
          "span",
          { class: "home-strip-countdown-main" },
          h("span", { class: "home-strip-value", text: `${item.emoji} ${item.title}` }),
          dateText
            ? h("span", { class: "home-strip-countdown-date", text: dateText })
            : null,
        ),
        h(
          "span",
          { class: "home-strip-days" },
          h("span", {
            class: "home-strip-days-number",
            text: diff === null ? "—" : String(Math.abs(diff)),
          }),
          h("span", {
            class: "home-strip-days-label",
            text: diff === null ? "Tarikh" : diff === 0 ? "Hari ini" : diff > 0 ? "hari lagi" : "hari lepas",
          }),
        ),
      ),
    );
  }
  const kelas = nextKelas();
  if (kelas) {
    const dateText = formatKelasDate(kelas) || kelas.date || "";
    const meta = [dateText, kelas.time].filter(Boolean).join(" · ");
    nodes.push(
      h(
        "a",
        { class: "home-strip", href: "#/kelas", dataset: { homeStrip: "kelas" } },
        h("span", { class: "home-strip-label", text: "Kelas seterusnya" }),
        h("span", { class: "home-strip-value", text: kelas.title }),
        h("span", { class: "home-strip-meta", text: meta }),
      ),
    );
  }
  if (nodes.length === 0) return null;
  return h("div", { class: "home-strips", attrs: { "aria-label": "Sorotan" } }, ...nodes);
}

function homeFoldersSection(folders, index) {
  return h(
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
}

function rootFilesSection(rootFiles, index) {
  return h(
    "section",
    {
      class: "collection-section",
      dataset: { rootFilesSection: "" },
      attrs: { "aria-labelledby": "fail-akar-title" },
    },
    h(
      "div",
      { class: "section-head" },
      h("p", { class: "eyebrow", text: "Terus di utama" }),
      h("h2", { text: "Fail", attrs: { id: "fail-akar-title" } }),
    ),
    h("div", { class: "file-list" }, rootFiles.map((file) => fileRow(file, index))),
  );
}

function patchGrid(container, folders, index) {
  if (folders.length === 0) {
    if (!container.querySelector(".muted") || container.children.length !== 1) {
      container.replaceChildren(h("p", { class: "muted", text: "Tiada koleksi buat masa ini." }));
    }
    return;
  }
  patchKeyedContainer(
    container,
    folders.map((folder) => folderCard(folder, index)),
    (node) => node.dataset.folderId || "",
  );
}

export function renderHome(el, index, { update = false } = {}) {
  const root = index.getFolder(index.rootId);
  if (!root) {
    renderNotFound(el, "Perpustakaan tidak dijumpai.");
    return;
  }

  const folders = childFolders(index, root);
  const rootFiles = childFiles(index, root);
  const existing = update ? el.querySelector("#home") : null;
  if (existing) {
    sameText(
      existing.querySelector("#statistik"),
      `${formatNumber(root.children.length)} koleksi · ${formatCount(root.folderCount)} folder · ${formatCount(root.fileCount)} fail`,
    );
    const grid = existing.querySelector("#koleksi-utama");
    if (grid) patchGrid(grid, folders, index);
    let filesSection = existing.querySelector("[data-root-files-section]");
    if (rootFiles.length > 0) {
      if (!filesSection) {
        filesSection = rootFilesSection(rootFiles, index);
        existing.append(filesSection);
      } else {
        patchKeyedContainer(
          filesSection.querySelector(".file-list"),
          rootFiles.map((file) => fileRow(file, index)),
          (node) => node.dataset.fileId || "",
        );
      }
    } else if (filesSection) {
      filesSection.remove();
    }
    setTitle("");
    return;
  }

  el.replaceChildren(
    h(
      "section",
      { class: "home", attrs: { id: "home" } },
      heroNode(root),
      homeStrips(),
      homeFoldersSection(folders, index),
      rootFiles.length > 0 ? rootFilesSection(rootFiles, index) : null,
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
    {
      class: "breadcrumb",
      dataset: { breadcrumbSig: JSON.stringify(path.map((item) => [item.id, item.name])) },
      attrs: { "aria-label": "Breadcrumb" },
    },
    h("ol", null, items),
  );
}

function folderMetaText(index, folder, isRoot, folderCount) {
  return isRoot
    ? `${formatNumber(folderCount)} koleksi · ${formatCount(folder.folderCount)} folder · ${formatCount(folder.fileCount)} fail`
    : `${formatCount(folder.folderCount)} subfolder · ${formatCount(folder.fileCount)} fail`;
}

function folderHeader(index, folder, isRoot, folderCount) {
  return h(
    "header",
    { class: "folder-head" },
    h(
      "div",
      { class: "folder-head-title" },
      h("h1", { text: isRoot ? "Semua Koleksi" : folder.name }),
      !isRoot && isNewItem(index, "folder", folder.id) ? newBadge() : null,
    ),
    h("p", { class: "folder-meta", text: folderMetaText(index, folder, isRoot, folderCount) }),
    !isRoot
      ? h(
          "div",
          { class: "folder-actions" },
          favoriteButton("folder", folder.id, folder.name),
          shareButton("folder", folder.id, folder.name),
          copyLinkButton("folder", folder.id, folder.name),
        )
      : null,
  );
}

function updateFolderHeader(header, index, folder, isRoot, folderCount) {
  const title = header.querySelector(".folder-head-title");
  if (title) {
    const h1 = title.querySelector("h1");
    sameText(h1, isRoot ? "Semua Koleksi" : folder.name);
    const badge = title.querySelector("[data-new-badge]");
    const wantNew = !isRoot && isNewItem(index, "folder", folder.id);
    if (wantNew && !badge) title.append(newBadge());
    else if (!wantNew && badge) badge.remove();
  }
  sameText(header.querySelector(".folder-meta"), folderMetaText(index, folder, isRoot, folderCount));
}

function folderListNodes(kind, nodes, index) {
  return nodes.map((item) => (kind === "folders" ? folderCard(item, index) : fileRow(item, index)));
}

function ensureFolderSection(view, kind, titleText, headingId, eyebrow, nodes, index) {
  let section = view.querySelector(`[data-folder-section="${kind}"]`);
  if (nodes.length === 0) {
    if (section) section.remove();
    return null;
  }
  if (!section) {
    section = h(
      "section",
      {
        class: "folder-section",
        dataset: { folderSection: kind },
        attrs: { "aria-labelledby": headingId },
      },
      sectionHeading(eyebrow, titleText, headingId),
      h("div", { class: kind === "folders" ? "folder-grid" : "file-list" }),
    );
    view.append(section);
  }
  sameText(section.querySelector("h2"), titleText);
  const list = section.querySelector(kind === "folders" ? ".folder-grid" : ".file-list");
  if (list) {
    patchKeyedContainer(
      list,
      folderListNodes(kind, nodes, index),
      (node) => (kind === "folders" ? node.dataset.folderId : node.dataset.fileId) || "",
    );
  }
  return section;
}

function folderContents(index, folder) {
  return {
    folders: childFolders(index, folder),
    files: childFiles(index, folder),
  };
}

export function renderFolder(el, index, folderId, { update = false } = {}) {
  const folder = index.getFolder(folderId);
  if (!folder) return false;

  const isRoot = folder.id === index.rootId;
  const { folders, files } = folderContents(index, folder);
  const currentView = update ? el.querySelector("#folder-view") : null;
  const existing =
    currentView && currentView.dataset.folderViewId === folderId ? currentView : null;
  if (existing) {
    const freshBreadcrumb = breadcrumb(index, folder);
    const oldBreadcrumb = existing.querySelector("nav.breadcrumb");
    if (
      oldBreadcrumb &&
      oldBreadcrumb.dataset.breadcrumbSig === freshBreadcrumb.dataset.breadcrumbSig
    ) {
      // Kekalkan breadcrumb yang sama.
    } else if (oldBreadcrumb) {
      oldBreadcrumb.replaceWith(freshBreadcrumb);
    } else {
      existing.prepend(freshBreadcrumb);
    }

    let header = existing.querySelector(".folder-head");
    if (!header) {
      header = folderHeader(index, folder, isRoot, folders.length);
      existing.append(header);
    } else {
      updateFolderHeader(header, index, folder, isRoot, folders.length);
    }

    const foldersSection = ensureFolderSection(
      existing,
      "folders",
      `Subfolder (${formatNumber(folders.length)})`,
      "subfolder-title",
      "Terokai",
      folders,
      index,
    );
    const filesSection = ensureFolderSection(
      existing,
      "files",
      `Fail (${formatNumber(files.length)})`,
      "fail-title",
      "Bahan bacaan",
      files,
      index,
    );

    let empty = existing.querySelector("[data-empty]");
    if (folders.length === 0 && files.length === 0) {
      if (!empty) {
        empty = h(
          "div",
          { class: "empty-state", dataset: { empty: "" } },
          h("span", { class: "empty-icon", attrs: { "aria-hidden": "true" } }, icon("folder")),
          h("p", { text: "Folder ini kosong atau failnya belum dikongsi secara awam." }),
        );
        existing.append(empty);
      }
    } else if (empty) {
      empty.remove();
    }

    const ordered = [
      existing.querySelector("nav.breadcrumb"),
      existing.querySelector(".folder-head"),
      foldersSection,
      filesSection,
      existing.querySelector("[data-empty]"),
    ].filter(Boolean);
    for (let i = 0; i < ordered.length; i += 1) {
      if (existing.children[i] !== ordered[i]) {
        existing.insertBefore(ordered[i], existing.children[i] || null);
      }
    }
    setTitle(isRoot ? "Semua Koleksi" : folder.name);
    return true;
  }

  const children = [
    breadcrumb(index, folder),
    folderHeader(index, folder, isRoot, folders.length),
    folders.length > 0
      ? h(
          "section",
          {
            class: "folder-section",
            dataset: { folderSection: "folders" },
            attrs: { "aria-labelledby": "subfolder-title" },
          },
          sectionHeading("Terokai", `Subfolder (${formatNumber(folders.length)})`, "subfolder-title"),
          h("div", { class: "folder-grid" }, folders.map((folder) => folderCard(folder, index))),
        )
      : null,
    files.length > 0
      ? h(
          "section",
          {
            class: "folder-section",
            dataset: { folderSection: "files" },
            attrs: { "aria-labelledby": "fail-title" },
          },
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

  el.replaceChildren(
    h(
      "section",
      {
        class: "folder-view",
        dataset: { folderViewId: folderId },
        attrs: { id: "folder-view" },
      },
      children,
    ),
  );
  setTitle(isRoot ? "Semua Koleksi" : folder.name);
  return true;
}

function metadataSummary(doc) {
  return [doc.subject, doc.state, doc.year, doc.material, doc.category].filter(Boolean).join(" · ");
}

function searchResultSignature(doc, index) {
  return JSON.stringify([
    doc.type,
    doc.id,
    doc.name,
    doc.path,
    metadataSummary(doc),
    isNewItem(index, doc.type, doc.id) ? 1 : 0,
    doc.type === "file" && typeof index?.getReads === "function" ? index.getReads(doc.id) : 0,
  ]);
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
  const subMeta = [doc.subject, doc.category].filter(Boolean).join(" · ");
  const metaText = metadataSummary(doc);
  return h(
    "a",
    {
      class: "search-result",
      dataset: isFolder
        ? {
            type: "folder",
            folderId: doc.id,
            resultKey: `folder:${doc.id}`,
            renderSig: searchResultSignature(doc, index),
            ...metadataDataset,
          }
        : {
            type: "file",
            fileId: doc.id,
            kind: doc.kind || "other",
            openFile: doc.id,
            resultKey: `file:${doc.id}`,
            renderSig: searchResultSignature(doc, index),
            ...metadataDataset,
          },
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
      isFolder
        ? (metaText ? h("span", { class: "search-result-meta", text: metaText }) : null)
        : (subMeta ? h("span", { class: "search-result-meta", text: subMeta }) : null),
      isFolder ? h("span", { class: "search-result-path", text: doc.path }) : null,
      h(
        "span",
        { class: "search-result-bottom" },
        h("span", { class: "search-result-badge", text: badge }),
        isNewItem(index, doc.type, doc.id) ? newBadge() : null,
        isFolder ? null : readCountBadge(index, doc.id),
      ),
    ),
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
        {
          class: "search-group",
          dataset: { searchGroup: "folder" },
          attrs: { "aria-labelledby": "search-folder-title" },
        },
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
        {
          class: "search-group",
          dataset: { searchGroup: "file" },
          attrs: { "aria-labelledby": "search-file-title" },
        },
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

function patchSearchResults(resultsEl, hasCriteria, results, index) {
  if (!hasCriteria || results.totalFolders + results.totalFiles === 0) {
    const nodes = buildSearchResultNodes(hasCriteria, results, index);
    const current = resultsEl.firstElementChild;
    if (resultsEl.children.length === 1 && current) {
      const sig = hasCriteria ? "empty" : "initial";
      if (current.dataset.searchState === sig) return;
    }
    const node = nodes[0];
    if (node) node.dataset.searchState = hasCriteria ? "empty" : "initial";
    resultsEl.replaceChildren(...nodes);
    return;
  }

  const previousState = resultsEl.querySelector("[data-search-state]");
  if (previousState) resultsEl.replaceChildren();
  const groups = [
    {
      kind: "folder",
      docs: results.folders,
      title: `Folder (${formatNumber(results.totalFolders)})`,
      headingId: "search-folder-title",
    },
    {
      kind: "file",
      docs: results.files,
      title: `Fail (${formatNumber(results.totalFiles)})`,
      headingId: "search-file-title",
    },
  ];
  for (const group of groups) {
    let section = resultsEl.querySelector(`[data-search-group="${group.kind}"]`);
    if (group.docs.length === 0) {
      if (section) section.remove();
      continue;
    }
    if (!section) {
      section = h(
        "section",
        {
          class: "search-group",
          dataset: { searchGroup: group.kind },
          attrs: { "aria-labelledby": group.headingId },
        },
        h("h2", { class: "search-group-title", attrs: { id: group.headingId } }),
        h("div", { class: "search-list" }),
      );
      resultsEl.append(section);
    }
    sameText(section.querySelector(".search-group-title"), group.title);
    patchKeyedContainer(
      section.querySelector(".search-list"),
      group.docs.map((doc) => searchResultRow(doc, index)),
      (node) => node.dataset.resultKey || "",
    );
  }
  const folderGroup = resultsEl.querySelector('[data-search-group="folder"]');
  const fileGroup = resultsEl.querySelector('[data-search-group="file"]');
  if (folderGroup && fileGroup && folderGroup.nextElementSibling !== fileGroup) {
    resultsEl.insertBefore(folderGroup, fileGroup);
  }
}


function buildSearchSuggestions(index) {
  const recent = getRecentSearches().slice(0, 4);
  const seen = new Set();
  const subjects = [];
  for (const doc of index.searchDocs || []) {
    if (doc.type === "file" && doc.subject && !seen.has(doc.subject)) {
      seen.add(doc.subject);
      subjects.push(doc.subject);
    }
  }
  subjects.length = Math.min(subjects.length, 6);
  return h(
    "div",
    { class: "search-suggestions" },
    recent.length
      ? h(
          "div",
          { class: "search-suggestion-group" },
          h("span", { class: "search-suggestion-title", text: "Carian terkini" }),
          recent.map((query) =>
            h(
              "span",
              { class: "recent-chip" },
              h("button", {
                class: "filter-chip",
                dataset: { searchSuggestion: query },
                text: query,
                attrs: { type: "button" },
              }),
              h("button", {
                class: "recent-delete",
                dataset: { recentDelete: query },
                text: "×",
                attrs: { type: "button", "aria-label": `Padam carian ${query}` },
              }),
            ),
          ),
        )
      : null,
    subjects.length
      ? h(
          "div",
          { class: "search-suggestion-group" },
          h("span", { class: "search-suggestion-title", text: "Cadangan subjek" }),
          subjects.map((subject) =>
            h("button", {
              class: "filter-chip",
              dataset: { subjectSuggestion: subject },
              text: subject,
              attrs: { type: "button" },
            }),
          ),
        )
      : null,
  );
}

function buildSearchFilterSheet(index, filters, sort, resultCount) {
  const backdrop = h(
    "div",
    { class: "search-filter-sheet-backdrop", attrs: { "aria-hidden": "true" } },
  );
  const panel = h(
    "section",
    {
      class: "search-filter-sheet",
      attrs: {
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "search-filter-sheet-title",
      },
    },
  );
  const head = h(
    "div",
    { class: "search-filter-sheet-head" },
    h("h2", { text: "Penapis", attrs: { id: "search-filter-sheet-title" } }),
  );
  const body = h("div", { class: "search-filter-sheet-body" });
  for (const field of FILTER_FIELDS) {
    body.append(filterSelect(field, index.facets, filters[field] || ""));
  }
  const sortSelect = h(
    "select",
    { class: "filter-select", dataset: { sort: "" }, attrs: { id: "search-filter-sort" } },
    ...SORT_OPTIONS.map((value) => h("option", { text: SORT_LABELS[value], attrs: { value } })),
  );
  sortSelect.value = sort;
  body.append(
    h(
      "label",
      { class: "filter-field", attrs: { for: "search-filter-sort" } },
      h("span", { class: "filter-label", text: "Susun" }),
      sortSelect,
    ),
  );
  const actions = h(
    "div",
    { class: "search-filter-sheet-actions" },
    h(
      "button",
      {
        class: "btn btn-secondary",
        text: "Set semula",
        attrs: { type: "button", "data-filter-reset": "" },
      },
    ),
    h(
      "button",
      {
        class: "btn btn-secondary",
        text: `Tunjuk ${resultCount} hasil`,
        attrs: { type: "button", "data-filter-show": "" },
      },
    ),
  );
  panel.append(head, body, actions);
  return [backdrop, panel];
}

export function renderSearch(
  el,
  index,
  { query = "", kind = "all", filters = {}, sort = "relevance", limit = 40, update = false, filtersOpen = false } = {},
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
    if (resultsEl) patchSearchResults(resultsEl, hasCriteria, results, index);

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
    h("input", {
      attrs: {
        id: "search-page-input",
        name: "q",
        type: "search",
        "aria-label": "Cari fail",
        placeholder: "Cari subjek, tahun, negeri atau nama fail",
        autocomplete: "off",
        enterkeyhint: "search",
        value: q,
      },
    }),
    h("button", { class: "search-clear", text: "✕", attrs: { id: "search-clear", type: "button", "aria-label": "Kosongkan" } }),
  );

  const activeFilterCount = Object.keys(selectedFilters).length;
  const filtersButton = h(
    "button",
    {
      class: "filter-chip",
      dataset: { searchFilters: "" },
      text: `Penapis (${activeFilterCount})`,
      attrs: {
        type: "button",
        "aria-expanded": filtersOpen ? "true" : "false",
        "aria-controls": "search-filter-sheet-root",
      },
    },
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
    filtersButton,
  );

  const summary = h(
    "p",
    { class: "search-summary", text: summaryText, attrs: { id: "search-summary", "aria-live": "polite" } },
  );
  const resultsEl = h(
    "div",
    { class: "search-results", attrs: { id: "search-results" } },
    buildSearchResultNodes(hasCriteria, results, index),
  );
  const children = [
    form,
    kindFilters,
    summary,
  ];
  if (!hasCriteria) {
    children.push(buildSearchSuggestions(index));
  }
  children.push(resultsEl);

  if (hasCriteria && hasMore) {
    children.push(
      h("div", { class: "search-more-wrap" }, h("button", {
        class: "btn btn-secondary",
        text: "Tunjuk lebih banyak",
        attrs: { id: "search-more", type: "button" },
      })),
    );
  }

  if (filtersOpen) {
    children.push(
      ...buildSearchFilterSheet(index, selectedFilters, activeSort, results.totalFolders + results.totalFiles),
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
    cell.outside ? "is-outside" : "",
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
      "details",
      { class: "calendar-event-menu" },
      h("summary", {
        class: "calendar-event-menu-btn",
        attrs: { "aria-label": `Menu acara ${note.title}`, title: "Menu acara" },
        text: "⋮",
      }),
      h(
        "div",
        { class: "calendar-event-menu-list" },
        h("button", {
          class: "calendar-event-toggle",
          dataset: { noteToggle: note.id },
          text: note.done ? "Tanda belum siap" : "Tanda siap",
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
    h("h2", {
      class: "calendar-month-label",
      text: formatMonthLabel(year, month),
      attrs: { id: "calendar-month-label" },
    }),
    h(
      "div",
      { class: "calendar-toolbar-actions" },
      h("button", {
        class: "calendar-nav-btn",
        dataset: { calendarPrev: "" },
        text: "‹",
        attrs: { type: "button", "aria-label": "Bulan sebelumnya", title: "Bulan sebelumnya" },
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
    ),
  );

  const addButton = h("button", {
    class: "calendar-add-btn calendar-fab",
    dataset: { calendarAdd: "" },
    text: "+",
    attrs: { type: "button", "aria-label": "Tambah acara", title: "Tambah acara" },
  });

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

  const selectedDateObj = parseDateKey(selectedDate);
  const selectedDayNumber = selectedDateObj ? String(selectedDateObj.getDate()) : "";
  let selectedDayName = formatFullDate(selectedDate);
  if (selectedDateObj) {
    try {
      selectedDayName = new Intl.DateTimeFormat("ms-MY", { weekday: "long" }).format(selectedDateObj);
    } catch (error) {
      selectedDayName = formatFullDate(selectedDate);
    }
  }
  const selectedCountText = `${selectedNotes.length} acara`;

  const dayPanel = h(
    "section",
    {
      class: "calendar-day-panel",
      attrs: { id: "calendar-day-panel", "aria-labelledby": "calendar-day-title" },
    },
    h(
      "header",
      { class: "calendar-day-head" },
      h(
        "div",
        { class: "calendar-day-heading" },
        h("p", { class: "eyebrow", text: "HARI INI" }),
        h(
          "div",
          { class: "calendar-day-summary" },
          h("span", { class: "calendar-day-big", attrs: { "aria-hidden": "true" }, text: selectedDayNumber }),
          h(
            "div",
            { class: "calendar-day-info" },
            h("h2", {
              text: selectedDayName,
              attrs: { id: "calendar-day-title", "aria-label": formatFullDate(selectedDate) },
            }),
            h("p", { class: "calendar-day-count", text: selectedCountText }),
          ),
        ),
      ),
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
    workspaceTabs("calendar"),
    calendarCard,
    dayPanel,
    addButton,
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

// ---------- Countdown SPM ----------

function countdownSortValue(item, today) {
  const diff = daysUntil(item.date, today);
  return diff === null ? Number.MAX_SAFE_INTEGER : diff;
}

function countdownCard(item, today) {
  const diff = daysUntil(item.date, today);
  const past = diff !== null && diff < 0;
  const todayEvent = diff === 0;
  const number = diff === null ? "—" : String(Math.abs(diff));
  const label = diff === null ? "Tarikh" : diff > 0 ? "hari lagi" : todayEvent ? "Hari ini" : "hari lepas";
  const title = `Edit countdown ${item.title}`;
  const palette = countdownPalette(item.color);
  return h(
    "article",
    {
      class: ["countdown-card", past ? "is-past" : "", todayEvent ? "is-today" : ""],
      dataset: { countdownId: item.id },
      attrs: {
        style: [
          `--countdown-color: ${item.color}`,
          `--countdown-bg: ${palette.background}`,
          `--countdown-ink: ${palette.ink}`,
          `--countdown-block-bg: ${palette.blockBackground}`,
          `--countdown-block-ink: ${palette.blockInk}`,
        ].join("; "),
      },
    },
    h(
      "button",
      {
        class: "countdown-card-main",
        dataset: { countdownEdit: item.id },
        attrs: { type: "button", "aria-label": title, title },
      },
      h("span", { class: "countdown-emoji", attrs: { "aria-hidden": "true" }, text: item.emoji }),
      h(
        "span",
        { class: "countdown-card-text" },
        h("span", { class: "countdown-title", text: item.title }),
        h("span", { class: "countdown-date", text: formatCountdownDate(item.date) || item.date }),
      ),
    ),
    h("button", {
      class: "countdown-icon-btn countdown-delete",
      dataset: { countdownDelete: item.id },
      attrs: { type: "button", "aria-label": `Padam countdown ${item.title}`, title: "Padam" },
    }, icon("trash")),
    h("div", { class: "countdown-days" },
      h("span", { class: "countdown-days-number", text: number }),
      h("span", { class: "countdown-days-label", text: label }),
    ),
  );
}

function countdownColorField(activeColor) {
  const color = normalizeHexColor(activeColor) || DEFAULT_COUNTDOWN_COLOR;
  return h(
    "div",
    { class: "countdown-color-field" },
    h("span", { class: "calendar-field-label", text: "Warna kad" }),
    h(
      "div",
      { class: "countdown-swatches", attrs: { role: "group", "aria-label": "Pilihan warna kad" } },
      ...COUNTDOWN_COLOR_OPTIONS.map((option) =>
        h("button", {
          class: ["countdown-swatch", option.hex === color ? "is-active" : ""],
          dataset: { countdownColor: option.hex },
          attrs: {
            type: "button",
            style: `--swatch: ${option.hex}`,
            "aria-pressed": option.hex === color ? "true" : "false",
            "aria-label": `Warna ${option.name}`,
            title: option.name,
          },
        }),
      ),
    ),
    h(
      "div",
      { class: "countdown-color-custom" },
      h("input", {
        attrs: {
          id: "countdown-color-picker",
          type: "color",
          value: color.toLowerCase(),
          "aria-label": "Pemilih warna",
        },
      }),
      h("label", { class: "countdown-hex-label", attrs: { for: "countdown-color-hex" }, text: "Kod hex" }),
      h("input", {
        class: "countdown-hex-input",
        attrs: {
          id: "countdown-color-hex",
          type: "text",
          value: color,
          maxlength: "7",
          spellcheck: "false",
          autocomplete: "off",
          inputmode: "text",
          placeholder: "#2563EB",
          "aria-label": "Kod warna hex",
        },
      }),
      h("input", {
        attrs: { id: "countdown-color", name: "color", type: "hidden", value: color },
      }),
    ),
  );
}

export function renderCountdown(el, countdownState = {}) {
  const today = getTodayKey();
  const items = getCountdowns().sort((a, b) => {
    const aValue = countdownSortValue(a, today);
    const bValue = countdownSortValue(b, today);
    if ((aValue < 0) !== (bValue < 0)) return aValue < 0 ? 1 : -1;
    if (aValue !== bValue) return aValue - bValue;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
  const editingId = countdownState?.editingId || null;
  const editingItem = editingId ? items.find((item) => item.id === editingId) || null : null;
  const showForm = Boolean(countdownState?.adding || editingItem);
  const activeColor = normalizeHexColor(countdownState?.draftColor) ||
    editingItem?.color ||
    DEFAULT_COUNTDOWN_COLOR;

  const view = h(
    "section",
    { class: "countdown-view personal-view", attrs: { id: "countdown-view" } },
    h(
      "header",
      { class: "page-head countdown-head" },
      h("div", null,
        h("p", { class: "eyebrow", text: "Fokus SPM" }),
        h("h1", { text: "Countdown" }),
      ),
      h("button", {
        class: "btn btn-primary countdown-add-btn",
        dataset: { countdownAdd: "" },
        attrs: { type: "button", "aria-label": "Tambah countdown", title: "Tambah countdown" },
      }, icon("plus"), h("span", { class: "sr-only", text: "Tambah countdown" })),
    ),
    workspaceTabs("countdown"),
    items.length > 0
      ? h("div", { class: "countdown-grid", attrs: { id: "countdown-list" } }, ...items.map((item) => countdownCard(item, today)))
      : emptyStateNode("Belum ada countdown. Tekan “Tambah countdown” untuk mula.", "clock"),
  );

  if (!showForm) {
    el.replaceChildren(view);
    setTitle("Countdown");
    return;
  }

  const form = h(
    "form",
    {
      class: "calendar-event-form calendar-sheet-form countdown-form",
      dataset: { countdownForm: "" },
      attrs: { id: "countdown-form" },
    },
    h(
      "header",
      { class: "calendar-sheet-head" },
      h("h3", {
        text: editingItem ? "Edit countdown" : "Tambah countdown",
        attrs: { id: "countdown-form-title" },
      }),
      h("button", {
        class: "calendar-sheet-close",
        dataset: { countdownCancel: "" },
        text: "×",
        attrs: { type: "button", "aria-label": "Tutup borang", title: "Tutup" },
      }),
    ),
    h(
      "div",
      { class: "calendar-sheet-body" },
      h("label", { class: "calendar-field" },
        h("span", { class: "calendar-field-label", text: "Tajuk" }),
        h("input", {
          attrs: {
            id: "countdown-title",
            name: "title",
            type: "text",
            required: "",
            maxlength: "90",
            placeholder: "Contoh: Biologi Kertas 1",
            autocomplete: "off",
            value: editingItem ? editingItem.title : "",
          },
        }),
      ),
      h("div", { class: "countdown-form-row" },
        h("label", { class: "calendar-field" },
          h("span", { class: "calendar-field-label", text: "Tarikh" }),
          h("input", {
            attrs: {
              id: "countdown-date",
              name: "date",
              type: "date",
              required: "",
              value: editingItem ? editingItem.date : "",
            },
          }),
        ),
        h("label", { class: "calendar-field countdown-emoji-field" },
          h("span", { class: "calendar-field-label", text: "Emoji" }),
          h("input", {
            attrs: {
              id: "countdown-emoji",
              name: "emoji",
              type: "text",
              maxlength: "12",
              placeholder: "📌",
              autocomplete: "off",
              value: editingItem ? editingItem.emoji : "📌",
            },
          }),
        ),
      ),
      countdownColorField(activeColor),
    ),
    h(
      "div",
      { class: "calendar-form-actions" },
      h("button", {
        class: "btn btn-primary",
        text: editingItem ? "Simpan" : "Tambah",
        attrs: { type: "submit" },
      }),
      h("button", {
        class: "btn btn-secondary",
        dataset: { countdownCancel: "" },
        text: "Batal",
        attrs: { type: "button" },
      }),
    ),
  );
  const sheet = h(
    "section",
    {
      class: "calendar-sheet countdown-sheet",
      attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "countdown-form-title" },
    },
    form,
  );
  el.replaceChildren(
    view,
    h("div", { class: "calendar-sheet-backdrop", dataset: { countdownCancel: "" }, attrs: { "aria-hidden": "true" } }),
    sheet,
  );
  setTitle("Countdown");
}

// ---------- Kelas Percuma ----------

function kelasPoster(item) {
  return h(
    "div",
    { class: "kelas-poster", attrs: { "aria-hidden": "true" } },
    h("span", { class: "kelas-poster-fallback" }, icon("book"), h("span", { text: item.subject || "Kelas" })),
    item.posterUrl
      ? h("img", {
          attrs: {
            src: item.posterUrl,
            alt: "",
            loading: "lazy",
            decoding: "async",
            referrerpolicy: "no-referrer",
          },
          on: {
            error: (event) => {
              const image = event.currentTarget;
              if (image && image.parentNode) image.remove();
            },
          },
        })
      : null,
  );
}

function kelasMetaRow(iconName, label, value) {
  if (!value) return null;
  return h(
    "div",
    { class: "kelas-meta-row" },
    h("span", { class: "kelas-meta-icon", attrs: { "aria-hidden": "true" } }, icon(iconName)),
    h("span", { class: "kelas-meta-label", text: label }),
    h("span", { class: "kelas-meta-value", text: value }),
  );
}

function kelasInfo(item) {
  const info = String(item.info || "").trim();
  if (!info) return null;
  return h(
    "div",
    { class: "kelas-info", dataset: { kelasInfo: item.id } },
    h("p", { class: "kelas-info-text", text: info }),
    h("button", {
      class: "kelas-info-toggle",
      dataset: { kelasInfoToggle: item.id },
      attrs: { type: "button", "aria-expanded": "false" },
      text: "Baca lagi",
    }),
  );
}

function kelasCard(item) {
  const dateText = formatKelasDate(item);
  const timeText = item.time && dateText ? `${dateText} · ${item.time}` : dateText || item.time;
  const reminderUrl = kelasReminderUrl(item);
  return h(
    "article",
    { class: "kelas-card", dataset: { kelasId: item.id } },
    kelasPoster(item),
    h(
      "div",
      { class: "kelas-body" },
      h("div", { class: "kelas-tags" },
        h("span", { class: "kelas-subject", text: item.subject || "Lain-lain" }),
        item.platform ? h("span", { class: "kelas-platform", text: item.platform }) : null,
      ),
      h("h2", { class: "kelas-title", text: item.title }),
      h(
        "div",
        { class: "kelas-meta" },
        kelasMetaRow("clock", "Tarikh", timeText),
        kelasMetaRow("users", "Penganjur", item.organizer),
      ),
      kelasInfo(item),
      h(
        "div",
        { class: "kelas-actions" },
        item.joinUrl
          ? h("a", {
              class: "btn btn-primary kelas-action",
              dataset: { kelasJoin: item.id },
              attrs: { href: item.joinUrl, target: "_blank", rel: "noopener noreferrer" },
            }, h("span", { text: "Sertai" }))
          : h("span", { class: "btn btn-secondary kelas-action is-disabled", text: "Tiada pautan" }),
        h("button", {
          class: "btn btn-secondary kelas-action",
          dataset: { kelasShare: item.id },
          attrs: { type: "button", "aria-label": `Kongsi kelas ${item.title}` },
        }, icon("share"), h("span", { text: "Kongsi" })),
        reminderUrl
          ? h("a", {
              class: "btn btn-secondary kelas-action",
              dataset: { kelasRemind: item.id },
              attrs: {
                href: reminderUrl,
                target: "_blank",
                rel: "noopener noreferrer",
                "aria-label": `Ingatkan saya untuk ${item.title}`,
              },
            }, icon("calendar"), h("span", { text: "Ingatkan saya" }))
          : null,
      ),
    ),
  );
}

export function renderKelas(el, kelasState = {}) {
  const items = Array.isArray(kelasState.items) ? kelasState.items : null;
  const subject = kelasState.subject || "";
  const hidePast = kelasState.hidePast !== false;
  const loading = Boolean(kelasState.loading);
  const error = Boolean(kelasState.error);
  const today = getTodayKey();
  const subjects = items ? kelasSubjects(items) : [];
  const visible = items
    ? filterKelas(items, { subject, hidePast, today })
    : [];

  const filterButtons = [
    h("button", {
      class: ["kelas-filter", subject === "" ? "is-active" : ""],
      dataset: { kelasSubject: "" },
      text: "Semua",
      attrs: { type: "button", "aria-pressed": subject === "" ? "true" : "false" },
    }),
    ...subjects.map((name) =>
      h("button", {
        class: ["kelas-filter", subject === name ? "is-active" : ""],
        dataset: { kelasSubject: name },
        text: name,
        attrs: { type: "button", "aria-pressed": subject === name ? "true" : "false" },
      }),
    ),
  ];

  let content = null;
  if (!items && loading) {
    content = h("p", { class: "kelas-status", dataset: { kelasLoading: "" }, attrs: { role: "status" }, text: "Memuatkan kelas…" });
  } else if (!items && error) {
    content = h(
      "div",
      { class: "empty-state", dataset: { kelasError: "" }, attrs: { role: "alert" } },
      h("p", { text: "Senarai kelas tidak dapat dimuatkan. Semak sambungan internet dan cuba lagi." }),
      h("button", { class: "btn btn-primary", dataset: { kelasRetry: "" }, text: "Cuba lagi", attrs: { type: "button" } }),
    );
  } else if (items && visible.length === 0) {
    content = emptyStateNode(
      items.length === 0
        ? "Belum ada kelas percuma buat masa ini. Semak semula nanti."
        : "Tiada kelas sepadan dengan tapisan ini.",
      "calendar",
    );
  } else if (items) {
    content = h("div", { class: "kelas-grid", attrs: { id: "kelas-list" } }, ...visible.map(kelasCard));
  }

  const view = h(
    "section",
    { class: "kelas-view", attrs: { id: "kelas-view" } },
    h(
      "header",
      { class: "page-head" },
      h("p", { class: "eyebrow", text: "Belajar tanpa bayaran" }),
      h("h1", { text: "Kelas Percuma" }),
      h("p", {
        class: "personal-lead",
        text: "Bengkel, seminar dan kelas dalam talian untuk pelajar SPM. Pilih subjek dan sertai terus.",
      }),
    ),
    h(
      "div",
      { class: "kelas-toolbar" },
      h(
        "div",
        { class: "kelas-filters", attrs: { role: "group", "aria-label": "Tapis mengikut subjek" } },
        ...filterButtons,
      ),
      h(
        "label",
        { class: "kelas-toggle" },
        h("input", {
          attrs: {
            id: "kelas-hide-past",
            type: "checkbox",
            ...(hidePast ? { checked: "" } : {}),
          },
        }),
        h("span", { text: "Sembunyikan kelas lepas" }),
      ),
    ),
    items
      ? h("p", {
          class: "kelas-count",
          dataset: { kelasCount: "" },
          attrs: { role: "status" },
          text: `${visible.length} kelas dipaparkan${items.length !== visible.length ? ` daripada ${items.length}` : ""}`,
        })
      : null,
    loading && items
      ? h("p", { class: "kelas-updating", attrs: { role: "status" }, text: "Mengemas kini senarai kelas…" })
      : null,
    error && items
      ? h("p", { class: "kelas-warning", attrs: { role: "status" }, text: "Tidak dapat mengemas kini sekarang. Memaparkan senarai tersimpan." })
      : null,
    content,
  );

  const scrollY = window.scrollY;
  el.replaceChildren(view);
  if (kelasState.update) window.scrollTo(0, scrollY);
  setTitle("Kelas Percuma");
}


// ---------- Soalan ----------

function soalanCard(item, seenMap) {
  const isNew = isRecentTimestamp(seenMap?.[item.id]);
  const subject = item.subject || "Lain-lain";
  return h(
    "article",
    { class: "soalan-item", dataset: { soalanId: item.id } },
    h(
      "div",
      { class: "soalan-item-main" },
      h(
        "div",
        { class: "soalan-item-tags" },
        h("span", { class: "soalan-subject", text: subject }),
        isNew ? newBadge() : null,
      ),
      h("h3", { class: "soalan-title", text: item.title }),
    ),
    h(
      "div",
      { class: "soalan-actions" },
      h(
        "a",
        {
          class: "btn btn-primary soalan-action",
          dataset: { soalanAnswer: item.id },
          attrs: {
            href: item.url,
            target: "_blank",
            rel: "noopener noreferrer",
            "aria-label": `Jawab ${item.title}`,
          },
        },
        h("span", { text: "Jawab" }),
      ),
      h(
        "button",
        {
          class: "btn btn-secondary soalan-action",
          dataset: { soalanShare: item.id },
          attrs: { type: "button", "aria-label": `Kongsi soalan ${item.title}` },
        },
        icon("share"),
        h("span", { text: "Kongsi" }),
      ),
    ),
  );
}

function soalanGroupCard(group, { open, seenMap }) {
  const count = group.items.length;
  const openAttr = open ? { "aria-expanded": "true" } : { "aria-expanded": "false" };
  return h(
    "section",
    {
      class: ["soalan-group", open ? "is-open" : ""],
      dataset: { soalanGroup: group.big },
    },
    h(
      "button",
      {
        class: "soalan-group-head",
        dataset: { soalanGroupToggle: group.big },
        attrs: { type: "button", ...openAttr },
      },
      h("span", { class: "soalan-group-title", text: group.big }),
      h("span", { class: "soalan-group-count", text: `${count} soalan` }),
      h("span", { class: "soalan-group-chevron", attrs: { "aria-hidden": "true" } }, icon("chevronRight")),
    ),
    open
      ? h("div", { class: "soalan-list" }, ...group.items.map((item) => soalanCard(item, seenMap)))
      : null,
  );
}

export function renderSoalan(el, soalanState = {}) {
  const items = Array.isArray(soalanState.items) ? soalanState.items : null;
  const query = String(soalanState.query || "");
  const subject = soalanState.subject || "";
  const openGroups = Array.isArray(soalanState.openGroups) ? soalanState.openGroups : [];
  const loading = Boolean(soalanState.loading);
  const error = Boolean(soalanState.error);
  const subjects = items ? soalanSubjects(items) : [];
  const visible = items ? filterSoalan(items, { query, subject }) : [];
  const groups = groupSoalan(visible);
  const searching = query.trim().length > 0;
  const seenMap = soalanState.seen && typeof soalanState.seen === "object"
    ? soalanState.seen
    : (getSoalanSeen() || {});

  const searchForm = h(
    "form",
    { class: "soalan-search", dataset: { soalanSearchForm: "" }, attrs: { role: "search" } },
    h("span", { class: "soalan-search-icon", attrs: { "aria-hidden": "true" } }, icon("search")),
    h("input", {
      class: "soalan-search-input",
      dataset: { soalanSearch: "" },
      attrs: {
        id: "soalan-search",
        type: "search",
        name: "q",
        placeholder: "Cari tajuk besar atau tajuk soalan…",
        autocomplete: "off",
        "aria-label": "Cari soalan",
        value: query,
      },
    }),
    query
      ? h("button", {
          class: "soalan-search-clear",
          dataset: { soalanClear: "" },
          attrs: { type: "button", "aria-label": "Kosongkan carian", title: "Kosongkan carian" },
        }, icon("close"))
      : null,
  );

  const filterButtons = [
    h("button", {
      class: ["kelas-filter", subject === "" ? "is-active" : ""],
      dataset: { soalanSubject: "" },
      text: "Semua",
      attrs: { type: "button", "aria-pressed": subject === "" ? "true" : "false" },
    }),
    ...subjects.map((name) =>
      h("button", {
        class: ["kelas-filter", subject === name ? "is-active" : ""],
        dataset: { soalanSubject: name },
        text: name,
        attrs: { type: "button", "aria-pressed": subject === name ? "true" : "false" },
      }),
    ),
  ];

  let content = null;
  if (!items && loading) {
    content = h("p", { class: "kelas-status", dataset: { soalanLoading: "" }, attrs: { role: "status" }, text: "Memuatkan soalan…" });
  } else if (!items && error) {
    content = h(
      "div",
      { class: "empty-state", dataset: { soalanError: "" }, attrs: { role: "alert" } },
      h("p", { text: "Senarai soalan tidak dapat dimuatkan. Semak sambungan internet dan cuba lagi." }),
      h("button", { class: "btn btn-primary", dataset: { soalanRetry: "" }, text: "Cuba lagi", attrs: { type: "button" } }),
    );
  } else if (items && visible.length === 0) {
    content = emptyStateNode(
      items.length === 0
        ? "Belum ada soalan buat masa ini. Semak semula nanti."
        : "Tiada soalan sepadan dengan carian atau tapisan ini.",
      "search",
    );
  } else if (items) {
    content = h(
      "div",
      { class: "soalan-groups", attrs: { id: "soalan-list" } },
      ...groups.map((group) =>
        soalanGroupCard(group, {
          open: searching || openGroups.includes(group.big),
          seenMap,
        }),
      ),
    );
  }

  const view = h(
    "section",
    { class: "soalan-view", attrs: { id: "soalan-view" } },
    h(
      "header",
      { class: "page-head" },
      h("p", { class: "eyebrow", text: "Latih tubi SPM" }),
      h("h1", { text: "Soalan" }),
      h("p", {
        class: "personal-lead",
        text: "Koleksi soalan mengikut tajuk besar. Buka kad, cari soalan dan tekan Jawab.",
      }),
    ),
    soalanToolbar(searchForm, filterButtons),
    items
      ? h("p", {
          class: "kelas-count",
          dataset: { soalanCount: "" },
          attrs: { role: "status" },
          text: `${visible.length} soalan dipaparkan${items.length !== visible.length ? ` daripada ${items.length}` : ""}`,
        })
      : null,
    loading && items
      ? h("p", { class: "kelas-updating", attrs: { role: "status" }, text: "Mengemas kini senarai soalan…" })
      : null,
    error && items
      ? h("p", { class: "kelas-warning", attrs: { role: "status" }, text: "Tidak dapat mengemas kini sekarang. Memaparkan senarai tersimpan." })
      : null,
    content,
  );

  const activeId = document.activeElement && document.activeElement.id;
  const selectionStart = activeId === "soalan-search" ? document.activeElement.selectionStart : null;
  const scrollY = window.scrollY;
  el.replaceChildren(view);
  if (soalanState.update) {
    window.scrollTo(0, scrollY);
    if (soalanState.focusSearch) {
      const input = document.getElementById("soalan-search");
      if (input) {
        input.focus({ preventScroll: true });
        const caret = selectionStart === null ? input.value.length : selectionStart;
        try {
          input.setSelectionRange(caret, caret);
        } catch (error) {
          // Jenis input tidak menyokong setSelectionRange.
        }
      }
    }
  }
  setTitle("Soalan");
}

function soalanToolbar(searchForm, filterButtons) {
  return h(
    "div",
    { class: "soalan-toolbar" },
    searchForm,
    h(
      "div",
      { class: "kelas-filters soalan-filters", attrs: { role: "group", "aria-label": "Tapis mengikut subjek" } },
      ...filterButtons,
    ),
  );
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
