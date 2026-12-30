// Utiliti countdown SPM: warna, data asal dan pengiraan baki hari.
// Tiada kebergantungan storan supaya mudah diuji dan digunakan semula.

import { isValidDateKey, parseDateKey, todayKey } from "./calendar.js";

export const COUNTDOWN_COLOR_OPTIONS = [
  { name: "Biru", hex: "#2563eb" },
  { name: "Hijau", hex: "#15803d" },
  { name: "Teal", hex: "#0f766e" },
  { name: "Ungu", hex: "#7c3aed" },
  { name: "Merah jambu", hex: "#be185d" },
  { name: "Merah", hex: "#dc2626" },
  { name: "Oren", hex: "#c2410c" },
  { name: "Amber", hex: "#b45309" },
  { name: "Kuning", hex: "#a16207" },
  { name: "Coklat", hex: "#92400e" },
  { name: "Slate", hex: "#475569" },
  { name: "Hitam", hex: "#1f2937" },
];

export const DEFAULT_COUNTDOWN_COLOR = "#2563eb";

export const DEFAULT_COUNTDOWNS = [
  {
    id: "seed-psv",
    title: "PSV",
    date: "2027-02-02",
    emoji: "🎨",
    color: "#2563eb",
  },
  {
    id: "seed-prinsip-perakaunan",
    title: "Prinsip Perakaunan",
    date: "2027-03-17",
    emoji: "📊",
    color: "#b45309",
  },
  {
    id: "seed-perniagaan",
    title: "Perniagaan",
    date: "2027-04-12",
    emoji: "💼",
    color: "#0f766e",
  },
  {
    id: "seed-utqh-pi",
    title: "UTQH Pendidikan Islam",
    date: "2027-07-19",
    emoji: "🕌",
    color: "#15803d",
  },
  {
    id: "seed-utqh-quran",
    title: "UTQH Al-Quran & As-Sunnah",
    date: "2027-07-19",
    emoji: "📖",
    color: "#7c3aed",
  },
  {
    id: "seed-lisan-arab",
    title: "Lisan Bahasa Arab",
    date: "2027-07-26",
    emoji: "🗣️",
    color: "#be185d",
  },
];

/** Terima #rgb atau #rrggbb dan pulangkan #rrggbb huruf besar, atau null. */
export function normalizeHexColor(value) {
  const raw = String(value ?? "").trim();
  const short = /^#?([0-9a-fA-F]{3})$/.exec(raw);
  if (short) {
    const [r, g, b] = short[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const full = /^#?([0-9a-fA-F]{6})$/.exec(raw);
  return full ? `#${full[1]}`.toUpperCase() : null;
}

function colorRgb(hex) {
  const value = normalizeHexColor(hex) || DEFAULT_COUNTDOWN_COLOR;
  return {
    r: parseInt(value.slice(1, 3), 16),
    g: parseInt(value.slice(3, 5), 16),
    b: parseInt(value.slice(5, 7), 16),
  };
}

function mixRgb(rgb, target, weight) {
  const keep = 1 - weight;
  return {
    r: Math.round(rgb.r * keep + target.r * weight),
    g: Math.round(rgb.g * keep + target.g * weight),
    b: Math.round(rgb.b * keep + target.b * weight),
  };
}

function relativeLuminance({ r, g, b }) {
  const channels = [r, g, b].map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function readableInk(rgb) {
  // Pilih hitam atau putih berdasarkan nisbah kontras WCAG yang lebih tinggi.
  const luminance = relativeLuminance(rgb);
  return luminance > 0.179 ? "#111111" : "#FFFFFF";
}

function cssRgb({ r, g, b }) {
  return `rgb(${r}, ${g}, ${b})`;
}

/** Warna kad pengguna dan warna blok kanan yang lebih gelap dengan teks sentiasa jelas. */
export function countdownPalette(value) {
  const base = colorRgb(value);
  const block = mixRgb(base, { r: 0, g: 0, b: 0 }, 0.22);
  return {
    background: cssRgb(base),
    ink: readableInk(base),
    blockBackground: cssRgb(block),
    blockInk: readableInk(block),
  };
}

export function defaultCountdowns() {
  return DEFAULT_COUNTDOWNS.map((item) => ({ ...item }));
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Baki hari kalendar tempatan: positif = akan datang, 0 = hari ini, negatif = lepas. */
export function daysUntil(dateKey, today = todayKey()) {
  if (!isValidDateKey(dateKey) || !isValidDateKey(today)) return null;
  const target = parseDateKey(dateKey);
  const now = parseDateKey(today);
  const targetUtc = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const nowUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetUtc - nowUtc) / MS_PER_DAY);
}

export function formatCountdownDate(dateKey) {
  const date = parseDateKey(dateKey);
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat("ms-MY", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
  } catch {
    return dateKey;
  }
}
