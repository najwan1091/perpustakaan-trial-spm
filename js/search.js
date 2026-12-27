// Carian dalam memori ke atas manifest. Semua perkataan mesti sepadan.

const MARKS = /\p{M}/gu;

export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(MARKS, "")
    .toLowerCase();
}

function compareDocs(a, b) {
  const aDepth = Array.isArray(a.pathIds) ? a.pathIds.length : 0;
  const bDepth = Array.isArray(b.pathIds) ? b.pathIds.length : 0;
  return (
    a.name.localeCompare(b.name, "ms", { sensitivity: "base" }) ||
    a.name.localeCompare(b.name) ||
    aDepth - bDepth ||
    String(a.path || "").localeCompare(String(b.path || ""), "ms") ||
    a.id.localeCompare(b.id)
  );
}

function rankDoc(doc, tokens, phrase) {
  const name = normalizeText(doc.name);
  const path = normalizeText(doc.path);
  if (!tokens.every((token) => name.includes(token) || path.includes(token))) return -1;
  if (name.startsWith(phrase)) return 0;
  if (name.includes(phrase)) return 1;
  if (tokens.every((token) => name.includes(token))) return 1.5;
  return 2;
}

function matchesKind(doc, kind) {
  if (kind === "all") return true;
  if (kind === "other") return doc.kind === "other" || doc.kind === "slides";
  return doc.kind === kind;
}

/**
 * @param {object} index hasil buildIndex(manifest)
 * @param {string} query kata kunci mentah
 * @param {{kind?: string, limit?: number}} options
 * @returns {{folders: Array, files: Array, totalFolders: number, totalFiles: number}}
 */
export function searchLibrary(index, query, { kind = "all", limit = 40 } = {}) {
  const normalized = normalizeText(query).trim();
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const max = Math.max(0, Number.isFinite(Number(limit)) ? Math.trunc(Number(limit)) : 40);
  if (tokens.length === 0) {
    return { folders: [], files: [], totalFolders: 0, totalFiles: 0 };
  }
  const phrase = tokens.join(" ");

  const scoredFolders = [];
  const scoredFiles = [];
  for (const doc of index.searchDocs) {
    const rank = rankDoc(doc, tokens, phrase);
    if (rank < 0) continue;
    if (doc.type === "folder") {
      scoredFolders.push({ doc, rank });
    } else if (matchesKind(doc, kind)) {
      scoredFiles.push({ doc, rank });
    }
  }

  const order = (a, b) => a.rank - b.rank || compareDocs(a.doc, b.doc);
  scoredFolders.sort(order);
  scoredFiles.sort(order);

  return {
    folders: scoredFolders.slice(0, max).map((item) => item.doc),
    files: scoredFiles.slice(0, max).map((item) => item.doc),
    totalFolders: scoredFolders.length,
    totalFiles: scoredFiles.length,
  };
}
