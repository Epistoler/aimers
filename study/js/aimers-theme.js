// AIMERS Shared Abstract Motion Graphics Theme (derived from office3d.html).
// Permanent visual default for newly generated 2D & 3D lessons.
// AIMERS owns palette, lighting, depth, glow, and motion presets;
// generators pick semantic roles or subject defaults — never raw arbitrary colors or effects
// unless an explicit teaching `styleReason` is approved.

export const THEME_ID = "abstract-motion-v1";

export const AIMERS_PALETTE = Object.freeze({
  ink: "#07090d",
  inkHex: 0x07090d,
  inkSurface: "#0d121a",
  inkSurfaceHex: 0x0d121a,
  paper: "#f3ead8",
  paperHex: 0xf3ead8,
  mute: "#c9c0ad",
  muteHex: 0xc9c0ad,
  chrome: "#d8cfbb",
  chromeHex: 0xd8cfbb,
  // Three core office3d.html semantic roles + approved subject accents
  hero: "#f2b35e",       // Direction / hero / emphasis (amber)
  heroHex: 0xf2b35e,
  active: "#4fd1c5",     // Build / interactive / constructive (teal)
  activeHex: 0x4fd1c5,
  alert: "#f07d6a",      // Review / contrast / error (coral)
  alertHex: 0xf07d6a,
  sage: "#8fd49b",       // Geography / natural growth
  sageHex: 0x8fd49b,
  sky: "#7ec4f2",        // History / coastal sky
  skyHex: 0x7ec4f2,
  violet: "#b7a0f6",     // Conceptual abstraction
  violetHex: 0xb7a0f6,
});

export const SUBJECT_ACCENT = Object.freeze({
  science: "teal",
  chemistry: "teal",
  physics: "teal",
  biology: "sage",
  mathematics: "amber",
  maths: "amber",
  history: "sky",
  geography: "sage",
  civics: "sky",
  english: "violet",
});

export const ACCENT_TOKENS = Object.freeze({
  teal:   Object.freeze({ name: "teal",   hex: "#4fd1c5", num: 0x4fd1c5, bgTint: "#0b1819", bgTintNum: 0x0b1819, rim: "#b7f7f0", soft: "#1e4442" }),
  amber:  Object.freeze({ name: "amber",  hex: "#f2b35e", num: 0xf2b35e, bgTint: "#18120a", bgTintNum: 0x18120a, rim: "#ffe1b3", soft: "#533d1d" }),
  sky:    Object.freeze({ name: "sky",    hex: "#7ec4f2", num: 0x7ec4f2, bgTint: "#0a131c", bgTintNum: 0x0a131c, rim: "#c4e7ff", soft: "#23435c" }),
  sage:   Object.freeze({ name: "sage",   hex: "#8fd49b", num: 0x8fd49b, bgTint: "#0c1710", bgTintNum: 0x0c1710, rim: "#ccf0d2", soft: "#2c4f33" }),
  violet: Object.freeze({ name: "violet", hex: "#b7a0f6", num: 0xb7a0f6, bgTint: "#120e1d", bgTintNum: 0x120e1d, rim: "#e0d5ff", soft: "#3e335f" }),
});

// Depth, lighting, and bokeh tiers matching office3d.html atmosphere.
export const DEPTH_PRESET = Object.freeze({
  fogColor: 0x07090d,
  fogNear: 11,
  fogFar: 38,
  fogDensity: 0.028,
  ambientHex: 0x4c5666,
  dirLight: Object.freeze({ x: 0.45, y: 0.72, z: 0.65, color: 0xf6efe0, intensity: 0.92 }),
  glow: Object.freeze({ strength: 0.62, size: 1.0, resolution: 0.35 }),
  bokehTiers: Object.freeze([
    Object.freeze({ id: "far",  count: 90, spread: 34, size: 0.08, opacity: 0.42, speed: 0.004 }),
    Object.freeze({ id: "mid",  count: 52, spread: 20, size: 0.13, opacity: 0.56, speed: -0.008 }),
    Object.freeze({ id: "near", count: 18, spread: 11, size: 0.20, opacity: 0.46, speed: 0.015 }),
  ]),
});

