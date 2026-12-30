// Helper DOM kecil dan komponen antara muka yang dikongsi.

import { downloadUrl } from "./library.js";

const SVG_NS = "http://www.w3.org/2000/svg";

export const KIND_LABEL = {
  pdf: "PDF",
  audio: "Audio",
  image: "Gambar",
  slides: "Pembentangan",
  other: "Fail",
};

export function formatNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0";
  const sign = n < 0 ? "-" : "";
  const digits = String(Math.trunc(Math.abs(n)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * h("a", {class: "kad", attrs: {href: "#/"}, dataset: {id: "x"}, on: {click: fn}}, "Teks", childNode)
 * Data daripada manifest sentiasa masuk sebagai teks, bukan HTML.
 */
export function h(tag, props = null, ...children) {
  const el = document.createElement(tag);
  const options = props || {};

  if (options.class) {
    const cls = Array.isArray(options.class) ? options.class.filter(Boolean).join(" ") : String(options.class);
    if (cls) el.setAttribute("class", cls);
  }
  if (options.text !== undefined && options.text !== null) {
    el.textContent = String(options.text);
  }
  if (options.dataset) {
    for (const [key, value] of Object.entries(options.dataset)) {
      if (value !== null && value !== undefined && value !== false) el.dataset[key] = String(value);
    }
  }
  if (options.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) {
      if (value === null || value === undefined || value === false) continue;
      el.setAttribute(key, value === true ? "" : String(value));
    }
  }
  if (options.on) {
    for (const [eventName, listener] of Object.entries(options.on)) {
      if (typeof listener === "function") el.addEventListener(eventName, listener);
    }
  }

  appendChildren(el, children);
  return el;
}

function appendChildren(el, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false || child === true) continue;
    if (Array.isArray(child)) {
      appendChildren(el, child);
    } else if (child instanceof Node) {
      el.append(child);
    } else {
      el.append(document.createTextNode(String(child)));
    }
  }
}

