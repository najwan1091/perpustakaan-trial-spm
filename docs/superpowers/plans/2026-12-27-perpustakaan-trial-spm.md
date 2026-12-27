# Perpustakaan Trial SPM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Laman statik Bahasa Melayu yang menyenaraikan folder awam “TRIAL SPM 📜” dari Google Drive, membolehkan carian dan pembacaan fail di dalam laman, dengan butang Muat turun dan kemas kini berjadual melalui GitHub Actions.

**Architecture:** `scripts/sync.py` (stdlib Python) merayau folder Drive melalui halaman folder tertanam dan menjana `data/library.json`. Laman statik tanpa build (HTML + CSS + modul ES) membaca manifest, memaparkan folder/carian, dan membuka fail dalam modal: PDF.js tempatan untuk PDF, elemen HTML5 untuk audio/gambar, iframe pratonton Drive untuk pembentangan, pautan terus Drive untuk muat turun. Dua workflow GitHub Actions menyegerakkan manifest dan deploy ke GitHub Pages.

**Tech Stack:** Python 3.12+ stdlib, HTML/CSS/JavaScript (ES modules, tiada rangka kerja), PDF.js 6.5.438 (vendored), Python `unittest`, Playwright + Chromium.

**Spec:** `docs/superpowers/specs/2026-12-27-perpustakaan-trial-spm-design.md`

## Global Constraints

- Semua teks antara muka dalam Bahasa Melayu; nama folder/fail dipaparkan seperti asal.
- Direktori projek: `/root/termux/projek-aplikasi/perpustakaan-trial-spm` (akar semua path relatif di bawah).
- ID folder akar Drive: `1T5poi06UB8ujgtodK41F7QsgfD5EaSrm`.
- URL fail: `https://drive.usercontent.google.com/download?id=<ID>&export=download`; URL pratonton: `https://drive.google.com/file/d/<ID>/preview`.
- Jenis manifest: `pdf`, `audio`, `image`, `slides`, `other`.
- Tiada `node`/`npm` atau langkah build untuk laman; tiada pustaka JS luaran semasa runtime; tiada CDN; tiada kunci API, kuki atau analitik.
- Nama folder/fail daripada Drive ialah data tidak dipercayai: sentiasa dipaparkan sebagai teks (tiada `innerHTML` dengan data manifest). Hanya ikon SVG tetap dalam kod boleh menggunakan `innerHTML`.
- Muat turun membuka pautan terus Drive dalam tab baharu (`target="_blank"`, `rel="noopener"`); tiada muat turun blob; halaman aplikasi tidak pernah berpindah ke Drive.
- Semua fail ujian dan kod di-commit secara setempat selepas setiap task. **Jangan `git push`.**
- Cawangan utama `main`; JADUAL sync pada minit 17 setiap 6 jam.
- Gaya visual: krim hangat, dakwat hijau tua, aksen amber; fon sistem; sudut lembut; bayang minimum; mobile-first 360 px ke atas.

## Review Focus

1. **Nama folder/fail berniat jahat atau pelik** (tag HTML, petikan, `&`, `#`, `%`, Arab, emoji): mesti dipaparkan sebagai teks literal, tiada XSS, dan laluan hash masih berfungsi → Task 1 (`parse_entries`), Task 2 (`test_manifest_names_are_rendered_as_text`, `test_invalid_hash_encoding_does_not_throw`), Task 5 (fixture fail bernama jahat).
2. **Nama bertindih** dalam folder yang sama atau merentas folder: kedua-dua fail mesti boleh dibuka melalui ID masing-masing → Task 2 (fixture dua fail sama nama), Task 5 (`test_duplicate_names_open_distinct_files`).
3. **PDF tidak dapat dimuatkan dari Drive** (403, CORS, halaman pengesahan HTML): pembaca mesti menunjukkan iframe pratonton sandaran dan butang Muat turun, bukan skrin kosong atau ralat tidak terkawal → Task 4 (`test_pdf_load_failure_falls_back_to_embedded_preview`).
4. **Sync terganggu, di-throttle, atau markup Google berubah**: manifest lama mesti kekal utuh dan sync gagal dengan jelas → Task 1 (`test_sync_failure_keeps_previous_manifest`, `test_http_get_retries`).
5. **Deep link, refresh, Back, folder kosong, ID tidak wujud**: setiap keadaan mesti memaparkan kandungan yang betul tanpa ralat konsol → Task 2 (`test_empty_folder_and_unknown_routes`), Task 4 (`test_deep_link_file_opens_parent_behind_and_closes_to_folder`).

---

### Task 1: Repo, penjana manifest `sync.py`, dan manifest sebenar

**Files:**
- Create: `.gitignore` (`__pycache__/`, `*.pyc`, `.DS_Store`, `test-results/`, `playwright-report/`)
- Create: `scripts/sync.py`
- Create: `tests/__init__.py` (kosong), `tests/test_sync.py`, `tests/test_manifest.py`
- Generate: `data/library.json`

**Interfaces:**
- Consumes: tiada.
- Produces:
  - `ROOT_FOLDER_ID`, `ROOT_FOLDER_NAME = "TRIAL SPM 📜"`, `DEFAULT_OUTPUT`, `SyncError`.
  - `natural_sort_key(name: str) -> tuple`; `kind_for(mime: str | None, name: str) -> str`.
  - `parse_entries(html_text: str) -> list[dict]` — setiap entri `{"id","name","folder","mime"}` (`folder` bool, `mime` str|None).
  - `http_get(folder_id, *, opener=urlopen, retries=3, sleep=time.sleep, timeout=30, backoff=1.0) -> str`.
  - `crawl_folders(root_id, fetch_page, max_workers=8) -> dict[str, dict]` — nod mentah `{"id","name","parentId","children"}`; anak folder `{"type":"folder","id","name"}`, anak fail `{"type":"file","id","name","mime"}`.
  - `build_manifest(root_id, raw, generated_at) -> dict`; `write_manifest_atomic(path, manifest) -> None`; `utc_now_iso() -> str`.
  - `sync(root_id=ROOT_FOLDER_ID, output_path=DEFAULT_OUTPUT, fetch_page=None, now=utc_now_iso, max_workers=8) -> tuple[dict, bool]`.
  - `main(argv=None) -> int`; CLI `python3 scripts/sync.py [--root ID] [--output PATH] [--workers N]`.
  - Manifest: `{"version":1,"generatedAt","rootId","rootName","folders":{id:{"id","name","parentId","children","folderCount","fileCount"}},"files":{id:{"id","name","folderId","mime","kind"}}}`. `folderCount`/`fileCount` ialah kiraan rekursif keturunan (tidak termasuk folder itu sendiri untuk `folderCount`).

- [ ] **Step 1: Inisialisasi repo dan tulis ujian yang gagal**

```bash
git init -b main
# tulis .gitignore dan tests/__init__.py kosong
```

`tests/test_sync.py` (gunakan `tempfile.TemporaryDirectory`, `unittest.mock`, tiada rangkaian):

