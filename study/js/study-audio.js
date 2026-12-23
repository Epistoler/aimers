import { icon } from "./icons.js";
import { isSfxEnabled, setSfxEnabled, playSfx, unlockSfx, onSfxChange } from "./aimers-sfx.js";

let musicEnabled = true;
const cues = {
  open:[64,69],
  retry:[59,57],
  clear:[60,64,67,72],
  finish:[60,64,67,72,76],
};
let context;
let music;
let musicUnlocked = false;
let unlock;
let unavailable = false;

export function soundControls() {
  const sfxOn = isSfxEnabled();
  return `<details class="study-audio">
    <summary class="scene-icon" aria-label="Study sounds" title="Study sounds">${icon(sfxOn ? "volume-2" : "volume-x")}</summary>
    <div class="study-audio-options" aria-label="Study sounds">
      <button type="button" data-study-sfx aria-pressed="${sfxOn}">${sfxOn ? "Sound effects: On" : "Sound effects: Off"}</button>
      <button type="button" data-study-music aria-pressed="${musicEnabled}">Ambient music</button>
      <small>“Meditation Impromptu 01” by <a href="https://www.incompetech.com/music/royalty-free/index.html?isrc=USUAN1100163" target="_blank" rel="noopener">Kevin MacLeod</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a></small>
      <small data-audio-status role="status"></small>
    </div>
  </details>`;
}

function quietActivity() {
  return document.querySelector(".lesson-reader, .guided-stage:not([hidden]), [data-quiet-study]");
}

export function syncStudyAudio() {
  const quiet = quietActivity();
  if (!musicEnabled || quiet || document.hidden) stopMusic();
  else startMusic();
  const message = unavailable ? "Audio is unavailable in this browser." :
    quiet && musicEnabled ? "Music pauses during this activity." : "";
  document.querySelectorAll("[data-audio-status]").forEach(status => {
    if (status.textContent !== message) status.textContent = message;
  });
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
  envelope.gain.linearRampToValueAtTime(volume, start + attack);
  envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
  oscillator.connect(envelope).connect(destination);
  oscillator.start(start);
  oscillator.stop(start + duration + .02);
  oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
}

function startMusic() {
  if (!musicUnlocked) return;
  if (!music) {
    music = new Audio(new URL("../assets/meditation-impromptu-01.mp3", import.meta.url).href);
    music.loop = true;
    music.volume = .22;
  }
  if (music.paused) music.play().catch(() => {});
}

function stopMusic() {
  music?.pause();
}

function playCue(kind) {
  if (document.hidden || !isSfxEnabled()) return;
  const map = { open: "select", retry: "wrong", clear: "correct", finish: "fanfare", tap: "tap", xp: "xp", combo: "combo", step_clear: "step_clear" };
  playSfx(map[kind] || kind);
}

export function studyCue(kind) {
  unlockSfx();
  playCue(kind);
}

export function mountStudyAudio(root) {
  const firstGesture = event => {
    if (event.type === "keydown" && !["Enter", " "].includes(event.key)) return;
    musicUnlocked = true;
    if (!event.target.closest("[data-study-music]")) syncStudyAudio();
    unlockAudio();
  };
  root.addEventListener("click", firstGesture, true);
  root.addEventListener("keydown", firstGesture, true);
  const syncSfxButtons = (on) => {
    root.querySelectorAll("[data-study-sfx]").forEach(control => {
      control.setAttribute("aria-pressed", String(on));
      control.textContent = on ? "Sound effects: On" : "Sound effects: Off";
    });
    root.querySelectorAll(".study-audio > summary").forEach(sum => {
      sum.innerHTML = icon(on ? "volume-2" : "volume-x");
    });
  };
  onSfxChange(syncSfxButtons);
  root.addEventListener("click", event => {
    if (event.target.closest("[data-study-sfx]")) {
      setSfxEnabled(!isSfxEnabled());
      return;
    }
    if (event.target.closest("[data-study-music]")) {
      musicEnabled = !musicEnabled;
      root.querySelectorAll("[data-study-music]").forEach(control =>
        control.setAttribute("aria-pressed", String(musicEnabled)));
      syncStudyAudio();
    }
    for (const controls of root.querySelectorAll(".study-audio[open]")) {
      if (!controls.contains(event.target)) controls.open = false;
    }
    if (event.target.closest(".focus-path a,.subject-map a,.trail-feature,.reference-enter")) studyCue("open");
  });
  root.addEventListener("keydown", event => {
    const controls = event.target.closest(".study-audio");
    if (event.key === "Escape" && controls?.open) {
      controls.open = false;
      controls.querySelector("summary").focus();
    }
  });
  document.addEventListener("visibilitychange", syncStudyAudio);
}
