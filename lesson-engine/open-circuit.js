/**
 * Open-Sky Circuit Mechanism — zero cards, zero borders, zero inner rectangles,
 * zero scrollbars. Draws straight onto the open twilight sky with progressive
 * prediction gates, direct switch tapping, animated electron flow,
 * real lamp glow bloom, SFX, and XP micro-rewards.
 */

const SVG_NS = "http://www.w3.org/2000/svg";
const LAMP_OHMS = 12;
const BASE_WIRE = "M 220 330 L 220 255 L 455 255 M 545 255 L 780 255 L 780 318 M 780 382 L 780 445 L 220 445 L 220 370";
const RESISTOR_WIRE = "M 220 330 L 220 255 L 455 255 M 545 255 L 780 255 L 780 318 M 780 382 L 780 445 H 532 L 524 434 L 516 456 L 508 434 L 500 456 L 492 434 L 484 456 L 476 434 L 468 445 H 220 V 370";

const experiments = [
  {
    name: "Switch",
    question: "When you close the switch, what happens to the current and the lamp?",
    choices: ["Current flows and the lamp lights", "The lamp stays dark"],
    instruction: "Tap the switch on the wire to test your prediction.",
    check: "Why does an open switch turn the lamp off?",
    answer: "The gap breaks the circuit, so current stops.",
  },
  {
    name: "Voltage",
    question: "At the same resistance, will raising the voltage make the lamp brighter or dimmer?",
    choices: ["Brighter", "Dimmer"],
    instruction: "Raise the battery voltage and watch the current and lamp.",
    check: "If voltage doubles at constant resistance, what happens to current?",
    answer: "Current doubles because I = V ÷ R.",
  },
  {
    name: "Resistance",
    question: "At 12 V, what happens to the current and lamp when you add resistance in series?",
    choices: ["Current falls and the lamp dims", "Current rises and the lamp brightens"],
    instruction: "Increase the series resistance and watch the current and lamp.",
    check: "Why does the lamp dim when series resistance increases?",
    answer: "At fixed voltage, greater total resistance lowers current through the same lamp.",
  },
  {
    name: "Current direction",
    question: "In the same wire, do electron drift and conventional current point the same way?",
    choices: ["Same direction", "Opposite directions"],
    instruction: "Switch between the electron and conventional current views to compare.",
    check: "Which way is conventional current drawn in the external circuit?",
    answer: "From the battery’s positive terminal to its negative terminal.",
  },
];

const el = (tag, attrs = {}) => {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};

function injectCss() {
  if (document.getElementById("open-circuit-css")) return;
  const st = document.createElement("style");
  st.id = "open-circuit-css";
  st.textContent = `
    .oc-root {
      position: fixed;
      inset: 0;
      z-index: 6;
      pointer-events: none;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
    .oc-svg {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
    .oc-switch-hit {
      cursor: pointer;
      pointer-events: auto;
    }
    .oc-switch-hit[aria-disabled="true"] { pointer-events: none; }
    .oc-controls {
      position: fixed;
      left: 50%;
      bottom: calc(92px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      pointer-events: auto;
      z-index: 10;
      width: min(620px, 94vw);
      text-align: center;
    }
    .oc-controls [hidden] { display: none; }
    .oc-readout {
      margin: 0;
      font: 500 14px/1.35 system-ui, sans-serif;
      color: #f6efe3;
    }
    .oc-predict-actions {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 4px 12px;
    }
    .oc-slider-row {
      display: flex;
      align-items: center;
      gap: 12px;
      font: 500 12px/1 ui-monospace, Menlo, monospace;
      color: rgba(246, 239, 227, 0.85);
      letter-spacing: 0.08em;
    }
    .oc-slider-row input[type="range"] {
      width: min(210px, 56vw);
      accent-color: #f2b35e;
      cursor: pointer;
    }
    .oc-link {
      border: 0;
      background: transparent;
      color: #5ce1d6;
      font: 500 11.5px/1 ui-monospace, Menlo, monospace;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      padding: 4px 6px;
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 4px;
    }
    .oc-link.amber { color: #f2b35e; }
    .oc-dots {
      display: inline-flex;
      gap: 8px;
      margin-top: 2px;
    }
    .oc-dots button {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      border: 0;
      padding: 0;
      cursor: pointer;
      background: rgba(246, 239, 227, 0.24);
      transition: transform 0.2s, background 0.2s;
    }
    .oc-dots button.on {
      background: #f2b35e;
      transform: scale(1.25);
      box-shadow: 0 0 10px rgba(242, 179, 94, 0.7);
    }
    .oc-dots button:disabled { cursor: default; opacity: 0.45; }
    .oc-xp-pop {
      position: fixed;
      left: 50%;
      top: 42%;
      transform: translate(-50%, -50%);
      font: 600 18px/1 ui-monospace, monospace;
      color: #ffd479;
      text-shadow: 0 0 22px rgba(255, 212, 121, 0.75);
      pointer-events: none;
      z-index: 20;
      animation: ocFloat 1.2s ease-out forwards;
    }
    @keyframes ocFloat {
      0% { opacity: 0; transform: translate(-50%, -40%) scale(0.85); }
      20% { opacity: 1; transform: translate(-50%, -55%) scale(1.05); }
      100% { opacity: 0; transform: translate(-50%, -120%) scale(1); }
    }
  `;
  document.head.appendChild(st);
}