// Ikon SVG tetap (bukan data manifest). Setiap bentuk dilukis dengan DOM API.
const ICON_SHAPES = {
  book: [
    ["path", { d: "M3 5.5A2.5 2.5 0 0 1 5.5 3H11v16H5.5A2.5 2.5 0 0 0 3 21.5z" }],
    ["path", { d: "M21 5.5A2.5 2.5 0 0 0 18.5 3H13v16h5.5a2.5 2.5 0 0 1 2.5 2.5z" }],
  ],
  folder: [["path", { d: "M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" }]],
  pdf: [
    ["path", { d: "M6 2.75h7.5L18.5 8v13.25H6z" }],
    ["path", { d: "M13.5 2.75V8h5" }],
    ["path", { d: "M9 12.5h5M9 16h5" }],
  ],
  audio: [
    ["path", { d: "M9 18V5l10-2v13" }],
    ["circle", { cx: "6.5", cy: "18", r: "2.5" }],
    ["circle", { cx: "16.5", cy: "16", r: "2.5" }],
  ],
  image: [
    ["rect", { x: "3", y: "4", width: "18", height: "16", rx: "2" }],
    ["circle", { cx: "8.5", cy: "9.5", r: "1.5" }],
    ["path", { d: "m4 17 5-5 4 4 3-3 4 4" }],
  ],
  slides: [
    ["rect", { x: "3", y: "4", width: "18", height: "12", rx: "2" }],
    ["path", { d: "M8 21h8M12 16v5" }],
  ],
  file: [
    ["path", { d: "M6 2.75h7.5L18.5 8v13.25H6z" }],
    ["path", { d: "M13.5 2.75V8h5" }],
  ],
  search: [
    ["circle", { cx: "10.5", cy: "10.5", r: "6.5" }],
    ["path", { d: "m15.5 15.5 5 5" }],
  ],
  download: [
    ["path", { d: "M12 3v12" }],
    ["path", { d: "m7 10.5 5 5 5-5" }],
    ["path", { d: "M4 20h16" }],
  ],
  close: [["path", { d: "M5 5l14 14M19 5 5 19" }]],
  chevronLeft: [["path", { d: "m15 5-7 7 7 7" }]],
  chevronRight: [["path", { d: "m9 5 7 7-7 7" }]],
  arrowLeft: [["path", { d: "M19 12H5m6-6-6 6 6 6" }]],
  plus: [["path", { d: "M12 5v14M5 12h14" }]],
  minus: [["path", { d: "M5 12h14" }]],
  fit: [["path", { d: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" }]],
  star: [["path", { d: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 17l-5.3 2.7 1.1-5.9L3.5 9.7l5.9-.8z" }]],
  bookmark: [["path", { d: "M6.5 3.5h11v17l-5.5-3.8-5.5 3.8z" }]],
  clock: [
    ["circle", { cx: "12", cy: "12", r: "8.5" }],
    ["path", { d: "M12 7.5V12l3 2" }],
  ],
  trash: [
    ["path", { d: "M4.5 7h15M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7" }],
    ["path", { d: "M10 10.5v6M14 10.5v6" }],
  ],
  folderPlus: [
    ["path", { d: "M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" }],
    ["path", { d: "M12 10.5v6M9 13.5h6" }],
  ],
  share: [
    ["path", { d: "M12 15V4" }],
    ["path", { d: "m8 8 4-4 4 4" }],
    ["path", { d: "M5 12.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5.5" }],
  ],
  link: [
    ["path", { d: "M10.5 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7l-1.4 1.4" }],
    ["path", { d: "M13.5 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.4-1.4" }],
  ],
  edit: [
    ["path", { d: "M4 20h4l10-10-4-4L4 16z" }],
    ["path", { d: "m13.5 6.5 4 4" }],
  ],
  users: [
    ["circle", { cx: "9", cy: "8", r: "3.2" }],
    ["path", { d: "M2.8 20c0-3.3 2.8-5.5 6.2-5.5s6.2 2.2 6.2 5.5" }],
    ["path", { d: "M16 5.5a3.2 3.2 0 0 1 0 6.2" }],
    ["path", { d: "M17.5 14.8c2.2.5 3.7 2.2 3.7 5.2" }],
  ],
  calendar: [
    ["rect", { x: "3.5", y: "5", width: "17", height: "15", rx: "3" }],
    ["path", { d: "M3.5 9.5h17M8 3.5v3M16 3.5v3" }],
  ],
};

export function icon(name, extraClass = "") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", extraClass ? `icon ${extraClass}` : "icon");

  const shapes = ICON_SHAPES[name] || ICON_SHAPES.file;
  for (const [tag, attrs] of shapes) {
    const shape = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) shape.setAttribute(key, value);
    svg.append(shape);
  }
  return svg;
}

export function kindIcon(kind) {
  return icon(KIND_LABEL[kind] ? kind : "file");
}

export function showToast(message, { href, linkText = "Buka pautan" } = {}) {
  const root = document.getElementById("toast-root");
  if (!root) return null;

  const toast = h(
    "div",
    { class: "toast", attrs: { role: "status" } },
    h("span", { class: "toast-message", text: message }),
    href
      ? h("a", {
          class: "toast-link",
          text: linkText,
          attrs: { href, target: "_blank", rel: "noopener" },
        })
      : null,
    h("button", {
      class: "toast-close",
      attrs: { type: "button", "aria-label": "Tutup pemberitahuan" },
      on: { click: () => toast.remove() },
    }, icon("close")),
  );

  root.append(toast);
  const ttl = href ? 10000 : 5000;
  window.setTimeout(() => toast.remove(), ttl);
  return toast;
}

export function openDownload(file) {
  if (!file) return;
  const url = downloadUrl(file.id);
  const opened = window.open(url, "_blank");
  if (opened) {
    try {
      opened.opener = null;
    } catch {
      // Sesetengah pelayar tidak membenarkan penetapan opener; abaikan.
    }
    return;
  }
  showToast("Muat turun disekat oleh pelayar. Buka pautan terus ini:", {
    href: url,
    linkText: "Buka pautan muat turun",
  });
}
