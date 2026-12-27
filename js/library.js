// Pemuatan manifest dan indeks carian dalam memori.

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

  // Dokumen carian: folder (kecuali akar) dan semua fail.
  const searchDocs = [];

  for (const folder of Object.values(folders)) {
    if (folder.id === rootId) continue;
    const parentIds = folderPathIds(folder.parentId);
    searchDocs.push({
      type: "folder",
      id: folder.id,
      name: folder.name,
      path: pathLabel(parentIds, folders),
      pathIds: parentIds,
    });
  }

  for (const file of Object.values(files)) {
    const pathIds = folderPathIds(file.folderId);
    searchDocs.push({
      type: "file",
      id: file.id,
      name: file.name,
      path: pathLabel(pathIds, folders),
      pathIds,
      kind: file.kind,
    });
  }

  return {
    manifest,
    rootId,
    folders,
    files,
    getFolder,
    getFile,
    getFolderPath,
    getFilePath,
    searchDocs,
    folderName(id) {
      return getFolder(id)?.name ?? "";
    },
    // Nama laluan tanpa folder akar, sesuai untuk paparan breadcrumb pembaca.
    filePathNames(fileId) {
      return getFilePath(fileId).filter((item) => item.id !== rootId).map((item) => item.name);
    },
  };
}
