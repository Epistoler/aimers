// AIMERS Extensible Lesson Tool Registry (shared by Player, AI Generator, and Ask AIMERS).
// Teachers and developers can add a new subject tool via `registerTool(def)` without rewriting the player.
// Each tool owns a documented inputSchema, deterministic validator, capabilities, and pluggable
// render hints so AIMERS always owns executable code, visual style (AIMERS_THEME), and scoring.

const REGISTRY = new Map();

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isStr = (x, max = 300) => typeof x === "string" && x.trim().length > 0 && x.length <= max;
const isNum = (x, min = -1e4, max = 1e4) => typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;
const isUnsafe = (s) => typeof s === "string" && /<\s*script|javascript:|onerror\s*=|onload\s*=/i.test(s);

/**
 * Register a reusable AIMERS lesson/tutor tool.
 * Required fields: id, subject, title, description, inputSchema, validate(params),
 * capabilities ({ engine, fallback2d, touch, keyboard, tutorCallable }), renderMode.
 */
export function registerTool(def) {
  if (!isObj(def) || !/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(def.id || "")) {
    throw new Error(`Invalid tool id "${def?.id}". Use "subject.tool_name".`);
  }
  if (!isStr(def.subject, 40) || !isStr(def.title, 100) || !isStr(def.description, 320)) {
    throw new Error(`Tool "${def.id}" needs subject, title, and description.`);
  }
  if (!isObj(def.inputSchema) || typeof def.validate !== "function") {
    throw new Error(`Tool "${def.id}" needs inputSchema and validate(params).`);
  }
  const frozen = Object.freeze({
    id: def.id,
    subject: def.subject,
    title: def.title,
    description: def.description,
    renderMode: def.renderMode || "story-2d",
    motionPreset: def.motionPreset || "hero_settle",
    sceneKind: def.sceneKind || "object_stage",
    capabilities: Object.freeze({
      engine: true,
      fallback2d: true,
      touch: true,
      keyboard: true,
      tutorCallable: false,
      ...(def.capabilities || {}),
    }),
    inputSchema: def.inputSchema,
    validate: def.validate,
    toMiniActivity: typeof def.toMiniActivity === "function" ? def.toMiniActivity : null,
    renderFallback: typeof def.renderFallback === "function" ? def.renderFallback : null,
    renderEngine: typeof def.renderEngine === "function" ? def.renderEngine : null,
  });
  REGISTRY.set(def.id, frozen);
  return frozen;
}

export function getTool(id) {
  return REGISTRY.get(id) || null;
}

export function listTools(subject) {
  const all = [...REGISTRY.values()];
  return subject ? all.filter((t) => t.subject === subject || t.subject === "shared") : all;
}

export function validateToolCall(toolId, params = {}) {
  const tool = getTool(toolId);
  if (!tool) return [`Unknown tool "${toolId}".`];
  if (!isObj(params)) return [`Tool "${toolId}" params must be an object.`];
  const serialized = JSON.stringify(params);
  if (serialized.length > 24000) return [`Tool "${toolId}" params exceed 24 KB.`];
  if (isUnsafe(serialized)) return [`Tool "${toolId}" params contain unsafe markup.`];
  return tool.validate(params) || [];
}

export function buildToolMiniActivity(toolId, params = {}, meta = {}) {
  const errs = validateToolCall(toolId, params);
  if (errs.length) return { error: errs.join(" · "), activity: null };
  const tool = getTool(toolId);
  if (!tool.capabilities.tutorCallable || !tool.toMiniActivity) {
    return { error: `Tool "${toolId}" is not enabled for temporary tutor activities.`, activity: null };
  }
  const activity = tool.toMiniActivity(params, meta);
  const sfxDefault = {
    "science.molecule_group": "chem_pop",
    "maths.function_plot": "whoosh",
    "geography.runoff_compare": "water_splash",
    "history.route_reveal_3d": "step_clear",
  }[toolId];
  const allowedSfx = globalThis.AimersScene3D?.ALLOWED_SFX || [];
  if (meta.soundEffect && (!allowedSfx.length || allowedSfx.includes(meta.soundEffect))) {
    activity.soundEffect = meta.soundEffect;
  } else if (!activity.soundEffect && sfxDefault) {
    activity.soundEffect = sfxDefault;
  }
  return { error: null, activity };
}

