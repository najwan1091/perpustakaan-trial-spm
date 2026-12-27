import html
import tempfile
import unittest
from pathlib import Path
from urllib.error import URLError

from scripts.sync import (
    SyncError,
    build_manifest,
    crawl_folders,
    http_get,
    natural_sort_key,
    parse_entries,
    sync,
)

SHELL = '<div id="flip-contents" class="flip-contents"><div class="flip-entries">{}</div></div>'
PAGE = SHELL.format(
    '''<div class="flip-entry" id="entry-fld1"><a href="https://drive.google.com/drive/folders/fld1"><div class="icon-color-1 drive-sprite-folder-grid-shared-icon"></div><div class="flip-entry-title">KIMIA &amp; FIZIK</div></a></div>
<div class="flip-entry" id="entry-file1"><a href="https://drive.google.com/file/d/file1/view"><img src="https://drive-thirdparty.googleusercontent.com/16/type/application/pdf"/><div class="flip-entry-title">Soalan &lt;2025&gt;.pdf</div></a></div>
<div class="flip-entry" id="entry-file2"><a href="https://drive.google.com/file/d/file2/view"><img src="https://drive-thirdparty.googleusercontent.com/16/type/application/pdf"/><div class="flip-entry-title">كراسة_الأسئلة.pdf</div></a></div>'''
)


def folder(eid: str, name: str) -> str:
    return (
        f'<div class="flip-entry" id="entry-{eid}"><a href="https://drive.google.com/drive/folders/{eid}">'
        f'<div class="icon-color-1 drive-sprite-folder-grid-shared-icon"></div>'
        f'<div class="flip-entry-title">{html.escape(name)}</div></a></div>'
    )


def file(eid: str, name: str, mime: str) -> str:
    icon = f'<img src="https://drive-thirdparty.googleusercontent.com/16/type/{mime}"/>' if mime else ""
    return (
        f'<div class="flip-entry" id="entry-{eid}"><a href="https://drive.google.com/file/d/{eid}/view">{icon}'
        f'<div class="flip-entry-title">{html.escape(name)}</div></a></div>'
    )


def page(*entries: str) -> str:
    return SHELL.format("".join(entries))


