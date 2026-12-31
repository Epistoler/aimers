/**
 * Shared customizable Mascot SVG renderer & Canvas2D painter (used by both
 * Sprout Studio drag-and-drop builder, live Teacher player, PNG & Video export).
 */

export const MASCOT_TOPPERS = ["sprout", "ears", "halo", "antenna", "crown", "none"];
export const MASCOT_EYES = ["glossy", "happy", "sparkle", "sleepy"];

export const DEFAULT_MASCOT = {
  id: "sprout-default",
  name: "Sprout",
  bodyColor: "#fcf0e0",
  accentColor: "#77d19f",
  blushColor: "#f7998f",
  topper: "sprout",
  eyeStyle: "glossy",
  scale: 1.0,
  emotion: "happy",
};

const SVG_NS = "http://www.w3.org/2000/svg";
function el(tag, attrs = {}) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

export function buildMascotSvg(cfg = {}, { emotion = "idle", blink = 0, talking = false } = {}) {
  const m = { ...DEFAULT_MASCOT, ...cfg };
  const svg = el("svg", { viewBox: "0 0 220 220", class: "mascot-svg" });
  const body = m.bodyColor || "#fcf0e0";
  const acc = m.accentColor || "#77d19f";
  const blush = m.blushColor || "#f7998f";
  const emo = emotion || m.emotion || "idle";

  // Topper
  if (m.topper === "sprout") {
    svg.append(
      el("path", { d: "M110 50 C108 32 108 26 110 18", stroke: acc, "stroke-width": 6, "stroke-linecap": "round", fill: "none" }),
      el("ellipse", { cx: 91, cy: 23, rx: 19, ry: 9, transform: "rotate(-28 91 23)", fill: acc }),
      el("ellipse", { cx: 129, cy: 25, rx: 17, ry: 8, transform: "rotate(28 129 25)", fill: acc, opacity: 0.88 }),
    );
  } else if (m.topper === "ears") {
    svg.append(
      el("ellipse", { cx: 74, cy: 52, rx: 16, ry: 28, transform: "rotate(-22 74 52)", fill: body }),
      el("ellipse", { cx: 146, cy: 52, rx: 16, ry: 28, transform: "rotate(22 146 52)", fill: body }),
      el("ellipse", { cx: 74, cy: 54, rx: 8, ry: 17, transform: "rotate(-22 74 54)", fill: blush, opacity: 0.5 }),
      el("ellipse", { cx: 146, cy: 54, rx: 8, ry: 17, transform: "rotate(22 146 54)", fill: blush, opacity: 0.5 }),
    );
  } else if (m.topper === "halo") {
    svg.append(el("ellipse", { cx: 110, cy: 26, rx: 40, ry: 9, fill: "none", stroke: "#ffd479", "stroke-width": 5 }));
  } else if (m.topper === "antenna") {
    svg.append(
      el("line", { x1: 110, y1: 50, x2: 110, y2: 24, stroke: acc, "stroke-width": 5, "stroke-linecap": "round" }),
      el("circle", { cx: 110, cy: 19, r: 9, fill: acc }),
      el("circle", { cx: 107, cy: 16, r: 3, fill: "#fff", opacity: 0.85 }),
    );
  } else if (m.topper === "crown") {
    svg.append(
      el("path", { d: "M78 52 L84 26 L100 40 L110 20 L120 40 L136 26 L142 52 Z", fill: "#ffd479", stroke: "#c7922e", "stroke-width": 2, "stroke-linejoin": "round" }),
    );
  }

  // Calm detached hands & feet
  svg.append(
    el("ellipse", { cx: 30, cy: 114, rx: 16, ry: 18, fill: body, opacity: 0.96 }),
    el("ellipse", { cx: 190, cy: 114, rx: 16, ry: 18, fill: body, opacity: 0.96 }),
    el("ellipse", { cx: 84, cy: 186, rx: 17, ry: 10, fill: acc }),
    el("ellipse", { cx: 136, cy: 186, rx: 17, ry: 10, fill: acc }),
    el("path", { d: "M110 48 C154 48 168 88 168 122 C168 156 144 172 110 172 C76 172 52 156 52 122 C52 88 66 48 110 48 Z", fill: body }),
    el("ellipse", { cx: 78, cy: 123, rx: 11, ry: 6, fill: blush, opacity: 0.5 }),
    el("ellipse", { cx: 142, cy: 123, rx: 11, ry: 6, fill: blush, opacity: 0.5 }),
  );

  // Eyes
  const style = emo === "happy" && m.eyeStyle === "glossy" ? "happy" : m.eyeStyle;
  if (style === "happy" || blink > 0.7) {
    svg.append(
      el("path", { d: "M80 108 Q90 98 100 108", stroke: "#1c1413", "stroke-width": 4.5, "stroke-linecap": "round", fill: "none" }),
      el("path", { d: "M120 108 Q130 98 140 108", stroke: "#1c1413", "stroke-width": 4.5, "stroke-linecap": "round", fill: "none" }),
    );
  } else if (style === "sleepy") {
    svg.append(
      el("path", { d: "M80 107 Q90 113 100 107", stroke: "#1c1413", "stroke-width": 4, "stroke-linecap": "round", fill: "none" }),
      el("path", { d: "M120 107 Q130 113 140 107", stroke: "#1c1413", "stroke-width": 4, "stroke-linecap": "round", fill: "none" }),
    );
  } else {
    const ry = emo === "wow" ? 13 : Math.max(2, 11 * (1 - blink));
    svg.append(
      el("ellipse", { cx: 90, cy: 106, rx: 9.5, ry, fill: "#1c1413" }),
      el("ellipse", { cx: 130, cy: 106, rx: 9.5, ry, fill: "#1c1413" }),
      el("circle", { cx: 87, cy: 102, r: 3.1, fill: "#fff" }),
      el("circle", { cx: 127, cy: 102, r: 3.1, fill: "#fff" }),
    );
    if (style === "sparkle") {
      svg.append(
        el("circle", { cx: 93, cy: 110, r: 1.8, fill: "#fff" }),
        el("circle", { cx: 133, cy: 110, r: 1.8, fill: "#fff" }),
      );
    }
  }

  // Mouth
  if (talking) {
    svg.append(el("ellipse", { cx: 110, cy: 132, rx: 6, ry: 5.5, fill: "#3d2421" }));
  } else if (emo === "wow" || emo === "curious") {
    svg.append(el("circle", { cx: 110, cy: 132, r: 5, fill: "#3d2421" }));
  } else {
    svg.append(el("path", { d: emo === "happy" ? "M97 126 Q110 141 123 126" : "M100 128 Q110 137 120 128", stroke: "#3d2421", "stroke-width": 4, "stroke-linecap": "round", fill: "none" }));
  }
  return svg;
}

