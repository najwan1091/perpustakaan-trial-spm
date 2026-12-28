#!/usr/bin/env python3
"""Jana data/library.json daripada folder Google Drive awam.

Guna: python3 scripts/sync.py [--root ID] [--output PATH] [--workers N]
Hanya pustaka standard Python 3 diperlukan.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Callable
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT_FOLDER_ID = "1-3fl7ycsblMvB6URHumuP0WQu-jnNvBU"
ROOT_FOLDER_NAME = "Perpustakaan Trial SPM"
DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / "data" / "library.json"
MANIFEST_VERSION = 1
EMBED_URL = "https://drive.google.com/embeddedfolderview?id={folder_id}#list"
USER_AGENT = (
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36"
)


class SyncError(RuntimeError):
    """Ralat yang menghalang manifest lengkap daripada dijana."""


def natural_sort_key(name: str) -> tuple:
    """Kunci susunan semula jadi: 2024 < 2025 < 2026, kemudian abjad."""
    parts = re.split(r"(\d+)", name.casefold())
    return tuple(int(part) if part.isdigit() else part for part in parts)


def kind_for(mime: str | None, name: str) -> str:
    """Petakan MIME/nama fail kepada jenis pembaca yang disokong laman."""
    mime = (mime or "").lower()
    ext = Path(name).suffix.lower()
    if mime == "application/pdf" or ext == ".pdf":
        return "pdf"
    if mime.startswith("audio/") or ext in {".mp3", ".m4a", ".wav", ".ogg", ".aac"}:
        return "audio"
    if mime.startswith("image/") or ext in {".jpg", ".jpeg", ".png", ".gif", ".webp"}:
        return "image"
    if mime.startswith("application/vnd.google-apps.") or ext in {
        ".ppt", ".pptx", ".odp", ".doc", ".docx", ".xls", ".xlsx", ".odt", ".ods",
    }:
        return "slides"
    return "other"


class _FolderHTMLParser(HTMLParser):
    """Hurai halaman embeddedfolderview kepada entri folder/fail."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.entries: list[dict] = []
        self._entry: dict | None = None
        self._depth = 0
        self._title_parts: list[str] | None = None
        self._title_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr = {key: (value or "") for key, value in attrs}
        classes = set(attr.get("class", "").split())

        if self._entry is None:
            entry_id = attr.get("id", "")
            if tag == "div" and "flip-entry" in classes and entry_id.startswith("entry-"):
                self._entry = {
                    "id": entry_id[len("entry-"):],
                    "name": "",
                    "folder": False,
                    "mime": None,
                    "_href": "",
                    "_title": None,
                }
                self._depth = 1
            return

        if "drive-sprite-folder" in classes:
            self._entry["folder"] = True

        if tag == "div":
            self._depth += 1
            if "flip-entry-title" in classes and self._entry["_title"] is None:
                self._entry["_title"] = []
                self._title_parts = self._entry["_title"]
                self._title_depth = self._depth
        elif tag == "a":
            if not self._entry["_href"]:
                self._entry["_href"] = attr.get("href", "")
                if "/drive/folders/" in self._entry["_href"]:
                    self._entry["folder"] = True
        elif tag == "img":
            match = re.search(
                r"drive-thirdparty\.googleusercontent\.com/16/type/([^?#\"']+)",
                attr.get("src", ""),
            )
            if match and self._entry["mime"] is None:
                self._entry["mime"] = match.group(1)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        if tag == "div":
            self.handle_endtag("div")

    def handle_data(self, data: str) -> None:
        if self._entry is not None and self._title_parts is not None:
            self._title_parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if self._entry is None or tag != "div":
            return
        if self._title_parts is not None and self._depth == self._title_depth:
            self._title_parts = None
            self._title_depth = 0
        self._depth -= 1
        if self._depth <= 0:
            entry = self._entry
            self._entry = None
            self._title_parts = None
            name = "".join(entry["_title"] or []).strip()
            if not name:
                return
            self.entries.append(
                {
                    "id": entry["id"],
                    "name": name,
                    "folder": bool(entry["folder"]),
                    "mime": None if entry["folder"] else entry["mime"],
                }
            )


