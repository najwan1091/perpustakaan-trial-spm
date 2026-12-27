import json
import re
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

ROOT_ID = "1T5poi06UB8ujgtodK41F7QsgfD5EaSrm"
YEAR_2025 = "1Smsl1gU4N4xRrI6q49rneuTlyhFgaA5H"
BI_2025 = "1gIwgVxZka4oYWU1JGgtYn04UiwrHy3f9"
SBP_BI_2025 = "1Tjndou4gkUc01quhXIgO729ftVAGx3Ed"
PDF_ID = "1ib7_Z2WLop-WAF5ClXwaVM4zNtIvtkuo"
PDF_NAME = "BI P2 SBP-2025.pdf"
PDF_URL = f"https://drive.usercontent.google.com/download?id={PDF_ID}&export=download"
EMPTY_2022 = "1wBQ8t0l9K89ghfq8kFnNQgAT2lJlSFZj"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def load_manifest():
    return json.loads((ROOT / "data" / "library.json").read_text(encoding="utf-8"))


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
        self.context = self.browser.new_context(viewport={"width": 1280, "height": 800})
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], "Ralat JavaScript tidak dijangka")

    def open(self, hash_path=""):
        self.page.goto(f"{self.base}/{hash_path}")
        self.page.wait_for_function("() => !document.querySelector('#loading')", timeout=15000)

    def test_home_lists_collections_and_years(self):
        manifest = load_manifest()
        root = manifest["folders"][manifest["rootId"]]
        years = [c for c in root["children"] if re.fullmatch(r"(19|20)\d{2}", manifest["folders"][c["id"]]["name"])]
        self.open()
        self.page.wait_for_selector("#home")
        self.assertIn("Perpustakaan Trial SPM", self.page.title())
        self.assertEqual(self.page.locator("#tahun a.folder-card").count(), len(years))
        self.assertEqual(self.page.locator("#tahun a.folder-card").count(), 6)
        self.assertTrue(self.page.locator(f'#tahun a.folder-card[data-folder-id="{YEAR_2025}"]').count() == 1)
        card_2022 = self.page.locator(f'#tahun a.folder-card[data-folder-id="{EMPTY_2022}"]')
        self.assertIn("0 fail", card_2022.inner_text())
        other_count = len(root["children"]) - len(years)
        self.assertEqual(self.page.locator("#koleksi-lain a.folder-card").count(), other_count)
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
        self.open()
        self.page.locator(f'#tahun a.folder-card[data-folder-id="{YEAR_2025}"]').click()
        self.page.wait_for_selector("#folder-view")
        self.assertEqual(self.page.locator("#folder-view h1").inner_text(), "2025")
        breadcrumb = self.page.locator('nav.breadcrumb[aria-label="Breadcrumb"]')
        self.assertIn("Utama", breadcrumb.inner_text())

        self.page.locator(f'a.folder-card[data-folder-id="{BI_2025}"]').click()
        self.page.wait_for_function("document.querySelector('#folder-view h1')?.textContent === 'BAHASA INGGERIS'")
        self.page.locator(f'a.folder-card[data-folder-id="{SBP_BI_2025}"]').click()
        self.page.wait_for_function("document.querySelector('#folder-view h1')?.textContent === 'SBP'")
        self.assertEqual(self.page.locator("#folder-view h1").count(), 1)
        crumb_text = breadcrumb.inner_text()
        for part in ("Utama", "2025", "BAHASA INGGERIS", "SBP"):
            self.assertIn(part, crumb_text)
        self.assertEqual(breadcrumb.locator('[aria-current="page"]').inner_text(), "SBP")

        row = self.page.locator(f'.file-row[data-file-id="{PDF_ID}"]')
        self.assertEqual(row.count(), 1)
        self.assertIn(PDF_NAME, row.inner_text())
        download = row.locator(f'button[data-download-id="{PDF_ID}"]')
        self.assertEqual(download.get_attribute("aria-label"), f"Muat turun {PDF_NAME}")

        self.page.go_back()
        self.page.wait_for_function("document.querySelector('#folder-view h1')?.textContent === 'BAHASA INGGERIS'")

    def test_empty_folder_and_unknown_routes(self):
        self.open(f"#/folder/{EMPTY_2022}")
        self.page.wait_for_selector("#folder-view")
        self.assertEqual(
            self.page.locator("[data-empty]").inner_text().strip(),
            "Folder ini kosong atau failnya belum dikongsi secara awam.",
        )
        for route, text in (
            ("#/folder/tiada", "Folder tidak dijumpai."),
            ("#/fail/tiada", "Fail tidak dijumpai."),
            ("#/entah", "Halaman tidak dijumpai."),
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
        self.open()
        self.page.wait_for_selector("#home")
        evil_name = manifest["folders"]["evil"]["name"]
        self.assertIn(evil_name, self.page.locator("#koleksi-lain").inner_text())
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
        self.context = self.browser.new_context(viewport={"width": 360, "height": 740})
        self.page = self.context.new_page()
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.open()
        self.page.wait_for_selector("#home")
        overflow = self.page.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
        self.assertFalse(overflow)


if __name__ == "__main__":
    unittest.main()
