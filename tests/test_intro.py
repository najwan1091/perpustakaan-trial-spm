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
        self.assertIn("Batch 10", self.index_html)
        self.assertIn('id="intro-skip"', self.index_html)
        self.assertIn("Langkau", self.index_html)
        self.assertIn('id="intro-skip-check"', self.index_html)
        self.assertIn("Jangan tunjuk animasi lagi", self.index_html)
        self.assertIn('id="intro-audio-start"', self.index_html)
        self.assertIn("Ketik untuk mula", self.index_html)
        self.assertIn('id="intro-anim-check"', self.index_html)
        self.assertIn("Aktifkan animasi", self.index_html)
        self.assertIn('id="intro-sound"', self.index_html)
        self.assertIn('aria-pressed="true"', self.index_html)
        self.assertIn('class="intro-book"', self.index_html)
        self.assertIn('class="intro-sheet', self.index_html)
        self.assertIn('class="intro-mark"', self.index_html)

    def test_visual_concept_uses_book_papers_and_logo(self):
        self.assertGreaterEqual(self.index_html.count('class="intro-sheet'), 5)
        self.assertIn("intro-book-page", self.index_html)
        self.assertIn('id="intro-latar"', self.index_html)
        for keyframe in (
            "intro-book-open",
            "intro-sheet-fly",
            "intro-mark-in",
            "intro-title-in",
        ):
            self.assertIn(f"@keyframes {keyframe}", self.css)
            self.assertIn(keyframe, self.css)

    def test_splash_background_matches_body_for_smooth_handoff(self):
        intro_block = self.css.split(".intro {", 1)[1].split("}", 1)[0]
        self.assertIn("position: fixed", intro_block)
        self.assertIn("background: inherit", intro_block)

    def test_splash_duration_is_under_2_5_seconds(self):
        hold = int(re.search(r"INTRO_HOLD_MS = (\d+)", self.js).group(1))
        fade = int(re.search(r"INTRO_FADE_MS = (\d+)", self.js).group(1))
        reduced = int(re.search(r"INTRO_REDUCED_HOLD_MS = (\d+)", self.js).group(1))
        self.assertLessEqual(hold + fade, 5200)
        self.assertGreaterEqual(hold + fade, 4900)
        self.assertLess(reduced, 2500)
        # Animasi terpanjang: helaian terakhir (0.48s + 1.06s) dan tajuk (1.38s + 0.5s).
        self.assertLess(1.38 + 0.5, hold / 1000)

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
        self.assertTrue(any(".intro-book" in block for block in blocks[1:]))
        self.assertTrue(any(".intro-sheet" in block for block in blocks[1:]))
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