def parse_entries(html_text: str) -> list[dict]:
    # Halaman folder kosong yang sah masih mempunyai bekas flip-contents.
    # Halaman blokir/consent atau markup yang berubah tidak mempunyainya; anggap sebagai ralat,
    # bukan folder kosong, supaya manifest terakhir yang baik tidak ditimpa.
    if not re.search(r"""id=["']flip-contents["']|class=["'][^"']*\bflip-contents\b""", html_text):
        raise SyncError("Struktur halaman folder tidak dikenali (mungkin disekat atau markup berubah).")
    parser = _FolderHTMLParser()
    parser.feed(html_text)
    parser.close()
    return parser.entries


def http_get(
    folder_id: str,
    *,
    opener: Callable[..., object] = urlopen,
    retries: int = 3,
    sleep: Callable[[float], None] = time.sleep,
    timeout: int = 30,
    backoff: float = 1.0,
) -> str:
    url = EMBED_URL.format(folder_id=quote(folder_id, safe=""))
    last_error: Exception | None = None
    attempts = max(1, retries)
    for attempt in range(1, attempts + 1):
        try:
            request = Request(url, headers={"User-Agent": USER_AGENT})
            with opener(request, timeout=timeout) as response:
                return response.read().decode("utf-8", "replace")
        except Exception as error:  # rangkaian, HTTP, atau baca gagal
            last_error = error
            if attempt < attempts:
                sleep(backoff * attempt)
    raise SyncError(f"Gagal mengambil folder {folder_id}: {last_error}") from last_error


def crawl_folders(
    root_id: str,
    fetch_page: Callable[[str], str],
    max_workers: int = 8,
) -> dict[str, dict]:
    """Rayau folder secara rekursif; hanya thread utama mengubah tree."""
    raw: dict[str, dict] = {
        root_id: {"id": root_id, "name": ROOT_FOLDER_NAME, "parentId": None, "children": []}
    }
    visited = {root_id}
    frontier = [root_id]

    with ThreadPoolExecutor(max_workers=max(1, max_workers)) as pool:
        while frontier:
            futures = {folder_id: pool.submit(fetch_page, folder_id) for folder_id in frontier}
            pages: dict[str, str] = {}
            try:
                for folder_id, future in futures.items():
                    pages[folder_id] = future.result()
            except Exception as error:
                for future in futures.values():
                    future.cancel()
                raise SyncError(f"Gagal merayau folder: {error}") from error

            next_frontier: list[str] = []
            for folder_id in frontier:
                node = raw[folder_id]
                children: list[dict] = []
                for entry in parse_entries(pages[folder_id]):
                    if entry["folder"]:
                        child_id = entry["id"]
                        if child_id in visited:
                            continue
                        visited.add(child_id)
                        raw[child_id] = {
                            "id": child_id,
                            "name": entry["name"],
                            "parentId": folder_id,
                            "children": [],
                        }
                        next_frontier.append(child_id)
                        children.append({"type": "folder", "id": child_id, "name": entry["name"]})
                    else:
                        children.append(
                            {
                                "type": "file",
                                "id": entry["id"],
                                "name": entry["name"],
                                "mime": entry["mime"],
                            }
                        )
                node["children"] = children
            frontier = next_frontier

    return raw


