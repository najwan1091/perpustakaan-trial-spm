// Intro pembukaan sekali setiap app dibuka: buku terbuka -> kertas berterbangan ->
// bercantum jadi logo -> "Pustaka SPM · Batch 10". Bunyi dijana sendiri dengan Web Audio.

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
      masterGain.gain.value = 1.8;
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
  const length = Math.max(1, Math.floor(audio.sampleRate * 0.35));
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function playPaper(audio, destination, when) {
  const source = audio.createBufferSource();
  source.buffer = getNoiseBuffer(audio);
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 2400;
  filter.Q.value = 0.7;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(0.028, when + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.34);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(when);
  source.stop(when + 0.36);
}

function playTing(audio, destination, when) {
  const partials = [
    [1318.5, 0.038, 0.55],
    [1760, 0.016, 0.38],
    [2637, 0.008, 0.24],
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
    gain.gain.exponentialRampToValueAtTime(0.03 / (i + 1), start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);
    osc.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(start + 0.75);
  }
  const top = audio.createOscillator();
  top.type = "sine";
  top.frequency.setValueAtTime(1046.5, start);
  const topGain = audio.createGain();
  topGain.gain.setValueAtTime(0.0001, start);
  topGain.gain.exponentialRampToValueAtTime(0.02, start + 0.02);
  topGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);
  top.connect(topGain);
  topGain.connect(destination);
  top.start(start);
  top.stop(start + 0.75);
}

// "Nyot": suku kata bersuara disintesis dengan forman — "ny" sengau,
// vokal "o" bulat, dan "t" penutup pendek. Kunci bunyinya ialah peralihan
// forman (bukan sekadar beep), jadi ia kedengaran seperti "nyot".
function playNyot(audio, destination, when, pitch) {
  const duration = 0.17;
  const end = when + duration;

  const osc = audio.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(190 * pitch, when);
  osc.frequency.exponentialRampToValueAtTime(150 * pitch, end);

  const amp = audio.createGain();
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(0.3, when + 0.025);
  amp.gain.setValueAtTime(0.3, when + 0.11);
  amp.gain.exponentialRampToValueAtTime(0.0001, end);

  const formants = [
    { from: 300, to: 520, q: 5, gain: 1 },
    { from: 1250, to: 900, q: 7, gain: 0.55 },
    { from: 2500, to: 2400, q: 10, gain: 0.22 },
  ];
  for (const f of formants) {
    const band = audio.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = f.q;
    band.frequency.setValueAtTime(f.from * pitch, when);
    band.frequency.linearRampToValueAtTime(f.to * pitch, when + 0.09);
    const g = audio.createGain();
    g.gain.value = f.gain;
    osc.connect(band);
    band.connect(g);
    g.connect(amp);
  }
  amp.connect(destination);
  osc.start(when);
  osc.stop(end + 0.02);

  // Letupan "t" pendek, lembut.
  const noise = audio.createBufferSource();
  noise.buffer = getNoiseBuffer(audio);
  const hp = audio.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 2200;
  const ng = audio.createGain();
  ng.gain.setValueAtTime(0.0001, end - 0.03);
  ng.gain.exponentialRampToValueAtTime(0.09, end - 0.012);
  ng.gain.exponentialRampToValueAtTime(0.0001, end + 0.02);
  noise.connect(hp);
  hp.connect(ng);
  ng.connect(destination);
  noise.start(end - 0.03);
  noise.stop(end + 0.03);
}

function startIntroSound(isStillActive) {
  if (soundScheduled) return;
  const audio = ensureAudio();
  if (!audio || !masterGain) return;
  const begin = () => {
    if (soundScheduled || audio !== audioCtx || !isStillActive()) return;
    soundScheduled = true;
    const start = audio.currentTime + 0.04;
    // "Nyot...nyot..." deras: dua kelompok dua suku kata.
    const beats = [0, 0.19, 0.47, 0.66];
    for (let i = 0; i < beats.length; i += 1) {
      playNyot(audio, masterGain, start + beats[i], i % 2 === 0 ? 1 : 1.12);
    }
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
