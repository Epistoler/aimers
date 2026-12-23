import { icon } from "./icons.js";

const PREFS_KEY = "aimers_study_audio_prefs_v1";
const cues = {
  open: [64, 69],
  retry: [59, 57],
  hint: [62, 67],
  clear: [60, 64, 67, 72],
  finish: [60, 64, 67, 72, 76],
};
const cueLabels = {
  open: "Opened",
  retry: "Try again",
  hint: "Hint opened",
  clear: "Activity cleared",
  finish: "Lesson complete",
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return {
      musicEnabled: typeof p.musicEnabled === "boolean" ? p.musicEnabled : true,
      sfxEnabled: typeof p.sfxEnabled === "boolean" ? p.sfxEnabled : true,
      musicVolume: Number.isFinite(p.musicVolume) ? Math.min(1, Math.max(0, p.musicVolume)) : 0.22,
      sfxVolume: Number.isFinite(p.sfxVolume) ? Math.min(1, Math.max(0, p.sfxVolume)) : 0.04,
    };
  } catch {
    return null;
  }
}

const saved = loadPrefs();
let musicEnabled = saved ? saved.musicEnabled : true;
let sfxEnabled = saved ? saved.sfxEnabled : true;
let musicVolume = saved ? saved.musicVolume : 0.22;
let sfxVolume = saved ? saved.sfxVolume : 0.04;

let context;
let music;
let musicUnlocked = false;
let unlock;
let unavailable = false;
let fadeTimer;

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ musicEnabled, sfxEnabled, musicVolume, sfxVolume }));
  } catch { /* private mode */ }
}

export function audioSettingsMarkup() {
  const quiet = Boolean(quietActivity());
  return `<section class="sound-settings" aria-label="Sound settings">
    <h3>Sound &amp; ambience</h3>
    <div class="sound-row">
      <button type="button" data-study-music aria-pressed="${musicEnabled}">Ambient music</button>
      <label class="study-sr" for="audio-music-vol">Ambient music volume</label>
      <input id="audio-music-vol" data-music-vol type="range" min="0" max="100" value="${Math.round(musicVolume * 100)}">
    </div>
    <div class="sound-row">
      <button type="button" data-study-sfx aria-pressed="${sfxEnabled}">Quiet sound effects</button>
      <label class="study-sr" for="audio-sfx-vol">Sound effects volume</label>
      <input id="audio-sfx-vol" data-sfx-vol type="range" min="0" max="100" value="${Math.round(sfxVolume * 100)}">
    </div>
    <p class="sound-note" data-audio-status role="status">${unavailable ? "Audio is unavailable in this browser." : quiet && musicEnabled ? "Music fades during learning and practice." : ""}</p>
    <p class="sound-credit">“Meditation Impromptu 01” by <a href="https://www.incompetech.com/music/royalty-free/index.html?isrc=USUAN1100163" target="_blank" rel="noopener">Kevin MacLeod</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a></p>
  </section>`;
}

export function soundControls() {
  return `<details class="study-audio">
    <summary class="scene-icon" aria-label="Study sounds" title="Study sounds">${icon("volume-2")}</summary>
    <div class="study-audio-options" aria-label="Study sounds">
      <button type="button" data-study-music aria-pressed="${musicEnabled}">Ambient music</button>
      <button type="button" data-study-sfx aria-pressed="${sfxEnabled}">Sound effects</button>
      <small>“Meditation Impromptu 01” by <a href="https://www.incompetech.com/music/royalty-free/index.html?isrc=USUAN1100163" target="_blank" rel="noopener">Kevin MacLeod</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a></small>
      <small data-audio-status role="status"></small>
    </div>
  </details>`;
}

function quietActivity() {
  return document.querySelector(".lesson-reader, .guided-stage:not([hidden]), [data-quiet-study]");
}

function fadeMusicTo(target, durationMs = 600, pauseAtZero = false) {
  if (!music) return;
  clearInterval(fadeTimer);
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const start = music.volume;
  const clamped = Math.min(1, Math.max(0, target));
  if (reduced || durationMs <= 0 || Math.abs(clamped - start) < 0.01) {
    music.volume = clamped;
    if (pauseAtZero && clamped === 0) music.pause();
    return;
  }
  const steps = 12;
  let step = 0;
  fadeTimer = setInterval(() => {
    step += 1;
    const t = step / steps;
    music.volume = Math.min(1, Math.max(0, start + (clamped - start) * t));
    if (step >= steps) {
      clearInterval(fadeTimer);
      if (pauseAtZero && clamped === 0) music.pause();
    }
  }, Math.max(16, Math.round(durationMs / steps)));
}

