// Layered Web Audio game-style sound effects engine for AIMERS.
// Zero external MP3 dependencies, works offline on phones, persists mute preference.
// AI-generated lessons may only reference IDs listed in ALLOWED_SFX (never URLs or code).

export const ALLOWED_SFX = Object.freeze([
  "tap",
  "select",
  "toggle",
  "correct",
  "wrong",
  "combo",
  "xp",
  "step_clear",
  "fanfare",
  "whoosh",
  "footstep",
  "water_splash",
  "chem_pop",
  "paper_flip",
]);

const STORAGE_KEY = "aimers_sfx_enabled";
let ctx = null;
let noiseBuf = null;
let listeners = new Set();

function readEnabled() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "0" || raw === "false") return false;
  } catch { /* private mode */ }
  return true;
}

let enabled = readEnabled();

export function isSfxEnabled() {
  return enabled;
}

export function setSfxEnabled(next) {
  enabled = Boolean(next);
  try { localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0"); } catch { /* private mode */ }
  listeners.forEach((fn) => { try { fn(enabled); } catch { /* ignore */ } });
  if (enabled) playSfx("toggle");
  return enabled;
}

export function toggleSfx() {
  return setSfxEnabled(!enabled);
}

export function onSfxChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function getCtx() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    try { ctx = new AC(); } catch { return null; }
  }
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function getNoiseBuffer(c) {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  const len = Math.floor(c.sampleRate * 0.45);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

function midiToHz(midi) {
  return 440 * (2 ** ((midi - 69) / 12));
}

function tone(c, { freq, endFreq = null, type = "triangle", start = 0, dur = 0.16, vol = 0.12, attack = 0.008 }) {
  const t = c.currentTime + start;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(40, freq), t);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
  }
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vol, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.03);
  osc.onended = () => { osc.disconnect(); gain.disconnect(); };
}

function noiseBurst(c, { start = 0, dur = 0.12, vol = 0.06, filter = "bandpass", freq = 1400, endFreq = null, q = 1.2 }) {
  const t = c.currentTime + start;
  const src = c.createBufferSource();
  src.buffer = getNoiseBuffer(c);
  const flt = c.createBiquadFilter();
  flt.type = filter;
  flt.Q.setValueAtTime(q, t);
  flt.frequency.setValueAtTime(Math.max(80, freq), t);
  if (endFreq !== null) {
    flt.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), t + dur);
  }
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.015, dur * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(flt).connect(gain).connect(c.destination);
  src.start(t);
  src.stop(t + dur + 0.03);
  src.onended = () => { src.disconnect(); flt.disconnect(); gain.disconnect(); };
}

