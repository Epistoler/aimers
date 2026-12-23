/* AIMERS 3D Lesson Scene Contract v2 (backward-compatible with v1 envelopes).
 * Scene-first format: students learn by acting directly on the 3D stage
 * (tap, move, compare, reveal, sequence) with minimal floating prompts.
 * Declarative JSON only: no HTML, no scripts, no URLs, no eval.
 */
(function (root) {
  "use strict";

  const FORMAT = "aimers-3d-v2";
  const LEGACY_FORMAT = "aimers-3d-v1";
  const VERSION = 2;
  const PHASES = ["Engage", "Explore", "Explain", "Elaborate", "Evaluate"];
  const SCENE_KINDS = ["equation_stage", "function_stage", "object_stage", "timeline_stage", "watershed_stage", "story_stage"];
  const ALLOWED_MAPS = ["gujarat-salt-march", "narmada-watershed"];
  const ALLOWED_ENGINES = ["phaser-world3d", "webgl-lite", "fallback-2d"];
  const ALLOWED_THEMES = ["abstract-motion-v1"];
  const ALLOWED_SFX = ["tap", "select", "toggle", "correct", "wrong", "combo", "xp", "step_clear", "fanfare", "whoosh", "footstep", "water_splash", "chem_pop", "paper_flip"];
  const STORY_LAYERS = ["illustrated", "map", "cross_section", "reveal_3d"];
  const STORY_ILLUSTRATIONS = ["salt_everyday", "salt_tax", "dandi_act"];
  const FIGURE_POSES = ["walker", "leader_walk", "march_group", "dandi_bend", "family_salt", "tax_barrier", "farmer_bare", "farmer_green"];
  const ACTION_TYPES = ["tap", "move", "compare", "reveal", "sequence"];
  const OBJECT_TYPES = ["sphere", "box", "cylinder", "torus", "octahedron", "icosahedron", "ring", "line"];
  const COLOR_ROLES = ["accent", "neutral", "warm", "muted", "caution", "good"];
  const CONTROL_KINDS = ["equation_coeffs", "slider", "toggle", "action_button"];
  const CHECK_TYPES = [
    "choice", "numeric", "equation_balance", "parameter_target", "order",
    "tap_all", "tap_target", "drag_target", "sequence_order", "reason", "evidence_reason", "map_tap",
  ];

  const ACCENTS = Object.freeze({
    teal:   Object.freeze({ name: "teal",   hex: "#4fd1c5", rgb: [0.310, 0.820, 0.773], bgTint: "#0b1819", soft: "#1e4442", rim: "#b7f7f0" }),
    amber:  Object.freeze({ name: "amber",  hex: "#f2b35e", rgb: [0.949, 0.702, 0.369], bgTint: "#19130c", soft: "#574020", rim: "#ffe0b0" }),
    sky:    Object.freeze({ name: "sky",    hex: "#7ec4f2", rgb: [0.494, 0.769, 0.949], bgTint: "#0b141d", soft: "#244761", rim: "#c4e7ff" }),
    violet: Object.freeze({ name: "violet", hex: "#b7a0f6", rgb: [0.718, 0.627, 0.965], bgTint: "#130f1e", soft: "#403463", rim: "#e0d5ff" }),
    sage:   Object.freeze({ name: "sage",   hex: "#8fd49b", rgb: [0.561, 0.831, 0.608], bgTint: "#0d1811", soft: "#2f5236", rim: "#cbf0d1" }),
  });

  const MASS = Object.freeze({
    H: 1, He: 4, Li: 7, Be: 9, B: 11, C: 12, N: 14, O: 16, F: 19, Ne: 20,
    Na: 23, Mg: 24, Al: 27, Si: 28, P: 31, S: 32, Cl: 35.5, Ar: 40, K: 39, Ca: 40,
    Fe: 56, Cu: 63.5, Zn: 65, Br: 80, Ag: 108, I: 127, Ba: 137, Pb: 207,
  });

  const RADII = Object.freeze({
    H: 0.25, O: 0.36, C: 0.35, N: 0.34, Cl: 0.42, S: 0.42, Na: 0.46, Mg: 0.44,
    Al: 0.43, Ca: 0.48, Fe: 0.43, Cu: 0.42, Zn: 0.42, Ag: 0.45, Ba: 0.50, Pb: 0.48,
  });

  const SUB_DIGITS = "₀₁₂₃₄₅₆₇₈₉";
  const formatSubscripts = (formula) => String(formula).replace(/\d/g, (d) => SUB_DIGITS[Number(d)]);

  function parseFormula(formula) {
    if (typeof formula !== "string" || !formula || formula.length > 60) {
      throw new Error("Invalid chemical formula.");
    }
    let i = 0;
    function group(depth) {
      if (depth > 5) throw new Error("Formula nesting too deep.");
      const counts = {};
      while (i < formula.length && formula[i] !== ")") {
        let part;
        if (formula[i] === "(") {
          i++;
          part = group(depth + 1);
          if (formula[i] !== ")") throw new Error("Unclosed group in " + formula);
          i++;
        } else {
          const m = /^[A-Z][a-z]?/.exec(formula.slice(i));
          if (!m || !Object.prototype.hasOwnProperty.call(MASS, m[0])) {
            throw new Error("Unsupported element in " + formula);
          }
          i += m[0].length;
          part = { [m[0]]: 1 };
        }
        const n = /^\d+/.exec(formula.slice(i));
        let k = 1;
        if (n) {
          i += n[0].length;
          k = Number(n[0]);
          if (k < 1 || k > 40 || /^0/.test(n[0])) throw new Error("Invalid subscript in " + formula);
        }
        for (const el of Object.keys(part)) {
          counts[el] = (counts[el] || 0) + part[el] * k;
          if (counts[el] > 200) throw new Error("Too many atoms in " + formula);
        }
      }
      if (!Object.keys(counts).length) throw new Error("Empty formula group.");
      return counts;
    }
    const res = group(0);
    if (i !== formula.length) throw new Error("Unexpected closing parenthesis in " + formula);
    return res;
  }

  function gcd(a, b) {
    let x = Math.abs(Math.round(a));
    let y = Math.abs(Math.round(b));
    while (y) { const t = x % y; x = y; y = t; }
    return x || 1;
  }

  function equationState(reactants, products, coeffs) {
    const total = reactants.length + products.length;
    if (!Array.isArray(coeffs) || coeffs.length !== total) {
      throw new Error("Coefficient count does not match equation.");
    }
    const left = {}, right = {};
    const add = (target, f, c) => {
      const atoms = parseFormula(f);
      for (const [el, n] of Object.entries(atoms)) target[el] = (target[el] || 0) + n * c;
    };
    [...reactants, ...products].forEach((f, idx) => {
      const c = coeffs[idx];
      if (!Number.isInteger(c) || c < 1 || c > 20) throw new Error("Coefficients must be integers 1–20.");
      add(idx < reactants.length ? left : right, f, c);
    });
    const elements = [...new Set([...Object.keys(left), ...Object.keys(right)])];
    const mass = (map) => Object.entries(map).reduce((s, [el, n]) => s + MASS[el] * n, 0);
    const balanced = elements.every((el) => (left[el] || 0) === (right[el] || 0));
    const factor = coeffs.reduce((acc, c) => gcd(acc, c), 0);
    const simplest = balanced && factor === 1;
    const perElement = elements.map((el) => ({
      element: el,
      left: left[el] || 0,
      right: right[el] || 0,
      matched: (left[el] || 0) === (right[el] || 0),
    }));
    return {
      left, right, elements, perElement,
      massLeft: mass(left), massRight: mass(right),
      balanced, simplest, gcd: factor,
    };
  }

  function tokenizeFormula(formula) {
    const tokens = [];
    const re = /([A-Z][a-z]?|[()])(\d*)/g;
    let m;
    while ((m = re.exec(formula))) {
      tokens.push({ symbol: m[1], subscript: m[2] ? Number(m[2]) : null });
    }
    return tokens;
  }

  function moleculeTemplate(formula) {
    const atoms = [], bonds = [];
    const counts = parseFormula(formula);
    const entries = Object.entries(counts);
    const radiusOf = (el) => RADII[el] || 0.36;

    if (formula === "H2") {
      atoms.push({ element: "H", x: -0.26, y: 0, z: 0, r: 0.25 }, { element: "H", x: 0.26, y: 0, z: 0, r: 0.25 });
      bonds.push({ a: 0, b: 1, order: 1 });
    } else if (formula === "O2") {
      atoms.push({ element: "O", x: -0.34, y: 0, z: 0, r: 0.34 }, { element: "O", x: 0.34, y: 0, z: 0, r: 0.34 });
      bonds.push({ a: 0, b: 1, order: 2 });
    } else if (formula === "H2O") {
      atoms.push(
        { element: "O", x: 0, y: 0.14, z: 0, r: 0.34 },
        { element: "H", x: -0.44, y: -0.20, z: 0.08, r: 0.24 },
        { element: "H", x: 0.44, y: -0.20, z: -0.06, r: 0.24 },
      );
      bonds.push({ a: 0, b: 1, order: 1 }, { a: 0, b: 2, order: 1 });
    } else if (formula === "H2O2") {
      atoms.push(
        { element: "O", x: -0.30, y: 0.06, z: 0.05, r: 0.33 },
        { element: "O", x: 0.30, y: -0.06, z: -0.05, r: 0.33 },
        { element: "H", x: -0.64, y: -0.26, z: 0.12, r: 0.22 },
        { element: "H", x: 0.64, y: 0.26, z: -0.12, r: 0.22 },
      );
      bonds.push({ a: 0, b: 1, order: 1 }, { a: 0, b: 2, order: 1 }, { a: 1, b: 3, order: 1 });
    } else if (formula === "CO2") {
      atoms.push(
        { element: "C", x: 0, y: 0, z: 0, r: 0.33 },
        { element: "O", x: -0.62, y: 0, z: 0, r: 0.32 },
        { element: "O", x: 0.62, y: 0, z: 0, r: 0.32 },
      );
      bonds.push({ a: 0, b: 1, order: 2 }, { a: 0, b: 2, order: 2 });
    } else if (formula === "MgO") {
      atoms.push({ element: "Mg", x: -0.32, y: 0, z: 0, r: 0.38 }, { element: "O", x: 0.32, y: 0, z: 0, r: 0.33 });
      bonds.push({ a: 0, b: 1, order: 1 });
    } else {
      const list = [];
      for (const [el, n] of entries) for (let i = 0; i < Math.min(n, 12); i++) list.push(el);
      if (list.length === 1) {
        atoms.push({ element: list[0], x: 0, y: 0, z: 0, r: radiusOf(list[0]) * 0.92 });
      } else if (list.length === 2) {
        const d = (radiusOf(list[0]) + radiusOf(list[1])) * 0.56;
        atoms.push(
          { element: list[0], x: -d, y: 0, z: 0, r: radiusOf(list[0]) * 0.85 },
          { element: list[1], x: d, y: 0, z: 0, r: radiusOf(list[1]) * 0.85 },
        );
        bonds.push({ a: 0, b: 1, order: 1 });
      } else {
        const ringR = Math.min(0.68, 0.34 + list.length * 0.04);
        list.forEach((el, idx) => {
          if (idx === 0) atoms.push({ element: el, x: 0, y: 0, z: 0, r: Math.min(0.36, radiusOf(el) * 0.88) });
          else {
            const ang = ((idx - 1) / (list.length - 1)) * Math.PI * 2 + 0.35;
            atoms.push({
              element: el, x: Math.cos(ang) * ringR, y: Math.sin(ang) * ringR * 0.65, z: ((idx % 2) * 2 - 1) * 0.16,
              r: Math.min(0.3, radiusOf(el) * 0.78),
            });
            bonds.push({ a: 0, b: idx, order: 1 });
          }
        });
      }
    }
    return { formula, display: formatSubscripts(formula), atoms, bonds };
  }

  function quadraticInfo(a, b, c) {
    const eps = 1e-9;
    if (Math.abs(a) < eps) {
      if (Math.abs(b) < eps) return { kind: "constant", discriminant: 0, roots: [], nature: "none", vertex: null };
      return { kind: "linear", discriminant: b * b, roots: [-c / b], nature: "one", vertex: null };
    }
    const D = b * b - 4 * a * c;
    const vx = -b / (2 * a);
    const vy = a * vx * vx + b * vx + c;
    let roots = [], nature = "none";
    if (Math.abs(D) < 1e-6) {
      roots = [Number(vx.toFixed(4))];
      nature = "one";
    } else if (D > 0) {
      const sq = Math.sqrt(D);
      const r1 = (-b - sq) / (2 * a), r2 = (-b + sq) / (2 * a);
      roots = [Math.min(r1, r2), Math.max(r1, r2)].map((v) => Number(v.toFixed(4)));
      nature = "two";
    }
    return {
      kind: "quadratic", a, b, c,
      discriminant: Number(D.toFixed(4)), nature, roots,
      vertex: { x: Number(vx.toFixed(4)), y: Number(vy.toFixed(4)) },
      eval: (x) => a * x * x + b * x + c,
    };
  }

  function watershedInfo(rainfallMm) {
    const r = Math.max(0, Math.min(120, Number(rainfallMm) || 0));
    const absorption = 22;
    const runoff = Math.max(0, Number(((r - absorption) * 0.78).toFixed(1)));
    const waterLevel = Number((Math.min(1, runoff / 75)).toFixed(3));
    return { rainfall: r, infiltration: Math.min(r, absorption), runoff, waterLevel };
  }

  // Simplified comparative hydrological model (illustrative units, NOT field measurements).
  function watershedCompareInfo(rainfallMm, landscape = {}) {
    const r = Math.max(0, Math.min(120, Number(rainfallMm) || 0));
    const vegMap = { barren: 0.05, sparse: 0.45, dense: 0.9 };
    const veg = typeof landscape.vegetation === "number"
      ? Math.max(0, Math.min(1, landscape.vegetation))
      : (vegMap[landscape.vegetation] ?? 0.45);
    const soilBase = { clay: 12, loam: 24, sandy: 38 }[landscape.soil] ?? 22;
    const slopeMult = { gentle: 0.68, moderate: 0.85, steep: 1.0 }[landscape.slope] ?? 0.85;
    const capacity = Number((soilBase + veg * 36).toFixed(1));
    const infiltration = Number(Math.min(r, capacity).toFixed(1));
    const excess = Math.max(0, r - capacity);
    const runoff = Number((excess * slopeMult).toFixed(1));
    const waterLevel = Number((Math.min(1, runoff / 75)).toFixed(3));
    return {
      rainfall: r, vegetation: veg, vegetationLabel: landscape.vegetation || (veg >= 0.75 ? "dense" : veg >= 0.3 ? "sparse" : "barren"),
      soil: landscape.soil || "loam", slope: landscape.slope || "moderate",
      capacity, infiltration, runoff, waterLevel,
    };
  }

  function formatNumber(n, digits = 2) {
    if (!Number.isFinite(n)) return "—";
    const rounded = Math.abs(n) < 1e-6 ? 0 : Number(n.toFixed(digits));
    return String(rounded).replace("-", "−");
  }

  function formatQuadratic(a, b, c) {
    const parts = [];
    if (Math.abs(a) > 1e-6) {
      if (Math.abs(a - 1) < 1e-6) parts.push("x²");
      else if (Math.abs(a + 1) < 1e-6) parts.push("−x²");
      else parts.push(formatNumber(a) + "x²");
    }
    if (Math.abs(b) > 1e-6) {
      const absB = Math.abs(b);
      const mag = Math.abs(absB - 1) < 1e-6 ? "x" : formatNumber(absB) + "x";
      parts.push(parts.length ? (b > 0 ? "+ " + mag : "− " + mag) : (b < 0 ? "−" + mag : mag));
    }
    if (Math.abs(c) > 1e-6 || !parts.length) {
      const absC = Math.abs(c);
      parts.push(parts.length ? (c > 0 ? "+ " + formatNumber(absC) : "− " + formatNumber(absC)) : formatNumber(c));
    }
    return "y = " + parts.join(" ");
  }

  const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const isStr = (x, max = 500) => typeof x === "string" && x.trim().length > 0 && x.length <= max;
  const isFiniteNum = (x, min = -10000, max = 10000) => typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;
  const isInt = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
  const isArr = (x, min, max) => Array.isArray(x) && x.length >= min && x.length <= max;
  const isId = (x) => typeof x === "string" && /^[a-z][a-z0-9_-]{0,48}$/.test(x);
  const isVec3 = (v, min = -40, max = 40) => isArr(v, 3, 3) && v.every((n) => isFiniteNum(n, min, max));
  const hasUnsafeText = (s) => typeof s === "string" && /<\s*script|javascript:|onerror\s*=|onload\s*=/i.test(s);

  function validateCamera(cam, path, bad) {
    if (cam === undefined) return;
    if (!isObj(cam)) { bad(path, "Camera cue must be an object."); return; }
    if (!isVec3(cam.pos, -30, 30)) bad(path + ".pos", "Expected [x,y,z] within −30..30.");
    if (!isVec3(cam.target, -20, 20)) bad(path + ".target", "Expected [x,y,z] within −20..20.");
    if (cam.fov !== undefined && !isFiniteNum(cam.fov, 25, 70)) bad(path + ".fov", "Expected 25..70.");
    if (cam.revealFrom !== undefined && !isVec3(cam.revealFrom, -40, 40)) bad(path + ".revealFrom", "Expected [x,y,z].");
  }

  function validateScene(scene, path, bad) {
    if (!isObj(scene) || !SCENE_KINDS.includes(scene.kind)) {
      bad(path, "Scene kind must be one of: " + SCENE_KINDS.join(", "));
      return;
    }
    validateCamera(scene.camera, path + ".camera", bad);
    if (scene.particles !== undefined) {
      if (!isObj(scene.particles) || !isInt(scene.particles.count, 0, 120) ||
          (scene.particles.spread !== undefined && !isFiniteNum(scene.particles.spread, 4, 40))) {
        bad(path + ".particles", "Invalid particles.");
      }
    }
    if (scene.kind === "equation_stage") {
      if (!isArr(scene.reactants, 1, 4) || !isArr(scene.products, 1, 4)) {
        bad(path, "Equation stage requires 1–4 reactants and 1–4 products.");
        return;
      }
      const total = scene.reactants.length + scene.products.length;
      try {
        [...scene.reactants, ...scene.products].forEach(parseFormula);
        if (!isArr(scene.solution, total, total) || !equationState(scene.reactants, scene.products, scene.solution).simplest) {
          bad(path + ".solution", "Solution must be balanced and simplest.");
        }
        const initial = scene.initial || new Array(total).fill(1);
        if (!isArr(initial, total, total) || !initial.every((c) => isInt(c, 1, 10))) {
          bad(path + ".initial", "Initial coefficients must be integers 1..10.");
        }
      } catch (err) {
        bad(path, err.message);
      }
      if (scene.tapElement !== undefined && !Object.prototype.hasOwnProperty.call(MASS, scene.tapElement)) {
        bad(path + ".tapElement", "Unknown element.");
      }
    } else if (scene.kind === "function_stage") {
      const expr = scene.expression;
      if (!isObj(expr) || expr.kind !== "quadratic" ||
          !isFiniteNum(expr.a, -5, 5) || !isFiniteNum(expr.b, -12, 12) || !isFiniteNum(expr.c, -12, 12)) {
        bad(path + ".expression", "Invalid quadratic expression.");
      }
      if (!isArr(scene.xRange, 2, 2) || !scene.xRange.every((n) => isFiniteNum(n, -20, 20)) || scene.xRange[0] >= scene.xRange[1]) {
        bad(path + ".xRange", "Invalid xRange.");
      }
      if (!isArr(scene.yRange, 2, 2) || !scene.yRange.every((n) => isFiniteNum(n, -30, 30)) || scene.yRange[0] >= scene.yRange[1]) {
        bad(path + ".yRange", "Invalid yRange.");
      }
    } else if (scene.kind === "object_stage") {
      if (scene.variables !== undefined) {
        if (!isObj(scene.variables) || Object.keys(scene.variables).length > 12) bad(path + ".variables", "Invalid variables.");
      }
      if (!isArr(scene.objects, 1, 48)) bad(path + ".objects", "Expected 1–48 objects.");
      else scene.objects.forEach((o, i) => {
        if (!isObj(o) || !OBJECT_TYPES.includes(o.type) || !isVec3(o.pos, -20, 20)) {
          bad(path + ".objects[" + i + "]", "Invalid object.");
        }
      });
    } else if (scene.kind === "timeline_stage") {
      if (!isArr(scene.events, 3, 6) || !scene.events.every((e) => isObj(e) && isStr(e.year, 24) && isStr(e.label, 64) && !hasUnsafeText(e.label))) {
        bad(path + ".events", "Timeline stage requires 3–6 chronological events {year, label}.");
      }
      if (scene.route !== undefined) {
        if (!isObj(scene.route) || !isArr(scene.route.stops, 2, 8) ||
            !scene.route.stops.every((st) => isObj(st) && isStr(st.label, 48) && !hasUnsafeText(st.label) &&
              isFiniteNum(st.x, -4, 4) && isFiniteNum(st.y, -3, 3))) {
          bad(path + ".route", "Timeline route requires 2–8 stops with {label, x, y}.");
        }
      }
      if (scene.sources !== undefined) {
        if (!isArr(scene.sources, 1, 4) || !scene.sources.every((s) =>
            isObj(s) && isId(s.id) && isStr(s.title, 90) && isStr(s.citation, 180) && isStr(s.text, 600) &&
            !hasUnsafeText(s.title) && !hasUnsafeText(s.citation) && !hasUnsafeText(s.text))) {
          bad(path + ".sources", "Sources require 1–4 safe items {id, title, citation, text}.");
        }
      }
    } else if (scene.kind === "watershed_stage") {
      if (!isFiniteNum(scene.initialRainfall ?? 20, 0, 120)) bad(path + ".initialRainfall", "Expected 0..120 mm/hr.");
      if (scene.thresholdRainfall !== undefined && !isFiniteNum(scene.thresholdRainfall, 10, 120)) {
        bad(path + ".thresholdRainfall", "Expected 10..120 mm/hr.");
      }
      if (scene.compareMode !== undefined && typeof scene.compareMode !== "boolean") bad(path + ".compareMode", "Expected boolean.");
      if (scene.modelNote !== undefined && (!isStr(scene.modelNote, 260) || hasUnsafeText(scene.modelNote))) {
        bad(path + ".modelNote", "Invalid model note.");
      }
      const okLand = (l) => isObj(l) && isStr(l.label, 60) && !hasUnsafeText(l.label) &&
        ["barren", "sparse", "dense"].includes(l.vegetation) &&
        ["clay", "loam", "sandy"].includes(l.soil) &&
        ["gentle", "moderate", "steep"].includes(l.slope);
      if (scene.leftLandscape !== undefined && !okLand(scene.leftLandscape)) bad(path + ".leftLandscape", "Invalid left landscape.");
      if (scene.rightLandscape !== undefined && !okLand(scene.rightLandscape)) bad(path + ".rightLandscape", "Invalid right landscape.");
    } else if (scene.kind === "story_stage") {
      if (!isArr(scene.beats, 1, 12)) {
        bad(path + ".beats", "story_stage requires 1–12 beats.");
      } else {
        scene.beats.forEach((b, i) => {
          const bp = path + ".beats[" + i + "]";
          if (!isObj(b) || !isId(b.id) || !STORY_LAYERS.includes(b.layer)) bad(bp, "Invalid story beat id or layer.");
          if (!isStr(b.caption, 280) || hasUnsafeText(b.caption)) bad(bp + ".caption", "Beat caption required.");
          if (b.badge !== undefined && (!isStr(b.badge, 120) || hasUnsafeText(b.badge))) bad(bp + ".badge", "Invalid badge.");
          if (b.mapId !== undefined && !ALLOWED_MAPS.includes(b.mapId)) bad(bp + ".mapId", "Unknown bundled map id.");
          if (b.illustration !== undefined && !STORY_ILLUSTRATIONS.includes(b.illustration)) bad(bp + ".illustration", "Unknown illustration preset.");
          if (b.figures !== undefined) {
            if (!isArr(b.figures, 0, 8) || !b.figures.every((f) => isObj(f) && FIGURE_POSES.includes(f.pose) && isFiniteNum(f.x, -40, 420) && isFiniteNum(f.y, -40, 480))) {
              bad(bp + ".figures", "Invalid figure placement.");
            }
          }
          if (b.routeProgress !== undefined && (!isArr(b.routeProgress, 2, 2) || !b.routeProgress.every((v) => isFiniteNum(v, 0, 1)))) {
            bad(bp + ".routeProgress", "Expected [from, to] in 0..1.");
          }
          if (b.tool !== undefined && (!isStr(b.tool, 64) || !/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(b.tool))) {
            bad(bp + ".tool", "Invalid tool reference.");
          }
          if (b.motionPreset !== undefined && !["hero_settle", "map_focus", "reveal_3d", "still"].includes(b.motionPreset)) {
            bad(bp + ".motionPreset", "Invalid motionPreset.");
          }
          if (b.soundEffect !== undefined && !ALLOWED_SFX.includes(b.soundEffect)) {
            bad(bp + ".soundEffect", "Unknown soundEffect cue.");
          }
          if (b.highlightPlaceId !== undefined && !isStr(b.highlightPlaceId, 48)) {
            bad(bp + ".highlightPlaceId", "Invalid highlightPlaceId.");
          }
          if (b.mapLayers !== undefined) {
            const okLayers = ["coast", "rivers", "basin", "route", "places", "labels"];
            if (!isArr(b.mapLayers, 1, 6) || !b.mapLayers.every((l) => okLayers.includes(l))) bad(bp + ".mapLayers", "Invalid mapLayers.");
          }
          if (b.camera !== undefined && (!isObj(b.camera) || !["wide", "focus"].includes(b.camera.mode))) {
            bad(bp + ".camera", "Story beat camera mode must be wide or focus.");
          }
          if (b.durationMs !== undefined && !isInt(b.durationMs, 300, 15000)) {
            bad(bp + ".durationMs", "Expected 300..15000 ms.");
          }
          if (b.crossSection !== undefined) {
            const cs = b.crossSection;
            if (!isObj(cs) ||
                (cs.vegetation !== undefined && !["barren", "sparse", "dense"].includes(cs.vegetation)) ||
                (cs.soil !== undefined && !["clay", "loam", "sandy"].includes(cs.soil)) ||
                (cs.slope !== undefined && !["gentle", "moderate", "steep"].includes(cs.slope)) ||
                (cs.rainMm !== undefined && !isFiniteNum(cs.rainMm, 0, 120))) {
              bad(bp + ".crossSection", "Invalid crossSection config.");
            }
          }
        });
      }
      if (scene.placeNotes !== undefined) {
        if (!isObj(scene.placeNotes) || Object.keys(scene.placeNotes).length > 16) bad(path + ".placeNotes", "Invalid placeNotes.");
        else Object.entries(scene.placeNotes).forEach(([k, v]) => {
          if (!isObj(v) || !isStr(v.title, 90) || !isStr(v.text, 420) || hasUnsafeText(v.text)) bad(path + ".placeNotes." + k, "Invalid place note.");
        });
      }
      if (scene.mapAttribution !== undefined && (!isStr(scene.mapAttribution, 220) || hasUnsafeText(scene.mapAttribution))) bad(path + ".mapAttribution", "Invalid mapAttribution.");
    }
  }

  function validateControls(controls, scene, path, bad) {
    if (controls === undefined) return;
    if (!isArr(controls, 0, 8)) { bad(path, "Expected 0–8 controls."); return; }
    controls.forEach((c, i) => {
      const q = path + "[" + i + "]";
      if (!isObj(c) || !CONTROL_KINDS.includes(c.kind) || !isId(c.id)) { bad(q, "Invalid control."); return; }
      if (c.kind === "equation_coeffs" && scene.kind !== "equation_stage") bad(q, "Needs equation_stage.");
      if (c.kind === "slider" && (!isStr(c.param, 40) || !isFiniteNum(c.min, -100, 150) || !isFiniteNum(c.max, -100, 150) || c.min >= c.max || !isFiniteNum(c.step, 0.05, 25))) {
        bad(q, "Invalid slider.");
      }
      if (c.kind === "toggle" && (!isStr(c.param, 40) || !isArr(c.options, 2, 4))) bad(q, "Invalid toggle.");
    });
  }

  function validateChecks(checks, scene, path, bad) {
    if (checks === undefined) return;
    if (!isArr(checks, 0, 6)) { bad(path, "Expected 0–6 checks."); return; }
    checks.forEach((ch, i) => {
      const q = path + "[" + i + "]";
      if (!isObj(ch) || !CHECK_TYPES.includes(ch.type) || !isId(ch.id)) { bad(q, "Invalid check."); return; }
      if (!isStr(ch.prompt, 360) || hasUnsafeText(ch.prompt)) bad(q + ".prompt", "Prompt required.");
      if (!isStr(ch.feedback, 500) || hasUnsafeText(ch.feedback)) bad(q + ".feedback", "Feedback required.");
      if (ch.type === "choice") {
        if (!isArr(ch.options, 2, 5) || !isInt(ch.answer, 0, ch.options.length - 1)) bad(q, "Invalid choice.");
      } else if (ch.type === "numeric") {
        if (!isFiniteNum(ch.answer, -1e6, 1e6) || !isFiniteNum(ch.tolerance, 0, 1e4)) bad(q, "Invalid numeric.");
      } else if (ch.type === "equation_balance" && scene.kind !== "equation_stage") {
        bad(q, "Needs equation_stage.");
      } else if (ch.type === "tap_all" && !isStr(ch.element, 6)) {
        bad(q + ".element", "tap_all requires element symbol.");
      } else if (ch.type === "tap_target" && (!isArr(ch.point, 2, 3) || !isFiniteNum(ch.radius, 0.1, 4))) {
        bad(q, "tap_target requires point and radius.");
      } else if (ch.type === "drag_target" && (!isStr(ch.param, 20) || !isFiniteNum(ch.value, -100, 150) || !isFiniteNum(ch.tolerance, 0.05, 50))) {
        bad(q, "Invalid drag_target.");
      } else if (ch.type === "sequence_order" && scene.kind !== "timeline_stage") {
        bad(q, "sequence_order requires timeline_stage.");
      } else if (ch.type === "reason") {
        if (!isArr(ch.conceptGroups, 1, 4) || !ch.conceptGroups.every((g) => isArr(g, 1, 20) && g.every((w) => isStr(w, 40)))) {
          bad(q + ".conceptGroups", "reason requires 1–4 arrays of concept cue words.");
        }
      } else if (ch.type === "evidence_reason") {
        if (!isArr(ch.evidenceOptions, 2, 4) || !ch.evidenceOptions.every((e) => isObj(e) && isId(e.id) && isStr(e.label, 120) && !hasUnsafeText(e.label))) {
          bad(q + ".evidenceOptions", "evidence_reason requires 2–4 evidenceOptions {id, label}.");
        }
        if (!isArr(ch.requiredEvidenceIds, 1, 4) || !ch.requiredEvidenceIds.every((id) => typeof id === "string")) {
          bad(q + ".requiredEvidenceIds", "evidence_reason requires requiredEvidenceIds.");
        }
        if (!isArr(ch.conceptGroups, 1, 4) || !ch.conceptGroups.every((g) => isArr(g, 1, 20) && g.every((w) => isStr(w, 40)))) {
          bad(q + ".conceptGroups", "evidence_reason requires 1–4 arrays of concept cue words.");
        }
      } else if (ch.type === "map_tap") {
        if (!isStr(ch.placeId, 48)) bad(q + ".placeId", "map_tap requires target placeId.");
      }
      if (ch.soundEffect !== undefined && !ALLOWED_SFX.includes(ch.soundEffect)) {
        bad(q + ".soundEffect", "Unknown soundEffect cue.");
      }
    });
  }

  function validateMiniActivity(activity) {
    const errors = [];
    const bad = (p, m) => errors.push(p + ": " + m);
    if (!isObj(activity)) return ["Mini-activity must be an object."];
    if (!isId(activity.id)) bad("id", "Invalid id.");
    if (!isStr(activity.title, 100) || hasUnsafeText(activity.title)) bad("title", "Title required.");
    if (!isStr(activity.summary, 300) || hasUnsafeText(activity.summary)) bad("summary", "Summary required.");
    if (activity.tool !== undefined && !/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(activity.tool)) bad("tool", "Invalid tool id.");
    if (activity.accent !== undefined && !Object.prototype.hasOwnProperty.call(ACCENTS, activity.accent)) bad("accent", "Unknown accent.");
    if (activity.soundEffect !== undefined && !ALLOWED_SFX.includes(activity.soundEffect)) bad("soundEffect", "Unknown soundEffect cue.");
    validateScene(activity.scene, "scene", bad);
    if (!errors.length) {
      validateControls(activity.controls, activity.scene, "controls", bad);
      validateChecks(activity.checks, activity.scene, "checks", bad);
    }
    return errors;
  }

  function validate(doc, options = {}) {
    const errors = [];
    const bad = (p, m) => errors.push(p + ": " + m);
    if (!isObj(doc)) return ["Lesson must be a JSON object."];
    let serialized;
    try { serialized = JSON.stringify(doc); } catch { return ["Lesson is not serializable."]; }
    if (serialized.length > 60000) return ["Lesson scene payload exceeds 60 KB."];
    if (doc.format !== FORMAT && doc.format !== LEGACY_FORMAT) bad("format", "Expected " + FORMAT + " or " + LEGACY_FORMAT + ".");
    if (doc.version !== 1 && doc.version !== 2) bad("version", "Expected 1 or 2.");
    if (!isId(doc.id)) bad("id", "Invalid id.");
    if (!isStr(doc.subject, 60)) bad("subject", "Subject required.");
    if (!isStr(doc.title, 140) || hasUnsafeText(doc.title)) bad("title", "Title required.");
    if (!isStr(doc.concept, 120) || hasUnsafeText(doc.concept)) bad("concept", "Concept required.");
    if (doc.sourceRef !== undefined && (!isStr(doc.sourceRef, 360) || hasUnsafeText(doc.sourceRef))) bad("sourceRef", "Invalid sourceRef.");
    if (doc.sourceAnchor !== undefined && (!isStr(doc.sourceAnchor, 1200) || hasUnsafeText(doc.sourceAnchor))) bad("sourceAnchor", "Invalid sourceAnchor.");
    if (doc.engine !== undefined && !ALLOWED_ENGINES.includes(doc.engine)) bad("engine", "Unknown engine: " + doc.engine);
    if (doc.theme !== undefined && !ALLOWED_THEMES.includes(doc.theme)) bad("theme", "Unknown theme: " + doc.theme);
    if (doc.styleReason !== undefined && (!isStr(doc.styleReason, 240) || hasUnsafeText(doc.styleReason))) bad("styleReason", "Invalid styleReason.");
    // Block generator-injected raw colors / glow / particle overrides unless teaching styleReason approves.
    if ((doc.customColors !== undefined || doc.glowStrength !== undefined) && !isStr(doc.styleReason, 240)) {
      bad("styleReason", "Changing colors or effects requires an explicit teaching styleReason.");
    }
    if (!Object.prototype.hasOwnProperty.call(ACCENTS, doc.accent)) bad("accent", "Invalid accent.");
    if (!isArr(doc.nodes, 1, 16)) { bad("nodes", "Expected 1–16 nodes."); return errors; }

    let prevPhase = -1;
    const seenPhases = new Set();
    const seenIds = new Set();
    doc.nodes.forEach((node, idx) => {
      const p = "nodes[" + idx + "]";
      if (!isObj(node)) { bad(p, "Node must be object."); return; }
      if (!isId(node.id) || seenIds.has(node.id)) bad(p + ".id", "Unique id required.");
      seenIds.add(node.id);
      const pi = PHASES.indexOf(node.phase);
      if (pi < 0 || pi < prevPhase) bad(p + ".phase", "Use ordered 5E phases.");
      else { prevPhase = pi; seenPhases.add(node.phase); }
      if (!isStr(node.title, 140) || hasUnsafeText(node.title)) bad(p + ".title", "Title required.");
      if (node.action !== undefined && !ACTION_TYPES.includes(node.action)) bad(p + ".action", "Unknown scene action.");
      if (!isStr(node.body ?? node.prompt, 500) || hasUnsafeText(node.body ?? node.prompt)) bad(p + ".body", "Short prompt/body required.");
      validateScene(node.scene, p + ".scene", bad);
      if (isObj(node.scene) && SCENE_KINDS.includes(node.scene.kind)) {
        validateControls(node.controls, node.scene, p + ".controls", bad);
        validateChecks(node.checks, node.scene, p + ".checks", bad);
      }
      if (node.tool !== undefined && (!isStr(node.tool, 64) || !/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(node.tool))) bad(p + ".tool", "Invalid tool id.");
      if (node.motionPreset !== undefined && !["hero_settle", "map_focus", "reveal_3d", "still"].includes(node.motionPreset)) bad(p + ".motionPreset", "Invalid motionPreset.");
      if (node.soundEffect !== undefined && !ALLOWED_SFX.includes(node.soundEffect)) bad(p + ".soundEffect", "Unknown soundEffect cue.");
      if (node.miniActivity !== undefined) validateMiniActivity(node.miniActivity).forEach((m) => bad(p + ".miniActivity", m));
    });

    if (options.requireFull5E && seenPhases.size !== 5) bad("nodes", "Require all 5E phases.");
    if (!doc.nodes.some((n) => Array.isArray(n?.checks) && n.checks.some((c) => c.required !== false))) {
      bad("nodes", "At least one required check is needed.");
    }
    return errors.slice(0, 60);
  }

  function evaluateReason(text, check) {
    const clean = String(text || "").toLowerCase().trim();
    if (clean.length < 4) {
      return { valid: false, correct: false, status: "too_short", message: check.hint || "Write one short sentence in your own words." };
    }
    const groups = check.conceptGroups || [];
    const matchedGroups = groups.filter((group) => group.some((kw) => clean.includes(kw.toLowerCase())));
    const needed = Math.min(check.minGroups || 1, groups.length);
    const correct = matchedGroups.length >= needed;
    return {
      valid: true,
      correct,
      status: correct ? "understood" : "needs_idea",
      matchedCount: matchedGroups.length,
      totalGroups: groups.length,
      message: correct ? check.feedback : (check.hint || "Good try — think about what changes in the scene."),
    };
  }

  function scoreCheck(check, input, sceneState = {}) {
    if (!check || !CHECK_TYPES.includes(check.type)) {
      return { valid: false, correct: false, status: "invalid", message: "Unsupported check." };
    }
    if (check.type === "map_tap") {
      const ok = String(input || "") === check.placeId;
      return { valid: true, correct: ok, status: ok ? "correct" : "wrong", message: ok ? check.feedback : (check.hint || "Tap the highlighted stop on the map.") };
    }
    if (check.type === "reason") return evaluateReason(input, check);
    if (check.type === "evidence_reason") {
      const selected = Array.isArray(input?.evidenceIds) ? input.evidenceIds : [];
      const req = check.requiredEvidenceIds || [];
      const evOk = req.every((id) => selected.includes(id));
      const evFeedback = evOk
        ? (check.evidenceGood || "Strong evidence choice.")
        : (check.evidenceHint || "Open the source excerpts and select the evidence that directly supports your point.");
      const rRes = evaluateReason(input?.text || "", check);
      const correct = evOk && rRes.correct;
      return {
        valid: rRes.valid,
        correct,
        evidenceOk: evOk,
        reasoningOk: rRes.correct,
        evidenceFeedback: evFeedback,
        reasoningFeedback: rRes.message,
        status: correct ? "understood" : (evOk ? "needs_reasoning" : "needs_evidence"),
        message: correct ? check.feedback : `${evFeedback} ${!rRes.correct ? rRes.message : ""}`.trim(),
      };
    }
    if (check.type === "choice") {
      const idx = Number(input);
      if (!Number.isInteger(idx) || idx < 0 || idx >= check.options.length) {
        return { valid: false, correct: false, status: "invalid", message: "Choose an option." };
      }
      const correct = idx === check.answer;
      return {
        valid: true, correct, status: correct ? "correct" : "wrong",
        selectedIndex: idx, correctIndex: check.answer,
        message: correct ? check.feedback : ((check.wrongFeedback && check.wrongFeedback[idx]) || check.hint || check.feedback),
      };
    }
    if (check.type === "numeric") {
      const raw = String(input ?? "").trim().replace("−", "-");
      const val = Number(raw);
      if (raw === "" || !Number.isFinite(val)) return { valid: false, correct: false, status: "invalid", message: "Enter a number." };
      const ok = Math.abs(val - check.answer) <= (check.tolerance || 0) + 1e-9;
      return { valid: true, correct: ok, status: ok ? "correct" : "wrong", message: ok ? check.feedback : (check.hint || check.feedback) };
    }
    if (check.type === "equation_balance") {
      const eq = equationState(sceneState.reactants, sceneState.products, sceneState.coeffs);
      if (eq.simplest) return { valid: true, correct: true, status: "balanced_simplest", equation: eq, message: check.feedback };
      if (eq.balanced && check.requireSimplest !== false) {
        return { valid: true, correct: false, status: "balanced_non_minimal", equation: eq, message: check.nonMinimalFeedback || "Balanced — divide every coefficient by " + eq.gcd + "." };
      }
      return { valid: true, correct: false, status: "unbalanced", equation: eq, message: check.hint || "Keep balancing both sides with whole molecules." };
    }
    if (check.type === "parameter_target") {
      const tol = check.tolerance ?? 0.1;
      if (check.condition.startsWith("discriminant_")) {
        const q = quadraticInfo(sceneState.a ?? 1, sceneState.b ?? 0, sceneState.c ?? 0);
        const ok = check.condition === "discriminant_eq" ? Math.abs(q.discriminant - check.value) <= Math.max(0.1, tol)
          : check.condition === "discriminant_gt" ? q.discriminant > check.value + 1e-6
          : q.discriminant < check.value - 1e-6;
        return { valid: true, correct: ok, status: ok ? "correct" : "wrong", discriminant: q.discriminant, message: ok ? check.feedback : (check.hint || "") };
      }
      const val = Number(sceneState[check.param]);
      const ok = check.condition === "eq" ? Math.abs(val - check.value) <= tol : check.condition === "gte" ? val >= check.value - 1e-9 : val <= check.value + 1e-9;
      return { valid: true, correct: ok, status: ok ? "correct" : "wrong", value: val, message: ok ? check.feedback : (check.hint || "") };
    }
    if (check.type === "drag_target") {
      const val = Number(sceneState[check.param]);
      const op = check.op || "eq";
      const ok = op === "gte" ? val >= check.value - 1e-9 : op === "lte" ? val <= check.value + 1e-9 : Math.abs(val - check.value) <= check.tolerance;
      return { valid: true, correct: ok, status: ok ? "correct" : "wrong", value: val, message: ok ? check.feedback : (check.hint || "") };
    }
    if (check.type === "tap_all") {
      const count = Number(sceneState.tappedCount ?? input ?? 0);
      const total = Number(sceneState.tapTotal || 0);
      const ok = total > 0 && count >= total;
      return { valid: true, correct: ok, status: ok ? "correct" : "partial", count, total, message: ok ? check.feedback : (check.hint || "") };
    }
    if (check.type === "tap_target") {
      const [tx, ty] = check.point;
      const [px, py] = Array.isArray(input) ? input : [999, 999];
      const ok = Math.hypot(px - tx, py - ty) <= check.radius;
      return { valid: true, correct: ok, status: ok ? "correct" : "wrong", message: ok ? check.feedback : (check.hint || "Try tapping right where the curve meets the axis.") };
    }
    if (check.type === "sequence_order" || check.type === "order") {
      const expected = Array.isArray(check.answer) ? check.answer
        : Array.isArray(check.items) ? check.items.map((_, i) => i)
        : Array.from({ length: sceneState.eventCount || (Array.isArray(input) ? input.length : 0) }, (_, i) => i);
      if (!Array.isArray(input) || input.length !== expected.length || expected.length === 0) {
        return { valid: false, correct: false, status: "invalid", message: "Place every event on the rail." };
      }
      const ok = input.every((v, i) => Number(v) === Number(expected[i]));
      return { valid: true, correct: ok, status: ok ? "correct" : "wrong", message: ok ? check.feedback : (check.hint || "Check which event happened earlier.") };
    }
    return { valid: false, correct: false, status: "invalid", message: "Unsupported check." };
  }

  const escHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function encodeEnvelope(doc, options = {}) {
    const errors = validate(doc, options);
    if (errors.length) throw new Error(errors.join("\n"));
    const compact = JSON.stringify(doc).replace(/[<>&\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
    const accent = ACCENTS[doc.accent];
    const sections = doc.nodes.map((n) => "<section class=\"slide\"><h2>" + escHtml(n.title) + "</h2><p>" + escHtml(n.body ?? n.prompt ?? "") + "</p></section>").join("");
    return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
      "<meta name=\"aimers-format\" content=\"" + doc.format + "\"><title>" + escHtml(doc.title) + "</title>" +
      "<style>body{margin:0;padding:24px;background:#07090d;color:#f3ead8;font:16px/1.6 system-ui,sans-serif}h1,h2{font-family:Georgia,serif;font-weight:400}.tag{color:" + accent.hex + ";font:12px ui-monospace,monospace;letter-spacing:.18em;text-transform:uppercase}</style>" +
      "</head><body><main><p class=\"tag\">AIMERS · Interactive 3D Lesson</p><h1>" + escHtml(doc.title) + "</h1>" + sections + "</main>" +
      "<script type=\"application/json\" id=\"aimers-scene3d-data\">" + compact + "</script></body></html>";
  }

  function extractEnvelope(html) {
    if (typeof html !== "string") return null;
    const m = /<script type="application\/json" id="aimers-scene3d-data">([\s\S]*?)<\/script>/i.exec(html);
    if (!m) return null;
    const doc = JSON.parse(m[1]);
    const errors = validate(doc, { requireFull5E: false });
    if (errors.length) throw new Error(errors.join("\n"));
    return doc;
  }

  function slideTexts(doc) {
    return doc.nodes.map((n) => n.title + "\n" + (n.body ?? n.prompt ?? ""));
  }

  function buildTutorContext(doc, nodeIndex, runtime = {}) {
    const node = doc.nodes[nodeIndex] || doc.nodes[0];
    return {
      chapter_title: doc.chapterTitle || doc.concept,
      subject: doc.subject,
      node_id: node.id,
      node_title: node.title,
      action: node.action || "reveal",
      step_index: nodeIndex + 1,
      total_steps: doc.nodes.length,
      phase: node.phase,
      approved_excerpt: (node.title + ". " + (node.body ?? node.prompt ?? "")).slice(0, 700),
      scene_state: runtime.sceneState || {},
      recent_attempt: runtime.recentAttempt ? {
        kind: String(runtime.recentAttempt.kind || "").slice(0, 40),
        formula: runtime.recentAttempt.formula ? String(runtime.recentAttempt.formula).slice(0, 24) : null,
        summary: String(runtime.recentAttempt.summary || "").slice(0, 220),
        correct: typeof runtime.recentAttempt.correct === "boolean" ? runtime.recentAttempt.correct : null,
      } : null,
    };
  }

  root.AimersScene3D = Object.freeze({
    FORMAT, LEGACY_FORMAT, VERSION, PHASES, SCENE_KINDS, ACTION_TYPES, OBJECT_TYPES, COLOR_ROLES,
    CONTROL_KINDS, CHECK_TYPES, ALLOWED_MAPS, ALLOWED_ENGINES, ALLOWED_THEMES, ALLOWED_SFX, STORY_LAYERS, FIGURE_POSES, ACCENTS, MASS, RADII,
    formatSubscripts, parseFormula, equationState, tokenizeFormula, moleculeTemplate,
    quadraticInfo, watershedInfo, watershedCompareInfo, formatNumber, formatQuadratic,
    validate, validateMiniActivity, scoreCheck, evaluateReason,
    encodeEnvelope, extractEnvelope, slideTexts, buildTutorContext,
  });
})(typeof globalThis !== "undefined" ? globalThis : window);
