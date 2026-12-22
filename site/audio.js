/**
 * AIMERS Audio Engine — Web Audio API ambient soundtrack + tactile UI cues.
 *
 * Policy (updated handoff):
 * - Zero external audio files; synthesized purely in-browser via Web Audio API.
 * - Music & sound effects default ON after the first user tap/gesture.
 * - Smoothly fades music OUT during active lessons and practice, keeping effects ON.
 * - Respects manual toggles, separate volumes, visual captions, and prefers-reduced-motion.
 */

const STORAGE_KEY = "aimers_audio_prefs_v2";

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return {
      sfxOn: typeof p.sfxOn === "boolean" ? p.sfxOn : true,
      musicOn: typeof p.musicOn === "boolean" ? p.musicOn : true,
      sfxVolume: Number.isFinite(p.sfxVolume) ? Math.min(1, Math.max(0, p.sfxVolume)) : 0.45,
      musicVolume: Number.isFinite(p.musicVolume) ? Math.min(1, Math.max(0, p.musicVolume)) : 0.22,
    };
  } catch {
    return null;
  }
}

function savePrefs(prefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore storage errors */
  }
}

export class AimersAudio {
  constructor() {
    const saved = loadPrefs();
    this.sfxOn = saved ? saved.sfxOn : true;
    this.musicOn = saved ? saved.musicOn : true;
    this.sfxVolume = saved ? saved.sfxVolume : 0.45;
    this.musicVolume = saved ? saved.musicVolume : 0.22;
    this.unlocked = false;
    this.mode = "study"; // "study" (music audible) | "lesson" | "practice" (music faded out)
    this.ctx = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.musicNodes = [];
    this.musicStarted = false;
    this.reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.lastCaption = "";
    this.lastState = {
      unlocked: false,
      mode: this.mode,
      musicTargetGain: 0,
      sfxOn: this.sfxOn,
      musicOn: this.musicOn,
    };
    this._listeners = new Set();
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    const target = this._computeMusicTarget();
    this.lastState = {
      unlocked: this.unlocked,
      mode: this.mode,
      musicTargetGain: target,
      musicAudible: this.unlocked && this.musicOn && target > 0.001,
      sfxOn: this.sfxOn,
      musicOn: this.musicOn,
      sfxVolume: this.sfxVolume,
      musicVolume: this.musicVolume,
      lastCaption: this.lastCaption,
    };
    if (typeof window !== "undefined") {
      window.__AIMERS_AUDIO_STATE = this.lastState;
    }
    for (const fn of this._listeners) {
      try {
        fn(this.lastState);
      } catch {
        /* ignore listener errors */
      }
    }
  }

  _computeMusicTarget() {
    if (!this.musicOn) return 0;
    if (this.mode === "lesson" || this.mode === "practice") return 0;
    return this.musicVolume * 0.25;
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx && !this.ctx) {
        this.ctx = new AudioCtx();
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.setValueAtTime(0, this.ctx.currentTime);
        this.musicGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.setValueAtTime(this.sfxVolume, this.ctx.currentTime);
        this.sfxGain.connect(this.ctx.destination);
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this._startAmbientLoop();
      this._fadeMusicTo(this._computeMusicTarget(), 1.2);
    } catch {
      /* AudioContext unavailable in restricted environments */
    }
    this._emit();
  }

  _startAmbientLoop() {
    if (!this.ctx || !this.musicGain || this.musicStarted) return;
    this.musicStarted = true;
    // Soft harmonic drone (D3, A3, F#4 very low-passed) evocative of a quiet study room.
    const freqs = [146.83, 220.0, 293.66];
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(520, this.ctx.currentTime);
    filter.connect(this.musicGain);

    for (const [i, f] of freqs.entries()) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(f, this.ctx.currentTime);
      g.gain.setValueAtTime(i === 0 ? 0.5 : 0.2, this.ctx.currentTime);
      osc.connect(g);
      g.connect(filter);
      osc.start();
      this.musicNodes.push(osc);
    }
  }

  _fadeMusicTo(target, durationSec = 0.65) {
    if (!this.ctx || !this.musicGain) return;
    try {
      const now = this.ctx.currentTime;
      const param = this.musicGain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      const fade = this.reducedMotion ? 0.05 : durationSec;
      param.linearRampToValueAtTime(target, now + fade);
    } catch {
      /* ignore scheduling errors */
    }
  }

  setMode(mode) {
    const valid = mode === "lesson" || mode === "practice" ? mode : "study";
    if (this.mode === valid) return;
    this.mode = valid;
    this._fadeMusicTo(this._computeMusicTarget(), valid === "study" ? 0.9 : 0.6);
    this._emit();
  }

  toggleSfx() {
    this.unlock();
    this.sfxOn = !this.sfxOn;
    savePrefs(this._prefs());
    if (this.sfxOn) this.play("tap", "Sound effects on");
    this._emit();
  }

  toggleMusic() {
    this.unlock();
    this.musicOn = !this.musicOn;
    savePrefs(this._prefs());
    this._fadeMusicTo(this._computeMusicTarget(), 0.45);
    this._emit();
  }

  setSfxVolume(v) {
    this.sfxVolume = Math.min(1, Math.max(0, Number(v) || 0));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setValueAtTime(this.sfxVolume, this.ctx.currentTime);
    }
    savePrefs(this._prefs());
    this._emit();
  }

  setMusicVolume(v) {
    this.musicVolume = Math.min(1, Math.max(0, Number(v) || 0));
    this._fadeMusicTo(this._computeMusicTarget(), 0.25);
    savePrefs(this._prefs());
    this._emit();
  }

  _prefs() {
    return {
      sfxOn: this.sfxOn,
      musicOn: this.musicOn,
      sfxVolume: this.sfxVolume,
      musicVolume: this.musicVolume,
    };
  }

  play(cue = "tap", caption = "") {
    if (caption) this.lastCaption = caption;
    if (!this.sfxOn || !this.unlocked || !this.ctx || !this.sfxGain) {
      this._emit();
      return;
    }
    try {
      const now = this.ctx.currentTime;
      const presets = {
        tap: [420, 520, 0.045, "sine", 0.08],
        met: [523.25, 659.25, 0.14, "triangle", 0.14],
        retry: [260, 210, 0.12, "sine", 0.1],
        hint: [392, 493.88, 0.09, "sine", 0.09],
        complete: [523.25, 783.99, 0.26, "triangle", 0.16],
      };
      const [f0, f1, dur, type, amp] = presets[cue] || presets.tap;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), now + dur);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      /* ignore audio cue errors */
    }
    this._emit();
  }
}

export const audio = new AimersAudio();