export function mountOpenCircuit({ playSfx, say, onReward } = {}) {
  injectCss();

  const root = document.createElement("div");
  root.className = "oc-root";

  const svg = el("svg", { class: "oc-svg", viewBox: "0 0 1000 600", preserveAspectRatio: "xMidYMid meet" });
  const defs = el("defs");

  const glow = el("radialGradient", { id: "oc-lamp-glow", cx: "50%", cy: "50%", r: "50%" });
  const gs1 = el("stop", { offset: "0%", "stop-color": "#fff6d6", "stop-opacity": "0.95" });
  const gs2 = el("stop", { offset: "32%", "stop-color": "#f2b35e", "stop-opacity": "0.45" });
  const gs3 = el("stop", { offset: "100%", "stop-color": "#f2b35e", "stop-opacity": "0" });
  glow.append(gs1, gs2, gs3);
  defs.append(glow);
  svg.append(defs);

  // Bare open-sky circuit geometry (sits cleanly below Sprout, above bottom ask bar!)
  // Loop: left battery (220,310..390), top wire (220,255 -> 780,255) with switch at 455..545,
  // right lamp at (780,350), bottom return wire (780,445 -> 220,445).
  const ambientHalo = el("circle", { cx: 780, cy: 350, r: 165, fill: "url(#oc-lamp-glow)", opacity: "0" });
  const wireBase = el("path", {
    d: BASE_WIRE,
    fill: "none",
    stroke: "rgba(246, 239, 227, 0.34)",
    "stroke-width": "3.5",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });

  // Battery terminals (bare, floating directly on sky!)
  const batGroup = el("g");
  batGroup.append(
    el("line", { x1: 194, y1: 330, x2: 246, y2: 330, stroke: "#f6efe3", "stroke-width": "4", "stroke-linecap": "round" }),
    el("line", { x1: 206, y1: 370, x2: 234, y2: 370, stroke: "#f6efe3", "stroke-width": "4", "stroke-linecap": "round" }),
  );
  const plusTxt = el("text", { x: 176, y: 336, fill: "#8fd49b", "font-size": "18", "font-family": "ui-monospace, monospace", "text-anchor": "middle" });
  plusTxt.textContent = "+";
  const minusTxt = el("text", { x: 176, y: 377, fill: "#5ce1d6", "font-size": "20", "font-family": "ui-monospace, monospace", "text-anchor": "middle" });
  minusTxt.textContent = "−";
  const vTag = el("text", { x: 256, y: 356, fill: "rgba(246,239,227,0.7)", "font-size": "14", "font-family": "ui-monospace, monospace" });
  vTag.textContent = "12 V";
  batGroup.append(plusTxt, minusTxt, vTag);

  // Switch directly on the top wire (tappable — NO separate button!)
  const swGroup = el("g", { class: "oc-switch-hit", role: "button", "aria-label": "Circuit switch" });
  const swHit = el("circle", { cx: 500, cy: 250, r: 58, fill: "transparent" });
  const swRing = el("circle", { cx: 500, cy: 255, r: 30, fill: "rgba(242,179,94,0.12)", stroke: "rgba(242,179,94,0.55)", "stroke-width": "1.5", "stroke-dasharray": "4 4" });
  const swBlade = el("line", {
    x1: 455, y1: 255, x2: 536, y2: 214,
    stroke: "#f07d6a", "stroke-width": "5", "stroke-linecap": "round",
    style: "transition: transform 0.28s cubic-bezier(0.22,1.4,0.36,1), stroke 0.2s ease; transform-origin: 455px 255px;",
  });
  const swLeftDot = el("circle", { cx: 455, cy: 255, r: 6.5, fill: "#f6efe3" });
  const swRightDot = el("circle", { cx: 545, cy: 255, r: 6.5, fill: "#f6efe3" });
  const swLabel = el("text", { x: 500, y: 204, fill: "rgba(246,239,227,0.82)", "font-size": "13", "font-family": "ui-monospace, monospace", "text-anchor": "middle", "letter-spacing": "1.5" });
  swLabel.textContent = "TAP SWITCH";
  swGroup.append(swHit, swRing, swBlade, swLeftDot, swRightDot, swLabel);

  // Bare glowing bulb directly on the right wire
  const lampGroup = el("g");
  const lampGlass = el("circle", { cx: 780, cy: 350, r: 32, fill: "rgba(246,239,227,0.04)", stroke: "rgba(246,239,227,0.48)", "stroke-width": "2.4" });
  const lampFil = el("path", { d: "M 766 350 Q 773 336 780 350 T 794 350", fill: "none", stroke: "rgba(246,239,227,0.45)", "stroke-width": "2.6", "stroke-linecap": "round" });
  lampGroup.append(lampGlass, lampFil);

  // Electron bead layer (pure glowing circles travelling along the bare wire!)
  const beadLayer = el("g");

  svg.append(ambientHalo, wireBase, batGroup, lampGroup, beadLayer, swGroup);
  root.append(svg);

  // Prediction, one variable, then a board check.
  const controls = document.createElement("div");
  controls.className = "oc-controls";

  const prompt = document.createElement("p");
  prompt.className = "oc-readout";
  prompt.setAttribute("role", "status");
  const predictions = document.createElement("div");
  predictions.className = "oc-predict-actions";
  const range = document.createElement("label");
  range.className = "oc-slider-row";
  const rangeName = document.createElement("span");
  const rangeInput = document.createElement("input");
  rangeInput.type = "range";
  const rangeValue = document.createElement("span");
  rangeValue.setAttribute("aria-hidden", "true");
  range.append(rangeName, rangeInput, rangeValue);

  const flowBtn = document.createElement("button");
  flowBtn.className = "oc-link";
  flowBtn.type = "button";

  const readout = document.createElement("p");
  readout.className = "oc-readout";
  const checkBtn = document.createElement("button");
  checkBtn.className = "oc-link";
  checkBtn.type = "button";
  const answer = document.createElement("p");
  answer.className = "oc-readout";
  answer.setAttribute("role", "status");
  const nextBtn = document.createElement("button");
  nextBtn.className = "oc-link amber";
  nextBtn.type = "button";
  nextBtn.textContent = "Next experiment";

  const dots = document.createElement("div");
  dots.className = "oc-dots";
  const dotBtns = experiments.map(({ name }, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", name);
    b.onclick = () => { if (i !== moment) setMoment(i); };
    dots.append(b);
    return b;
  });
  controls.append(prompt, predictions, range, flowBtn, readout, checkBtn, answer, nextBtn, dots);
  root.append(controls);
  document.body.append(root);

  // State
  let closed = false;
  let voltage = 12;
  let seriesOhms = 0;
  let flowMode = "electrons"; // "electrons" (- -> +) | "conventional" (+ -> -)
  let moment = 0;
  let furthestMoment = 0;
  let predicted = false;
  let observed = false;
  let phase = 0;
  let rafId = 0;
  const rewarded = new Set();
  let destroyed = false;

  // Wire loop ordered from + terminal (220,330) -> top -> lamp -> bottom -> - terminal (220,370)
  const LOOP = [
    [220, 330], [220, 255], [780, 255], [780, 445], [220, 445], [220, 370],
  ];
  const SEG_LEN = [];
  let TOTAL_LEN = 0;
  for (let i = 1; i < LOOP.length; i++) {
    const d = Math.hypot(LOOP[i][0] - LOOP[i - 1][0], LOOP[i][1] - LOOP[i - 1][1]);
    SEG_LEN.push(d);
    TOTAL_LEN += d;
  }
  function sampleLoop(t) {
    let target = (((t % 1) + 1) % 1) * TOTAL_LEN;
    for (let i = 0; i < SEG_LEN.length; i++) {
      if (target <= SEG_LEN[i]) {
        const u = SEG_LEN[i] ? target / SEG_LEN[i] : 0;
        return [
          LOOP[i][0] + (LOOP[i + 1][0] - LOOP[i][0]) * u,
          LOOP[i][1] + (LOOP[i + 1][1] - LOOP[i][1]) * u,
        ];
      }
      target -= SEG_LEN[i];
    }
    return LOOP[0];
  }

  // Pre-allocate 14 beads once (smooth 60fps, zero per-frame DOM churn!)
  const BEAD_COUNT = 14;
  const beads = [];
  for (let i = 0; i < BEAD_COUNT; i++) {
    const c = el("circle", { r: "5.2", fill: "#5ce1d6", opacity: "0.28" });
    const l = el("text", { "font-size": "10", "font-family": "ui-monospace, monospace", "text-anchor": "middle", fill: "#5ce1d6", opacity: "0" });
    l.textContent = "e⁻";
    beadLayer.append(c);
    if (i % 4 === 0) beadLayer.append(l);
    beads.push({ c, l, showLbl: i % 4 === 0 });
  }

  function floatXp(pts) {
    const d = document.createElement("div");
    d.className = "oc-xp-pop";
    d.textContent = `+${pts} XP`;
    document.body.append(d);
    setTimeout(() => d.remove(), 1250);
  }

  function reward(pts, label, msg) {
    try {
      const k = "aimers-student-xp-v1";
      localStorage.setItem(k, String((Number(localStorage.getItem(k) || "0") || 0) + pts));
    } catch {}
    floatXp(pts);
    playSfx?.(pts >= 15 ? "fanfare" : "step_clear");
    onReward?.(pts, label);
    say?.(msg, "happy", { hop: true });
  }

  function applyVisualState() {
    const current = closed ? voltage / (LAMP_OHMS + seriesOhms) : 0;
    const lampWatts = current ** 2 * LAMP_OHMS;
    const power = lampWatts / 48;
    swBlade.setAttribute("x2", closed ? "545" : "536");
    swBlade.setAttribute("y2", closed ? "255" : "212");
    swBlade.setAttribute("stroke", closed ? "#8fd49b" : "#f07d6a");
    swRing.setAttribute("stroke", closed ? "rgba(143,212,155,0.45)" : "rgba(242,179,94,0.65)");
    swLabel.textContent = moment === 0 && predicted ? (closed ? "OPEN SWITCH" : "CLOSE SWITCH") : (closed ? "SWITCH CLOSED" : "SWITCH OPEN");
    wireBase.setAttribute("d", moment === 2 ? RESISTOR_WIRE : BASE_WIRE);
    wireBase.setAttribute("stroke", closed ? (flowMode === "electrons" ? "rgba(92,225,214,0.48)" : "rgba(242,179,94,0.48)") : "rgba(246,239,227,0.28)");

    ambientHalo.setAttribute("opacity", (power * 0.95).toFixed(2));
    ambientHalo.setAttribute("r", String(Math.round(95 + power * 115)));
    lampGlass.setAttribute("fill", closed ? `rgba(255, 224, 140, ${(0.18 + power * 0.68).toFixed(2)})` : "rgba(246,239,227,0.03)");
    lampGlass.setAttribute("stroke", closed ? "#ffd479" : "rgba(246,239,227,0.45)");
    lampFil.setAttribute("stroke", closed ? "#fffbe6" : "rgba(246,239,227,0.4)");
    vTag.textContent = `${voltage} V`;
    readout.textContent = `Current: ${current.toFixed(2)} A · Lamp power: ${lampWatts.toFixed(1)} W`;

    const col = flowMode === "electrons" ? "#5ce1d6" : "#f2b35e";
    for (const b of beads) {
      b.c.setAttribute("fill", closed ? col : "#566370");
      b.c.setAttribute("opacity", closed ? (0.58 + power * 0.42).toFixed(2) : "0.26");
      b.l.setAttribute("fill", col);
      b.l.textContent = flowMode === "electrons" ? "e⁻" : "I";
      b.l.setAttribute("opacity", closed ? "0.9" : "0");
    }
  }

  function setMoment(m) {
    if (m < 0 || m > furthestMoment) return;
    moment = m;
    predicted = false;
    observed = false;
    closed = m !== 0;
    voltage = 12;
    seriesOhms = 0;
    flowMode = "electrons";
    flowBtn.classList.remove("amber");
    flowBtn.textContent = "Showing electrons (− → +) · Tap to compare I";
    const experiment = experiments[m];
    prompt.textContent = `PREDICT: ${experiment.question}`;
    predictions.replaceChildren(...experiment.choices.map(choice => {
      const button = document.createElement("button");
      button.className = "oc-link";
      button.type = "button";
      button.textContent = choice;
      button.onclick = () => {
        if (predicted) return;
        predicted = true;
        predictions.hidden = true;
        prompt.textContent = experiment.instruction;
        range.hidden = m !== 1 && m !== 2;
        rangeInput.disabled = range.hidden;
        flowBtn.hidden = m !== 3;
        flowBtn.disabled = flowBtn.hidden;
        swGroup.setAttribute("aria-disabled", String(m !== 0));
        swGroup.setAttribute("tabindex", m === 0 ? "0" : "-1");
        readout.hidden = false;
        applyVisualState();
        playSfx?.("tick");
        say?.(experiment.instruction, "curious");
        (m === 0 ? swGroup : m === 3 ? flowBtn : rangeInput).focus();
      };
      return button;
    }));
    predictions.hidden = false;
    const isResistance = m === 2;
    rangeName.textContent = isResistance ? "Series resistance" : "Battery voltage";
    rangeInput.min = isResistance ? "0" : "12";
    rangeInput.max = "24";
    rangeInput.step = isResistance ? "2" : "1";
    rangeInput.value = isResistance ? "0" : "12";
    rangeValue.textContent = isResistance ? "0 Ω" : "12 V";
    range.hidden = rangeInput.disabled = true;
    flowBtn.hidden = flowBtn.disabled = true;
    swGroup.setAttribute("aria-disabled", "true");
    swGroup.setAttribute("tabindex", "-1");
    readout.hidden = checkBtn.hidden = answer.hidden = nextBtn.hidden = true;
    checkBtn.disabled = false;
    checkBtn.textContent = `Board Check: ${experiment.check}`;
    updateDots();
    applyVisualState();
  }

  function updateDots() {
    dotBtns.forEach((b, i) => {
      b.classList.toggle("on", i === moment);
      b.setAttribute("aria-current", i === moment ? "step" : "false");
      b.disabled = i > furthestMoment;
    });
  }

  function reveal(message) {
    if (observed) return;
    observed = true;
    prompt.textContent = message;
    checkBtn.hidden = false;
    say?.(message, "teach");
  }

  function toggleSwitch() {
    if (!predicted || moment !== 0) return;
    closed = !closed;
    playSfx?.(closed ? "chem_pop" : "toggle");
    applyVisualState();
    if (closed) {
      reveal("Closing the gap completes the loop. Current flows around it, and the lamp lights.");
    }
  }
  swGroup.addEventListener("click", toggleSwitch);
  swGroup.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggleSwitch();
    }
  });

  rangeInput.oninput = () => {
    if (!predicted || (moment !== 1 && moment !== 2)) return;
    const value = Number(rangeInput.value);
    if (moment === 1) {
      voltage = value;
      rangeValue.textContent = `${value} V`;
    } else {
      seriesOhms = value;
      rangeValue.textContent = `${value} Ω`;
    }
    applyVisualState();
    if (voltage > 12) reveal("With resistance fixed in this model, raising the voltage increases current and lamp power.");
    if (seriesOhms > 0) reveal("At 12 V, the added series resistance reduces the current and the same lamp dims.");
  };

  flowBtn.onclick = () => {
    if (!predicted || moment !== 3) return;
    flowMode = flowMode === "electrons" ? "conventional" : "electrons";
    flowBtn.classList.toggle("amber", flowMode === "conventional");
    flowBtn.textContent = flowMode === "electrons"
      ? "Showing electrons (− → +) · Tap to compare I"
      : "Showing conventional I (+ → −) · Tap for e⁻";
    playSfx?.("toggle");
    applyVisualState();
    reveal("In the external wire, electrons drift from − to + and conventional current points from + to −.");
  };

  checkBtn.onclick = () => {
    if (!observed || checkBtn.disabled) return;
    checkBtn.disabled = true;
    const experiment = experiments[moment];
    answer.textContent = experiment.answer;
    answer.hidden = false;
    if (rewarded.has(moment)) {
      say?.(experiment.answer, "happy");
    } else {
      rewarded.add(moment);
      reward(10, experiment.name, experiment.answer);
    }
    furthestMoment = Math.max(furthestMoment, Math.min(experiments.length - 1, moment + 1));
    updateDots();
    nextBtn.hidden = moment === experiments.length - 1;
  };
  nextBtn.onclick = () => {
    setMoment(moment + 1);
    predictions.querySelector("button")?.focus();
  };

  function tick() {
    if (destroyed) return;
    if (closed) {
      const dir = flowMode === "electrons" ? -1 : 1;
      phase += dir * (0.001 + (voltage / (LAMP_OHMS + seriesOhms)) * 0.0023);
    }
    for (let i = 0; i < BEAD_COUNT; i++) {
      const [bx, by] = sampleLoop(phase + i / BEAD_COUNT);
      beads[i].c.setAttribute("cx", bx.toFixed(1));
      beads[i].c.setAttribute("cy", by.toFixed(1));
      if (beads[i].showLbl) {
        beads[i].l.setAttribute("x", bx.toFixed(1));
        beads[i].l.setAttribute("y", (by - 12).toFixed(1));
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  setMoment(0);
  rafId = requestAnimationFrame(tick);

  return {
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      root.remove();
    },
  };
}
