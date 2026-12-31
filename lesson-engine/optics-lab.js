/**
 * Open-Sky Optics Lab — NCERT Class 10 Chapter 10 (Human Eye & Colourful World)
 * Discovery Pedagogy Engine:
 *   Beat 1 (Mystery + Prediction Gate): Observe the puzzle; commit to a prediction before unlocking controls.
 *   Beat 2 (Guided Experiment): Manipulate ONE clear variable and watch live optical mechanism respond.
 *   Beat 3 (Reveal + Rule Named + Board Check): Name the law/defect after discovery + 1-tap CBSE check + chime.
 */

const SVG_NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}) => {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};

function injectCss() {
  if (document.getElementById("optics-lab-css")) return;
  const st = document.createElement("style");
  st.id = "optics-lab-css";
  st.textContent = `
    .ol-root {
      position: fixed;
      inset: 0;
      z-index: 6;
      pointer-events: none;
    }
    .ol-svg {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
    .ol-hit {
      cursor: pointer;
      pointer-events: auto;
    }
    .ol-controls {
      position: fixed;
      left: 50%;
      bottom: calc(64px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 9px;
      pointer-events: auto;
      z-index: 10;
      max-width: 92vw;
    }
    .ol-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      flex-wrap: wrap;
      font: 500 12px/1.2 ui-monospace, Menlo, monospace;
      color: rgba(246, 239, 227, 0.9);
      letter-spacing: 0.05em;
    }
    .ol-row input[type="range"] {
      width: min(230px, 56vw);
      accent-color: #5ce1d6;
      cursor: pointer;
    }
    .ol-row input[type="range"].amber { accent-color: #f2b35e; }
    .ol-btn {
      border: 1px solid rgba(92, 225, 214, 0.45);
      background: rgba(16, 24, 34, 0.65);
      color: #5ce1d6;
      border-radius: 999px;
      padding: 7px 14px;
      font: 600 11px/1.15 ui-monospace, Menlo, monospace;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      cursor: pointer;
      transition: background 140ms ease, color 140ms ease, transform 140ms ease;
    }
    .ol-btn:hover { background: rgba(92, 225, 214, 0.18); transform: translateY(-1px); }
    .ol-btn.amber { border-color: rgba(242, 179, 94, 0.55); color: #f2b35e; }
    .ol-btn.amber:hover { background: rgba(242, 179, 94, 0.18); }
    .ol-btn.ok { border-color: rgba(134, 214, 163, 0.78); color: #86d6a3; background: rgba(22, 46, 34, 0.65); }
    .ol-readout {
      font: 600 12.5px/1.2 ui-monospace, Menlo, monospace;
      color: #f2b35e;
      letter-spacing: 0.05em;
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.65);
      text-align: center;
    }
    .ol-label {
      font: 500 12px/1.15 system-ui, -apple-system, sans-serif;
      fill: rgba(246, 239, 227, 0.88);
    }
    .ol-label-mono {
      font: 600 11px/1.1 ui-monospace, Menlo, monospace;
      fill: #5ce1d6;
    }
  `;
  document.head.appendChild(st);
}

function makeText(x, y, txt, cls = "ol-label", anchor = "middle", fill = null) {
  const t = el("text", { x, y, "text-anchor": anchor, class: cls });
  if (fill) t.setAttribute("fill", fill);
  t.textContent = txt;
  return t;
}

