// Original procedural Web Audio SFX & calm pentatonic background music.
// OFF by default until the student explicitly toggles Sound or Music.
// Zero external audio files; emits visual captions for accessibility.

const PREFS_KEY = "aimers_v2_audio_prefs";
const DEFAULT_PREFS = {
  sfxEnabled: false,
  musicEnabled: false,
  sfxVolume: 0.45,
  musicVolume: 0.2,
};

export function createAudioEngine(onCaption = () => {}) {
  let ctx = null;
  let musicTimer = null;
  let prefs = { ...DEFAULT_PREFS };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    if (saved && typeof saved === "object") prefs = { ...DEFAULT_PREFS, ...saved };
  } catch { /* ignore private-mode storage errors */ }

  // Safe default: browsers block autoplay anyway; never auto-start music on load.
  let musicActive = false;

  const save = () => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
  };

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, vol, type = "sine", delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, Math.min(0.35, vol)), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  function play(kind) {
    const captions = {
      tap: null,
      correct: "Sound cue: Bright chime — correct!",
      tryAgain: "Sound cue: Gentle tone — try a hint.",
      hint: "Sound cue: Soft bell — hint revealed.",
      levelUp: "Sound cue: Celebration chord — level up!",
      nodeComplete: "Sound cue: Victory arpeggio — node complete!",
    };
    if (captions[kind]) onCaption(captions[kind]);
    if (!prefs.sfxEnabled) return;
    const v = prefs.sfxVolume * 0.4;
    if (kind === "tap") tone(520, 0.06, v * 0.45, "triangle");
    else if (kind === "hint") tone(660, 0.14, v * 0.6, "sine");
    else if (kind === "tryAgain") {
      tone(290, 0.16, v * 0.65, "triangle", 0);
      tone(245, 0.2, v * 0.5, "triangle", 0.12);
    } else if (kind === "correct") {
      tone(523.25, 0.14, v, "triangle", 0);
      tone(659.25, 0.22, v, "triangle", 0.09);
    } else if (kind === "levelUp" || kind === "nodeComplete") {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => tone(f, 0.28, v, "sine", idx * 0.09));
    }
  }

  const PAD_NOTES = [261.63, 293.66, 329.63, 392.0, 440.0];
  let noteIdx = 0;

  function startMusic() {
    if (musicTimer) return;
    musicActive = true;
    const playBar = () => {
      if (!musicActive || !prefs.musicEnabled) return;
      const root = PAD_NOTES[noteIdx % PAD_NOTES.length];
      noteIdx += 1;
      tone(root, 1.8, prefs.musicVolume * 0.16, "sine", 0);
      tone(root * 1.5, 1.6, prefs.musicVolume * 0.08, "sine", 0.15);
    };
    playBar();
    musicTimer = setInterval(playBar, 2400);
  }

  function stopMusic() {
    musicActive = false;
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }

  return {
    getPrefs: () => ({ ...prefs }),
    isMusicPlaying: () => musicActive && prefs.musicEnabled,
    toggleSfx() {
      prefs.sfxEnabled = !prefs.sfxEnabled;
      save();
      if (prefs.sfxEnabled) play("tap");
      onCaption(prefs.sfxEnabled ? "Sound effects turned ON." : "Sound effects muted.");
      return prefs.sfxEnabled;
    },
    toggleMusic() {
      prefs.musicEnabled = !prefs.musicEnabled;
      save();
      if (prefs.musicEnabled) { startMusic(); onCaption("Calm study music turned ON."); }
      else { stopMusic(); onCaption("Study music turned OFF."); }
      return prefs.musicEnabled;
    },
    setSfxVolume(val) {
      prefs.sfxVolume = Math.max(0, Math.min(1, Number(val)));
      save();
    },
    setMusicVolume(val) {
      prefs.musicVolume = Math.max(0, Math.min(1, Number(val)));
      save();
    },
    play,
    stopMusic,
  };
}