// Reusable camera & motion presets (both 2D SVG/Canvas and 3D World3D read these!).
export const MOTION_PRESETS = Object.freeze({
  hero_settle: Object.freeze({
    id: "hero_settle",
    posLerp: 0.045,
    targetLerp: 0.06,
    revealDurMs: 950,
    riseDurMs: 700,
    lateralOffset: 0.7,
    breatheAmp: 0.12,
    breatheFreq: 0.6,
    pulseDurMs: 1200,
    ease: "cubicOut",
  }),
  map_focus: Object.freeze({
    id: "map_focus",
    posLerp: 0.065,
    targetLerp: 0.08,
    revealDurMs: 900,
    riseDurMs: 600,
    lateralOffset: 0,
    breatheAmp: 0.04,
    breatheFreq: 0.5,
    pulseDurMs: 1100,
    ease: "cubicOut",
  }),
  reveal_3d: Object.freeze({
    id: "reveal_3d",
    posLerp: 0.035,
    targetLerp: 0.048,
    revealDurMs: 1350,
    riseDurMs: 700,
    lateralOffset: 0.9,
    breatheAmp: 0.14,
    breatheFreq: 0.55,
    pulseDurMs: 1450,
    ease: "cubicOut",
  }),
  still: Object.freeze({
    id: "still",
    posLerp: 1,
    targetLerp: 1,
    revealDurMs: 0,
    riseDurMs: 0,
    lateralOffset: 0,
    breatheAmp: 0,
    breatheFreq: 0,
    pulseDurMs: 0,
    ease: "step",
  }),
});

export const easeOutCubic = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
export const pulseCurve = (t) => Math.sin(Math.max(0, Math.min(1, t)) * Math.PI);

export function resolveAccent(subject, requestedAccent, styleReason) {
  const defaultKey = SUBJECT_ACCENT[String(subject || "").toLowerCase()] || "teal";
  // Generators keep subject default unless they supply a valid teaching reason for overriding.
  if (requestedAccent && ACCENT_TOKENS[requestedAccent] && (requestedAccent === defaultKey || (typeof styleReason === "string" && styleReason.trim().length >= 8))) {
    return ACCENT_TOKENS[requestedAccent];
  }
  return ACCENT_TOKENS[defaultKey];
}

export function resolveMotionPreset(presetId, { reducedMotion = false, lowPower = false } = {}) {
  if (reducedMotion || lowPower) return MOTION_PRESETS.still;
  return MOTION_PRESETS[presetId] || MOTION_PRESETS.hero_settle;
}

export function applyThemeCssVars(el, accentToken) {
  if (!el?.style) return;
  const a = accentToken || ACCENT_TOKENS.teal;
  el.style.setProperty("--p3-ink", AIMERS_PALETTE.ink);
  el.style.setProperty("--p3-paper", AIMERS_PALETTE.paper);
  el.style.setProperty("--p3-mute", AIMERS_PALETTE.mute);
  el.style.setProperty("--p3-hero", AIMERS_PALETTE.hero);
  el.style.setProperty("--p3-active", AIMERS_PALETTE.active);
  el.style.setProperty("--p3-alert", AIMERS_PALETTE.alert);
  el.style.setProperty("--p3-accent", a.hex);
  el.style.setProperty("--p3-bg-tint", a.bgTint);
  el.dataset.aimersTheme = THEME_ID;
}

export const AIMERS_THEME = Object.freeze({
  id: THEME_ID,
  palette: AIMERS_PALETTE,
  accents: ACCENT_TOKENS,
  subjectAccents: SUBJECT_ACCENT,
  depth: DEPTH_PRESET,
  motion: MOTION_PRESETS,
  easeOutCubic,
  pulseCurve,
  resolveAccent,
  resolveMotionPreset,
  applyThemeCssVars,
});
