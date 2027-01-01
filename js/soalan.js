// Soalan: senarai soalan daripada Google Sheet peribadi melalui Apps Script.
// Sheet kekal peribadi; laman hanya menerima baris yang telah dibersihkan.

import { safeHttpUrl } from "./kelas.js";

export async function fetchSoalan(execUrl) {
  try {
    const response = await fetch(`${execUrl}?action=soalan`, { cache: "no-store" });
    if (!response.ok) return null;
    const payload = await response.json();
    if (!payload || payload.error || !Array.isArray(payload.items)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function normalizeSoalanItems(items) {
  if (!Array.isArray(items)) return [];
  const result = [];
  const seen = new Set();
  for (let index = 0; index < items.length; index += 1) {
    const raw = items[index];
    if (!raw || typeof raw !== "object") continue;
    const title = String(raw.title ?? "").trim();
    const url = safeHttpUrl(raw.url);
    // Baris tanpa Tajuk atau link http(s) dilangkau.
    if (!title || !url) continue;
    let id = String(raw.id ?? "").trim() || `soalan-${index + 1}`;
    while (seen.has(id)) id = `${id}-${index + 1}`;
    seen.add(id);
    result.push({
      id,
      big: String(raw.big ?? "").trim().slice(0, 160) || "Lain-lain",
      title: title.slice(0, 260),
      url,
      subject: String(raw.subject ?? "").trim().slice(0, 80),
    });
  }
  return result;
}

export function soalanSubjects(items) {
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

export function filterSoalan(items, { query = "", subject = "" } = {}) {
  const terms = String(query)
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return items.filter((item) => {
    if (subject && (item.subject || "Lain-lain") !== subject) return false;
    if (terms.length === 0) return true;
    const haystack = `${item.big} ${item.title}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function groupSoalan(items) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.big)) groups.set(item.big, []);
    groups.get(item.big).push(item);
  }
  return Array.from(groups.entries()).map(([big, list]) => ({ big, items: list }));
}
