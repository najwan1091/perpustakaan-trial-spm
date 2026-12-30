import json
import os
import shutil
import struct
import subprocess
import tempfile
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
        self.assertEqual(self.manifest["theme_color"], "#f6f5f1")
        self.assertEqual(self.manifest["background_color"], "#f6f5f1")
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

    def test_apps_script_counts_are_precomputed_by_resumable_trigger(self):
        source = (ROOT / "apps-script.txt").read_text(encoding="utf-8")
        for token in (
            "function runCountsJob()",
            "COUNTS_ACTIVE_PREFIX",
            "COUNTS_STAGING_PREFIX",
            "COUNTS_STATE_PREFIX",
            "COUNTS_COMPLETED_KEY",
            "COUNTS_RUN_BUDGET_MS",
            "COUNTS_REFRESH_INTERVAL_MS",
            "Date.now() < deadline",
            "writeChunkedJson_(COUNTS_STATE_PREFIX, state)",
            "readChunkedJson_(COUNTS_STATE_PREFIX)",
            "loadActiveCounts_()",
            "countsPair_(",
            "COUNTS_CACHE_PREFIX",
            "RECENT_ACTIVE_PREFIX",
            "RECENT_STAGING_PREFIX",
        ):
            self.assertIn(token, source)
        self.assertIn("writeCachedCounts_(staging)", source)
        self.assertIn("writeCachedCounts_(counts)", source)
        # Permintaan folder tidak boleh memanggil kerja crawl atau mengira subfolder.
        do_get = source[source.index("function doGet(e)"):]
        self.assertNotIn("runCountsJob()", do_get)
        self.assertNotIn("ensureFolderCounts_", source)
        self.assertNotIn("makeCountFrame_", do_get)
        self.assertIn("var counts = loadActiveCounts_();", do_get)
        # Respons cache mesti disemak sebelum panggilan DriveApp.root.
        self.assertLess(
            do_get.index("var cached = cache.get(cacheKey);"),
            do_get.index("var root = getFolderOrNull_(ROOT_ID);"),
        )
        # Fungsi crawl mesti menyemak bajet masa dalam gelung dan menyimpan checkpoint.
        job = source[source.index("function runCountsJob()"):source.index("function listEntries_(folder)")]
        self.assertIn("while (Date.now() < deadline)", job)
        self.assertIn("writeChunkedJson_(COUNTS_STAGING_PREFIX, staging)", job)
        self.assertIn("writeChunkedJson_(COUNTS_ACTIVE_PREFIX, staging)", job)
        self.assertIn("deleteChunkedJson_(COUNTS_STATE_PREFIX)", job)

    def test_apps_script_counts_job_is_resumable_and_requests_only_read_stored_counts(self):
        node = os.environ.get("PLAYWRIGHT_NODEJS_PATH") or shutil.which("node")
        if not node:
            self.skipTest("Node.js tiada untuk ujian tingkah laku Apps Script")
        source = (ROOT / "apps-script.txt").read_text(encoding="utf-8")
        harness = r"""
const assert = require('assert');
let listCalls = [];
const folders = {};
function iter(items) {
  let index = 0;
  return {
    hasNext() { return index < items.length; },
    next() { return items[index++]; },
  };
}
function makeFile(id) {
  return {
    getId() { return id; },
    getName() { return id + '.pdf'; },
    getMimeType() { return 'application/pdf'; },
    getDateCreated() { return new Date('2026-01-01T00:00:00Z'); },
    getLastUpdated() { return new Date('2026-01-01T00:00:00Z'); },
  };
}
function makeFolder(id, childIds, fileIds) {
  return {
    getId() { return id; },
    getName() { return id; },
    getDateCreated() { return new Date('2026-01-01T00:00:00Z'); },
    getParents() { return iter([]); },
    getFolders() {
      listCalls.push(id);
      return iter(childIds.map((childId) => folders[childId]));
    },
    getFiles() { return iter(fileIds.map(makeFile)); },
  };
}
folders[ROOT_ID] = makeFolder(ROOT_ID, ['a', 'b'], ['r1']);
folders.a = makeFolder('a', ['c'], ['a1']);
folders.b = makeFolder('b', [], ['b1', 'b2', 'b3']);
folders.c = makeFolder('c', [], ['c1', 'c2']);

globalThis.DriveApp = {
  getFolderById(id) { return folders[id] || null; },
};
const propertyStore = new Map();
globalThis.PropertiesService = {
  getScriptProperties() {
    return {
      getProperty(key) { return propertyStore.has(key) ? propertyStore.get(key) : null; },
      setProperty(key, value) { propertyStore.set(key, String(value)); },
      deleteProperty(key) { propertyStore.delete(key); },
    };
  },
};
globalThis.LockService = {
  getScriptLock() { return { tryLock() { return true; }, releaseLock() {} }; },
};
globalThis.CacheService = {
  getScriptCache() { return { get() { return null; }, put() {} }; },
};
globalThis.ContentService = {
  MimeType: { JSON: 'application/json' },
  createTextOutput(content) {
    return { content, setMimeType() { return this; }, getContent() { return content; } };
  },
};

// Peta lama yang sudah tamat tempoh mesti kekal sehingga crawl baharu siap sepenuhnya.
writeChunkedJson_(COUNTS_ACTIVE_PREFIX, { stale: [9, 9] });
propertyStore.set(
  COUNTS_COMPLETED_KEY,
  new Date(Date.now() - COUNTS_REFRESH_INTERVAL_MS - 60000).toISOString(),
);

const realNow = Date.now.bind(Date);
const baseNow = realNow();
let nowCalls = 0;
Date.now = () => {
  nowCalls += 1;
  return baseNow + nowCalls * 100000;
};
runCountsJob();
Date.now = realNow;

assert.deepStrictEqual(loadActiveCounts_(), { stale: [9, 9] });
assert.ok(propertyStore.has(COUNTS_STATE_PREFIX + 'meta'), 'checkpoint state mesti disimpan');
assert.ok(propertyStore.has(COUNTS_STAGING_PREFIX + 'meta'), 'staging mesti disimpan');

runCountsJob();
const active = loadActiveCounts_();
assert.deepStrictEqual(active[ROOT_ID], [3, 7]);
assert.deepStrictEqual(active.a, [1, 3]);
assert.deepStrictEqual(active.b, [0, 3]);
assert.deepStrictEqual(active.c, [0, 2]);
assert.ok(!propertyStore.has(COUNTS_STATE_PREFIX + 'meta'), 'state mesti dibersihkan selepas siap');
assert.ok(!propertyStore.has(COUNTS_STAGING_PREFIX + 'meta'), 'staging mesti dibersihkan selepas siap');
assert.ok(propertyStore.has(COUNTS_COMPLETED_KEY));

// Larian segera selepas siap tidak memulakan crawl baharu.
const completedBefore = propertyStore.get(COUNTS_COMPLETED_KEY);
runCountsJob();
assert.strictEqual(propertyStore.get(COUNTS_COMPLETED_KEY), completedBefore);
assert.ok(!propertyStore.has(COUNTS_STATE_PREFIX + 'meta'));

// Permintaan folder hanya membaca peta siap; hanya folder yang diminta disenaraikan.
listCalls = [];
const response = doGet({ parameter: { id: ROOT_ID } });
const payload = JSON.parse(response.getContent());
assert.deepStrictEqual(listCalls, [ROOT_ID]);
assert.strictEqual(payload.folderId, ROOT_ID);
assert.strictEqual(payload.folderCount, 3);
assert.strictEqual(payload.fileCount, 7);
const entryA = payload.entries.find((entry) => entry.id === 'a');
const entryB = payload.entries.find((entry) => entry.id === 'b');
assert.strictEqual(entryA.folderCount, 1);
assert.strictEqual(entryA.fileCount, 3);
assert.strictEqual(entryB.folderCount, 0);
assert.strictEqual(entryB.fileCount, 3);

// Peta recent yang telah dipra-kira digunakan tanpa scan rekursif Drive.
listCalls = [];
const recentResponse = doGet({ parameter: { action: 'recent' } });
assert.deepStrictEqual(listCalls, []);
assert.deepStrictEqual(JSON.parse(recentResponse.getContent()).recent, {});
console.log('OK');
"""
        with tempfile.NamedTemporaryFile(
            "w", suffix=".js", dir="/tmp/opencode", delete=False, encoding="utf-8"
        ) as handle:
            handle.write(source)
            handle.write(harness)
            script_path = handle.name
        try:
            result = subprocess.run(
                [node, script_path], capture_output=True, text=True, timeout=30
            )
        finally:
            os.unlink(script_path)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), "OK")

    def test_apps_script_kelas_sheet_private_setup_and_endpoint(self):
        source = (ROOT / "apps-script.txt").read_text(encoding="utf-8")
        for token in (
            'KELAS_SHEET_ID = "1GEblkggg3rZmPg064EqPqKrgxksyvCSTDH7zVKVA6ns"',
            'KELAS_POSTER_FOLDER_ID = "1JHc517BFHw-P9QzeOK7DSEebPxK-rcib"',
            'KELAS_SHEET_TAB = "Kelas"',
            "function setupKelas()",
            'action === "kelas"',
            "function handleKelas_()",
            "posterThumbnailUrl_",
        ):
            self.assertIn(token, source)

        node = os.environ.get("PLAYWRIGHT_NODEJS_PATH") or shutil.which("node")
        if not node:
            self.skipTest("Node.js tiada untuk ujian tingkah laku Apps Script")
        harness = r"""
const assert = require('assert');
function iter(items) {
  let index = 0;
  return { hasNext() { return index < items.length; }, next() { return items[index++]; } };
}
const posterFiles = [
  { getName() { return 'poster-kelas-a.png'; }, getId() { return 'posterA1234567890'; } },
];
const posterFolder = { getFiles() { return iter(posterFiles); } };
let headers = ['Tajuk Lama'];
let frozenRows = 0;
const values = [
  ['Kelas A', 'Matematik', 'Guru A', new Date('2027-02-02T00:00:00Z'), '8.00 malam', 'Zoom', 'https://zoom.us/j/1', ''],
  ['Kelas B', 'Fizik', 'Guru B', '2/3/2027', '9.00 malam', 'Meet', 'javascript:alert(1)', 'https://drive.google.com/file/d/POSTERFILE1234567890/view'],
  ['', 'Kosong', '', '', '', '', '', ''],
];
const displays = [
  ['Kelas A', 'Matematik', 'Guru A', '2/2/2027', '8.00 malam', 'Zoom', 'https://zoom.us/j/1', ''],
  ['Kelas B', 'Fizik', 'Guru B', '2/3/2027', '9.00 malam', 'Meet', 'javascript:alert(1)', 'https://drive.google.com/file/d/POSTERFILE1234567890/view'],
  ['', 'Kosong', '', '', '', '', '', ''],
];
const sheet = {
  getLastRow() { return values.length + 1; },
  setFrozenRows(count) { frozenRows = count; },
  getRange(row, col, numRows, numCols) {
    if (row === 1) {
      return {
        getValues() { return [headers.slice(col - 1, col - 1 + numCols)]; },
        setValues(next) { headers = next[0].slice(); return this; },
      };
    }
    return {
      getValues() { return values.slice(row - 2, row - 2 + numRows).map((r) => r.slice(col - 1, col - 1 + numCols)); },
      getDisplayValues() { return displays.slice(row - 2, row - 2 + numRows).map((r) => r.slice(col - 1, col - 1 + numCols)); },
    };
  },
};
const spreadsheet = {
  getSheetByName(name) { return name === 'Kelas' ? sheet : null; },
  insertSheet() { throw new Error('tidak dijangka'); },
  getUrl() { return 'https://docs.google.com/spreadsheets/d/' + KELAS_SHEET_ID + '/edit'; },
};
globalThis.SpreadsheetApp = { openById(id) { assert.strictEqual(id, KELAS_SHEET_ID); return spreadsheet; } };
globalThis.DriveApp = {
  getFolderById(id) {
    if (id === KELAS_POSTER_FOLDER_ID) return posterFolder;
    return null;
  },
};
globalThis.Session = { getScriptTimeZone() { return 'Asia/Kuala_Lumpur'; } };
globalThis.Utilities = { formatDate(date) { return date.toISOString().slice(0, 10); } };
globalThis.CacheService = { getScriptCache() { return { get() { return null; }, put() {} }; } };
globalThis.ContentService = {
  MimeType: { JSON: 'application/json' },
  createTextOutput(content) {
    return { content, setMimeType() { return this; }, getContent() { return content; } };
  },
};
const realLog = console.log;
console.log = () => {};
const setup = setupKelas();
console.log = realLog;
assert.deepStrictEqual(headers, ['Tajuk', 'Subjek', 'Penganjur', 'Tarikh', 'Masa', 'Platform', 'Link kelas', 'Link poster']);
assert.strictEqual(frozenRows, 1);
assert.strictEqual(setup.posterFolderFound, true);
assert.strictEqual(setup.sheetName, 'Kelas');
const payload = JSON.parse(doGet({ parameter: { action: 'kelas' } }).getContent());
assert.strictEqual(payload.items.length, 2);
assert.strictEqual(payload.items[0].title, 'Kelas A');
assert.strictEqual(payload.items[0].subject, 'Matematik');
assert.strictEqual(payload.items[0].dateKey, '2027-02-02');
assert.strictEqual(payload.items[0].joinUrl, 'https://zoom.us/j/1');
assert.ok(payload.items[0].posterUrl.includes('posterA1234567890'), 'poster dipadankan dengan tajuk');
assert.strictEqual(payload.items[1].dateKey, '2027-03-02');
assert.strictEqual(payload.items[1].joinUrl, '', 'javascript: mesti ditolak');
assert.ok(payload.items[1].posterUrl.includes('POSTERFILE1234567890'), 'ID fail Drive ditukar kepada thumbnail');
assert.strictEqual(makeKelasDateKey_('', '31/12/2027'), '2027-12-31');
assert.strictEqual(makeKelasDateKey_('', 'bukan tarikh'), '');
console.log('OK');
"""
        with tempfile.NamedTemporaryFile(
            "w", suffix=".js", dir="/tmp/opencode", delete=False, encoding="utf-8"
        ) as handle:
            handle.write(source)
            handle.write(harness)
            script_path = handle.name
        try:
            result = subprocess.run(
                [node, script_path], capture_output=True, text=True, timeout=30
            )
        finally:
            os.unlink(script_path)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), "OK")

    def test_dark_mode_and_theme_toggle_markup(self):
        self.assertIn("prefers-color-scheme: dark", (ROOT / "css" / "style.css").read_text(encoding="utf-8"))
        self.assertIn('id="theme-toggle"', self.index_html)
        self.assertIn("perpustakaan-trial-spm:v1:theme", self.index_html)

    def test_calendar_navigation_and_shell_assets(self):
        for token in ('id="nav-kalendar"', 'href="#/kalendar"', 'id="nav-kelas"', 'href="#/kelas"', 'id="nav-countdown"', 'href="#/countdown"'):
            self.assertIn(token, self.index_html)
        self.assertNotIn('href="#/tema"', self.index_html)
        # Kegemaran/Sejarah di pengepala; butang tema juga dalam pengepala, bukan menu bawah.
        header = self.index_html.split("<header", 1)[1].split("</header>", 1)[0]
        self.assertIn('id="theme-toggle"', header)
        self.assertIn('id="header-favorites"', header)
        self.assertIn('id="header-history"', header)
        nav = self.index_html.split("nav class=\"bottom-nav\"", 1)[1].split("</nav>", 1)[0]
        self.assertNotIn("theme-toggle", nav)
        self.assertNotIn('id="nav-kegemaran"', nav)
        self.assertNotIn('id="nav-sejarah"', nav)
        for name in ("calendar.js", "countdown.js", "kelas.js"):
            self.assertTrue((ROOT / "js" / name).exists(), name)
        sw = (ROOT / "sw.js").read_text(encoding="utf-8")
        for name in ("calendar.js", "countdown.js", "kelas.js"):
            self.assertIn(f'"./js/{name}"', sw)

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
