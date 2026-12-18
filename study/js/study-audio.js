import { icon } from "./icons.js";

let musicEnabled = true;
// An original four-bar study loop, synthesized locally at 60 beats per minute.
const bars = [
  {pad:[48,55,59], bells:[67,71,74]},
  {pad:[45,52,55], bells:[64,67,71]},
  {pad:[41,48,52], bells:[65,69,72]},
  {pad:[43,50,57], bells:[62,69,67]},
];
const cues = {
  open:[64,69],
  retry:[59,57],
  clear:[60,64,67,72],
  finish:[60,64,67,72,76],
};
let context;
let musicBus;
let timer;
let unlock;
let unavailable = false;

export function soundControls() {
  return `<details class="study-audio">
    <summary class="scene-icon" aria-label="Study sounds" title="Study sounds">${icon("volume-2")}</summary>
    <div class="study-audio-options" aria-label="Study sounds">
      <button type="button" data-study-music aria-pressed="${musicEnabled}">Slow music</button>
      <small>Sound effects are on</small>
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
  if (musicBus || context?.state !== "running") return;
  const bus = context.createGain();
  bus.connect(context.destination);
  musicBus = bus;
  let next = context.currentTime + .06;
  let bar = 0;
  const schedule = () => {
    if (context.state !== "running") return;
    next = Math.max(next, context.currentTime + .05);
    if (next - context.currentTime > 1) return;
    const {pad, bells} = bars[bar];
    pad.forEach(pitch => note(bus, pitch, next, 4.1, .018, .72));
    bells.forEach((pitch, index) => note(bus, pitch, next + .25 + index * 1.16, 1.75, .024, .035, "triangle"));
    next += 4;
    bar = (bar + 1) % bars.length;
  };
  schedule();
  timer = setInterval(schedule, 300);
}

function stopMusic() {
  if (!musicBus) return;
  clearInterval(timer);
  const bus = musicBus;
  musicBus = null;
  bus.gain.setTargetAtTime(0, context.currentTime, .045);
  setTimeout(() => bus.disconnect(), 250);
}

function playCue(kind) {
  if (context?.state !== "running" || document.hidden) return;
  cues[kind]?.forEach((pitch, index) =>
    note(context.destination, pitch, context.currentTime + .03 + index * .09, .34, .055, .02, "triangle"));
}

export function studyCue(kind) {
  if (context?.state === "running") playCue(kind);
  else if (unlock) unlock.then(ready => { if (ready) playCue(kind); });
}

export function mountStudyAudio(root) {
  const firstGesture = event => {
    if (event.type === "keydown" && !["Enter", " "].includes(event.key)) return;
    unlockAudio();
  };
  root.addEventListener("click", firstGesture, true);
  root.addEventListener("keydown", firstGesture, true);
  root.addEventListener("click", event => {
    if (event.target.closest("[data-study-music]")) {
      musicEnabled = !musicEnabled;
      root.querySelectorAll("[data-study-music]").forEach(control =>
        control.setAttribute("aria-pressed", String(musicEnabled)));
      syncStudyAudio();
    }
    for (const controls of root.querySelectorAll(".study-audio[open]")) {
      if (!controls.contains(event.target)) controls.open = false;
    }
    if (event.target.closest(".focus-path a,.subject-map a,.trail-feature,.welcome-signal")) studyCue("open");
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
