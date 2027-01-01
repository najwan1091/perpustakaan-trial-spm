// Laluan hash untuk laman statik.
// #/            -> utama
// #/folder/<id> -> paparan folder
// #/fail/<id>   -> pembaca fail (folder induk di belakang)
// #/cari/<q>    -> carian
// #/kegemaran   -> kegemaran
// #/sejarah     -> sejarah bacaan
// #/kelas       -> kelas percuma daripada Google Sheet peribadi
// #/soalan      -> senarai soalan daripada Google Sheet peribadi
// #/countdown   -> countdown peperiksaan SPM
// #/kalendar    -> kalendar acara, warna tarikh dan senarai acara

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
  if (path === "kalendar" || path === "kalendar/") return { name: "calendar" };
  if (path === "kelas" || path === "kelas/") return { name: "kelas" };
  if (path === "soalan" || path === "soalan/") return { name: "soalan" };
  if (path === "countdown" || path === "countdown/") return { name: "countdown" };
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