export function describeToolsForPrompt() {
  return [...REGISTRY.values()].map((t) => ({
    id: t.id,
    subject: t.subject,
    title: t.title,
    description: t.description,
    sceneKind: t.sceneKind,
    motionPreset: t.motionPreset,
    tutorCallable: t.capabilities.tutorCallable,
    inputSchema: t.inputSchema,
  }));
}

// ============================================================================
// Built-in Subject Tools (History, Geography, Science, Mathematics)
// ============================================================================

// ---------- HISTORY ----------
registerTool({
  id: "history.map_figures",
  subject: "history",
  title: "Map Figures & Route",
  description: "Place 2D vector figures on a real attributed map and walk them along documented route stops with tappable pins.",
  renderMode: "phaser-2d-map",
  motionPreset: "map_focus",
  sceneKind: "story_stage",
  capabilities: { engine: true, fallback2d: true, touch: true, keyboard: true, tutorCallable: false },
  inputSchema: {
    type: "object",
    required: ["mapId", "routeProgress"],
    properties: {
      mapId: { enum: ["gujarat-salt-march", "narmada-watershed"] },
      mapLayers: { type: "array", items: { enum: ["coast", "rivers", "basin", "route", "places", "labels"] } },
      cameraMode: { enum: ["wide", "focus"] },
      routeProgress: { type: "array", minItems: 2, maxItems: 2 },
    },
  },
  validate: (p) => {
    const e = [];
    if (!["gujarat-salt-march", "narmada-watershed"].includes(p.mapId)) e.push("Unknown mapId.");
    if (!Array.isArray(p.routeProgress) || p.routeProgress.length !== 2 || !p.routeProgress.every((n) => isNum(n, 0, 1))) e.push("routeProgress must be [from, to] in 0..1.");
    return e;
  },
});

registerTool({
  id: "history.illustrated_event",
  subject: "history",
  title: "Illustrated Historical Moment",
  description: "Render a short editorial 2D reconstruction showing everyday context or a pivotal event, clearly labelled as a reconstruction.",
  renderMode: "phaser-2d-illustrated",
  motionPreset: "hero_settle",
  sceneKind: "story_stage",
  capabilities: { engine: true, fallback2d: true, touch: false, keyboard: true, tutorCallable: true },
  inputSchema: {
    type: "object",
    required: ["illustration"],
    properties: {
      illustration: { enum: ["salt_everyday", "salt_tax", "dandi_act"] },
      caption: { type: "string", maxLength: 260 },
      badge: { type: "string", maxLength: 100 },
    },
  },
  validate: (p) => {
    const e = [];
    if (!["salt_everyday", "salt_tax", "dandi_act"].includes(p.illustration)) e.push("Unknown illustration preset.");
    if (p.caption !== undefined && !isStr(p.caption, 260)) e.push("Invalid caption.");
    return e;
  },
  toMiniActivity: (p, meta) => ({
    id: meta.id || "tutor-salt-contrast",
    title: meta.title || "Salt: Everyday Need vs Tax",
    summary: meta.summary || "Compare why taxing an everyday essential created a shared grievance across India.",
    accent: "sky",
    tool: "history.illustrated_event",
    scene: {
      kind: "story_stage",
      mapAttribution: "Illustrated reconstruction — separate from historical primary sources.",
      beats: [
        { id: "cmp_everyday", layer: "illustrated", illustration: "salt_everyday", badge: "Illustrated reconstruction · Tutor recap", caption: "Every household depended on salt daily to cook and preserve food.", durationMs: 2200 },
        { id: "cmp_tax", layer: "illustrated", illustration: p.illustration || "salt_tax", badge: "Illustrated reconstruction · Tutor recap", caption: p.caption || "The colonial monopoly taxed that daily essential, making it a shared symbol of protest.", durationMs: 2600 },
      ],
    },
    controls: [],
    checks: [],
  }),
});