```python
PAGE = '''<div class="flip-entry" id="entry-fld1"><a href="https://drive.google.com/drive/folders/fld1"><div class="icon-color-1 drive-sprite-folder-grid-shared-icon"></div><div class="flip-entry-title">KIMIA &amp; FIZIK</div></a></div>
<div class="flip-entry" id="entry-file1"><a href="https://drive.google.com/file/d/file1/view"><img src="https://drive-thirdparty.googleusercontent.com/16/type/application/pdf"/><div class="flip-entry-title">Soalan &lt;2025&gt;.pdf</div></a></div>
<div class="flip-entry" id="entry-file2"><a href="https://drive.google.com/file/d/file2/view"><img src="https://drive-thirdparty.googleusercontent.com/16/type/application/pdf"/><div class="flip-entry-title">كراسة_الأسئلة.pdf</div></a></div>'''

def folder(eid: str, name: str) -> str:
    return (f'<div class="flip-entry" id="entry-{eid}"><a href="https://drive.google.com/drive/folders/{eid}">'
            f'<div class="icon-color-1 drive-sprite-folder-grid-shared-icon"></div>'
            f'<div class="flip-entry-title">{html.escape(name)}</div></a></div>')

def file(eid: str, name: str, mime: str) -> str:
    icon = f'<img src="https://drive-thirdparty.googleusercontent.com/16/type/{mime}"/>' if mime else ""
    return (f'<div class="flip-entry" id="entry-{eid}"><a href="https://drive.google.com/file/d/{eid}/view">{icon}'
            f'<div class="flip-entry-title">{html.escape(name)}</div></a></div>')

def page(*entries: str) -> str:
    return "".join(entries)

class SyncTest(unittest.TestCase):
    def test_parse_entries_reads_folder_file_entities_and_arabic(self):
        es = parse_entries(PAGE)
        self.assertEqual([e["id"] for e in es], ["fld1", "file1", "file2"])
        self.assertEqual((es[0]["folder"], es[0]["mime"], es[0]["name"]), (True, None, "KIMIA & FIZIK"))
        self.assertEqual((es[1]["folder"], es[1]["mime"], es[1]["name"]), (False, "application/pdf", "Soalan <2025>.pdf"))
        self.assertEqual(es[2]["name"], "كراسة_الأسئلة.pdf")
        self.assertEqual(parse_entries("<div>tiada entri</div>"), [])

    def test_natural_sort_orders_years_and_names(self):
        names = ["2025", "2024", "2026", "AMALI SAINS", "kimia", "2024 (SET 2)"]
        self.assertEqual(sorted(names, key=natural_sort_key),
                         ["2024", "2024 (SET 2)", "2025", "2026", "AMALI SAINS", "kimia"])

    def test_crawl_and_build_manifest_counts_sorting_and_kinds(self):
        pages = {
            "root": page(folder("A", "A"), folder("empty", "empty"), file("r1", "root.pdf", "application/pdf")),
            "A": page(file("f1", "a.pdf", "application/pdf"), file("f2", "song.mp3", "audio/mpeg"),
                      file("f3", "img.JPG", "image/jpeg"), file("f4", "deck.pptx", ""),
                      file("f5", "archive.zip", "application/zip")),
            "empty": page(),
        }
        raw = crawl_folders("root", pages.__getitem__)
        m = build_manifest("root", raw, "2026-01-01T00:00:00Z")
        root = m["folders"]["root"]
        self.assertEqual([c["name"] for c in root["children"]], ["A", "empty", "root.pdf"])
        self.assertEqual((root["folderCount"], root["fileCount"]), (2, 6))
        self.assertEqual((m["folders"]["A"]["folderCount"], m["folders"]["A"]["fileCount"]), (0, 5))
        self.assertEqual(m["folders"]["empty"]["children"], [])
        kinds = {f["name"]: f["kind"] for f in m["files"].values()}
        self.assertEqual(kinds, {"root.pdf": "pdf", "a.pdf": "pdf", "song.mp3": "audio",
                                 "img.JPG": "image", "deck.pptx": "slides", "archive.zip": "other"})
        self.assertEqual(m["folders"]["A"]["parentId"], "root")
        for c in root["children"]:
            if c["type"] == "file": self.assertEqual(m["files"][c["id"]]["folderId"], "root")

    def test_crawl_cycle_terminates(self):
        pages = {"root": page(folder("A", "A")), "A": page(file("f1", "a.pdf", "application/pdf"), folder("root", "root"))}
        raw = crawl_folders("root", pages.__getitem__)
        self.assertEqual(set(raw), {"root", "A"})
        self.assertEqual([c["id"] for c in raw["A"]["children"]], ["f1"])

    def test_sync_preserves_generated_at_when_unchanged_and_failed_sync_keeps_manifest(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / "data" / "library.json"
            pages = {"root": page(file("f1", "a.pdf", "application/pdf"))}
            m1, changed1 = sync("root", out, pages.__getitem__, now=lambda: "2026-01-01T00:00:00Z")
            before = out.read_bytes()
            self.assertTrue(changed1)
            m2, changed2 = sync("root", out, pages.__getitem__, now=lambda: "2026-01-02T00:00:00Z")
            self.assertFalse(changed2); self.assertEqual(m2["generatedAt"], "2026-01-01T00:00:00Z")
            self.assertEqual(out.read_bytes(), before)
            def broken(_): raise SyncError("gagal")
            with self.assertRaises(SyncError):
                sync("root", out, broken, now=lambda: "2026-01-03T00:00:00Z")
            self.assertEqual(out.read_bytes(), before)
            self.assertEqual(list(out.parent.glob("*.tmp")), [])
            pages["root"] = page(file("f1", "a.pdf", "application/pdf"), file("f2", "b.pdf", "application/pdf"))
            m3, changed3 = sync("root", out, pages.__getitem__, now=lambda: "2026-01-03T00:00:00Z")
            self.assertTrue(changed3); self.assertEqual(m3["generatedAt"], "2026-01-03T00:00:00Z")
            self.assertEqual(m3["folders"]["root"]["fileCount"], 2)
            self.assertEqual({'version', 'generatedAt', 'rootId', 'rootName', 'folders', 'files'}, set(m3))

    def test_http_get_retries_then_raises_sync_error(self):
        calls = []
        class Resp:
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self): return b"<html>ok</html>"
        def opener(url, timeout): calls.append(url); raise URLError("sibuk") if len(calls) < 3 else Resp()
        self.assertEqual(http_get("root", opener=opener, sleep=lambda s: None), "<html>ok</html>")
        self.assertEqual(len(calls), 3)
        self.assertIn("embeddedfolderview?id=root", calls[0])
        with self.assertRaises(SyncError):
            http_get("root", opener=lambda url, timeout: (_ for _ in ()).throw(URLError("down")), sleep=lambda s: None)
```

`tests/test_manifest.py`:

```python
class ManifestIntegrityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = json.loads((ROOT / "data/library.json").read_text(encoding="utf-8"))

    def test_root_and_recursive_counts(self):
        # rootId wujud, parentId None, folderCount == len(folders)-1, fileCount == len(files)
        # setiap folder: folderCount == jumlah (1 + folderCount anak folder); fileCount == fail langsung + jumlah fileCount anak
        ...
    def test_every_reference_resolves_once_and_parent_matches(self):
        # setiap folder kecuali akar muncul tepat sekali sebagai anak folder; setiap fail tepat sekali sebagai anak fail
        # file["folderId"] == folder induk; folder anak["parentId"] == folder induk; child ids unik dalam setiap folder
        ...
    def test_kinds_and_expected_collections(self):
        # semua kind dalam {"pdf","audio","image","slides","other"}; {"pdf","audio","image","slides"} subset kind hadir
        # nama anak akar mengandungi 2021..2026, AMALI SAINS, BI KERTAS 3 & 4, BM KERTAS 3 & 4,
        # FIZIK BY TOPIC, KIMIA BY TOPIC, SUBJEK AGAMA SPM
```

- [ ] **Step 2: Jalankan ujian untuk pastikan gagal**

Run: `python3 -m unittest tests.test_sync -v`
Expected: FAIL/ERROR `ModuleNotFoundError: No module named 'scripts'` atau `ImportError` untuk `parse_entries`.

- [ ] **Step 3: Implementasi `scripts/sync.py`**

Butiran yang mengikat:

