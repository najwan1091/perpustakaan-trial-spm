// Kelas Percuma: panggilan Apps Script, pembersihan data dan pautan tindakan.
// Sheet Kelas kekal peribadi; laman hanya menerima baris yang telah ditapis.

import { isValidDateKey, todayKey } from "./calendar.js";

const WEEKDAY_SHORT = ["Ahd", "Isn", "Sel", "Rab", "Kha", "Jum", "Sab"];

export async function fetchKelas(execUrl) {
  try {
    const response = await fetch(`${execUrl}?action=kelas`, { cache: "no-store" });
    if (!response.ok) return null;
    const payload = await response.json();
    if (!payload || payload.error || !Array.isArray(payload.items)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function safeHttpUrl(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function normalizeKelasItems(items) {
  if (!Array.isArray(items)) return [];
  const result = [];
  const seen = new Set();
  for (let index = 0; index < items.length; index += 1) {
    const raw = items[index];
    if (!raw || typeof raw !== "object") continue;
    const title = String(raw.title ?? "").trim();
    if (!title) continue;
    const date = String(raw.date ?? "").trim();
    const dateKey = isValidDateKey(raw.dateKey) ? raw.dateKey : "";
    const joinUrl = safeHttpUrl(raw.joinUrl);
    const posterUrl = safeHttpUrl(raw.posterUrl);
    let id = String(raw.id ?? "").trim() || `kelas-${index + 1}`;
    while (seen.has(id)) id = `${id}-${index + 1}`;
    seen.add(id);
    result.push({
      id,
      title: title.slice(0, 180),
      subject: String(raw.subject ?? "").trim().slice(0, 80),
      organizer: String(raw.organizer ?? "").trim().slice(0, 120),
      date: date.slice(0, 80),
      dateKey,
      time: String(raw.time ?? "").trim().slice(0, 100),
      platform: String(raw.platform ?? "").trim().slice(0, 80),
      joinUrl,
      posterUrl,
    });
  }
  return result;
}

export function kelasSubjects(items) {
  const subjects = [];
  const seen = new Set();
  for (const item of items) {
    const subject = item.subject || "Lain-lain";
    if (seen.has(subject)) continue;
    seen.add(subject);
    subjects.push(subject);
  }
  return subjects.sort((a, b) => a.localeCompare(b, "ms", { sensitivity: "base" }));
}

export function isPastKelas(item, today = todayKey()) {
  return Boolean(item?.dateKey && isValidDateKey(today) && item.dateKey < today);
}

export function filterKelas(items, { subject = "", hidePast = true, today = todayKey() } = {}) {
  return items.filter((item) => {
    if (subject && (item.subject || "Lain-lain") !== subject) return false;
    if (hidePast && isPastKelas(item, today)) return false;
    return true;
  });
}

export function formatKelasDate(item) {
  if (!item?.dateKey || !isValidDateKey(item.dateKey)) return item?.date || "Tarikh belum ditetapkan";
  const [year, month, day] = item.dateKey.split("-").map(Number);
  const weekday = WEEKDAY_SHORT[new Date(year, month - 1, day).getDay()];
  const months = [
    "Jan", "Feb", "Mac", "Apr", "Mei", "Jun",
    "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis",
  ];
  return `${weekday}, ${day} ${months[month - 1]} ${year}`;
}

export function kelasReminderUrl(item) {
  if (!item?.dateKey || !isValidDateKey(item.dateKey)) return "";
  const [year, month, day] = item.dateKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const start = item.dateKey.replaceAll("-", "");
  const end = [
    next.getUTCFullYear(),
    String(next.getUTCMonth() + 1).padStart(2, "0"),
    String(next.getUTCDate()).padStart(2, "0"),
  ].join("");
  const details = [
    item.organizer ? `Penganjur: ${item.organizer}` : "",
    item.time ? `Masa: ${item.time}` : "",
    item.platform ? `Platform: ${item.platform}` : "",
    item.joinUrl ? `Sertai: ${item.joinUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const query = new URLSearchParams({
    action: "TEMPLATE",
    text: item.title || "Kelas Percuma",
    dates: `${start}/${end}`,
    details,
    location: item.platform || item.joinUrl || "",
  });
  return `https://calendar.google.com/calendar/render?${query.toString()}`;
}
