/**
 * Sprout Stage Tool v3 — universal JSON-driven interactive learning engine.
 * Combines battle-tested MIT engines (lazy-loaded) + AIMERS's real subject-tools.js
 * + universal interactive primitives (draggable, dropzone, match rules, sliders):
 *   - anime.js (17 KB)        -> smooth timelines + live frame-by-frame SVG link tracking
 *   - matter-js (81.5 KB)     -> real 2D physics (gravity, bounce, collisions, orbits)
 *   - KaTeX (lazy)            -> crisp real LaTeX math equations
 *   - function-plot (lazy)    -> real interactive math graphs
 *   - AimersSubjectTools      -> circuit, physics_scene, bio_diagram, geometry, map, process_flow, table
 */

import { mountOpenCircuit } from "./open-circuit.js";
import { mountOpticsLab } from "./optics-lab.js";

const VENDOR_BASE = "../study/vendor";

export const STAGE_KINDS = [
  "orb",
  "atom",
  "planet",
  "plant",
  "eye",
  "block",
  "wave",
  "label",
  "badge",
  "dropzone",
  "math",
  "plot",
  "slider",
  "subject_tool",
  "open_circuit",
  "optics_lab",
];

export const LAYOUT_TEMPLATES = {
  center_focus: {
    desc: "1 centered hero visual (simulators, diagrams, single graph)",
    slots: [[0.50, 0.57]],
  },
  hero_stack: {
    desc: "Top formula/label stacked cleanly above main visual",
    slots: [[0.50, 0.41], [0.50, 0.64], [0.50, 0.78]],
  },
  split_two: {
    desc: "Two balanced side-by-side visuals",
    slots: [[0.30, 0.56], [0.70, 0.56]],
  },
  row_3: {
    desc: "Three evenly spaced visuals in a row",
    slots: [[0.23, 0.58], [0.50, 0.58], [0.77, 0.58]],
  },
  row_4: {
    desc: "Four evenly spaced visuals in a row",
    slots: [[0.19, 0.58], [0.40, 0.58], [0.60, 0.58], [0.81, 0.58]],
  },
  builder: {
    desc: "First id = centered dropzone; remaining ids = draggable row above",
    slots: [[0.50, 0.68], [0.24, 0.48], [0.50, 0.48], [0.76, 0.48], [0.37, 0.48], [0.63, 0.48]],
  },
  triangle: {
    desc: "1 focal node above, 2 supporting nodes below left/right",
    slots: [[0.50, 0.45], [0.27, 0.66], [0.73, 0.66]],
  },
};

export const STAGE_COLORS = {
  amber: "#f2b35e",
  coral: "#f07d6a",
  sage: "#8fd49b",
  teal: "#5ce1d6",
  blue: "#5ea8f5",
  violet: "#a88ff0",
  gold: "#ffd479",
  cream: "#f6efe3",
  rose: "#f48aa8",
};

export const SUBJECT_TOOL_TYPES = [
  "circuit",
  "physics_scene",
  "bio_diagram",
  "geometry",
  "map",
  "process_flow",
  "math_block",
  "table",
  "character_scene",
];

export const SUBJECT_TOOL_SCHEMA = {
  name: "sprout-stage",
  version: "3.1",
  engines: ["anime.js@3.2.2", "matter-js@0.20.0", "katex@0.16.22", "function-plot@1.25.3", "aimers-subject-tools"],
  subjectToolTypes: SUBJECT_TOOL_TYPES,
  layoutTemplates: Object.keys(LAYOUT_TEMPLATES),
  coordinateSystem: "normalized (x: 0.1..0.9 left->right, y: 0.34..0.82 top->bottom)",
  maxStepsPerRun: 30,
  tools: [
    { op: "clear", args: {}, desc: "Stop physics, cancel animations, fade out actors and links." },
    { op: "layout", args: { template: Object.keys(LAYOUT_TEMPLATES).join("|"), ids: "optional actor id[] (defaults to all)" }, desc: "Snap actors into a clean, non-overlapping alignment template. Individual move/x,y overrides always still work!" },
    {
      op: "spawn",
      args: {
        id: "string",
        kind: STAGE_KINDS.join("|"),
        x: "0.1..0.9",
        y: "0.34..0.82",
        label: "short text or LaTeX (for kind=math)",
        sub: "optional tiny caption",
        color: Object.keys(STAGE_COLORS).join("|"),
        size: "0.55..1.85 (optional)",
        height: "26..120 px for kind=plant (optional)",
        fn: "math expression for kind=plot e.g. 'x^2 - 2'",
        domain: "[-5, 5] optional x range for kind=plot",
        draggable: "boolean — lets the student drag this actor with touch/mouse!",
        accept: "string[] — actor ids or labels accepted by kind=dropzone",
        min: "number (for kind=slider)",
        max: "number (for kind=slider)",
        step: "number (for kind=slider)",
        value: "number (for kind=slider)",
        target: "actor id controlled by kind=slider (scales/moves live!)",
        prop: "scale|x|y|height (property driven by kind=slider)",
        config: "object — AIMERS AimersSubjectTools config when kind=subject_tool (circuit, physics_scene, bio_diagram, geometry, map, process_flow, table)",
      },
      desc: "Spawn any floating actor, draggable tile, dropzone, slider, math, graph, or full interactive AIMERS subject simulator.",
    },
    { op: "move", args: { id: "string", x: "0.1..0.9", y: "0.34..0.82", ms: "220..2200" }, desc: "Smooth anime.js glide with live SVG link tracking." },
    { op: "swap", args: { id: "string", label: "optional", sub: "optional", color: "optional", size: "optional" }, desc: "Morph actor text/LaTeX/color/scale." },
    { op: "connect", args: { id: "optional", from: "actor id", to: "actor id", label: "optional", color: "optional", dashed: "boolean" }, desc: "Draw live-tracked SVG curved arrow between two actors." },
    { op: "match_rule", args: { zone: "dropzone id", expect: "string[] required labels/ids", say: "optional Sprout coaching reply", emotion: "optional", color: "optional highlight" }, desc: "Trigger Sprout feedback + celebration when student drags matching actors into a dropzone!" },
    { op: "pulse", args: { id: "string" }, desc: "Elastic anime.js highlight pulse." },
    { op: "remove", args: { id: "string" }, desc: "Softly remove actor." },
    { op: "physics_drop", args: { ids: "string[]", gravity: "0.2..2.0", bounce: "0.2..0.98" }, desc: "Real Matter.js gravity, bounce & collision on spawned actors." },
    { op: "physics_orbit", args: { centerId: "string", orbiterId: "string", speed: "0.4..2.2" }, desc: "Real Matter.js central gravity orbit simulation." },
    { op: "physics_stop", args: {}, desc: "Stop running Matter.js physics simulation." },
    { op: "sprout_point", args: { id: "actor id OR x,y", ms: "800..4200" }, desc: "Sprout points its hand with a glowing ray." },
    { op: "sprout_move", args: { x: "0.14..0.86", y: "0.16..0.62" }, desc: "Calmly glide Sprout to a spot." },
    { op: "sfx", args: { name: "tap|select|toggle|chem_pop|step_clear|fanfare" }, desc: "Play subtle sound effect." },
    { op: "wait", args: { ms: "100..2200" }, desc: "Pause briefly between steps." },
  ],
};