- `parse_entries` guna `html.parser.HTMLParser` (bukan regex untuk kandungan): kesan `<div class="flip-entry" id="entry-...">` hingga penutup div yang sepadan; kumpul `a[href]`, kewujudan kelas `drive-sprite-folder`, `src` yang sepadan `drive-thirdparty.googleusercontent.com/16/type/<mime>`, dan teks `div.flip-entry-title`; abaikan entri tanpa tajuk; `html.parser` mengurai entiti secara automatik.
- `kind_for`: PDF jika MIME `application/pdf` atau nama berakhir `.pdf`; audio jika MIME bermula `audio/` atau sambungan `.mp3/.m4a/.wav/.ogg/.aac`; image jika MIME bermula `image/` atau `.jpg/.jpeg/.png/.gif/.webp`; slides jika MIME bermula `application/vnd.google-apps.` atau MIME/sambungan Office/OpenDocument pembentangan, dokumen, hamparan (`.ppt/.pptx/.odp/.doc/.docx/.xls/.xlsx/.odt/.ods`); selain itu `other`.
- `crawl_folders`: BFS berombak dengan `ThreadPoolExecutor(max_workers)`; hanya thread utama mengubah `raw`/`visited`; folder yang sudah dilawati dilangkau (kitaran); sebarang pengecualian `fetch_page` dibungkus sebagai `SyncError`; nod akar guna `ROOT_FOLDER_NAME`.
- `build_manifest`: susun anak setiap folder dengan `(0 jika folder else 1, natural_sort_key(name))`; kira kiraan rekursif; `name` dikekalkan tanpa normalisasi; senarai anak guna `{"type","id"}` sahaja.
- `write_manifest_atomic`: `mkdir(parents=True, exist_ok=True)`; tulis `path.with_name(path.name + ".tmp")` dengan `json.dumps(..., ensure_ascii=False, separators=(",", ":")) + "\n"`; `os.replace`; buang `.tmp` jika gagal.
- `sync`: bina manifest baharu dengan `now()`; jika fail lama wujud dan sama setelah mengabaikan `generatedAt`, pulangkan `(old, False)` tanpa menulis; jika tidak, tulis atomik dan pulangkan `(new, True)`. Kegagalan crawl membiarkan fail lama tidak terusik.
- `http_get`: UA pelayar mudah alih biasa, `timeout`, cubaan semula `retries` kali dengan jeda `backoff * attempt`, akhir sekali `raise SyncError`.
- `main`: `argparse`; cetak ringkasan folder/fail dan sama ada `Manifest dikemas kini.` atau `Tiada perubahan pada manifest.`; tangkap `SyncError`, cetak ke stderr, pulangkan `1`.

- [ ] **Step 4: Jalankan ujian unit dan jana manifest sebenar**

Run: `python3 -m unittest tests.test_sync -v` → semua lulus.
Run: `python3 scripts/sync.py` → selesai tanpa ralat; cetak ringkasan (pada 27 Dis 2026: **1,628 folder, 3,189 fail**). Semak `ls -lh data/library.json` (di bawah ~1 MB).
Run: `python3 -m unittest tests.test_manifest -v` → semua lulus.

- [ ] **Step 5: Commit**

```bash
git add .gitignore scripts/sync.py tests/__init__.py tests/test_sync.py tests/test_manifest.py data/library.json
git commit -m "feat: add Drive folder sync and library manifest"
```

---

### Task 2: Cangkerang laman, data manifest, laluan, utama dan paparan folder

**Files:**
- Create: `index.html`, `css/style.css`, `js/router.js`, `js/library.js`, `js/ui.js`, `js/views.js`, `js/app.js`, `tests/test_ui.py`

**Interfaces:**
- Consumes: `data/library.json` (Task 1).
- Produces:
  - `js/router.js`: `parseHash(hash) -> {name:"home"|"folder"|"file"|"search"|"notFound", id?, query?}`, `folderHash(id)`, `fileHash(id)`, `searchHash(query)`; `#/cari` atau `#/cari/<encoded>` → `{name:"search", query}` (query boleh kosong); hash tidak dikenali atau `decodeURIComponent` gagal → `notFound`.
  - `js/library.js`: `loadManifest(url="data/library.json") -> Promise<manifest>`; `buildIndex(manifest) -> index` dengan `index.getFolder(id)`, `index.getFile(id)`, `index.getFolderPath(id) -> [{id,name}]` (akar hingga folder), `index.getFilePath(fileId) -> [{id,name}]` (akar hingga folder induk), `index.searchDocs` (`{type,id,name,path,folderPathIds,kind?}`; `path` tidak mengandungi nama akar, guna `"Utama"` jika tiada folder), `index.rootId`; `downloadUrl(id)`, `previewUrl(id)`.
  - `js/ui.js`: `h(tag, props, ...children) -> HTMLElement` (props: `class`, `text`, `dataset`, `attrs`, `on`; anak string jadi text node; `null/false` dilangkau); `icon(name) -> SVGElement`; `KIND_LABEL = {pdf:"PDF", audio:"Audio", image:"Gambar", slides:"Pembentangan", other:"Fail"}`; `formatNumber(n)`; `showToast(message, {href, linkText}={})`; `openDownload(file)` (`window.open(downloadUrl(file.id), "_blank")`, set `opener=null`, jika pulangan falsy tunjuk toast dengan pautan terus).
  - `js/views.js`: `renderHome(el, index)`, `renderFolder(el, index, folderId) -> boolean` (false jika tiada), `renderNotFound(el, message="Halaman tidak dijumpai.")`; nanti `renderSearch`. Setiap fungsi menggantikan kandungan `el` dan menetapkan `document.title`.
  - DOM yang diuji: `main#app` (awal mengandungi `#loading` teks `Memuatkan perpustakaan…`), `header.site-header`, `#site-search-form` + `#site-search-input[name=q]`, `#home`, `#statistik` (teks `N koleksi · N folder · N fail`), `#tahun` dengan `a.folder-card[data-folder-id]` untuk folder bernama tahun `^(19|20)\d{2}$`, `#koleksi-lain` dengan kad yang sama, `#folder-view`, `nav.breadcrumb[aria-label="Breadcrumb"]`, `h1`, `a.folder-card[data-folder-id]`, `.file-row[data-file-id]` mengandungi `button[data-open-file]` dan `button[data-download-id][aria-label^="Muat turun"]`, `[data-empty]` teks tepat `Folder ini kosong atau failnya belum dikongsi secara awam.`, `#not-found`. Semua borang carian mempunyai `data-search-form` dan input `name="q"`; `#modal-root`, `#toast-root`, `footer`.

- [ ] **Step 1: Sediakan alat ujian pelayar dan tulis ujian yang gagal**

Persekitaran ini tiada Node terbundel dengan Playwright. Sekali sahaja (tidak di-commit):

```bash
curl -fsSL https://nodejs.org/dist/v22.12.0/node-v22.12.0-linux-arm64.tar.xz | tar -xJ -C /tmp/opencode
export PLAYWRIGHT_NODEJS_PATH=/tmp/opencode/node-v22.12.0-linux-arm64/bin/node
python3 -c "from playwright.sync_api import sync_playwright; p=sync_playwright().start(); b=p.chromium.launch(); b.close(); p.stop(); print('playwright ok')"
```

`tests/test_ui.py`: `ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT)))` dalam thread; `sync_playwright().start()`; `chromium.launch()`; setiap ujian guna konteks baharu (`viewport={"width":1280,"height":800}` lalai), kumpul `page.on("pageerror")` dan gagalkan ujian jika ada; tutup konteks dalam `tearDown`; helper `goto(path)` menunggu `#home`/`#folder-view`/`#search-view`/`#not-found` dan `networkidle`. Helper `load_manifest()` membaca `data/library.json`; helper `fixture_manifest()` membina manifest kecil yang sah. Ujian (komen dalam badan ujian ialah assertion tepat yang perlu ditulis sebagai kod):

```python
def test_home_lists_collections_and_years(self):
    # #home; document.title mengandungi "Perpustakaan Trial SPM"
    # #tahun a.folder-card == 6, termasuk data-folder-id bagi 2025 dan teks "0 fail" bagi 2022
    # #koleksi-lain .folder-card == 6; #statistik mengandungi kiraan folder & fail sebenar (format koma)
    # header, main#app, footer wujud; tiada overflow mendatar

def test_folder_navigation_breadcrumb_and_file_rows(self):
    # dari #home klik a.folder-card[data-folder-id="1Smsl1gU4N4xRrI6q49rneuTlyhFgaA5H"] (2025)
    # h1 == "2025"; klik pautan folder "BAHASA INGGERIS"; kemudian "SBP" (guna get_by_role("link", name=re.compile(r"^SBP")))
    # h1 == "SBP"; nav.breadcrumb mengandungi Utama, 2025, BAHASA INGGERIS, SBP (item terakhir aria-current="page")
    # .file-row[data-file-id="1ib7_Z2WLop-WAF5ClXwaVM4zNtIvtkuo"] wujud; nama "BI P2 SBP-2025.pdf"
    # butang Muat turun dalam baris itu ada aria-label "Muat turun BI P2 SBP-2025.pdf"
    # butang Back pelayar kembali ke BAHASA INGGERIS

def test_empty_folder_and_unknown_routes(self):
    # #/folder/1wBQ8t0l9K89ghfq8kFnNQgAT2lJlSFZj (2022): [data-empty] teks tepat
    # #/folder/tiada dan #/entah: #not-found, pautan "Kembali ke utama" berfungsi
    # #/fail/tiada: #not-found

def test_invalid_hash_encoding_does_not_throw(self):
    # goto "#/folder/%E0%A4%A": #not-found dipaparkan, tiada pageerror

def test_manifest_names_are_rendered_as_text(self):
    # page.route("**/data/library.json", fulfill fixture_manifest(...))
    # folder "A <img src=x onerror=window.__xss=1>" dan fail "a.pdf", fail "a.pdf" (ID f1, f2) dalam folder itu
    # #home memaparkan nama folder secara literal; window.__xss tidak ditetapkan; tiada img[src="x"] dalam #app
    # buka folder: dua .file-row[data-file-id="f1"] dan [data-file-id="f2"], kedua-dua nama "a.pdf"

def test_mobile_home_no_horizontal_overflow(self):
    # viewport 360x740; #home; document.documentElement.scrollWidth <= window.innerWidth + 1
```