// Plays one rich synthesized game SFX. `combo` (1..6) gently lifts pitch for joyful momentum!
export function playSfx(id, opts = {}) {
  if (!enabled || (typeof document !== "undefined" && document.hidden)) return false;
  if (!ALLOWED_SFX.includes(id)) return false;
  const c = getCtx();
  if (!c) return false;
  const comboBoost = Math.min(5, Math.max(0, (Number(opts.combo) || 1) - 1));
  const v = Math.min(1, Math.max(0.15, Number(opts.volume) || 1));

  try {
    switch (id) {
      case "tap":
        tone(c, { freq: 520 + comboBoost * 24, endFreq: 760 + comboBoost * 30, type: "sine", dur: 0.075, vol: 0.11 * v, attack: 0.004 });
        tone(c, { freq: 1040, type: "triangle", dur: 0.04, vol: 0.03 * v, attack: 0.003 });
        break;
      case "select":
        tone(c, { freq: 620, endFreq: 740, type: "triangle", dur: 0.065, vol: 0.09 * v, attack: 0.004 });
        break;
      case "toggle":
        tone(c, { freq: 440, endFreq: 660, type: "sine", dur: 0.06, vol: 0.08 * v, attack: 0.004 });
        noiseBurst(c, { dur: 0.03, vol: 0.025 * v, freq: 2800, q: 2 });
        break;
      case "correct": {
        // Bright Duolingo-style two-note woody marimba bell, climbing pitch on combos!
        const root = 67 + comboBoost; // G4 -> C5
        tone(c, { freq: midiToHz(root), type: "triangle", start: 0, dur: 0.18, vol: 0.16 * v, attack: 0.005 });
        tone(c, { freq: midiToHz(root + 12), type: "sine", start: 0, dur: 0.14, vol: 0.07 * v, attack: 0.005 });
        tone(c, { freq: midiToHz(root + 4), type: "triangle", start: 0.085, dur: 0.28, vol: 0.18 * v, attack: 0.005 });
        tone(c, { freq: midiToHz(root + 16), type: "sine", start: 0.085, dur: 0.24, vol: 0.08 * v, attack: 0.005 });
        break;
      }
      case "wrong":
        // Warm playful double wood-boop (never harsh or alarming).
        tone(c, { freq: 245, endFreq: 196, type: "sawtooth", start: 0, dur: 0.14, vol: 0.055 * v, attack: 0.006 });
        tone(c, { freq: 245, endFreq: 196, type: "triangle", start: 0, dur: 0.15, vol: 0.11 * v, attack: 0.006 });
        tone(c, { freq: 205, endFreq: 152, type: "triangle", start: 0.11, dur: 0.22, vol: 0.12 * v, attack: 0.006 });
        break;
      case "combo": {
        const notes = [72, 76, 79, 84].map((n) => n + Math.min(3, comboBoost));
        notes.forEach((n, i) => {
          tone(c, { freq: midiToHz(n), type: "triangle", start: i * 0.055, dur: 0.26, vol: 0.12 * v, attack: 0.004 });
          tone(c, { freq: midiToHz(n + 12), type: "sine", start: i * 0.055, dur: 0.18, vol: 0.045 * v, attack: 0.004 });
        });
        break;
      }
      case "xp":
        tone(c, { freq: midiToHz(79 + comboBoost), type: "sine", start: 0, dur: 0.09, vol: 0.11 * v, attack: 0.003 });
        tone(c, { freq: midiToHz(86 + comboBoost), type: "sine", start: 0.055, dur: 0.2, vol: 0.12 * v, attack: 0.004 });
        break;
      case "step_clear": {
        [64, 67, 72, 76].forEach((n, i) => {
          tone(c, { freq: midiToHz(n), type: "triangle", start: i * 0.065, dur: 0.28, vol: 0.13 * v, attack: 0.005 });
          tone(c, { freq: midiToHz(n + 12), type: "sine", start: i * 0.065, dur: 0.2, vol: 0.05 * v, attack: 0.005 });
        });
        break;
      }
      case "fanfare": {
        // Joyful game-clear chord fanfare!
        [60, 64, 67, 72].forEach((n, i) => {
          tone(c, { freq: midiToHz(n), type: "triangle", start: i * 0.075, dur: 0.42, vol: 0.13 * v, attack: 0.008 });
        });
        [72, 76, 79, 84].forEach((n) => {
          tone(c, { freq: midiToHz(n), type: "triangle", start: 0.34, dur: 0.72, vol: 0.085 * v, attack: 0.01 });
          tone(c, { freq: midiToHz(n), type: "sine", start: 0.34, dur: 0.65, vol: 0.045 * v, attack: 0.01 });
        });
        noiseBurst(c, { start: 0.32, dur: 0.18, vol: 0.028 * v, filter: "highpass", freq: 5200, q: 0.8 });
        break;
      }
      case "whoosh":
        noiseBurst(c, { start: 0, dur: 0.22, vol: 0.065 * v, filter: "bandpass", freq: 420, endFreq: 1900, q: 0.9 });
        tone(c, { freq: 220, endFreq: 420, type: "sine", start: 0, dur: 0.18, vol: 0.03 * v, attack: 0.02 });
        break;
      case "footstep":
        noiseBurst(c, { start: 0, dur: 0.06, vol: 0.06 * v, filter: "lowpass", freq: 420, q: 1.0 });
        tone(c, { freq: 120, endFreq: 68, type: "sine", start: 0, dur: 0.055, vol: 0.08 * v, attack: 0.004 });
        break;
      case "water_splash":
        noiseBurst(c, { start: 0, dur: 0.24, vol: 0.065 * v, filter: "bandpass", freq: 950, endFreq: 2600, q: 1.8 });
        tone(c, { freq: 520, endFreq: 1180, type: "sine", start: 0.03, dur: 0.09, vol: 0.06 * v, attack: 0.004 });
        tone(c, { freq: 740, endFreq: 1420, type: "sine", start: 0.11, dur: 0.08, vol: 0.05 * v, attack: 0.004 });
        break;
      case "chem_pop":
        tone(c, { freq: 340, endFreq: 980, type: "sine", start: 0, dur: 0.08, vol: 0.12 * v, attack: 0.003 });
        tone(c, { freq: 880, endFreq: 1320, type: "triangle", start: 0.05, dur: 0.075, vol: 0.065 * v, attack: 0.003 });
        noiseBurst(c, { start: 0.01, dur: 0.035, vol: 0.03 * v, filter: "highpass", freq: 3800, q: 1.2 });
        break;
      case "paper_flip":
        noiseBurst(c, { start: 0, dur: 0.11, vol: 0.055 * v, filter: "bandpass", freq: 1800, endFreq: 3600, q: 0.8 });
        break;
      default:
        return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function unlockSfx() {
  getCtx();
}

export const AimersSfx = Object.freeze({
  ALLOWED_SFX,
  play: playSfx,
  isEnabled: isSfxEnabled,
  setEnabled: setSfxEnabled,
  toggle: toggleSfx,
  onChange: onSfxChange,
  unlock: unlockSfx,
});

if (typeof globalThis !== "undefined") globalThis.AimersSfx = AimersSfx;