// Lightweight lazy script/CSS loaders so mobile only fetches what a lesson uses
const _loaded = new Map();
function loadScript(src) {
  if (_loaded.has(src)) return _loaded.get(src);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => reject(new Error("failed to load " + src));
    document.head.appendChild(s);
  });
  _loaded.set(src, p);
  return p;
}
function loadCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}
const ensureAnime = () => window.anime ? Promise.resolve(window.anime) : loadScript(`${VENDOR_BASE}/anime.min.js`).then(() => window.anime);
const ensureMatter = () => window.Matter ? Promise.resolve(window.Matter) : loadScript(`${VENDOR_BASE}/matter.min.js`).then(() => window.Matter);
const ensureKatex = () => {
  loadCss(`${VENDOR_BASE}/katex/katex.min.css`);
  return window.katex ? Promise.resolve(window.katex) : loadScript(`${VENDOR_BASE}/katex/katex.min.js`).then(() => window.katex);
};
const ensureFunctionPlot = () => window.functionPlot ? Promise.resolve(window.functionPlot) : loadScript(`${VENDOR_BASE}/function-plot.js`).then(() => window.functionPlot);
const ensureSubjectTools = () => window.AimersSubjectTools ? Promise.resolve(window.AimersSubjectTools) : loadScript("./subject-tools.js").then(() => window.AimersSubjectTools);