registerTool({
  id: "history.route_reveal_3d",
  subject: "history",
  title: "3D Route & Beacon Reveal",
  description: "Purposeful Phaser World3D spatial reveal: elevated coastline plane, glowing milestone beacons, curved light-pulse arc, and expanding shockwave ring.",
  renderMode: "phaser-world3d",
  motionPreset: "reveal_3d",
  sceneKind: "story_stage",
  capabilities: { engine: true, fallback2d: true, touch: true, keyboard: true, tutorCallable: true },
  inputSchema: {
    type: "object",
    required: ["mapId"],
    properties: {
      mapId: { enum: ["gujarat-salt-march", "narmada-watershed"] },
      highlightPlaceId: { type: "string", maxLength: 48 },
      caption: { type: "string", maxLength: 260 },
    },
  },
  validate: (p) => {
    const e = [];
    if (!["gujarat-salt-march", "narmada-watershed"].includes(p.mapId)) e.push("Unknown mapId.");
    if (p.highlightPlaceId !== undefined && !isStr(p.highlightPlaceId, 48)) e.push("Invalid highlightPlaceId.");
    return e;
  },
  toMiniActivity: (p, meta) => ({
    id: meta.id || "tutor-route-3d-arc",
    title: meta.title || "3D Route Pulse: Sabarmati → Dandi",
    summary: meta.summary || "See the 240-mile march rise in 3D space with glowing milestone beacons from Sabarmati to Dandi.",
    accent: "sky",
    tool: "history.route_reveal_3d",
    scene: {
      kind: "story_stage",
      mapAttribution: "Map coastline & rivers: Natural Earth 1:10m (public domain). Documented 1930 route plotted in 3D.",
      beats: [{
        id: "route_arc_mini",
        layer: "reveal_3d",
        mapId: p.mapId || "gujarat-salt-march",
        mapLayers: ["coast", "rivers", "route", "places"],
        routeProgress: [0, 1],
        highlightPlaceId: p.highlightPlaceId || "dandi",
        badge: "3D Spatial Reveal · Tutor mini-activity",
        caption: p.caption || "Sabarmati (12 Mar 1930) connected across coastal Gujarat to Dandi (6 Apr 1930).",
        durationMs: 2800,
      }],
    },
    controls: [],
    checks: [],
  }),
});

registerTool({
  id: "history.evidence_reveal",
  subject: "history",
  title: "Location Evidence Reveal",
  description: "Reveal sourced primary/adapted historical evidence at a map stop with separate cartographic and historical citations.",
  renderMode: "dom-overlay",
  motionPreset: "hero_settle",
  sceneKind: "story_stage",
  capabilities: { engine: true, fallback2d: true, touch: true, keyboard: true, tutorCallable: false },
  inputSchema: {
    type: "object",
    required: ["placeId", "title", "text", "citation"],
    properties: {
      placeId: { type: "string", maxLength: 48 },
      title: { type: "string", maxLength: 90 },
      text: { type: "string", maxLength: 420 },
      citation: { type: "string", maxLength: 200 },
    },
  },
  validate: (p) => {
    const e = [];
    if (!isStr(p.placeId, 48)) e.push("placeId required.");
    if (!isStr(p.title, 90)) e.push("title required.");
    if (!isStr(p.text, 420)) e.push("text required.");
    if (!isStr(p.citation, 200)) e.push("citation required.");
    return e;
  },
});

// ---------- GEOGRAPHY ----------
registerTool({
  id: "geography.map_layers",
  subject: "geography",
  title: "Watershed Map Layers",
  description: "Reveal attributed Natural Earth coastline, real river centerlines, and explicitly labelled schematic basin divide.",
  renderMode: "phaser-2d-map",
  motionPreset: "map_focus",
  sceneKind: "story_stage",
  capabilities: { engine: true, fallback2d: true, touch: true, keyboard: true, tutorCallable: false },
  inputSchema: {
    type: "object",
    required: ["mapId", "mapLayers"],
    properties: {
      mapId: { enum: ["narmada-watershed", "gujarat-salt-march"] },
      mapLayers: { type: "array", minItems: 1, maxItems: 6 },
    },
  },
  validate: (p) => {
    const e = [];
    if (!["narmada-watershed", "gujarat-salt-march"].includes(p.mapId)) e.push("Unknown mapId.");
    if (!Array.isArray(p.mapLayers) || !p.mapLayers.length) e.push("mapLayers required.");
    return e;
  },
});

registerTool({
  id: "geography.river_trace",
  subject: "geography",
  title: "Real River Trace",
  description: "Animate a glowing raindrop tracing a real Natural Earth river centerline from highland source to estuary.",
  renderMode: "phaser-2d-map",
  motionPreset: "map_focus",
  sceneKind: "story_stage",
  capabilities: { engine: true, fallback2d: true, touch: true, keyboard: true, tutorCallable: false },
  inputSchema: {
    type: "object",
    required: ["mapId"],
    properties: {
      mapId: { enum: ["narmada-watershed"] },
      routeProgress: { type: "array", minItems: 2, maxItems: 2 },
    },
  },
  validate: (p) => (p.mapId === "narmada-watershed" ? [] : ["river_trace requires narmada-watershed."]),
});