def build_manifest(root_id: str, raw: dict[str, dict], generated_at: str) -> dict:
    folders: dict[str, dict] = {}
    files: dict[str, dict] = {}
    visiting: set[str] = set()

    def visit(folder_id: str) -> tuple[int, int]:
        if folder_id in visiting:
            raise SyncError(f"Kitaran folder dikesan pada {folder_id}")
        if folder_id not in raw:
            raise SyncError(f"Nod folder hilang: {folder_id}")
        visiting.add(folder_id)
        node = raw[folder_id]
        ordered = sorted(
            node["children"],
            key=lambda child: (0 if child["type"] == "folder" else 1, natural_sort_key(child["name"])),
        )
        folder_count = 0
        file_count = 0
        out_children: list[dict] = []
        for child in ordered:
            if child["type"] == "folder":
                child_folders, child_files = visit(child["id"])
                folder_count += 1 + child_folders
                file_count += child_files
                out_children.append({"type": "folder", "id": child["id"]})
            else:
                files[child["id"]] = {
                    "id": child["id"],
                    "name": child["name"],
                    "folderId": folder_id,
                    "mime": child.get("mime"),
                    "kind": kind_for(child.get("mime"), child["name"]),
                }
                file_count += 1
                out_children.append({"type": "file", "id": child["id"]})
        folders[folder_id] = {
            "id": folder_id,
            "name": node["name"],
            "parentId": node.get("parentId"),
            "children": out_children,
            "folderCount": folder_count,
            "fileCount": file_count,
        }
        visiting.remove(folder_id)
        return folder_count, file_count

    visit(root_id)
    return {
        "version": MANIFEST_VERSION,
        "generatedAt": generated_at,
        "rootId": root_id,
        "rootName": raw[root_id]["name"],
        "folders": folders,
        "files": files,
    }


def write_manifest_atomic(path: Path, manifest: dict) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_name(path.name + ".tmp")
    try:
        payload = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + "\n"
        tmp_path.write_text(payload, encoding="utf-8")
        os.replace(tmp_path, path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def sync(
    root_id: str = ROOT_FOLDER_ID,
    output_path: Path = DEFAULT_OUTPUT,
    fetch_page: Callable[[str], str] | None = None,
    now: Callable[[], str] = utc_now_iso,
    max_workers: int = 8,
    allow_reset: bool = False,
) -> tuple[dict, bool]:
    fetch = fetch_page or http_get
    raw = crawl_folders(root_id, fetch, max_workers=max_workers)
    if not allow_reset and not raw.get(root_id, {}).get("children"):
        raise SyncError(
            "Folder akar tiada entri yang sah; manifest sedia ada dikekalkan. "
            "Gunakan --allow-reset jika ini memang disengajakan."
        )
    fresh = build_manifest(root_id, raw, now())
    path = Path(output_path)

    if path.exists():
        try:
            old = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            old = None
        if isinstance(old, dict):
            old_content = {key: value for key, value in old.items() if key != "generatedAt"}
            new_content = {key: value for key, value in fresh.items() if key != "generatedAt"}
            if old_content == new_content:
                return old, False
            if not allow_reset:
                old_files = len(old.get("files") or {})
                new_files = len(fresh.get("files") or {})
                old_folders = len(old.get("folders") or {})
                new_folders = len(fresh.get("folders") or {})
                if old_files and new_files < old_files * 0.5:
                    raise SyncError(
                        f"Bilangan fail menjunam daripada {old_files} kepada {new_files}; "
                        "manifest sedia ada dikekalkan. Gunakan --allow-reset jika ini memang disengajakan."
                    )
                if old_folders > 1 and new_folders < old_folders * 0.5:
                    raise SyncError(
                        f"Bilangan folder menjunam daripada {old_folders} kepada {new_folders}; "
                        "manifest sedia ada dikekalkan. Gunakan --allow-reset jika ini memang disengajakan."
                    )

    write_manifest_atomic(path, fresh)
    return fresh, True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Jana manifest perpustakaan daripada folder Google Drive.")
    parser.add_argument("--root", default=ROOT_FOLDER_ID, help="ID folder akar Google Drive")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Laluan fail manifest")
    parser.add_argument("--workers", type=int, default=8, help="Bilangan pekerja serentak")
    parser.add_argument(
        "--allow-reset",
        action="store_true",
        help="Benarkan manifest kosong atau susut lebih separuh (untuk reset yang disengajakan)",
    )
    args = parser.parse_args(argv)

    try:
        manifest, changed = sync(
            args.root,
            args.output,
            max_workers=args.workers,
            allow_reset=args.allow_reset,
        )
    except (SyncError, OSError) as error:
        print(f"Ralat sync: {error}", file=sys.stderr)
        return 1

    root = manifest["folders"][manifest["rootId"]]
    print(f"Folder: {root['folderCount']} folder, {root['fileCount']} fail")
    print("Manifest dikemas kini." if changed else "Tiada perubahan pada manifest.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