export function syncStudyAudio() {
  const quiet = quietActivity();
  const shouldPause = !musicEnabled || quiet || document.hidden;
  if (shouldPause) fadeMusicTo(0, quiet ? 550 : 250, true);
  else startMusic();
  const message = unavailable
    ? "Audio is unavailable in this browser."
    : quiet && musicEnabled
    ? "Music fades during learning and practice."
    : "";
  document.querySelectorAll("[data-audio-status]").forEach((status) => {
    if (status.textContent !== message) status.textContent = message;
  });
  document.querySelectorAll("[data-study-music]").forEach((btn) => btn.setAttribute("aria-pressed", String(musicEnabled)));
  document.querySelectorAll("[data-study-sfx]").forEach((btn) => btn.setAttribute("aria-pressed", String(sfxEnabled)));
}

function unlockAudio() {
  if (context?.state === "running") return Promise.resolve(true);
  if (unlock) return unlock;
  try {
    context ??= new AudioContext();
    unlock = context.resume().then(() => {
      unavailable = false;
      syncStudyAudio();
      return context.state === "running";
    }).catch(() => {
      unavailable = true;
      syncStudyAudio();
      return false;
    }).finally(() => { unlock = undefined; });
    return unlock;
  } catch {
    unavailable = true;
    syncStudyAudio();
    return Promise.resolve(false);
  }
}

function note(destination, pitch, start, duration, volume, attack, wave = "sine") {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = wave;
  oscillator.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(Math.max(0.001, volume), start + attack);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(envelope).connect(destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
  oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
}

function startMusic() {
  if (!musicUnlocked || !musicEnabled) return;
  if (!music) {
    music = new Audio(new URL("../assets/meditation-impromptu-01.mp3", import.meta.url).href);
    music.loop = true;
    music.preload = "none";
    music.volume = 0;
  }
  if (music.paused) music.play().then(() => fadeMusicTo(musicVolume, 750, false)).catch(() => {});
  else fadeMusicTo(musicVolume, 450, false);
}

function showVisualCue(kind) {
  const label = cueLabels[kind];
  if (!label) return;
  const host = document.getElementById("toast");
  if (!host) return;
  const existing = host.querySelector(".aimers-cue-note");
  if (existing) existing.remove();
  const el = document.createElement("div");
  el.className = "aimers-cue-note";
  el.textContent = label;
  host.append(el);
  setTimeout(() => el.remove(), 1400);
}

function playCue(kind) {
  showVisualCue(kind);
  if (!sfxEnabled || context?.state !== "running" || document.hidden || sfxVolume <= 0) return;
  cues[kind]?.forEach((pitch, index) =>
    note(context.destination, pitch, context.currentTime + 0.02 + index * 0.085, 0.3, sfxVolume, 0.018, "triangle")
  );
}

export function studyCue(kind) {
  if (context?.state === "running") playCue(kind);
  else if (unlock) unlock.then((ready) => { if (ready) playCue(kind); else showVisualCue(kind); });
  else showVisualCue(kind);
}

export function mountStudyAudio(root) {
  const firstGesture = (event) => {
    if (event.type === "keydown" && !["Enter", " "].includes(event.key)) return;
    musicUnlocked = true;
    if (!event.target.closest("[data-study-music]")) syncStudyAudio();
    unlockAudio();
  };
  root.addEventListener("click", firstGesture, true);
  root.addEventListener("keydown", firstGesture, true);
  root.addEventListener("click", (event) => {
    if (event.target.closest("[data-study-music]")) {
      musicEnabled = !musicEnabled;
      savePrefs();
      syncStudyAudio();
    }
    if (event.target.closest("[data-study-sfx]")) {
      sfxEnabled = !sfxEnabled;
      savePrefs();
      syncStudyAudio();
    }
    for (const controls of root.querySelectorAll(".study-audio[open]")) {
      if (!controls.contains(event.target)) controls.open = false;
    }
    if (event.target.closest(".focus-path a,.subject-map a,.trail-feature,.welcome-signal")) studyCue("open");
  });
  root.addEventListener("input", (event) => {
    if (event.target.matches("[data-music-vol]")) {
      musicVolume = Math.min(1, Math.max(0, Number(event.target.value) / 100));
      savePrefs();
      if (musicEnabled && !quietActivity() && !document.hidden && music && !music.paused) {
        music.volume = musicVolume;
      }
    }
    if (event.target.matches("[data-sfx-vol]")) {
      sfxVolume = Math.min(1, Math.max(0, (Number(event.target.value) / 100) * 0.14));
      savePrefs();
    }
  });
  root.addEventListener("keydown", (event) => {
    const controls = event.target.closest(".study-audio");
    if (event.key === "Escape" && controls?.open) {
      controls.open = false;
      controls.querySelector("summary").focus();
    }
  });
  document.addEventListener("visibilitychange", syncStudyAudio);
}