registerTool({
  id: "geography.terrain_cutaway",
  subject: "geography",
  title: "Illustrated Terrain Cutaway",
  description: "Illustrated soil, subsoil, and bedrock cutaway showing infiltration vs surface runoff under replayable rainfall and land cover.",
  renderMode: "phaser-2d-illustrated",
  motionPreset: "hero_settle",
  sceneKind: "story_stage",
  capabilities: { engine: true, fallback2d: true, touch: true, keyboard: true, tutorCallable: false },
  inputSchema: {
    type: "object",
    required: ["vegetation", "rainMm"],
    properties: {
      vegetation: { enum: ["barren", "sparse", "dense"] },
      soil: { enum: ["clay", "loam", "sandy"] },
      slope: { enum: ["gentle", "moderate", "steep"] },
      rainMm: { type: "number", minimum: 0, maximum: 120 },
    },
  },
  validate: (p) => {
    const e = [];
    if (!["barren", "sparse", "dense"].includes(p.vegetation)) e.push("Invalid vegetation.");
    if (!isNum(p.rainMm, 0, 120)) e.push("rainMm must be 0..120.");
    return e;
  },
});

registerTool({
  id: "geography.runoff_compare",
  subject: "geography",
  title: "Two-Slope Runoff Compare",
  description: "Compare two slopes side by side under the exact same rainfall to show how vegetation, soil, and slope alter infiltration and runoff (simplified model).",
  renderMode: "phaser-world3d",
  motionPreset: "hero_settle",
  sceneKind: "watershed_stage",
  capabilities: { engine: true, fallback2d: true, touch: true, keyboard: true, tutorCallable: true },
  inputSchema: {
    type: "object",
    properties: {
      rainfall: { type: "number", minimum: 20, maximum: 120 },
      leftLabel: { type: "string", maxLength: 60 },
      rightLabel: { type: "string", maxLength: 60 },
      leftVegetation: { enum: ["barren", "sparse", "dense"] },
      rightVegetation: { enum: ["barren", "sparse", "dense"] },
    },
  },
  validate: (p) => {
    const e = [];
    if (p.rainfall !== undefined && !isNum(p.rainfall, 20, 120)) e.push("rainfall must be 20..120.");
    return e;
  },
  toMiniActivity: (p, meta) => ({
    id: meta.id || "tutor-runoff-two-slopes",
    title: meta.title || "Two Slopes, Same Rain",
    summary: meta.summary || "Simplified model: both slopes get the exact same rain. Toggle vegetation to watch runoff fall.",
    accent: "sage",
    tool: "geography.runoff_compare",
    scene: {
      kind: "watershed_stage",
      initialRainfall: p.rainfall ?? 75,
      compareMode: true,
      leftLandscape: { label: p.leftLabel || "Bare slope", vegetation: p.leftVegetation || "barren", soil: "loam", slope: "moderate" },
      rightLandscape: { label: p.rightLabel || "Green slope", vegetation: p.rightVegetation || "dense", soil: "loam", slope: "moderate" },
      modelNote: "Simplified classroom model (illustrative units, not field measurements): shows relative infiltration vs surface runoff under identical rainfall.",
      camera: { pos: [0.1, 1.9, 9.6], target: [0, -0.05, 0], fov: 40 },
      particles: { count: 18, spread: 12 },
    },
    controls: [
      { id: "mini_veg", kind: "toggle", param: "vegetation", label: "Right slope", options: [{ label: "Bare", value: "barren" }, { label: "Sparse", value: "sparse" }, { label: "Dense", value: "dense" }] },
      { id: "mini_rain", kind: "slider", param: "rainfall", label: "Rainfall", min: 20, max: 120, step: 5 },
    ],
    checks: [],
  }),
});

