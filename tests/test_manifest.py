import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ALLOWED_KINDS = {"pdf", "audio", "image", "slides", "other"}
EXPECTED_COLLECTIONS = {
    "2021", "2022", "2023", "2024", "2025", "2026",
    "AMALI SAINS", "BI KERTAS 3 & 4", "BM KERTAS 3 & 4",
    "FIZIK BY TOPIC", "KIMIA BY TOPIC", "SUBJEK AGAMA SPM",
}


class ManifestIntegrityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = json.loads((ROOT / "data/library.json").read_text(encoding="utf-8"))
        cls.folders = cls.m["folders"]
        cls.files = cls.m["files"]
        cls.root_id = cls.m["rootId"]

    def test_root_and_recursive_counts(self):
        self.assertEqual(self.m["version"], 1)
        self.assertIn(self.root_id, self.folders)
        root = self.folders[self.root_id]
        self.assertIsNone(root["parentId"])
        self.assertEqual(root["folderCount"], len(self.folders) - 1)
        self.assertEqual(root["fileCount"], len(self.files))
        for fid, folder in self.folders.items():
            expected_folders = 0
            expected_files = 0
            for child in folder["children"]:
                if child["type"] == "folder":
                    expected_folders += 1 + self.folders[child["id"]]["folderCount"]
                    expected_files += self.folders[child["id"]]["fileCount"]
                else:
                    expected_files += 1
            self.assertEqual(folder["folderCount"], expected_folders, f"folderCount {fid}")
            self.assertEqual(folder["fileCount"], expected_files, f"fileCount {fid}")

    def test_every_reference_resolves_once_and_parent_matches(self):
        seen_folders = []
        seen_files = []
        for fid, folder in self.folders.items():
            child_ids = [c["id"] for c in folder["children"]]
            self.assertEqual(len(child_ids), len(set(child_ids)), f"child berulang dalam {fid}")
            for child in folder["children"]:
                if child["type"] == "folder":
                    self.assertIn(child["id"], self.folders)
                    self.assertEqual(self.folders[child["id"]]["parentId"], fid)
                    seen_folders.append(child["id"])
                else:
                    self.assertEqual(child["type"], "file")
                    self.assertIn(child["id"], self.files)
                    self.assertEqual(self.files[child["id"]]["folderId"], fid)
                    seen_files.append(child["id"])
        self.assertEqual(len(seen_folders), len(set(seen_folders)))
        self.assertEqual(set(seen_folders), set(self.folders) - {self.root_id})
        self.assertEqual(len(seen_files), len(set(seen_files)))
        self.assertEqual(set(seen_files), set(self.files))

    def test_kinds_and_expected_collections(self):
        kinds = {f["kind"] for f in self.files.values()}
        self.assertLessEqual(kinds, ALLOWED_KINDS)
        self.assertLessEqual({"pdf", "audio", "image", "slides"}, kinds)
        root_names = {self.folders[c["id"]]["name"] for c in self.folders[self.root_id]["children"]}
        self.assertLessEqual(EXPECTED_COLLECTIONS, root_names)


if __name__ == "__main__":
    unittest.main()