class SyncTest(unittest.TestCase):
    def test_parse_entries_reads_folder_file_entities_and_arabic(self):
        es = parse_entries(PAGE)
        self.assertEqual([e["id"] for e in es], ["fld1", "file1", "file2"])
        self.assertEqual((es[0]["folder"], es[0]["mime"], es[0]["name"]), (True, None, "KIMIA & FIZIK"))
        self.assertEqual((es[1]["folder"], es[1]["mime"], es[1]["name"]), (False, "application/pdf", "Soalan <2025>.pdf"))
        self.assertEqual(es[2]["name"], "كراسة_الأسئلة.pdf")
        self.assertEqual(parse_entries(page()), [])

    def test_parse_entries_rejects_soft_blocked_or_changed_markup(self):
        for markup in (
            "<html><body><div>tiada entri</div></body></html>",
            "<html><body><form>Log masuk untuk meneruskan</form></body></html>",
            "<html><body>Too many requests</body></html>",
        ):
            with self.subTest(markup=markup), self.assertRaises(SyncError):
                parse_entries(markup)

    def test_natural_sort_orders_years_and_names(self):
        names = ["2025", "2024", "2026", "AMALI SAINS", "kimia", "2024 (SET 2)"]
        self.assertEqual(
            sorted(names, key=natural_sort_key),
            ["2024", "2024 (SET 2)", "2025", "2026", "AMALI SAINS", "kimia"],
        )

    def test_crawl_and_build_manifest_counts_sorting_and_kinds(self):
        pages = {
            "root": page(folder("A", "A"), folder("empty", "empty"), file("r1", "root.pdf", "application/pdf")),
            "A": page(
                file("f1", "a.pdf", "application/pdf"),
                file("f2", "song.mp3", "audio/mpeg"),
                file("f3", "img.JPG", "image/jpeg"),
                file("f4", "deck.pptx", ""),
                file("f5", "archive.zip", "application/zip"),
            ),
            "empty": page(),
        }
        raw = crawl_folders("root", pages.__getitem__)
        m = build_manifest("root", raw, "2026-01-01T00:00:00Z")
        root = m["folders"]["root"]

        def child_name(child):
            source = m["folders"] if child["type"] == "folder" else m["files"]
            return source[child["id"]]["name"]

        self.assertEqual([child_name(c) for c in root["children"]], ["A", "empty", "root.pdf"])
        self.assertEqual((root["folderCount"], root["fileCount"]), (2, 6))
        self.assertEqual((m["folders"]["A"]["folderCount"], m["folders"]["A"]["fileCount"]), (0, 5))
        self.assertEqual(m["folders"]["empty"]["children"], [])
        kinds = {f["name"]: f["kind"] for f in m["files"].values()}
        self.assertEqual(
            kinds,
            {
                "root.pdf": "pdf",
                "a.pdf": "pdf",
                "song.mp3": "audio",
                "img.JPG": "image",
                "deck.pptx": "slides",
                "archive.zip": "other",
            },
        )
        self.assertEqual(m["folders"]["A"]["parentId"], "root")
        for c in root["children"]:
            if c["type"] == "file":
                self.assertEqual(m["files"][c["id"]]["folderId"], "root")

    def test_crawl_cycle_terminates(self):
        pages = {
            "root": page(folder("A", "A")),
            "A": page(file("f1", "a.pdf", "application/pdf"), folder("root", "root")),
        }
        raw = crawl_folders("root", pages.__getitem__)
        self.assertEqual(set(raw), {"root", "A"})
        self.assertEqual([c["id"] for c in raw["A"]["children"]], ["f1"])

    def test_sync_preserves_generated_at_when_unchanged_and_failed_sync_keeps_manifest(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / "data" / "library.json"
            pages = {"root": page(file("f1", "a.pdf", "application/pdf"))}
            _, changed1 = sync("root", out, pages.__getitem__, now=lambda: "2026-01-01T00:00:00Z")
            before = out.read_bytes()
            self.assertTrue(changed1)
            m2, changed2 = sync("root", out, pages.__getitem__, now=lambda: "2026-01-02T00:00:00Z")
            self.assertFalse(changed2)
            self.assertEqual(m2["generatedAt"], "2026-01-01T00:00:00Z")
            self.assertEqual(out.read_bytes(), before)

            def broken(_):
                raise SyncError("gagal")

            with self.assertRaises(SyncError):
                sync("root", out, broken, now=lambda: "2026-01-03T00:00:00Z")
            self.assertEqual(out.read_bytes(), before)
            self.assertEqual(list(out.parent.glob("*.tmp")), [])

            pages["root"] = page(
                file("f1", "a.pdf", "application/pdf"),
                file("f2", "b.pdf", "application/pdf"),
            )
            m3, changed3 = sync("root", out, pages.__getitem__, now=lambda: "2026-01-03T00:00:00Z")
            self.assertTrue(changed3)
            self.assertEqual(m3["generatedAt"], "2026-01-03T00:00:00Z")
            self.assertEqual(m3["folders"]["root"]["fileCount"], 2)
            self.assertEqual({"version", "generatedAt", "rootId", "rootName", "folders", "files"}, set(m3))

    def test_sync_rejects_soft_block_and_implausible_shrink_without_allow_reset(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / "library.json"
            good = {
                "root": page(
                    file("f1", "a.pdf", "application/pdf"),
                    file("f2", "b.pdf", "application/pdf"),
                    file("f3", "c.pdf", "application/pdf"),
                    file("f4", "d.pdf", "application/pdf"),
                )
            }
            sync("root", out, good.__getitem__, now=lambda: "2026-01-01T00:00:00Z")
            before = out.read_bytes()

            # Respons 200 berupa halaman blokir/consent tidak boleh mengosongkan manifest.
            soft_block = {"root": "<html><body>Log masuk diperlukan</body></html>"}
            with self.assertRaises(SyncError):
                sync("root", out, soft_block.__getitem__, now=lambda: "2026-01-02T00:00:00Z")
            self.assertEqual(out.read_bytes(), before)

            # Kehilangan lebih separuh fail juga ditolak secara lalai.
            shrunk = {"root": page(file("f1", "a.pdf", "application/pdf"))}
            with self.assertRaises(SyncError):
                sync("root", out, shrunk.__getitem__, now=lambda: "2026-01-03T00:00:00Z")
            self.assertEqual(out.read_bytes(), before)

            # Reset yang disengajakan memerlukan allow_reset=True.
            m, changed = sync(
                "root",
                out,
                shrunk.__getitem__,
                now=lambda: "2026-01-04T00:00:00Z",
                allow_reset=True,
            )
            self.assertTrue(changed)
            self.assertEqual(m["folders"]["root"]["fileCount"], 1)

    def test_sync_rejects_empty_root_without_allow_reset(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / "library.json"
            with self.assertRaises(SyncError):
                sync("root", out, {"root": page()}.__getitem__)
            self.assertFalse(out.exists())
            m, changed = sync("root", out, {"root": page()}.__getitem__, allow_reset=True)
            self.assertTrue(changed)
            self.assertEqual(m["folders"]["root"]["fileCount"], 0)

    def test_http_get_retries_then_raises_sync_error(self):
        calls = []

        class Resp:
            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def read(self):
                return b"<html>ok</html>"

        def opener(url, timeout):
            calls.append(getattr(url, "full_url", url))
            if len(calls) < 3:
                raise URLError("sibuk")
            return Resp()

        self.assertEqual(http_get("root", opener=opener, sleep=lambda s: None), "<html>ok</html>")
        self.assertEqual(len(calls), 3)
        self.assertIn("embeddedfolderview?id=root", calls[0])
        with self.assertRaises(SyncError):
            http_get(
                "root",
                opener=lambda url, timeout: (_ for _ in ()).throw(URLError("down")),
                sleep=lambda s: None,
            )


if __name__ == "__main__":
    unittest.main()