- [ ] **Step 2: Jalankan ujian untuk pastikan gagal**

Run: `python3 -m unittest tests.test_ui -v`
Expected: gagal kerana `index.html` 404 / `#home` tidak muncul.

- [ ] **Step 3: Implementasi cangkerang, data, laluan dan paparan**

- `index.html`: `lang="ms"`, meta viewport, title `Perpustakaan Trial SPM`, pautan `css/style.css`, skip link `#app`, header dengan jenama (ikon buku SVG inline + teks), borang carian pengepala, `main#app` dengan `<p id="loading" class="loading">Memuatkan perpustakaan…</p>`, footer dengan `#footer-updated`, `#modal-root`, `#toast-root`, `<noscript>`, `<script type="module" src="js/app.js">`. Tiada skrip/fon CDN.
- `js/views.js`: utama mengira statistik daripada kiraan rekursif akar; koleksi tahun di `#tahun`, lain di `#koleksi-lain`; hero dengan `#hero-search-form`/`#hero-search-input`; kad folder guna `a.folder-card[data-folder-id]` dengan `href=folderHash(id)`, nama, dan `${formatNumber(folderCount)} folder · ${formatNumber(fileCount)} fail`. Halaman folder: breadcrumb (Utama untuk akar, pautan untuk nenek moyang, `span[aria-current="page"]` untuk semasa), `h1` (nama folder atau `Semua Koleksi` untuk akar), `#folder-view` dengan kad subfolder dan senarai `.file-row`; kesilapan ID → `renderNotFound(el, "Folder tidak dijumpai.")`; fail tanpa folder → `renderNotFound(el, "Fail tidak dijumpai.")`; halaman carian kosong sementara boleh `renderNotFound` (diganti Task 3).
- `js/app.js`: muat manifest → `buildIndex` → `#footer-updated` (`Senarai dikemas kini: ...` guna `Intl.DateTimeFormat("ms-MY")`) → dengar `hashchange` → `renderRoute()`; `home` → `renderHome`; `folder` → `renderFolder`; `search` → sementara `renderNotFound`; `file` → sementara `renderNotFound` (diganti Task 4); `notFound` → `renderNotFound`. Jika manifest gagal dimuatkan, `#app` menunjukkan mesej ralat Bahasa Melayu. Delegasi `submit` pada `document` untuk `form[data-search-form]`: `preventDefault`, ambil `q` di-trim; jika kosong fokus input; jika tidak `location.hash = searchHash(q)`. Delegasi klik `[data-download-id]` → `openDownload(index.getFile(id))`; klik `[data-open-file]` → `location.hash = fileHash(id)` (belum membuka pembaca sehingga Task 4). Jangan guna `innerHTML` untuk data manifest.
- `js/ui.js`: ikon SVG tetap (book, folder, pdf, audio, image, slides, file, search, download, close, chevronRight, arrowLeft); `h` menetapkan atribut melalui `setAttribute`/`dataset`/`addEventListener` dan menambah anak dengan `append`; `showToast` menambah elemen ke `#toast-root` dan buang selepas 5 saat.
- `css/style.css`: token warna (`--paper`, `--ink`, `--muted`, `--amber`, `--line`, `--surface`, `--focus`), `box-sizing: border-box`, `overflow-wrap: anywhere` pada nama, kad folder grid responsif (`repeat(auto-fill, minmax(220px, 1fr))`), baris fail grid (`ikon | nama/jenis | muat turun`), `:focus-visible` jelas, `sr-only`, `loading`, `toast`, `not-found`, `body.modal-open { overflow: hidden }`, `@media (prefers-reduced-motion: reduce)` mematikan transisi. Gaya penuh mengikut §6.5 spec.

- [ ] **Step 4: Jalankan ujian dan commit**

Run: `PLAYWRIGHT_NODEJS_PATH=/tmp/opencode/node-v22.12.0-linux-arm64/bin/node python3 -m unittest tests.test_ui -v`
Expected: semua ujian Task 2 lulus.

```bash
git add index.html css/style.css js tests/test_ui.py
git commit -m "feat: add library shell, folder browsing and routing"
```

---

### Task 3: Carian dan penapis jenis

**Files:**
- Create: `js/search.js`
- Modify: `js/views.js`, `js/app.js`, `css/style.css`, `tests/test_ui.py`

**Interfaces:**
- Consumes: `index.searchDocs`, `folderHash`, `fileHash`, `searchHash`, `ui.h`, `icon`, `KIND_LABEL`, helper ujian Task 2.
- Produces:
  - `js/search.js`: `normalizeText(s) -> str` (NFKD, buang `\p{M}`, huruf kecil); `searchLibrary(index, query, {kind="all", limit=40}={}) -> {folders, files, totalFolders, totalFiles}`. Setiap token yang dipisah ruang mesti terkandung dalam `normalizeText(name + " " + path)`. Folder tidak ditapis oleh `kind`; bagi fail, `kind="all"` menerima semua, `kind="other"` menerima `other` dan `slides`, selain itu mesti sama. Susunan: nama bermula dengan frasa penuh → nama mengandungi frasa → laluan sahaja; ikatan mengikut abjad. `folders.length <= limit`, `files.length <= limit`; jumlah sebenar dipulangkan.
  - `js/views.js`: `renderSearch(el, index, {query, kind="all", limit=40})`; DOM: `#search-view`, `form#search-page-form[data-search-form]` dengan `input#search-page-input[name=q]` bernilai `query`, kumpulan butang penapis `button[data-kind-filter]` (`all`, `pdf`, `audio`, `image`, `other`; label `Semua`, `PDF`, `Audio`, `Gambar`, `Lain-lain`; `aria-pressed="true"` pada yang aktif), `#search-results` dengan `a.search-result[data-type="folder"][data-folder-id]` dan `a.search-result[data-type="file"][data-file-id][data-kind][href=fileHash]`, `#search-summary`, butang `#search-more` (`Tunjuk lebih banyak`) hanya jika ada lagi, dan `[data-search-empty]` teks tepat `Tiada fail sepadan. Cuba nama subjek, tahun atau negeri.` Keputusan folder: nama + laluan + `Folder`; keputusan fail: ikon, nama, laluan, `KIND_LABEL[kind]`.
  - `js/app.js`: state carian `{query, kind, limit}`; ketiga-tiga borang `data-search-form` (pengepala, hero, halaman carian) menavigasi ke `searchHash(q)`; apabila route `search` dengan `query` berbeza dari sebelumnya, reset `kind="all"`, `limit=40`; `query` sama (contoh kembali dari pembaca) kekalkan; klik `[data-kind-filter]` → tetapkan `kind`, `limit=40`, render semula; klik `#search-more` → `limit += 40`, render semula. Input carian di halaman carian disegerakkan dengan `query` (nilai `#site-search-input` juga).

- [ ] **Step 1: Tulis ujian carian yang gagal** (tambah pada `tests/test_ui.py`)

