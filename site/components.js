// Shared cross-subject visual component registry.
// Every renderer implements: mount(container, visual, ctx) -> { check() => 'met'|'retry'|'invalid', getInput(), setInput(val) }
// Zero eval, zero innerHTML of untrusted authoring strings (textContent/createElementNS only).

const NS = "http://www.w3.org/2000/svg";
function el(tag, cls = "", text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function svgEl(tag, attrs = {}) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

function realRoots(a, b, c) {
  if (a === 0) return [];
  const d = b * b - 4 * a * c;
  if (d < 0) return [];
  if (d === 0) return [-b / (2 * a)];
  const sq = Math.sqrt(d);
  return [(-b - sq) / (2 * a), (-b + sq) / (2 * a)].sort((x, y) => x - y);
}

function fmtEq(a, b, c) {
  const parts = [];
  parts.push(a === 1 ? "x²" : a === -1 ? "−x²" : `${a}x²`);
  if (b !== 0) parts.push(`${b > 0 ? "+" : "−"} ${Math.abs(b) === 1 ? "" : Math.abs(b)}x`);
  if (c !== 0) parts.push(`${c > 0 ? "+" : "−"} ${Math.abs(c)}`);
  return `y = ${parts.join(" ")}`;
}

// 1. Mathematics: interactive quadratic parabola manipulation
function mountQuadraticGraph(container, visual, ctx) {
  const { params, goal } = visual;
  const ctrl = params.control;
  const coeffs = { a: params.a, b: params.b, c: params.c };
  if (ctx.savedInput !== undefined && Number.isFinite(Number(ctx.savedInput))) {
    coeffs[ctrl] = Math.max(params.min, Math.min(params.max, Number(ctx.savedInput)));
  }

  const wrap = el("div", "comp-stage");
  const eqReadout = el("div", "eq-readout", fmtEq(coeffs.a, coeffs.b, coeffs.c));
  const svg = svgEl("svg", {
    viewBox: "0 0 600 320",
    class: "graph-svg",
    role: "img",
    "aria-label": visual.caption,
  });

  const controls = el("div", "slider-row");
  const minus = el("button", "step-btn", "−");
  minus.type = "button";
  minus.setAttribute("aria-label", `Decrease ${ctrl}`);
  const slider = el("input", "coeff-slider");
  slider.type = "range";
  slider.min = String(params.min);
  slider.max = String(params.max);
  slider.step = "1";
  slider.value = String(coeffs[ctrl]);
  slider.setAttribute("aria-label", `Coefficient ${ctrl}`);
  const plus = el("button", "step-btn", "+");
  plus.type = "button";
  plus.setAttribute("aria-label", `Increase ${ctrl}`);
  const valTag = el("span", "coeff-badge", `${ctrl} = ${coeffs[ctrl]}`);
  const liveNote = el("div", "graph-note", "Move the curve and tap Check when ready.");

  controls.append(valTag, minus, slider, plus);
  wrap.append(eqReadout, svg, controls, liveNote);
  container.append(wrap);

  function draw() {
    svg.replaceChildren();
    const W = 600, H = 320, pad = 34;
    const xmin = -6, xmax = 6, ymin = -6, ymax = 10;
    const X = (x) => pad + ((x - xmin) / (xmax - xmin)) * (W - 2 * pad);
    const Y = (y) => H - pad - ((y - ymin) / (ymax - ymin)) * (H - 2 * pad);

    const defs = svgEl("defs");
    const clip = svgEl("clipPath", { id: "gclip-" + Math.random().toString(36).slice(2) });
    clip.append(svgEl("rect", { x: pad, y: pad, width: W - 2 * pad, height: H - 2 * pad }));
    defs.append(clip);
    svg.append(defs);

    // Subtle coordinate grid
    for (let x = xmin; x <= xmax; x += 2) {
      svg.append(svgEl("line", { x1: X(x), x2: X(x), y1: pad, y2: H - pad, stroke: "#262b36", "stroke-width": 1 }));
      const tx = svgEl("text", { x: X(x), y: H - pad + 18, fill: "#8f98a8", "text-anchor": "middle", "font-size": 11 });
      tx.textContent = String(x);
      svg.append(tx);
    }
    for (let y = ymin; y <= ymax; y += 2) {
      svg.append(svgEl("line", { x1: pad, x2: W - pad, y1: Y(y), y2: Y(y), stroke: "#262b36", "stroke-width": 1 }));
      const ty = svgEl("text", { x: pad - 8, y: Y(y) + 4, fill: "#8f98a8", "text-anchor": "end", "font-size": 11 });
      ty.textContent = String(y);
      svg.append(ty);
    }

    // Highlighted axes
    svg.append(svgEl("line", { x1: X(0), x2: X(0), y1: pad, y2: H - pad, stroke: "#9ba3b0", "stroke-width": 1.6 }));
    svg.append(svgEl("line", { x1: pad, x2: W - pad, y1: Y(0), y2: Y(0), stroke: "#ece7dc", "stroke-width": 2 }));

    const curveGroup = svgEl("g", { "clip-path": `url(#${clip.id})` });
    const pts = [];
    for (let i = 0; i <= 180; i++) {
      const x = xmin + ((xmax - xmin) * i) / 180;
      const y = coeffs.a * x * x + coeffs.b * x + coeffs.c;
      pts.push(`${X(x).toFixed(1)},${Math.max(-999, Math.min(999, Y(y))).toFixed(1)}`);
    }
    curveGroup.append(svgEl("polyline", { points: pts.join(" "), fill: "none", stroke: "#6fd0c0", "stroke-width": 3 }));

    // Highlight x-axis intersection dots
    const roots = realRoots(coeffs.a, coeffs.b, coeffs.c);
    for (const r of roots) {
      if (r >= xmin && r <= xmax) {
        curveGroup.append(svgEl("circle", { cx: X(r), cy: Y(0), r: 6.5, fill: "#f2b35c", stroke: "#0a0d12", "stroke-width": 2 }));
      }
    }
    svg.append(curveGroup);

    eqReadout.textContent = fmtEq(coeffs.a, coeffs.b, coeffs.c);
    valTag.textContent = `${ctrl} = ${coeffs[ctrl]}`;
    slider.value = String(coeffs[ctrl]);
    minus.disabled = coeffs[ctrl] <= params.min;
    plus.disabled = coeffs[ctrl] >= params.max;
  }

  function updateVal(v) {
    let next = Math.max(params.min, Math.min(params.max, Math.round(Number(v))));
    if (ctrl === "a" && next === 0) next = coeffs.a > 0 ? -1 : 1;
    coeffs[ctrl] = next;
    draw();
    ctx.onInputChange?.(next);
  }

  slider.oninput = () => updateVal(slider.value);
  minus.onclick = () => updateVal(coeffs[ctrl] - 1);
  plus.onclick = () => updateVal(coeffs[ctrl] + 1);
  draw();

  return {
    getInput: () => coeffs[ctrl],
    setInput: (v) => updateVal(v),
    check() {
      const roots = realRoots(coeffs.a, coeffs.b, coeffs.c);
      const disc = coeffs.b * coeffs.b - 4 * coeffs.a * coeffs.c;
      if (!goal) {
        liveNote.textContent = `Currently ${roots.length} distinct real root(s) (D = ${disc}).`;
        return "met";
      }
      if (roots.length === goal.realRootCount) {
        liveNote.textContent = `Yes! D = ${disc}, so the parabola touches/crosses the x-axis ${roots.length} time(s).`;
        return "met";
      }
      liveNote.textContent = `Currently ${roots.length} x-axis intersection(s). Goal: ${goal.realRootCount}.`;
      return "retry";
    },
  };
}

// 2. Shared Step-Reveal Cards
function mountStepReveal(container, visual, ctx) {
  const cards = visual.params.cards || [];
  let revealed = Math.max(1, Math.min(cards.length, Number(ctx.savedInput) || 1));
  const wrap = el("div", "comp-stage");
  const list = el("div", "reveal-list");
  const btn = el("button", "pill-btn", "Reveal next");
  btn.type = "button";
  wrap.append(list, btn);
  container.append(wrap);

  function draw() {
    list.replaceChildren();
    cards.slice(0, revealed).forEach((text, i) => {
      const card = el("div", "reveal-card");
      card.append(el("span", "reveal-idx", `${i + 1}`), el("span", "", text));
      list.append(card);
    });
    btn.hidden = revealed >= cards.length;
    btn.textContent = `Reveal next (${revealed}/${cards.length})`;
  }
  btn.onclick = () => {
    if (revealed < cards.length) {
      revealed += 1;
      draw();
      ctx.onInputChange?.(revealed);
    }
  };
  draw();

  return {
    getInput: () => revealed,
    setInput: (v) => { revealed = Math.max(1, Math.min(cards.length, Number(v) || 1)); draw(); },
    check() {
      if (revealed < cards.length) {
        btn.focus();
        return "invalid";
      }
      return "met";
    },
  };
}

// 3. Science Experiment Prediction (chemistry pan-balance aesthetic)
function mountExperimentPredict(container, visual, ctx) {
  const { params, goal } = visual;
  let picked = ctx.savedInput ?? null;
  let revealedOutcome = false;

  const wrap = el("div", "comp-stage");
  const scene = svgEl("svg", { viewBox: "0 0 420 155", class: "lab-svg", role: "img", "aria-label": visual.caption });
  const choicesWrap = el("div", "choice-row");
  const note = el("div", "graph-note", params.scenario);

  wrap.append(scene, note, choicesWrap);
  container.append(wrap);

  function drawScene() {
    scene.replaceChildren();
    // Base fulcrum
    scene.append(svgEl("path", { d: "M210 42 L188 135 H232 Z M150 137 H270", fill: "none", stroke: "#8b93a1", "stroke-width": 2 }));
    const tilt = revealedOutcome ? 0 : -7;
    const beam = svgEl("g", { transform: `rotate(${tilt} 210 42)` });
    beam.append(svgEl("path", { d: "M70 42 H350 M70 42 L42 86 H98 Z M350 42 L322 86 H378 Z", fill: "none", stroke: "#ece7dc", "stroke-width": 2 }));
    const leftLbl = svgEl("text", { x: 70, y: 26, "text-anchor": "middle", fill: "#6fd0c0", "font-size": 13 });
    leftLbl.textContent = revealedOutcome ? "Mg (24g) + O₂ (16g)" : "Mg ribbon (24g)";
    const rightLbl = svgEl("text", { x: 350, y: 26, "text-anchor": "middle", fill: "#f2b35c", "font-size": 13 });
    rightLbl.textContent = revealedOutcome ? `${params.productLabel} (${params.productMass}g)` : `${params.productLabel} (?g)`;
    beam.append(leftLbl, rightLbl);
    scene.append(beam, svgEl("circle", { cx: 210, cy: 42, r: 5, fill: "#f2b35c" }));
  }

  function drawChoices() {
    choicesWrap.replaceChildren();
    for (const c of params.choices || []) {
      const b = el("button", `pill-btn${picked === c.id ? " is-picked" : ""}`, c.label);
      b.type = "button";
      b.setAttribute("aria-pressed", String(picked === c.id));
      b.onclick = () => {
        picked = c.id;
        drawChoices();
        ctx.onInputChange?.(picked);
      };
      choicesWrap.append(b);
    }
  }
  drawScene();
  drawChoices();

  return {
    getInput: () => picked,
    setInput: (v) => { picked = v; drawChoices(); },
    check() {
      if (!picked) { note.textContent = "Choose a prediction first, then tap Check."; return "invalid"; }
      if (!goal || picked === goal.choiceId) {
        revealedOutcome = true;
        drawScene();
        note.textContent = "Balanced! Oxygen atoms from air bond with Mg, increasing solid mass from 24g to 40g.";
        return "met";
      }
      note.textContent = "Not quite — think about what joins magnesium from the surrounding air.";
      return "retry";
    },
  };
}

// 4. Shared Ordering Engine (order-steps, timeline-sequence, sentence-order)
function mountSequence(container, visual, ctx, mode) {
  const rawItems = visual.params.events || visual.params.tiles || [];
  const normalized = rawItems.map((it, idx) =>
    typeof it === "string" ? { id: `t-${idx}`, text: it } : { id: it.id, text: it.label || it.text, region: it.region, mapX: it.mapX, mapY: it.mapY }
  );
  let order = Array.isArray(ctx.savedInput) && ctx.savedInput.length === normalized.length
    ? [...ctx.savedInput]
    : normalized.map((x) => x.id);
  const byId = new Map(normalized.map((x) => [x.id, x]));

  const wrap = el("div", "comp-stage");

  if (mode === "timeline") {
    const mapSvg = svgEl("svg", { viewBox: "0 0 360 220", class: "map-svg", role: "img", "aria-label": visual.caption });
    mapSvg.append(svgEl("path", {
      d: "M150 22 L195 36 L228 70 L270 100 L248 130 L215 160 L185 205 L155 190 L130 160 L92 140 L108 100 L125 60 Z",
      fill: "#171c25", stroke: "#4d5563", "stroke-width": 1.6,
    }));
    normalized.forEach((ev, i) => {
      if (Number.isFinite(ev.mapX) && Number.isFinite(ev.mapY)) {
        mapSvg.append(svgEl("circle", { cx: ev.mapX, cy: ev.mapY, r: 6.5, fill: i === 0 ? "#f2b35c" : i === 1 ? "#6fd0c0" : "#ef7d6b" }));
        const alignLeft = ev.mapX < 140;
        const labelText = ev.region || ev.id;
        const shortLabel = labelText.length > 16 ? labelText.split(" (")[0] : labelText;
        const t = svgEl("text", {
          x: alignLeft ? ev.mapX - 10 : ev.mapX + 10,
          y: ev.mapY + (i === 2 ? -8 : 4),
          "text-anchor": alignLeft ? "end" : "start",
          fill: "#ece7dc",
          "font-size": 10.5,
        });
        t.textContent = shortLabel;
        mapSvg.append(t);
      }
    });
    wrap.append(mapSvg);
  }

  const preview = mode === "sentence" ? el("div", "sentence-preview") : null;
  if (preview) wrap.append(preview);

  const list = el("div", "seq-list");
  wrap.append(list);
  container.append(wrap);

  function draw() {
    if (preview) {
      preview.textContent = order.map((id) => byId.get(id)?.text || "").join(" ");
    }
    list.replaceChildren();
    order.forEach((id, idx) => {
      const item = byId.get(id);
      const row = el("div", "seq-row");
      const badge = el("span", "seq-num", String(idx + 1));
      const label = el("span", "seq-label", item.text + (item.region ? ` — ${item.region}` : ""));
      const btns = el("div", "seq-btns");
      const up = el("button", "step-btn", "↑");
      up.type = "button";
      up.disabled = idx === 0;
      up.setAttribute("aria-label", `Move "${item.text}" up`);
      up.onclick = () => {
        [order[idx - 1], order[idx]] = [order[idx], order[idx - 1]];
        draw();
        ctx.onInputChange?.([...order]);
      };
      const dn = el("button", "step-btn", "↓");
      dn.type = "button";
      dn.disabled = idx === order.length - 1;
      dn.setAttribute("aria-label", `Move "${item.text}" down`);
      dn.onclick = () => {
        [order[idx + 1], order[idx]] = [order[idx], order[idx + 1]];
        draw();
        ctx.onInputChange?.([...order]);
      };
      btns.append(up, dn);
      row.append(badge, label, btns);
      list.append(row);
    });
  }
  draw();

  return {
    getInput: () => [...order],
    setInput: (v) => { if (Array.isArray(v) && v.length === order.length) { order = [...v]; draw(); } },
    check() {
      const target = visual.goal?.orderedIds;
      if (!Array.isArray(target)) return "met"; // no key in learner projection -> formative completion
      const match = target.every((id, i) => order[i] === id);
      return match ? "met" : "retry";
    },
  };
}

// 5. Formative Practice Item (NO embedded answer keys in learner projection)
function mountPracticeItem(container, visual, ctx) {
  const item = (ctx.node?.items || []).find((x) => x.id === visual.params.itemId);
  const wrap = el("div", "comp-stage");
  if (!item) {
    wrap.append(el("p", "graph-note", "Practice prompt unavailable in this node."));
    container.append(wrap);
    return { getInput: () => null, setInput: () => {}, check: () => "invalid" };
  }

  wrap.append(el("p", "practice-prompt", item.prompt));
  let value = ctx.savedInput ?? "";
  let inputEl = null;

  if (Array.isArray(item.options) && item.options.length) {
    const opts = el("div", "choice-row");
    const drawOpts = () => {
      opts.replaceChildren();
      for (const o of item.options) {
        const b = el("button", `pill-btn${value === o.id ? " is-picked" : ""}`, `${o.id.toUpperCase()}. ${o.text}`);
        b.type = "button";
        b.onclick = () => { value = o.id; drawOpts(); ctx.onInputChange?.(value); };
        opts.append(b);
      }
    };
    drawOpts();
    wrap.append(opts);
  } else {
    inputEl = el("input", "practice-input");
    inputEl.type = "text";
    inputEl.placeholder = "Type your answer…";
    inputEl.setAttribute("aria-label", "Your answer");
    inputEl.value = String(value);
    inputEl.oninput = () => { value = inputEl.value; ctx.onInputChange?.(value); };
    wrap.append(inputEl);
  }

  const note = el("p", "graph-note", "Formative check only — official scoring uses the server grading route once linked.");
  wrap.append(note);
  container.append(wrap);

  return {
    getInput: () => value,
    setInput: (v) => { value = v ?? ""; if (inputEl) inputEl.value = String(value); },
    check() {
      if (!String(value ?? "").trim()) {
        note.textContent = "Enter or select a response first.";
        return "invalid";
      }
      note.textContent = "Response recorded formatively for this session. Continue to the next step!";
      return "met";
    },
  };
}

export const COMPONENT_REGISTRY = {
  "quadratic-graph": mountQuadraticGraph,
  "step-reveal": mountStepReveal,
  "experiment-predict": mountExperimentPredict,
  "order-steps": (c, v, ctx) => mountSequence(c, v, ctx, "order"),
  "timeline-sequence": (c, v, ctx) => mountSequence(c, v, ctx, "timeline"),
  "sentence-order": (c, v, ctx) => mountSequence(c, v, ctx, "sentence"),
  "practice-item": mountPracticeItem,
};

export function mountVisual(container, visual, ctx = {}) {
  const fn = COMPONENT_REGISTRY[visual?.component];
  if (!fn) {
    container.append(el("p", "graph-note", `Unsupported visual component: ${visual?.component || "unknown"}`));
    return { check: () => "invalid", getInput: () => null, setInput: () => {} };
  }
  return fn(container, visual, ctx);
}
