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
