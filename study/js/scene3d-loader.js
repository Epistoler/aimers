// Lazy shared asset loader for the AIMERS 3D Lesson Player.
// Ships rendering code ONCE on demand; non-3D screens pay 0 bytes.

const ROOT_URL = new URL("../../", import.meta.url);
const CSS_URL = new URL("../css/player3d.css", import.meta.url).href;
const PHASER_URL = new URL("../vendor/phaser-4.3.0.min.js", import.meta.url).href;
const SCRIPT_URLS = [
  new URL("lesson-engine/scene3d.js", ROOT_URL).href,
  new URL("lesson-engine/scene3d-catalog.js", ROOT_URL).href,
];

let contractPromise = null;
let playerPromise = null;
let phaserPromise = null;

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-aimers-src="${src}"]`);
    if (existing?.dataset.loaded === "1") { resolve(); return; }
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed to load " + src)), { once: true });
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = false;
    s.dataset.aimersSrc = src;
    s.addEventListener("load", () => { s.dataset.loaded = "1"; resolve(); }, { once: true });
    s.addEventListener("error", () => reject(new Error("Failed to load " + src)), { once: true });
    document.head.append(s);
  });
}

function ensureStyles() {
  if (document.querySelector('link[data-aimers-player3d-css="1"]')) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = CSS_URL;
  link.dataset.aimersPlayer3dCss = "1";
  document.head.append(link);
}

export function is3DLessonHtml(html) {
  return typeof html === "string" && html.includes('id="aimers-scene3d-data"');
}

export async function ensureScene3DContract() {
  if (globalThis.AimersScene3D && globalThis.AimersScene3DCatalog) return globalThis.AimersScene3D;
  if (!contractPromise) {
    contractPromise = (async () => {
      for (const src of SCRIPT_URLS) await loadScriptOnce(src);
      return globalThis.AimersScene3D;
    })();
  }
  return contractPromise;
}

export async function loadPhaserEngine() {
  if (!phaserPromise) {
    phaserPromise = (async () => {
      if (!globalThis.Phaser?.Game) await loadScriptOnce(PHASER_URL);
      return import("./engine-phaser.js");
    })();
  }
  return phaserPromise;
}

export async function loadPlayer3D() {
  ensureStyles();
  if (!playerPromise) {
    playerPromise = Promise.all([
      ensureScene3DContract(),
      import("./player3d.js"),
    ]).then(([core, mod]) => ({ core, mountLesson3D: mod.mountLesson3D }));
  }
  return playerPromise;
}

export async function extract3DLesson(html) {
  if (!is3DLessonHtml(html)) return null;
  const core = await ensureScene3DContract();
  return core.extractEnvelope(html);
}

// Teacher-only review sample & draft loader (unpublished JSONs live outside study/ public routes).
export const REVIEW_SAMPLES = Object.freeze([
  { slug: "chemistry-balancing", subject: "Science", title: "Balancing Equations", file: "lesson-engine/samples/chemistry-balancing.json", kind: "sample" },
  { slug: "maths-quadratics", subject: "Mathematics", title: "Shifting the Parabola & Roots", file: "lesson-engine/samples/maths-quadratics.json", kind: "sample" },
  { slug: "history-salt-march", subject: "Social Science", title: "The Salt March (1930)", file: "lesson-engine/drafts/history-salt-march.json", kind: "draft" },
  { slug: "geography-watershed-runoff", subject: "Social Science", title: "Watershed Runoff", file: "lesson-engine/drafts/geography-watershed-runoff.json", kind: "draft" },
]);

export async function fetchReviewSample(slug) {
  const entry = REVIEW_SAMPLES.find((s) => s.slug === slug);
  if (!entry) throw new Error("Unknown review sample.");
  const url = new URL(entry.file, ROOT_URL).href;
  const resp = await fetch(url, { cache: "no-store" });
  if (!resp.ok) throw new Error("Review sample could not be loaded.");
  return resp.json();
}
