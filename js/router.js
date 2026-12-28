// Laluan hash untuk laman statik.
// #/            -> utama
// #/folder/<id> -> paparan folder
// #/fail/<id>   -> pembaca fail (folder induk di belakang)
// #/cari/<q>    -> carian
// #/kegemaran   -> kegemaran
// #/koleksi     -> koleksi saya
// #/koleksi/<id> -> kandungan koleksi
// #/sejarah     -> sejarah bacaan
// #/baru        -> item baharu 7 hari

function decodeSegment(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function parseHash(hash) {
  const raw = String(hash || "").replace(/^#/, "");
  if (raw === "" || raw === "/") {
    return { name: "home" };
  }

  if (!raw.startsWith("/")) {
    return { name: "notFound" };
  }

  const path = raw.slice(1);

  if (path === "cari" || path === "cari/") {
    return { name: "search", query: "" };
  }

  if (path.startsWith("cari/")) {
    const query = decodeSegment(path.slice("cari/".length));
    if (query === null) return { name: "notFound" };
    return { name: "search", query };
  }

  if (path === "kegemaran" || path === "kegemaran/") return { name: "favorites" };
  if (path === "sejarah" || path === "sejarah/") return { name: "history" };
  if (path === "baru" || path === "baru/") return { name: "new" };
  if (path === "koleksi" || path === "koleksi/") return { name: "collections" };
  if (path.startsWith("koleksi/")) {
    const rest = path.slice("koleksi/".length);
    if (!rest || rest.includes("/")) return { name: "notFound" };
    const id = decodeSegment(rest);
    if (!id) return { name: "notFound" };
    return { name: "collection", id };
  }

  for (const kind of ["folder", "fail"]) {
    const prefix = `${kind}/`;
    if (path.startsWith(prefix)) {
      const rest = path.slice(prefix.length);
      if (!rest || rest.includes("/")) return { name: "notFound" };
      const id = decodeSegment(rest);
      if (!id) return { name: "notFound" };
      return { name: kind === "folder" ? "folder" : "file", id };
    }
  }

  return { name: "notFound" };
}

export function folderHash(id) {
  return `#/folder/${encodeURIComponent(String(id))}`;
}

export function fileHash(id) {
  return `#/fail/${encodeURIComponent(String(id))}`;
}

export function searchHash(query) {
  const trimmed = String(query ?? "").trim();
  return trimmed ? `#/cari/${encodeURIComponent(trimmed)}` : "#/cari";
}

export function collectionHash(id) {
  return `#/koleksi/${encodeURIComponent(String(id))}`;
}
