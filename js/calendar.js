// Utiliti kalendar tanpa kebergantungan: tarikh tempatan, grid bulanan dan warna acara.

export const CALENDAR_COLORS = [
  { id: "amber", label: "Oren" },
  { id: "red", label: "Merah" },
  { id: "green", label: "Hijau" },
  { id: "blue", label: "Biru" },
  { id: "purple", label: "Ungu" },
];

export const WEEKDAY_LABELS = ["Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu", "Ahad"];

function pad2(value) {
  return String(value).padStart(2, "0");
}

export function dateKey(year, month, day) {
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

export function isValidDateKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ""));
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month &&
    date.getDate() === day
  );
}

export function parseDateKey(value) {
  if (!isValidDateKey(value)) return null;
  const [year, month, day] = String(value).split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function todayKey(now = new Date()) {
  return dateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

export function formatMonthLabel(year, month) {
  try {
    return new Intl.DateTimeFormat("ms-MY", { month: "long", year: "numeric" }).format(
      new Date(year, month, 1),
    );
  } catch {
    return `${year}-${pad2(month + 1)}`;
  }
}

export function formatFullDate(key) {
  const date = parseDateKey(key);
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat("ms-MY", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
  } catch {
    return key;
  }
}

export function monthCells(year, month) {
  // Grid bermula Isnin; sel bulan sebelum/selepas dipaparkan pudar untuk melengkapkan minggu.
  const firstWeekday = new Date(year, month, 1).getDay();
  const mondayOffset = (firstWeekday + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;
  const cells = [];
  for (let index = 0; index < totalCells; index += 1) {
    const date = new Date(year, month, index - mondayOffset + 1);
    cells.push({
      day: date.getDate(),
      key: dateKey(date.getFullYear(), date.getMonth(), date.getDate()),
      outside: date.getMonth() !== month || date.getFullYear() !== year,
    });
  }
  return cells;
}

/** Paparkan julat masa pilihan, contohnya "08:00 – 10:30". */
export function formatTimeRange(startTime, endTime) {
  const start = String(startTime ?? "").trim();
  const end = String(endTime ?? "").trim();
  if (start && end) return `${start} – ${end}`;
  if (start) return start;
  if (end) return `– ${end}`;
  return "";
}
