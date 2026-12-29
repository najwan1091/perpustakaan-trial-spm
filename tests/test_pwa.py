import json
import struct
import threading
import unittest
from functools import partial
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PREFIX = "/perpustakaan-trial-spm/"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JPEG_SIGNATURE = b"\xff\xd8\xff"


def read_png_size(path):
    data = path.read_bytes()
    if not data.startswith(PNG_SIGNATURE):
        raise AssertionError(f"{path.name} bukan fail PNG yang sah")
    width, height = struct.unpack(">II", data[16:24])
    return width, height


def read_jpeg_size(path):
    data = path.read_bytes()
    if not data.startswith(JPEG_SIGNATURE):
        raise AssertionError(f"{path.name} bukan fail JPEG yang sah")
    index = 2
    while index + 3 < len(data):
        if data[index] != 0xFF:
            index += 1
            continue
        marker = data[index + 1]
        index += 2
        if marker in (0xD8, 0xD9):
            continue
        if marker == 0xDA:
            break
        length = struct.unpack(">H", data[index:index + 2])[0]
        if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            height, width = struct.unpack(">HH", data[index + 3:index + 7])
            return width, height
        index += length
    raise AssertionError(f"{path.name} tiada penanda saiz JPEG")


def assert_relative_url(test, value, label):
    parsed = urlsplit(value)
    test.assertFalse(value.startswith("/"), f"{label} mesti relatif, bukan {value!r}")
    test.assertEqual(parsed.scheme, "", f"{label} tidak boleh mempunyai skema: {value!r}")
    test.assertEqual(parsed.netloc, "", f"{label} tidak boleh mempunyai hos: {value!r}")
    test.assertNotIn("..", Path(parsed.path).parts, f"{label} tidak boleh keluar dari akar laman: {value!r}")


class _HeadParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.metas = []

    def handle_starttag(self, tag, attrs):
        attrs = {key: (value if value is not None else "") for key, value in attrs}
        if tag == "link":
            self.links.append(attrs)
        elif tag == "meta":
            self.metas.append(attrs)


def library_fixture(tag, generated_at):
    folder_name = f"KOLEKSI {tag}"
    return {
        "version": 1,
        "generatedAt": generated_at,
        "rootId": "root",
        "rootName": "Perpustakaan Ujian",
        "folders": {
            "root": {
                "id": "root",
                "name": "Perpustakaan Ujian",
                "parentId": None,
                "children": [{"type": "folder", "id": "uji"}],
                "folderCount": 1,
                "fileCount": 1,
            },
            "uji": {
                "id": "uji",
                "name": folder_name,
                "parentId": "root",
                "children": [{"type": "file", "id": "f1"}],
                "folderCount": 0,
                "fileCount": 1,
            },
        },
        "files": {
            "f1": {
                "id": "f1",
                "name": f"{tag}.pdf",
                "folderId": "uji",
                "mime": "application/pdf",
                "kind": "pdf",
            },
        },
    }


class PwaAssetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads((ROOT / "manifest.webmanifest").read_text(encoding="utf-8"))
        cls.index_html = (ROOT / "index.html").read_text(encoding="utf-8")
        parser = _HeadParser()
        parser.feed(cls.index_html)
        cls.links = parser.links
        cls.metas = parser.metas

    def test_manifest_identity_and_relative_paths(self):
        self.assertEqual(self.manifest["name"], "Perpustakaan Trial SPM")
        self.assertEqual(self.manifest["short_name"], "Trial SPM")
        self.assertEqual(self.manifest["display"], "standalone")
        self.assertEqual(self.manifest["theme_color"], "#f4eee1")
        self.assertEqual(self.manifest["background_color"], "#f4eee1")
        self.assertEqual(self.manifest["lang"], "ms")
        for key in ("start_url", "scope"):
            self.assertIn(key, self.manifest)
            assert_relative_url(self, self.manifest[key], key)
        self.assertEqual(self.manifest["start_url"], "./")
        self.assertEqual(self.manifest["scope"], "./")

    def test_manifest_icons_are_valid_pngs(self):
        icons = self.manifest["icons"]
        self.assertIsInstance(icons, list)
        by_purpose = {}
        for entry in icons:
            src = entry["src"]
            assert_relative_url(self, src, f"ikon {src}")
            self.assertEqual(entry["type"], "image/png")
            self.assertIn(entry["sizes"], {"192x192", "512x512"})
            path = ROOT / src
            self.assertTrue(path.is_file(), f"Fail ikon tiada: {src}")
            self.assertEqual(read_png_size(path), tuple(int(n) for n in entry["sizes"].split("x")))
            self.assertGreater(path.stat().st_size, 500, f"Ikon {src} kelihatan kosong")
            purpose = entry.get("purpose", "any")
            by_purpose.setdefault(purpose, set()).add(entry["sizes"])

        self.assertIn("192x192", by_purpose.get("any", set()))
        self.assertIn("512x512", by_purpose.get("any", set()))
        self.assertIn("512x512", by_purpose.get("maskable", set()))

        regular_512 = next(
            entry for entry in icons
            if entry["sizes"] == "512x512" and entry.get("purpose", "any") == "any"
        )
        maskable_512 = next(entry for entry in icons if entry.get("purpose") == "maskable")
        self.assertNotEqual(regular_512["src"], maskable_512["src"])
        self.assertNotEqual(
            (ROOT / regular_512["src"]).read_bytes(),
            (ROOT / maskable_512["src"]).read_bytes(),
            "Ikon maskable perlu mempunyai bingkai selamat yang berbeza daripada ikon biasa",
        )

    def test_index_links_manifest_and_icons_with_relative_hrefs(self):
        manifest_links = [link for link in self.links if link.get("rel") == "manifest"]
        self.assertEqual(len(manifest_links), 1)
        self.assertEqual(manifest_links[0]["href"], "manifest.webmanifest")

        theme_metas = [meta for meta in self.metas if meta.get("name") == "theme-color"]
        self.assertEqual(len(theme_metas), 1)
        self.assertEqual(theme_metas[0]["content"], self.manifest["theme_color"])

        icon_links = {
            link.get("href"): link
            for link in self.links
            if link.get("rel") in {"icon", "apple-touch-icon"}
        }
        self.assertIn("icons/favicon.svg", icon_links)
        self.assertIn("icons/favicon-32.png", icon_links)
        self.assertIn("icons/apple-touch-icon.png", icon_links)
        self.assertEqual(icon_links["icons/favicon.svg"].get("type"), "image/svg+xml")
        self.assertEqual(icon_links["icons/favicon-32.png"].get("sizes"), "32x32")
        self.assertEqual(icon_links["icons/apple-touch-icon.png"].get("rel"), "apple-touch-icon")

        asset_links = manifest_links + [link for link in self.links if link.get("rel") in {"icon", "apple-touch-icon"}]
        for link in asset_links:
            href = link["href"]
            assert_relative_url(self, href, f"pautan {href}")
            self.assertTrue((ROOT / href).is_file(), f"Pautan HTML merujuk fail yang tiada: {href}")

        self.assertIn('<meta name="apple-mobile-web-app-capable" content="yes"', self.index_html)
        self.assertIn('<meta name="apple-mobile-web-app-title" content="Trial SPM"', self.index_html)

    def test_favicon_assets_use_site_palette(self):
        favicon_svg = (ROOT / "icons" / "favicon.svg").read_text(encoding="utf-8")
        self.assertIn("<svg", favicon_svg)
        self.assertIn("#17372b", favicon_svg)
        self.assertIn("#f2c57f", favicon_svg)

        self.assertEqual(read_png_size(ROOT / "icons" / "favicon-32.png"), (32, 32))
        self.assertEqual(read_png_size(ROOT / "icons" / "apple-touch-icon.png"), (180, 180))
        self.assertGreater((ROOT / "icons" / "favicon-32.png").stat().st_size, 100)
        self.assertGreater((ROOT / "icons" / "apple-touch-icon.png").stat().st_size, 500)

        for name in ("icon.svg", "icon-maskable.svg"):
            source = (ROOT / "icons" / name).read_text(encoding="utf-8")
            self.assertIn("<svg", source)
            self.assertIn("#17372b", source)
            self.assertIn("#f2c57f", source)

    def test_open_graph_metadata_and_image(self):
        og = {meta.get("property"): meta.get("content") for meta in self.metas if meta.get("property")}
        for key in (
            "og:title",
            "og:description",
            "og:type",
            "og:url",
            "og:image",
            "og:image:secure_url",
            "og:image:width",
            "og:image:height",
            "og:image:type",
            "og:image:alt",
        ):
            self.assertTrue(og.get(key), f"{key} mesti ada dan tidak kosong")
        self.assertEqual(og["og:type"], "website")
        self.assertEqual(og["og:url"], "https://najwan1091.github.io/perpustakaan-trial-spm/")
        expected = "https://najwan1091.github.io/perpustakaan-trial-spm/og-image-v2.jpg"
        self.assertTrue(og["og:image"].startswith("https://"))
        self.assertEqual(og["og:image"], expected)
        self.assertEqual(og["og:image:secure_url"], expected)
        self.assertEqual(og.get("og:image:width"), "1200")
        self.assertEqual(og.get("og:image:height"), "630")
        self.assertEqual(og.get("og:image:type"), "image/jpeg")
        twitter = {meta.get("name"): meta.get("content") for meta in self.metas if meta.get("name")}
        self.assertEqual(twitter.get("twitter:card"), "summary_large_image")
        self.assertEqual(twitter.get("twitter:image"), expected)
        image = ROOT / "og-image-v2.jpg"
        self.assertTrue(image.is_file(), "og-image-v2.jpg tiada")
        self.assertEqual(read_jpeg_size(image), (1200, 630))
        self.assertLess(image.stat().st_size, 300 * 1024, "imej OG mesti bawah 300 KB")
        self.assertGreater(image.stat().st_size, 10000)
        self.assertFalse((ROOT / "og-image.png").exists(), "imej OG lama sepatutnya dibuang")

    def test_apps_script_supports_recent_popular_and_read_actions(self):
        source = (ROOT / "apps-script.txt").read_text(encoding="utf-8")
        for token in (
            "getDateCreated",
            "PropertiesService",
            "LockService",
            'action === "recent"',
            'action === "popular"',
            'action === "read"',
            "createdAt",
            "readCounts",
        ):
            self.assertIn(token, source)

    def test_dark_mode_and_theme_toggle_markup(self):
        self.assertIn("prefers-color-scheme: dark", (ROOT / "css" / "style.css").read_text(encoding="utf-8"))
        self.assertIn('id="theme-toggle"', self.index_html)
        self.assertIn("perpustakaan-trial-spm:v1:theme", self.index_html)

    def test_calendar_navigation_and_shell_assets(self):
        self.assertIn('id="nav-kalendar"', self.index_html)
        self.assertIn('href="#/kalendar"', self.index_html)
        self.assertNotIn('href="#/tema"', self.index_html)
        # Butang tema berada dalam pengepala, bukan menu bawah.
        header = self.index_html.split("<header", 1)[1].split("</header>", 1)[0]
        self.assertIn('id="theme-toggle"', header)
        nav = self.index_html.split("nav class=\"bottom-nav\"", 1)[1].split("</nav>", 1)[0]
        self.assertNotIn("theme-toggle", nav)
        self.assertTrue((ROOT / "js" / "calendar.js").exists())
        sw = (ROOT / "sw.js").read_text(encoding="utf-8")
        self.assertIn('"./js/calendar.js"', sw)

    def test_service_worker_does_not_bypass_deploy_and_workflow_publishes_root(self):
        sw = (ROOT / "sw.js").read_text(encoding="utf-8")
        self.assertIn('addEventListener("fetch"', sw)
        self.assertIn('addEventListener("install"', sw)
        self.assertIn("network", sw.lower())
        # Permintaan rentas asal (Google Drive) tidak boleh dicampur dengan cache aplikasi.
        self.assertIn("url.origin !== self.location.origin", sw)
        self.assertIn("request.method !== \"GET\"", sw)

        deploy = (ROOT / ".github" / "workflows" / "deploy.yml").read_text(encoding="utf-8")
        self.assertIn("uses: actions/upload-pages-artifact@v3", deploy)
        self.assertIn("path: '.'", deploy)


class PwaHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def _payload(self):
        clean = self.path.split("?", 1)[0]
        if clean == PREFIX + "data/library.json":
            return getattr(self.server, "library_payload", None)
        return None

    def do_GET(self):
        payload = self._payload()
        if payload is None:
            super().do_GET()
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(payload)

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith(PREFIX):
            path = "/" + clean[len(PREFIX):]
        elif clean == PREFIX.rstrip("/"):
            path = "/"
        return super().translate_path(path)


class PwaServiceWorkerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = partial(PwaHandler, directory=str(ROOT))
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"
        cls.app_url = cls.base + PREFIX
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        from playwright.sync_api import sync_playwright

        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.set_payload("A", "2026-01-01T00:00:00Z")
        self.context = self.browser.new_context(viewport={"width": 1280, "height": 800}, service_workers="allow")
        self.page = self.context.new_page()
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.route("**/exec*", self._exec_handler)

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], "Ralat JavaScript tidak dijangka")

    def _live_payload(self, manifest, folder_id):
        folder = (manifest.get("folders") or {}).get(folder_id)
        if not folder:
            return {"error": "Folder tidak dijumpai."}
        entries = []
        for child in folder.get("children", []):
            if child.get("type") == "folder":
                child_folder = (manifest.get("folders") or {}).get(child["id"], {})
                entry = {
                    "id": child["id"],
                    "name": child_folder.get("name", ""),
                    "type": "folder",
                }
                if isinstance(child_folder.get("folderCount"), (int, float)):
                    entry["folderCount"] = child_folder["folderCount"]
                if isinstance(child_folder.get("fileCount"), (int, float)):
                    entry["fileCount"] = child_folder["fileCount"]
                entries.append(entry)
            else:
                file_item = (manifest.get("files") or {}).get(child["id"], {})
                entries.append({
                    "id": child["id"],
                    "name": file_item.get("name", ""),
                    "type": "file",
                    "mimeType": file_item.get("mime", ""),
                })
        payload = {
            "folderId": folder_id,
            "folderName": folder.get("name", ""),
            "entries": entries,
            "fetchedAt": "2026-01-01T00:00:00Z",
        }
        if isinstance(folder.get("folderCount"), (int, float)):
            payload["folderCount"] = folder["folderCount"]
        if isinstance(folder.get("fileCount"), (int, float)):
            payload["fileCount"] = folder["fileCount"]
        return payload

    def _exec_handler(self, route):
        query = parse_qs(urlsplit(route.request.url).query)
        action = (query.get("action") or [""])[0]
        if action == "recent":
            payload = {"recent": {}, "fetchedAt": "2026-01-01T00:00:00Z"}
        elif action == "popular":
            payload = {"items": [], "fetchedAt": "2026-01-01T00:00:00Z"}
        elif action == "read":
            payload = {"ok": True, "reads": 0, "readAt": "2026-01-01T00:00:00Z"}
        else:
            manifest = json.loads(self.server.library_payload.decode("utf-8"))
            folder_id = (query.get("id") or [manifest["rootId"]])[0]
            payload = self._live_payload(manifest, folder_id)
        route.fulfill(status=200, content_type="application/json", body=json.dumps(payload))

    def set_payload(self, tag, generated_at):
        body = json.dumps(library_fixture(tag, generated_at)).encode("utf-8")
        self.server.library_payload = body

    def open_app(self):
        self.page.goto(self.app_url)
        self.wait_loaded()

    def wait_loaded(self):
        self.page.wait_for_function("() => !document.querySelector('#loading')", timeout=15000)
        self.page.wait_for_selector("#home", timeout=15000)

    def wait_for_registration(self):
        self.page.wait_for_function(
            """async () => {
                if (!('serviceWorker' in navigator)) return false;
                const registrations = await navigator.serviceWorker.getRegistrations();
                return registrations.length > 0;
            }""",
            timeout=15000,
        )
        return self.page.evaluate(
            """async () => {
                const registration = await navigator.serviceWorker.ready;
                return {
                    scope: registration.scope,
                    scriptURL: registration.active ? registration.active.scriptURL : '',
                };
            }"""
        )

    def wait_for_controller_and_cached_manifest(self, expected_generated_at):
        self.page.wait_for_function("() => navigator.serviceWorker.controller !== null", timeout=15000)
        self.page.wait_for_function(
            """async (expected) => {
                for (const name of await caches.keys()) {
                    const cache = await caches.open(name);
                    const response = await cache.match('./data/library.json');
                    if (!response) continue;
                    try {
                        const manifest = await response.clone().json();
                        if (manifest.generatedAt === expected) return true;
                    } catch (error) {
                        // Cuba cache lain.
                    }
                }
                return false;
            }""",
            arg=expected_generated_at,
            timeout=15000,
        )

    def test_registers_in_subfolder_and_serves_manifest_network_first(self):
        self.open_app()
        self.assertIn("KOLEKSI A", self.page.locator("#app").inner_text())

        registration = self.wait_for_registration()
        self.assertEqual(registration["scope"], self.app_url)
        self.assertEqual(registration["scriptURL"], self.app_url + "sw.js")

        # Muat semula pertama memastikan halaman dikawal oleh service worker dan manifest A dicache.
        self.page.reload()
        self.wait_loaded()
        self.wait_for_controller_and_cached_manifest("2026-01-01T00:00:00Z")
        self.assertIn("KOLEKSI A", self.page.locator("#app").inner_text())

        online_footer = self.page.locator("#footer-updated").inner_text()
        self.assertTrue(online_footer.strip())

        # Manifest baharu di pelayan mesti dipaparkan serta-merta walaupun cache lama wujud.
        self.set_payload("B", "2026-06-01T00:00:00Z")
        self.page.reload()
        self.wait_loaded()
        app_text = self.page.locator("#app").inner_text()
        self.assertIn("KOLEKSI B", app_text)
        self.assertNotIn("KOLEKSI A", app_text)
        self.assertNotEqual(self.page.locator("#footer-updated").inner_text(), online_footer)

    def test_offline_reload_uses_cached_shell_and_latest_manifest(self):
        self.open_app()
        self.wait_for_registration()
        self.set_payload("B", "2026-06-01T00:00:00Z")
        self.page.reload()
        self.wait_loaded()
        self.wait_for_controller_and_cached_manifest("2026-06-01T00:00:00Z")

        # Muat semula sekali lagi ketika dalam talian supaya semua aset shell melalui cache service worker.
        self.page.reload()
        self.wait_loaded()
        online_text = self.page.locator("#app").inner_text()
        online_footer = self.page.locator("#footer-updated").inner_text()
        self.assertIn("KOLEKSI B", online_text)

        self.context.set_offline(True)
        self.page.reload()
        self.wait_loaded()
        self.assertIn("KOLEKSI B", self.page.locator("#app").inner_text())
        self.assertEqual(self.page.locator("#footer-updated").inner_text(), online_footer)


if __name__ == "__main__":
    unittest.main()