```python
def test_search_from_home_shows_results_and_paths(self):
    # #home; isi #hero-search-input "BI P2 SBP-2025"; tekan Enter
    # hash bermula "#/cari/"; #search-view; #search-page-input value == "BI P2 SBP-2025"
    # .search-result[data-type="file"] pertama mengandungi "BI P2 SBP-2025.pdf" dan "2025 / BAHASA INGGERIS / SBP"
    # #search-summary mengandungi bilangan keputusan

def test_search_requires_all_words_and_empty_state(self):
    # dari #home cari "sejarah 2025": ada keputusan fail
    # cari "zzzz tiada": [data-search-empty] teks tepat; tiada .search-result

def test_kind_filter_audio(self):
    # buka "#/cari/audio"; klik button[data-kind-filter="audio"]; aria-pressed="true"
    # semua .search-result[data-type="file"] mempunyai data-kind="audio" dan bilangan > 0
    # klik button[data-kind-filter="pdf"]: semua fail data-kind="pdf", bilangan > 0

def test_show_more_increases_results(self):
    # buka "#/cari/2025": .search-result[data-type="file"] == 40; #search-more wujud
    # klik #search-more: bilangan == 80; jumlah sebenar > 80

def test_search_result_folder_opens_folder(self):
    # buka "#/cari/KIMIA BY TOPIC"; klik .search-result[data-type="folder"] pertama
    # hash "#/folder/..."; #folder-view; h1 == "KIMIA BY TOPIC" (atau nama folder sepadan)
```

- [ ] **Step 2: Jalankan ujian untuk pastikan gagal**

Run: `python3 -m unittest tests.test_ui -v`
Expected: ujian carian gagal (`#search-view` tiada / `#not-found`).

- [ ] **Step 3: Implementasi carian**

- `js/search.js`: bina `tokens` daripada `normalizeText(query).split(/\s+/).filter(Boolean)`; jika tiada token pulangkan senarai kosong. Dokumen folder tidak mempunyai `kind`. Kira `totalFolders`/`totalFiles` sebelum memotong dengan `limit`.
- `js/views.js`: `renderSearch` membina borang carian (nilai `query`), penapis, ringkasan (`${totalFolders + totalFiles} keputusan untuk “${query}”`), kumpulan `Folder` dan `Fail`, butang `#search-more` jika `folders.length < totalFolders || files.length < totalFiles`. Jangan paparkan kumpulan kosong. Jika kedua-dua kosong, paparkan `[data-search-empty]`.
- `js/app.js`: simpan `state.search`; dalam `renderRoute`, untuk `search`: `const sameQuery = state.search.query === route.query; if (!sameQuery) state.search = {query: route.query, kind: "all", limit: 40}; renderSearch(...)`; jika query kosong, `renderSearch` memaparkan borang + mesej awal `Taip untuk mencari fail.` (tiada `[data-search-empty]`). Kemas kini nilai `#site-search-input` kepada query semasa (atau kosongkan di halaman lain). Delegasi klik `[data-kind-filter]` dan `#search-more` hanya aktif dalam `#search-view`.
- `css/style.css`: gaya borang carian (hero besar, pengepala padat, halaman carian penuh lebar), cip penapis dengan keadaan aktif kontras, baris keputusan dengan nama tebal + laluan kecil, fokus jelas, tiada overflow pada 360 px.

- [ ] **Step 4: Jalankan ujian dan commit**

Run: `PLAYWRIGHT_NODEJS_PATH=/tmp/opencode/node-v22.12.0-linux-arm64/bin/node python3 -m unittest tests.test_ui -v`
Expected: semua ujian Task 2–3 lulus.

```bash
git add js/search.js js/views.js js/app.js css/style.css tests/test_ui.py
git commit -m "feat: add in-browser search and kind filters"
```

---

### Task 4: Pembaca PDF dalam laman, muat turun, dan laluan fail

**Files:**
- Create: `vendor/pdfjs/pdf.min.mjs`, `vendor/pdfjs/pdf.worker.min.mjs`, `vendor/pdfjs/LICENSE` (PDF.js 6.5.438)
- Create: `js/pdf-viewer.js`, `js/viewer.js`
- Modify: `js/app.js`, `js/views.js`, `css/style.css`, `tests/test_ui.py`

**Interfaces:**
- Consumes: `downloadUrl(file.id)`, `previewUrl(file.id)`, `openDownload(file)`, `icon`, `h`, `renderFolder`, route helpers.
- Produces:
  - `js/viewer.js`: `openViewer({file, pathNames, onClose}) -> Promise<void>`; `closeViewer() -> void`; `isViewerOpen() -> boolean`. Membina modal `#viewer[role="dialog"][aria-modal="true"][aria-labelledby="viewer-title"]` dalam `#modal-root`; bar dengan `#viewer-close`, `#viewer-title`, teks laluan, `#viewer-download` (`button[data-download-id]`, label `Muat turun`), `#viewer-body`. Untuk `kind === "pdf"`: toolbar `#pdf-toolbar` dengan `#pdf-prev`, `#pdf-page-info`, `#pdf-next`, `#pdf-zoom-out`, `#pdf-zoom-info`, `#pdf-zoom-in`, `#pdf-fit`, bekas `#pdf-pages`, status `#pdf-status`. Jika PDF gagal dimuatkan, ganti badan dengan `#viewer-fallback` (teks `Pratonton PDF tidak dapat dimuatkan. Cuba pratonton sandaran di bawah atau muat turun fail.`) mengandungi `iframe#viewer-frame[src=previewUrl(file.id)]`; butang Muat turun kekal. `Esc` dan `#viewer-close` memanggil `onClose`; `Tab`/`Shift+Tab` terperangkap dalam modal; fokus awal ke `#viewer-close`; `document.documentElement.classList.add("modal-open")`; `closeViewer` membuang modal, memberhentikan audio/video, memanggil `controller.destroy()`, membuang kelas dan memulangkan fokus ke elemen pembuka jika masih bersambung. Semasa PDF aktif: `ArrowLeft`/`ArrowRight` → halaman sebelum/selepas, `+`/`-` → zum; jangan ganggu bila fokus pada input/audio.
  - `js/pdf-viewer.js`: `openPdf({container, file, onState}) -> Promise<controller>` dengan `controller = {pageCount, next(), prev(), zoomIn(), zoomOut(), fitWidth(), destroy()}`; `onState({page, pageCount, zoomPercent, ready})`. Import malas `../vendor/pdfjs/pdf.min.mjs`; `GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href`.
  - `js/app.js`: route `file` → jika fail tiada `renderNotFound("Fail tidak dijumpai.")`; jika tidak, pastikan folder induk dipaparkan di belakang (jangan render semula jika `backgroundFolderId` sudah sama), kemudian `openViewer` dengan `pathNames` dari `index.getFilePath(file.id)` (tanpa nama akar). Klik `[data-open-file]` dan pautan `a.search-result[data-type="file"]`: tetapkan `state.openedFromList = true` sebelum menukar hash. `onClose`: jika `state.openedFromList` dan sejarah ada, `history.back()`; jika tidak, tutup dan `location.replace(folderHash(file.folderId))`. `hashchange` ke route bukan `file` menutup viewer tanpa memanggil `onClose`; jika folder baharu sama dengan `backgroundFolderId`, jangan render semula folder (kekalkan kedudukan skrol). Selepas route folder berubah, `backgroundFolderId` dikemas kini. Menekan `Back` pelayar dari `#/fail/<id>` ke folder hanya menutup modal.
  - Peraturan hash: `#/` (utama), `#/folder/<id>`, `#/fail/<id>`, `#/cari/<encoded>`; memuat semula mana-mana URL menghasilkan keadaan sama.

- [ ] **Step 1: Vendor PDF.js dan tulis ujian yang gagal**

```bash
mkdir -p vendor/pdfjs
curl -fsSL https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.5.438/pdf.min.mjs -o vendor/pdfjs/pdf.min.mjs
curl -fsSL https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.5.438/pdf.worker.min.mjs -o vendor/pdfjs/pdf.worker.min.mjs
curl -fsSL https://raw.githubusercontent.com/mozilla/pdf.js/v6.5.438/LICENSE -o vendor/pdfjs/LICENSE
```

Jika tag lesen tidak wujud, ambil `LICENSE` daripada tag keluaran terdekat dan catat versi dalam README. Ujian baharu (`PDF_ID = "1ib7_Z2WLop-WAF5ClXwaVM4zNtIvtkuo"`, `PDF_URL = downloadUrl(PDF_ID)`):

