import io
import json
import re
import threading
import time
import unittest
import wave
from datetime import datetime, timedelta, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

ROOT_ID = "1-3fl7ycsblMvB6URHumuP0WQu-jnNvBU"
TRIAL_SPM = "1T5poi06UB8ujgtodK41F7QsgfD5EaSrm"
YEAR_2025 = "1Smsl1gU4N4xRrI6q49rneuTlyhFgaA5H"
BI_2025 = "1gIwgVxZka4oYWU1JGgtYn04UiwrHy3f9"
SBP_BI_2025 = "1Tjndou4gkUc01quhXIgO729ftVAGx3Ed"
PDF_ID = "1ib7_Z2WLop-WAF5ClXwaVM4zNtIvtkuo"
PDF_NAME = "BI P2 SBP-2025.pdf"
PDF_URL = f"https://drive.usercontent.google.com/download?id={PDF_ID}&export=download"
AUDIO_ID = "1GH_e8CAd_oND2Rfk2U9oZmbbNkCrN4aP"
AUDIO_NAME = "Audio Ujian Mendengar BI KELANTAN 2022.mp3"
AUDIO_URL = f"https://drive.usercontent.google.com/download?id={AUDIO_ID}&export=download"
IMAGE_ID = "17IFaoZZiDwtY6C3a2n0vsZgnzgu9Sz4e"
IMAGE_NAME = "PEMBETULAN.jpg"
IMAGE_URL = f"https://drive.usercontent.google.com/download?id={IMAGE_ID}&export=download"
IMAGE_THUMB_URL = f"https://drive.google.com/thumbnail?id={IMAGE_ID}&sz=w1600"


def make_silent_wav():
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(8000)
        wav.writeframes(b"\x00\x00" * 800)
    return buf.getvalue()


SILENT_WAV = make_silent_wav()


def iso_ago(**kwargs):
    return (datetime.now(timezone.utc) - timedelta(**kwargs)).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def download_url(file_id):
    return f"https://drive.usercontent.google.com/download?id={file_id}&export=download"


def preview_url(file_id):
    return f"https://drive.google.com/file/d/{file_id}/preview"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def make_two_page_pdf():
    """PDF minimum dua halaman untuk menguji pembaca PDF.js tanpa bergantung pada CORS Drive."""
    contents = [
        b"BT /F1 24 Tf 72 700 Td (Halaman 1) Tj ET",
        b"BT /F1 24 Tf 72 700 Td (Halaman 2) Tj ET",
    ]
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(contents[0])).encode() + b" >>\nstream\n" + contents[0] + b"\nendstream",
        b"<< /Length " + str(len(contents[1])).encode() + b" >>\nstream\n" + contents[1] + b"\nendstream",
    ]
    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for index, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{index} 0 obj\n".encode() + body + b"\nendobj\n"
    xref_at = len(out)
    out += f"xref\n0 {len(objects) + 1}\n".encode()
    out += b"0000000000 65535 f \n"
    for offset in offsets[1:]:
        out += f"{offset:010d} 00000 n \n".encode()
    out += (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_at}\n%%EOF\n"
    ).encode()
    return bytes(out)


SAMPLE_PDF = make_two_page_pdf()


def load_manifest():
    return json.loads((ROOT / "data" / "library.json").read_text(encoding="utf-8"))


def resolve_slides_fixture():
    """Pilih fail pembentangan daripada manifest semasa supaya ujian tidak bergantung pada ID tetap."""
    manifest = load_manifest()
    for file_item in manifest["files"].values():
        mime = file_item.get("mime", "")
        name = file_item.get("name", "").lower()
        if "presentation" in mime or name.endswith((".pptx", ".ppt")):
            return file_item["id"], file_item["name"]
    raise AssertionError("Manifest tiada fail pembentangan untuk ujian pratonton")


SLIDES_ID, SLIDES_NAME = resolve_slides_fixture()


def fixture_manifest():
    evil_name = 'A <img src=x onerror="window.__xss=1">'
    return {
        "version": 1,
        "generatedAt": "2026-01-01T00:00:00Z",
        "rootId": "root",
        "rootName": "Fixture",
        "folders": {
            "root": {
                "id": "root", "name": "Fixture", "parentId": None,
                "children": [{"type": "folder", "id": "evil"}],
                "folderCount": 1, "fileCount": 2,
            },
            "evil": {
                "id": "evil", "name": evil_name, "parentId": "root",
                "children": [{"type": "file", "id": "f1"}, {"type": "file", "id": "f2"}],
                "folderCount": 0, "fileCount": 2,
            },
        },
        "files": {
            "f1": {"id": "f1", "name": "a.pdf", "folderId": "evil", "mime": "application/pdf", "kind": "pdf"},
            "f2": {"id": "f2", "name": "a.pdf", "folderId": "evil", "mime": "application/pdf", "kind": "pdf"},
        },
    }


def personal_manifest(
    root_id="root",
    folder_id="uji",
    folder_name="Folder Uji",
    extra_files=None,
    extra_folders=None,
    folder_created_at=None,
    root_folder_created_at=None,
):
    """Manifest kecil untuk menguji ciri peribadi tanpa bergantung pada kandungan Drive sebenar."""
    extra_files = list(extra_files or [])
    extra_folders = list(extra_folders or [])
    file_entries = [{"id": "f1", "name": "a.pdf", "folderId": folder_id, "mime": "application/pdf", "kind": "pdf"}]
    for item in extra_files:
        file_entries.append({
            "id": item["id"],
            "name": item["name"],
            "folderId": folder_id,
            "mime": item.get("mime", "application/pdf"),
            "kind": item.get("kind", "pdf"),
            **({"createdAt": item["createdAt"]} if item.get("createdAt") else {}),
        })
    folder_children = [{"type": "file", "id": item["id"]} for item in file_entries]
    folders = {
        folder_id: {
            "id": folder_id,
            "name": folder_name,
            "parentId": root_id,
            "children": folder_children,
            "folderCount": 0,
            "fileCount": len(file_entries),
            **({"createdAt": folder_created_at} if folder_created_at else {}),
        }
    }
    root_children = [{"type": "folder", "id": folder_id}]
    for item in extra_folders:
        folders[item["id"]] = {
            "id": item["id"],
            "name": item["name"],
            "parentId": root_id,
            "children": [],
            "folderCount": 0,
            "fileCount": 0,
            **({"createdAt": item["createdAt"]} if item.get("createdAt") else {}),
        }
        root_children.append({"type": "folder", "id": item["id"]})
    folders[root_id] = {
        "id": root_id,
        "name": "Perpustakaan Ujian",
        "parentId": None,
        "children": root_children,
        "folderCount": len(folders),
        "fileCount": len(file_entries),
        **({"createdAt": root_folder_created_at} if root_folder_created_at else {}),
    }
    files = {item["id"]: item for item in file_entries}
    return {
        "version": 1,
        "generatedAt": "2026-01-01T00:00:00Z",
        "rootId": root_id,
        "rootName": "Perpustakaan Ujian",
        "folders": folders,
        "files": files,
    }


class UiTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = partial(QuietHandler, directory=str(ROOT))
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.context = self.browser.new_context(viewport={"width": 1280, "height": 800}, service_workers="block")
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self._install_default_exec()

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], "Ralat JavaScript tidak dijangka")

    def open(self, hash_path=""):
        self.page.goto(f"{self.base}/{hash_path}")
        self.page.wait_for_function("() => !document.querySelector('#loading')", timeout=15000)

    def live_payload_for_manifest(self, manifest, folder_id):
        folder = (manifest.get("folders") or {}).get(folder_id)
        if not folder:
            return {"error": "Folder tidak dijumpai."}
        entries = []
        for child in folder.get("children", []):
            if child.get("type") == "folder":
                child_folder = (manifest.get("folders") or {}).get(child["id"], {})
                entry = {
                    "id": child["id"],
                    "name": child_folder.get("name", child.get("name", "")),
                    "type": "folder",
                }
                if isinstance(child_folder.get("folderCount"), (int, float)):
                    entry["folderCount"] = child_folder["folderCount"]
                if isinstance(child_folder.get("fileCount"), (int, float)):
                    entry["fileCount"] = child_folder["fileCount"]
                if child_folder.get("createdAt"):
                    entry["createdAt"] = child_folder["createdAt"]
                entries.append(entry)
            else:
                file_item = (manifest.get("files") or {}).get(child["id"], {})
                entry = {
                    "id": child["id"],
                    "name": file_item.get("name", child.get("name", "")),
                    "type": "file",
                    "mimeType": file_item.get("mime", ""),
                }
                if file_item.get("createdAt"):
                    entry["createdAt"] = file_item["createdAt"]
                if file_item.get("modifiedAt"):
                    entry["modifiedAt"] = file_item["modifiedAt"]
                entries.append(entry)
        payload = {
            "folderId": folder_id,
            "folderName": folder.get("name", ""),
            "entries": entries,
            "fetchedAt": iso_ago(days=0),
        }
        if isinstance(folder.get("folderCount"), (int, float)):
            payload["folderCount"] = folder["folderCount"]
        if isinstance(folder.get("fileCount"), (int, float)):
            payload["fileCount"] = folder["fileCount"]
        return payload

    def stub_live_manifest(self, manifest):
        """Hidangkan respons folder live daripada manifest tertentu; tindakan lain guna laluan sedia ada."""
        def handler(route):
            query = parse_qs(urlsplit(route.request.url).query)
            action = (query.get("action") or [""])[0]
            if action:
                route.fallback()
                return
            current = manifest() if callable(manifest) else manifest
            folder_id = (query.get("id") or [current.get("rootId")])[0]
            payload = self.live_payload_for_manifest(current, folder_id)
            route.fulfill(status=200, content_type="application/json", body=json.dumps(payload))

        self.page.route("**/exec*", handler)

    def _install_default_exec(self):
        manifest = load_manifest()

        def handler(route):
            query = parse_qs(urlsplit(route.request.url).query)
            action = (query.get("action") or [""])[0]
            if action == "recent":
                payload = {"recent": {}, "fetchedAt": iso_ago(days=0)}
            elif action == "popular":
                payload = {"items": [], "fetchedAt": iso_ago(days=0)}
            elif action == "read":
                payload = {"ok": True, "reads": 0, "readAt": iso_ago(days=0)}
            elif action == "kelas":
                payload = {"items": [], "fetchedAt": iso_ago(days=0)}
            elif action == "soalan":
                payload = {"items": [], "fetchedAt": iso_ago(days=0)}
            else:
                folder_id = (query.get("id") or [ROOT_ID])[0]
                payload = self.live_payload_for_manifest(manifest, folder_id)
            route.fulfill(status=200, content_type="application/json", body=json.dumps(payload))

        self.page.route("**/exec*", handler)

    def stub_exec(self, *, recent=None, popular=None, abort_folders=False, calls=None, reads=None, kelas=None, kelas_fail=False, soalan=None, soalan_fail=False):
        """Tiru endpoint Apps Script: recent, popular, read, kelas, soalan dan folder live."""
        recent = recent or {}
        popular_given = popular
        calls = calls if calls is not None else []
        reads = reads if reads is not None else {}
        kelas_items = list(kelas or [])
        soalan_items = list(soalan or [])

        def handler(route):
            url = route.request.url
            calls.append(url)
            query = parse_qs(urlsplit(url).query)
            action = (query.get("action") or [""])[0]
            if action == "recent":
                payload = {"recent": recent, "fetchedAt": iso_ago(days=0)}
            elif action == "popular":
                if popular_given is None:
                    items = [{"id": key, "reads": value} for key, value in reads.items()]
                    items.sort(key=lambda item: (-item["reads"], item["id"]))
                else:
                    items = list(popular_given)
                payload = {"items": items, "fetchedAt": iso_ago(days=0)}
            elif action == "read":
                file_id = (query.get("id") or [""])[0]
                reads[file_id] = reads.get(file_id, 0) + 1
                payload = {"ok": True, "id": file_id, "reads": reads[file_id], "readAt": iso_ago(days=0)}
            elif action == "kelas":
                if kelas_fail:
                    route.abort()
                    return
                payload = {"items": kelas_items, "fetchedAt": iso_ago(days=0)}
            elif action == "soalan":
                if soalan_fail:
                    route.abort()
                    return
                payload = {"items": soalan_items, "fetchedAt": iso_ago(days=0)}
            else:
                if abort_folders:
                    route.abort()
                    return
                folder_id = (query.get("id") or [ROOT_ID])[0]
                payload = self.live_payload_for_manifest(load_manifest(), folder_id)
            route.fulfill(status=200, content_type="application/json", body=json.dumps(payload))

        self.page.route("**/exec*", handler)
        return calls

    def serve_pdf_with_cors(self, pdf_id=PDF_ID):
        """Tiru respons Drive yang membenarkan CORS supaya PDF.js boleh diuji dalam pelayar."""

        def handler(route):
            request = route.request
            headers = {
                "access-control-allow-origin": "*",
                "content-type": "application/pdf",
                "accept-ranges": "bytes",
            }
            range_header = request.headers.get("range")
            if range_header and range_header.startswith("bytes="):
                start_text, _, end_text = range_header[len("bytes="):].partition("-")
                start = int(start_text) if start_text else 0
                end = int(end_text) if end_text else len(SAMPLE_PDF) - 1
                end = min(end, len(SAMPLE_PDF) - 1)
                chunk = SAMPLE_PDF[start:end + 1]
                headers["content-range"] = f"bytes {start}-{end}/{len(SAMPLE_PDF)}"
                headers["content-length"] = str(len(chunk))
                route.fulfill(status=206, headers=headers, body=chunk)
            else:
                headers["content-length"] = str(len(SAMPLE_PDF))
                route.fulfill(status=200, headers=headers, body=SAMPLE_PDF)

        self.page.route(
            f"https://drive.usercontent.google.com/download?id={pdf_id}*",
            handler,
        )

    def wait_pdf_ready(self, timeout=60000):
        self.page.wait_for_selector("#viewer", timeout=15000)
        self.page.wait_for_function(
            """() => {
                const info = document.querySelector('#pdf-page-info');
                const match = info && /^1 \\/ (\\d+)$/.exec(info.textContent.trim());
                return match && Number(match[1]) > 1;
            }""",
            timeout=timeout,
        )
        self.page.wait_for_function(
            """() => [...document.querySelectorAll('canvas.pdf-page-canvas[data-rendered="true"]')]
                .some((canvas) => canvas.width > 0)""",
            timeout=timeout,
        )

    def test_home_lists_root_folders(self):
        manifest = load_manifest()
        root = manifest["folders"][manifest["rootId"]]
        folder_children = [c for c in root["children"] if c["type"] == "folder"]
        self.assertGreater(len(folder_children), 0)
        self.open()
        self.page.wait_for_selector("#home")
        self.assertIn("Perpustakaan Trial SPM", self.page.title())
        cards = self.page.locator("#koleksi-utama a.folder-card")
        self.assertEqual(cards.count(), len(folder_children))
        for child in folder_children:
            card = self.page.locator(f'#koleksi-utama a.folder-card[data-folder-id="{child["id"]}"]')
            self.assertEqual(card.count(), 1)
            self.assertIn(manifest["folders"][child["id"]]["name"], card.inner_text())
        self.assertEqual(self.page.locator("#home a.folder-card").count(), len(folder_children))
        stats = self.page.locator("#statistik").inner_text()
        self.assertIn(f"{len(root['children'])} koleksi", stats)
        self.assertIn(f"{root['folderCount']:,} folder", stats)
        self.assertIn(f"{root['fileCount']:,} fail", stats)
        self.assertEqual(self.page.locator("header.site-header").count(), 1)
        self.assertEqual(self.page.locator("main#app").count(), 1)
        self.assertEqual(self.page.locator("footer").count(), 1)
        overflow = self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
        self.assertFalse(overflow)

    def test_folder_navigation_breadcrumb_and_file_rows(self):
        manifest = load_manifest()
        folders = manifest["folders"]
        root_id = manifest["rootId"]
        # Bina laluan dari folder akar ke folder ujian secara data-driven.
        chain = []
        current = folders[YEAR_2025]
        while current["id"] != root_id:
            chain.append(current)
            current = folders[current["parentId"]]
        chain.reverse()
        self.assertGreaterEqual(len(chain), 2)

        self.open()
        self.page.wait_for_selector("#home")
        for folder in chain[:2]:
            self.page.locator(f'a.folder-card[data-folder-id="{folder["id"]}"]').click()
            self.page.wait_for_function(
                "name => document.querySelector('#folder-view h1')?.textContent === name",
                arg=folder["name"],
            )
        breadcrumb = self.page.locator('nav.breadcrumb[aria-label="Breadcrumb"]')
        self.assertIn("Utama", breadcrumb.inner_text())
        self.page.locator(f'a.folder-card[data-folder-id="{BI_2025}"]').click()
        self.page.wait_for_function(
            "name => document.querySelector('#folder-view h1')?.textContent === name",
            arg=folders[BI_2025]["name"],
        )
        self.page.locator(f'a.folder-card[data-folder-id="{SBP_BI_2025}"]').click()
        self.page.wait_for_function(
            "name => document.querySelector('#folder-view h1')?.textContent === name",
            arg=folders[SBP_BI_2025]["name"],
        )
        self.assertEqual(self.page.locator("#folder-view h1").count(), 1)
        crumb_text = breadcrumb.inner_text()
        for part in ("Utama", *[folder["name"] for folder in chain], folders[BI_2025]["name"], folders[SBP_BI_2025]["name"]):
            self.assertIn(part, crumb_text)
        self.assertEqual(breadcrumb.locator('[aria-current="page"]').inner_text(), folders[SBP_BI_2025]["name"])

        row = self.page.locator(f'.file-row[data-file-id="{PDF_ID}"]')
        self.assertEqual(row.count(), 1)
        self.assertIn(PDF_NAME, row.inner_text())
        download = row.locator(f'button[data-download-id="{PDF_ID}"]')
        self.assertEqual(download.get_attribute("aria-label"), f"Muat turun {PDF_NAME}")

        self.page.go_back()
        self.page.wait_for_function(
            "name => document.querySelector('#folder-view h1')?.textContent === name",
            arg=folders[BI_2025]["name"],
        )

    def test_empty_folder_and_unknown_routes(self):
        manifest = {
            "version": 1,
            "generatedAt": "2026-01-01T00:00:00Z",
            "rootId": "root",
            "rootName": "Fixture",
            "folders": {
                "root": {
                    "id": "root", "name": "Fixture", "parentId": None,
                    "children": [{"type": "folder", "id": "kosong"}],
                    "folderCount": 1, "fileCount": 0,
                },
                "kosong": {
                    "id": "kosong", "name": "Folder Kosong", "parentId": "root",
                    "children": [], "folderCount": 0, "fileCount": 0,
                },
            },
            "files": {},
        }
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(manifest)),
        )
        self.stub_live_manifest(manifest)
        self.open("#/folder/kosong")
        self.page.wait_for_selector("#folder-view")
        self.assertEqual(
            self.page.locator("[data-empty]").inner_text().strip(),
            "Folder ini kosong atau failnya belum dikongsi secara awam.",
        )
        for route, text in (
            ("#/folder/tiada", "Folder tidak dijumpai."),
            ("#/fail/tiada", "Fail tidak dijumpai."),
            ("#/entah", "Halaman tidak dijumpai."),
            ("#/koleksi", "Halaman tidak dijumpai."),
        ):
            self.open(route)
            self.page.wait_for_selector("#not-found")
            self.assertIn(text, self.page.locator("#not-found").inner_text())
        self.page.locator('#not-found a[href="#/"]').click()
        self.page.wait_for_selector("#home")

    def test_invalid_hash_encoding_does_not_throw(self):
        self.open("#/folder/%E0%A4%A")
        self.page.wait_for_selector("#not-found")
        self.assertEqual(self.errors, [])

    def test_manifest_names_are_rendered_as_text(self):
        manifest = fixture_manifest()
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(manifest)),
        )
        self.stub_live_manifest(manifest)
        self.open()
        self.page.wait_for_selector("#home")
        evil_name = manifest["folders"]["evil"]["name"]
        self.assertIn(evil_name, self.page.locator("#koleksi-utama").inner_text())
        self.assertIsNone(self.page.evaluate("window.__xss"))
        self.assertEqual(self.page.locator('#app img[src="x"]').count(), 0)
        self.page.locator('a.folder-card[data-folder-id="evil"]').click()
        self.page.wait_for_selector("#folder-view")
        self.assertIn(evil_name, self.page.locator("#folder-view h1").inner_text())
        self.assertEqual(self.page.locator('.file-row[data-file-id="f1"]').count(), 1)
        self.assertEqual(self.page.locator('.file-row[data-file-id="f2"]').count(), 1)
        self.assertEqual(self.page.locator(".file-row").count(), 2)
        self.assertIsNone(self.page.evaluate("window.__xss"))

    def test_mobile_home_no_horizontal_overflow(self):
        self.context.close()
        self.context = self.browser.new_context(viewport={"width": 360, "height": 740}, service_workers="block")
        self.page = self.context.new_page()
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.open()
        self.page.wait_for_selector("#home")
        overflow = self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
        self.assertFalse(overflow)

    # ---------- Task 3: carian dan penapis jenis ----------

    def test_search_from_home_shows_results_and_paths(self):
        self.open("#/cari")
        self.page.wait_for_selector("#search-view")
        self.page.fill("#search-page-input", "BI P2 SBP-2025")
        self.page.press("#search-page-input", "Enter")
        self.page.wait_for_function("() => location.hash.startsWith('#/cari/')")
        self.assertTrue(self.page.evaluate("location.hash").startswith("#/cari/"))
        self.assertEqual(self.page.input_value("#search-page-input"), "BI P2 SBP-2025")
        first = self.page.locator('.search-result[data-type="file"]').first
        text = first.inner_text()
        self.assertIn(PDF_NAME, text)
        self.assertIn("2025 / BAHASA INGGERIS / SBP", text)
        self.assertEqual(self.page.locator('.search-result[data-type="file"]').count(), 1)
        self.assertIn("1 keputusan", self.page.locator("#search-summary").inner_text())

    def test_search_requires_all_words_and_empty_state(self):
        self.open("#/cari")
        self.page.wait_for_selector("#search-view")
        self.page.fill("#search-page-input", "sejarah 2025")
        self.page.press("#search-page-input", "Enter")
        self.page.wait_for_selector('.search-result[data-type="file"]')
        self.assertGreater(self.page.locator('.search-result[data-type="file"]').count(), 0)

        self.page.fill("#search-page-input", "zzzz tiada")
        self.page.press("#search-page-input", "Enter")
        self.page.wait_for_selector("[data-search-empty]")
        self.assertEqual(
            self.page.locator("[data-search-empty]").inner_text().strip(),
            "Tiada fail sepadan. Cuba nama subjek, tahun atau negeri.",
        )
        self.assertEqual(self.page.locator(".search-result").count(), 0)

    def test_kind_filter_audio(self):
        self.open("#/cari/audio")
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_selector('.search-result[data-type="file"]')
        self.page.locator('button[data-kind-filter="audio"]').click()
        self.assertEqual(self.page.get_attribute('button[data-kind-filter="audio"]', "aria-pressed"), "true")
        self.page.wait_for_function(
            """() => {
                const els = [...document.querySelectorAll('.search-result[data-type="file"]')];
                return els.length > 0 && els.every((el) => el.dataset.kind === 'audio');
            }"""
        )
        audio_count = self.page.locator('.search-result[data-type="file"]').count()
        self.assertEqual(audio_count, 40)

        # Penapis PDF perlu diuji dengan kata kunci yang mempunyai fail PDF.
        self.page.fill("#search-page-input", "kertas")
        self.page.press("#search-page-input", "Enter")
        self.page.wait_for_function("() => location.hash === '#/cari/kertas'")
        self.page.wait_for_selector('.search-result[data-type="file"]')
        self.page.locator('button[data-kind-filter="pdf"]').click()
        self.assertEqual(self.page.get_attribute('button[data-kind-filter="pdf"]', "aria-pressed"), "true")
        self.page.wait_for_function(
            """() => {
                const els = [...document.querySelectorAll('.search-result[data-type="file"]')];
                return els.length > 0 && els.every((el) => el.dataset.kind === 'pdf');
            }"""
        )
        self.assertGreater(self.page.locator('.search-result[data-type="file"]').count(), 0)

    def test_show_more_increases_results(self):
        self.open("#/cari/2025")
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_function(
            "() => document.querySelectorAll('.search-result[data-type=\"file\"]').length === 40"
        )
        summary = self.page.locator("#search-summary").inner_text()
        total = int(re.search(r"([\d,]+) keputusan", summary).group(1).replace(",", ""))
        self.assertGreater(total, 80)
        self.assertEqual(self.page.locator("#search-more").count(), 1)

        self.page.locator("#search-more").click()
        self.page.wait_for_function(
            "() => document.querySelectorAll('.search-result[data-type=\"file\"]').length === 80"
        )
        self.assertEqual(self.page.locator('.search-result[data-type="file"]').count(), 80)

    def test_search_result_folder_opens_folder(self):
        self.open("#/cari/KIMIA BY TOPIC")
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_selector('.search-result[data-type="folder"]')
        first = self.page.locator('.search-result[data-type="folder"]').first
        folder_id = first.get_attribute("data-folder-id")
        folder_name = first.locator(".search-result-name").inner_text()
        first.click()
        self.page.wait_for_selector("#folder-view")
        self.assertEqual(self.page.evaluate("location.hash"), f"#/folder/{folder_id}")
        self.assertEqual(self.page.locator("#folder-view h1").inner_text(), folder_name)

    def test_search_finds_root_collection_without_hardcoded_names(self):
        manifest = load_manifest()
        root = manifest["folders"][manifest["rootId"]]
        child = next(c for c in root["children"] if c["type"] == "folder")
        folder_name = manifest["folders"][child["id"]]["name"]
        self.open("#/cari")
        self.page.wait_for_selector("#search-view")
        self.page.fill("#search-page-input", folder_name)
        self.page.press("#search-page-input", "Enter")
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_function(
            """(folderId) => !!document.querySelector(`.search-result[data-type="folder"][data-folder-id="${folderId}"]`)""",
            arg=child["id"],
            timeout=10000,
        )

    def test_search_updates_live_while_typing(self):
        self.open("#/cari")
        self.page.wait_for_selector("#search-view")
        search_input = self.page.locator("#search-page-input")
        search_input.press_sequentially("sejarah 2025", delay=15)
        self.page.wait_for_selector('.search-result[data-type="file"]', timeout=10000)
        self.assertEqual(self.page.input_value("#search-page-input"), "sejarah 2025")
        self.assertEqual(self.page.evaluate("location.hash"), "#/cari/sejarah%202025")

        # Menulis dalam halaman carian mengekalkan fokus dan mengemas kini keputusan.
        search_input.click()
        search_input.press("Control+A")
        search_input.press_sequentially("kedah", delay=20)
        self.page.wait_for_function("() => location.hash === '#/cari/kedah'", timeout=10000)
        self.page.wait_for_function(
            "() => [...document.querySelectorAll('.search-result-name')].some((el) => /kedah/i.test(el.textContent))",
            timeout=10000,
        )
        self.assertEqual(
            self.page.evaluate("document.activeElement && document.activeElement.id"),
            "search-page-input",
        )

    # ---------- Fasa 1: penapis metadata dan susunan carian ----------

    def await_search_results(self):
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_selector('.search-result[data-type="file"]', timeout=15000)

    def open_search_filters(self):
        button = self.page.locator('button[data-search-filters]')
        self.assertEqual(button.count(), 1)
        button.click()
        self.page.wait_for_selector('select[data-filter="subject"]', timeout=5000)

    def first_file_with_metadata(self):
        return self.page.evaluate(
            """() => {
                const rows = [...document.querySelectorAll('.search-result[data-type="file"]')];
                const fields = ['subject', 'state', 'year', 'material', 'category'];
                const complete = rows.find((row) => fields.every((key) => row.dataset[key]));
                const row = complete || rows[0];
                if (!row) return null;
                const info = { id: row.dataset.fileId || '' };
                for (const key of fields) info[key] = row.dataset[key] || '';
                return info;
            }"""
        )

    def wait_filters_apply(self, selected):
        self.page.wait_for_function(
            """(selected) => {
                const rows = [...document.querySelectorAll('.search-result')];
                if (rows.length === 0) return false;
                return Object.entries(selected).every(([key, value]) => rows.every(
                    (row) => !value || (row.dataset[key] || '') === value
                ));
            }""",
            arg=selected,
            timeout=15000,
        )

    def test_search_filters_are_derived_from_data_and_combine(self):
        self.open("#/cari/kedah")
        self.await_search_results()
        self.open_search_filters()
        for field in ("subject", "state", "year", "material", "category"):
            select = self.page.locator(f'select[data-filter="{field}"]')
            self.assertEqual(select.count(), 1, f"Select penapis {field} tiada")
            options = select.locator("option")
            self.assertGreater(options.count(), 1, f"Penapis {field} tiada pilihan data")
            self.assertEqual(options.first.get_attribute("value"), "")
        info = self.first_file_with_metadata()
        self.assertIsNotNone(info)
        selected = {}
        for field in ("subject", "state", "year", "material", "category"):
            value = info[field]
            self.assertTrue(value, f"Hasil carian tiada metadata {field}")
            self.page.select_option(f'select[data-filter="{field}"]', value)
            selected[field] = value
            self.wait_filters_apply(selected)
        self.assertGreater(self.page.locator('.search-result[data-type="file"]').count(), 0)

    def test_search_filter_only_without_query_and_reset(self):
        self.open("#/cari")
        self.page.wait_for_selector("#search-view")
        self.open_search_filters()
        year_select = self.page.locator('select[data-filter="year"]')
        year_value = year_select.locator('option[value]:not([value=""])').first.get_attribute("value")
        self.assertTrue(year_value)
        year_select.select_option(year_value)
        self.wait_filters_apply({"year": year_value})
        self.assertGreater(self.page.locator('.search-result[data-type="file"]').count(), 0)

        reset = self.page.locator('button[data-filter-reset]')
        self.assertEqual(reset.count(), 1)
        reset.click()
        self.page.wait_for_selector("[data-search-initial]")
        self.assertEqual(self.page.locator('select[data-filter="year"]').input_value(), "")
        self.assertEqual(self.page.locator("select[data-sort]").input_value(), "relevance")

    def test_search_subject_year_state_query_matches_metadata(self):
        self.open("#/cari/kedah")
        self.await_search_results()
        info = self.first_file_with_metadata()
        self.assertTrue(info and info["subject"] and info["year"] and info["state"])
        query = f"{info['subject']} {info['year']} {info['state']}"
        input_el = self.page.locator("#search-page-input")
        input_el.fill(query)
        input_el.press("Enter")
        self.page.wait_for_function("() => location.hash.startsWith('#/cari/')")
        self.await_search_results()
        self.wait_filters_apply({
            "year": info["year"],
            "state": info["state"],
        })
        self.assertEqual(
            self.page.locator(f'.search-result[data-file-id="{info["id"]}"]').count(),
            1,
            "Fail sasaran hilang selepas carian gabungan subjek + tahun + negeri",
        )
        # Semua hasil mesti mengandungi setiap perkataan carian merentas metadata atau laluan.
        query_tokens = [token.lower() for token in query.split()]
        result_texts = self.page.locator(".search-result").all_inner_texts()
        for text in result_texts:
            haystack = text.lower()
            for token in query_tokens:
                self.assertIn(token, haystack)

    def test_search_sort_az_and_newest(self):
        self.open("#/cari/trial")
        self.await_search_results()
        self.open_search_filters()
        sort = self.page.locator("select[data-sort]")
        self.assertEqual(sort.count(), 1)
        sort.select_option("az")
        self.page.wait_for_function(
            """() => {
                const names = [...document.querySelectorAll('.search-result[data-type="file"] .search-result-name')]
                    .map((el) => el.textContent || '');
                return names.length > 1 && names.every((name, i) =>
                    i === 0 || names[i - 1].localeCompare(name, 'ms', { sensitivity: 'base', numeric: true }) <= 0
                );
            }""",
            timeout=15000,
        )
        self.page.locator("select[data-sort]").select_option("newest")
        self.page.wait_for_function(
            """() => {
                const years = [...document.querySelectorAll('.search-result[data-type="file"]')]
                    .map((row) => Number(row.dataset.year) || 0);
                return years.some((year) => year > 0) && years.every((year, i) =>
                    i === 0 || (years[i - 1] || 0) >= year
                );
            }""",
            timeout=15000,
        )

    # ---------- Fasa 2: kegemaran, koleksi, sejarah dan label BARU ----------

    def test_favorites_file_and_folder_persist_and_remove(self):
        self.open(f"#/folder/{SBP_BI_2025}")
        self.page.wait_for_selector("#folder-view")
        file_row = self.page.locator(f'.file-row[data-file-id="{PDF_ID}"]')
        file_row.locator(".file-menu-btn").click()
        file_btn = file_row.locator(
            f'button[data-favorite-toggle][data-item-type="file"][data-item-id="{PDF_ID}"]'
        )
        self.assertEqual(file_btn.count(), 1)
        self.assertEqual(file_btn.get_attribute("aria-pressed"), "false")
        file_btn.click()
        self.page.wait_for_function(
            """(id) => document.querySelector(
                `button[data-favorite-toggle][data-item-type="file"][data-item-id="${id}"]`
            )?.getAttribute('aria-pressed') === 'true'""",
            arg=PDF_ID,
        )
        folder_btn = self.page.locator(
            f'button[data-favorite-toggle][data-item-type="folder"][data-item-id="{SBP_BI_2025}"]'
        )
        self.assertEqual(folder_btn.count(), 1)
        folder_btn.click()
        self.page.wait_for_function(
            """(id) => document.querySelector(
                `button[data-favorite-toggle][data-item-type="folder"][data-item-id="${id}"]`
            )?.getAttribute('aria-pressed') === 'true'""",
            arg=SBP_BI_2025,
        )

        self.page.locator('a[href="#/kegemaran"]').first.click()
        self.page.wait_for_selector("#favorites-view")
        self.assertEqual(self.page.locator(f'.saved-item[data-item-id="{PDF_ID}"]').count(), 1)
        self.assertEqual(self.page.locator(f'.saved-item[data-item-id="{SBP_BI_2025}"]').count(), 1)

        self.page.reload()
        self.page.wait_for_selector("#favorites-view")
        self.assertEqual(self.page.locator(f'.saved-item[data-item-id="{PDF_ID}"]').count(), 1)
        self.assertEqual(self.page.locator(f'.saved-item[data-item-id="{SBP_BI_2025}"]').count(), 1)

        self.page.locator(
            f'.saved-item[data-item-id="{PDF_ID}"] button[data-favorite-toggle]'
        ).click()
        self.page.wait_for_function(
            """(id) => !document.querySelector(`.saved-item[data-item-id="${id}"]`)""",
            arg=PDF_ID,
        )
        self.assertEqual(self.page.locator(f'.saved-item[data-item-id="{SBP_BI_2025}"]').count(), 1)

    def test_reading_history_records_dedupes_and_clear(self):
        self.open(f"#/fail/{SLIDES_ID}")
        self.page.wait_for_selector("#viewer")
        self.open(f"#/fail/{SLIDES_ID}")
        self.page.wait_for_selector("#viewer")
        self.open("#/sejarah")
        self.page.wait_for_selector("#history-view")
        item = self.page.locator(f'.saved-item[data-item-id="{SLIDES_ID}"]')
        self.assertEqual(item.count(), 1)
        self.assertIn(SLIDES_NAME, item.inner_text())

        self.page.reload()
        self.page.wait_for_selector("#history-view")
        self.assertEqual(self.page.locator(f'.saved-item[data-item-id="{SLIDES_ID}"]').count(), 1)

        self.page.locator("#history-clear").click()
        self.page.wait_for_selector("#history-view [data-empty]")
        self.assertEqual(self.page.locator(".saved-item").count(), 0)

    def test_new_items_use_drive_created_time_and_expire_after_seven_days(self):
        self.stub_exec(recent={})
        recent_at = iso_ago(days=1)
        old_at = iso_ago(days=8)
        payload = {"data": personal_manifest(
            folder_created_at=old_at,
            extra_files=[
                {"id": "f2", "name": "fail-baharu.pdf", "createdAt": recent_at},
                {"id": "f3", "name": "fail-lama.pdf", "createdAt": old_at},
            ],
            extra_folders=[
                {"id": "folder-baharu", "name": "Folder Baharu", "createdAt": recent_at},
                {"id": "folder-lama", "name": "Folder Lama", "createdAt": old_at},
            ],
        )}

        def manifest_handler(route):
            route.fulfill(status=200, content_type="application/json", body=json.dumps(payload["data"]))

        self.page.route("**/data/library.json", manifest_handler)
        self.stub_live_manifest(lambda: payload["data"])
        self.open("#/folder/uji")
        self.page.wait_for_selector('.file-row[data-file-id="f2"]')
        # Fail baharu dilabel NEW; fail lama dan folder lama (tanpa anak baharu) tidak.
        self.assertEqual(
            self.page.locator('.file-row[data-file-id="f2"] [data-new-badge]').inner_text().strip(),
            "NEW",
        )
        self.assertEqual(self.page.locator('.file-row[data-file-id="f1"] [data-new-badge]').count(), 0)
        self.assertEqual(self.page.locator('.file-row[data-file-id="f3"] [data-new-badge]').count(), 0)
        # Folder uji dicipta lama tetapi mempunyai fail baharu -> dipaparkan NEW pada pengepala folder.
        self.assertEqual(self.page.locator('#folder-view .folder-head [data-new-badge]').inner_text().strip(), "NEW")

        # Folder yang mempunyai fail baharu turut dilabel NEW pada kad folder utama.
        self.open("#/")
        self.page.wait_for_selector("#home")
        folder_uji = self.page.locator('a.folder-card[data-folder-id="uji"]')
        self.assertEqual(folder_uji.locator("[data-new-badge]").inner_text().strip(), "NEW")
        folder_baru = self.page.locator('a.folder-card[data-folder-id="folder-baharu"]')
        self.assertEqual(folder_baru.locator("[data-new-badge]").inner_text().strip(), "NEW")
        self.assertEqual(self.page.locator('a.folder-card[data-folder-id="folder-lama"] [data-new-badge]').count(), 0)

        # Carian juga memaparkan NEW pada fail dan folder yang sama.
        self.open("#/cari/a")
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_selector('.search-result[data-file-id="f2"]')
        self.assertEqual(
            self.page.locator('.search-result[data-file-id="f2"] [data-new-badge]').inner_text().strip(),
            "NEW",
        )
        self.assertEqual(self.page.locator('.search-result[data-file-id="f1"] [data-new-badge]').count(), 0)
        self.assertEqual(self.page.locator('.search-result[data-file-id="f3"] [data-new-badge]').count(), 0)
        folder_result = self.page.locator('.search-result[data-type="folder"][data-folder-id="uji"]')
        self.assertEqual(folder_result.locator("[data-new-badge]").inner_text().strip(), "NEW")
        old_folder_result = self.page.locator('.search-result[data-type="folder"][data-folder-id="folder-lama"]')
        self.assertEqual(old_folder_result.locator("[data-new-badge]").count(), 0)

        # Pengguna lain (storan setempat kosong) melihat label yang sama.
        self.page.evaluate("() => localStorage.clear()")
        self.page.reload()
        self.page.wait_for_selector('.search-result[data-file-id="f2"]')
        self.assertEqual(
            self.page.locator('.search-result[data-file-id="f2"] [data-new-badge]').inner_text().strip(),
            "NEW",
        )

        # Luput selepas fail dicipta lebih 7 hari lalu (masa Drive, bukan baseline pelayar).
        payload["data"] = personal_manifest(
            folder_created_at=old_at,
            extra_files=[
                {"id": "f2", "name": "fail-baharu.pdf", "createdAt": old_at},
                {"id": "f3", "name": "fail-lama.pdf", "createdAt": old_at},
            ],
            extra_folders=[
                {"id": "folder-baharu", "name": "Folder Baharu", "createdAt": old_at},
                {"id": "folder-lama", "name": "Folder Lama", "createdAt": old_at},
            ],
        )
        self.open("#/folder/uji")
        self.page.reload()
        self.page.wait_for_selector('.file-row[data-file-id="f2"]')
        self.assertEqual(self.page.locator("[data-new-badge]").count(), 0)

        # Halaman "Baru ditambah" telah dibuang.
        self.open("#/baru")
        self.page.wait_for_selector("#not-found")

    def test_root_switch_existing_items_are_not_marked_new(self):
        self.stub_exec(recent={})
        payload = {"data": personal_manifest()}

        def manifest_handler(route):
            route.fulfill(status=200, content_type="application/json", body=json.dumps(payload["data"]))

        self.page.route("**/data/library.json", manifest_handler)

        def live_handler(route):
            query = parse_qs(urlsplit(route.request.url).query)
            action = (query.get("action") or [""])[0]
            if action:
                route.fallback()
                return
            folder_id = (query.get("id") or [payload["data"]["rootId"]])[0]
            route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(self.live_payload_for_manifest(payload["data"], folder_id)),
            )

        self.page.route("**/exec*", live_handler)
        self.open("#/folder/uji")
        self.page.wait_for_selector('.file-row[data-file-id="f1"]')
        self.assertEqual(self.page.locator("[data-new-badge]").count(), 0)

        # Tukar kepada root baharu dengan fail/folder sedia ada yang berbeza ID.
        payload["data"] = personal_manifest(
            root_id="root-baharu",
            folder_id="uji-baharu",
            folder_name="Folder Root Baharu",
        )
        self.open("#/")
        self.page.reload()
        self.page.wait_for_selector("#home")
        self.assertEqual(self.page.locator("[data-new-badge]").count(), 0)
        self.open("#/folder/uji-baharu")
        self.page.wait_for_selector('.file-row[data-file-id="f1"]')
        self.assertEqual(self.page.locator("[data-new-badge]").count(), 0)
        self.assertFalse(self.page.evaluate("() => Object.keys(localStorage).some((key) => key.includes('inventory'))"))

    def test_live_new_entries_get_new_badge_from_drive_created_time(self):
        self.stub_exec(recent={})
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(personal_manifest()),
            ),
        )
        live = {
            "folderId": "uji",
            "folderName": "Folder Uji",
            "entries": [
                {"id": "f1", "name": "a.pdf", "type": "file", "mimeType": "application/pdf",
                 "createdAt": iso_ago(days=30), "modifiedAt": iso_ago(days=30)},
                {"id": "live-new", "name": "live-baharu.pdf", "type": "file",
                 "mimeType": "application/pdf", "createdAt": iso_ago(days=1),
                 "modifiedAt": iso_ago(days=1)},
                {"id": "live-folder", "name": "Folder Live Baharu", "type": "folder",
                 "createdAt": iso_ago(days=1)},
            ],
            "fetchedAt": iso_ago(days=0),
        }
        self.page.route(
            "**/exec?id=*",
            lambda route: route.fulfill(
                status=200, content_type="application/json", body=json.dumps(live)
            ),
        )
        self.open("#/folder/uji")
        self.page.wait_for_selector('.file-row[data-file-id="live-new"]', timeout=15000)
        self.assertEqual(
            self.page.locator('.file-row[data-file-id="live-new"] [data-new-badge]').inner_text().strip(),
            "NEW",
        )
        self.assertEqual(self.page.locator('.file-row[data-file-id="f1"] [data-new-badge]').count(), 0)
        folder_card = self.page.locator('a.folder-card[data-folder-id="live-folder"]')
        self.assertEqual(folder_card.locator("[data-new-badge]").inner_text().strip(), "NEW")
        self.assertEqual(self.page.locator('#folder-view .folder-head [data-new-badge]').inner_text().strip(), "NEW")

    def test_new_items_from_apps_script_recent_endpoint_are_shared(self):
        recent_at = iso_ago(days=1)
        calls = self.stub_exec(recent={"f2": recent_at, "uji": recent_at, "folder-baharu": recent_at})
        manifest = personal_manifest(
            extra_files=[{"id": "f2", "name": "fail-baharu.pdf"}],
            extra_folders=[{"id": "folder-baharu", "name": "Folder Baharu"}],
        )
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(manifest),
            ),
        )
        self.stub_live_manifest(manifest)
        self.open("#/folder/uji")
        self.page.wait_for_selector('.file-row[data-file-id="f2"] [data-new-badge]')
        self.assertEqual(
            self.page.locator('.file-row[data-file-id="f2"] [data-new-badge]').inner_text().strip(),
            "NEW",
        )
        self.assertEqual(self.page.locator('.file-row[data-file-id="f1"] [data-new-badge]').count(), 0)
        self.assertTrue(any("action=recent" in url for url in calls))

        self.open("#/")
        self.page.wait_for_selector('a.folder-card[data-folder-id="uji"] [data-new-badge]')
        self.assertEqual(
            self.page.locator('a.folder-card[data-folder-id="folder-baharu"] [data-new-badge]').inner_text().strip(),
            "NEW",
        )
        self.open("#/cari/a")
        self.page.wait_for_selector('.search-result[data-file-id="f2"] [data-new-badge]')
        folder_result = self.page.locator('.search-result[data-type="folder"][data-folder-id="uji"]')
        self.assertEqual(folder_result.locator("[data-new-badge]").inner_text().strip(), "NEW")

        # Pengguna lain (localStorage kosong) tetap melihat label NEW yang sama.
        self.page.evaluate("() => localStorage.clear()")
        self.page.reload()
        self.page.wait_for_selector('.search-result[data-file-id="f2"] [data-new-badge]')
        self.assertEqual(
            self.page.locator('.search-result[data-file-id="f2"] [data-new-badge]').inner_text().strip(),
            "NEW",
        )

    def test_personal_pages_mobile_no_overflow(self):
        self.context.close()
        self.context = self.browser.new_context(viewport={"width": 360, "height": 740}, service_workers="block")
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        for route, selector in (
            ("#/kegemaran", "#favorites-view"),
            ("#/sejarah", "#history-view"),
        ):
            self.open(route)
            self.page.wait_for_selector(selector)
            overflow = self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
            self.assertFalse(overflow, f"overflow mendatar pada laluan {route!r}")
        self.assertEqual(self.errors, [])

    # ---------- Fasa 3B: menu bawah, butang kembali dan label NEW ----------

    def test_header_cleaned_and_bottom_nav_active_pill(self):
        self.stub_exec(recent={})
        self.open()
        self.page.wait_for_selector("#home")
        # Tab atas dan carian pengepala dibuang.
        self.assertEqual(self.page.locator(".personal-nav").count(), 0)
        self.assertEqual(self.page.locator("header.site-header input").count(), 0)
        self.assertEqual(self.page.locator("header.site-header .site-search, header.site-header .site-search-button, header.site-header .site-search-mobile").count(), 0)
        self.assertEqual(self.page.locator("a[href='#/baru']").count(), 0)

        nav = self.page.locator("nav.bottom-nav")
        self.assertEqual(nav.count(), 1)
        self.assertEqual(self.page.evaluate("getComputedStyle(document.querySelector('nav.bottom-nav')).position"), "fixed")
        labels = [text.strip() for text in nav.locator(".bottom-nav-label").all_inner_texts()]
        self.assertEqual(labels, ["Utama", "Kelas", "Cari", "Soalan", "Kalendar"])
        self.assertEqual(self.page.locator("a[href='#/koleksi'], #nav-koleksi").count(), 0)
        self.assertEqual(self.page.locator("header.site-header #theme-toggle").count(), 1)
        self.assertEqual(self.page.locator("nav.bottom-nav #theme-toggle").count(), 0)
        self.assertEqual(self.page.locator("#nav-kalendar").count(), 1)
        # Kegemaran dan Sejarah kini menjadi butang pintasan di pengepala.
        self.assertEqual(self.page.locator("header.site-header #header-favorites").count(), 1)
        self.assertEqual(self.page.locator("header.site-header #header-history").count(), 1)
        self.assertEqual(nav.locator("a[href='#/kegemaran'], a[href='#/sejarah']").count(), 0)

        def assert_active(selector):
            self.page.wait_for_function(
                "(sel) => document.querySelector(sel)?.getAttribute('aria-current') === 'page'",
                arg=selector,
            )
            active = self.page.locator(selector)
            self.assertIn("is-active", active.get_attribute("class") or "")
            if "header-action" not in (active.get_attribute("class") or ""):
                self.assertNotEqual(active.evaluate("(el) => getComputedStyle(el).backgroundColor"), "rgba(0, 0, 0, 0)")

        assert_active("#nav-utama")
        self.page.locator("#header-favorites").click()
        self.page.wait_for_selector("#favorites-view")
        assert_active("#header-favorites")
        self.assertNotEqual(self.page.locator("#nav-utama").get_attribute("aria-current"), "page")

        self.page.locator("#header-history").click()
        self.page.wait_for_selector("#history-view")
        assert_active("#header-history")

        self.page.locator("#nav-kelas").click()
        self.page.wait_for_selector("#kelas-view")
        assert_active("#nav-kelas")

        self.page.locator("a.bottom-nav-fab").click()
        self.page.wait_for_selector("#search-view")
        assert_active("a.bottom-nav-fab")

        self.page.locator("#nav-soalan").click()
        self.page.wait_for_selector("#soalan-view")
        assert_active("#nav-soalan")

        self.page.locator("#nav-kalendar").click()
        self.page.wait_for_selector("#calendar-view")
        assert_active("#nav-kalendar")
        # Countdown ialah tab dalam halaman Kalendar.
        self.page.locator('[data-workspace-tab="countdown"]').click()
        self.page.wait_for_selector("#countdown-view")
        assert_active("#nav-kalendar")

        self.page.locator("#nav-utama").click()
        self.page.wait_for_selector("#home")
        assert_active("#nav-utama")

    def test_bottom_nav_does_not_cover_content_on_phone_and_supports_dark_mode(self):
        self.context.close()
        self.context = self.browser.new_context(viewport={"width": 360, "height": 740}, service_workers="block")
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.open()
        self.page.wait_for_selector("#home")
        self.assertEqual(self.page.locator("nav.bottom-nav").count(), 1)
        overflow = self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
        self.assertFalse(overflow)
        self.page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
        self.page.wait_for_timeout(100)
        clearances = self.page.evaluate(
            """() => {
                const nav = document.querySelector('nav.bottom-nav').getBoundingClientRect();
                const footer = document.querySelector('footer.site-footer').getBoundingClientRect();
                return { navTop: nav.top, footerBottom: footer.bottom };
            }"""
        )
        self.assertLessEqual(clearances["footerBottom"], clearances["navTop"] + 1, "menu bawah menutup kandungan")

        light_bg = self.page.locator("nav.bottom-nav").evaluate("(el) => getComputedStyle(el).backgroundColor")
        self.page.emulate_media(color_scheme="dark")
        self.page.wait_for_function(
            "(light) => getComputedStyle(document.querySelector('nav.bottom-nav')).backgroundColor !== light",
            arg=light_bg,
        )
        self.assertEqual(self.errors, [])

    def test_back_button_on_non_home_pages_and_phone_back(self):
        self.stub_exec(recent={})
        self.open()
        self.page.wait_for_selector("#home")
        self.assertEqual(self.page.locator("#back-nav").get_attribute("hidden"), "")

        # Pautan terus (dokumen baharu): butang kembali naik ke folder induk, kemudian ke folder seterusnya.
        self.page.goto("about:blank")
        self.open(f"#/folder/{SBP_BI_2025}")
        self.page.wait_for_selector("#folder-view")
        back = self.page.locator("#back-button")
        self.assertTrue(back.is_visible())
        self.assertEqual(back.inner_text().strip(), "← Kembali")
        back.click()
        self.page.wait_for_function("(h) => location.hash === h", arg=f"#/folder/{BI_2025}")
        self.page.wait_for_function("(h) => location.hash === h", arg=f"#/folder/{BI_2025}")
        back.click()
        self.page.wait_for_function("(h) => location.hash === h", arg=f"#/folder/{YEAR_2025}")
        self.assertEqual(self.page.locator("#back-nav").get_attribute("hidden"), None)

        # Halaman carian langsung: kembali ke Utama dan butang kembali tersembunyi.
        self.page.goto("about:blank")
        self.open("#/cari/audio")
        self.page.wait_for_selector("#search-view")
        self.assertEqual(back.inner_text().strip(), "← Kembali")
        back.click()
        self.page.wait_for_selector("#home")
        self.assertEqual(self.page.locator("#back-nav").get_attribute("hidden"), "")

        # Halaman ruang saya langsung: kembali ke Utama.
        for route, selector in (("#/kegemaran", "#favorites-view"), ("#/sejarah", "#history-view")):
            self.page.goto("about:blank")
            self.open(route)
            self.page.wait_for_selector(selector)
            self.assertTrue(back.is_visible(), route)
            back.click()
            self.page.wait_for_selector("#home")

        # Dalam aplikasi: Utama -> TRIAL SPM -> 2025; butang kembali dan butang back telefon (go_back) berfungsi.
        self.page.goto("about:blank")
        self.open()
        self.page.wait_for_selector("#home")
        self.page.locator(f'a.folder-card[data-folder-id="{TRIAL_SPM}"]').click()
        self.page.wait_for_function("(h) => location.hash === h", arg=f"#/folder/{TRIAL_SPM}")
        self.page.locator(f'a.folder-card[data-folder-id="{YEAR_2025}"]').click()
        self.page.wait_for_function("(h) => location.hash === h", arg=f"#/folder/{YEAR_2025}")
        self.page.locator("#back-button").click()
        self.page.wait_for_function("(h) => location.hash === h", arg=f"#/folder/{TRIAL_SPM}")
        self.page.locator("#back-button").click()
        self.page.wait_for_selector("#home")
        self.assertTrue(self.page.evaluate("location.hash === '' || location.hash === '#/'"))

        self.page.locator(f'a.folder-card[data-folder-id="{TRIAL_SPM}"]').click()
        self.page.wait_for_function("(h) => location.hash === h", arg=f"#/folder/{TRIAL_SPM}")
        self.page.locator(f'a.folder-card[data-folder-id="{YEAR_2025}"]').click()
        self.page.wait_for_function("(h) => location.hash === h", arg=f"#/folder/{YEAR_2025}")
        self.page.go_back()
        self.page.wait_for_function("(h) => location.hash === h", arg=f"#/folder/{TRIAL_SPM}")
        self.page.go_back()
        self.page.wait_for_selector("#home")

    # ---------- Fasa 4: jumlah bacaan dan Paling popular melalui Apps Script ----------

    def test_popular_sort_read_counts_and_record_read_via_apps_script(self):
        reads = {"f1": 2, "f2": 9}
        calls = self.stub_exec(recent={}, popular=None, reads=reads)
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(personal_manifest(extra_files=[
                    {"id": "f2", "name": "fail-dua.pdf"},
                    {"id": "f3", "name": "fail-tiga.pdf"},
                ])),
            ),
        )
        self.open("#/cari/pdf")
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_selector('.search-result[data-type="file"]')
        self.open_search_filters()

        sort_select = self.page.locator("select[data-sort]")
        options = sort_select.locator("option")
        self.assertIn("popular", [options.nth(i).get_attribute("value") for i in range(options.count())])
        self.assertEqual(sort_select.locator('option[value="popular"]').inner_text().strip(), "Paling popular")
        self.assertTrue(any("action=popular" in url for url in calls))

        # Susunan Paling popular ikut jumlah bacaan pusat (f2=9, f1=2, f3 tiada bacaan).
        sort_select.select_option("popular")
        self.page.wait_for_function(
            """() => Array.from(document.querySelectorAll('.search-result[data-type="file"]'))
                .map((el) => el.dataset.fileId).join(',') === 'f2,f1,f3'"""
        )
        self.assertEqual(
            self.page.locator('.search-result[data-file-id="f2"] [data-read-count]').inner_text().strip(),
            "9 bacaan",
        )
        self.assertEqual(
            self.page.locator('.search-result[data-file-id="f1"] [data-read-count]').inner_text().strip(),
            "2 bacaan",
        )
        # Fail tanpa bacaan tidak memaparkan kiraan palsu.
        self.assertEqual(self.page.locator('.search-result[data-file-id="f3"] [data-read-count]').count(), 0)

        # Membuka fail direkodkan ke Apps Script (action=read), bukan localStorage.
        before = [url for url in calls if "action=read" in url]
        self.assertEqual(before, [])
        self.page.locator('.search-result[data-file-id="f1"]').click()
        self.page.wait_for_selector("#viewer")
        self.page.wait_for_function("() => true")
        self.page.wait_for_timeout(500)
        read_calls = [url for url in calls if "action=read" in url and "id=f1" in url]
        self.assertEqual(len(read_calls), 1)
        self.assertEqual(reads["f1"], 3)
        self.page.locator("#viewer-close").click()
        self.page.wait_for_selector("#viewer", state="detached")
        self.page.wait_for_function(
            "() => document.querySelector('.search-result[data-file-id=\"f1\"] [data-read-count]')?.textContent.trim() === '3 bacaan'"
        )

        # Pengguna lain (storan setempat kosong) tetap nampak kiraan pusat yang sama.
        self.page.evaluate("() => localStorage.clear()")
        self.assertEqual(
            self.page.evaluate("() => Object.keys(localStorage).filter((key) => /read|popular|count/i.test(key))"),
            [],
        )

        # Bukti kiraan bukan daripada localStorage: muat semula masih dapat 3 bacaan daripada Apps Script.
        self.page.reload()
        self.page.wait_for_selector("#search-view")
        self.open_search_filters()
        self.page.locator("select[data-sort]").select_option("popular")
        self.page.wait_for_function(
            "() => document.querySelector('.search-result[data-file-id=\"f1\"] [data-read-count]')?.textContent.trim() === '3 bacaan'"
        )

    def test_popular_sort_falls_back_gracefully_when_apps_script_unavailable(self):
        self.page.route("**/exec*", lambda route: route.abort())
        self.open("#/cari/sejarah 2025")
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_selector('.search-result[data-type="file"]')
        self.open_search_filters()
        sort_select = self.page.locator("select[data-sort]")
        sort_select.select_option("popular")
        self.page.wait_for_selector('.search-result[data-type="file"]')
        self.assertEqual(sort_select.input_value(), "popular")
        self.assertEqual(self.page.locator("[data-read-count]").count(), 0)
        self.assertEqual(self.errors, [])

    # ---------- Fasa 3: kongsi, salin pautan dan mod gelap ----------

    def _stub_share_apis(self, with_native_share=True):
        self.page.add_init_script(
            """
            window.__shared = [];
            window.__copied = [];
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { writeText: async (text) => { window.__copied.push(text); } },
            });
            if (%s) {
                Object.defineProperty(navigator, 'share', {
                    configurable: true,
                    value: async (data) => { window.__shared.push(data); },
                });
            } else {
                Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
            }
            """
            % ("true" if with_native_share else "false")
        )

    def test_file_share_copy_link_and_viewer_actions(self):
        self._stub_share_apis(with_native_share=True)
        self.open(f"#/folder/{SBP_BI_2025}")
        self.page.wait_for_selector(f'.file-row[data-file-id="{PDF_ID}"]')

        row = self.page.locator(f'.file-row[data-file-id="{PDF_ID}"]')
        row.locator(".file-menu-btn").click()
        copy_btn = row.locator(
            f'button[data-copy-type="file"][data-copy-id="{PDF_ID}"]'
        )
        self.assertEqual(copy_btn.count(), 1)
        copy_btn.click()
        self.page.wait_for_function("() => window.__copied.length === 1")
        expected = self.page.evaluate(
            "() => location.href.split('#')[0] + '#/fail/' + " + json.dumps(PDF_ID)
        )
        self.assertEqual(self.page.evaluate("() => window.__copied[0]"), expected)
        self.page.wait_for_function(
            "() => Array.from(document.querySelectorAll('.toast')).some(t => t.innerText.includes('Pautan disalin'))"
        )

        row.locator(".file-menu-btn").click()
        share_btn = row.locator(
            f'button[data-share-type="file"][data-share-id="{PDF_ID}"]'
        )
        self.assertEqual(share_btn.count(), 1)
        share_btn.click()
        self.page.wait_for_function("() => window.__shared.length === 1")
        shared = self.page.evaluate("() => window.__shared[0]")
        self.assertEqual(shared["url"], expected)
        self.assertIn(PDF_NAME, shared["title"])

        self.open(f"#/fail/{SLIDES_ID}")
        self.page.wait_for_selector("#viewer")
        self.assertEqual(self.page.locator("#viewer-share").count(), 1)
        self.assertEqual(self.page.locator("#viewer-copy-link").count(), 1)

        self.page.locator("#viewer-copy-link").click()
        self.page.wait_for_function("() => window.__copied.length === 2")
        expected_slides = self.page.evaluate(
            "() => location.href.split('#')[0] + '#/fail/' + " + json.dumps(SLIDES_ID)
        )
        self.assertEqual(self.page.evaluate("() => window.__copied[1]"), expected_slides)

        self.page.locator("#viewer-share").click()
        self.page.wait_for_function("() => window.__shared.length === 2")
        shared = self.page.evaluate("() => window.__shared[1]")
        self.assertEqual(shared["url"], expected_slides)
        self.assertIn(SLIDES_NAME, shared["title"])

    def test_share_falls_back_to_copy_when_native_share_unavailable(self):
        self._stub_share_apis(with_native_share=False)
        self.open(f"#/folder/{SBP_BI_2025}")
        self.page.wait_for_selector(f'.file-row[data-file-id="{PDF_ID}"]')
        row = self.page.locator(f'.file-row[data-file-id="{PDF_ID}"]')
        row.locator(".file-menu-btn").click()
        row.locator(
            f'button[data-share-type="file"][data-share-id="{PDF_ID}"]'
        ).click()
        self.page.wait_for_function("() => window.__copied.length === 1")
        expected = self.page.evaluate(
            "() => location.href.split('#')[0] + '#/fail/' + " + json.dumps(PDF_ID)
        )
        self.assertEqual(self.page.evaluate("() => window.__copied[0]"), expected)
        self.page.wait_for_function(
            "() => Array.from(document.querySelectorAll('.toast')).some(t => t.innerText.includes('Pautan disalin'))"
        )

    def test_theme_follows_phone_setting_and_toggle_persists(self):
        self.page.emulate_media(color_scheme="dark")
        self.open("")
        self.page.wait_for_selector("#home")
        self.assertEqual(self.page.locator("header.site-header #theme-toggle").count(), 1)
        self.assertEqual(self.page.locator("nav.bottom-nav #theme-toggle").count(), 0)
        dark_bg = self.page.evaluate("() => getComputedStyle(document.body).backgroundColor")
        self.assertNotEqual(dark_bg, "rgb(246, 245, 241)")
        meta_theme = lambda: self.page.locator('meta[name="theme-color"]').get_attribute("content")
        self.assertNotEqual(meta_theme(), "#f6f5f1")

        self.page.locator("#theme-toggle").click()
        self.page.wait_for_function(
            "() => document.documentElement.dataset.theme === 'light'"
        )
        light_bg = self.page.evaluate("() => getComputedStyle(document.body).backgroundColor")
        self.assertEqual(light_bg, "rgb(246, 245, 241)")
        self.assertEqual(meta_theme(), "#f6f5f1")
        stored = self.page.evaluate(
            "() => localStorage.getItem('perpustakaan-trial-spm:v1:theme')"
        )
        self.assertEqual(stored, "light")

        self.page.reload()
        self.page.wait_for_selector("#home")
        self.assertEqual(
            self.page.evaluate("() => document.documentElement.dataset.theme"), "light"
        )
        self.assertEqual(
            self.page.evaluate("() => getComputedStyle(document.body).backgroundColor"),
            "rgb(246, 245, 241)",
        )

        self.page.locator("#theme-toggle").click()
        self.page.wait_for_function(
            "() => document.documentElement.dataset.theme === 'dark'"
        )
        new_dark_bg = self.page.evaluate("() => getComputedStyle(document.body).backgroundColor")
        self.assertEqual(new_dark_bg, dark_bg)
        self.assertNotEqual(meta_theme(), "#f6f5f1")

        self.page.reload()
        self.page.wait_for_selector("#home")
        self.assertEqual(
            self.page.evaluate("() => document.documentElement.dataset.theme"), "dark"
        )
        self.assertEqual(
            self.page.evaluate("() => getComputedStyle(document.body).backgroundColor"),
            dark_bg,
        )

    def test_theme_auto_follows_system_change_until_user_chooses(self):
        self.page.emulate_media(color_scheme="light")
        self.open("")
        self.page.wait_for_selector("#home")
        self.assertIsNone(self.page.evaluate("() => document.documentElement.dataset.theme || null"))
        self.assertEqual(
            self.page.evaluate("() => getComputedStyle(document.body).backgroundColor"),
            "rgb(246, 245, 241)",
        )
        meta = self.page.locator('meta[name="theme-color"]')
        self.assertEqual(meta.get_attribute("content"), "#f6f5f1")

        self.page.emulate_media(color_scheme="dark")
        self.page.wait_for_function(
            "() => getComputedStyle(document.body).backgroundColor !== 'rgb(246, 245, 241)'"
        )
        self.page.wait_for_function(
            "() => document.querySelector('meta[name=theme-color]').content !== '#f6f5f1'"
        )

    # ---------- Task 4: pembaca PDF, muat turun dan laluan fail ----------

    def test_open_pdf_from_search_renders_in_viewer_and_download(self):
        # Google menolak fetch rentas tapak ke endpoint muat turun (Sec-Fetch-Site: cross-site),
        # jadi ujian ini membekalkan respons CORS untuk menguji PDF.js; fallback diuji berasingan.
        self.serve_pdf_with_cors()
        self.open("#/cari")
        self.page.wait_for_selector("#search-view")
        self.page.fill("#search-page-input", "BI P2 SBP-2025")
        self.page.press("#search-page-input", "Enter")
        self.page.wait_for_function("() => location.hash.startsWith('#/cari/')")
        self.page.locator('.search-result[data-type="file"]').first.click()

        self.page.wait_for_selector("#viewer")
        self.assertEqual(self.page.evaluate("location.hash"), f"#/fail/{PDF_ID}")
        self.assertEqual(self.page.locator("#viewer-title").inner_text(), PDF_NAME)
        self.page.wait_for_function(
            """() => {
                const info = document.querySelector('#pdf-page-info');
                const match = info && /^1 \\/ (\\d+)$/.exec(info.textContent.trim());
                return match && Number(match[1]) > 1;
            }""",
            timeout=60000,
        )
        self.page.wait_for_function(
            """() => [...document.querySelectorAll('canvas.pdf-page-canvas[data-rendered="true"]')]
                .some((canvas) => canvas.width > 0)""",
            timeout=60000,
        )

        self.page.evaluate("() => { window.__opened=[]; window.open=(u,t)=>{window.__opened.push([u,t]); return {};}; }")
        self.page.locator("#viewer-download").click()
        self.assertEqual(self.page.evaluate("window.__opened[0]"), [PDF_URL, "_blank"])

        total_pages = int(re.search(r"/ (\d+)$", self.page.locator("#pdf-page-info").inner_text()).group(1))
        self.assertGreater(total_pages, 1)
        self.page.locator("#pdf-next").click()
        self.page.wait_for_function(
            "() => document.querySelector('#pdf-page-info').textContent.trim().startsWith('2 /')",
            timeout=15000,
        )
        self.page.locator("#pdf-zoom-in").click()
        self.page.wait_for_function("() => document.querySelector('#pdf-zoom-info').textContent.trim() !== '100%'")

        self.page.locator("#viewer-close").click()
        self.page.wait_for_selector("#viewer", state="detached")
        self.page.wait_for_selector("#search-view")
        self.assertTrue(self.page.evaluate("location.hash").startswith("#/cari/"))

    def test_pdf_keyboard_navigation(self):
        self.serve_pdf_with_cors()
        self.open(f"#/fail/{PDF_ID}")
        self.wait_pdf_ready()
        self.page.keyboard.press("ArrowRight")
        self.page.wait_for_function(
            "() => document.querySelector('#pdf-page-info').textContent.trim().startsWith('2 /')",
            timeout=15000,
        )
        self.page.keyboard.press("ArrowLeft")
        self.page.wait_for_function("() => document.querySelector('#pdf-page-info').textContent.trim().startsWith('1 /')")
        self.page.keyboard.press("+")
        self.page.wait_for_function("() => document.querySelector('#pdf-zoom-info').textContent.trim() !== '100%'")
        self.page.keyboard.press("-")
        self.page.wait_for_function("() => document.querySelector('#pdf-zoom-info').textContent.trim() === '100%'")

    def test_deep_link_file_opens_parent_behind_and_closes_to_folder(self):
        self.open(f"#/fail/{PDF_ID}")
        self.page.wait_for_selector("#viewer")
        self.assertEqual(self.page.locator("#folder-view h1").inner_text(), "SBP")
        self.page.keyboard.press("Escape")
        self.page.wait_for_selector("#viewer", state="detached")
        self.page.wait_for_function(
            f"() => location.hash === '#/folder/{SBP_BI_2025}'"
        )
        self.assertEqual(self.page.locator("#folder-view h1").inner_text(), "SBP")

        self.page.reload()
        self.page.wait_for_selector("#folder-view")
        self.assertEqual(self.page.evaluate("location.hash"), f"#/folder/{SBP_BI_2025}")
        self.assertEqual(self.page.locator("#folder-view h1").inner_text(), "SBP")

    def test_download_opens_new_tab_and_blocked_shows_toast(self):
        self.open(f"#/folder/{SBP_BI_2025}")
        self.page.wait_for_selector("#folder-view")
        self.page.evaluate("() => { window.__opened=[]; window.open=(u,t)=>{window.__opened.push([u,t]); return null;}; }")
        download = self.page.locator(f'.file-row[data-file-id="{PDF_ID}"] button[data-download-id="{PDF_ID}"]')
        download.click()
        toast_link = self.page.locator(f'#toast-root a[href="{PDF_URL}"]')
        toast_link.wait_for()
        self.assertEqual(self.page.evaluate("location.hash"), f"#/folder/{SBP_BI_2025}")

        self.page.evaluate("() => { window.__opened=[]; window.open=(u,t)=>{window.__opened.push([u,t]); return {};}; }")
        download.click()
        self.assertEqual(self.page.evaluate("window.__opened[0]"), [PDF_URL, "_blank"])

    def test_pdf_load_failure_falls_back_to_embedded_preview(self):
        self.page.route(
            "https://drive.usercontent.google.com/download?id=" + PDF_ID + "*",
            lambda route: route.fulfill(status=403, content_type="text/html", body="<html>pengesahan</html>"),
        )
        self.open(f"#/fail/{PDF_ID}")
        self.page.wait_for_selector("#viewer")
        self.page.wait_for_selector("#viewer-fallback", timeout=30000)
        iframe = self.page.locator("#viewer-frame")
        self.assertEqual(iframe.get_attribute("src"), f"https://drive.google.com/file/d/{PDF_ID}/preview")
        self.assertEqual(self.page.locator("#viewer-download").count(), 1)
        self.page.evaluate("() => { window.__opened=[]; window.open=(u,t)=>{window.__opened.push([u,t]); return {};}; }")
        self.page.locator("#viewer-download").click()
        self.assertEqual(self.page.evaluate("window.__opened[0]"), [PDF_URL, "_blank"])

    # ---------- Task 5: pembaca audio, gambar, pembentangan dan fail lain ----------

    def test_audio_viewer(self):
        self.page.route(
            AUDIO_URL + "*",
            lambda route: route.fulfill(
                status=200,
                headers={
                    "access-control-allow-origin": "*",
                    "content-type": "audio/wav",
                    "accept-ranges": "bytes",
                    "content-length": str(len(SILENT_WAV)),
                },
                body=SILENT_WAV,
            ),
        )
        self.open(f"#/fail/{AUDIO_ID}")
        self.page.wait_for_selector("#viewer-audio")
        audio = self.page.locator("#viewer-audio")
        self.assertIsNotNone(audio.get_attribute("controls"))
        self.assertEqual(audio.get_attribute("src"), AUDIO_URL)
        self.assertIn("BI KELANTAN 2022.mp3", self.page.locator("#viewer-title").inner_text())
        self.assertIn(AUDIO_NAME, self.page.locator("#viewer-title").inner_text())
        self.assertEqual(self.page.locator("#viewer-download").count(), 1)
        self.assertIn("Tekan play untuk mendengar.", self.page.locator("#viewer-body").inner_text())
        self.page.locator("#viewer-close").click()
        self.page.wait_for_selector("#viewer", state="detached")
        self.assertEqual(self.page.locator("#viewer-audio").count(), 0)

    def test_audio_falls_back_to_embedded_player_when_direct_file_blocked(self):
        self.page.route(AUDIO_URL + "*", lambda route: route.abort())
        self.open(f"#/fail/{AUDIO_ID}")
        self.page.wait_for_selector("#viewer-fallback", timeout=15000)
        self.assertEqual(self.page.locator("#viewer-audio").count(), 0)
        iframe = self.page.locator("#viewer-frame")
        self.assertEqual(iframe.get_attribute("src"), preview_url(AUDIO_ID))
        self.assertEqual(self.page.locator("#viewer-download").count(), 1)

    def test_image_viewer(self):
        self.page.route(
            IMAGE_THUMB_URL + "*",
            lambda route: route.fulfill(
                status=200,
                content_type="image/png",
                body=(ROOT / "icons" / "icon-192.png").read_bytes(),
            ),
        )
        self.open(f"#/fail/{IMAGE_ID}")
        self.page.wait_for_selector("img#viewer-image")
        image = self.page.locator("img#viewer-image")
        self.assertEqual(image.get_attribute("src"), IMAGE_THUMB_URL)
        self.assertEqual(image.get_attribute("alt"), IMAGE_NAME)
        self.assertEqual(self.page.locator("#viewer-download").count(), 1)
        self.page.wait_for_function(
            "() => document.querySelector('img#viewer-image')?.naturalWidth > 0",
            timeout=30000,
        )

    def test_pptx_viewer_uses_embedded_preview(self):
        self.open(f"#/fail/{SLIDES_ID}")
        self.page.wait_for_selector("iframe#viewer-frame")
        iframe = self.page.locator("iframe#viewer-frame")
        self.assertEqual(iframe.get_attribute("src"), preview_url(SLIDES_ID))
        self.assertEqual(iframe.get_attribute("title"), f"Pratonton {SLIDES_NAME}")
        self.assertIn(SLIDES_NAME, self.page.locator("#viewer-title").inner_text())
        self.assertEqual(self.page.locator("#viewer-download").count(), 1)

    def test_unknown_kind_and_untrusted_name_fixture(self):
        evil_name = '<img src=x onerror="window.__xss=1">.zip'
        manifest = {
            "version": 1,
            "generatedAt": "2026-01-01T00:00:00Z",
            "rootId": "root",
            "rootName": "Fixture",
            "folders": {
                "root": {
                    "id": "root", "name": "Fixture", "parentId": None,
                    "children": [{"type": "file", "id": "x"}],
                    "folderCount": 0, "fileCount": 1,
                },
            },
            "files": {
                "x": {
                    "id": "x", "name": evil_name, "folderId": "root",
                    "mime": "application/zip", "kind": "other",
                },
            },
        }
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(manifest)),
        )
        self.open("#/fail/x")
        self.page.wait_for_selector("[data-viewer-unsupported]")
        body = self.page.locator("#viewer-body").inner_text()
        self.assertIn("Pratonton tidak tersedia untuk fail ini.", body)
        self.assertIn(evil_name, body)
        self.assertIsNone(self.page.evaluate("window.__xss"))
        self.assertEqual(self.page.locator('#viewer img[src="x"]').count(), 0)
        button = self.page.locator('[data-viewer-unsupported] [data-download-id="x"]')
        self.assertEqual(button.count(), 1)
        self.assertEqual(button.get_attribute("aria-label"), f"Muat turun {evil_name}")
        self.page.evaluate("() => { window.__opened=[]; window.open=(u,t)=>{window.__opened.push([u,t]); return {};}; }")
        button.click()
        self.assertEqual(self.page.evaluate("window.__opened[0]"), [download_url("x"), "_blank"])

    def test_duplicate_names_open_distinct_files(self):
        manifest = {
            "version": 1,
            "generatedAt": "2026-01-01T00:00:00Z",
            "rootId": "root",
            "rootName": "Fixture",
            "folders": {
                "root": {
                    "id": "root", "name": "Fixture", "parentId": None,
                    "children": [{"type": "file", "id": "f1"}, {"type": "file", "id": "f2"}],
                    "folderCount": 0, "fileCount": 2,
                },
            },
            "files": {
                "f1": {"id": "f1", "name": "sama.pdf", "folderId": "root", "mime": "application/pdf", "kind": "pdf"},
                "f2": {"id": "f2", "name": "sama.pdf", "folderId": "root", "mime": "application/pdf", "kind": "pdf"},
            },
        }
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(manifest)),
        )
        self.stub_live_manifest(manifest)
        self.open("#/folder/root")
        self.page.wait_for_selector("#folder-view")
        self.assertEqual(self.page.locator(".file-row").count(), 2)
        self.page.locator('[data-open-file="f1"]').click()
        self.page.wait_for_selector("#viewer")
        self.assertEqual(self.page.evaluate("location.hash"), "#/fail/f1")
        self.page.go_back()
        self.page.wait_for_selector("#viewer", state="detached")
        self.page.wait_for_selector("#folder-view")
        self.page.locator('[data-open-file="f2"]').click()
        self.page.wait_for_selector("#viewer")
        self.assertEqual(self.page.evaluate("location.hash"), "#/fail/f2")

    def test_image_load_error_shows_message(self):
        self.page.route(IMAGE_THUMB_URL + "*", lambda route: route.abort())
        self.open(f"#/fail/{IMAGE_ID}")
        self.page.wait_for_selector("[data-viewer-error]", timeout=15000)
        self.assertEqual(
            self.page.locator("[data-viewer-error]").inner_text().strip(),
            "Gambar tidak dapat dimuatkan.",
        )
        self.assertEqual(self.page.locator("#viewer-download").count(), 1)

    # ---------- Task 6: responsif, kebolehcapaian dan pengalaman modal ----------

    def test_mobile_pages_and_pdf_viewer_no_horizontal_overflow(self):
        self.context.close()
        self.context = self.browser.new_context(viewport={"width": 360, "height": 740}, service_workers="block")
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.serve_pdf_with_cors()

        for route in ("", f"#/folder/{YEAR_2025}", "#/cari/sejarah 2025"):
            self.open(route)
            self.page.wait_for_selector("#home, #folder-view, #search-view")
            overflow = self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
            self.assertFalse(overflow, f"overflow mendatar pada laluan {route!r}")

        self.open(f"#/fail/{PDF_ID}")
        self.wait_pdf_ready()
        self.assertFalse(self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"))
        self.assertTrue(self.page.locator("#viewer-download").is_visible())
        fits = self.page.evaluate(
            """() => {
                const pages = document.querySelector('#pdf-pages');
                const bounds = pages.getBoundingClientRect();
                const canvases = [...document.querySelectorAll('canvas.pdf-page-canvas')];
                return canvases.length > 0 && canvases.every((canvas) => {
                    const rect = canvas.getBoundingClientRect();
                    return rect.width <= bounds.width + 1 && rect.right <= bounds.right + 1;
                });
            }"""
        )
        self.assertTrue(fits, "kanvas PDF melebihi lebar bekas pada telefon")
        self.assertEqual(self.errors, [])

    def test_viewer_focus_trap_and_restore(self):
        self.serve_pdf_with_cors()
        self.open(f"#/folder/{SBP_BI_2025}")
        self.page.wait_for_selector("#folder-view")
        opener = self.page.locator(f'[data-open-file="{PDF_ID}"]')
        opener.focus()
        opener.click()
        self.page.wait_for_selector("#viewer")
        self.page.wait_for_selector("#pdf-toolbar")
        self.assertTrue(
            self.page.evaluate("document.querySelector('#viewer').contains(document.activeElement)")
        )
        self.assertTrue(self.page.evaluate("document.documentElement.classList.contains('modal-open')"))

        for index in range(15):
            self.page.keyboard.press("Tab")
            inside = self.page.evaluate(
                "() => !!document.querySelector('#viewer') && document.querySelector('#viewer').contains(document.activeElement)"
            )
            self.assertTrue(inside, f"fokus keluar dari modal selepas Tab ke-{index + 1}")

        self.page.keyboard.press("Escape")
        self.page.wait_for_selector("#viewer", state="detached")
        self.assertFalse(self.page.evaluate("document.documentElement.classList.contains('modal-open')"))
        self.assertTrue(
            self.page.evaluate(
                f"() => document.activeElement === document.querySelector('[data-open-file=\"{PDF_ID}\"]')"
            )
        )

    def test_modal_focus_trap_with_embedded_iframe(self):
        self.open(f"#/fail/{SLIDES_ID}")
        self.page.wait_for_selector("iframe#viewer-frame")
        self.page.locator("#viewer-close").focus()
        for index in range(6):
            self.page.keyboard.press("Tab")
            inside = self.page.evaluate(
                "() => !!document.querySelector('#viewer') && document.querySelector('#viewer').contains(document.activeElement)"
            )
            self.assertTrue(inside, f"fokus terlepas ke dokumen luar selepas Tab ke-{index + 1}")
        self.page.keyboard.press("Escape")
        self.page.wait_for_selector("#viewer", state="detached")

    def test_landmarks_headings_and_accessible_names(self):
        self.open()
        self.page.wait_for_selector("#home")
        self.assertEqual(self.page.locator("h1").count(), 1)
        self.assertEqual(self.page.locator("header.site-header").count(), 1)
        self.assertEqual(self.page.locator("main#app").count(), 1)
        self.assertEqual(self.page.locator("footer").count(), 1)
        skip = self.page.locator("a.skip-link")
        self.assertEqual(skip.get_attribute("href"), "#app")

        self.open(f"#/folder/{SBP_BI_2025}")
        self.page.wait_for_selector("#folder-view")
        self.assertEqual(self.page.locator('nav[aria-label="Breadcrumb"]').count(), 1)
        labels = self.page.eval_on_selector_all(
            "button[data-download-id]",
            "els => els.map((el) => el.getAttribute('aria-label') || '')",
        )
        self.assertGreater(len(labels), 0)
        for label in labels:
            self.assertTrue(label.startswith("Muat turun "), label)

        self.open(f"#/fail/{SLIDES_ID}")
        self.page.wait_for_selector("#viewer")
        viewer = self.page.locator("#viewer")
        self.assertEqual(viewer.get_attribute("role"), "dialog")
        self.assertEqual(viewer.get_attribute("aria-modal"), "true")
        self.assertEqual(viewer.get_attribute("aria-labelledby"), "viewer-title")
        self.assertEqual(self.page.locator("#viewer-close").get_attribute("aria-label"), "Tutup pembaca")
        self.assertEqual(
            self.page.locator("iframe#viewer-frame").get_attribute("title"),
            f"Pratonton {SLIDES_NAME}",
        )

        self.open("#/cari/audio")
        self.page.wait_for_selector("#search-view")
        pressed = self.page.eval_on_selector_all(
            "button[data-kind-filter]",
            "els => els.map((el) => el.getAttribute('aria-pressed'))",
        )
        self.assertGreater(len(pressed), 0)
        self.assertTrue(all(value in ("true", "false") for value in pressed))

    def test_reduced_motion_disables_transitions(self):
        self.page.emulate_media(reduced_motion="reduce")
        self.open()
        self.page.wait_for_selector("#home")
        max_seconds = self.page.evaluate(
            """() => {
                const style = getComputedStyle(document.querySelector('.folder-card'));
                return Math.max(...style.transitionDuration.split(',').map((value) => {
                    const text = value.trim();
                    const number = parseFloat(text);
                    return text.endsWith('ms') ? number / 1000 : number;
                }));
            }"""
        )
        self.assertLessEqual(max_seconds, 0.01)

    def test_loading_state_then_error_state(self):
        manifest = load_manifest()

        def delayed_manifest(route):
            time.sleep(0.8)
            try:
                route.fulfill(status=200, content_type="application/json", body=json.dumps(manifest))
            except Exception:
                pass

        self.page.route("**/data/library.json", delayed_manifest)
        self.page.goto(self.base + "/", wait_until="commit")
        self.page.wait_for_selector("#loading", timeout=3000)
        self.assertIn("Memuatkan perpustakaan…", self.page.locator("#loading").inner_text())
        self.page.wait_for_selector("#home", timeout=8000)

        self.page.unroute("**/data/library.json")
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(status=500, content_type="text/plain", body="ralat"),
        )
        self.open()
        self.page.wait_for_selector(".error-state")
        error_text = self.page.locator("#app").inner_text()
        self.assertIn("Perpustakaan tidak dapat dimuatkan.", error_text)
        self.assertEqual(self.page.locator("#loading").count(), 0)
        self.assertEqual(self.errors, [])

    # ---------- Pembaikan semakan akhir: carian, fokus, sasaran sentuh, navigasi ----------

    def test_search_page_multiword_typing_preserves_spaces(self):
        self.open("#/cari")
        self.page.wait_for_selector("#search-view")
        search_input = self.page.locator("#search-page-input")
        search_input.click()
        search_input.press_sequentially("sejarah", delay=20)
        self.page.wait_for_function("() => location.hash === '#/cari/sejarah'", timeout=10000)
        self.page.keyboard.press("Space")
        self.page.wait_for_timeout(600)
        self.assertEqual(search_input.input_value(), "sejarah ")
        search_input.press_sequentially("2025", delay=20)
        self.page.wait_for_function("() => location.hash === '#/cari/sejarah%202025'", timeout=10000)
        self.assertEqual(search_input.input_value(), "sejarah 2025")
        self.page.wait_for_selector('.search-result[data-type="file"]')
        self.assertIn("sejarah 2025", self.page.locator("#search-summary").inner_text())

    def test_back_after_live_search_returns_to_home_and_folder(self):
        self.open()
        self.page.wait_for_selector("#home")
        self.page.locator("a.bottom-nav-fab").click()
        self.page.wait_for_selector("#search-view")
        self.page.locator("#search-page-input").press_sequentially("sejarah 2025", delay=20)
        self.page.wait_for_selector('.search-result[data-type="file"]', timeout=10000)
        self.page.go_back()
        self.page.wait_for_selector("#home")
        self.assertIn(self.page.evaluate("location.hash"), ("", "#/"))

        self.open(f"#/folder/{YEAR_2025}")
        self.page.wait_for_selector("#folder-view")
        self.page.locator("a.bottom-nav-fab").click()
        self.page.wait_for_selector("#search-view")
        self.page.locator("#search-page-input").press_sequentially("sejarah 2025", delay=20)
        self.page.wait_for_selector('.search-result[data-type="file"]', timeout=10000)
        self.page.go_back()
        self.page.wait_for_selector("#folder-view")
        self.assertEqual(self.page.evaluate("location.hash"), f"#/folder/{YEAR_2025}")

    def test_search_controls_keep_focus(self):
        self.open("#/cari/kertas")
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_selector('.search-result[data-type="file"]')
        chip = self.page.locator('[data-kind-filter="pdf"]')
        chip.focus()
        self.page.keyboard.press("Enter")
        self.page.wait_for_function(
            "() => document.querySelector('[data-kind-filter=\"pdf\"]')?.getAttribute('aria-pressed') === 'true'"
        )
        self.assertEqual(
            self.page.evaluate("document.activeElement?.dataset?.kindFilter"),
            "pdf",
        )

        search_input = self.page.locator("#search-page-input")
        search_input.focus()
        search_input.press("Control+A")
        search_input.press_sequentially("audio", delay=20)
        self.page.keyboard.press("Enter")
        self.page.wait_for_function("() => location.hash === '#/cari/audio'", timeout=10000)
        self.page.wait_for_function(
            "() => document.querySelector('#search-summary')?.textContent.includes('audio')"
        )
        self.assertEqual(
            self.page.evaluate("document.activeElement && document.activeElement.id"),
            "search-page-input",
        )

    def test_show_more_focuses_new_result_when_exhausted(self):
        self.open("#/cari/audio")
        self.page.wait_for_selector("#search-more")
        self.assertEqual(self.page.locator(".search-result").count(), 40)
        more = self.page.locator("#search-more")
        more.focus()
        self.page.keyboard.press("Enter")
        self.page.wait_for_function(
            "() => !document.querySelector('#search-more') && document.querySelectorAll('.search-result').length > 40",
            timeout=10000,
        )
        total = self.page.locator(".search-result").count()
        self.assertGreater(total, 40)
        active = self.page.evaluate(
            """() => {
                const el = document.activeElement;
                const rows = [...document.querySelectorAll('.search-result')];
                return { index: rows.indexOf(el), isResult: el?.classList.contains('search-result') };
            }"""
        )
        self.assertTrue(active["isResult"], "fokus sepatutnya berpindah ke hasil baharu")
        self.assertEqual(active["index"], 40)

    def test_closing_viewer_from_search_restores_focus_and_scroll(self):
        self.page.route(AUDIO_URL + "*", lambda route: route.abort())
        self.open("#/cari/audio")
        self.page.wait_for_selector('.search-result[data-type="file"]')
        target = self.page.locator('.search-result[data-type="file"]').nth(12)
        file_id = target.get_attribute("data-file-id")
        target.scroll_into_view_if_needed()
        scroll_before = self.page.evaluate("window.scrollY")
        self.assertGreater(scroll_before, 100)
        target.click()
        self.page.wait_for_selector("#viewer")
        self.page.locator("#viewer-close").click()
        self.page.wait_for_selector("#viewer", state="detached")
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_function(
            f"() => document.activeElement?.dataset?.fileId === {json.dumps(file_id)}"
        )
        self.assertIn("#/cari/audio", self.page.evaluate("location.hash"))
        scroll_after = self.page.evaluate("window.scrollY")
        self.assertAlmostEqual(scroll_after, scroll_before, delta=5)

    def test_mobile_search_affordance(self):
        self.context.close()
        self.context = self.browser.new_context(viewport={"width": 360, "height": 740}, service_workers="block")
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.open(f"#/folder/{YEAR_2025}")
        self.page.wait_for_selector("#folder-view")
        link = self.page.locator("nav.bottom-nav a.bottom-nav-fab")
        self.assertTrue(link.is_visible())
        self.assertEqual(link.get_attribute("href"), "#/cari")
        self.assertEqual(link.get_attribute("aria-label"), "Cari fail")
        self.assertEqual(link.locator(".bottom-nav-label").inner_text().strip(), "Cari")
        box = link.bounding_box()
        self.assertGreaterEqual(box["width"], 56)
        self.assertGreaterEqual(box["height"], 56)
        # Butang Cari berbentuk bulat dan menonjol (Center FAB).
        style = link.evaluate("(el) => { const s = getComputedStyle(el); return { radius: s.borderTopLeftRadius, position: s.position, nav: getComputedStyle(el.closest('nav')).position }; }")
        self.assertEqual(style["nav"], "fixed")
        self.assertTrue(style["radius"].endswith("%") or float(style["radius"].replace("px", "")) >= box["width"] / 2 - 1)
        link.click()
        self.page.wait_for_selector("#search-view")
        self.assertTrue(self.page.locator("#search-page-input").is_visible())
        self.assertTrue(self.page.evaluate("location.hash").startswith("#/cari"))
        self.assertEqual(link.get_attribute("aria-current"), "page")

    def assert_touch_targets(self, scope):
        offenders = self.page.evaluate(
            """(scope) => {
                const root = document.querySelector(scope);
                if (!root) return [{ missing: scope }];
                return [...root.querySelectorAll('button, a[href], input, select, textarea')]
                    .filter((el) => {
                        const rect = el.getBoundingClientRect();
                        const style = getComputedStyle(el);
                        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden'
                            && style.display !== 'none' && !el.closest('.sr-only')
                            // Butang muat turun fail sengaja 36px mengikut spesifikasi kad fail padat.
                            && !el.closest('.file-download');
                    })
                    .filter((el) => {
                        const rect = el.getBoundingClientRect();
                        return rect.width < 43.5 || rect.height < 43.5;
                    })
                    .map((el) => {
                        const rect = el.getBoundingClientRect();
                        return {
                            tag: el.tagName,
                            cls: String(el.className || '').slice(0, 50),
                            id: el.id,
                            w: Math.round(rect.width * 10) / 10,
                            h: Math.round(rect.height * 10) / 10,
                        };
                    });
            }""",
            scope,
        )
        self.assertEqual(offenders, [], f"Sasaran sentuh bawah 44px dalam {scope}")

    def test_mobile_touch_targets_at_least_44px(self):
        self.context.close()
        self.context = self.browser.new_context(viewport={"width": 360, "height": 740}, service_workers="block")
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.serve_pdf_with_cors()

        self.open()
        self.page.wait_for_selector("#home")
        self.assert_touch_targets("body")

        self.open(f"#/folder/{SBP_BI_2025}")
        self.page.wait_for_selector("#folder-view")
        self.assert_touch_targets("body")
        self.page.evaluate("() => { window.open = () => null; }")
        self.page.locator(".file-download").first.click()
        self.page.wait_for_selector(".toast")
        self.assert_touch_targets("#toast-root")

        self.open("#/cari/audio")
        self.page.wait_for_selector("#search-view")
        self.page.wait_for_selector(".search-result")
        self.assert_touch_targets("body")

        self.open(f"#/fail/{PDF_ID}")
        self.wait_pdf_ready()
        self.assert_touch_targets("#viewer")

        self.open(f"#/fail/{SLIDES_ID}")
        self.page.wait_for_selector("iframe#viewer-frame")
        self.assert_touch_targets("#viewer")
        self.assertEqual(self.errors, [])


    def test_live_folder_refresh_replaces_manifest_children(self):
        manifest = load_manifest()
        root_id = manifest["rootId"]
        root = manifest["folders"][root_id]
        kept = root["children"][0]
        removed = root["children"][1]
        removed_name = manifest["folders"][removed["id"]]["name"]
        live = {
            "folderId": root_id,
            "folderName": root["name"],
            "entries": [
                {
                    "id": kept["id"],
                    "name": manifest["folders"][kept["id"]]["name"],
                    "type": "folder",
                    "folderCount": 2,
                    "fileCount": 3,
                }
            ],
            "folderCount": 3,
            "fileCount": 3,
            "fetchedAt": "2026-01-01T00:00:00Z",
        }
        self.page.route(
            "**/exec?id=*",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(live),
            ),
        )
        self.open(f"#/folder/{root_id}")
        self.page.wait_for_selector("#folder-view")
        self.page.wait_for_function(
            "() => document.querySelectorAll('#folder-view .folder-card').length === 1",
            timeout=10000,
        )
        self.assertEqual(self.page.locator("#folder-view .folder-card").count(), 1)
        self.assertNotIn(removed_name, self.page.locator("#app").inner_text())

    def test_saved_live_data_is_restored_after_reload_when_live_request_fails(self):
        manifest = load_manifest()
        root_id = manifest["rootId"]
        root = manifest["folders"][root_id]
        kept = root["children"][0]
        removed = root["children"][1]
        removed_name = manifest["folders"][removed["id"]]["name"]
        kept_name = manifest["folders"][kept["id"]]["name"]
        live = {
            "folderId": root_id,
            "folderName": root["name"],
            "entries": [
                {
                    "id": kept["id"],
                    "name": kept_name,
                    "type": "folder",
                    "folderCount": 2,
                    "fileCount": 3,
                }
            ],
            "folderCount": 3,
            "fileCount": 3,
            "fetchedAt": "2026-01-01T00:00:00Z",
        }
        self.page.route(
            "**/exec?id=*",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(live),
            ),
        )
        self.open("#/")
        self.page.wait_for_selector("#home")
        self.page.wait_for_function(
            "() => localStorage.getItem('perpustakaan-trial-spm:v1:live-folders') !== null"
        )
        self.assertEqual(self.page.locator("#koleksi-utama a.folder-card").count(), 1)

        # Muat semula ketika semua permintaan live gagal: data live tersimpan dipapar,
        # bukan kandungan manifest lama, dan bukan keadaan memuatkan.
        self.page.unroute("**/exec?id=*")
        self.page.route("**/exec*", lambda route: route.abort())
        self.page.reload()
        self.page.wait_for_selector("#home")
        app_text = self.page.locator("#app").inner_text()
        self.assertNotIn("Memuatkan…", app_text)
        self.assertIn(kept_name, app_text)
        self.assertNotIn(removed_name, app_text)
        self.assertEqual(self.page.locator("#koleksi-utama a.folder-card").count(), 1)
        self.assertIn("2 folder · 3 fail", self.page.locator(".folder-card").inner_text())

    def test_live_folder_loading_hides_manifest_until_live_data_arrives(self):
        manifest = load_manifest()
        root_id = manifest["rootId"]
        root = manifest["folders"][root_id]
        stale_name = manifest["folders"][root["children"][0]["id"]]["name"]
        # Tiada cache live dan permintaan live gagal: mesti kekal "Memuatkan…" tanpa isi manifest lama.
        self.page.route("**/exec*", lambda route: route.abort())
        self.open("#/")
        self.page.wait_for_selector("[data-loading-view]")
        app_text = self.page.locator("#app").inner_text()
        self.assertIn("Memuatkan…", app_text)
        self.assertNotIn(stale_name, app_text)
        self.assertEqual(self.page.locator("a.folder-card").count(), 0)

        self.open(f"#/folder/{root_id}")
        self.page.wait_for_selector("[data-loading-view]")
        folder_text = self.page.locator("#app").inner_text()
        self.assertIn("Memuatkan…", folder_text)
        self.assertNotIn(stale_name, folder_text)
        self.assertEqual(self.page.locator("a.folder-card").count(), 0)

    def test_live_folder_counts_include_unopened_subfolders(self):
        manifest = {
            "version": 1,
            "generatedAt": "2026-01-01T00:00:00Z",
            "rootId": "root",
            "rootName": "Akar",
            "folders": {
                "root": {
                    "id": "root", "name": "Akar", "parentId": None,
                    "children": [{"type": "folder", "id": "lama"}],
                    "folderCount": 1, "fileCount": 0,
                },
                "lama": {
                    "id": "lama", "name": "Folder Lama", "parentId": "root",
                    "children": [], "folderCount": 0, "fileCount": 0,
                },
            },
            "files": {},
        }
        live = {
            "folderId": "root",
            "folderName": "Akar",
            "entries": [
                {"id": "baharu", "name": "Folder Baharu", "type": "folder", "folderCount": 3, "fileCount": 5},
                {"id": "lama", "name": "Folder Lama", "type": "folder", "folderCount": 2, "fileCount": 4},
            ],
            "fetchedAt": "2026-01-01T00:00:00Z",
        }
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(manifest)),
        )
        self.page.route(
            "**/exec?id=*",
            lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(live)),
        )
        self.open("#/")
        self.page.wait_for_selector("#home")
        baharu = self.page.locator('a.folder-card[data-folder-id="baharu"]')
        lama = self.page.locator('a.folder-card[data-folder-id="lama"]')
        self.assertEqual(baharu.count(), 1)
        self.assertEqual(lama.count(), 1)
        self.assertIn("3 folder · 5 fail", baharu.inner_text())
        self.assertIn("2 folder · 4 fail", lama.inner_text())
        stats = self.page.locator("#statistik").inner_text()
        self.assertIn("7 folder", stats)
        self.assertIn("9 fail", stats)
        self.assertNotIn("0 folder", self.page.locator("#app").inner_text())

    def test_unknown_counts_show_ellipsis_not_zero(self):
        manifest = {
            "version": 1,
            "generatedAt": "2026-01-01T00:00:00Z",
            "rootId": "root",
            "rootName": "Akar",
            "folders": {
                "root": {
                    "id": "root", "name": "Akar", "parentId": None,
                    "children": [{"type": "folder", "id": "lama"}],
                    "folderCount": 1, "fileCount": 0,
                },
                "lama": {
                    "id": "lama", "name": "Folder Lama", "parentId": "root",
                    "children": [], "folderCount": 0, "fileCount": 0,
                },
            },
            "files": {},
        }
        live = {
            "folderId": "root",
            "folderName": "Akar",
            "entries": [
                {"id": "baharu", "name": "Folder Baharu", "type": "folder"},
                {"id": "lama", "name": "Folder Lama", "type": "folder"},
            ],
            "fetchedAt": "2026-01-01T00:00:00Z",
        }
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(manifest)),
        )
        self.page.route(
            "**/exec?id=*",
            lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(live)),
        )
        self.open("#/")
        self.page.wait_for_selector("#home")
        baharu_text = self.page.locator('a.folder-card[data-folder-id="baharu"]').inner_text()
        lama_text = self.page.locator('a.folder-card[data-folder-id="lama"]').inner_text()
        self.assertIn("… folder · … fail", baharu_text)
        self.assertIn("… folder · … fail", lama_text)
        self.assertNotIn("0 folder", baharu_text)
        self.assertNotIn("0 fail", baharu_text)
        stats = self.page.locator("#statistik").inner_text()
        self.assertIn("… folder", stats)
        self.assertIn("… fail", stats)

    def test_live_pruning_only_happens_on_complete_successful_response(self):
        manifest = load_manifest()
        root_id = manifest["rootId"]
        root = manifest["folders"][root_id]
        kept = root["children"][0]
        removed = root["children"][1]
        removed_id = removed["id"]
        kept_name = manifest["folders"][kept["id"]]["name"]
        live_ok = {
            "folderId": root_id,
            "folderName": root["name"],
            "entries": [
                {
                    "id": kept["id"],
                    "name": kept_name,
                    "type": "folder",
                    "folderCount": 1,
                    "fileCount": 2,
                }
            ],
            "folderCount": 2,
            "fileCount": 2,
            "fetchedAt": "2026-01-01T00:00:00Z",
        }
        mode = {"value": "ok"}

        def handler(route):
            query = parse_qs(urlsplit(route.request.url).query)
            action = (query.get("action") or [""])[0]
            if action:
                route.fallback()
                return
            if mode["value"] == "abort":
                route.abort()
                return
            if mode["value"] == "incomplete":
                payload = {"folderId": root_id, "complete": False, "entries": []}
            elif mode["value"] == "partial":
                payload = {"folderId": root_id, "entries": [{"id": kept["id"], "type": "folder"}]}
            else:
                payload = live_ok
            route.fulfill(status=200, content_type="application/json", body=json.dumps(payload))

        self.page.route("**/exec*", handler)
        self.open("#/")
        self.page.wait_for_selector("#home")
        self.page.wait_for_function(
            "() => localStorage.getItem('perpustakaan-trial-spm:v1:live-folders') !== null"
        )
        self.page.evaluate(
            "(removedId) => {"
            "  const base = 'perpustakaan-trial-spm:v1:';"
            "  localStorage.setItem(base + 'favorites', JSON.stringify([{type: 'folder', id: removedId, addedAt: 1}]));"
            "  localStorage.setItem(base + 'history', JSON.stringify([{id: removedId, openedAt: 1}]));"
            "}",
            removed_id,
        )

        # Permintaan gagal: jangan padam kegemaran/sejarah; data live tersimpan masih dipapar.
        mode["value"] = "abort"
        self.page.reload()
        self.page.wait_for_selector("#home")
        favorites = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:favorites') || '[]')")
        history = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:history') || '[]')")
        self.assertEqual([item["id"] for item in favorites], [removed_id])
        self.assertEqual([item["id"] for item in history], [removed_id])
        self.assertEqual(self.page.locator("#koleksi-utama a.folder-card").count(), 1)
        self.assertIn(kept_name, self.page.locator("#app").inner_text())

        # Respons tidak lengkap (complete:false): jangan padam atau guna data tidak lengkap.
        mode["value"] = "incomplete"
        self.page.reload()
        self.page.wait_for_selector("#home")
        favorites = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:favorites') || '[]')")
        history = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:history') || '[]')")
        self.assertEqual([item["id"] for item in favorites], [removed_id])
        self.assertEqual([item["id"] for item in history], [removed_id])
        self.assertEqual(self.page.locator("#koleksi-utama a.folder-card").count(), 1)

        # Respons separa (entri tidak sah): juga tidak boleh memadam apa-apa.
        mode["value"] = "partial"
        self.page.reload()
        self.page.wait_for_selector("#home")
        favorites = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:favorites') || '[]')")
        history = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:history') || '[]')")
        self.assertEqual([item["id"] for item in favorites], [removed_id])
        self.assertEqual([item["id"] for item in history], [removed_id])

        # Respons lengkap dan berjaya mengesahkan folder telah dipadam: kini baru prune.
        mode["value"] = "ok"
        self.page.reload()
        self.page.wait_for_selector("#home")
        self.page.wait_for_function(
            "() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:favorites') || '[]').length === 0"
        )
        history = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:history') || '[]')")
        self.assertEqual(history, [])

    def test_cached_live_list_paints_before_deferred_manifest_loads(self):
        manifest = personal_manifest()
        self.stub_exec(recent={})
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(manifest),
            ),
        )
        self.stub_live_manifest(manifest)
        self.open("#/folder/uji")
        self.page.wait_for_selector('.file-row[data-file-id="f1"]')
        self.page.wait_for_function(
            "() => localStorage.getItem('perpustakaan-trial-spm:v1:root-meta') !== null"
        )

        self.page.unroute("**/data/library.json")

        def slow_manifest(route):
            time.sleep(1.0)
            try:
                route.fulfill(
                    status=200,
                    content_type="application/json",
                    body=json.dumps(manifest),
                )
            except Exception:
                pass

        self.page.route("**/data/library.json", slow_manifest)
        self.page.add_init_script(
            """
            window.__listPaint = null;
            window.__firstListText = null;
            window.__manifestEnd = null;
            const realFetch = window.fetch.bind(window);
            window.fetch = async function (...args) {
              const response = await realFetch(...args);
              const target = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
              if (String(target).includes('library.json')) {
                window.__manifestEnd = performance.now();
              }
              return response;
            };
            const timer = setInterval(() => {
              const view = document.querySelector('#folder-view');
              if (view && !window.__listPaint) {
                window.__listPaint = performance.now();
                window.__firstListText = view.innerText;
                clearInterval(timer);
              }
            }, 5);
            """
        )
        self.page.reload()
        self.page.wait_for_selector('.file-row[data-file-id="f1"]')
        self.page.wait_for_function("() => window.__manifestEnd !== null")
        paint = self.page.evaluate(
            """() => ({
              listPaint: window.__listPaint,
              firstText: window.__firstListText,
              manifestEnd: window.__manifestEnd,
            })"""
        )
        self.assertIsNotNone(paint["listPaint"])
        self.assertIsNotNone(paint["manifestEnd"])
        self.assertLess(paint["listPaint"], paint["manifestEnd"])
        self.assertIn("a.pdf", paint["firstText"])
        self.assertNotIn("Memuatkan", paint["firstText"])

    def test_live_refresh_patches_changed_items_without_resetting_scroll(self):
        extra_files = []
        for index in range(2, 70):
            extra_files.append({"id": f"f{index}", "name": f"fail-{index:02d}.pdf"})
        manifest = personal_manifest(extra_files=extra_files)
        self.stub_exec(recent={})
        self.page.route(
            "**/data/library.json",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(manifest),
            ),
        )
        self.stub_live_manifest(manifest)
        self.open("#/folder/uji")
        self.page.wait_for_selector('.file-row[data-file-id="f1"]')
        self.page.wait_for_function(
            "() => localStorage.getItem('perpustakaan-trial-spm:v1:live-folders') !== null"
        )

        changed = json.loads(json.dumps(manifest))
        changed["files"]["f2"]["name"] = "fail-dua-kemas-kini.pdf"
        changed["files"]["f-live"] = {
            "id": "f-live",
            "name": "fail-live-baharu.pdf",
            "folderId": "uji",
            "mime": "application/pdf",
            "kind": "pdf",
        }
        changed["folders"]["uji"]["children"].append({"type": "file", "id": "f-live"})
        changed["folders"]["uji"]["fileCount"] = len(changed["folders"]["uji"]["children"])
        live = self.live_payload_for_manifest(changed, "uji")

        self.page.unroute("**/exec*")

        def slow_live(route):
            url = route.request.url
            query = parse_qs(urlsplit(url).query)
            action = (query.get("action") or [""])[0]
            if action == "recent":
                route.fulfill(status=200, content_type="application/json", body=json.dumps({"recent": {}}))
                return
            if action == "popular":
                route.fulfill(status=200, content_type="application/json", body=json.dumps({"items": []}))
                return
            time.sleep(0.8)
            try:
                route.fulfill(
                    status=200,
                    content_type="application/json",
                    body=json.dumps(live),
                )
            except Exception:
                pass

        self.page.route("**/exec*", slow_live)
        self.page.add_init_script(
            """
            window.__captured = null;
            function startCapture() {
              setTimeout(() => {
                const timer = setInterval(() => {
                  const row = document.querySelector('.file-row[data-file-id="f1"]');
                  if (row && !window.__captured) {
                    window.scrollTo({ top: 700, left: 0, behavior: 'instant' });
                    window.__captured = { row, scrollY: window.scrollY };
                    clearInterval(timer);
                  }
                }, 5);
              }, 80);
            }
            if (document.readyState === 'complete') startCapture();
            else window.addEventListener('load', startCapture);
            """
        )
        self.page.reload()
        self.page.wait_for_function("() => window.__captured !== null", timeout=10000)
        self.page.wait_for_selector('.file-row[data-file-id="f-live"]', timeout=10000)
        state = self.page.evaluate(
            """() => ({
              scrollBefore: window.__captured ? window.__captured.scrollY : null,
              scrollAfter: window.scrollY,
              sameRow: window.__captured
                ? window.__captured.row === document.querySelector('.file-row[data-file-id="f1"]')
                : false,
              rowStillConnected: window.__captured
                ? window.__captured.row.isConnected
                : false,
            })"""
        )
        self.assertGreater(state["scrollBefore"], 200)
        self.assertAlmostEqual(state["scrollAfter"], state["scrollBefore"], delta=2)
        self.assertTrue(state["sameRow"])
        self.assertTrue(state["rowStillConnected"])
        self.assertIn("fail-dua-kemas-kini.pdf", self.page.locator('.file-row[data-file-id="f2"]').inner_text())
        self.assertEqual(self.page.locator('.file-row[data-file-id="f1"]').count(), 1)

    def test_live_sync_interval_is_one_hour(self):
        app_source = (ROOT / "js" / "app.js").read_text(encoding="utf-8")
        self.assertRegex(app_source, r"LIVE_SYNC_INTERVAL_MS\s*=\s*60\s*\*\s*60\s*\*\s*1000")
        sync_source = (ROOT / ".github" / "workflows" / "sync.yml").read_text(encoding="utf-8")
        self.assertIn("cron: '17 * * * *'", sync_source)


    # ---------- Kalendar padat, warna tarikh dan acara ----------

    def _calendar_date_key(self, day_offset=0):
        return self.page.evaluate(
            """(offset) => {
                const d = new Date();
                d.setDate(d.getDate() + offset);
                const pad = (n) => String(n).padStart(2, "0");
                return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
            }""",
            day_offset,
        )

    def _calendar_other_date_key(self):
        return self.page.evaluate(
            """() => {
                const d = new Date();
                const y = d.getFullYear();
                const m = d.getMonth();
                const last = new Date(y, m + 1, 0).getDate();
                let day = d.getDate() === 1 ? 2 : 1;
                if (day > last) day = 1;
                const pad = (n) => String(n).padStart(2, "0");
                return `${y}-${pad(m + 1)}-${pad(day)}`;
            }"""
        )

    def test_calendar_dense_grid_navigation_and_no_countdown(self):
        self.stub_exec(recent={})
        self.open("#/kalendar")
        self.page.wait_for_selector("#calendar-view")
        self.assertEqual(self.page.locator("#nav-kalendar").get_attribute("aria-current"), "page")
        self.assertIn("Kalendar", self.page.title())
        # Kiraan detik SPM dibuang sepenuhnya.
        self.assertEqual(self.page.locator("#spm-form, #spm-countdown, .spm-panel").count(), 0)
        view_text = self.page.locator("#calendar-view").inner_text().lower()
        self.assertNotIn("kiraan detik", view_text)
        self.assertNotIn("tarikh spm", view_text)
        self.assertIsNone(
            self.page.evaluate("() => localStorage.getItem('perpustakaan-trial-spm:v1:spm-date')")
        )

        weekdays = [t.strip() for t in self.page.locator(".calendar-weekdays span").all_text_contents()]
        self.assertEqual(weekdays, ["Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu", "Ahad"])
        self.assertGreaterEqual(self.page.locator("[data-calendar-day]").count(), 28)

        # Grid padat tanpa kotak: tiada sempadan/latar kotak pada hari dan tiada tajuk acara dalam sel.
        day_style = self.page.locator("[data-calendar-day]").first.evaluate(
            """(el) => {
                const s = getComputedStyle(el);
                return { border: s.borderTopWidth, bg: s.backgroundColor };
            }"""
        )
        self.assertEqual(day_style["border"], "0px")
        self.assertIn(day_style["bg"], ("rgba(0, 0, 0, 0)", "transparent"))
        self.assertEqual(self.page.locator(".calendar-day-title, .calendar-day-more").count(), 0)
        self.assertEqual(self.page.locator(".calendar-filters").count(), 0)

        # Hari ini dipilih secara lalai dan panel tarikh dipaparkan.
        today = self._calendar_date_key()
        self.assertTrue(self.page.locator(f'[data-calendar-day][data-date="{today}"]').evaluate(
            "(el) => el.classList.contains('is-selected')"
        ))
        self.assertIn("Tambah acara", self.page.locator("[data-calendar-add]").get_attribute("aria-label"))
        self.page.wait_for_selector("#calendar-day-panel")

        # Navigasi bulan dan kembali ke hari ini.
        label = self.page.locator("#calendar-month-label")
        initial = label.inner_text()
        self.page.locator("[data-calendar-next]").click()
        self.page.wait_for_function(
            "(old) => document.querySelector('#calendar-month-label')?.textContent !== old", arg=initial
        )
        self.page.locator("[data-calendar-prev]").click()
        self.page.wait_for_function(
            "(old) => document.querySelector('#calendar-month-label')?.textContent === old", arg=initial
        )
        self.page.locator("[data-calendar-next]").click()
        self.page.locator("[data-calendar-today]").click()
        self.page.wait_for_function(
            "(old) => document.querySelector('#calendar-month-label')?.textContent === old", arg=initial
        )
        self.assertIn("is-selected", self.page.locator(f'[data-calendar-day][data-date="{today}"]').get_attribute("class"))
        self.assertEqual(self.errors, [])

    def test_calendar_date_colors_via_event_form_and_no_color(self):
        self.stub_exec(recent={})
        self.open("#/kalendar")
        self.page.wait_for_selector("#calendar-view")
        today = self._calendar_date_key()
        other = self._calendar_other_date_key()

        # Tiada bahagian "Warna tarikh" di panel bawah grid; panel hanya tarikh + senarai acara.
        self.assertEqual(self.page.locator("[data-date-color], .calendar-date-color-row").count(), 0)
        panel_text = self.page.locator("#calendar-day-panel").inner_text().lower()
        self.assertNotIn("warna tarikh", panel_text)
        self.assertEqual(self.page.locator("#calendar-day-panel [data-calendar-add]").count(), 0)

        # Butang + terapung 62px di kanan bawah, bukan lagi dalam toolbar.
        add = self.page.locator("[data-calendar-add]")
        self.assertEqual(add.count(), 1)
        self.assertEqual(self.page.locator(".calendar-toolbar [data-calendar-add]").count(), 0)
        self.assertTrue(add.evaluate("(el) => el.classList.contains('calendar-fab')"))
        add_box = add.bounding_box()
        self.assertAlmostEqual(add_box["width"], 62, delta=0.5)
        self.assertAlmostEqual(add_box["height"], 62, delta=0.5)
        self.assertEqual(add.evaluate("(el) => getComputedStyle(el).position"), "fixed")

        # Warna tarikh tanpa acara: buka bottom sheet, pilih warna, kosongkan tajuk.
        other_day = self.page.locator(f'[data-calendar-day][data-date="{other}"]')
        other_day.click()
        self.assertEqual(other_day.locator(".calendar-day-dot").count(), 0)
        add.click()
        self.page.wait_for_selector(".calendar-sheet #calendar-event-form")
        self.assertEqual(self.page.locator("#calendar-event-date").input_value(), other)
        self.assertFalse(self.page.locator("#calendar-event-title").evaluate("(el) => el.required"))
        self.assertIn("kosongkan tajuk", self.page.locator("#calendar-event-form").inner_text().lower())
        self.page.locator('#calendar-event-form [data-event-color="green"]').click()
        self.page.locator("#calendar-event-form button[type='submit']").click()
        self.page.wait_for_selector(".calendar-sheet", state="detached")
        other_day = self.page.locator(f'[data-calendar-day][data-date="{other}"]')
        self.assertEqual(other_day.get_attribute("data-color"), "green")
        circle_bg = other_day.locator(".calendar-day-number").evaluate(
            "(el) => getComputedStyle(el).backgroundColor"
        )
        self.assertNotIn(circle_bg, ("rgba(0, 0, 0, 0)", "transparent"))
        number_box = other_day.locator(".calendar-day-number").bounding_box()
        self.assertAlmostEqual(number_box["width"], number_box["height"], delta=0.5)
        self.assertEqual(self.page.locator(".calendar-event").count(), 0)
        stored = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:calendar-colors'))")
        self.assertEqual(stored.get(other), "green")
        notes = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:calendar-notes') || '[]')")
        self.assertEqual(notes, [])

        # Tarikh berwarna yang dipilih kekal berwarna dan mendapat gelang luar.
        ring = other_day.evaluate("(el) => getComputedStyle(el.querySelector('.calendar-day-number')).boxShadow")
        self.assertNotEqual(ring, "none")
        self.assertNotIn(circle_bg, ("rgba(0, 0, 0, 0)", "transparent"))

        # Pilih tarikh lain: tarikh berwarna kekal dalam bulatan warna.
        self.page.locator(f'[data-calendar-day][data-date="{today}"]').click()
        other_day = self.page.locator(f'[data-calendar-day][data-date="{other}"]')
        self.assertEqual(other_day.get_attribute("data-color"), "green")
        self.assertNotIn("is-selected", other_day.get_attribute("class") or "")

        # "Tiada warna" dalam borang membuang warna tarikh.
        other_day.click()
        add.click()
        self.page.wait_for_selector(".calendar-sheet #calendar-event-form")
        no_color = self.page.locator('#calendar-event-form [data-event-color="none"]')
        self.assertIn("tiada warna", no_color.inner_text().lower())
        self.assertEqual(
            self.page.locator('#calendar-event-form [data-event-color="green"]').get_attribute("aria-pressed"),
            "true",
        )
        self.assertEqual(no_color.get_attribute("aria-pressed"), "false")
        no_color.click()
        self.page.locator("#calendar-event-form button[type='submit']").click()
        self.page.wait_for_selector(".calendar-sheet", state="detached")
        other_day = self.page.locator(f'[data-calendar-day][data-date="{other}"]')
        self.assertIsNone(other_day.get_attribute("data-color"))
        stored = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:calendar-colors'))")
        self.assertNotIn(other, stored)
        self.assertEqual(self.errors, [])

    def test_calendar_events_add_edit_move_done_delete_and_color(self):
        self.stub_exec(recent={})
        self.open("#/kalendar")
        self.page.wait_for_selector("#calendar-view")
        today = self._calendar_date_key()
        other = self._calendar_other_date_key()
        self.assertEqual(self.page.locator(".calendar-event").count(), 0)

        # Butang + membuka borang tambah acara.
        self.page.locator("[data-calendar-add]").click()
        self.page.wait_for_selector("#calendar-event-form")
        self.assertIn("Tambah acara", self.page.locator("#calendar-event-form").inner_text())
        self.page.locator("#calendar-event-title").fill("Ulang kaji Biologi")
        self.page.locator("#calendar-event-note").fill("Bab 5 dan 6")
        self.page.locator("#calendar-event-start").fill("08:00")
        self.page.locator("#calendar-event-end").fill("10:30")
        self.page.locator('#calendar-event-form [data-event-color="blue"]').click()
        self.page.locator("#calendar-event-form button[type='submit']").click()
        event = self.page.locator(".calendar-event", has_text="Ulang kaji Biologi")
        event.wait_for()
        text = event.inner_text()
        self.assertIn("08:00 – 10:30", text)
        self.assertIn("Ulang kaji Biologi", text)
        self.assertIn("Bab 5 dan 6", text)
        self.assertEqual(event.get_attribute("data-color"), "blue")
        stripe = event.evaluate("(el) => getComputedStyle(el).borderLeftColor")
        self.assertNotIn(stripe, ("rgba(0, 0, 0, 0)", "transparent"))
        today_day = self.page.locator(f'[data-calendar-day][data-date="{today}"]')
        self.assertEqual(today_day.locator(".calendar-day-dot").count(), 1)
        self.assertEqual(today_day.get_attribute("data-color"), "blue")
        date_colors = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:calendar-colors'))")
        self.assertEqual(date_colors.get(today), "blue")
        stored = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:calendar-notes'))")
        self.assertEqual(len(stored), 1)
        self.assertEqual(stored[0]["title"], "Ulang kaji Biologi")
        self.assertEqual(stored[0]["note"], "Bab 5 dan 6")
        self.assertEqual(stored[0]["startTime"], "08:00")
        self.assertEqual(stored[0]["endTime"], "10:30")
        self.assertEqual(stored[0]["color"], "blue")
        self.assertFalse(stored[0]["done"])

        # Tekan acara untuk edit, termasuk tukar tarikh dan warna.
        event.locator("[data-note-edit]").click()
        self.page.wait_for_selector("#calendar-event-form")
        self.assertIn("Edit acara", self.page.locator("#calendar-event-form").inner_text())
        self.assertEqual(self.page.locator("#calendar-event-title").input_value(), "Ulang kaji Biologi")
        self.assertEqual(self.page.locator("#calendar-event-date").input_value(), today)
        self.page.locator("#calendar-event-title").fill("Ulang kaji Fizik")
        self.page.locator("#calendar-event-date").fill(other)
        self.page.locator("#calendar-event-end").fill("")
        self.page.locator('#calendar-event-form [data-event-color="purple"]').click()
        self.page.locator("#calendar-event-form button[type='submit']").click()
        moved = self.page.locator(".calendar-event", has_text="Ulang kaji Fizik")
        moved.wait_for()
        self.assertEqual(self.page.locator("#calendar-event-form").count(), 0)
        self.assertEqual(moved.get_attribute("data-color"), "purple")
        self.assertIn("08:00", moved.inner_text())
        self.assertNotIn("10:30", moved.inner_text())
        self.assertIn("is-selected", self.page.locator(f'[data-calendar-day][data-date="{other}"]').get_attribute("class"))
        self.assertEqual(self.page.locator(f'[data-calendar-day][data-date="{today}"] .calendar-day-dot').count(), 0)
        self.assertEqual(self.page.locator(f'[data-calendar-day][data-date="{other}"] .calendar-day-dot').count(), 1)
        self.assertEqual(self.page.locator(f'[data-calendar-day][data-date="{other}"]').get_attribute("data-color"), "purple")
        date_colors = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:calendar-colors'))")
        self.assertEqual(date_colors.get(other), "purple")
        stored = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:calendar-notes'))")
        self.assertEqual(stored[0]["date"], other)
        self.assertEqual(stored[0]["title"], "Ulang kaji Fizik")
        self.assertEqual(stored[0]["color"], "purple")

        # Tanda siap melalui menu ⋮.
        moved.locator(".calendar-event-menu-btn").click()
        moved.locator("[data-note-toggle]").click()
        self.page.wait_for_function("() => document.querySelector('.calendar-event')?.classList.contains('is-done')")
        self.assertEqual(self.page.locator(".calendar-event [data-note-toggle]").get_attribute("aria-pressed"), "true")
        stored = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:calendar-notes'))")
        self.assertTrue(stored[0]["done"])

        # Kekal selepas muat semula.
        self.page.reload()
        self.page.wait_for_selector("#calendar-view")
        self.page.locator(f'[data-calendar-day][data-date="{other}"]').click()
        self.page.locator(".calendar-event", has_text="Ulang kaji Fizik").wait_for()

        # Padam acara melalui menu ⋮.
        delete_row = self.page.locator(".calendar-event", has_text="Ulang kaji Fizik")
        delete_row.locator(".calendar-event-menu-btn").click()
        delete_row.locator("[data-note-delete]").click()
        self.page.wait_for_function("() => document.querySelectorAll('.calendar-event').length === 0")
        self.assertEqual(self.page.locator(".calendar-event").count(), 0)
        self.assertEqual(self.page.locator(f'[data-calendar-day][data-date="{other}"] .calendar-day-dot').count(), 0)
        stored = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:calendar-notes'))")
        self.assertEqual(stored, [])
        self.assertEqual(self.errors, [])

    def test_calendar_legacy_notes_load_as_events(self):
        self.stub_exec(recent={})
        self.open("#/")
        self.page.wait_for_selector("#home")
        today = self._calendar_date_key()
        legacy = [{
            "id": "n-lama",
            "date": today,
            "title": "Catatan lama",
            "category": "exam",
            "done": False,
            "createdAt": 1,
            "updatedAt": 1,
        }]
        self.page.evaluate(
            "(notes) => localStorage.setItem('perpustakaan-trial-spm:v1:calendar-notes', JSON.stringify(notes))",
            legacy,
        )
        self.open("#/kalendar")
        self.page.wait_for_selector("#calendar-view")
        event = self.page.locator(".calendar-event", has_text="Catatan lama")
        event.wait_for()
        self.assertEqual(self.page.locator(f'[data-calendar-day][data-date="{today}"] .calendar-day-dot').count(), 1)
        # Boleh diedit seperti acara biasa.
        event.locator("[data-note-edit]").click()
        self.page.wait_for_selector("#calendar-event-form")
        self.assertEqual(self.page.locator("#calendar-event-title").input_value(), "Catatan lama")
        self.page.locator("#calendar-event-note").fill("Nota baharu")
        self.page.locator("#calendar-event-form button[type='submit']").click()
        self.page.locator(".calendar-event", has_text="Nota baharu").wait_for()
        stored = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:calendar-notes'))")
        self.assertEqual(len(stored), 1)
        self.assertEqual(stored[0]["id"], "n-lama")
        self.assertEqual(stored[0]["title"], "Catatan lama")
        self.assertEqual(stored[0]["note"], "Nota baharu")
        self.assertEqual(self.errors, [])

    def test_calendar_dark_mode_text_and_theme_persist(self):
        self.stub_exec(recent={})
        self.open("#/kalendar")
        self.page.wait_for_selector("#calendar-view")
        today = self._calendar_date_key()
        self.page.locator("[data-calendar-add]").click()
        self.page.locator("#calendar-event-title").fill("Acara gelap")
        self.page.locator("#calendar-event-note").fill("Teks jelas")
        self.page.locator('#calendar-event-form [data-event-color="red"]').click()
        self.page.locator("#calendar-event-form button[type='submit']").click()
        self.page.locator(".calendar-event", has_text="Acara gelap").wait_for()
        self.page.locator("header.site-header #theme-toggle").click()
        self.page.wait_for_function("() => document.documentElement.dataset.theme === 'dark'")
        colors = self.page.evaluate(
            """() => {
                const panel = document.querySelector('.calendar-day-panel');
                const title = document.querySelector('.calendar-event-title');
                const number = document.querySelector('[data-calendar-day].is-today .calendar-day-number');
                return {
                    panelBg: getComputedStyle(panel).backgroundColor,
                    titleColor: getComputedStyle(title).color,
                    numberColor: getComputedStyle(number).color,
                };
            }"""
        )
        self.assertNotEqual(colors["panelBg"], colors["titleColor"])
        self.assertNotEqual(colors["panelBg"], colors["numberColor"])
        # Warna tarikh kekal boleh dibaca dalam mod gelap.
        circle = self.page.locator(f'[data-calendar-day][data-date="{today}"] .calendar-day-number')
        self.assertEqual(circle.evaluate("(el) => getComputedStyle(el).color"), "rgb(255, 255, 255)")
        self.assertEqual(
            self.page.evaluate("() => localStorage.getItem('perpustakaan-trial-spm:v1:theme')"),
            "dark",
        )
        self.assertEqual(self.errors, [])

    def test_calendar_mobile_fits_one_screen_no_overflow_and_touch_targets(self):
        self.context.close()
        self.context = self.browser.new_context(viewport={"width": 360, "height": 740}, service_workers="block")
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.stub_exec(recent={})
        self.open("#/kalendar")
        self.page.wait_for_selector("#calendar-view")
        self.assertFalse(self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"))

        # Seluruh bulan (termasuk baris minggu) muat di atas menu bawah dalam satu skrin.
        fits = self.page.evaluate(
            """() => {
                const grid = document.querySelector('.calendar-grid').getBoundingClientRect();
                const weekdays = document.querySelector('.calendar-weekdays').getBoundingClientRect();
                const nav = document.querySelector('nav.bottom-nav').getBoundingClientRect();
                return { weekdaysTop: weekdays.top, gridBottom: grid.bottom, navTop: nav.top };
            }"""
        )
        self.assertGreaterEqual(fits["weekdaysTop"], 0)
        self.assertLessEqual(fits["gridBottom"], fits["navTop"])

        # Butang + dan borang muat mudah alih tanpa overflow; sasaran sentuh >= 44px.
        self.page.set_viewport_size({"width": 360, "height": 520})
        self.page.locator("[data-calendar-add]").click()
        self.page.wait_for_selector(".calendar-sheet #calendar-event-form")
        sheet_geometry = self.page.evaluate(
            """() => {
                const sheet = document.querySelector('.calendar-sheet').getBoundingClientRect();
                const nav = document.querySelector('nav.bottom-nav').getBoundingClientRect();
                const submit = document.querySelector("#calendar-event-form button[type='submit']").getBoundingClientRect();
                const cancel = document.querySelector("#calendar-event-form [data-note-cancel]").getBoundingClientRect();
                return {
                    sheetTop: sheet.top,
                    sheetBottom: sheet.bottom,
                    navTop: nav.top,
                    submitTop: submit.top,
                    submitBottom: submit.bottom,
                    cancelTop: cancel.top,
                    cancelBottom: cancel.bottom,
                    vw: window.innerWidth,
                    vh: window.innerHeight,
                };
            }"""
        )
        self.assertGreaterEqual(sheet_geometry["sheetTop"], 0)
        self.assertLessEqual(sheet_geometry["sheetBottom"], sheet_geometry["navTop"] + 1)
        self.assertGreaterEqual(sheet_geometry["submitTop"], 0)
        self.assertLessEqual(sheet_geometry["submitBottom"], sheet_geometry["navTop"])
        self.assertGreaterEqual(sheet_geometry["cancelTop"], 0)
        self.assertLessEqual(sheet_geometry["cancelBottom"], sheet_geometry["navTop"])
        self.assertLessEqual(sheet_geometry["submitBottom"], sheet_geometry["vh"])
        self.assertEqual(self.page.locator("#calendar-event-form button[type='submit']").inner_text().strip(), "Tambah")
        self.assertEqual(self.page.locator("#calendar-event-form [data-note-cancel]").inner_text().strip(), "Batal")
        self.page.locator("#calendar-event-title").fill("Acara mudah alih")
        self.page.locator("#calendar-event-note").fill("Nota panjang untuk menguji susun atur telefon tanpa melimpah ke tepi kanan skrin.")
        self.page.locator("#calendar-event-form button[type='submit']").click()
        self.page.locator(".calendar-event", has_text="Acara mudah alih").wait_for()
        self.assertFalse(self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"))
        self.assert_touch_targets("#calendar-view")
        self.assert_touch_targets("nav.bottom-nav")

        # Menu bawah tidak menutup kandungan: padding badan sekurang-kurangnya tinggi menu.
        spacing = self.page.evaluate(
            """() => ({
                paddingBottom: parseFloat(getComputedStyle(document.body).paddingBottom),
                navHeight: document.querySelector('nav.bottom-nav').getBoundingClientRect().height,
            })"""
        )
        self.assertGreaterEqual(spacing["paddingBottom"], spacing["navHeight"])
        self.assertEqual(self.errors, [])

    def test_compact_home_calendar_and_countdown_geometry_360_and_390(self):
        future = (datetime.now().date() + timedelta(days=2)).isoformat()
        manifest = personal_manifest(
            extra_folders=[
                {"id": "dua", "name": "Kertas Trial"},
                {"id": "tiga", "name": "Nota Ringkas"},
            ]
        )
        for width, height in ((360, 740), (390, 844)):
            self.context.close()
            self.context = self.browser.new_context(
                viewport={"width": width, "height": height}, service_workers="block"
            )
            self.page = self.context.new_page()
            self.errors = []
            self.page.on("pageerror", lambda error: self.errors.append(str(error)))
            self._install_default_exec()
            self.stub_exec(recent={})
            self.page.route(
                "**/data/library.json",
                lambda route: route.fulfill(
                    status=200,
                    content_type="application/json",
                    body=json.dumps(manifest),
                ),
            )
            self.stub_live_manifest(manifest)
            kelas_item = json.dumps({
                "id": "k-next",
                "title": "Klinik Fizik",
                "subject": "Fizik",
                "organizer": "Cikgu Rahman",
                "date": future,
                "dateKey": future,
                "time": "8.00 malam",
                "platform": "Zoom",
                "joinUrl": "https://zoom.us/j/123",
                "posterUrl": "",
            })
            self.page.add_init_script(
                "localStorage.setItem('perpustakaan-trial-spm:v1:kelas-cache',"
                " JSON.stringify({ items: [" + kelas_item + "], fetchedAt: '', savedAt: Date.now() }));"
            )

            self.open()
            self.page.wait_for_selector("#home")
            self.page.wait_for_selector("#koleksi-utama a.folder-card")
            home = self.page.evaluate(
                """() => {
                    const brand = document.querySelector('.brand-name');
                    const sub = document.querySelector('.brand-sub');
                    const hero = document.querySelector('.hero-intro').getBoundingClientRect();
                    const heading = document.querySelector('.hero-intro h1');
                    const lead = document.querySelector('.hero-intro .hero-lead');
                    const stats = document.querySelector('#statistik');
                    const nav = document.querySelector('nav.bottom-nav').getBoundingClientRect();
                    const cards = [...document.querySelectorAll('#koleksi-utama .folder-card')]
                      .map((el) => el.getBoundingClientRect());
                    const firstCard = document.querySelector('#koleksi-utama .folder-card');
                    const firstIcon = firstCard.querySelector('.folder-card-icon').getBoundingClientRect();
                    const stripTitle = document.querySelector('.home-strip-countdown .home-strip-value');
                    const stripDate = document.querySelector('.home-strip-countdown-date');
                    const stripDays = document.querySelector('.home-strip-days-number');
                    return {
                        brand: brand.textContent.trim(),
                        sub: sub.textContent.trim(),
                        brandClipped: brand.scrollWidth > brand.clientWidth + 1
                          || getComputedStyle(brand).textOverflow === 'ellipsis'
                          || brand.getBoundingClientRect().right > window.innerWidth,
                        heroHeight: hero.height,
                        headingSize: getComputedStyle(heading).fontSize,
                        leadSize: getComputedStyle(lead).fontSize,
                        statsLines: Math.round(stats.getBoundingClientRect().height / parseFloat(getComputedStyle(stats).lineHeight)),
                        hasSearch: Boolean(document.querySelector('#home .hero-search, #home .hero-example')),
                        strips: [...document.querySelectorAll('.home-strip')].map((el) => el.innerText),
                        cardCount: cards.length,
                        folderHeight: firstCard.getBoundingClientRect().height,
                        folderIcon: firstIcon.width,
                        folderNameSize: getComputedStyle(firstCard.querySelector('.folder-card-name')).fontSize,
                        folderMetaSize: getComputedStyle(firstCard.querySelector('.folder-card-meta')).fontSize,
                        stripTitleSize: getComputedStyle(stripTitle).fontSize,
                        stripDateSize: getComputedStyle(stripDate).fontSize,
                        stripDaysSize: getComputedStyle(stripDays).fontSize,
                        scrollWidth: document.documentElement.scrollWidth,
                        innerWidth: window.innerWidth,
                    };
                }"""
            )
            self.assertEqual(home["brand"], "Pustaka SPM")
            self.assertEqual(home["sub"], "BATCH 10")
            self.assertFalse(home["brandClipped"])
            self.assertLess(home["heroHeight"], 140)
            self.assertEqual(home["headingSize"], "24px")
            self.assertEqual(home["leadSize"], "14px")
            self.assertEqual(home["statsLines"], 1)
            self.assertFalse(home["hasSearch"])
            self.assertEqual(home["cardCount"], 3)
            self.assertAlmostEqual(home["folderHeight"], 68, delta=0.5)
            self.assertAlmostEqual(home["folderIcon"], 36, delta=0.5)
            self.assertEqual(home["folderNameSize"], "14px")
            self.assertEqual(home["folderMetaSize"], "11px")
            self.assertEqual(len(home["strips"]), 2)
            self.assertIn("countdown terdekat", home["strips"][0].lower())
            self.assertIn("PSV", home["strips"][0])
            self.assertIn("2 Februari 2027", home["strips"][0])
            self.assertEqual(home["stripTitleSize"], "16px")
            self.assertEqual(home["stripDateSize"], "12px")
            self.assertEqual(home["stripDaysSize"], "22px")
            self.assertIn("kelas seterusnya", home["strips"][1].lower())
            self.assertIn("Klinik Fizik", home["strips"][1])
            self.assertFalse(home["scrollWidth"] > home["innerWidth"] + 1)
            self.assertEqual(
                self.page.locator('meta[name="theme-color"]').get_attribute("content"), "#f6f5f1"
            )
            self.page.emulate_media(color_scheme="dark")
            self.page.wait_for_function(
                "() => document.querySelector('meta[name=theme-color]').content === '#0f1412'"
            )
            self.page.emulate_media(color_scheme="light")

            self.open("#/kalendar")
            self.page.wait_for_selector("#calendar-view")
            calendar = self.page.evaluate(
                """() => {
                    const pill = document.querySelector('#calendar-month-label').getBoundingClientRect();
                    const days = [...document.querySelectorAll('[data-calendar-day]')];
                    const circle = days[0].querySelector('.calendar-day-number').getBoundingClientRect();
                    const selected = document.querySelector('[data-calendar-day].is-selected .calendar-day-number');
                    const panel = document.querySelector('.calendar-day-panel');
                    const panelStyle = getComputedStyle(panel);
                    const handle = getComputedStyle(panel, '::before');
                    const fab = document.querySelector('[data-calendar-add]').getBoundingClientRect();
                    const big = document.querySelector('.calendar-day-big');
                    const outside = days.filter((el) => el.classList.contains('is-outside'));
                    return {
                        pillWidth: pill.width,
                        pillHeight: pill.height,
                        weekdays: [...document.querySelectorAll('.calendar-weekdays span')].map((el) => el.textContent.trim()),
                        circleWidth: circle.width,
                        circleHeight: circle.height,
                        rowPitch: days[7].getBoundingClientRect().top - days[0].getBoundingClientRect().top,
                        outsideCount: outside.length,
                        outsideOpacity: outside.length ? parseFloat(getComputedStyle(outside[0]).opacity) : 1,
                        selectedBg: getComputedStyle(selected).backgroundColor,
                        panelBottomRadius: panelStyle.borderBottomLeftRadius,
                        panelBottomRadiusRight: panelStyle.borderBottomRightRadius,
                        handleWidth: handle.width,
                        handleHeight: handle.height,
                        fabWidth: fab.width,
                        fabHeight: fab.height,
                        fabPosition: getComputedStyle(document.querySelector('[data-calendar-add]')).position,
                        hasTodayLabel: document.querySelector('.calendar-day-heading .eyebrow').textContent.trim(),
                        bigSize: getComputedStyle(big).fontSize,
                        countText: document.querySelector('.calendar-day-count').textContent.trim(),
                    };
                }"""
            )
            self.assertAlmostEqual(calendar["pillWidth"], 140, delta=0.5)
            self.assertAlmostEqual(calendar["pillHeight"], 37, delta=0.5)
            self.assertEqual(
                calendar["weekdays"],
                ["Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu", "Ahad"],
            )
            self.assertAlmostEqual(calendar["circleWidth"], 38, delta=0.5)
            self.assertAlmostEqual(calendar["circleHeight"], 38, delta=0.5)
            self.assertAlmostEqual(calendar["rowPitch"], 50, delta=0.5)
            self.assertGreater(calendar["outsideCount"], 0)
            self.assertLess(calendar["outsideOpacity"], 1)
            self.assertNotIn(calendar["selectedBg"], ("rgba(0, 0, 0, 0)", "transparent"))
            self.assertEqual(calendar["panelBottomRadius"], "20px")
            self.assertEqual(calendar["panelBottomRadiusRight"], "20px")
            self.assertEqual(calendar["handleWidth"], "40px")
            self.assertEqual(calendar["handleHeight"], "3px")
            self.assertAlmostEqual(calendar["fabWidth"], 62, delta=0.5)
            self.assertAlmostEqual(calendar["fabHeight"], 62, delta=0.5)
            self.assertEqual(calendar["fabPosition"], "fixed")
            self.assertEqual(calendar["hasTodayLabel"], "HARI INI")
            self.assertEqual(calendar["bigSize"], "26px")
            self.assertEqual(calendar["countText"], "0 acara")

            self.page.locator("[data-calendar-add]").click()
            self.page.wait_for_selector("#calendar-event-form")
            self.page.locator("#calendar-event-title").fill("Acara padat")
            self.page.locator("#calendar-event-start").fill("08:00")
            self.page.locator("#calendar-event-form button[type='submit']").click()
            event = self.page.locator(".calendar-event", has_text="Acara padat")
            event.wait_for()
            event_geometry = event.evaluate(
                """(el) => {
                    const style = getComputedStyle(el);
                    const menu = el.querySelector('.calendar-event-menu-btn').getBoundingClientRect();
                    return {
                        height: el.getBoundingClientRect().height,
                        radius: style.borderTopLeftRadius,
                        menuWidth: menu.width,
                        menuHeight: menu.height,
                        menuText: el.querySelector('.calendar-event-menu-btn').textContent.trim(),
                    };
                }"""
            )
            self.assertAlmostEqual(event_geometry["height"], 60, delta=0.5)
            self.assertEqual(event_geometry["radius"], "16px")
            self.assertGreaterEqual(event_geometry["menuWidth"], 44)
            self.assertGreaterEqual(event_geometry["menuHeight"], 44)
            self.assertEqual(event_geometry["menuText"], "⋮")

            self.open("#/countdown")
            self.page.wait_for_selector("#countdown-view")
            countdown = self.page.evaluate(
                """() => {
                    const card = document.querySelector('.countdown-card');
                    const days = card.querySelector('.countdown-days').getBoundingClientRect();
                    const emoji = card.querySelector('.countdown-emoji').getBoundingClientRect();
                    const title = card.querySelector('.countdown-title');
                    const date = card.querySelector('.countdown-date');
                    const number = card.querySelector('.countdown-days-number');
                    const add = document.querySelector('[data-countdown-add]').getBoundingClientRect();
                    const grid = getComputedStyle(document.querySelector('.countdown-grid'));
                    const parse = (value) => value.match(/\\d+/g).map(Number);
                    const lum = (value) => {
                        const [r, g, b] = parse(value).slice(0, 3).map((v) => {
                            const c = v / 255;
                            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
                        });
                        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
                    };
                    const contrast = (a, b) => {
                        const la = lum(a), lb = lum(b);
                        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
                    };
                    const cardStyle = getComputedStyle(card);
                    const blockStyle = getComputedStyle(card.querySelector('.countdown-days'));
                    return {
                        headingSize: getComputedStyle(document.querySelector('.countdown-head h1')).fontSize,
                        addWidth: add.width,
                        addHeight: add.height,
                        cardHeight: card.getBoundingClientRect().height,
                        cardRadius: cardStyle.borderTopLeftRadius,
                        gridGap: grid.rowGap,
                        cardLeft: card.getBoundingClientRect().left,
                        emojiWidth: emoji.width,
                        emojiHeight: emoji.height,
                        titleSize: getComputedStyle(title).fontSize,
                        dateSize: getComputedStyle(date).fontSize,
                        daysWidth: days.width,
                        numberSize: getComputedStyle(number).fontSize,
                        cardContrast: contrast(cardStyle.color, cardStyle.backgroundColor),
                        blockContrast: contrast(blockStyle.color, blockStyle.backgroundColor),
                    };
                }"""
            )
            self.assertEqual(countdown["headingSize"], "32px")
            self.assertAlmostEqual(countdown["addWidth"], 44, delta=0.5)
            self.assertAlmostEqual(countdown["addHeight"], 44, delta=0.5)
            self.assertAlmostEqual(countdown["cardHeight"], 70, delta=0.5)
            self.assertEqual(countdown["cardRadius"], "14px")
            self.assertEqual(countdown["gridGap"], "7px")
            self.assertAlmostEqual(countdown["cardLeft"], 12, delta=1)
            self.assertAlmostEqual(countdown["emojiWidth"], 40, delta=0.5)
            self.assertAlmostEqual(countdown["emojiHeight"], 40, delta=0.5)
            self.assertEqual(countdown["titleSize"], "16px")
            self.assertEqual(countdown["dateSize"], "12px")
            self.assertAlmostEqual(countdown["daysWidth"], 88, delta=0.5)
            self.assertEqual(countdown["numberSize"], "22px")
            self.assertGreaterEqual(countdown["cardContrast"], 4.5)
            self.assertGreaterEqual(countdown["blockContrast"], 4.5)

            # Warna terang pengguna: teks menjadi gelap dan blok kanan lebih gelap.
            self.page.evaluate(
                """() => localStorage.setItem('perpustakaan-trial-spm:v1:countdowns', JSON.stringify([
                    { id: 'terang', title: 'Kad Terang', date: '2027-02-02', emoji: '☀️', color: '#FEF3C7' }
                ]))"""
            )
            self.page.reload()
            self.page.wait_for_selector("#countdown-view")
            light_card = self.page.evaluate(
                """() => {
                    const card = document.querySelector('.countdown-card');
                    const block = card.querySelector('.countdown-days');
                    const parse = (value) => value.match(/\\d+/g).map(Number);
                    const lum = (value) => {
                        const [r, g, b] = parse(value).slice(0, 3).map((v) => {
                            const c = v / 255;
                            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
                        });
                        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
                    };
                    const cardStyle = getComputedStyle(card);
                    const blockStyle = getComputedStyle(block);
                    return {
                        ink: cardStyle.color,
                        cardLum: lum(cardStyle.backgroundColor),
                        blockLum: lum(blockStyle.backgroundColor),
                    };
                }"""
            )
            self.assertEqual(light_card["ink"], "rgb(17, 17, 17)")
            self.assertLess(light_card["blockLum"], light_card["cardLum"])
            self.assertEqual(self.errors, [])

    def test_file_cards_compact_and_actions_in_menu_and_theme_nav(self):
        self.open(f"#/folder/{SBP_BI_2025}")
        self.page.wait_for_selector(f'.file-row[data-file-id="{PDF_ID}"]')
        row = self.page.locator(f'.file-row[data-file-id="{PDF_ID}"]')
        geo = row.evaluate(
            """(el) => {
                const icon = el.querySelector('.file-kind-icon').getBoundingClientRect();
                const name = el.querySelector('.file-name');
                const actions = el.querySelector('.file-actions');
                const download = actions.querySelector('.file-download').getBoundingClientRect();
                const menu = el.querySelector('.file-menu');
                const list = el.querySelector('.file-menu-list');
                return {
                    height: el.getBoundingClientRect().height,
                    iconWidth: icon.width,
                    iconHeight: icon.height,
                    nameSize: getComputedStyle(name).fontSize,
                    lineClamp: getComputedStyle(name).webkitLineClamp,
                    kindInMeta: Boolean(el.querySelector('.file-meta-line .file-kind-label')),
                    oldNameLine: el.querySelectorAll('.file-name-line').length,
                    metaNewCount: el.querySelectorAll('.file-meta-line [data-new-badge]').length,
                    downloadWidth: download.width,
                    downloadHeight: download.height,
                    visibleDownload: actions.querySelectorAll(':scope > .file-download').length,
                    menuOpen: menu.open,
                    listDisplay: getComputedStyle(list).display,
                    favoriteInMenu: Boolean(list.querySelector('[data-favorite-toggle]')),
                    shareInMenu: Boolean(list.querySelector('[data-share-type]')),
                    copyInMenu: Boolean(list.querySelector('[data-copy-type]')),
                    borderTop: getComputedStyle(actions).borderTopWidth,
                };
            }"""
        )
        self.assertAlmostEqual(geo["height"], 76, delta=2)
        self.assertAlmostEqual(geo["iconWidth"], 40, delta=0.5)
        self.assertAlmostEqual(geo["iconHeight"], 40, delta=0.5)
        self.assertEqual(geo["nameSize"], "14px")
        self.assertEqual(geo["lineClamp"], "2")
        self.assertTrue(geo["kindInMeta"])
        self.assertEqual(geo["oldNameLine"], 0)
        self.assertAlmostEqual(geo["downloadWidth"], 36, delta=0.5)
        self.assertAlmostEqual(geo["downloadHeight"], 36, delta=0.5)
        self.assertEqual(geo["visibleDownload"], 1)
        self.assertFalse(geo["menuOpen"])
        self.assertTrue(geo["favoriteInMenu"])
        self.assertTrue(geo["shareInMenu"])
        self.assertTrue(geo["copyInMenu"])
        self.assertEqual(geo["borderTop"], "0px")

        # Bintang, kongsi dan salin pautan hanya kelihatan selepas menu ⋮ dibuka.
        menu_btn = row.locator(".file-menu-btn")
        self.assertEqual(menu_btn.inner_text().strip(), "⋮")
        self.assertFalse(row.locator('[data-favorite-toggle]').is_visible())
        menu_btn.click()
        self.assertTrue(row.locator('[data-favorite-toggle]').is_visible())
        self.assertTrue(row.locator('[data-share-type]').is_visible())
        self.assertTrue(row.locator('[data-copy-type]').is_visible())
        row.locator('[data-favorite-toggle]').click()
        self.assertEqual(row.locator('[data-favorite-toggle]').get_attribute("aria-pressed"), "true")

        # Bar navigasi bawah mengikut mod cerah/gelap.
        light_nav = self.page.evaluate("() => getComputedStyle(document.querySelector('nav.bottom-nav')).backgroundColor")
        self.assertEqual(light_nav, "rgb(255, 255, 255)")
        self.page.emulate_media(color_scheme="dark")
        self.page.wait_for_function(
            """() => document.querySelector('meta[name=theme-color]').content === '#0f1412'
                && getComputedStyle(document.querySelector('nav.bottom-nav')).backgroundColor === 'rgb(23, 31, 28)'"""
        )
        dark_nav = self.page.evaluate("() => getComputedStyle(document.querySelector('nav.bottom-nav')).backgroundColor")
        self.assertEqual(dark_nav, "rgb(23, 31, 28)")
        self.page.locator("#theme-toggle").click()
        self.page.wait_for_function(
            """() => document.documentElement.dataset.theme === 'light'
                && getComputedStyle(document.querySelector('nav.bottom-nav')).backgroundColor === 'rgb(255, 255, 255)'"""
        )
        forced_light_nav = self.page.evaluate("() => getComputedStyle(document.querySelector('nav.bottom-nav')).backgroundColor")
        self.assertEqual(forced_light_nav, "rgb(255, 255, 255)")
        self.page.locator("#theme-toggle").click()
        self.page.wait_for_function(
            """() => document.documentElement.dataset.theme === 'dark'
                && getComputedStyle(document.querySelector('nav.bottom-nav')).backgroundColor === 'rgb(23, 31, 28)'"""
        )
        forced_dark_nav = self.page.evaluate("() => getComputedStyle(document.querySelector('nav.bottom-nav')).backgroundColor")
        self.assertEqual(forced_dark_nav, "rgb(23, 31, 28)")

    def test_countdown_long_title_wraps_at_360_with_large_font(self):
        self.open("#/countdown")
        self.page.wait_for_selector("#countdown-view")
        self.page.evaluate(
            """() => localStorage.setItem('perpustakaan-trial-spm:v1:countdowns', JSON.stringify([
                { id: 'panjang', title: 'Countdown Percubaan SPM Biologi Kertas 2', date: '2027-02-02', emoji: '🧪', color: '#15803D' }
            ]))"""
        )
        self.page.set_viewport_size({"width": 360, "height": 740})
        self.page.reload()
        self.page.wait_for_selector("#countdown-view")
        self.page.evaluate("() => { document.documentElement.style.fontSize = '200%'; }")
        page_check = self.page.evaluate(
            """() => {
                const card = document.querySelector('.countdown-card');
                const title = card.querySelector('.countdown-title');
                const date = card.querySelector('.countdown-date');
                const days = card.querySelector('.countdown-days');
                const titleRect = title.getBoundingClientRect();
                const daysRect = days.getBoundingClientRect();
                const cardRect = card.getBoundingClientRect();
                return {
                    titleLines: Math.round(titleRect.height / parseFloat(getComputedStyle(title).lineHeight)),
                    titleClippedX: title.scrollWidth > title.clientWidth + 1,
                    titleClippedY: title.scrollHeight > title.clientHeight + 1,
                    titleOverlapsDays: titleRect.right > daysRect.left + 1,
                    titleOutsideCard: titleRect.bottom > cardRect.bottom + 1 || titleRect.left < cardRect.left - 1,
                    dateVisible: date.getBoundingClientRect().height > 0 && date.getBoundingClientRect().bottom <= cardRect.bottom + 1,
                    cardHeight: cardRect.height,
                    pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
                };
            }"""
        )
        self.assertGreaterEqual(page_check["titleLines"], 2)
        self.assertFalse(page_check["titleClippedX"])
        self.assertFalse(page_check["titleClippedY"])
        self.assertFalse(page_check["titleOverlapsDays"])
        self.assertFalse(page_check["titleOutsideCard"])
        self.assertTrue(page_check["dateVisible"])
        self.assertGreater(page_check["cardHeight"], 70)
        self.assertFalse(page_check["pageOverflow"])

        self.open("#/")
        self.page.wait_for_selector("#home")
        self.page.evaluate("() => { document.documentElement.style.fontSize = '200%'; }")
        strip_check = self.page.evaluate(
            """() => {
                const strip = document.querySelector('.home-strip-countdown');
                const main = strip.querySelector('.home-strip-countdown-main');
                const title = strip.querySelector('.home-strip-value');
                const days = strip.querySelector('.home-strip-days');
                return {
                    clipped: title.scrollWidth > title.clientWidth + 1 || title.scrollHeight > title.clientHeight + 1,
                    overlap: main.getBoundingClientRect().right > days.getBoundingClientRect().left + 1,
                    inside: title.getBoundingClientRect().bottom <= strip.getBoundingClientRect().bottom + 1,
                    pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
                };
            }"""
        )
        self.assertFalse(strip_check["clipped"])
        self.assertFalse(strip_check["overlap"])
        self.assertTrue(strip_check["inside"])
        self.assertFalse(strip_check["pageOverflow"])

    # ---------- Fasa 5: Countdown dan Kelas Percuma ----------

    def _today_key(self):
        return datetime.now().strftime("%Y-%m-%d")

    def test_soalan_groups_toggle_search_subject_and_share(self):
        items = [
            {"id": "soalan-2", "big": "Bab 1", "title": "Soalan Daya", "url": "https://example.com/1", "subject": "Fizik"},
            {"id": "soalan-3", "big": "Bab 1", "title": "Soalan Tekanan", "url": "https://example.com/2", "subject": "Fizik"},
            {"id": "soalan-4", "big": "Bab 2", "title": "Soalan Asid", "url": "https://example.com/3", "subject": "Kimia"},
        ]
        calls = self.stub_exec(recent={}, soalan=items)
        self.open("#/soalan")
        self.page.wait_for_selector("#soalan-view")
        self.assertTrue(any("action=soalan" in url for url in calls))
        self.assertEqual(self.page.locator("#nav-soalan").get_attribute("aria-current"), "page")
        self.assertEqual(self.page.locator(".soalan-group").count(), 2)
        self.assertEqual(self.page.locator(".soalan-item").count(), 0)
        self.page.locator('[data-soalan-group-toggle="Bab 1"]').click()
        self.assertEqual(self.page.locator(".soalan-item").count(), 2)
        self.assertEqual(self.page.locator("[data-soalan-answer]").first.get_attribute("href"), "https://example.com/1")
        self.assertEqual(self.page.locator("[data-soalan-share]").count(), 2)
        # Carian dalam kedua-dua tajuk besar dan tajuk soalan.
        self.page.locator("#soalan-search").fill("bab 2 asid")
        self.assertEqual(self.page.locator(".soalan-group").count(), 1)
        self.assertEqual(self.page.locator(".soalan-item").count(), 1)
        self.page.locator("[data-soalan-clear]").click()
        self.assertEqual(self.page.locator(".soalan-group").count(), 2)
        # Penapis subjek.
        self.page.locator('[data-soalan-subject="Kimia"]').click()
        self.assertEqual(self.page.locator(".soalan-group").count(), 1)
        self.assertEqual(self.page.locator(".soalan-group-title").inner_text().strip(), "Bab 2")

    def test_countdown_defaults_add_edit_delete_color_and_persistence(self):
        self.stub_exec(recent={})
        self.open("#/countdown")
        self.page.wait_for_selector("#countdown-view")
        self.assertIn("Countdown", self.page.title())
        # Countdown ialah tab dalam halaman Kalendar; menu bawah kekal pada Kalendar.
        self.assertEqual(self.page.locator("#nav-kalendar").get_attribute("aria-current"), "page")
        self.assertEqual(self.page.locator('[data-workspace-tab="countdown"]').get_attribute("aria-current"), "page")

        cards = self.page.locator(".countdown-card")
        self.assertEqual(cards.count(), 6)
        titles = [text.strip() for text in self.page.locator(".countdown-title").all_inner_texts()]
        self.assertEqual(
            titles,
            [
                "PSV",
                "Prinsip Perakaunan",
                "Perniagaan",
                "UTQH Pendidikan Islam",
                "UTQH Al-Quran & As-Sunnah",
                "Lisan Bahasa Arab",
            ],
        )
        # Tarikh asal 2027 dan baki hari dikira dengan betul.
        psv = self.page.locator('.countdown-card[data-countdown-id="seed-psv"]')
        expected_psv = (datetime(2027, 2, 2).date() - datetime.now().date()).days
        self.assertIn(str(abs(expected_psv)), psv.inner_text())
        self.assertIn("2 Februari 2027", psv.inner_text())
        self.assertIn("hari lagi" if expected_psv > 0 else "hari lepas", psv.inner_text())
        self.assertIsNone(
            self.page.evaluate("() => localStorage.getItem('perpustakaan-trial-spm:v1:countdowns')")
        )

        # Tambah countdown dengan emoji, warna pratetap dan kod hex tersuai.
        self.page.locator("[data-countdown-add]").click()
        self.page.wait_for_selector("#countdown-form")
        self.assertEqual(self.page.locator("#countdown-form").get_attribute("role"), None)
        self.page.locator("#countdown-title").fill("Biologi Kertas 1")
        self.page.locator("#countdown-date").fill("2027-06-15")
        self.page.locator("#countdown-emoji").fill("🧪")
        self.page.locator('[data-countdown-color="#15803d"]').click()
        self.assertEqual(self.page.locator("#countdown-color").input_value(), "#15803D")
        self.assertEqual(self.page.locator("#countdown-color-hex").input_value(), "#15803D")
        self.assertEqual(self.page.locator("#countdown-color-picker").input_value(), "#15803d")
        # Input hex tidak sah tidak mengubah warna; hex sah mengemas kini pemilih.
        self.page.locator("#countdown-color-hex").fill("#12")
        self.assertEqual(self.page.locator("#countdown-color").input_value(), "#15803D")
        self.page.locator("#countdown-color-hex").fill("#112233")
        self.assertEqual(self.page.locator("#countdown-color").input_value(), "#112233")
        self.assertEqual(self.page.locator("#countdown-color-picker").input_value(), "#112233")
        self.page.locator("#countdown-form button[type='submit']").click()
        self.page.wait_for_function("() => !document.querySelector('#countdown-form')")
        self.assertEqual(self.page.locator(".countdown-card").count(), 7)

        new_card = self.page.locator(".countdown-card", has_text="Biologi Kertas 1")
        self.assertEqual(new_card.locator(".countdown-emoji").inner_text().strip(), "🧪")
        self.assertEqual(new_card.locator(".countdown-title").inner_text().strip(), "Biologi Kertas 1")
        self.assertIn("15 Jun 2027", new_card.inner_text())
        expected_new = (datetime(2027, 6, 15).date() - datetime.now().date()).days
        self.assertIn(str(expected_new), new_card.inner_text())
        self.assertIn("#112233", new_card.get_attribute("style") or "")
        stored = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:countdowns'))")
        self.assertEqual(len(stored), 7)
        added = next(item for item in stored if item["title"] == "Biologi Kertas 1")
        self.assertEqual(added["date"], "2027-06-15")
        self.assertEqual(added["emoji"], "🧪")
        self.assertEqual(added["color"], "#112233")

        # Edit: tukar tajuk, tarikh dan warna melalui pemilih warna.
        new_card.locator("[data-countdown-edit]").click()
        self.page.wait_for_selector("#countdown-form")
        self.assertEqual(self.page.locator("#countdown-title").input_value(), "Biologi Kertas 1")
        self.page.locator("#countdown-title").fill("Biologi Kertas 2")
        self.page.locator("#countdown-date").fill("2027-06-16")
        self.page.locator("#countdown-color-picker").fill("#dc2626")
        self.assertEqual(self.page.locator("#countdown-color-hex").input_value(), "#DC2626")
        self.page.locator("#countdown-form button[type='submit']").click()
        self.page.wait_for_function("() => !document.querySelector('#countdown-form')")
        edited = self.page.locator(".countdown-card", has_text="Biologi Kertas 2")
        self.assertEqual(edited.locator(".countdown-title").inner_text().strip(), "Biologi Kertas 2")
        self.assertIn("16 Jun 2027", edited.inner_text())
        self.assertIn("#DC2626", edited.get_attribute("style") or "")
        stored = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:countdowns'))")
        self.assertEqual(len(stored), 7)
        self.assertEqual(next(item for item in stored if item["title"] == "Biologi Kertas 2")["color"], "#DC2626")

        # Muat semula: data kekal daripada localStorage.
        self.open("#/countdown")
        self.page.wait_for_selector("#countdown-view")
        self.assertEqual(self.page.locator(".countdown-card").count(), 7)
        self.assertEqual(self.page.locator(".countdown-card", has_text="Biologi Kertas 2").count(), 1)

        # Padam countdown baharu; acara asal 2027 kekal.
        self.page.locator(".countdown-card", has_text="Biologi Kertas 2").locator("[data-countdown-delete]").click()
        self.page.wait_for_function("() => document.querySelectorAll('.countdown-card').length === 6")
        self.assertEqual(self.page.locator(".countdown-card", has_text="Biologi Kertas 2").count(), 0)
        stored = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:countdowns'))")
        self.assertEqual(len(stored), 6)

        # Telefon: tiada limpahan mendatar dan sasaran sentuh mencukupi.
        self.page.set_viewport_size({"width": 360, "height": 740})
        self.page.reload()
        self.page.wait_for_selector("#countdown-view")
        self.assertFalse(self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"))
        self.assert_touch_targets("#countdown-view")
        self.assertEqual(self.errors, [])

    def test_kelas_lists_filters_hides_past_and_actions(self):
        today = datetime.now().date()
        future = (today + timedelta(days=5)).isoformat()
        past = (today - timedelta(days=3)).isoformat()
        items = [
            {
                "id": "k1",
                "title": "Klinik Matematik Tambahan",
                "subject": "Matematik",
                "organizer": "Cikgu Aina",
                "date": future,
                "dateKey": future,
                "time": "8.00 malam",
                "platform": "Zoom",
                "joinUrl": "https://zoom.us/j/123456",
                "posterUrl": "",
                "info": "Bawa buku nota dan kalkulator.\nFokus kepada soalan ramalan topik Algebra dan Statistik.\nSesi soal jawab selepas kelas.",
            },
            {
                "id": "k2",
                "title": "Ulang Kaji Fizik",
                "subject": "Fizik",
                "organizer": "Cikgu Rahman",
                "date": future,
                "dateKey": future,
                "time": "9.00 malam",
                "platform": "Google Meet",
                "joinUrl": "https://meet.google.com/abc-defg-hij",
                "posterUrl": "",
                "info": "",
            },
            {
                "id": "k3",
                "title": "Kelas Lepas Biologi",
                "subject": "Biologi",
                "organizer": "Cikgu Lama",
                "date": past,
                "dateKey": past,
                "time": "8.00 malam",
                "platform": "Zoom",
                "joinUrl": "",
                "posterUrl": "",
            },
            {
                "id": "k4",
                "title": "Kelas Tanpa Tarikh",
                "subject": "Bahasa Melayu",
                "organizer": "",
                "date": "",
                "dateKey": "",
                "time": "",
                "platform": "",
                "joinUrl": "",
                "posterUrl": "",
            },
        ]
        calls = self.stub_exec(recent={}, kelas=items)
        self.page.add_init_script(
            "window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__copied.push(text); } } });"
        )
        self.open("#/kelas")
        self.page.wait_for_selector("#kelas-view")
        self.page.wait_for_selector(".kelas-card")
        self.assertIn("Kelas Percuma", self.page.title())
        self.assertEqual(self.page.locator("#nav-kelas").get_attribute("aria-current"), "page")
        self.assertTrue(any("action=kelas" in url for url in calls))

        # Lalai: kelas lepas disembunyikan; kelas tanpa tarikh dikekalkan.
        visible_titles = [t.strip() for t in self.page.locator(".kelas-title").all_inner_texts()]
        self.assertEqual(visible_titles, ["Klinik Matematik Tambahan", "Ulang Kaji Fizik", "Kelas Tanpa Tarikh"])
        self.assertEqual(self.page.locator(".kelas-card").count(), 3)
        self.assertTrue(self.page.locator("#kelas-hide-past").is_checked())
        self.assertIn("3 kelas dipaparkan daripada 4", self.page.locator("[data-kelas-count]").inner_text())

        # Penapis subjek dan butang "Sembunyikan kelas lepas".
        subjects = [t.strip() for t in self.page.locator(".kelas-filter").all_inner_texts()]
        self.assertEqual(subjects, ["Semua", "Bahasa Melayu", "Biologi", "Fizik", "Matematik"])
        self.page.locator('[data-kelas-subject="Fizik"]').click()
        self.page.wait_for_function("() => document.querySelectorAll('.kelas-card').length === 1")
        self.assertEqual(self.page.locator(".kelas-title").inner_text().strip(), "Ulang Kaji Fizik")
        self.page.locator('[data-kelas-subject=""]').click()
        self.page.wait_for_function("() => document.querySelectorAll('.kelas-card').length === 3")
        self.page.locator("#kelas-hide-past").uncheck()
        self.page.wait_for_function("() => document.querySelectorAll('.kelas-card').length === 4")
        self.assertIn("Kelas Lepas Biologi", self.page.locator(".kelas-card").all_inner_texts()[2])
        self.page.locator("#kelas-hide-past").check()
        self.page.wait_for_function("() => document.querySelectorAll('.kelas-card').length === 3")

        # Butang Sertai, Kongsi dan Ingatkan saya.
        card = self.page.locator('.kelas-card[data-kelas-id="k1"]')
        join = card.locator("[data-kelas-join]")
        self.assertEqual(join.inner_text().strip(), "Sertai")
        self.assertEqual(join.get_attribute("href"), "https://zoom.us/j/123456")
        self.assertEqual(join.get_attribute("target"), "_blank")
        share = card.locator("[data-kelas-share]")
        self.assertEqual(share.inner_text().strip(), "Kongsi")
        share.click()
        self.page.wait_for_selector(".toast")
        self.assertIn("Pautan kelas disalin", self.page.locator(".toast").inner_text())
        copied = self.page.evaluate("() => window.__copied")
        self.assertTrue(copied and "https://zoom.us/j/123456" in copied[-1] and "Klinik Matematik Tambahan" in copied[-1])
        remind = card.locator("[data-kelas-remind]")
        self.assertEqual(remind.inner_text().strip(), "Ingatkan saya")
        remind_href = remind.get_attribute("href") or ""
        self.assertIn("calendar.google.com/calendar/render", remind_href)
        remind_query = parse_qs(urlsplit(remind_href).query)
        self.assertEqual(remind_query["action"], ["TEMPLATE"])
        self.assertEqual(
            remind_query["dates"],
            [f"{future.replace('-', '')}/{(today + timedelta(days=6)).isoformat().replace('-', '')}"],
        )
        self.assertEqual(self.page.locator('.kelas-card[data-kelas-id="k4"] [data-kelas-remind]').count(), 0)

        # Kolum Info pilihan: dua baris pertama + butang Baca lagi; kosong tiada paparan.
        info_box = self.page.locator('.kelas-card[data-kelas-id="k1"] .kelas-info')
        self.assertEqual(info_box.count(), 1)
        info_text = info_box.locator(".kelas-info-text")
        self.assertIn("Bawa buku nota", info_text.inner_text())
        self.assertEqual(info_text.evaluate("(el) => getComputedStyle(el).webkitLineClamp"), "2")
        toggle = info_box.locator("[data-kelas-info-toggle]")
        self.assertEqual(toggle.inner_text().strip(), "Baca lagi")
        self.assertEqual(toggle.get_attribute("aria-expanded"), "false")
        toggle.click()
        self.assertTrue(info_box.evaluate("(el) => el.classList.contains('is-expanded')"))
        self.assertEqual(toggle.get_attribute("aria-expanded"), "true")
        self.assertEqual(toggle.inner_text().strip(), "Tutup")
        self.assertEqual(info_text.evaluate("(el) => getComputedStyle(el).webkitLineClamp"), "none")
        toggle.click()
        self.assertFalse(info_box.evaluate("(el) => el.classList.contains('is-expanded')"))
        self.assertEqual(toggle.inner_text().strip(), "Baca lagi")
        self.assertEqual(self.page.locator('.kelas-card[data-kelas-id="k2"] .kelas-info').count(), 0)

        # Cache disimpan untuk paparan pantas/offline.
        cache = self.page.evaluate("() => JSON.parse(localStorage.getItem('perpustakaan-trial-spm:v1:kelas-cache'))")
        self.assertEqual(len(cache["items"]), 4)

        # Apabila kemas kini gagal, senarai cache kekal dipaparkan dengan amaran.
        self.stub_exec(recent={}, kelas_fail=True)
        self.page.reload()
        self.page.wait_for_selector("#kelas-view")
        self.page.wait_for_selector(".kelas-card")
        self.page.wait_for_selector(".kelas-warning")
        self.assertEqual(self.page.locator(".kelas-card").count(), 3)

        # Telefon: tiada limpahan mendatar.
        self.page.set_viewport_size({"width": 360, "height": 740})
        self.page.reload()
        self.page.wait_for_selector("#kelas-view")
        self.page.wait_for_selector(".kelas-card")
        self.assertFalse(self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"))
        self.assertEqual(self.errors, [])

    def test_kelas_hides_classes_after_end_time_malaysia(self):
        today = datetime.now().strftime("%Y-%m-%d")
        tomorrow = (datetime.now().date() + timedelta(days=1)).isoformat()
        now_utc = datetime.now(timezone.utc)
        items = [
            {
                "id": "ended",
                "title": "Kelas Sudah Tamat",
                "subject": "Matematik",
                "organizer": "Cikgu A",
                "date": today,
                "dateKey": today,
                "time": "2-3",
                "startAt": (now_utc - timedelta(hours=2)).isoformat(),
                "endAt": (now_utc - timedelta(hours=1)).isoformat(),
                "platform": "Zoom",
                "joinUrl": "https://zoom.us/j/ended",
                "posterUrl": "",
            },
            {
                "id": "active",
                "title": "Kelas Masih Aktif",
                "subject": "Fizik",
                "organizer": "Cikgu B",
                "date": today,
                "dateKey": today,
                "time": "8.30-10.00 mlm",
                "startAt": (now_utc - timedelta(minutes=30)).isoformat(),
                "endAt": (now_utc + timedelta(hours=1)).isoformat(),
                "platform": "Google Meet",
                "joinUrl": "https://meet.google.com/active",
                "posterUrl": "",
            },
            {
                "id": "tomorrow",
                "title": "Kelas Esok",
                "subject": "Kimia",
                "organizer": "Cikgu C",
                "date": tomorrow,
                "dateKey": tomorrow,
                "time": "9-11 pagi",
                "platform": "Zoom",
                "joinUrl": "https://zoom.us/j/tomorrow",
                "posterUrl": "",
            },
        ]
        self.stub_exec(recent={}, kelas=items)
        self.open("#/kelas")
        self.page.wait_for_selector("#kelas-view")
        self.page.wait_for_selector(".kelas-card")
        titles = [t.strip() for t in self.page.locator(".kelas-title").all_inner_texts()]
        self.assertEqual(titles, ["Kelas Masih Aktif", "Kelas Esok"])
        self.assertIn("2 kelas dipaparkan daripada 3", self.page.locator("[data-kelas-count]").inner_text())
        # Baris tidak dipadam; pengguna boleh lihat kelas lepas dengan menyahtanda.
        self.page.locator("#kelas-hide-past").uncheck()
        self.page.wait_for_function("() => document.querySelectorAll('.kelas-card').length === 3")
        self.assertIn("Kelas Sudah Tamat", self.page.locator(".kelas-card").first.inner_text())

        # Parser masa dan perbandingan waktu tamat Malaysia (contoh dari spesifikasi).
        result = self.page.evaluate(
            """async () => {
                const mod = await import('./js/kelas.js');
                const ranges = {
                    '2-3': mod.parseKelasTimeRange('2-3'),
                    '5.00-6.00': mod.parseKelasTimeRange('5.00-6.00'),
                    '8.30-10.00 mlm': mod.parseKelasTimeRange('8.30-10.00 mlm'),
                    '9-11 pagi': mod.parseKelasTimeRange('9-11 pagi'),
                    '20:30-21:30': mod.parseKelasTimeRange('20:30-21:30'),
                    '2': mod.parseKelasTimeRange('2'),
                    '12': mod.parseKelasTimeRange('12'),
                };
                const item = { dateKey: '2027-01-04', time: '2-3' };
                return {
                    ranges,
                    endAt: mod.kelasEndAt(item),
                    before: mod.isPastKelas(item, '2027-01-04', Date.parse('2027-01-04T06:59:00Z')),
                    atEnd: mod.isPastKelas(item, '2027-01-04', Date.parse('2027-01-04T07:00:00Z')),
                    after: mod.isPastKelas(item, '2027-01-04', Date.parse('2027-01-04T07:01:00Z')),
                    noDate: mod.isPastKelas({ time: '2-3' }, '2027-01-04', Date.parse('2027-01-04T07:01:00Z')),
                };
            }"""
        )
        self.assertEqual(result["ranges"]["2-3"], {"start": 840, "end": 900})
        self.assertEqual(result["ranges"]["5.00-6.00"], {"start": 1020, "end": 1080})
        self.assertEqual(result["ranges"]["8.30-10.00 mlm"], {"start": 1230, "end": 1320})
        self.assertEqual(result["ranges"]["9-11 pagi"], {"start": 540, "end": 660})
        self.assertEqual(result["ranges"]["20:30-21:30"], {"start": 1230, "end": 1290})
        self.assertEqual(result["ranges"]["2"], {"start": 840, "end": 900})
        self.assertEqual(result["ranges"]["12"], {"start": 720, "end": 780})
        self.assertEqual(result["endAt"], 1799046000000)
        self.assertFalse(result["before"])
        self.assertTrue(result["atEnd"])
        self.assertTrue(result["after"])
        self.assertFalse(result["noDate"])
        self.assertEqual(self.errors, [])

    def test_kelas_error_state_without_cache_and_retry(self):
        self.stub_exec(recent={}, kelas_fail=True)
        self.open("#/kelas")
        self.page.wait_for_selector("#kelas-view")
        self.page.wait_for_selector("[data-kelas-error]")
        self.assertIn("tidak dapat dimuatkan", self.page.locator("[data-kelas-error]").inner_text().lower())
        # Cuba lagi selepas sambungan pulih.
        retry_items = [{
            "id": "k9",
            "title": "Kelas Selepas Cuba Lagi",
            "subject": "Kimia",
            "organizer": "Cikgu Kimia",
            "date": (datetime.now().date() + timedelta(days=2)).isoformat(),
            "dateKey": (datetime.now().date() + timedelta(days=2)).isoformat(),
            "time": "8.00 malam",
            "platform": "Zoom",
            "joinUrl": "https://zoom.us/j/999",
            "posterUrl": "",
        }]
        self.stub_exec(recent={}, kelas=retry_items)
        self.page.locator("[data-kelas-retry]").click()
        self.page.wait_for_selector(".kelas-card")
        self.assertEqual(self.page.locator(".kelas-title").inner_text().strip(), "Kelas Selepas Cuba Lagi")
        self.assertEqual(self.errors, [])


if __name__ == "__main__":
    unittest.main()