export function mountOpticsLab({ mode = "eye", playSfx = () => {}, say = () => {} } = {}) {
  injectCss();
  const root = document.createElement("div");
  root.className = "ol-root";
  const svg = el("svg", { class: "ol-svg", viewBox: "0 0 1000 620", preserveAspectRatio: "xMidYMid meet" });
  root.appendChild(svg);
  const controls = document.createElement("div");
  controls.className = "ol-controls";
  root.appendChild(controls);
  document.body.appendChild(root);

  let rafId = 0;
  let dead = false;
  let solved = false;
  let checked = false;

  const celebrate = (msg, onUnlockCheck) => {
    if (solved) return;
    solved = true;
    try { playSfx("chime"); } catch {}
    say(msg, "happy");
    if (typeof onUnlockCheck === "function") onUnlockCheck();
  };

  /** Forced Prediction Gate before interactive experiment unlocks (never spoils answers upfront). */
  const renderPredictGate = ({ prompt, options, onUnlock }) => {
    controls.innerHTML = "";
    const ask = document.createElement("div");
    ask.className = "ol-readout";
    ask.textContent = prompt;
    const row = document.createElement("div");
    row.className = "ol-row";
    for (const opt of options) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = opt.amber ? "ol-btn amber" : "ol-btn";
      b.textContent = opt.label;
      b.onclick = () => {
        try { playSfx("tick"); } catch {}
        say(opt.reply, "curious");
        controls.innerHTML = "";
        onUnlock(opt);
      };
      row.appendChild(b);
    }
    controls.append(ask, row);
  };

  /** Single post-discovery CBSE micro-check pill in bottom bar. */
  const mountBoardCheck = ({ question, answer, praise }) => {
    if (controls.querySelector(".ol-check-row")) return;
    const row = document.createElement("div");
    row.className = "ol-row ol-check-row";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ol-btn";
    btn.textContent = `Board Check: ${question}`;
    btn.onclick = () => {
      if (checked) return;
      checked = true;
      btn.className = "ol-btn ok";
      btn.textContent = `✓ ${answer}`;
      try { playSfx("chime"); } catch {}
      say(praise, "happy");
    };
    row.appendChild(btn);
    controls.appendChild(row);
  };

  const clearSvg = () => {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
  };

  const addDefs = () => {
    const defs = el("defs");
    defs.innerHTML = `
      <radialGradient id="ol-lens-grad" cx="50%" cy="40%" r="60%">
        <stop offset="0%" stop-color="#c9f7ff" stop-opacity="0.72"/>
        <stop offset="100%" stop-color="#38b2ac" stop-opacity="0.22"/>
      </radialGradient>
      <radialGradient id="ol-eye-grad" cx="55%" cy="50%" r="55%">
        <stop offset="0%" stop-color="#1d2d44" stop-opacity="0.62"/>
        <stop offset="100%" stop-color="#0b1320" stop-opacity="0.88"/>
      </radialGradient>
      <filter id="ol-glow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="4" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    `;
    svg.appendChild(defs);
  };

  const drawEyeballBase = (cx = 565, cy = 365, rx = 128, ry = 104, lensRx = 18, lensRy = 42, pupilGap = 24) => {
    svg.appendChild(el("path", {
      d: `M ${cx + rx - 6} ${cy - 14} C ${cx + rx + 42} ${cy - 16}, ${cx + rx + 70} ${cy - 6}, ${cx + rx + 100} ${cy - 4}`,
      stroke: "#e0c097", "stroke-width": 16, fill: "none", "stroke-linecap": "round", opacity: 0.72,
    }));
    svg.appendChild(el("path", {
      d: `M ${cx - rx + 18} ${cy - 54}
          A ${rx} ${ry} 0 1 1 ${cx - rx + 18} ${cy + 54}
          Q ${cx - rx - 22} ${cy} ${cx - rx + 18} ${cy - 54} Z`,
      fill: "url(#ol-eye-grad)", stroke: "rgba(246,239,227,0.55)", "stroke-width": 2.4,
    }));
    svg.appendChild(el("path", {
      d: `M ${cx + 68} ${cy - 86} A ${rx - 14} ${ry - 14} 0 0 1 ${cx + 68} ${cy + 86}`,
      fill: "none", stroke: "#f2b35e", "stroke-width": 4.2, "stroke-linecap": "round", filter: "url(#ol-glow)",
    }));
    const irisX = cx - rx + 44;
    svg.appendChild(el("line", { x1: irisX, y1: cy - 52, x2: irisX, y2: cy - pupilGap, stroke: "#5ce1d6", "stroke-width": 7, "stroke-linecap": "round" }));
    svg.appendChild(el("line", { x1: irisX, y1: cy + pupilGap, x2: irisX, y2: cy + 52, stroke: "#5ce1d6", "stroke-width": 7, "stroke-linecap": "round" }));
    const lx = cx - rx + 68;
    svg.appendChild(el("ellipse", {
      cx: lx, cy, rx: lensRx, ry: lensRy,
      fill: "url(#ol-lens-grad)", stroke: "#9beeff", "stroke-width": 1.8,
    }));
    svg.appendChild(el("line", { x1: lx, y1: cy - lensRy - 2, x2: lx, y2: cy - 82, stroke: "rgba(242,179,94,0.7)", "stroke-width": 4, "stroke-linecap": "round" }));
    svg.appendChild(el("line", { x1: lx, y1: cy + lensRy + 2, x2: lx, y2: cy + 82, stroke: "rgba(242,179,94,0.7)", "stroke-width": 4, "stroke-linecap": "round" }));
    return { lx, retinaX: cx + rx - 14, irisX, corneaX: cx - rx - 2, cy };
  };

  // ---------------- MODE 1: EYE ANATOMY + LIVE PUPIL ----------------
  if (mode === "eye") {
    let pupil = 24;
    let selected = "Iris & Pupil";
    const info = {
      Cornea: "Cornea bends (refracts) most incoming light before it enters the lens.",
      "Iris & Pupil": "Iris expands or shrinks the pupil to control how much light enters.",
      Lens: "Crystalline lens fine-tunes focus so rays land sharply on the retina.",
      Retina: "Retina holds rods & cones that turn light into electrical signals.",
      "Optic Nerve": "Optic nerve carries those signals straight to the brain.",
    };
    const render = () => {
      clearSvg(); addDefs();
      const g = drawEyeballBase(520, 358, 134, 108, 19, 44, pupil);
      for (const frac of [-0.62, 0, 0.62]) {
        const y0 = g.cy + frac * pupil;
        svg.appendChild(el("line", { x1: 210, y1: y0, x2: g.lx, y2: y0, stroke: "#ffe58f", "stroke-width": 2.2, opacity: 0.78 }));
        svg.appendChild(el("line", { x1: g.lx, y1: y0, x2: g.retinaX - 2, y2: g.cy, stroke: "#ffe58f", "stroke-width": 2.0, opacity: 0.72 }));
      }
      svg.appendChild(el("circle", { cx: g.retinaX - 2, cy: g.cy, r: 5.5, fill: "#ffe58f", filter: "url(#ol-glow)" }));
      const marks = [
        { k: "Cornea", x: g.corneaX, y: g.cy, lx: 300, ly: 310 },
        { k: "Iris & Pupil", x: g.irisX, y: g.cy - pupil - 14, lx: 375, ly: 232 },
        { k: "Lens", x: g.lx, y: g.cy + 44, lx: 465, ly: 500 },
        { k: "Retina", x: g.retinaX - 8, y: g.cy - 60, lx: 695, ly: 245 },
        { k: "Optic Nerve", x: g.retinaX + 70, y: g.cy - 6, lx: 760, ly: 360 },
      ];
      for (const m of marks) {
        const active = selected === m.k;
        svg.appendChild(el("line", { x1: m.x, y1: m.y, x2: m.lx, y2: m.ly, stroke: active ? "#f2b35e" : "rgba(246,239,227,0.3)", "stroke-width": active ? 2 : 1.2, "stroke-dasharray": "4 4" }));
        const dot = el("circle", { cx: m.x, cy: m.y, r: active ? 7 : 5, fill: active ? "#f2b35e" : "#5ce1d6", class: "ol-hit" });
        const lbl = makeText(m.lx, m.ly - 8, m.k, active ? "ol-label-mono" : "ol-label", "middle", active ? "#f2b35e" : null);
        lbl.setAttribute("class", `ol-hit ${active ? "ol-label-mono" : "ol-label"}`);
        const pick = () => { selected = m.k; try { playSfx("tick"); } catch {} say(info[m.k], "happy"); render(); };
        dot.addEventListener("click", pick);
        lbl.addEventListener("click", pick);
        svg.append(dot, lbl);
      }
      const ro = controls.querySelector(".ol-readout");
      if (ro) ro.textContent = `BRIGHTNESS -> PUPIL ${pupil <= 16 ? "SMALL (bright light)" : pupil >= 32 ? "WIDE (dim light)" : "NORMAL"}`;
    };
    render();
    say("You walk from noon sunlight into a dark hall. Why can't you see for a moment?", "curious");
    renderPredictGate({
      prompt: "PREDICT: Inside a dark room, what must the pupil do to help you see?",
      options: [
        { label: "Open wider", reply: "Let's test it! Drag the brightness slider from Bright down to Dim and watch the iris." },
        { label: "Shrink smaller", amber: true, reply: "Interesting hypothesis — test it with the slider and watch what happens to light!" },
      ],
      onUnlock: () => {
        const row = document.createElement("div"); row.className = "ol-row";
        const slider = document.createElement("input"); slider.type = "range"; slider.min = "10"; slider.max = "38"; slider.value = String(pupil);
        const readout = document.createElement("div"); readout.className = "ol-readout";
        slider.oninput = () => {
          pupil = 48 - Number(slider.value);
          render();
          if (pupil >= 32) {
            celebrate("Bingo! In dim light the iris relaxes so a wider pupil lets more photons reach the retina.", () => {
              mountBoardCheck({
                question: "Which eye part controls pupil size?",
                answer: "The Iris",
                praise: "Exact NCERT answer: the muscular iris regulates pupil size.",
              });
            });
          }
        };
        row.append("DIM", slider, "BRIGHT");
        controls.append(readout, row);
        render();
      },
    });
  }

  // ---------------- MODE 2: ACCOMMODATION (25 cm to infinity) ----------------
  else if (mode === "accommodation") {
    let dist = 160;
    const render = () => {
      clearSvg(); addDefs();
      const nearFactor = Math.max(0, Math.min(1, (200 - dist) / 175));
      const lensRx = 13 + nearFactor * 14;
      const lensRy = 48 - nearFactor * 8;
      const g = drawEyeballBase(600, 355, 130, 104, lensRx, lensRy, 22);
      const objX = 115 + nearFactor * 245;
      svg.appendChild(el("line", { x1: objX, y1: g.cy + 42, x2: objX, y2: g.cy - 46, stroke: "#f2b35e", "stroke-width": 4, "stroke-linecap": "round" }));
      svg.appendChild(el("polygon", { points: `${objX},${g.cy - 60} ${objX - 9},${g.cy - 42} ${objX + 9},${g.cy - 42}`, fill: "#f2b35e" }));
      svg.appendChild(makeText(objX, g.cy + 62, dist >= 195 ? "∞ (distant)" : `${dist} cm`, "ol-label-mono", "middle"));
      const tipY = g.cy - 50;
      for (const h of [-28, 0, 28]) {
        svg.appendChild(el("line", { x1: objX, y1: tipY, x2: g.lx, y2: g.cy + h, stroke: "#ffe58f", "stroke-width": 2.1, opacity: 0.85 }));
        svg.appendChild(el("line", { x1: g.lx, y1: g.cy + h, x2: g.retinaX - 2, y2: g.cy + 28, stroke: "#ffe58f", "stroke-width": 2.0, opacity: 0.82 }));
      }
      svg.appendChild(el("circle", { cx: g.retinaX - 2, cy: g.cy + 28, r: 5.5, fill: "#86d6a3", filter: "url(#ol-glow)" }));
      svg.appendChild(makeText(g.lx, g.cy - 98, nearFactor > 0.55 ? "Ciliary muscles CONTRACT -> thick lens" : "Ciliary muscles RELAX -> thin lens", "ol-label-mono", "middle", nearFactor > 0.55 ? "#f2b35e" : "#5ce1d6"));
      const ro = controls.querySelector(".ol-readout");
      if (ro) ro.textContent = `OBJECT ${dist >= 195 ? "∞" : dist + " cm"}  ·  FOCAL LENGTH ${(2.5 - nearFactor * 0.22).toFixed(2)} cm`;
    };
    render();
    say("Shift your eyes from a far hill to a phone close up — both look sharp! How does one lens do both?", "curious");
    renderPredictGate({
      prompt: "PREDICT: To focus a near book at 25 cm, must the eye lens get thicker or flatter?",
      options: [
        { label: "Thicker (more curved)", reply: "Good guess! Slide the candle closer toward 25 cm and watch the ciliary muscles work." },
        { label: "Flatter (thinner)", amber: true, reply: "Let's check on the live ray diagram! Slide the object inward toward 25 cm." },
      ],
      onUnlock: () => {
        const row = document.createElement("div"); row.className = "ol-row";
        const slider = document.createElement("input"); slider.type = "range"; slider.min = "25"; slider.max = "200"; slider.value = String(dist); slider.className = "amber";
        const readout = document.createElement("div"); readout.className = "ol-readout";
        slider.oninput = () => {
          dist = Number(slider.value);
          render();
          if (dist <= 30) {
            celebrate("Discovered! Ciliary muscles contract to thicken the lens (shorter focal length) — called accommodation.", () => {
              mountBoardCheck({
                question: "Least distance of distinct vision?",
                answer: "25 cm (normal adult)",
                praise: "Nailed it! Near point = 25 cm, Far point = ∞ for a normal human eye.",
              });
            });
          }
        };
        row.append("25 cm", slider, "∞ Far");
        controls.append(readout, row);
        render();
      },
    });
  }

  // ---------------- MODE 3 & 4: MYOPIA / HYPERMETROPIA + CORRECTIVE LENS ----------------
  else if (mode === "myopia" || mode === "hypermetropia") {
    const isMyopia = mode === "myopia";
    let power = 0;
    const targetPower = isMyopia ? -2.0 : 2.0;
    let predicted = false;

    const render = () => {
      clearSvg(); addDefs();
      const g = drawEyeballBase(620, 355, 130, 104, 18, 42, 22);
      const err = Math.abs(power - targetPower);
      const fixed = err <= 0.25;
      const rawFocusOffset = isMyopia ? -56 : 56;
      const frac = Math.min(1.18, Math.max(-0.2, power / targetPower));
      const focusX = (g.retinaX - 2) + rawFocusOffset * (1 - frac);
      const specX = g.corneaX - 38;

      if (Math.abs(power) > 0.1) {
        const s = Math.min(1, Math.abs(power) / 2.2);
        const bulge = power < 0 ? -(10 * s) : (12 * s);
        svg.appendChild(el("path", {
          d: `M ${specX - 8} ${g.cy - 54} Q ${specX - 8 + bulge} ${g.cy} ${specX - 8} ${g.cy + 54}
              L ${specX + 8} ${g.cy + 54} Q ${specX + 8 - bulge} ${g.cy} ${specX + 8} ${g.cy - 54} Z`,
          fill: "rgba(92, 225, 214, 0.28)", stroke: "#5ce1d6", "stroke-width": 2,
        }));
        svg.appendChild(makeText(specX, g.cy - 68, `${power < 0 ? "Concave" : "Convex"} ${power > 0 ? "+" : ""}${power.toFixed(1)} D`, "ol-label-mono", "middle"));
      }

      const srcX = isMyopia ? 120 : 250;
      for (const h of [-28, 0, 28]) {
        const startY = isMyopia ? g.cy + h : g.cy;
        const specHitY = isMyopia ? g.cy + h : g.cy + h * 0.72;
        const eyeHitY = g.cy + h + (isMyopia ? -h * 0.18 * frac : h * 0.16 * frac);
        if (Math.abs(power) > 0.1) {
          svg.appendChild(el("line", { x1: srcX, y1: startY, x2: specX, y2: specHitY, stroke: "#ffe58f", "stroke-width": 2.1 }));
          svg.appendChild(el("line", { x1: specX, y1: specHitY, x2: g.lx, y2: eyeHitY, stroke: "#ffe58f", "stroke-width": 2.1 }));
        } else {
          svg.appendChild(el("line", { x1: srcX, y1: startY, x2: g.lx, y2: g.cy + h, stroke: "#ffe58f", "stroke-width": 2.1 }));
        }
        const drawEyeY = Math.abs(power) > 0.1 ? eyeHitY : g.cy + h;
        svg.appendChild(el("line", { x1: g.lx, y1: drawEyeY, x2: focusX, y2: g.cy, stroke: fixed ? "#86d6a3" : "#ff8b8b", "stroke-width": 2.1 }));
        if (focusX > g.retinaX - 2) {
          svg.appendChild(el("line", {
            x1: g.retinaX - 2,
            y1: g.cy + (drawEyeY - g.cy) * ((focusX - (g.retinaX - 2)) / Math.max(1, focusX - g.lx)),
            x2: focusX, y2: g.cy, stroke: "#ff8b8b", "stroke-width": 1.6, "stroke-dasharray": "4 4",
          }));
        }
      }

      svg.appendChild(el("circle", { cx: focusX, cy: g.cy, r: 6, fill: fixed ? "#86d6a3" : "#ff6b6b", filter: "url(#ol-glow)" }));
      svg.appendChild(makeText(
        focusX, g.cy + 28,
        fixed ? "On Retina ✓" : isMyopia ? "Focuses EARLY (blurry)" : "Focuses LATE (blurry)",
        "ol-label-mono", "middle", fixed ? "#86d6a3" : "#ff8b8b",
      ));
      svg.appendChild(makeText(g.retinaX + 16, g.cy - 40, "Retina", "ol-label", "start", "#f2b35e"));

      const ro = controls.querySelector(".ol-readout");
      if (ro && predicted) {
        ro.textContent = `TRIAL LENS: ${power > 0 ? "+" : ""}${power.toFixed(1)} D  ·  ${fixed ? "FOCUS LANDED ON RETINA!" : isMyopia ? "STILL TOO STRONG (needs minus power)" : "STILL TOO WEAK (needs plus power)"}`;
      }
      if (fixed && predicted) {
        celebrate(
          isMyopia
            ? "You cured the blur! Myopia (near-sightedness) needs a Concave (-D) lens to diverge distant rays onto the retina."
            : "You cured the blur! Hypermetropia (far-sightedness) needs a Convex (+D) lens to converge near rays onto the retina.",
          () => {
            mountBoardCheck({
              question: isMyopia ? "Formula for lens power (P) when far point = 50 cm?" : "Why do near rays land behind the retina?",
              answer: isMyopia ? "P = 1 / (-0.5 m) = -2.0 D" : "Eyeball too short / lens power too low",
              praise: isMyopia ? "Board ready! P = 1 / f(m) -> -2.0 D concave lens." : "Board ready! Convex lens adds converging power (+D).",
            });
          },
        );
      }
    };

    render();
    say(
      isMyopia
        ? "Aarav reads his textbook clearly, yet the classroom board looks blurry! Notice rays meet BEFORE the retina."
        : "Meera sees cricket scores across the field clearly, yet tiny book print blurs! Notice rays aim BEHIND the retina.",
      "curious",
    );
    renderPredictGate({
      prompt: isMyopia
        ? "PREDICT: Since rays bend TOO soon before the retina, what must glasses do?"
        : "PREDICT: Since near rays meet TOO late behind the retina, what must glasses do?",
      options: isMyopia
        ? [
            { label: "Spread rays out slightly", reply: "Let's test that! Slide lens power toward negative (-D) and try landing the green dot on the retina." },
            { label: "Bend rays even more", amber: true, reply: "Let's test with negative vs zero lens power — watch which direction shifts the red focus!" },
          ]
        : [
            { label: "Converge rays earlier", reply: "Let's test that! Slide positive converging power (+D) and move the focus onto the retina." },
            { label: "Spread rays wider", amber: true, reply: "Interesting prediction — slide the lens power and watch where the rays actually shift!" },
          ],
      onUnlock: () => {
        predicted = true;
        const row = document.createElement("div"); row.className = "ol-row";
        const slider = document.createElement("input");
        slider.type = "range";
        slider.min = isMyopia ? "-2.5" : "0";
        slider.max = isMyopia ? "0" : "2.5";
        slider.step = "0.1";
        slider.value = "0";
        const readout = document.createElement("div"); readout.className = "ol-readout";
        slider.oninput = () => { power = Number(slider.value); render(); };
        row.append(isMyopia ? "-2.5 D (Concave)" : "0 D", slider, isMyopia ? "0 D" : "+2.5 D (Convex)");
        controls.append(readout, row);
        render();
      },
    });
  }

  // ---------------- MODE 5: PRISM DISPERSION (REAL SNELL'S LAW) ----------------
  else if (mode === "prism") {
    let incDeg = 42;
    let predicted = false;
    const colors = [
      { n: 1.513, c: "#ff4d4f", name: "Red" },
      { n: 1.517, c: "#ff922b", name: "Orange" },
      { n: 1.520, c: "#ffd43b", name: "Yellow" },
      { n: 1.524, c: "#51cf66", name: "Green" },
      { n: 1.529, c: "#339af0", name: "Blue" },
      { n: 1.533, c: "#5c7cfa", name: "Indigo" },
      { n: 1.539, c: "#cc5de8", name: "Violet" },
    ];
    const render = () => {
      clearSvg(); addDefs();
      const A = { x: 470, y: 215 }, B = { x: 350, y: 435 }, C = { x: 590, y: 435 };
      svg.appendChild(el("polygon", {
        points: `${A.x},${A.y} ${B.x},${B.y} ${C.x},${C.y}`,
        fill: "rgba(155, 238, 255, 0.14)", stroke: "#9beeff", "stroke-width": 2.4,
      }));
      const hitX = 412, hitY = 322;
      const inRad = ((incDeg - 30) * Math.PI) / 180;
      const startX = hitX - 240 * Math.cos(inRad);
      const startY = hitY + 240 * Math.sin(inRad);
      svg.appendChild(el("line", { x1: startX, y1: startY, x2: hitX, y2: hitY, stroke: "#ffffff", "stroke-width": 4.2, filter: "url(#ol-glow)" }));
      svg.appendChild(makeText(startX + 46, startY - 14, "White Sunlight", "ol-label-mono", "start", "#fff"));
      const apex = 60;
      const i1 = (incDeg * Math.PI) / 180;
      let devRed = 0, devViolet = 0;
      colors.forEach((col, idx) => {
        const r1 = Math.asin(Math.max(-0.99, Math.min(0.99, Math.sin(i1) / col.n)));
        const r2 = (apex * Math.PI) / 180 - r1;
        const sinI2 = Math.min(0.99, col.n * Math.sin(r2));
        const i2 = Math.asin(sinI2);
        const deltaDeg = incDeg + (i2 * 180) / Math.PI - apex;
        if (idx === 0) devRed = deltaDeg;
        if (idx === colors.length - 1) devViolet = deltaDeg;
        const exitX = 532 + idx * 1.5;
        const exitY = 315 + idx * 7.5;
        const outAngle = ((deltaDeg - (incDeg - 30) * 0.35) * Math.PI) / 180;
        const endX = exitX + 270 * Math.cos(outAngle);
        const endY = exitY + 270 * Math.sin(outAngle);
        svg.appendChild(el("line", { x1: hitX, y1: hitY, x2: exitX, y2: exitY, stroke: col.c, "stroke-width": 2.4, opacity: 0.72 }));
        svg.appendChild(el("line", { x1: exitX, y1: exitY, x2: endX, y2: endY, stroke: col.c, "stroke-width": 3.2, opacity: 0.92 }));
        if (idx === 0 || idx === 3 || idx === 6) {
          svg.appendChild(makeText(endX + 10, endY + 4, col.name, "ol-label-mono", "start", col.c));
        }
      });
      const ro = controls.querySelector(".ol-readout");
      if (ro && predicted) ro.textContent = `INCIDENCE ${incDeg}°  ·  δ(Red) = ${devRed.toFixed(1)}°  ·  δ(Violet) = ${devViolet.toFixed(1)}°`;
    };
    render();
    say("One white sunbeam hits triangular glass — 7 colours emerge! Does glass paint them, or split them?", "curious");
    renderPredictGate({
      prompt: "PREDICT: Inside glass, which colour slows down and bends the MOST?",
      options: [
        { label: "Violet", reply: "Let's check Snell's law! Slide incidence angle and compare δ(Violet) vs δ(Red)." },
        { label: "Red", amber: true, reply: "Test it live! Slide the angle and check both δ readouts side by side." },
      ],
      onUnlock: () => {
        predicted = true;
        const row = document.createElement("div"); row.className = "ol-row";
        const slider = document.createElement("input"); slider.type = "range"; slider.min = "36"; slider.max = "64"; slider.value = String(incDeg);
        const readout = document.createElement("div"); readout.className = "ol-readout";
        slider.oninput = () => {
          incDeg = Number(slider.value);
          render();
          if (incDeg >= 48 && incDeg <= 53) {
            celebrate("Discovered! White light is a bundle of speeds in glass — shorter-wavelength Violet bends most (n=1.539 > n_red=1.513).", () => {
              mountBoardCheck({
                question: "Why doesn't a flat glass slab show wide colour bands?",
                answer: "Parallel faces recombine rays!",
                praise: "Spot on! Only non-parallel prism faces (apex A) separate emergent rays cleanly.",
              });
            });
          }
        };
        row.append("Angle 36°", slider, "64°");
        controls.append(readout, row);
        render();
      },
    });
  }

  // ---------------- MODE 6: RAYLEIGH SCATTERING (ANIMATED SKY + PHOTONS) ----------------
  else if (mode === "scattering") {
    let elev = 78;
    let predicted = false;
    const photons = Array.from({ length: 24 }, (_, i) => ({
      t: i / 24,
      lane: ((i * 37) % 100) / 100 - 0.5,
      isBlue: i % 3 !== 0,
    }));
    const renderFrame = (dt) => {
      if (dead) return;
      clearSvg(); addDefs();
      const sunset = Math.max(0, Math.min(1, (45 - elev) / 40));
      const atm = 1 / Math.sin(Math.max(5, elev) * Math.PI / 180);
      const skyTop = `rgb(${Math.round(18 + sunset * 130)}, ${Math.round(68 - sunset * 28)}, ${Math.round(165 - sunset * 105)})`;
      const skyHor = `rgb(${Math.round(80 + sunset * 165)}, ${Math.round(150 - sunset * 62)}, ${Math.round(230 - sunset * 170)})`;

      const defs = svg.querySelector("defs");
      const sg = el("linearGradient", { id: "ol-sky-g", x1: "0%", y1: "0%", x2: "0%", y2: "100%" });
      sg.innerHTML = `<stop offset="0%" stop-color="${skyTop}" stop-opacity="0.72"/><stop offset="100%" stop-color="${skyHor}" stop-opacity="0.62"/>`;
      defs.appendChild(sg);
      svg.appendChild(el("rect", { x: 110, y: 175, width: 780, height: 290, rx: 28, fill: "url(#ol-sky-g)", stroke: "rgba(255,255,255,0.16)" }));
      const sunX = 180 + (elev / 90) * 180;
      const sunY = 430 - (elev / 90) * 210;
      const sunColor = sunset > 0.5 ? "#ff6b35" : sunset > 0.2 ? "#ffbe55" : "#fff5c2";
      svg.appendChild(el("circle", { cx: sunX, cy: sunY, r: 28, fill: sunColor, filter: "url(#ol-glow)" }));
      const obsX = 760, obsY = 448;
      svg.appendChild(el("circle", { cx: obsX, cy: obsY - 12, r: 9, fill: "#f6efe3" }));
      svg.appendChild(makeText(obsX, obsY + 12, "Observer", "ol-label", "middle"));

      for (const p of photons) {
        p.t = (p.t + dt * 0.22) % 1;
        const px = sunX + (obsX - sunX) * p.t;
        const py = sunY + (obsY - 14 - sunY) * p.t + p.lane * 28 * (1 - p.t);
        if (p.isBlue) {
          const scatterAt = 0.22 + Math.abs(p.lane) * 0.45;
          if (p.t > scatterAt) {
            const d = (p.t - scatterAt) * 180;
            const ang = p.lane >= 0 ? -1.1 : 1.1;
            svg.appendChild(el("circle", { cx: px + Math.cos(ang) * d * 0.5, cy: py + Math.sin(ang) * d, r: 3.6, fill: "#5ec8ff", opacity: Math.max(0.15, 0.9 - d / 180) }));
          } else {
            svg.appendChild(el("circle", { cx: px, cy: py, r: 3.5, fill: "#5ec8ff", opacity: 0.9 }));
          }
        } else {
          svg.appendChild(el("circle", { cx: px, cy: py, r: 4.0, fill: "#ff6b57", opacity: 0.95 }));
        }
      }

      const relBlue = Math.max(12, Math.round(100 - sunset * 82));
      svg.appendChild(makeText(140, 212, `Air path ≈ ${atm.toFixed(1)} atm`, "ol-label-mono", "start", "#fff"));
      svg.appendChild(el("rect", { x: 140, y: 224, width: relBlue * 1.4, height: 10, rx: 5, fill: "#5ec8ff" }));
      svg.appendChild(makeText(140 + relBlue * 1.4 + 10, 233, `Blue reaching eye: ${relBlue}%`, "ol-label", "start", "#9beeff"));
      svg.appendChild(el("rect", { x: 140, y: 242, width: 136, height: 10, rx: 5, fill: "#ff6b57" }));
      svg.appendChild(makeText(286, 251, "Red reaching eye: ~96%", "ol-label", "start", "#ffb199"));

      const ro = controls.querySelector(".ol-readout");
      if (ro && predicted) ro.textContent = `SUN ${elev}°  ·  ${sunset > 0.55 ? "RED SUNSET (long path strips blue)" : sunset > 0.2 ? "GOLDEN HOUR" : "BLUE SKY (short path scatters blue overhead)"}`;
      rafId = requestAnimationFrame(() => renderFrame(0.032));
    };

    renderFrame(0.016);
    say("Sunlight is white, yet our sky turns bright blue at noon and fiery red at sunset — why both from one Sun?", "curious");
    renderPredictGate({
      prompt: "PREDICT: What happens to shorter blue wavelengths over a very long sunset air path?",
      options: [
        { label: "Scatter out before reaching us", reply: "Let's test it! Drag the Sun from 90° Noon down to 5° Sunset." },
        { label: "Speed up & disappear", amber: true, reply: "Drag the Sun to 5° Sunset and track blue vs red dots!" },
      ],
      onUnlock: () => {
        predicted = true;
        const row = document.createElement("div"); row.className = "ol-row";
        const slider = document.createElement("input"); slider.type = "range"; slider.min = "5"; slider.max = "90"; slider.value = String(elev); slider.className = "amber";
        const readout = document.createElement("div"); readout.className = "ol-readout";
        slider.oninput = () => {
          elev = Number(slider.value);
          if (elev <= 10) {
            celebrate("Discovered! Fine N2/O2 molecules scatter short blue light (~1/λ⁴) — at sunset, only longer red reaches your eyes.", () => {
              mountBoardCheck({
                question: "What colour would the sky be in space (no atmosphere)?",
                answer: "Black (zero scattering!)",
                praise: "Exact CBSE answer: astronauts see a dark black sky because there are no molecules to scatter sunlight.",
              });
            });
          }
        };
        row.append("5° Sunset", slider, "90° Noon");
        controls.append(readout, row);
      },
    });
  }

  return () => {
    dead = true;
    cancelAnimationFrame(rafId);
    root.remove();
  };
}