/** Paint the same custom mascot directly onto a 2D canvas (for HD PNG & WebM video export!). */
export function drawMascotCanvas(ctx, cfg, cx, cy, sizePx, { emotion = "idle", blink = 0, mouthOpen = 0 } = {}) {
  const m = { ...DEFAULT_MASCOT, ...cfg };
  const s = sizePx / 220;
  ctx.save();
  ctx.translate(cx - 110 * s, cy - 110 * s);
  ctx.scale(s, s);

  const body = m.bodyColor || "#fcf0e0";
  const acc = m.accentColor || "#77d19f";
  const blush = m.blushColor || "#f7998f";

  // Topper
  if (m.topper === "sprout") {
    ctx.strokeStyle = acc; ctx.lineWidth = 6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(110, 50); ctx.quadraticCurveTo(108, 30, 110, 18); ctx.stroke();
    ctx.fillStyle = acc;
    ctx.save(); ctx.translate(91, 23); ctx.rotate(-0.48); ctx.beginPath(); ctx.ellipse(0, 0, 19, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(129, 25); ctx.rotate(0.48); ctx.beginPath(); ctx.ellipse(0, 0, 17, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  } else if (m.topper === "ears") {
    ctx.fillStyle = body;
    ctx.save(); ctx.translate(74, 52); ctx.rotate(-0.38); ctx.beginPath(); ctx.ellipse(0, 0, 16, 28, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(146, 52); ctx.rotate(0.38); ctx.beginPath(); ctx.ellipse(0, 0, 16, 28, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  } else if (m.topper === "halo") {
    ctx.strokeStyle = "#ffd479"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(110, 26, 40, 9, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (m.topper === "antenna") {
    ctx.strokeStyle = acc; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(110, 50); ctx.lineTo(110, 24); ctx.stroke();
    ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(110, 19, 9, 0, Math.PI * 2); ctx.fill();
  } else if (m.topper === "crown") {
    ctx.fillStyle = "#ffd479"; ctx.beginPath();
    ctx.moveTo(78, 52); ctx.lineTo(84, 26); ctx.lineTo(100, 40); ctx.lineTo(110, 20);
    ctx.lineTo(120, 40); ctx.lineTo(136, 26); ctx.lineTo(142, 52); ctx.closePath(); ctx.fill();
  }

  // Hands & feet
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(30, 114, 16, 18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(190, 114, 16, 18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = acc;
  ctx.beginPath(); ctx.ellipse(84, 186, 17, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(136, 186, 17, 10, 0, 0, Math.PI * 2); ctx.fill();

  // Body
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(110, 48);
  ctx.bezierCurveTo(154, 48, 168, 88, 168, 122);
  ctx.bezierCurveTo(168, 156, 144, 172, 110, 172);
  ctx.bezierCurveTo(76, 172, 52, 156, 52, 122);
  ctx.bezierCurveTo(52, 88, 66, 48, 110, 48);
  ctx.fill();

  // Blush
  ctx.globalAlpha = 0.48; ctx.fillStyle = blush;
  ctx.beginPath(); ctx.ellipse(78, 123, 11, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(142, 123, 11, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;

  // Eyes
  const ry = Math.max(1.5, 11 * (1 - blink));
  if (m.eyeStyle === "happy" || blink > 0.7) {
    ctx.strokeStyle = "#1c1413"; ctx.lineWidth = 4.5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(80, 108); ctx.quadraticCurveTo(90, 98, 100, 108); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(120, 108); ctx.quadraticCurveTo(130, 98, 140, 108); ctx.stroke();
  } else {
    ctx.fillStyle = "#1c1413";
    ctx.beginPath(); ctx.ellipse(90, 106, 9.5, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(130, 106, 9.5, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(87, 102, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(127, 102, 3, 0, Math.PI * 2); ctx.fill();
  }

  // Mouth
  if (mouthOpen > 0.15) {
    ctx.fillStyle = "#3d2421";
    ctx.beginPath(); ctx.ellipse(110, 132, 6, 2 + mouthOpen * 6, 0, 0, Math.PI * 2); ctx.fill();
  } else if (emotion === "wow" || emotion === "curious") {
    ctx.fillStyle = "#3d2421";
    ctx.beginPath(); ctx.arc(110, 132, 5, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = "#3d2421"; ctx.lineWidth = 4; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(100, 128); ctx.quadraticCurveTo(110, emotion === "happy" ? 140 : 136, 120, 128); ctx.stroke();
  }
  ctx.restore();
}