```python
def test_open_pdf_from_search_renders_in_viewer_and_download(self):
    # #home; cari "BI P2 SBP-2025"; klik a.search-result[data-type="file"] pertama
    # hash == "#/fail/" + PDF_ID; #viewer kelihatan; #viewer-title == "BI P2 SBP-2025.pdf"
    # tunggu #pdf-page-info sepadan r"1 / \d+" dengan jumlah halaman > 1 (timeout 60s)
    # sekurang-kurangnya satu canvas.pdf-page-canvas[data-rendered="true"] dengan lebar > 0
    # page.evaluate("window.__opened=[]; window.open=(u,t)=>{window.__opened.push([u,t]); return {};}")
    # klik #viewer-download: __opened[0] == [PDF_URL, "_blank"]
    # klik #pdf-next: #pdf-page-info bermula "2 /"; klik #pdf-zoom-in: #pdf-zoom-info != "100%"
    # klik #viewer-close: #viewer tiada; hash kembali ke "#/cari/..." dan #search-view kelihatan

def test_pdf_keyboard_navigation(self):
    # buka "#/fail/" + PDF_ID; tunggu siap; tekan ArrowRight -> "2 /"; tekan ArrowLeft -> "1 /"
    # tekan "+" -> #pdf-zoom-info berubah; tekan "-" -> kembali "100%"

def test_deep_link_file_opens_parent_behind_and_closes_to_folder(self):
    # buka "#/fail/" + PDF_ID dalam halaman baharu: #viewer kelihatan; #folder-view di belakang, h1 == "SBP"
    # Esc: #viewer tiada; hash == "#/folder/1Tjndou4gkUc01quhXIgO729ftVAGx3Ed"; h1 == "SBP"
    # reload: kekal di folder yang sama; tiada pageerror

def test_download_opens_new_tab_and_blocked_shows_toast(self):
    # buka "#/folder/1Tjndou4gkUc01quhXIgO729ftVAGx3Ed"; stub window.open -> null
    # klik .file-row[data-file-id=PDF_ID] button[data-download-id]: #toast-root a[href=PDF_URL] wujud; hash tidak berubah
    # stub window.open -> {}: klik lagi; __opened[0] == [PDF_URL, "_blank"]

def test_pdf_load_failure_falls_back_to_embedded_preview(self):
    # page.route("https://drive.usercontent.google.com/download?id=" + PDF_ID + "*", fulfill status=403, content_type="text/html", body="<html>pengesahan</html>")
    # buka "#/fail/" + PDF_ID; tunggu #viewer-fallback (timeout 30s)
    # iframe#viewer-frame[src="https://drive.google.com/file/d/" + PDF_ID + "/preview"] wujud
    # #viewer-download wujud; klik dengan window.open stub -> [PDF_URL, "_blank"]; tiada pageerror
```

- [ ] **Step 2: Jalankan ujian untuk pastikan gagal**

Run: `python3 -m unittest tests.test_ui -v`
Expected: ujian viewer gagal (`#viewer` tiada).

- [ ] **Step 3: Implementasi `pdf-viewer.js`, `viewer.js` dan integrasi laluan**

Butiran `pdf-viewer.js`:

- `loadPdfJs()` cache dynamic import; tetapkan `workerSrc` sekali.
- `pdf = await pdfjs.getDocument({url: downloadUrl(file.id), withCredentials: false}).promise`; jika gagal, lempar ralat kepada `viewer.js` untuk fallback. `getMetadata` tidak diperlukan.
- Ambil `pageCount = pdf.numPages`; untuk setiap halaman dapatkan `viewport` skala 1 (untuk nisbah); cipta `div.pdf-page` dengan `data-page="n"` dan `canvas.pdf-page-canvas`; tetapkan `aspect-ratio` bekas supaya susun atur stabil sebelum render. `IntersectionObserver` (`root: container`, `rootMargin: "600px 0px"`) mencetuskan render halaman yang hampir kelihatan; halaman lain belum dilukis.
- `scale = fitScale * zoomFactor`; `fitScale` dikira daripada lebar dalam `#pdf-pages` (tolak padding) dan lebar halaman 1; `zoomFactor` 1.0 = muat lebar, julat 0.5–3.0, langkah 0.25. Render guna `devicePixelRatio` terhad 2; tetapkan `canvas.width/height` dan `canvas.style.width/height`; panggil API render PDF.js 6 dengan `canvas` dan `viewport`; selepas selesai tetapkan `canvas.dataset.rendered = "true"`. Simpan `RenderTask` setiap halaman; pada perubahan zum, batalkan tugas, kosongkan `dataset.rendered`, kemas kini saiz dan render semula halaman yang berhampiran. `data-rendered` hanya untuk halaman yang benar-benar siap.
- Halaman semasa = halaman yang paling banyak kelihatan (atau terdekat dengan tengah bekas); panggil `onState({page, pageCount, zoomPercent: Math.round(zoomFactor*100), ready})` bila berubah. `next()`/`prev()` menatal ke halaman sasaran dan mengemas kini halaman semasa; `zoomIn()`/`zoomOut()` ubah `zoomFactor`; `fitWidth()` reset 1.0. `destroy()` memutuskan pemerhati, membatalkan tugas, `pdf.destroy()`, kosongkan bekas.
- `onState` awal `{page:1, pageCount, zoomPercent:100, ready:true}` selepas dokumen dan halaman pertama siap; `#pdf-page-info` teks `${page} / ${pageCount}`; `#pdf-zoom-info` teks `${zoomPercent}%`; semasa memuatkan `#pdf-status` menunjukkan `Memuatkan PDF…`, `#pdf-toolbar` butang dilumpuhkan sehingga sedia, kemudian `#pdf-status` dibuang atau disembunyikan.

Butiran `viewer.js`:

- Cipta DOM melalui helper `h`/`icon`; `#viewer-title` teks nama fail; teks laluan `${pathNames.join(" / ")}`; `#viewer-download` guna ikon muat turun + teks `Muat turun`; klik → `openDownload(file)`.
- Simpan `lastFocused = document.activeElement` sebelum membuka; fokus `#viewer-close` selepas modal dipasang. Pengendali `keydown` pada `document`: `Escape` → `onClose()` (kecuali `event.defaultPrevented`); `Tab` mengitar elemen boleh fokus dalam `#viewer`; anak panah/+/- hanya jika controller PDF wujud dan `event.target` bukan `INPUT`, `TEXTAREA`, `SELECT`, `AUDIO`, `VIDEO`.
- Jika `openViewer` dipanggil untuk fail lain semasa modal terbuka, `closeViewer({restoreFocus:false})` dahulu. `closeViewer` mesti idempoten.
- `viewer.js` tidak mengubah hash; hanya `app.js` yang menguruskan navigasi.

Butiran `app.js`:

- State: `{index, route, backgroundFolderId: null, viewerFileId: null, openedFromList: false, search: {query: "", kind: "all", limit: 40}}`.
- `renderRoute()`: `const route = parseHash(location.hash)`; jika `route.name !== "file"` dan viewer terbuka → `closeViewer()` dan `viewerFileId=null`; kemudian untuk `home`/`folder`/`search`: jika `route.name === "folder"` dan `route.id === backgroundFolderId` dan route sebelumnya `file` (modal baru ditutup), jangan render semula dan jangan ubah `backgroundFolderId`; jika tidak, render dan tetapkan `backgroundFolderId = route.name === "folder" ? route.id : null`. Untuk `file`: cari fail; jika tiada renderNotFound; tentukan `needsFolderRender = state.backgroundFolderId !== file.folderId`; jika perlu `renderFolder` dan tetapkan `backgroundFolderId`; buka `openViewer({file, pathNames, onClose: handleViewerClose})`. `handleViewerClose`: `closeViewer()`; jika `state.openedFromList` → `state.openedFromList=false; history.back()`; jika tidak → `location.replace(folderHash(file.folderId))`. Selepas `hashchange` selesai, reset `openedFromList=false` jika route bukan `file`.
- Delegasi klik: `[data-open-file]` dan `a.search-result[data-type="file"]` (jika bukan klik modifikasi) → `preventDefault`; `state.openedFromList = true`; `location.hash = fileHash(id)`. `[data-download-id]` → `preventDefault`, `openDownload(index.getFile(id))`.
- Jangan panggil `onClose` daripada pengendali `hashchange`; `history.back()` akan mencetuskan `hashchange` yang menutup viewer.

