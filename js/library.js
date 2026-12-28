// Pemuatan manifest dan indeks carian dalam memori.

import { collectFacets, deriveMetadata } from "./metadata.js";

const ROOT_PATH_LABEL = "Utama";

export async function loadManifest(url = "data/library.json") {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`Manifest tidak dapat dimuatkan (${response.status})`);
  }
  const manifest = await response.json();
  if (!manifest || manifest.version !== 1 || !manifest.folders || !manifest.files) {
    throw new Error("Format manifest tidak sah");
  }
  return manifest;
}

export function downloadUrl(id) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(String(id))}&export=download`;
}

export function previewUrl(id) {
  return `https://drive.google.com/file/d/${encodeURIComponent(String(id))}/preview`;
}

export function thumbnailUrl(id) {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(String(id))}&sz=w1600`;
}

function pathLabel(pathIds, folders) {
  if (!pathIds || pathIds.length === 0) return ROOT_PATH_LABEL;
  return pathIds.map((id) => folders[id]?.name ?? "").filter(Boolean).join(" / ") || ROOT_PATH_LABEL;
}

export function buildIndex(manifest) {
  const folders = manifest.folders;
  const files = manifest.files;
  const rootId = manifest.rootId;
  const pathCache = new Map();

  function getFolder(id) {
    return Object.prototype.hasOwnProperty.call(folders, id) ? folders[id] : null;
  }

  function getFile(id) {
    return Object.prototype.hasOwnProperty.call(files, id) ? files[id] : null;
  }

  // Laluan penuh dari akar hingga folder ini (termasuk akar dan folder itu sendiri).
  function getFolderPath(id) {
    if (!getFolder(id)) return [];
    if (pathCache.has(id)) return pathCache.get(id);
    const chain = [];
    const seen = new Set();
    let current = id;
    while (current && getFolder(current) && !seen.has(current)) {
      seen.add(current);
      chain.push(current);
      current = getFolder(current).parentId;
    }
    chain.reverse();
    const path = chain.map((folderId) => ({ id: folderId, name: getFolder(folderId).name }));
    pathCache.set(id, path);
    return path;
  }

  // Laluan dari akar hingga folder induk fail.
  function getFilePath(fileId) {
    const file = getFile(fileId);
    if (!file) return [];
    return getFolderPath(file.folderId);
  }

  function folderPathIds(id) {
    return getFolderPath(id).map((item) => item.id).filter((folderId) => folderId !== rootId);
  }

  // Masa ciptaan terbaharu (item sendiri atau keturunan) untuk label NEW 7 hari.
  // recentAt diisi daripada respons Apps Script (?action=recent) supaya semua pengguna sama.
  const recentAt = new Map();
  let newestCache = new Map();

  function toTimestamp(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : 0;
    const ms = Date.parse(String(value || ""));
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }

  function newestCreatedAt(type, id, seen = new Set()) {
    if (!id) return 0;
    const key = `${type}:${id}`;
    if (newestCache.has(key)) return newestCache.get(key);
    if (seen.has(key)) return 0;
    seen.add(key);

    let latest = recentAt.get(id) || 0;
    if (type === "folder") {
      const folder = getFolder(id);
      if (folder) {
        latest = Math.max(latest, toTimestamp(folder.createdAt), toTimestamp(folder.latestCreatedAt));
        for (const child of folder.children || []) {
          latest = Math.max(latest, newestCreatedAt(child.type, child.id, seen));
        }
      }
    } else {
      const file = getFile(id);
      if (file) latest = Math.max(latest, toTimestamp(file.createdAt));
    }

    seen.delete(key);
    newestCache.set(key, latest);
    return latest;
  }

  // Jumlah bacaan pusat daripada Apps Script (?action=popular / ?action=read).
  const reads = new Map();

  function applyPopular(items) {
    let changed = false;
    for (const item of Array.isArray(items) ? items : []) {
      const id = item && item.id ? String(item.id) : "";
      const count = Number(item && item.reads);
      if (!id || !Number.isFinite(count) || count < 0) continue;
      if ((reads.get(id) || 0) !== count) {
        reads.set(id, Math.trunc(count));
        changed = true;
      }
    }
    return changed;
  }

  function setReads(id, count) {
    const value = Number(count);
    if (!id || !Number.isFinite(value) || value < 0) return false;
    reads.set(String(id), Math.trunc(value));
    return true;
  }

  function getReads(id) {
    return reads.get(String(id || "")) || 0;
  }

  function applyRecent(entries) {
    let changed = false;
    const source = entries instanceof Map ? entries : new Map(Object.entries(entries || {}));
    for (const [id, value] of source) {
      const timestamp = toTimestamp(value);
      if (!id || !timestamp) continue;
      if ((recentAt.get(id) || 0) < timestamp) {
        recentAt.set(id, timestamp);
        changed = true;
      }
    }
    if (changed) newestCache = new Map();
    return changed;
  }

  // Dokumen carian: folder (kecuali akar) dan semua fail, lengkap dengan metadata.
  let searchDocs = [];
  let fileDocs = [];
  let facets = {};
  let docById = new Map();

  function rebuildSearch() {
    pathCache.clear();
    newestCache = new Map();
    const docs = [];
    const filesOnly = [];
    const byId = new Map();

    for (const folder of Object.values(folders)) {
      if (folder.id === rootId) continue;
      const parentIds = folderPathIds(folder.parentId);
      const pathNames = parentIds.map((id) => getFolder(id)?.name ?? "").filter(Boolean);
      const metadata = deriveMetadata({ pathNames, name: folder.name });
      const doc = {
        type: "folder",
        id: folder.id,
        name: folder.name,
        path: pathLabel(parentIds, folders),
        pathIds: parentIds,
        ...metadata,
      };
      docs.push(doc);
      byId.set(doc.id, doc);
    }

    for (const file of Object.values(files)) {
      const pathIds = folderPathIds(file.folderId);
      const pathNames = pathIds.map((id) => getFolder(id)?.name ?? "").filter(Boolean);
      const metadata = deriveMetadata({ pathNames, name: file.name });
      const doc = {
        type: "file",
        id: file.id,
        name: file.name,
        path: pathLabel(pathIds, folders),
        pathIds,
        kind: file.kind,
        modifiedAt: file.modifiedAt || "",
        createdAt: file.createdAt || "",
        ...metadata,
      };
      docs.push(doc);
      filesOnly.push(doc);
      byId.set(doc.id, doc);
    }

    searchDocs = docs;
    fileDocs = filesOnly;
    // Pilihan penapis dijana daripada fail sebenar supaya setiap pilihan pasti ada hasil.
    facets = collectFacets(fileDocs);
    docById = byId;
  }

  rebuildSearch();

  const index = {
    manifest,
    rootId,
    folders,
    files,
    getFolder,
    getFile,
    getFolderPath,
    getFilePath,
    searchDocs,
    facets,
    docById,
    rebuildSearch,
    newestCreatedAt,
    applyRecent,
    applyPopular,
    setReads,
    getReads,
    folderName(id) {
      return getFolder(id)?.name ?? "";
    },
    // Nama laluan tanpa folder akar, sesuai untuk paparan breadcrumb pembaca.
    filePathNames(fileId) {
      return getFilePath(fileId).filter((item) => item.id !== rootId).map((item) => item.name);
    },
  };

  // Proksi getter supaya rujukan sentiasa mengikut indeks yang dibina semula (data live).
  Object.defineProperties(index, {
    searchDocs: { enumerable: true, get: () => searchDocs },
    facets: { enumerable: true, get: () => facets },
    docById: { enumerable: true, get: () => docById },
  });

  return index;
}