function resolveColor(c) {
  if (!c) return STAGE_COLORS.teal;
  const k = String(c).toLowerCase().trim();
  if (STAGE_COLORS[k]) return STAGE_COLORS[k];
  if (/^#[0-9a-f]{3,6}$/i.test(k)) return k;
  return STAGE_COLORS.teal;
}

function clamp(v, lo, hi, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
}

function injectStageStyles() {
  if (document.getElementById("sprout-stage-css")) return;
  const style = document.createElement("style");
  style.id = "sprout-stage-css";
  style.textContent = `
    .ss-root { position: fixed; inset: 0; z-index: 6; pointer-events: none; overflow: hidden; }
    .ss-links { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .ss-actor {
      position: absolute;
      transform: translate(-50%, -50%) scale(var(--ss-scale, 1));
      display: flex; flex-direction: column; align-items: center; gap: 5px;
      pointer-events: none; will-change: left, top, transform;
    }
    .ss-orb {
      width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center;
      font: 700 14px/1 system-ui, sans-serif; color: #0e141c;
      background: radial-gradient(circle at 34% 30%, #fff 0%, var(--ss-c, #5ce1d6) 54%, rgba(0,0,0,0.55) 130%);
      box-shadow: 0 0 26px color-mix(in srgb, var(--ss-c, #5ce1d6) 55%, transparent), 0 8px 18px rgba(0,0,0,0.4);
    }
    .ss-atom { position: relative; width: 62px; height: 62px; display: grid; place-items: center; }
    .ss-atom::before, .ss-atom::after {
      content: ""; position: absolute; inset: 4px; border-radius: 50%;
      border: 1.5px solid color-mix(in srgb, var(--ss-c, #5ce1d6) 72%, transparent);
    }
    .ss-atom::before { transform: rotate(28deg) scaleY(0.42); }
    .ss-atom::after { transform: rotate(-28deg) scaleY(0.42); }
    .ss-atom-core {
      width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center;
      font: 700 10.5px/1 ui-monospace, monospace; color: #0e141c;
      background: radial-gradient(circle at 35% 32%, #fff, var(--ss-c, #5ce1d6) 70%);
      box-shadow: 0 0 18px var(--ss-c, #5ce1d6);
    }
    .ss-planet {
      width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center;
      font: 700 11px/1 system-ui, sans-serif; color: #0e141c;
      background: radial-gradient(circle at 32% 28%, #fff 0%, var(--ss-c, #5ea8f5) 48%, #091322 108%);
      box-shadow: 0 0 32px color-mix(in srgb, var(--ss-c, #5ea8f5) 55%, transparent), inset -10px -10px 18px rgba(0,0,0,0.45);
    }
    .ss-eye {
      position: relative; width: 52px; height: 52px; border-radius: 50%;
      background: radial-gradient(circle at 50% 50%, #0d121a 0 18%, var(--ss-c, #7a4c24) 20% 42%, #f4efe4 44% 100%);
      box-shadow: 0 0 24px color-mix(in srgb, var(--ss-c, #7a4c24) 48%, transparent);
    }
    .ss-eye::after {
      content: ""; position: absolute; width: 9px; height: 9px; border-radius: 50%;
      background: #fff; top: 15px; left: 16px;
    }
    .ss-plant { display: flex; flex-direction: column; align-items: center; }
    .ss-plant-bloom {
      width: 24px; height: 24px; margin-bottom: -5px; border-radius: 50%;
      background: radial-gradient(circle at 38% 35%, #fff8e6, var(--ss-c, #f2b35e) 76%);
      box-shadow: 0 0 20px color-mix(in srgb, var(--ss-c, #f2b35e) 65%, transparent);
    }
    .ss-plant-stem {
      width: 6px; border-radius: 99px;
      background: linear-gradient(to top, #2e6b46, #8fd49b);
      box-shadow: 0 0 14px rgba(143, 212, 155, 0.45);
    }
    .ss-block {
      min-width: 58px; padding: 11px 16px; border-radius: 14px;
      background: rgba(16, 22, 30, 0.78);
      border: 1.5px solid color-mix(in srgb, var(--ss-c, #5ce1d6) 65%, transparent);
      color: #f6efe3; font: 600 14px/1.1 system-ui, sans-serif; text-align: center;
      box-shadow: 0 0 20px color-mix(in srgb, var(--ss-c, #5ce1d6) 28%, transparent);
      backdrop-filter: blur(10px);
    }
    .ss-math {
      padding: 10px 18px; border-radius: 14px;
      background: rgba(12, 17, 24, 0.68);
      border: 1px solid color-mix(in srgb, var(--ss-c, #f2b35e) 48%, transparent);
      color: #f6efe3; font-size: clamp(18px, 2.4vw, 26px);
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.6);
      backdrop-filter: blur(10px);
    }
    .ss-plot {
      width: min(300px, calc(100vw - 44px));
      padding: 8px; border-radius: 16px;
      background: rgba(11, 16, 23, 0.80);
      border: 1px solid rgba(246, 239, 227, 0.14);
      backdrop-filter: blur(12px);
      pointer-events: auto;
    }
    .ss-plot svg text { fill: rgba(246, 239, 227, 0.72) !important; font-family: ui-monospace, monospace !important; }
    .ss-plot svg .domain, .ss-plot svg .tick line { stroke: rgba(246, 239, 227, 0.22) !important; }
    .ss-actor.ss-drag { pointer-events: auto; cursor: grab; touch-action: none; }
    .ss-actor.ss-drag:active { cursor: grabbing; z-index: 16; }
    .ss-dropzone.ss-hot { border-color: #f2b35e; transform: scale(1.08); box-shadow: 0 0 28px rgba(242,179,94,0.35); }
    .ss-dropzone.ss-ok { border-color: #8fd49b; border-style: solid; background: radial-gradient(circle, rgba(143,212,155,0.25), transparent 74%); }
    .ss-slider {
      pointer-events: auto; display: flex; flex-direction: column; gap: 6px; min-width: 190px;
      padding: 10px 14px; border-radius: 14px;
      background: rgba(13, 19, 27, 0.82); border: 1px solid rgba(246, 239, 227, 0.16);
      backdrop-filter: blur(12px);
    }
    .ss-slider span { font: 600 11px/1 ui-monospace, monospace; color: #f6efe3; display: flex; justify-content: space-between; }
    .ss-slider input[type="range"] { width: 100%; accent-color: var(--ss-c, #5ce1d6); cursor: pointer; }
    .ss-subject {
      pointer-events: auto;
      width: min(520px, calc(100vw - 36px));
      max-height: min(440px, calc(100dvh - 255px));
      overflow-y: auto;
      padding: 12px 14px;
      border-radius: 16px;
      background: rgba(12, 18, 25, 0.90);
      border: 1px solid color-mix(in srgb, var(--ss-c, #5ce1d6) 36%, rgba(246,239,227,0.12));
      backdrop-filter: blur(14px);
      color: #f6efe3;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);
    }
    .ss-subject svg { width: 100%; height: auto; display: block; border-radius: 10px; background: #0a0e14; }
    .ss-subject .controls { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; font: 500 11.5px/1.2 ui-monospace, monospace; color: rgba(246,239,227,0.82); }
    .ss-subject input[type="range"] { width: 100%; accent-color: var(--ss-c, #5ce1d6); }
    .ss-subject .options { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .ss-subject button {
      padding: 6px 12px; border-radius: 999px; border: 1px solid rgba(246,239,227,0.22);
      background: rgba(255,255,255,0.06); color: #f6efe3; font: 500 11.5px/1 system-ui, sans-serif; cursor: pointer;
    }
    .ss-subject button:hover { border-color: var(--ss-c, #5ce1d6); }
    .ss-subject .feedback { margin: 8px 0 2px; font: 400 12.5px/1.4 system-ui, sans-serif; color: #f2b35e; }
    .ss-subject .muted { margin: 6px 0 0; font: 400 11px/1.35 system-ui, sans-serif; color: rgba(246,239,227,0.52); }
    .ss-wave { width: 118px; height: 34px; }
    .ss-badge {
      padding: 6px 12px; border-radius: 999px;
      background: color-mix(in srgb, var(--ss-c, #f2b35e) 22%, rgba(12,16,22,0.85));
      border: 1px solid color-mix(in srgb, var(--ss-c, #f2b35e) 62%, transparent);
      color: #f6efe3; font: 600 12px/1 ui-monospace, monospace; letter-spacing: 0.06em; white-space: nowrap;
    }
    .ss-label {
      color: var(--ss-c, #f6efe3); font: 500 16px/1.2 Georgia, serif;
      text-shadow: 0 2px 12px rgba(0, 0, 0, 0.92); white-space: nowrap;
    }
    .ss-dropzone {
      width: 110px; height: 110px; border-radius: 50%;
      border: 1.5px dashed color-mix(in srgb, var(--ss-c, #5ce1d6) 55%, transparent);
      background: radial-gradient(circle, color-mix(in srgb, var(--ss-c, #5ce1d6) 14%, transparent), transparent 72%);
      display: grid; place-items: center; font: 500 11px/1 ui-monospace, monospace;
      color: rgba(246, 239, 227, 0.72);
    }
    .ss-cap {
      font: 600 11px/1.1 ui-monospace, Menlo, monospace; letter-spacing: 0.06em;
      color: #f6efe3; text-shadow: 0 2px 8px rgba(0, 0, 0, 0.95); white-space: nowrap;
    }
    .ss-sub {
      font: 400 10.5px/1.1 system-ui, sans-serif;
      color: rgba(246, 239, 227, 0.68); text-shadow: 0 2px 8px rgba(0, 0, 0, 0.95); white-space: nowrap;
    }
    @media (max-width: 520px) {
      .ss-orb { width: 44px; height: 44px; font-size: 13px; }
      .ss-planet { width: 52px; height: 52px; font-size: 10px; }
      .ss-eye { width: 42px; height: 42px; }
      .ss-eye::after { width: 7px; height: 7px; top: 12px; left: 13px; }
      .ss-block { padding: 8px 12px; font-size: 12px; }
      .ss-math { font-size: 17px; padding: 8px 12px; }
      .ss-label { font-size: 14px; }
    }
  `;
  document.head.appendChild(style);
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function createSproutStage({ moveSprout, pointAt, playSfx, say, onActiveChange } = {}) {
  injectStageStyles();
  // Pre-warm lightweight anime.js (17 KB) without blocking page boot
  ensureAnime().catch(() => {});

  const root = document.createElement("div");
  root.className = "ss-root";
  const linkSvg = document.createElementNS(SVG_NS, "svg");
  linkSvg.classList.add("ss-links");
  const defs = document.createElementNS(SVG_NS, "defs");
  const marker = document.createElementNS(SVG_NS, "marker");
  marker.setAttribute("id", "ss-arrow");
  marker.setAttribute("markerWidth", "8");
  marker.setAttribute("markerHeight", "8");
  marker.setAttribute("refX", "6");
  marker.setAttribute("refY", "4");
  marker.setAttribute("orient", "auto");
  const arrowPath = document.createElementNS(SVG_NS, "path");
  arrowPath.setAttribute("d", "M0,0 L8,4 L0,8 Z");
  arrowPath.setAttribute("fill", "rgba(246, 239, 227, 0.72)");
  marker.appendChild(arrowPath);
  defs.appendChild(marker);
  linkSvg.appendChild(defs);
  root.appendChild(linkSvg);
  document.body.appendChild(root);

  const actors = new Map(); // id -> { el, x, y, kind, color, scale, label, accept }
  const links = new Map();  // id -> { path, text, from, to }
  const matchRules = [];    // [{ zone, expect, say, emotion, done }]
  const zoneContents = new Map(); // zoneId -> Set(actorId)
  let runToken = 0;
  let physRaf = 0;
  let physCleanup = null;
  let activeFullBleed = null;

  const toPx = (nx, ny) => ({
    x: clamp(nx, 0.08, 0.92, 0.5) * window.innerWidth,
    y: clamp(ny, 0.20, 0.86, 0.58) * window.innerHeight,
  });

  // Clamp any actor strictly inside the visible safe zone (below topbar/Sprout, above bottom ask bar!)
  function clampActorToSafeZone(a) {
    if (!a || !a.el) return;
    const W = window.innerWidth, H = window.innerHeight;
    const halfW = (a.el.offsetWidth || 60) * 0.5;
    const halfH = (a.el.offsetHeight || 60) * 0.5;
    const padX = 16, padTop = Math.min(200, H * 0.26), padBot = 86;
    const minX = halfW + padX, maxX = Math.max(minX, W - halfW - padX);
    const minY = halfH + padTop, maxY = Math.max(minY, H - halfH - padBot);
    const px = Math.max(minX, Math.min(maxX, a.x * W));
    const py = Math.max(minY, Math.min(maxY, a.y * H));
    a.el.style.left = px.toFixed(1) + "px";
    a.el.style.top = py.toFixed(1) + "px";
  }

  function applyLayout(templateName, ids) {
    const tpl = LAYOUT_TEMPLATES[String(templateName || "center_focus")] || LAYOUT_TEMPLATES.center_focus;
    const list = (Array.isArray(ids) && ids.length ? ids.map(String) : Array.from(actors.keys()))
      .filter((id) => actors.has(id));
    list.forEach((id, i) => {
      const a = actors.get(id);
      const slot = tpl.slots[i] || tpl.slots[tpl.slots.length - 1];
      a.x = slot[0];
      a.y = slot[1];
      clampActorToSafeZone(a);
    });
    redrawLinksLive();
  }

  function stopPhysics() {
    if (physRaf) { cancelAnimationFrame(physRaf); physRaf = 0; }
    if (physCleanup) { physCleanup(); physCleanup = null; }
  }

  function notifyActive() {
    onActiveChange?.(actors.size > 0 || links.size > 0 || !!activeFullBleed);
  }

  function renderMathInto(el, latex) {
    const tex = String(latex || "").slice(0, 140);
    el.textContent = tex;
    ensureKatex()
      .then((katex) => {
        katex.render(tex, el, { displayMode: false, throwOnError: false, trust: false });
      })
      .catch(() => { el.textContent = tex; });
  }

  function renderPlotInto(el, fn, domain, color) {
    const expr = String(fn || "x^2").slice(0, 80);
    const d = Array.isArray(domain) && domain.length === 2
      ? [clamp(domain[0], -20, 19, -4), clamp(domain[1], -19, 20, 4)]
      : [-4, 4];
    const w = Math.min(280, window.innerWidth - 68);
    const h = Math.round(Math.min(w * 0.62, Math.max(120, window.innerHeight - 360)));
    ensureFunctionPlot()
      .then((fp) => {
        el.replaceChildren();
        fp({
          target: el,
          width: w,
          height: h,
          grid: true,
          xAxis: { domain: d },
          data: [{ fn: expr, color }],
        });
      })
      .catch(() => { el.textContent = `y = ${expr}`; });
  }

  function buildVisual(step, color) {
    const kind = step.kind;
    if (kind === "atom") {
      const box = document.createElement("div");
      box.className = "ss-atom";
      const core = document.createElement("div");
      core.className = "ss-atom-core";
      core.textContent = String(step.label || "").slice(0, 5);
      box.appendChild(core);
      return box;
    }
    if (kind === "plant") {
      const box = document.createElement("div");
      box.className = "ss-plant";
      const bloom = document.createElement("div");
      bloom.className = "ss-plant-bloom";
      const stem = document.createElement("div");
      stem.className = "ss-plant-stem";
      stem.style.height = clamp(step.height, 26, 120, 74) + "px";
      box.append(bloom, stem);
      return box;
    }
    if (kind === "eye") {
      const box = document.createElement("div");
      box.className = "ss-eye";
      return box;
    }
    if (kind === "math") {
      const box = document.createElement("div");
      box.className = "ss-math";
      renderMathInto(box, step.label);
      return box;
    }
    if (kind === "plot") {
      const box = document.createElement("div");
      box.className = "ss-plot";
      renderPlotInto(box, step.fn || step.label, step.domain, color);
      return box;
    }
    if (kind === "wave") {
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 120 36");
      svg.classList.add("ss-wave");
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("d", "M2,18 Q17,2 32,18 T62,18 T92,18 T118,18");
      p.setAttribute("fill", "none");
      p.setAttribute("stroke", color);
      p.setAttribute("stroke-width", "3.2");
      p.setAttribute("stroke-linecap", "round");
      svg.appendChild(p);
      return svg;
    }
    if (kind === "planet") {
      const box = document.createElement("div");
      box.className = "ss-planet";
      box.textContent = String(step.label || "").slice(0, 8);
      return box;
    }
    if (kind === "block") {
      const box = document.createElement("div");
      box.className = "ss-block";
      box.textContent = String(step.label || "").slice(0, 20);
      return box;
    }
    if (kind === "badge") {
      const box = document.createElement("div");
      box.className = "ss-badge";
      box.textContent = String(step.label || "").slice(0, 22);
      return box;
    }
    if (kind === "label") {
      const box = document.createElement("div");
      box.className = "ss-label";
      box.textContent = String(step.label || "").slice(0, 34);
      return box;
    }
    if (kind === "dropzone") {
      const box = document.createElement("div");
      box.className = "ss-dropzone";
      box.textContent = String(step.label || "Drop here").slice(0, 20);
      return box;
    }
    if (kind === "slider") {
      const wrap = document.createElement("div");
      wrap.className = "ss-slider";
      const head = document.createElement("span");
      const nameEl = document.createElement("b");
      nameEl.textContent = String(step.label || "Value").slice(0, 18);
      const valEl = document.createElement("em");
      valEl.style.fontStyle = "normal";
      const initVal = clamp(step.value, -1000, 1000, 1);
      valEl.textContent = String(initVal);
      head.append(nameEl, valEl);
      const input = document.createElement("input");
      input.type = "range";
      input.min = String(clamp(step.min, -1000, 1000, 0));
      input.max = String(clamp(step.max, -1000, 1000, 10));
      input.step = String(clamp(step.step, 0.01, 100, 0.1));
      input.value = String(initVal);
      input.oninput = () => {
        const v = Number(input.value);
        valEl.textContent = String(v);
        const target = actors.get(String(step.target || ""));
        if (!target) return;
        const prop = String(step.prop || "scale");
        if (prop === "scale") {
          target.scale = clamp(v, 0.45, 2.2, 1);
          target.el.style.setProperty("--ss-scale", String(target.scale));
          target.el.style.transform = `translate(-50%, -50%) scale(${target.scale})`;
        } else if (prop === "x") {
          target.x = clamp(v, 0.1, 0.9, target.x);
          target.el.style.left = (target.x * window.innerWidth) + "px";
        } else if (prop === "y") {
          target.y = clamp(v, 0.25, 0.84, target.y);
          target.el.style.top = (target.y * window.innerHeight) + "px";
        } else if (prop === "height") {
          const stem = target.el.querySelector(".ss-plant-stem");
          if (stem) stem.style.height = clamp(v, 18, 150, 68) + "px";
        }
        redrawLinksLive();
      };
      wrap.append(head, input);
      return wrap;
    }
    if (kind === "subject_tool") {
      const box = document.createElement("div");
      box.className = "ss-subject";
      box.textContent = "Loading interactive simulator…";
      const cfg = step.config && typeof step.config === "object" ? step.config : null;
      if (cfg && SUBJECT_TOOL_TYPES.includes(cfg.type)) {
        ensureSubjectTools()
          .then((ST) => {
            if (!document.getElementById("aimers-st-css") && ST.css) {
              const st = document.createElement("style");
              st.id = "aimers-st-css";
              st.textContent = ST.css;
              document.head.appendChild(st);
            }
            box.replaceChildren();
            if (!ST.validate(cfg)) {
              box.textContent = `Invalid ${cfg.type} configuration.`;
              return;
            }
            ST.mount(cfg, box, () => { playSfx?.("select"); }, (evt) => {
              if (!evt || typeof evt !== "object") return;
              if (evt.points > 0) {
                try {
                  const key = "aimers-student-xp-v1";
                  const cur = Number(localStorage.getItem(key) || "0") || 0;
                  localStorage.setItem(key, String(cur + evt.points));
                } catch {}
                playSfx?.("fanfare");
                const msg = evt.say ? `${evt.say}  +${evt.points} XP (${evt.label})` : `+${evt.points} XP — ${evt.label}!`;
                say?.(msg, "happy", { hop: true });
              } else if (evt.say) {
                playSfx?.("toggle");
                say?.(evt.say, "curious");
              }
            });
            const owner = [...actors.values()].find((a) => a.el.contains(box));
            if (owner) requestAnimationFrame(() => clampActorToSafeZone(owner));
          })
          .catch(() => { box.textContent = "Could not load subject simulator."; });
      } else {
        box.textContent = "Unsupported subject tool type.";
      }
      return box;
    }
    const box = document.createElement("div");
    box.className = "ss-orb";
    box.textContent = String(step.label || "").slice(0, 5);
    return box;
  }

  function wireGenericDrag(id, el) {
    el.classList.add("ss-drag");
    let dragging = false;
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      el.setPointerCapture(e.pointerId);
      playSfx?.("tap");
    });
    el.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const a = actors.get(id);
      if (!a) return;
      a.x = clamp(e.clientX / window.innerWidth, 0.08, 0.92, a.x);
      a.y = clamp(e.clientY / window.innerHeight, 0.16, 0.88, a.y);
      el.style.left = e.clientX + "px";
      el.style.top = e.clientY + "px";
      redrawLinksLive();
      for (const [zid, za] of actors) {
        if (za.kind !== "dropzone") continue;
        const zp = toPx(za.x, za.y);
        za.el.firstElementChild?.classList.toggle("ss-hot", Math.hypot(e.clientX - zp.x, e.clientY - zp.y) < 76);
      }
    });
    const finish = (e) => {
      if (!dragging) return;
      dragging = false;
      const a = actors.get(id);
      if (!a) return;
      // Remove from previous zones
      for (const set of zoneContents.values()) set.delete(id);
      // Check dropzones
      let matchedZone = null;
      for (const [zid, za] of actors) {
        if (za.kind !== "dropzone") continue;
        za.el.firstElementChild?.classList.remove("ss-hot");
        const zp = toPx(za.x, za.y);
        if (Math.hypot(e.clientX - zp.x, e.clientY - zp.y) < 82) {
          const ok = !Array.isArray(za.accept) || !za.accept.length || za.accept.includes(id) || za.accept.includes(a.label);
          if (ok) { matchedZone = zid; break; }
        }
      }
      if (matchedZone) {
        const za = actors.get(matchedZone);
        if (!zoneContents.has(matchedZone)) zoneContents.set(matchedZone, new Set());
        zoneContents.get(matchedZone).add(id);
        const idx = zoneContents.get(matchedZone).size - 1;
        const zp = toPx(za.x, za.y);
        el.style.left = (zp.x + (idx % 2 === 0 ? -18 : 18)) + "px";
        el.style.top = zp.y + "px";
        a.x = parseFloat(el.style.left) / window.innerWidth;
        a.y = zp.y / window.innerHeight;
        playSfx?.("select");
        checkMatchRules(matchedZone);
      }
      redrawLinksLive();
    };
    el.addEventListener("pointerup", finish);
    el.addEventListener("pointercancel", finish);
  }

  function checkMatchRules(zoneId) {
    const inside = zoneContents.get(zoneId) || new Set();
    const insideLabels = new Set([...inside].map((id) => actors.get(id)?.label || id));
    for (const rule of matchRules) {
      if (rule.done || rule.zone !== zoneId) continue;
      const allMet = (rule.expect || []).every((token) => inside.has(token) || insideLabels.has(token));
      if (allMet) {
        rule.done = true;
        const za = actors.get(zoneId);
        za?.el.firstElementChild?.classList.add("ss-ok");
        playSfx?.("fanfare");
        say?.(rule.say || "Nailed it! Everything matched perfectly.", rule.emotion || "happy", { hop: true });
      }
    }
  }

  function redrawLinksLive() {
    for (const [id, lk] of links) {
      const a = actors.get(lk.from);
      const b = actors.get(lk.to);
      if (!a || !b) {
        lk.path.remove();
        lk.text?.remove();
        links.delete(id);
        continue;
      }
      // Read live computed left/top so SVG arrows track anime.js & Matter.js frame-by-frame!
      const p1 = { x: parseFloat(a.el.style.left) || toPx(a.x, a.y).x, y: parseFloat(a.el.style.top) || toPx(a.x, a.y).y };
      const p2 = { x: parseFloat(b.el.style.left) || toPx(b.x, b.y).x, y: parseFloat(b.el.style.top) || toPx(b.x, b.y).y };
      const mx = (p1.x + p2.x) * 0.5;
      const my = (p1.y + p2.y) * 0.5 - 20;
      lk.path.setAttribute("d", `M${p1.x.toFixed(1)},${p1.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`);
      if (lk.text) {
        lk.text.setAttribute("x", mx.toFixed(1));
        lk.text.setAttribute("y", (my - 6).toFixed(1));
      }
    }
  }

  function clear() {
    stopPhysics();
    if (activeFullBleed) {
      activeFullBleed.destroy?.();
      activeFullBleed = null;
    }
    for (const { el } of actors.values()) {
      window.anime?.remove?.(el);
      el.remove();
    }
    actors.clear();
    matchRules.length = 0;
    zoneContents.clear();
    for (const lk of links.values()) { lk.path.remove(); lk.text?.remove(); }
    links.clear();
    notifyActive();
  }

  async function startPhysicsDrop(step) {
    stopPhysics();
    const Matter = await ensureMatter().catch(() => null);
    if (!Matter) return;
    const ids = Array.isArray(step.ids) && step.ids.length ? step.ids.map(String) : Array.from(actors.keys());
    const bodies = [];
    const map = [];
    const engine = Matter.Engine.create();
    engine.gravity.y = clamp(step.gravity, 0.15, 2.2, 0.85);
    const W = window.innerWidth, H = window.innerHeight;
    const floorY = H - 102;
    const floor = Matter.Bodies.rectangle(W * 0.5, floorY + 25, W + 200, 50, { isStatic: true });
    const wallL = Matter.Bodies.rectangle(-25, H * 0.5, 50, H * 2, { isStatic: true });
    const wallR = Matter.Bodies.rectangle(W + 25, H * 0.5, 50, H * 2, { isStatic: true });
    const restitution = clamp(step.bounce, 0.2, 0.96, 0.76);

    for (const id of ids) {
      const a = actors.get(id);
      if (!a) continue;
      const p = { x: parseFloat(a.el.style.left) || toPx(a.x, a.y).x, y: parseFloat(a.el.style.top) || toPx(a.x, a.y).y };
      const r = Math.max(22, (a.el.offsetWidth || 52) * 0.5);
      const body = Matter.Bodies.circle(p.x, p.y, r, { restitution, frictionAir: 0.008 });
      bodies.push(body);
      map.push({ a, body });
    }
    if (!bodies.length) return;
    Matter.Composite.add(engine.world, [floor, wallL, wallR, ...bodies]);

    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(32, now - last);
      last = now;
      Matter.Engine.update(engine, dt);
      for (const { a, body } of map) {
        a.el.style.left = body.position.x.toFixed(1) + "px";
        a.el.style.top = body.position.y.toFixed(1) + "px";
        a.x = body.position.x / window.innerWidth;
        a.y = body.position.y / window.innerHeight;
      }
      redrawLinksLive();
      physRaf = requestAnimationFrame(tick);
    };
    physCleanup = () => Matter.Engine.clear(engine);
    physRaf = requestAnimationFrame(tick);
  }

  async function startPhysicsOrbit(step) {
    stopPhysics();
    const Matter = await ensureMatter().catch(() => null);
    if (!Matter) return;
    const center = actors.get(String(step.centerId || ""));
    const orbiter = actors.get(String(step.orbiterId || ""));
    if (!center || !orbiter) return;

    const engine = Matter.Engine.create();
    engine.gravity.y = 0;
    const cp = { x: parseFloat(center.el.style.left) || toPx(center.x, center.y).x, y: parseFloat(center.el.style.top) || toPx(center.x, center.y).y };
    const op = { x: parseFloat(orbiter.el.style.left) || toPx(orbiter.x, orbiter.y).x, y: parseFloat(orbiter.el.style.top) || toPx(orbiter.x, orbiter.y).y };
    const dx0 = op.x - cp.x, dy0 = op.y - cp.y;
    const dist = Math.max(76, Math.hypot(dx0, dy0));
    const rx = dx0 === 0 && dy0 === 0 ? dist : dx0;
    const ry = dx0 === 0 && dy0 === 0 ? 0 : dy0;
    const speed = clamp(step.speed, 0.35, 2.2, 1.0);
    const omega = 0.032 * speed; // radians per 60Hz Matter.js physics tick
    const FIXED_DT = 1000 / 60;
    const sat = Matter.Bodies.circle(cp.x + rx, cp.y + ry, 24, { frictionAir: 0, restitution: 0.9 });
    Matter.Body.setVelocity(sat, { x: -ry * omega, y: rx * omega });
    Matter.Composite.add(engine.world, [sat]);

    const tick = () => {
      const rxNow = sat.position.x - cp.x;
      const ryNow = sat.position.y - cp.y;
      const rLen = Math.max(40, Math.hypot(rxNow, ryNow));
      // Exact centripetal force for Matter.js (force/mass * dt^2 == r * omega^2)
      const acc = rLen * omega * omega;
      const pull = (sat.mass * acc) / (FIXED_DT * FIXED_DT);
      Matter.Body.applyForce(sat, sat.position, {
        x: (-rxNow / rLen) * pull,
        y: (-ryNow / rLen) * pull,
      });
      Matter.Engine.update(engine, FIXED_DT);
      orbiter.el.style.left = sat.position.x.toFixed(1) + "px";
      orbiter.el.style.top = sat.position.y.toFixed(1) + "px";
      orbiter.x = sat.position.x / window.innerWidth;
      orbiter.y = sat.position.y / window.innerHeight;
      redrawLinksLive();
      physRaf = requestAnimationFrame(tick);
    };
    physCleanup = () => Matter.Engine.clear(engine);
    physRaf = requestAnimationFrame(tick);
  }

  function execStep(step) {
    if (!step || typeof step !== "object") return;
    const op = String(step.op || "").trim();

    if (op === "clear") { clear(); return; }
    if (op === "layout") { applyLayout(step.template, step.ids); return; }
    if (op === "match_rule") {
      if (step.zone && Array.isArray(step.expect) && step.expect.length) {
        matchRules.push({
          zone: String(step.zone),
          expect: step.expect.map(String),
          say: step.say ? String(step.say) : "",
          emotion: step.emotion ? String(step.emotion) : "happy",
          done: false,
        });
      }
      return;
    }
    if (op === "physics_stop") { stopPhysics(); return; }
    if (op === "physics_drop") { startPhysicsDrop(step); return; }
    if (op === "physics_orbit") { startPhysicsOrbit(step); return; }

    if (op === "spawn") {
      if (step.kind === "open_circuit") {
        clear();
        activeFullBleed = mountOpenCircuit({ playSfx, say });
        notifyActive();
        return;
      }
      if (step.kind === "optics_lab") {
        clear();
        activeFullBleed = mountOpticsLab({ mode: step.mode || "eye", playSfx, say });
        notifyActive();
        return;
      }
      const id = String(step.id || "a_" + (actors.size + 1)).slice(0, 32);
      if (actors.has(id)) {
        const old = actors.get(id).el;
        window.anime?.remove?.(old);
        old.remove();
        actors.delete(id);
      }
      const kind = STAGE_KINDS.includes(step.kind) ? step.kind : "orb";
      const color = resolveColor(step.color);
      const x = clamp(step.x, 0.1, 0.9, 0.5);
      const y = clamp(step.y, 0.34, 0.82, 0.62);
      const scale = clamp(step.size, 0.55, 1.85, 1);

      const el = document.createElement("div");
      el.className = "ss-actor";
      el.style.setProperty("--ss-c", color);
      el.style.setProperty("--ss-scale", String(scale));
      const p = toPx(x, y);
      el.style.left = p.x + "px";
      el.style.top = p.y + "px";

      el.appendChild(buildVisual({ ...step, kind }, color));
      if (step.label && (kind === "eye" || kind === "plant" || kind === "wave" || kind === "plot")) {
        const cap = document.createElement("div");
        cap.className = "ss-cap";
        cap.textContent = String(step.label).slice(0, 26);
        el.appendChild(cap);
      }
      if (step.sub) {
        const sub = document.createElement("div");
        sub.className = "ss-sub";
        sub.textContent = String(step.sub).slice(0, 30);
        el.appendChild(sub);
      }
      root.appendChild(el);
      const rec = {
        el, x, y, kind, color, scale,
        label: step.label !== undefined ? String(step.label) : "",
        accept: Array.isArray(step.accept) ? step.accept.map(String) : null,
      };
      actors.set(id, rec);
      clampActorToSafeZone(rec);
      requestAnimationFrame(() => clampActorToSafeZone(rec));
      if (step.draggable && kind !== "dropzone" && kind !== "slider" && kind !== "subject_tool") {
        wireGenericDrag(id, el);
      }

      if (window.anime) {
        // CRITICAL: keep translateX/Y(-50%) inside anime.js so centering is NEVER wiped out!
        window.anime({
          targets: el,
          translateX: "-50%",
          translateY: "-50%",
          scale: [0.45 * scale, scale],
          opacity: [0, 1],
          duration: 420,
          easing: "easeOutElastic(1, 0.72)",
        });
      }
      redrawLinksLive();
      notifyActive();
      return;
    }

    if (op === "move") {
      const a = actors.get(String(step.id || ""));
      if (!a) return;
      a.x = clamp(step.x, 0.1, 0.9, a.x);
      a.y = clamp(step.y, 0.34, 0.82, a.y);
      const p = toPx(a.x, a.y);
      const dur = clamp(step.ms, 220, 2200, 680);
      if (window.anime) {
        window.anime.remove(a.el);
        window.anime({
          targets: a.el,
          left: p.x + "px",
          top: p.y + "px",
          duration: dur,
          easing: "easeInOutCubic",
          update: redrawLinksLive,
          complete: redrawLinksLive,
        });
      } else {
        a.el.style.left = p.x + "px";
        a.el.style.top = p.y + "px";
        redrawLinksLive();
      }
      return;
    }

    if (op === "swap") {
      const a = actors.get(String(step.id || ""));
      if (!a) return;
      if (step.color) {
        a.color = resolveColor(step.color);
        a.el.style.setProperty("--ss-c", a.color);
      }
      if (step.size) {
        a.scale = clamp(step.size, 0.55, 1.85, a.scale);
        a.el.style.setProperty("--ss-scale", String(a.scale));
      }
      if (step.label !== undefined) {
        const vis = a.el.firstElementChild;
        if (a.kind === "math" && vis) {
          renderMathInto(vis, step.label);
        } else if (vis && !vis.classList.contains("ss-eye") && !vis.classList.contains("ss-plant") && !vis.classList.contains("ss-wave") && !vis.classList.contains("ss-plot")) {
          const inner = vis.querySelector?.(".ss-atom-core") || vis;
          inner.textContent = String(step.label).slice(0, 20);
        }
        const cap = a.el.querySelector(".ss-cap");
        if (cap) cap.textContent = String(step.label).slice(0, 26);
      }
      if (step.sub !== undefined) {
        let sub = a.el.querySelector(".ss-sub");
        if (!sub) { sub = document.createElement("div"); sub.className = "ss-sub"; a.el.appendChild(sub); }
        sub.textContent = String(step.sub).slice(0, 30);
      }
      if (window.anime) {
        window.anime({ targets: a.el, translateX: "-50%", translateY: "-50%", scale: [a.scale * 1.15, a.scale], duration: 340, easing: "easeOutBack" });
      }
      return;
    }

    if (op === "connect") {
      const from = String(step.from || "");
      const to = String(step.to || "");
      if (!actors.has(from) || !actors.has(to)) return;
      const id = String(step.id || `${from}->${to}`).slice(0, 48);
      if (links.has(id)) {
        const old = links.get(id);
        old.path.remove(); old.text?.remove();
        links.delete(id);
      }
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", resolveColor(step.color || "cream"));
      path.setAttribute("stroke-opacity", "0.78");
      path.setAttribute("stroke-width", "2");
      if (step.dashed) path.setAttribute("stroke-dasharray", "6 6");
      path.setAttribute("marker-end", "url(#ss-arrow)");
      linkSvg.appendChild(path);
      let text = null;
      if (step.label) {
        text = document.createElementNS(SVG_NS, "text");
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("fill", "#f6efe3");
        text.setAttribute("font-size", "11");
        text.setAttribute("font-family", "ui-monospace, monospace");
        text.textContent = String(step.label).slice(0, 20);
        linkSvg.appendChild(text);
      }
      links.set(id, { path, text, from, to });
      redrawLinksLive();
      notifyActive();
      return;
    }

    if (op === "pulse") {
      const a = actors.get(String(step.id || ""));
      if (!a) return;
      if (window.anime) {
        window.anime({
          targets: a.el,
          translateX: "-50%",
          translateY: "-50%",
          scale: [a.scale, a.scale * 1.18, a.scale],
          duration: 620,
          loop: 2,
          easing: "easeInOutSine",
        });
      }
      return;
    }

    if (op === "remove") {
      const id = String(step.id || "");
      const a = actors.get(id);
      if (!a) return;
      if (window.anime) {
        window.anime({
          targets: a.el,
          translateX: "-50%",
          translateY: "-50%",
          scale: 0.35,
          opacity: 0,
          duration: 320,
          easing: "easeInCubic",
          complete: () => { a.el.remove(); actors.delete(id); redrawLinksLive(); notifyActive(); },
        });
      } else {
        a.el.remove(); actors.delete(id); redrawLinksLive(); notifyActive();
      }
      return;
    }

    if (op === "sprout_point") {
      const a = actors.get(String(step.id || ""));
      const p = a
        ? { x: parseFloat(a.el.style.left) || toPx(a.x, a.y).x, y: parseFloat(a.el.style.top) || toPx(a.x, a.y).y }
        : toPx(step.x, step.y);
      pointAt?.(p.x, p.y, clamp(step.ms, 800, 4200, 2600));
      return;
    }

    if (op === "sprout_move") {
      const p = toPx(clamp(step.x, 0.14, 0.86, 0.5), clamp(step.y, 0.16, 0.62, 0.22));
      moveSprout?.(p.x, p.y);
      return;
    }

    if (op === "sfx") {
      const allowed = new Set(["tap", "select", "toggle", "chem_pop", "step_clear", "fanfare"]);
      if (allowed.has(step.name)) playSfx?.(step.name);
    }
  }

  async function run(steps) {
    if (!Array.isArray(steps) || !steps.length) return;
    await ensureAnime().catch(() => {});
    const myToken = ++runToken;
    const list = steps.slice(0, SUBJECT_TOOL_SCHEMA.maxStepsPerRun);
    for (let i = 0; i < list.length; i++) {
      if (myToken !== runToken) return;
      const raw = list[i];
      if (raw?.op === "wait") {
        await new Promise((r) => setTimeout(r, clamp(raw.ms, 100, 2200, 450)));
        continue;
      }
      execStep(raw);
      const next = list[i + 1];
      if (raw?.op === "move" && next?.op === "move" && next?.id === raw?.id) {
        await new Promise((r) => setTimeout(r, clamp(raw.ms, 220, 2200, 680)));
      } else if (raw?.op === "spawn" || raw?.op === "move") {
        await new Promise((r) => setTimeout(r, 140));
      }
    }
  }

  function repositionAll() {
    for (const a of actors.values()) clampActorToSafeZone(a);
    redrawLinksLive();
  }
  window.addEventListener("resize", repositionAll);

  return {
    run,
    clear,
    applyLayout,
    layoutTemplates: LAYOUT_TEMPLATES,
    execStep,
    stopPhysics,
    cancel: () => { runToken++; stopPhysics(); },
    isActive: () => actors.size > 0 || links.size > 0 || !!activeFullBleed,
    schema: SUBJECT_TOOL_SCHEMA,
  };
}