- [ ] **Step 4: Jalankan ujian dan commit**

Run: `PLAYWRIGHT_NODEJS_PATH=/tmp/opencode/node-v22.12.0-linux-arm64/bin/node python3 -m unittest tests.test_ui -v`
Expected: semua ujian Task 2–4 lulus (ujian PDF menggunakan rangkaian sebenar; timeout 60s).

```bash
git add vendor/pdfjs js/pdf-viewer.js js/viewer.js js/app.js js/views.js css/style.css tests/test_ui.py
git commit -m "feat: add in-page PDF viewer, downloads and file deep links"
```

---

### Task 5: Pembaca audio, gambar, pembentangan dan fail lain

**Files:**
- Modify: `js/viewer.js`, `css/style.css`, `tests/test_ui.py`

**Interfaces:**
- Consumes: `openViewer`, `previewUrl`, `downloadUrl`, `openDownload`, helper ujian Task 2.
- Produces: cabang `viewer.js` mengikut `file.kind`:
  - `audio`: `<audio id="viewer-audio" controls preload="metadata" src=downloadUrl(file.id)>` dalam pembalut bergaya dengan ikon dan nama; teks kecil `Tekan play untuk mendengar.`
  - `image`: `<img id="viewer-image" src=downloadUrl(file.id) alt=file.name>` dalam pembalut `figure`; jika `error`, ganti dengan `[data-viewer-error]` teks `Gambar tidak dapat dimuatkan.`; butang Muat turun kekal.
  - `slides`: `<iframe id="viewer-frame" src=previewUrl(file.id) title="Pratonton ${file.name}" allowfullscreen referrerpolicy="no-referrer">` dalam pembalut nisbah 16:10; tiada pengesanan ralat iframe.
  - `other`: `[data-viewer-unsupported]` dengan ikon fail, teks `Pratonton tidak tersedia untuk fail ini.`, nama fail, dan butang besar `data-download-id` berlabel `Muat turun ${file.name}`.
- Ujian ID sebenar: audio `1GH_e8CAd_oND2Rfk2U9oZmbbNkCrN4aP`, gambar `17IFaoZZiDwtY6C3a2n0vsZgnzgu9Sz4e`, PPTX `1aqeCXWkvrElGZEeyhUCiVVVFPa6spVju`.

- [ ] **Step 1: Tulis ujian yang gagal**

```python
def test_audio_viewer(self):
    # buka "#/fail/1GH_e8CAd_oND2Rfk2U9oZmbbNkCrN4aP": audio#viewer-audio[controls][src=downloadUrl(id)] wujud
    # #viewer-title mengandungi "BI KELANTAN 2022.mp3" (nama sebenar fail); #viewer-download wujud
    # klik #viewer-close: #viewer tiada; #viewer-audio tiada dalam DOM

def test_image_viewer(self):
    # buka "#/fail/17IFaoZZiDwtY6C3a2n0vsZgnzgu9Sz4e": img#viewer-image[src=downloadUrl(id)][alt="PEMBETULAN.jpg"] wujud
    # #viewer-download wujud; gambar dimuatkan (naturalWidth > 0, timeout 30s)

def test_pptx_viewer_uses_embedded_preview(self):
    # buka "#/fail/1aqeCXWkvrElGZEeyhUCiVVVFPa6spVju": iframe#viewer-frame[src=previewUrl(id)] wujud
    # #viewer-download wujud; #viewer-title mengandungi "channel link.pptx"

def test_unknown_kind_and_untrusted_name_fixture(self):
    # route manifest fixture: fail "x" kind "other", nama '<img src=x onerror="window.__xss=1">.zip'
    # buka "#/fail/x": [data-viewer-unsupported] mengandungi teks tepat "Pratonton tidak tersedia untuk fail ini."
    # window.__xss tidak ditetapkan; tiada img[src="x"] dalam #viewer; nama dipaparkan literal
    # butang [data-download-id="x"] besar wujud; klik dengan window.open stub -> [downloadUrl("x"), "_blank"]

def test_duplicate_names_open_distinct_files(self):
    # route manifest fixture: folder "root" dengan fail f1 dan f2 kedua-dua bernama "sama.pdf"
    # buka "#/folder/root": dua baris; klik [data-open-file="f1"] -> hash "#/fail/f1"
    # kembali ke folder; klik [data-open-file="f2"] -> hash "#/fail/f2"

def test_image_load_error_shows_message(self):
    # page.route("https://drive.usercontent.google.com/download?id=17IFaoZZiDwtY6C3a2n0vsZgnzgu9Sz4e*", abort)
    # buka fail gambar: [data-viewer-error] teks "Gambar tidak dapat dimuatkan."; #viewer-download masih wujud
```

- [ ] **Step 2: Jalankan ujian untuk pastikan gagal**

Run: `python3 -m unittest tests.test_ui -v`
Expected: ujian audio/gambar/PPTX/fail lain gagal.

- [ ] **Step 3: Implementasi cabang viewer**

- Dalam `openViewer`, selepas modal dan bar dicipta, pilih badan mengikut `file.kind`; bagi PDF kekalkan aliran Task 4. Simpan rujukan media untuk pembersihan (`closeViewer` memanggil `audio.pause()`, `audio.removeAttribute("src")`, `audio.load()`; jika tiada audio, tiada tindakan).
- `slides` guna `previewUrl`; `other` guna butang besar yang memanggil `openDownload(file)`.
- Gaya: `#viewer-image { max-width: 100%; max-height: 100%; object-fit: contain; }`, audio dalam kad tengah lebar maksimum 560 px, iframe mengisi lebar 100% dan tinggi tersedia (`min-height: 60vh`), modal `position: fixed; inset: 0; display: flex; flex-direction: column; z-index: 50; background: ...`; bar kekal di atas, badan boleh skrol (`overflow: auto`). Butang Muat turun sentiasa kelihatan pada 360 px (teks boleh kekal; gunakan `flex-shrink: 0`).
- Pastikan `alt` gambar ialah nama fail; iframe mempunyai `title`; butang ikon mempunyai `aria-label`.

- [ ] **Step 4: Jalankan ujian dan commit**

Run: `PLAYWRIGHT_NODEJS_PATH=/tmp/opencode/node-v22.12.0-linux-arm64/bin/node python3 -m unittest tests.test_ui -v`
Expected: semua ujian Task 2–5 lulus.

```bash
git add js/viewer.js css/style.css tests/test_ui.py
git commit -m "feat: add audio, image, slides and fallback viewers"
```

---

### Task 6: Responsif, kebolehcapaian dan pengalaman modal

**Files:**
- Modify: `css/style.css`, `js/viewer.js`, `js/views.js`, `js/app.js`, `tests/test_ui.py`

**Interfaces:**
- Consumes: semua modul Tasks 2–5.
- Produces: tiada API baharu; pengukuhan tingkah laku dan ujian rentas modul. Fokus: tiada overflow mendatar 360 px pada semua paparan; fokus terperangkap dan dipulangkan; `prefers-reduced-motion`; landmark/tajuk; butang Muat turun boleh dicapai; modal PDF muat dalam skrin telefon.

- [ ] **Step 1: Tulis ujian yang gagal (atau dedahkan pepijat sedia ada)**

