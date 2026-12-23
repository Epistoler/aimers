// Lightweight editorial vector silhouettes for AIMERS story scenes.
// Crisp, respectful, clear-pose SVG figures (zero external images, zero heavy meshes).
// Supports calm stride animation and instant static pose under reduced motion.

const NS = "http://www.w3.org/2000/svg";

export const FIGURE_POSES = Object.freeze([
  "walker",
  "leader_walk",
  "march_group",
  "dandi_bend",
  "family_salt",
  "tax_barrier",
  "farmer_bare",
  "farmer_green",
]);

function svgEl(tag, attrs = {}) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

function addWalker(g, { x = 0, y = 0, scale = 1, color = "#f3ead8", accent = "#7ec4f2", staff = false, sari = false, turban = false, delay = 0 } = {}) {
  const wrap = svgEl("g", {
    transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale})`,
    class: "st-fig st-walker",
  });
  wrap.style.animationDelay = `${delay}s`;

  // Ground shadow
  wrap.append(svgEl("ellipse", { cx: 0, cy: 2, rx: 9, ry: 2.6, fill: "#05070b", opacity: 0.45 }));

  // Legs (stride silhouette)
  const legA = svgEl("path", { d: "M-2 -18 L-7 -1", stroke: color, "stroke-width": 4.2, "stroke-linecap": "round", class: "st-leg-a" });
  const legB = svgEl("path", { d: "M2 -18 L7 -2", stroke: color, "stroke-width": 4.2, "stroke-linecap": "round", class: "st-leg-b" });
  wrap.append(legA, legB);

  // Torso / drape
  if (sari) {
    wrap.append(svgEl("path", { d: "M-7 -33 Q0 -35 7 -33 L10 -6 L-9 -6 Z", fill: accent, opacity: 0.92 }));
    wrap.append(svgEl("path", { d: "M-6 -33 Q1 -26 8 -20 L6 -33 Z", fill: color, opacity: 0.85 }));
  } else {
    wrap.append(svgEl("path", { d: "M-6 -33 Q0 -35 6 -33 L8 -14 L-8 -14 Z", fill: color }));
    if (staff) {
      // Draped shawl accent for leader silhouette
      wrap.append(svgEl("path", { d: "M-6 -32 Q2 -28 7 -19 L4 -33 Z", fill: accent, opacity: 0.85 }));
    }
  }

  // Arms
  wrap.append(svgEl("path", { d: "M-5 -31 L-10 -19", stroke: color, "stroke-width": 3.4, "stroke-linecap": "round" }));
  wrap.append(svgEl("path", { d: staff ? "M5 -31 L11 -22" : "M5 -31 L10 -19", stroke: color, "stroke-width": 3.4, "stroke-linecap": "round" }));

  // Head (+ optional turban)
  wrap.append(svgEl("circle", { cx: 0, cy: -41, r: 5.8, fill: color }));
  if (turban) {
    wrap.append(svgEl("path", { d: "M-6.5 -43 Q0 -50 6.5 -43 Q0 -40 -6.5 -43 Z", fill: accent }));
  }

  // Walking staff
  if (staff) {
    wrap.append(svgEl("line", { x1: 12.5, y1: -34, x2: 10.5, y2: 2, stroke: "#f2d8aa", "stroke-width": 2.2, "stroke-linecap": "round" }));
  }
  g.append(wrap);
  return wrap;
}

export function drawFigure(parent, pose, opts = {}) {
  const { x = 0, y = 0, scale = 1, color = "#f3ead8", accent = "#7ec4f2", flip = false } = opts;
  const root = svgEl("g", {
    transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${flip ? -scale : scale} ${scale})`,
    class: `st-pose-${pose}`,
  });

  if (pose === "walker") {
    addWalker(root, { color, accent, delay: opts.delay || 0 });
  } else if (pose === "leader_walk") {
    addWalker(root, { color: "#f7efe0", accent, staff: true, delay: 0 });
  } else if (pose === "march_group") {
    // Cohesive 5-person silhouette group for map route travel!
    const members = [
      { x: -16, y: 5, scale: 0.56, sari: true, delay: 0.12 },
      { x: -8, y: -3, scale: 0.58, turban: true, delay: 0.25 },
      { x: -1, y: 6, scale: 0.56, delay: 0.05 },
      { x: 6, y: -2, scale: 0.57, sari: true, delay: 0.32 },
      { x: 14, y: 3, scale: 0.68, staff: true, delay: 0 },
    ];
    members.forEach((m) => addWalker(root, { ...m, color: "#f3ead8", accent }));
  } else if (pose === "dandi_bend") {
    // Iconic coastal reconstruction silhouette lifting sea salt from tidal crust.
    root.append(svgEl("ellipse", { cx: 4, cy: 3, rx: 28, ry: 4.5, fill: "#05070b", opacity: 0.45 }));
    // Salt pan crust shimmer
    root.append(svgEl("ellipse", { cx: 26, cy: 2, rx: 22, ry: 5, fill: "#eaf3fb", opacity: 0.9 }));
    root.append(svgEl("ellipse", { cx: 26, cy: 1.5, rx: 14, ry: 2.5, fill: "#ffffff" }));
    // Bending figure
    root.append(
      svgEl("path", { d: "M-12 0 L-8 -20 Q-7 -25 -1 -24 L3 0", fill: "none", stroke: color, "stroke-width": 4.8, "stroke-linecap": "round", "stroke-linejoin": "round" }),
      svgEl("path", { d: "M-9 -21 Q2 -36 16 -26 L12 -18 Q0 -25 -6 -17 Z", fill: color }),
      svgEl("path", { d: "M0 -28 Q9 -31 15 -24", fill: "none", stroke: accent, "stroke-width": 4.2, "stroke-linecap": "round" }),
      svgEl("circle", { cx: 21, cy: -22, r: 5.5, fill: color }),
      svgEl("path", { d: "M15 -18 L24 -2", stroke: color, "stroke-width": 3.5, "stroke-linecap": "round" }),
      // Handful of white salt crystals lifted
      svgEl("circle", { cx: 25, cy: -3, r: 3.4, fill: "#ffffff" }),
      svgEl("circle", { cx: 29, cy: -7, r: 1.6, fill: "#ffffff", opacity: 0.9 }),
      svgEl("circle", { cx: 23, cy: -9, r: 1.4, fill: accent, opacity: 0.95 }),
    );
    // Companion silhouettes behind holding quiet witness
    addWalker(root, { x: -34, y: 1, scale: 0.72, sari: true, color: "#cfd8e3", accent });
    addWalker(root, { x: -50, y: 2, scale: 0.68, turban: true, color: "#b6c4d4", accent });
  } else if (pose === "family_salt") {
    // Everyday home scene: woman stirring pot + child + small glowing salt bowl on ground.
    root.append(svgEl("ellipse", { cx: 0, cy: 3, rx: 48, ry: 6, fill: "#05070b", opacity: 0.45 }));
    // Hearth & clay pot
    root.append(
      svgEl("path", { d: "M-10 2 Q-2 -9 10 -9 Q22 -9 30 2 Z", fill: "#382c24", stroke: "#5c4a3c", "stroke-width": 1.2 }),
      svgEl("ellipse", { cx: 10, cy: -6, rx: 8, ry: 2.5, fill: "#f2a65a", opacity: 0.75 }),
      svgEl("path", { d: "M-2 -18 Q-2 -28 10 -28 Q22 -28 22 -18 Q22 -8 10 -8 Q-2 -8 -2 -18 Z", fill: "#9b5e43", stroke: "#d49876", "stroke-width": 1.2 }),
      svgEl("ellipse", { cx: 10, cy: -26, rx: 9, ry: 2.5, fill: "#5a3525" }),
      // Steam curls
      svgEl("path", { d: "M6 -33 Q3 -41 8 -48 M14 -32 Q18 -40 13 -48", fill: "none", stroke: "#f3ead8", "stroke-width": 1.6, "stroke-linecap": "round", opacity: 0.45 }),
    );
    // Highlighted salt bowl in foreground (focal cue!)
    root.append(
      svgEl("ellipse", { cx: 42, cy: -4, rx: 14, ry: 10, fill: accent, opacity: 0.16 }),
      svgEl("path", { d: "M30 -2 Q42 6 54 -2 L51 3 Q42 8 33 3 Z", fill: "#596a7a" }),
      svgEl("path", { d: "M31 -2 Q42 -12 53 -2 Z", fill: "#f7fbff", stroke: accent, "stroke-width": 1.3 }),
    );
    // Seated woman (sari silhouette)
    root.append(
      svgEl("path", { d: "M-44 1 Q-40 -26 -24 -28 L-16 -24 L-12 1 Z", fill: accent, opacity: 0.9 }),
      svgEl("path", { d: "M-32 -28 Q-20 -20 -12 -14", stroke: "#f3ead8", "stroke-width": 3.5, "stroke-linecap": "round" }),
      svgEl("line", { x1: -12, y1: -14, x2: 10, y2: -24, stroke: "#d9b98c", "stroke-width": 2 }),
      svgEl("circle", { cx: -29, cy: -36, r: 6.2, fill: "#f3ead8" }),
      svgEl("path", { d: "M-36 -37 Q-32 -45 -22 -37", fill: accent, opacity: 0.95 }),
    );
    // Standing child watching the salt bowl (gentle flared tunic)
    root.append(
      svgEl("path", { d: "M65 1 L66 -13 M73 1 L72 -13", fill: "none", stroke: "#f3ead8", "stroke-width": 3.2, "stroke-linecap": "round" }),
      svgEl("path", { d: "M64 -28 L74 -28 L77 -12 L61 -12 Z", fill: "#d9e3ee" }),
      svgEl("path", { d: "M64 -25 L54 -14", stroke: "#f3ead8", "stroke-width": 3, "stroke-linecap": "round" }),
      svgEl("circle", { cx: 69, cy: -34, r: 5, fill: "#f3ead8" }),
    );
  } else if (pose === "tax_barrier") {
    // Locked tax-monopoly crate & official silhouette representing the Salt Law barrier.
    root.append(
      svgEl("ellipse", { cx: 0, cy: 3, rx: 32, ry: 4.5, fill: "#05070b", opacity: 0.45 }),
      svgEl("rect", { x: -24, y: -26, width: 48, height: 27, rx: 4, fill: "#28323f", stroke: "#ef7d6b", "stroke-width": 1.6 }),
      svgEl("path", { d: "M-24 -12 L24 -12 M0 -26 L0 1", stroke: "#485668", "stroke-width": 1.5 }),
      // Lock badge
      svgEl("circle", { cx: 0, cy: -12, r: 7.5, fill: "#0b0f16", stroke: "#ef7d6b", "stroke-width": 1.6 }),
      svgEl("rect", { x: -3.2, y: -12, width: 6.4, height: 5, rx: 1, fill: "#ef7d6b" }),
      svgEl("path", { d: "M-2.2 -12 V-15 A2.2 2.2 0 0 1 2.2 -15 V-12", fill: "none", stroke: "#ef7d6b", "stroke-width": 1.4 }),
      // Small official cap silhouette beside barrier
      svgEl("path", { d: "M34 1 L35 -28 L45 -28 L46 1 Z", fill: "#384658" }),
      svgEl("circle", { cx: 40, cy: -35, r: 5.2, fill: "#b8c4d4" }),
      svgEl("path", { d: "M33 -38 H47 L45 -43 H35 Z", fill: "#2c3645" }),
    );
  } else if (pose === "farmer_bare" || pose === "farmer_green") {
    const happy = pose === "farmer_green";
    root.append(svgEl("ellipse", { cx: 0, cy: 2, rx: 16, ry: 3.5, fill: "#05070b", opacity: 0.45 }));
    // Villager silhouette with clear posture (shoulders slightly stooped if eroded vs upright if healthy)
    root.append(
      svgEl("path", { d: "M-4 0 L-3 -16 L3 -16 L5 0", fill: "none", stroke: color, "stroke-width": 4, "stroke-linecap": "round" }),
      svgEl("path", { d: happy ? "M-6 -32 Q0 -34 6 -32 L8 -14 L-7 -14 Z" : "M-5 -29 Q1 -32 7 -28 L6 -13 L-7 -13 Z", fill: happy ? accent : "#9b8e7f" }),
      svgEl("path", { d: happy ? "M-5 -29 L-12 -18" : "M-5 -26 L-10 -15", stroke: color, "stroke-width": 3, "stroke-linecap": "round" }),
      svgEl("path", { d: happy ? "M5 -29 L13 -22" : "M6 -26 L12 -17", stroke: color, "stroke-width": 3, "stroke-linecap": "round" }),
      svgEl("circle", { cx: happy ? 0 : 2, cy: happy ? -39 : -35, r: 5.2, fill: color }),
      svgEl("path", { d: happy ? "M-6 -41 Q0 -48 6 -41 Z" : "M-4 -37 Q2 -43 8 -37 Z", fill: happy ? "#f3ead8" : "#6b6156" }),
    );
    if (happy) {
      // Sprouts / crops right beside villager
      root.append(
        svgEl("path", { d: "M16 1 V-12 M16 -7 Q21 -12 24 -9 M16 -5 Q11 -10 8 -7", fill: "none", stroke: "#8fd49b", "stroke-width": 2.2, "stroke-linecap": "round" }),
        svgEl("path", { d: "M27 1 V-9 M27 -5 Q32 -9 34 -6", fill: "none", stroke: "#8fd49b", "stroke-width": 2, "stroke-linecap": "round" }),
      );
    } else {
      // Cracked dry patch beside villager
      root.append(svgEl("path", { d: "M13 0 L24 0 M16 -2 L19 2 M21 -1 L25 2", stroke: "#c47c64", "stroke-width": 1.6, "stroke-linecap": "round" }));
    }
  }

  parent.append(root);
  return root;
}
