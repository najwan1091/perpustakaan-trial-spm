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
    const startAt = Number.isFinite(Date.parse(raw.startAt)) ? String(raw.startAt) : "";
    const endAt = Number.isFinite(Date.parse(raw.endAt)) ? String(raw.endAt) : "";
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
      startAt,
      endAt,
      platform: String(raw.platform ?? "").trim().slice(0, 80),
      joinUrl,
      posterUrl,
      info: String(raw.info ?? "").trim().slice(0, 2000),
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

/**
 * Tukar teks Masa kepada julat minit dari tengah malam (waktu Malaysia):
 * "2-3", "5.00-6.00", "8.30-10.00 mlm", "9-11 pagi", "20:30-21:30".
 * Tanpa penanda pagi/mlm, jam 1-11 dikira petang/malam; 12 ialah tengah hari.
 * Tiada masa tamat bermaksud 1 jam.
 */
export function parseKelasTimeRange(value) {
  const text = String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!text) return null;
  let mode = "auto";
  if (/(^|[^a-z])(malam|mlm|petang|pm|p\.m\.?)([^a-z]|$)/.test(text)) mode = "malam";
  else if (/(^|[^a-z])(pagi|am|a\.m\.?)([^a-z]|$)/.test(text)) mode = "pagi";
  else if (/tengah\s*hari|tengahari/.test(text)) mode = "tengah";

  const tokens = [];
  const re = /(\d{1,2})(?:[:.](\d{1,2}))?/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    const hour = Number(match[1]);
    const minute = match[2] === undefined ? 0 : Number(match[2]);
    if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour > 24 || minute > 59) continue;
    if (hour === 24 && minute > 0) continue;
    tokens.push({ hour, minute });
  }
  if (tokens.length === 0) return null;

  const toMinutes = ({ hour, minute }) => {
    if (hour >= 13 || hour === 0 || hour === 24) {
      return (hour === 24 ? 0 : hour) * 60 + minute;
    }
    if (hour > 12) return null;
    if (mode === "pagi") return (hour === 12 ? 0 : hour) * 60 + minute;
    if (mode === "tengah") return (hour === 12 ? 12 : hour + 12) * 60 + minute;
    // Mode malam/petang dan lalai: 1-11 petang/malam, 12 tengah hari.
    if (hour === 12) return 12 * 60 + minute;
    return (hour + 12) * 60 + minute;
  };

  const start = toMinutes(tokens[0]);
  if (start === null) return null;
  let end;
  if (tokens.length >= 2) {
    end = toMinutes(tokens[1]);
    if (end === null) return null;
    if (end <= start) end += 24 * 60;
  } else {
    end = start + 60;
  }
  return { start, end };
}

const MALAYSIA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Masa tamat (epoch ms) kelas; guna endAt dari Apps Script atau kira semula daripada Masa. */
export function kelasEndAt(item) {
  if (!item) return null;
  const explicit = Date.parse(item.endAt);
  if (Number.isFinite(explicit)) return explicit;
  if (!item.dateKey || !isValidDateKey(item.dateKey)) return null;
  const range = parseKelasTimeRange(item.time);
  if (!range) return null;
  const [year, month, day] = item.dateKey.split("-").map(Number);
  return Date.UTC(year, month - 1, day, 0, 0, 0) + range.end * 60000 - MALAYSIA_OFFSET_MS;
}

export function isPastKelas(item, today = todayKey(), now = Date.now()) {
  if (!item) return false;
  const endAt = kelasEndAt(item);
  if (endAt !== null) return now >= endAt;
  // Tiada masa yang boleh ditafsir: guna tarikh sahaja sebagai sandaran.
  if (!item.dateKey || !isValidDateKey(item.dateKey) || !isValidDateKey(today)) return false;
  return item.dateKey < today;
}

export function filterKelas(
  items,
  { subject = "", hidePast = true, today = todayKey(), now = Date.now() } = {},
) {
  return items.filter((item) => {
    if (subject && (item.subject || "Lain-lain") !== subject) return false;
    if (hidePast && isPastKelas(item, today, now)) return false;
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
