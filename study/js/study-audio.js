import { icon } from "./icons.js";

const sound = {music:false, effects:false};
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
let request = 0;

export function soundControls() {
  return `<details class="study-audio">
    <summary class="scene-icon" aria-label="Study sounds" title="Study sounds">${icon("volume-2")}</summary>
    <div class="study-audio-options" aria-label="Study sounds">
      <button type="button" data-study-sound="music" aria-pressed="${sound.music}">Slow music</button>
      <button type="button" data-study-sound="effects" aria-pressed="${sound.effects}">Sound effects</button>
      <small data-audio-status role="status"></small>
    </div>
  </details>`;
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
  if (musicBus || !sound.music || document.hidden || context?.state !== "running") return;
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

export function studyCue(kind) {
  if (!sound.effects || context?.state !== "running" || document.hidden) return;
  cues[kind]?.forEach((pitch, index) =>
    note(context.destination, pitch, context.currentTime + .03 + index * .09, .34, .055, .02, "triangle"));
}

export function mountStudyAudio(root) {
  root.addEventListener("click", async event => {
    const button = event.target.closest("[data-study-sound]");
    if (!button) {
      for (const controls of root.querySelectorAll(".study-audio[open]")) {
        if (!controls.contains(event.target)) controls.open = false;
      }
      if (event.target.closest(".focus-path a,.subject-map a,.trail-feature,.welcome-signal")) studyCue("open");
      return;
    }
    const channel = button.dataset.studySound;
    const turnOn = !sound[channel];
    const token = ++request;
    const status = button.parentElement.querySelector("[data-audio-status]");
    status.textContent = "";
    if (turnOn) {
      try {
        context ??= new AudioContext();
        await context.resume();
        if (token !== request) return;
      } catch {
        if (token === request) status.textContent = "Audio is unavailable in this browser.";
        return;
      }
    }
    sound[channel] = turnOn;
    root.querySelectorAll(`[data-study-sound="${channel}"]`).forEach(control =>
      control.setAttribute("aria-pressed", String(turnOn)));
    if (channel === "music") turnOn ? startMusic() : stopMusic();
    if (channel === "effects" && turnOn) studyCue("open");
  });
  root.addEventListener("keydown", event => {
    const controls = event.target.closest(".study-audio");
    if (event.key === "Escape" && controls?.open) {
      controls.open = false;
      controls.querySelector("summary").focus();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopMusic();
    else startMusic();
  });
}
