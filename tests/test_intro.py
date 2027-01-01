import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class IntroSplashTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index_html = (ROOT / "index.html").read_text(encoding="utf-8")
        cls.css = (ROOT / "css" / "style.css").read_text(encoding="utf-8")
        cls.js = (ROOT / "js" / "intro.js").read_text(encoding="utf-8")
        cls.app_js = (ROOT / "js" / "app.js").read_text(encoding="utf-8")
        cls.sw = (ROOT / "sw.js").read_text(encoding="utf-8")

    def test_splash_markup_has_required_content_and_controls(self):
        self.assertIn('id="intro"', self.index_html)
        self.assertIn('role="dialog"', self.index_html)
        self.assertIn("Pustaka SPM", self.index_html)
        self.assertNotIn("Batch 10", self.index_html.split('id="intro"', 1)[1].split("</div>", 1)[0])
        self.assertIn('id="intro-skip"', self.index_html)
        self.assertIn("Langkau", self.index_html)
        self.assertIn('id="intro-sound"', self.index_html)
        self.assertIn('aria-pressed="true"', self.index_html)
        self.assertIn('class="intro-scene"', self.index_html)
        self.assertIn('class="intro-shelf"', self.index_html)
        self.assertIn('class="intro-figure"', self.index_html)
        self.assertIn('class="intro-pile"', self.index_html)
        self.assertIn('class="intro-title"', self.index_html)
        # Kelas animasi lama tidak lagi digunakan.
        for legacy in ("intro-book", "intro-sheet", "intro-mark"):
            self.assertNotIn(legacy, self.index_html)

    def test_visual_story_has_character_shelf_and_falling_books(self):
        intro_html = self.index_html.split('id="intro"', 1)[1].split('class="skip-link"', 1)[0]
        self.assertIn("intro-shelf-books", intro_html)
        self.assertIn("intro-shelf-shake", self.css)
        self.assertIn("intro-shelf", self.css)
        self.assertIn("intro-figure", intro_html)
        self.assertIn("intro-arm-r", intro_html)
        self.assertIn("intro-hat", intro_html)
        self.assertIn("if-smile", intro_html)
        self.assertGreaterEqual(intro_html.count("intro-pile-book"), 4)
        self.assertNotIn("intro-book", intro_html)
        for keyframe in (
            "intro-figure",
            "intro-shelf-shake",
            "intro-shelf-books",
            "intro-pile-book",
            "intro-hat",
            "intro-title-in",
        ):
            self.assertIn(f"@keyframes {keyframe}", self.css)
            self.assertIn(keyframe, self.css)

    def test_splash_background_matches_body_for_smooth_handoff(self):
        intro_block = self.css.split(".intro {", 1)[1].split("}", 1)[0]
        self.assertIn("position: fixed", intro_block)
        self.assertIn("background: inherit", intro_block)

    def test_splash_duration_is_about_three_and_a_half_seconds(self):
        hold = int(re.search(r"INTRO_HOLD_MS = (\d+)", self.js).group(1))
        fade = int(re.search(r"INTRO_FADE_MS = (\d+)", self.js).group(1))
        reduced = int(re.search(r"INTRO_REDUCED_HOLD_MS = (\d+)", self.js).group(1))
        self.assertGreaterEqual(hold + fade, 3000)
        self.assertLessEqual(hold + fade, 3800)
        self.assertLess(reduced, 2500)

    def test_sound_is_generated_with_web_audio_only(self):
        self.assertIn("AudioContext", self.js)
        self.assertIn("createOscillator", self.js)
        self.assertIn("createBufferSource", self.js)
        self.assertIn("playTing", self.js)
        self.assertIn("playPaper", self.js)
        self.assertNotIn("new Audio(", self.js)
        self.assertNotRegex(self.js, r"\.(mp3|wav|ogg|m4a)\b")
        self.assertNotIn("<audio", self.index_html)

    def test_autoplay_block_does_not_stop_animation(self):
        self.assertIn(".resume()", self.js)
        self.assertIn(".catch(() => {})", self.js)
        # Pemasa penutup ditetapkan tanpa menunggu janji audio.
        self.assertRegex(self.js, r"holdTimer\s*=\s*window\.setTimeout\(")

    def test_sound_preference_is_saved(self):
        self.assertIn("perpustakaan-trial-spm:v1:intro-sound", self.js)
        self.assertIn("localStorage.setItem", self.js)
        self.assertIn("localStorage.getItem", self.js)
        self.assertIn("storeSoundEnabled", self.js)

    def test_reduced_motion_is_respected(self):
        self.assertIn("(prefers-reduced-motion: reduce)", self.js)
        self.assertIn("(prefers-reduced-motion: reduce)", self.css)
        blocks = self.css.split("@media (prefers-reduced-motion: reduce)")
        self.assertTrue(any(".intro-figure" in block for block in blocks[1:]))
        self.assertTrue(any(".intro-pile-book" in block for block in blocks[1:]))
        self.assertTrue(any("animation: none !important" in block for block in blocks[1:]))
        self.assertTrue(any("transition: none !important" in block for block in blocks[1:]))

    def test_intro_runs_once_on_open_not_on_route_change(self):
        self.assertIn('import { initIntro } from "./intro.js";', self.app_js)
        self.assertEqual(self.app_js.count("initIntro()"), 1)
        # Tiada panggilan intro di tempat lain (contohnya pengendali hashchange/router).
        for path in (ROOT / "js").glob("*.js"):
            if path.name in ("intro.js", "app.js"):
                continue
            self.assertNotIn("initIntro", path.read_text(encoding="utf-8"), path.name)
        self.assertIn('addEventListener("hashchange"', self.app_js)

    def test_service_worker_caches_intro_and_bumps_cache(self):
        self.assertIn('"./js/intro.js"', self.sw)
        version = int(re.search(r'CACHE_PREFIX \+ "v(\d+)"', self.sw).group(1))
        self.assertGreaterEqual(version, 12)


if __name__ == "__main__":
    unittest.main()
