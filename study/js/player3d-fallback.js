// Complete interactive 2D SVG fallback & low-power view for AIMERS 3D Player (v2).
// Supports all scene kinds & direct actions: equation_stage (tap atoms + side-by-side compare),
// function_stage (direct vertical curve drag + tap contact point), timeline_stage, watershed_stage, object_stage.

const NS = "http://www.w3.org/2000/svg";
const S3D = () => globalThis.AimersScene3D;
const el = (tag, attrs = {}, text) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
};

export function createFallbackRenderer(container, options = {}) {
  const svg = el("svg", {
    viewBox: "0 0 600 420",
    class: "aimers3d-fallback-svg",
    role: "img",
    "aria-label": "Interactive lesson scene",
  });
  container.appendChild(svg);

  let scene = null, accent = S3D().ACCENTS.teal, state = {}, framesDrawn = 0;

  const toClient = (vx, vy) => {
    const r = container.getBoundingClientRect();
    const w = Math.max(120, r.width || 360), h = Math.max(160, r.height || 420);
    const scale = Math.min(w / 600, h / 420);
    const ox = (w - 600 * scale) * 0.5, oy = (h - 420 * scale) * 0.5;
    return { x: ox + vx * scale, y: oy + vy * scale, scale };
  };

  function elemColor(atom) {
    if (atom === "H") return "#f0eadb";
    if (atom === "O") return accent.hex;
    if (atom === "C") return "#5e6570";
    return "#b8c0c8";
  }

  function renderSideBySide(hitTargets) {
    const core = S3D();
    const formulas = scene.compare?.formulas || ["H2O", "H2O2"];
    svg.append(el("line", { x1: 300, y1: 110, x2: 300, y2: 310, stroke: "#3a404a", "stroke-width": 1.5, "stroke-dasharray": "4 5" }));
    formulas.forEach((f, si) => {
      const mx = si === 0 ? 165 : 435;
      const tpl = core.moleculeTemplate(f);
      const pts = tpl.atoms.map((a) => ({ x: mx + a.x * 72, y: 205 - a.y * 72, r: a.r * 66, el: a.element }));
      tpl.bonds.forEach((b) => svg.append(el("line", { x1: pts[b.a].x, y1: pts[b.a].y, x2: pts[b.b].x, y2: pts[b.b].y, stroke: "#9da4ae", "stroke-width": 5 })));
      pts.forEach((p, ai) => {
        const extra = si === 1 && p.el === "O" && ai === 1;
        svg.append(
          el("circle", { cx: p.x, cy: p.y, r: p.r + (extra ? 7 : 0), fill: "none", stroke: "#ef7d6b", "stroke-width": extra ? 2.5 : 0 }),
          el("circle", { cx: p.x, cy: p.y, r: p.r, fill: extra ? "#ef7d6b" : elemColor(p.el), stroke: "#07090d", "stroke-width": 1.5 }),
          el("text", { x: p.x, y: p.y + 4, fill: "#07090d", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }, p.el),
        );
        if (extra) svg.append(el("text", { x: p.x, y: p.y - p.r - 14, fill: "#ef7d6b", "font-size": 13, "font-weight": 700, "text-anchor": "middle" }, "extra O"));
      });
      svg.append(el("text", {
        x: mx, y: 310, fill: si === 1 ? "#ef7d6b" : accent.hex, "font-size": 16, "font-weight": 600, "text-anchor": "middle",
      }, si === 0 ? `${core.formatSubscripts(f)} · Water` : `${core.formatSubscripts(f)} · Peroxide`));
    });
    void hitTargets;
  }

  function renderEquation(hitTargets) {
    if (state.compareSideBySide) { renderSideBySide(hitTargets); return; }
    const core = S3D();
    const all = [...scene.reactants, ...scene.products];
    const coeffs = Array.isArray(state.coeffs) && state.coeffs.length === all.length
      ? state.coeffs : (scene.initial || new Array(all.length).fill(1));
    const eq = core.equationState(scene.reactants, scene.products, coeffs);
    const tapEl = state.tapElement || null;
    const tappedIds = state.tappedIds instanceof Set ? state.tappedIds : new Set(state.tappedIds || []);

    svg.append(
      el("line", { x1: 30, y1: 300, x2: 570, y2: 300, stroke: "#2c333b", "stroke-width": 1 }),
      el("circle", { cx: 300, cy: 196, r: eq.simplest ? 54 : 30, fill: accent.hex, opacity: eq.simplest ? 0.18 : 0.08 }),
      el("line", { x1: 266, y1: 196, x2: 326, y2: 196, stroke: accent.hex, "stroke-width": 3.5, "stroke-linecap": "round" }),
      el("path", { d: "M320 186 L338 196 L320 206 Z", fill: accent.hex }),
    );
    svg.append(
      el("text", { x: 145, y: 90, fill: "#b9b1a1", "font-size": 12, "text-anchor": "middle", "letter-spacing": "2" }, "REACTANTS"),
      el("text", { x: 455, y: 90, fill: "#b9b1a1", "font-size": 12, "text-anchor": "middle", "letter-spacing": "2" }, "PRODUCTS"),
    );

    const drawSide = (list, startIdx, cxBase, sideSign) => {
      list.forEach((formula, idx) => {
        const count = coeffs[startIdx + idx];
        const tpl = core.moleculeTemplate(formula);
        const cx = list.length === 1 ? cxBase : (idx === 0 ? cxBase - 68 : cxBase + 54);
        for (let i = 0; i < count; i++) {
          const col = count > 2 ? (i % 2) : 0;
          const row = count > 2 ? Math.floor(i / 2) : i;
          const mx = cx + (count > 2 ? (col - 0.5) * 48 : 0);
          const my = (count === 1 ? 196 : count === 2 ? 156 + row * 82 : 142 + row * 72);
          const pts = tpl.atoms.map((a, ai) => ({
            id: `${sideSign < 0 ? "L" : "R"}_${idx}_${i}_${ai}`,
            x: mx + a.x * 40, y: my - a.y * 40, r: a.r * 38, el: a.element,
          }));
          tpl.bonds.forEach((b) => svg.append(el("line", { x1: pts[b.a].x, y1: pts[b.a].y, x2: pts[b.b].x, y2: pts[b.b].y, stroke: "#9da4ae", "stroke-width": b.order === 2 ? 6 : 3.5 })));
          pts.forEach((p) => {
            const isTapped = tappedIds.has(p.id);
            if (tapEl && p.el === tapEl) {
              svg.append(el("circle", { cx: p.x, cy: p.y, r: p.r + 6, fill: "none", stroke: isTapped ? "#8fd49b" : accent.hex, "stroke-width": isTapped ? 3 : 2, "stroke-dasharray": isTapped ? "" : "4 3" }));
              const pt = toClient(p.x, p.y);
              hitTargets.push({ id: p.id, kind: "atom", element: p.el, side: sideSign < 0 ? "left" : "right", formula: core.formatSubscripts(formula), x: pt.x, y: pt.y, r: 24, tapped: isTapped, label: `${p.el} atom in ${core.formatSubscripts(formula)}` });
            }
            svg.append(
              el("circle", { cx: p.x, cy: p.y, r: p.r, fill: elemColor(p.el), stroke: "#07090d", "stroke-width": 1.3 }),
              el("text", { x: p.x, y: p.y + 4, fill: "#07090d", "font-size": 10, "font-weight": 700, "text-anchor": "middle" }, p.el),
            );
          });
        }
        svg.append(el("text", { x: cx, y: 328, fill: eq.simplest ? accent.hex : "#f3ead8", "font-size": 15, "font-weight": 600, "text-anchor": "middle" }, `${count} ${core.formatSubscripts(formula)}`));
      });
    };
    drawSide(scene.reactants, 0, 145, -1);
    drawSide(scene.products, scene.reactants.length, 455, 1);
  }

  function renderFunction(hitTargets) {
    const core = S3D();
    const a = Number(state.a ?? scene.expression.a);
    const b = Number(state.b ?? scene.expression.b);
    const c = Number(state.c ?? scene.expression.c);
    const [xmin, xmax] = scene.xRange, [ymin, ymax] = scene.yRange;
    const info = core.quadraticInfo(a, b, c);
    const padX = 56, padY = 82, w = 600 - padX * 2, h = 420 - padY * 2;
    const X = (x) => padX + ((x - xmin) / (xmax - xmin)) * w;
    const Y = (y) => 420 - padY - ((y - ymin) / (ymax - ymin)) * h;

    svg.append(el("rect", { x: padX, y: padY, width: w, height: h, rx: 12, fill: "#10141a", stroke: "#28303a" }));
    for (let x = Math.ceil(xmin); x <= Math.floor(xmax); x++) svg.append(el("line", { x1: X(x), y1: padY, x2: X(x), y2: 420 - padY, stroke: "#232a33" }));
    for (let y = Math.ceil(ymin); y <= Math.floor(ymax); y += 2) svg.append(el("line", { x1: padX, y1: Y(y), x2: 600 - padX, y2: Y(y), stroke: "#232a33" }));
    const y0 = Y(0), x0 = X(0);
    svg.append(
      el("line", { x1: padX - 6, y1: y0, x2: 600 - padX + 10, y2: y0, stroke: "#f3ead8", "stroke-width": 1.6 }),
      el("line", { x1: x0, y1: 420 - padY + 6, x2: x0, y2: padY - 10, stroke: "#f3ead8", "stroke-width": 1.6 }),
    );
    const pts = [];
    for (let i = 0; i <= 80; i++) {
      const x = xmin + (xmax - xmin) * (i / 80), y = a * x * x + b * x + c;
      if (y >= ymin - 0.3 && y <= ymax + 0.3) pts.push(`${X(x).toFixed(1)},${Y(y).toFixed(1)}`);
    }
    if (pts.length > 1) svg.append(el("polyline", { points: pts.join(" "), fill: "none", stroke: accent.hex, "stroke-width": 3.5, "stroke-linecap": "round" }));
    info.roots.forEach((r) => {
      svg.append(
        el("circle", { cx: X(r), cy: y0, r: 9, fill: accent.hex, opacity: 0.25 }),
        el("circle", { cx: X(r), cy: y0, r: 5.5, fill: "#f3ead8", stroke: accent.hex, "stroke-width": 2 }),
        el("text", { x: X(r), y: y0 - 16, fill: accent.hex, "font-size": 13, "font-weight": 600, "text-anchor": "middle" }, core.formatNumber(r)),
      );
    });
    if (info.vertex && info.vertex.y >= ymin - 0.3 && info.vertex.y <= ymax + 0.3) {
      const vx = X(info.vertex.x), vy = Y(info.vertex.y);
      svg.append(el("circle", { cx: vx, cy: vy, r: 10, fill: "none", stroke: accent.hex, "stroke-width": 2 }), el("circle", { cx: vx, cy: vy, r: 5, fill: accent.hex }));
      if (scene.draggable && !state.tapContactMode) {
        const pt = toClient(vx, vy);
        hitTargets.push({ id: "vertex", kind: "drag_handle", x: pt.x, y: pt.y, r: 30, label: "Drag parabola vertically" });
      }
    }
    if (state.tapContactMode) {
      const pt = toClient(x0, y0);
      const hitDone = Boolean(state.contactTapped);
      svg.append(el("circle", { cx: x0, cy: y0, r: hitDone ? 18 : 16, fill: hitDone ? "#8fd49b" : "none", "fill-opacity": hitDone ? 0.16 : 0, stroke: hitDone ? "#8fd49b" : "#f3ead8", "stroke-width": 2.5, "stroke-dasharray": hitDone ? "" : "4 3" }));
      hitTargets.push({ id: "contact_0", kind: "tap_point", x: pt.x, y: pt.y, r: 32, world: [0, 0], label: "Tap where the roots meet (0, 0)", tapped: hitDone });
    }
  }

  function renderTimeline() {
    const events = scene.events || [], n = events.length;
    const chosen = Array.isArray(state.sequence) ? state.sequence : [];
    const railY = scene.route?.stops?.length ? 268 : 210;
    if (scene.route?.stops?.length >= 2) {
      const stops = scene.route.stops;
      const sx = (x) => 300 + x * 82;
      const sy = (y) => 176 - y * 48;
      svg.append(el("rect", { x: 64, y: 96, width: 472, height: 112, rx: 10, fill: "#0e131b", stroke: "#283240" }));
      const pts = stops.map((st) => `${sx(st.x).toFixed(1)},${sy(st.y).toFixed(1)}`).join(" ");
      svg.append(el("polyline", { points: pts, fill: "none", stroke: accent.hex, "stroke-width": 3, "stroke-linecap": "round" }));
      stops.forEach((st, idx) => {
        const isEnd = idx === 0 || idx === stops.length - 1;
        svg.append(el("circle", { cx: sx(st.x), cy: sy(st.y), r: isEnd ? 6.5 : 4, fill: isEnd ? "#f3ead8" : accent.hex }));
        if (isEnd || idx === Math.floor(stops.length / 2)) {
          svg.append(el("text", { x: sx(st.x), y: sy(st.y) - 11, fill: isEnd ? accent.hex : "#b9b1a1", "font-size": 11, "text-anchor": "middle" }, st.label));
        }
      });
    }
    svg.append(el("line", { x1: 70, y1: railY, x2: 530, y2: railY, stroke: accent.hex, "stroke-width": 2.5 }));
    for (let i = 0; i < n; i++) {
      const tx = 95 + (n === 1 ? 205 : (i / (n - 1)) * 410);
      const filled = i < chosen.length;
      svg.append(
        el("circle", { cx: tx, cy: railY, r: filled ? 13 : 9, fill: filled ? accent.hex : "#2a313a", stroke: "#f3ead8", "stroke-width": 1.5 }),
        el("text", { x: tx, y: railY + 34, fill: filled ? accent.hex : "#b9b1a1", "font-size": 13, "text-anchor": "middle" }, filled ? events[chosen[i]].year : String(i + 1)),
      );
    }
  }

  function renderWatershed() {
    const core = S3D();
    const rain = Number(state.rainfall ?? scene.initialRainfall ?? 15);
    if (scene.compareMode) {
      const leftCfg = { ...(scene.leftLandscape || { label: "Bare slope", vegetation: "barren", soil: "loam", slope: "moderate" }), ...(state.leftLandscape || {}) };
      const rightCfg = { ...(scene.rightLandscape || { label: "Vegetated slope", vegetation: "dense", soil: "loam", slope: "moderate" }), ...(state.rightLandscape || {}) };
      svg.append(el("line", { x1: 300, y1: 112, x2: 300, y2: 325, stroke: "#3a4542", "stroke-dasharray": "4 5" }));
      [[30, leftCfg, "A"], [315, rightCfg, "B"]].forEach(([ox, cfg, key]) => {
        const info = core.watershedCompareInfo(rain, cfg);
        const topY = cfg.slope === "steep" ? 138 : cfg.slope === "gentle" ? 186 : 162;
        svg.append(
          el("polygon", { points: `${ox},${topY} ${ox + 150},268 ${ox + 255},268 ${ox + 255},296 ${ox},296`, fill: cfg.soil === "clay" ? "#3b2c26" : cfg.soil === "sandy" ? "#453e2e" : "#212826", stroke: "#3a4542" }),
          el("rect", { x: ox + 150, y: 268 - info.waterLevel * 58, width: 105, height: info.waterLevel * 58, fill: accent.hex, opacity: 0.78 }),
        );
        const trees = cfg.vegetation === "dense" ? 5 : cfg.vegetation === "sparse" ? 2 : 0;
        for (let t = 0; t < trees; t++) {
          const tx = ox + 22 + (t / Math.max(1, trees)) * 112;
          const ty = topY + ((tx - ox) / 150) * (268 - topY);
          svg.append(el("polygon", { points: `${tx},${ty - 20} ${tx - 8},${ty} ${tx + 8},${ty}`, fill: "#5ab36f" }));
        }
        if (info.runoff > 0.2) svg.append(el("line", { x1: ox + 12, y1: topY + 6, x2: ox + 150, y2: 268, stroke: accent.hex, "stroke-width": 2 + info.waterLevel * 9, "stroke-linecap": "round" }));
        svg.append(
          el("text", { x: ox + 128, y: 122, fill: "#f3ead8", "font-size": 13, "font-weight": 600, "text-anchor": "middle" }, `${key}: ${cfg.label}`),
          el("text", { x: ox + 128, y: 318, fill: accent.hex, "font-size": 13, "font-weight": 600, "text-anchor": "middle" }, `${info.runoff} mm/hr`),
        );
      });
      return;
    }
    const info = core.watershedInfo(rain);
    svg.append(
      el("polygon", { points: "40,150 320,275 560,275 560,315 40,315", fill: "#212826", stroke: "#3a4542" }),
      el("rect", { x: 320, y: 275 - info.waterLevel * 70, width: 240, height: info.waterLevel * 70, fill: accent.hex, opacity: 0.72 }),
    );
    if (info.runoff > 0.2) svg.append(el("line", { x1: 75, y1: 165, x2: 322, y2: 275, stroke: accent.hex, "stroke-width": 3 + info.waterLevel * 12, "stroke-linecap": "round" }));
    svg.append(el("text", { x: 440, y: 185, fill: accent.hex, "font-size": 16, "font-weight": 600, "text-anchor": "middle" }, `Runoff: ${info.runoff} mm/hr`));
  }

  function redraw() {
    if (!scene) return;
    svg.replaceChildren();
    const hitTargets = [];
    if (scene.kind === "equation_stage") renderEquation(hitTargets);
    else if (scene.kind === "function_stage") renderFunction(hitTargets);
    else if (scene.kind === "timeline_stage") renderTimeline();
    else if (scene.kind === "watershed_stage") renderWatershed();
    else if (scene.preset === "side_by_side_compare") renderSideBySide(hitTargets);
    framesDrawn++;
    options.onLabels?.([], hitTargets);
  }

  let dragId = null, lastY = 0;
  svg.addEventListener("pointerdown", (e) => {
    if (scene?.kind !== "function_stage" || !scene.draggable || state.tapContactMode || !options.onCurveDrag) return;
    dragId = e.pointerId; lastY = e.clientY;
    svg.setPointerCapture?.(e.pointerId);
  });
  svg.addEventListener("pointermove", (e) => {
    if (dragId !== e.pointerId) return;
    const dy = e.clientY - lastY; lastY = e.clientY;
    options.onCurveDrag?.((-dy / 220) * (scene.yRange[1] - scene.yRange[0]) * 0.8);
  });
  svg.addEventListener("pointerup", () => { dragId = null; });

  return {
    mode: "2d-fallback",
    setScene(nextScene, accentName, nextState) {
      scene = nextScene; accent = S3D().ACCENTS[accentName] || S3D().ACCENTS.teal; state = { ...(nextState || {}) }; redraw();
    },
    updateState(nextState) { state = { ...(nextState || {}) }; redraw(); },
    triggerPulse() { svg.classList.remove("is-pulse"); void svg.offsetWidth; svg.classList.add("is-pulse"); setTimeout(() => svg.classList.remove("is-pulse"), 600); },
    setOptions() { redraw(); },
    resetView() { redraw(); },
    getCameraState() { return { mode: "2d-fallback" }; },
    getMetrics: () => ({ mode: "2d-fallback", framesDrawn, isAnimating: false, dpr: 1, visible: true }),
    dispose() { svg.remove(); },
  };
}