```python
def test_mobile_pages_and_pdf_viewer_no_horizontal_overflow(self):
    # viewport 360x740; #home, "#/folder/1Smsl1gU4N4xRrI6q49rneuTlyhFgaA5H", "#/cari/sejarah 2025", "#/fail/" + PDF_ID
    # pada setiap keadaan: document.documentElement.scrollWidth <= window.innerWidth + 1
    # dalam viewer PDF: setiap canvas.pdf-page-css (atau canvas) bounding box <= lebar #pdf-pages + 1

def test_viewer_focus_trap_and_restore(self):
    # buka folder SBP; fokus butang [data-open-file=PDF_ID]; klik; tunggu #viewer
    # document.activeElement berada dalam #viewer; document.documentElement.classList.contains("modal-open")
    # tekan Tab 15 kali: setiap kali activeElement masih dalam #viewer
    # tekan Escape: #viewer tiada; kelas modal-open tiada; activeElement == butang pembuka yang sama

def test_landmarks_headings_and_accessible_names(self):
    # #home: tepat satu h1; header, main#app, footer wujud; pautan langkau menuju #app
    # #folder-view: nav[aria-label="Breadcrumb"]; semua button[data-download-id] mempunyai aria-label bermula "Muat turun "
    # #viewer: role="dialog", aria-modal="true", aria-labelledby="viewer-title"; #viewer-close mempunyai nama boleh capai
    # butang penapis mempunyai aria-pressed; iframe#viewer-frame mempunyai title

def test_reduced_motion_disables_transitions(self):
    # page.emulate_media(reduced_motion="reduce"); #home; computed transition-duration .folder-card ialah "0s" atau <= 0.01s

def test_loading_state_then_error_state(self):
    # page.route("**/data/library.json", delay 800ms lalu fulfill): #loading teks "Memuatkan perpustakaan…" kelihatan sebelum #home
    # route fulfill status=500: #app mengandungi mesej ralat Bahasa Melayu dan tiada pageerror tidak terkawal
```

- [ ] **Step 2: Jalankan ujian untuk pastikan kegagalan yang dijangka**

Run: `python3 -m unittest tests.test_ui -v`
Expected: ujian baharu gagal pada mana-mana tingkah laku yang belum ada; betulkan ujian jika andaiannya salah tanpa melemahkan spec.

- [ ] **Step 3: Betulkan isu yang ditemui**

- Tambah peraturan CSS `@media (max-width: 480px)` untuk mengecilkan padding, mengekalkan teks butang Muat turun, `min-width: 0` pada item grid/flex, `max-width: 100%` pada media, dan `overflow-x: clip` hanya sebagai pertahanan terakhir (cari punca sebenar dahulu).
- `prefers-reduced-motion`: `*, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }`.
- Semak susunan fokus modal: elemen boleh fokus = `a[href], button:not([disabled]), iframe, audio[controls], [tabindex]:not([tabindex="-1"])` yang kelihatan; `Tab` pada elemen terakhir → pertama; `Shift+Tab` pada pertama → terakhir.
- Selepas setiap render halaman (bukan penutupan modal), fokuskan `h1` atau `#app` dengan `tabindex="-1"` secara pilihan tetapi jangan merompak fokus apabila modal ditutup; uji pemulihan fokus pembuka.
- Betulkan sebarang kegagalan lain yang ditemui (overflow, label, alt, kontras). Jika ujian memerlukan pembetulan kecil pada kod Task 4/5, lakukan.

- [ ] **Step 4: Jalankan semua ujian dan commit**

Run: `PLAYWRIGHT_NODEJS_PATH=/tmp/opencode/node-v22.12.0-linux-arm64/bin/node python3 -m unittest discover -s tests -p 'test_*.py' -v`
Expected: semua ujian Python (sync, manifest, UI) lulus.

```bash
git add css/style.css js/viewer.js js/views.js js/app.js tests/test_ui.py
git commit -m "fix: improve responsive layout and accessibility"
```

---

### Task 7: Workflow GitHub Actions, README dan fail deployment

**Files:**
- Create: `.github/workflows/sync.yml`, `.github/workflows/deploy.yml`, `.nojekyll`, `README.md`

**Interfaces:**
- Consumes: `scripts/sync.py`, `data/library.json`, laman statik.
- Produces: kemas kini berjadual + deploy GitHub Pages. Tiada ujian unit baharu; pengesahan ialah semakan konfigurasi dan jalankan semula sync/tests.

- [ ] **Step 1: Tulis `.github/workflows/sync.yml`**

```yaml
name: Sync senarai fail Drive
on:
  schedule:
    - cron: '17 */6 * * *'
  workflow_dispatch:
permissions:
  contents: write
concurrency:
  group: sync-library
  cancel-in-progress: false
jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: main
      - uses: actions/setup-python@v5
        with:
          python-version: '3.12'
      - name: Jana manifest
        run: python3 scripts/sync.py
      - name: Commit jika berubah
        run: |
          if git diff --quiet -- data/library.json; then
            echo "Tiada perubahan pada manifest."
            exit 0
          fi
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add data/library.json
          git commit -m "chore: sync senarai fail Drive"
          git pull --rebase origin main
          git push origin HEAD:main
```

- [ ] **Step 2: Tulis `.github/workflows/deploy.yml`**

```yaml
name: Deploy ke GitHub Pages
on:
  push:
    branches: [main]
  workflow_run:
    workflows: ["Sync senarai fail Drive"]
    types: [completed]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  deploy:
    if: github.event_name != 'workflow_run' || github.event.workflow_run.conclusion == 'success'
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: main
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: '.'
      - id: deployment
        uses: actions/deploy-pages@v4
```

- [ ] **Step 3: Tulis `.nojekyll` dan `README.md` (Bahasa Melayu)**

README mesti mengandungi: tajuk dan ringkasan; ciri; tangkapan struktur projek; cara pratonton tempatan (`python3 -m http.server 8080`); cara kemas kini manual (`python3 scripts/sync.py`); langkah GitHub Pages (cipta repo `perpustakaan-trial-spm`, push `main`, Settings → Pages → Source: **GitHub Actions**, Actions → “Sync senarai fail Drive” → Run workflow); jadual setiap 6 jam dan cara menukar cron; nota bahawa commit oleh workflow sync mencetuskan deploy melalui `workflow_run`; had dan risiko (folder mesti awam, embedded folder view bukan API rasmi, fail besar mungkin perlukan pengesahan Google dalam tab baharu, PDF.js 6.5.438 dan lesen); cara tukar folder Drive (ubah `ROOT_FOLDER_ID` dalam `scripts/sync.py`); ujian (`python3 -m unittest discover -s tests -p 'test_*.py' -v`; untuk ujian pelayar perlu Playwright + Chromium, dan `PLAYWRIGHT_NODEJS_PATH` jika Playwright tiada Node terbundel); nota tiada `git push` automatik oleh pembina. Nyatakan versi PDF.js yang di-vendor.

- [ ] **Step 4: Semak konfigurasi dan jalankan semua ujian**

Run:
```bash
python3 - <<'PY'
import yaml, pathlib
for p in pathlib.Path('.github/workflows').glob('*.yml'):
    d = yaml.safe_load(p.read_text()); print(p.name, 'OK', list(d.get('on', d.get(True, {}))) if isinstance(d.get('on', d.get(True)), dict) else d.get('on'))
PY
```
Jika `yaml` tiada, semak manual dan pastikan indentasi sah. Expected: kedua-dua fail YAML sah; `sync.yml` ada `schedule` + `workflow_dispatch`; `deploy.yml` ada `push` + `workflow_run` + `workflow_dispatch`.
Run: `python3 scripts/sync.py` → cetak `Tiada perubahan pada manifest.` (idempoten, tiada diff pada `data/library.json`).
Run: `PLAYWRIGHT_NODEJS_PATH=/tmp/opencode/node-v22.12.0-linux-arm64/bin/node python3 -m unittest discover -s tests -p 'test_*.py' -v` → semua lulus.

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/sync.yml .github/workflows/deploy.yml .nojekyll README.md
git commit -m "ci: add scheduled Drive sync and GitHub Pages deploy"
```

---

## Handoff selepas semua task

1. Jalankan `git status` (mesti bersih) dan `git log --oneline` (sekurang-kurangnya 7 commit task).
2. Jalankan semakan penuh: ujian unit + manifest + UI dan `python3 scripts/sync.py` (tiada perubahan).
3. Semakan manual pantas dalam Chromium: utama (desktop 1280 & telefon 360), folder, carian, PDF, audio, gambar, PPTX, muat turun, folder kosong.
4. Tanya pengkaji bebas menyemak keseluruhan branch terhadap spec (`requesting-code-review`), betulkan isu, kemudian laporkan kepada pemilik: apa yang dibina, keputusan yang dibuat, keputusan ujian, dan langkah seterusnya untuk push ke GitHub (tidak dilakukan tanpa kebenaran).

