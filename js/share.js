// Kongsi pautan dan salin pautan fail/folder. Menggunakan Web Share API jika ada,
// dan jatuh balik kepada papan klip (dengan sandaran execCommand untuk pelayar lama).

import { fileHash, folderHash } from "./router.js";

export function itemShareUrl(type, id) {
  const base = String(window.location.href || "").split("#")[0];
  const hash = type === "folder" ? folderHash(id) : fileHash(id);
  return base + hash;
}

export async function copyText(text) {
  const value = String(text ?? "");
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Cuba sandaran di bawah.
  }
  try {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

export async function copyItemLink(type, id) {
  return copyText(itemShareUrl(type, id));
}

/**
 * Kongsi item. Pulangkan "shared", "cancelled", "copied" atau "failed".
 */
export async function shareItem({ type, id, name }) {
  const url = itemShareUrl(type, id);
  const title = name || "Perpustakaan Trial SPM";
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({
        title,
        text: `${title} — Perpustakaan Trial SPM`,
        url,
      });
      return "shared";
    } catch (error) {
      if (error && error.name === "AbortError") return "cancelled";
      // Web Share gagal (contohnya tidak dibenarkan); cuba salin pautan.
    }
  }
  return (await copyText(url)) ? "copied" : "failed";
}