// ---------- SCIENCE ----------
registerTool({
  id: "science.molecule_group",
  subject: "science",
  title: "Molecule Group & Balance",
  description: "Assemble 3D molecule groups in Phaser World3D, tap individual atoms, adjust whole-molecule coefficients, compare formulas side by side, and check equation balance.",
  renderMode: "phaser-world3d",
  motionPreset: "hero_settle",
  sceneKind: "equation_stage",
  capabilities: { engine: true, fallback2d: true, touch: true, keyboard: true, tutorCallable: true },
  inputSchema: {
    type: "object",
    properties: {
      mode: { enum: ["balance", "compare"] },
      reactants: { type: "array", minItems: 1, maxItems: 4 },
      products: { type: "array", minItems: 1, maxItems: 4 },
      compareFormulas: { type: "array", minItems: 2, maxItems: 2 },
    },
  },
  validate: (p) => {
    const e = [];
    if (p.mode !== undefined && !["balance", "compare"].includes(p.mode)) e.push("mode must be balance or compare.");
    if (p.compareFormulas !== undefined && (!Array.isArray(p.compareFormulas) || p.compareFormulas.length !== 2)) e.push("compareFormulas needs 2 formulas.");
    return e;
  },
  toMiniActivity: (p, meta) => ({
    id: meta.id || "water-vs-peroxide-compare",
    title: meta.title || "Water vs peroxide",
    summary: meta.summary || "Changing a subscript adds an extra oxygen atom inside the same molecule — turning water (H₂O) into peroxide (H₂O₂).",
    accent: "teal",
    tool: "science.molecule_group",
    scene: {
      kind: "object_stage",
      preset: "side_by_side_compare",
      compare: { formulas: p.compareFormulas || ["H2O", "H2O2"] },
      variables: { mode: 1, count: 1 },
      objects: [{ type: "sphere", pos: [0, 0, 0], scale: 0.1, role: "muted", opacity: 0.05 }],
      camera: { pos: [0, 0.85, 8.2], target: [0, 0.05, 0], fov: 40 },
      particles: { count: 24, spread: 12 },
    },
    controls: [],
    checks: [],
  }),
});

// ---------- MATHEMATICS ----------
registerTool({
  id: "maths.function_plot",
  subject: "mathematics",
  title: "Interactive Function Plot",
  description: "Plot a quadratic in Phaser World3D, let students drag the curve vertically or step via keyboard, and highlight x-intercepts and vertex features.",
  renderMode: "phaser-world3d",
  motionPreset: "hero_settle",
  sceneKind: "function_stage",
  capabilities: { engine: true, fallback2d: true, touch: true, keyboard: true, tutorCallable: true },
  inputSchema: {
    type: "object",
    properties: {
      a: { type: "number", minimum: -5, maximum: 5 },
      b: { type: "number", minimum: -12, maximum: 12 },
      c: { type: "number", minimum: -12, maximum: 12 },
    },
  },
  validate: (p) => {
    const e = [];
    if (p.a !== undefined && !isNum(p.a, -5, 5)) e.push("a out of bounds.");
    if (p.b !== undefined && !isNum(p.b, -12, 12)) e.push("b out of bounds.");
    if (p.c !== undefined && !isNum(p.c, -12, 12)) e.push("c out of bounds.");
    return e;
  },
  toMiniActivity: (p, meta) => ({
    id: meta.id || "parabola-roots-guide",
    title: meta.title || "Watch the roots meet",
    summary: meta.summary || "Move the curve gently toward c = 0. When the vertex touches y = 0, both roots merge into one.",
    accent: "amber",
    tool: "maths.function_plot",
    scene: {
      kind: "function_stage",
      expression: { kind: "quadratic", a: p.a ?? 1, b: p.b ?? 0, c: p.c ?? -4 },
      xRange: [-4, 4],
      yRange: [-5.5, 5.5],
      stageDepth: 0.72,
      showRoots: true,
      showVertex: true,
      draggable: true,
      camera: { pos: [0.3, 2.2, 9.0], target: [0, 0.05, 0], fov: 40 },
      particles: { count: 24, spread: 13 },
    },
    controls: [
      { id: "mini_c", kind: "toggle", param: "c", label: "Try", options: [{ label: "c = −4", value: -4 }, { label: "c = 0", value: 0 }, { label: "c = +2", value: 2 }] },
    ],
    checks: [],
  }),
});

export const AimersToolRegistry = Object.freeze({
  registerTool,
  getTool,
  listTools,
  validateToolCall,
  buildToolMiniActivity,
  describeToolsForPrompt,
});

// Expose globally for non-module scripts / scene3d-tests if imported in browser.
if (typeof globalThis !== "undefined") {
  globalThis.AimersToolRegistry = AimersToolRegistry;
}
