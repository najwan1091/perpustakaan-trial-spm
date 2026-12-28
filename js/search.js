// Carian dalam memori ke atas manifest. Semua perkataan mesti sepadan.
// Kata kunci boleh sepadan dengan nama/laluan atau metadata (subjek, tahun, negeri, dll.).

const MARKS = /\p{M}/gu;

export const FILTER_FIELDS = ["subject", "state", "year", "material", "category"];
export const SORT_OPTIONS = ["relevance", "az", "newest", "popular"];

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
    a.name.localeCompare(b.name, "ms", { sensitivity: "base", numeric: true }) ||
    a.name.localeCompare(b.name, "ms", { numeric: true }) ||
    aDepth - bDepth ||
    String(a.path || "").localeCompare(String(b.path || ""), "ms", { numeric: true }) ||
    a.id.localeCompare(b.id)
  );
}

// Perkataan metadata (kanonik) untuk padanan tepat pada sempadan perkataan.
function metadataWords(doc) {
  if (!doc._metaWords) {
    const words = new Set();
    for (const field of FILTER_FIELDS) {
      const value = doc[field];
      if (!value) continue;
      for (const word of normalizeText(value).split(/\s+/)) {
        if (word) words.add(word);
      }
    }
    Object.defineProperty(doc, "_metaWords", { value: words, enumerable: false });
  }
  return doc._metaWords;
}

function tokenMatches(doc, name, path, token) {
  if (name.includes(token) || path.includes(token)) return true;
  return metadataWords(doc).has(token);
}

function rankDoc(doc, tokens, phrase) {
  const name = normalizeText(doc.name);
  const path = normalizeText(doc.path);
  if (!tokens.every((token) => tokenMatches(doc, name, path, token))) return -1;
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

export function activeFilters(filters) {
  const clean = {};
  for (const field of FILTER_FIELDS) {
    const value = String(filters?.[field] ?? "").trim();
    if (value) clean[field] = value;
  }
  return clean;
}

function matchesFilters(doc, filters) {
  for (const [field, value] of Object.entries(filters)) {
    if ((doc[field] || "") !== value) return false;
  }
  return true;
}

function compareNewest(a, b) {
  const yearDiff = (Number(b.year) || 0) - (Number(a.year) || 0);
  if (yearDiff) return yearDiff;
  const modifiedDiff = String(b.modifiedAt || "").localeCompare(String(a.modifiedAt || ""));
  if (modifiedDiff) return modifiedDiff;
  return compareDocs(a, b);
}

/**
 * @param {object} index hasil buildIndex(manifest)
 * @param {string} query kata kunci mentah
 * @param {{kind?: string, filters?: object, sort?: string, limit?: number}} options
 * @returns {{folders: Array, files: Array, totalFolders: number, totalFiles: number}}
 */
export function searchLibrary(
  index,
  query,
  { kind = "all", filters = {}, sort = "relevance", limit = 40 } = {},
) {
  const normalized = normalizeText(query).trim();
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const selectedFilters = activeFilters(filters);
  const hasFilters = Object.keys(selectedFilters).length > 0;
  const max = Math.max(0, Number.isFinite(Number(limit)) ? Math.trunc(Number(limit)) : 40);
  if (tokens.length === 0 && !hasFilters) {
    return { folders: [], files: [], totalFolders: 0, totalFiles: 0 };
  }
  const phrase = tokens.join(" ");

  const scoredFolders = [];
  const scoredFiles = [];
  for (const doc of index.searchDocs) {
    if (!matchesFilters(doc, selectedFilters)) continue;
    let rank = 2;
    if (tokens.length > 0) {
      rank = rankDoc(doc, tokens, phrase);
      if (rank < 0) continue;
    }
    if (doc.type === "folder") {
      scoredFolders.push({ doc, rank });
    } else if (matchesKind(doc, kind)) {
      scoredFiles.push({ doc, rank });
    }
  }

  const readsOf = (doc) => (typeof index.getReads === "function" ? index.getReads(doc.id) : 0);
  const order =
    sort === "az"
      ? (a, b) => compareDocs(a.doc, b.doc)
      : sort === "newest"
        ? (a, b) => compareNewest(a.doc, b.doc)
        : sort === "popular"
          ? (a, b) =>
              readsOf(b.doc) - readsOf(a.doc) ||
              a.rank - b.rank ||
              compareDocs(a.doc, b.doc)
          : (a, b) => a.rank - b.rank || compareDocs(a.doc, b.doc);
  scoredFolders.sort(order);
  scoredFiles.sort(order);

  return {
    folders: scoredFolders.slice(0, max).map((item) => item.doc),
    files: scoredFiles.slice(0, max).map((item) => item.doc),
    totalFolders: scoredFolders.length,
    totalFiles: scoredFiles.length,
  };
}
