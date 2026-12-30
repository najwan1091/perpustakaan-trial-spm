// Intro pembukaan sekali setiap app dibuka: buku terbuka -> kertas berterbangan,
// cahaya keemasan -> logo -> "Pustaka SPM · Batch 10".

export const INTRO_SOUND_KEY = "perpustakaan-trial-spm:v1:intro-sound";
export const INTRO_SKIP_KEY = "perpustakaan-trial-spm:v1:intro-skip";
export const INTRO_ANIM_KEY = "perpustakaan-trial-spm:v1:intro-anim";
export const INTRO_HOLD_MS = 4700;
export const INTRO_FADE_MS = 300;
export const INTRO_REDUCED_HOLD_MS = 1500;

let audioCtx = null;
let masterGain = null;
let compressor = null;
let noiseBuffer = null;
let soundScheduled = false;
let audioReady = false;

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

function getIntroSkip() {
  try {
    return window.localStorage.getItem(INTRO_SKIP_KEY) === "skip";
  } catch {
    return false;
  }
}

function storeIntroSkip(skip) {
  try {
    window.localStorage.setItem(INTRO_SKIP_KEY, skip ? "skip" : "show");
  } catch {
    // Abaikan jika storan tidak tersedia.
  }
}

function getIntroAnimEnabled() {
  try {
    const value = window.localStorage.getItem(INTRO_ANIM_KEY);
    return value === null ? true : value === "on";
  } catch {
    return true;
  }
}

function storeIntroAnim(enabled) {
  try {
    window.localStorage.setItem(INTRO_ANIM_KEY, enabled ? "on" : "off");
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
      masterGain.gain.value = 0.9;
      compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 20;
      compressor.ratio.value = 8;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.25;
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

function scheduleNoiseBurst(audio, destination, when, duration, level, fromFrequency, toFrequency) {
  const source = audio.createBufferSource();
  source.buffer = getNoiseBuffer(audio);
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 0.9;
  filter.frequency.setValueAtTime(fromFrequency, when);
  filter.frequency.exponentialRampToValueAtTime(Math.max(fromFrequency * 1.5, toFrequency), when + duration);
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

function playPaperBurst(audio, destination, when, duration, level, frequency) {
  scheduleNoiseBurst(audio, destination, when, duration, level, frequency, frequency * 1.9);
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

function playWhoosh(audio, destination, start) {
  const bursts = [
    [0, 0.32, 0.05, 900, 2600],
    [0.9, 0.36, 0.055, 1100, 2800],
    [1.8, 0.4, 0.06, 1300, 3000],
  ];
  for (const [offset, duration, level, from, to] of bursts) {
    scheduleNoiseBurst(audio, destination, start + offset, duration, level, from, to);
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

function playMusic(audio, destination, start) {
  const notes = [523.25, 659.25, 783.99];
  for (let i = 0; i < notes.length; i += 1) {
    const osc = audio.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(notes[i], start);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.045 / (i + 1), start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.4);
    osc.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(start + 1.45);
  }
  const top = audio.createOscillator();
  top.type = "sine";
  top.frequency.setValueAtTime(1046.5, start);
  const topGain = audio.createGain();
  topGain.gain.setValueAtTime(0.0001, start);
  topGain.gain.exponentialRampToValueAtTime(0.03, start + 0.02);
  topGain.gain.exponentialRampToValueAtTime(0.0001, start + 1.4);
  top.connect(topGain);
  topGain.connect(destination);
  top.start(start);
  top.stop(start + 1.45);
}

function startIntroSound(isStillActive) {
  if (soundScheduled) return;
  const audio = ensureAudio();
  if (!audio || !masterGain || !compressor) return;
  const begin = () => {
    if (soundScheduled || audio !== audioCtx || !isActive()) return;
    soundScheduled = true;
    audioReady = true;
    const start = audio.currentTime + 0.04;
    playPaper(audio, masterGain, start);
    playTing(audio, masterGain, start + 0.72);
    playWhoosh(audio, masterGain, start + 1.0);
    playMusic(audio, masterGain, start + 1.5);
  };
  if (audio.state === "running") {
    begin();
    return;
  }
  try {
    const resumed = audio.resume();
    if (resumed && typeof resumed.then === "function") {
      resumed.then(begin).catch(() => {});
    }
  } catch {
    // Abaikan: animasi tetap berjalan.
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

  // Jika pengguna memilih "Jangan tunjuk animasi lagi", jangan tampilkan intro.
  if (getIntroSkip()) {
    root.remove();
    return;
  }

  if (document.body) document.body.classList.add("intro-lock");

  const skipButton = document.getElementById("intro-skip");
  const soundButton = document.getElementById("intro-sound");
  const skipCheck = document.getElementById("intro-skip-check");
  const animCheck = document.getElementById("intro-anim-check");
  const audioStartButton = document.getElementById("intro-audio-start");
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

  function syncAudioStartButton() {
    if (!audioStartButton) return;
    audioStartButton.hidden = audioReady;
  }

  function syncAnimCheck() {
    if (animCheck) animCheck.checked = getIntroAnimEnabled();
    root.classList.toggle("intro-no-anim", !getIntroAnimEnabled());
  }

  function onSkipCheckChange() {
    if (!skipCheck) return;
    const skip = skipCheck.checked;
    storeIntroSkip(skip);
    if (skip) {
      finished = true;
      window.clearTimeout(holdTimer);
      window.clearTimeout(removeTimer);
      if (root.parentNode) root.parentNode.removeChild(root);
      if (document.body) document.body.classList.remove("intro-lock");
      return;
    }
  }

  function onAnimCheckChange() {
    if (!animCheck) return;
    const enabled = animCheck.checked;
    storeIntroAnim(enabled);
    root.classList.toggle("intro-no-anim", !enabled);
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

  if (skipCheck) {
    skipCheck.addEventListener("change", onSkipCheckChange);
  }

  if (animCheck) {
    animCheck.addEventListener("change", onAnimCheckChange);
  }

  if (audioStartButton) {
    audioStartButton.addEventListener("click", () => {
      startIntroSound(isActive);
      syncAudioStartButton();
    });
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
  syncAudioStartButton();
  syncAnimCheck();

  if (typeof root.focus === "function") {
    try {
      root.focus({ preventScroll: true });
    } catch {
      root.focus();
    }
  }

  if (soundEnabled) startIntroSound(isActive);
  syncAudioStartButton();
  holdTimer = window.setTimeout(
    finishIntro,
    reduceMotion ? INTRO_REDUCED_HOLD_MS : INTRO_HOLD_MS,
  );
}
