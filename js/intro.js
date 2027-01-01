// Intro pembukaan sekali setiap app dibuka: buku terbuka -> kertas berterbangan ->
// bercantum jadi logo -> "Pustaka SPM · Batch 10". Bunyi asal (kertas + ting) dijana
// sendiri dengan Web Audio, dikuatkan sedikit dengan limiter untuk elak clipping.

export const INTRO_SOUND_KEY = "perpustakaan-trial-spm:v1:intro-sound";
export const INTRO_HOLD_MS = 2050;
export const INTRO_FADE_MS = 300;
export const INTRO_REDUCED_HOLD_MS = 1000;

let audioCtx = null;
let masterGain = null;
let compressor = null;
let noiseBuffer = null;
let soundScheduled = false;

function getSoundEnabled() {
  try {
    return window.localStorage.getItem(INTRO_SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

function storeSoundEnabled(enabled) {
  try {
    window.localStorage.setItem(INTRO_SOUND_KEY, enabled ? "on" : "off");
  } catch {
    // Abaikan jika storan tidak tersedia.
  }
}

function ensureAudio() {
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx || audioCtx.state === "closed") {
    try {
      audioCtx = new Ctor();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 1.35;
      compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 12;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.2;
      masterGain.connect(compressor);
      compressor.connect(audioCtx.destination);
      noiseBuffer = null;
    } catch {
      audioCtx = null;
      masterGain = null;
      compressor = null;
      return null;
    }
  }
  return audioCtx;
}

function getNoiseBuffer(audio) {
  if (noiseBuffer) return noiseBuffer;
  const length = Math.max(1, Math.floor(audio.sampleRate * 0.7));
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function playPaperBurst(audio, destination, when, duration, level, frequency) {
  const source = audio.createBufferSource();
  source.buffer = getNoiseBuffer(audio);
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 0.7;
  filter.frequency.setValueAtTime(frequency, when);
  filter.frequency.exponentialRampToValueAtTime(frequency * 1.9, when + duration);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(level, when + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(when);
  source.stop(when + duration + 0.03);
}

function playPaper(audio, destination, start) {
  const bursts = [
    [0, 0.16, 0.042, 1500],
    [0.21, 0.14, 0.032, 2100],
    [0.41, 0.17, 0.038, 1750],
    [0.62, 0.13, 0.024, 2400],
  ];
  for (const [offset, duration, level, frequency] of bursts) {
    playPaperBurst(audio, destination, start + offset, duration, level, frequency);
  }
}

function playTing(audio, destination, when) {
  const partials = [
    [880, 0.052, 0.9],
    [1318.5, 0.024, 0.62],
    [1760, 0.012, 0.42],
  ];
  for (const [frequency, level, decay] of partials) {
    const osc = audio.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency, when);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(level, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + decay);
    osc.connect(gain);
    gain.connect(destination);
    osc.start(when);
    osc.stop(when + decay + 0.05);
  }
}

function startIntroSound(isStillActive) {
  if (soundScheduled) return;
  const audio = ensureAudio();
  if (!audio || !masterGain) return;
  const begin = () => {
    if (soundScheduled || audio !== audioCtx || !isStillActive()) return;
    soundScheduled = true;
    const start = audio.currentTime + 0.04;
    playPaper(audio, masterGain, start);
    playTing(audio, masterGain, start + 0.72);
  };
  if (audio.state === "running") {
    begin();
    return;
  }
  // Autoplay mungkin disekat pelayar; jika gagal, animasi tetap diteruskan tanpa bunyi.
  try {
    const resumed = audio.resume();
    if (resumed && typeof resumed.then === "function") {
      resumed.then(begin).catch(() => {});
    }
  } catch {
    // Abaikan: tiada bunyi, animasi tetap berjalan.
  }
}

function stopAudio() {
  soundScheduled = false;
  const old = audioCtx;
  audioCtx = null;
  masterGain = null;
  compressor = null;
  noiseBuffer = null;
  if (!old) return;
  try {
    const closed = old.close();
    if (closed && typeof closed.catch === "function") closed.catch(() => {});
  } catch {
    // Abaikan konteks audio yang sudah tertutup.
  }
}

export function initIntro() {
  const root = document.getElementById("intro");
  if (!root) return;
  if (document.body) document.body.classList.add("intro-lock");

  const skipButton = document.getElementById("intro-skip");
  const soundButton = document.getElementById("intro-sound");
  const reduceQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  const reduceMotion = !!(reduceQuery && reduceQuery.matches);

  let soundEnabled = getSoundEnabled();
  let finished = false;
  let holdTimer = 0;
  let removeTimer = 0;

  const isActive = () => !finished && document.body.contains(root);

  function syncSoundButton() {
    if (!soundButton) return;
    const label = soundEnabled ? "Tutup bunyi intro" : "Buka bunyi intro";
    soundButton.setAttribute("aria-pressed", soundEnabled ? "true" : "false");
    soundButton.setAttribute("aria-label", label);
    soundButton.setAttribute("title", label);
  }

  function onKeydown(event) {
    if (event.key === "Escape") finishIntro();
  }

  function cleanup() {
    document.removeEventListener("keydown", onKeydown);
    root.remove();
    if (document.body) document.body.classList.remove("intro-lock");
  }

  function finishIntro() {
    if (finished) return;
    finished = true;
    window.clearTimeout(holdTimer);
    window.clearTimeout(removeTimer);
    document.removeEventListener("keydown", onKeydown);
    root.classList.add("is-leaving");
    stopAudio();
    if (reduceMotion) {
      cleanup();
      return;
    }
    removeTimer = window.setTimeout(cleanup, INTRO_FADE_MS);
  }

  if (skipButton) {
    skipButton.addEventListener("click", finishIntro);
  }

  if (soundButton) {
    soundButton.addEventListener("click", () => {
      soundEnabled = !soundEnabled;
      storeSoundEnabled(soundEnabled);
      syncSoundButton();
      if (soundEnabled) {
        stopAudio();
        startIntroSound(isActive);
      } else {
        stopAudio();
      }
    });
  }

  document.addEventListener("keydown", onKeydown);
  syncSoundButton();

  if (typeof root.focus === "function") {
    try {
      root.focus({ preventScroll: true });
    } catch {
      root.focus();
    }
  }

  if (soundEnabled) startIntroSound(isActive);
  holdTimer = window.setTimeout(
    finishIntro,
    reduceMotion ? INTRO_REDUCED_HOLD_MS : INTRO_HOLD_MS,
  );
}
