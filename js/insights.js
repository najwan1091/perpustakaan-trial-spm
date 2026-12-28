// Panggilan luaran ke Apps Script Web App untuk data seluruh perpustakaan:
// masa ciptaan terbaharu (label NEW), jumlah bacaan dan susunan Paling popular.
// Semua kegagalan rangkaian diabaikan supaya laman kekal berfungsi.

function actionUrl(execUrl, action, params = {}) {
  const query = new URLSearchParams({ action, ...params });
  return `${execUrl}?${query.toString()}`;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, { cache: "no-store", ...options });
  if (!response.ok) throw new Error(`Apps Script gagal (${response.status})`);
  return response.json();
}

export async function fetchRecentCreations(execUrl) {
  try {
    const payload = await fetchJson(actionUrl(execUrl, "recent"));
    if (!payload || typeof payload.recent !== "object" || payload.recent === null) return null;
    return new Map(Object.entries(payload.recent));
  } catch {
    return null;
  }
}

export async function fetchPopular(execUrl) {
  try {
    const payload = await fetchJson(actionUrl(execUrl, "popular"));
    if (!payload || !Array.isArray(payload.items)) return null;
    return payload.items;
  } catch {
    return null;
  }
}

export async function recordRead(execUrl, fileId) {
  if (!fileId) return null;
  try {
    const payload = await fetchJson(actionUrl(execUrl, "read", { id: fileId }));
    if (!payload || payload.ok !== true || !Number.isFinite(Number(payload.reads))) return null;
    return { id: fileId, reads: Math.trunc(Number(payload.reads)) };
  } catch {
    return null;
  }
}
