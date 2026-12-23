// Phaser 4.3.0 + World3D Engine Adapter for AIMERS Lesson Player.
// Loaded lazily ONLY when an engine-backed lesson opens (0 bytes on Practice/Tests/legacy lessons).
// Implements the exact same renderer contract as player3d-renderer.js and player3d-fallback.js:
//   setScene(scene, accentName, state, opts), updateState(state), triggerPulse(kind, pos),
//   setOptions(opts), resetView(), getCameraState(), getMetrics(), dispose().
// Reads visual & motion rules exclusively from AIMERS_THEME (office3d.html Abstract Motion Graphics).

import { AIMERS_THEME, easeOutCubic, pulseCurve } from "./aimers-theme.js";
import { loadMapAsset } from "./story-stage.js";

const S3D = () => globalThis.AimersScene3D;

// Quaternion rotating local +Y (0,1,0) onto unit vector (dx,dy,dz).
function quatFromUpTo(dx, dy, dz) {
  const len = Math.hypot(dx, dy, dz) || 1;
  const x = dx / len, y = dy / len, z = dz / len;
  if (y < -0.9999) return [1, 0, 0, 0];
  // cross((0,1,0), (x,y,z)) = (z, 0, -x), dot = y
  const qx = z, qy = 0, qz = -x, qw = 1 + y;
  const ql = Math.hypot(qx, qy, qz, qw) || 1;
  return [qx / ql, qy / ql, qz / ql, qw / ql];
}

function makeSolidCanvas(w = 32, h = 32, fill = "#ffffff") {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = fill;
  g.fillRect(0, 0, w, h);
  return c;
}

function makeGlowCanvas(size = 96) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.24, "rgba(255,255,255,0.48)");
  grad.addColorStop(0.58, "rgba(255,255,255,0.12)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

function makeRingCanvas(size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const r = size / 2;
  g.strokeStyle = "#ffffff";
  g.lineWidth = 6;
  g.beginPath();
  g.arc(r, r, r - 10, 0, Math.PI * 2);
  g.stroke();
  return c;
}

function makeGridCanvas(size = 256, cells = 8, lineAlpha = 0.24) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  g.fillStyle = "#121821";
  g.fillRect(0, 0, size, size);
  g.strokeStyle = `rgba(243,234,216,${lineAlpha})`;
  g.lineWidth = 1.5;
  const step = size / cells;
  for (let i = 0; i <= cells; i++) {
    const p = i * step;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, size); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(size, p); g.stroke();
  }
  return c;
}

function makeMapPlateCanvas(mapData, accentHex, width = 512, height = 512) {
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  const g = c.getContext("2d");
  g.fillStyle = "#0b1622";
  g.fillRect(0, 0, width, height);

  const bbox = mapData.focusBox || mapData.bbox;
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const midLat = (minLat + maxLat) * 0.5;
  const cosLat = Math.cos((midLat * Math.PI) / 180);
  const spanX = (maxLon - minLon) * cosLat;
  const spanY = maxLat - minLat;
  const pad = 28;
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const ox = (width - spanX * scale) * 0.5;
  const oy = (height - spanY * scale) * 0.5;
  const px = (lon) => ox + (lon - minLon) * cosLat * scale;
  const py = (lat) => oy + (maxLat - lat) * scale;

  // Subtle lat/lon grid
  g.strokeStyle = "rgba(126,196,242,0.14)";
  g.lineWidth = 1;
  for (let lon = Math.ceil(minLon); lon <= Math.floor(maxLon); lon++) {
    g.beginPath(); g.moveTo(px(lon), 0); g.lineTo(px(lon), height); g.stroke();
  }
  for (let lat = Math.ceil(minLat); lat <= Math.floor(maxLat); lat++) {
    g.beginPath(); g.moveTo(0, py(lat)); g.lineTo(width, py(lat)); g.stroke();
  }

  // Real Natural Earth 1:10m coastline landmass
  const line = mapData.coastline || (mapData.coastlines && mapData.coastlines[0]);
  if (line?.length) {
    g.beginPath();
    line.forEach(([lon, lat], i) => {
      if (i === 0) g.moveTo(px(lon), py(lat));
      else g.lineTo(px(lon), py(lat));
    });
    const eastX = px(maxLon + 2);
    g.lineTo(eastX, py(minLat - 1));
    g.lineTo(eastX, py(maxLat + 1));
    g.lineTo(px(line[0][0]), py(maxLat + 1));
    g.closePath();
    g.fillStyle = "#222c36";
    g.fill();
    g.strokeStyle = "#6e8ca6";
    g.lineWidth = 2.4;
    g.beginPath();
    line.forEach(([lon, lat], i) => {
      if (i === 0) g.moveTo(px(lon), py(lat));
      else g.lineTo(px(lon), py(lat));
    });
    g.stroke();
  }

  // Real rivers
  (mapData.rivers || []).forEach((r) => {
    if (!r.coords?.length) return;
    g.beginPath();
    r.coords.forEach(([lon, lat], i) => {
      if (i === 0) g.moveTo(px(lon), py(lat));
      else g.lineTo(px(lon), py(lat));
    });
    g.strokeStyle = r.name === "Narmada" ? accentHex : "#5586a8";
    g.lineWidth = r.name === "Narmada" ? 3.2 : 1.6;
    g.stroke();
  });

  // Documented route glow trace
  if (mapData.places?.length >= 2) {
    g.beginPath();
    mapData.places.forEach((p, i) => {
      if (i === 0) g.moveTo(px(p.lon), py(p.lat));
      else g.lineTo(px(p.lon), py(p.lat));
    });
    g.strokeStyle = accentHex;
    g.lineWidth = 4;
    g.setLineDash([7, 6]);
    g.stroke();
    g.setLineDash([]);
  }

  // Return canvas + normalized world coords helper [-half..+half]
  return {
    canvas: c,
    toPlane: (lon, lat, planeW, planeD) => [
      (px(lon) / width - 0.5) * planeW,
      (py(lat) / height - 0.5) * planeD,
    ],
  };
}

function makeMarcherBillboardCanvas(accentHex = "#7ec4f2") {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const g = c.getContext("2d");
  // Draw crisp 3-figure stylized silhouette matching story-figures.js
  const figs = [
    { x: 38, y: 112, s: 0.72, drape: accentHex },
    { x: 66, y: 106, s: 0.78, drape: "#c9d4df" },
    { x: 92, y: 114, s: 0.88, drape: accentHex, staff: true },
  ];
  figs.forEach((f) => {
    g.save();
    g.translate(f.x, f.y);
    g.scale(f.s, f.s);
    g.fillStyle = "rgba(0,0,0,0.45)";
    g.beginPath(); g.ellipse(0, 2, 11, 3, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#f3ead8"; g.lineWidth = 5; g.lineCap = "round";
    g.beginPath(); g.moveTo(-3, -20); g.lineTo(-9, 0); g.moveTo(3, -20); g.lineTo(8, 0); g.stroke();
    g.fillStyle = f.drape;
    g.beginPath(); g.moveTo(-8, -36); g.lineTo(8, -36); g.lineTo(10, -14); g.lineTo(-10, -14); g.closePath(); g.fill();
    g.fillStyle = "#f3ead8";
    g.beginPath(); g.arc(0, -45, 7, 0, Math.PI * 2); g.fill();
    if (f.staff) {
      g.strokeStyle = "#f2d8aa"; g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(14, -38); g.lineTo(11, 2); g.stroke();
    }
    g.restore();
  });
  return c;
}

export function createPhaserEngine(container, options = {}) {
  const PhaserLib = globalThis.Phaser;
  if (!PhaserLib?.Game) throw new Error("Phaser 4.3.0 must be loaded before createPhaserEngine().");

  const startRect = container.getBoundingClientRect();
  let width = Math.max(200, Math.round(startRect.width || 360));
  let height = Math.max(200, Math.round(startRect.height || 440));
  let lowPower = Boolean(options.lowPower);
  let reducedMotion = Boolean(options.reducedMotion);
  let disposed = false;
  let visible = true;
  let framesDrawn = 0;
  let lastTouchLatencyMs = null;
  let firstReadyMs = null;
  const createdAt = performance.now();

  let sceneData = null;
  let accentToken = AIMERS_THEME.accents.teal;
  let runtimeState = {};
  let motionPreset = AIMERS_THEME.motion.hero_settle;

  let phaserScene = null;
  let world = null;
  let activeGroupMeshes = [];
  let bokehMeshes = [];
  let pulseRings = [];
  let travelOrbs = [];
  let hitMeshes = []; // { id, kind, mesh, side, label, world, r }
  let labelAnchors = []; // { text, role, kind, pos:[x,y,z] }
  let curEye = [0, 2.0, 10.6], targetEye = [0, 1.1, 8.8];
  let curTarget = [0, 0.05, 0], targetTarget = [0, 0.05, 0];
  let yawOffset = 0, pitchOffset = 0, targetYaw = 0, targetPitch = 0;
  let clock = 0;
  let sceneDirty = false;
  let draggingCurve = false;
  let dragStartY = 0;
  let mapCacheKey = "";
  let mapPlateRef = null;
  let activePointerTap = null;
  let orbitPointerDown = false;
  let orbitLastX = 0, orbitLastY = 0;

  // Helpers to convert #rrggbb -> 0xrrggbb
  const hexNum = (h) => parseInt(String(h).replace("#", ""), 16);

  function elementTint(el) {
    if (el === "H") return AIMERS_THEME.palette.paperHex;
    if (el === "O") return accentToken.num;
    if (el === "C") return 0x5c6672;
    if (el === "N") return 0x7ec4f2;
    if (el === "Mg" || el === "Fe" || el === "Al") return 0xb7c2cf;
    return 0xd8cfbb;
  }

  function clearWorldMeshes() {
    if (!world) return;
    for (const m of activeGroupMeshes) world.remove(m);
    activeGroupMeshes = [];
    hitMeshes = [];
    labelAnchors = [];
    pulseRings = [];
    travelOrbs = [];
  }

  function addTrack(m) {
    activeGroupMeshes.push(m);
    return m;
  }

  function addSegment(a, b, radius, tint, opts = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.max(0.02, Math.hypot(dx, dy, dz));
    const mesh = world.addCylinder((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5, radius, len, "aimers_solid", undefined, 10);
    const q = quatFromUpTo(dx, dy, dz);
    mesh.setQuaternion(q[0], q[1], q[2], q[3]);
    mesh.setTint(tint);
    if (opts.unlit) mesh.setLighting(false);
    if (opts.glow) mesh.setGlow(opts.glow);
    if (opts.alpha !== undefined && opts.alpha < 1) mesh.setTransparent(true).setAlpha(opts.alpha);
    return addTrack(mesh);
  }

  function addGlowHalo(pos, size, tint, alpha = 0.24) {
    const bb = world.addBillboard(pos[0], pos[1], pos[2], "aimers_glow");
    bb.setUpright(false).setOrigin(0.5, 0.5).setSize(size, size).setTint(tint).setLighting(false).setTransparent(true).setAlpha(alpha).setBlendMode(PhaserLib.BlendModes.ADD);
    return addTrack(bb);
  }

  function buildBokeh() {
    if (!world) return;
    for (const b of bokehMeshes) world.remove(b.mesh);
    bokehMeshes = [];
    if (lowPower || reducedMotion) return;
    let seed = 4242;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (const tier of AIMERS_THEME.depth.bokehTiers) {
      for (let i = 0; i < tier.count; i++) {
        const bx = (rand() - 0.5) * tier.spread * 1.15;
        const by = (rand() - 0.45) * tier.spread * 0.65;
        const bz = -3.0 - rand() * tier.spread * 0.65;
        const bb = world.addBillboard(bx, by, bz, "aimers_glow");
        bb.setUpright(false).setOrigin(0.5, 0.5).setSize(tier.size * 2.2, tier.size * 2.2).setTint(AIMERS_THEME.palette.paperHex).setLighting(false).setTransparent(true).setAlpha(tier.opacity * 0.72).setBlendMode(PhaserLib.BlendModes.ADD);
        bokehMeshes.push({ mesh: bb, baseX: bx, baseY: by, baseZ: bz, speed: tier.speed, phase: rand() * Math.PI * 2 });
      }
    }
  }

  function fitCameraDist(baseEye, halfW) {
    const aspect = Math.max(0.32, width / Math.max(1, height));
    const fovRad = ((sceneData?.camera?.fov || 40) * Math.PI) / 180;
    const minDist = halfW / (Math.tan(fovRad * 0.5) * aspect);
    return [baseEye[0], baseEye[1], Math.max(baseEye[2], minDist)];
  }

  function buildEquationWorld() {
    const core = S3D();
    if (runtimeState.compareSideBySide) {
      // Side-by-side H2O vs H2O2 inside Phaser World3D!
      const grid = addTrack(world.addPlane(0, -1.45, -0.5, 6.8, 3.2, "aimers_grid"));
      grid.setTint(0x6d7985).setAlpha(0.55).setTransparent(true);
      addSegment([0, -1.1, 0], [0, 1.35, 0], 0.018, AIMERS_THEME.palette.muteHex, { unlit: true, alpha: 0.4 });
      const drawMol = (formula, cx, isRight) => {
        const tpl = core.moleculeTemplate(formula);
        const wa = tpl.atoms.map((a) => ({ el: a.element, r: a.r * 1.15, p: [cx + a.x * 1.3, 0.12 + a.y * 1.3, a.z * 1.3] }));
        tpl.bonds.forEach((b) => addSegment(wa[b.a].p, wa[b.b].p, 0.055, 0xb6c0cc));
        wa.forEach((a, ai) => {
          const extra = isRight && a.el === "O" && ai === 1;
          const tint = extra ? AIMERS_THEME.palette.alertHex : elementTint(a.el);
          const sp = addTrack(world.addSphere(a.p[0], a.p[1], a.p[2], a.r, "aimers_solid", undefined, 14));
          sp.setTint(tint).setGlow(extra ? 0.92 : (a.el === "O" ? 0.4 : 0.08)).setReflection(0.18);
          if (extra) {
            addGlowHalo(a.p, 1.65, AIMERS_THEME.palette.alertHex, 0.34);
            const ring = addTrack(world.addBillboard(a.p[0], a.p[1], a.p[2], "aimers_ring"));
            ring.setUpright(false).setOrigin(0.5, 0.5).setSize(a.r * 2.9, a.r * 2.9).setTint(AIMERS_THEME.palette.alertHex).setLighting(false).setTransparent(true).setAlpha(0.85).setGlow(0.7);
            labelAnchors.push({ text: "extra O", role: "caution", kind: "root", pos: [a.p[0], a.p[1] + 0.72, a.p[2]] });
          }
        });
        labelAnchors.push({ text: isRight ? `${core.formatSubscripts(formula)} · Peroxide` : `${core.formatSubscripts(formula)} · Water`, role: isRight ? "caution" : "accent", kind: "formula", pos: [cx, -1.05, 0] });
      };
      drawMol("H2O", -1.48, false);
      drawMol("H2O2", 1.48, true);
      targetEye = fitCameraDist([0, 0.75, 7.6], 3.15);
      targetTarget = [0, -0.05, 0];
      return;
    }

    const reactants = sceneData.reactants || ["H2", "O2"];
    const products = sceneData.products || ["H2O"];
    const total = reactants.length + products.length;
    const coeffs = Array.isArray(runtimeState.coeffs) && runtimeState.coeffs.length === total
      ? runtimeState.coeffs : (sceneData.initial || new Array(total).fill(1));
    const eq = core.equationState(reactants, products, coeffs);
    const tapEl = runtimeState.tapElement || null;
    const tappedIds = runtimeState.tappedIds instanceof Set ? runtimeState.tappedIds : new Set(runtimeState.tappedIds || []);

    const floor = addTrack(world.addPlane(0, -1.65, -0.2, 8.2, 3.8, "aimers_grid"));
    floor.setTint(0x707d8b).setAlpha(0.5).setTransparent(true);

    // Subtle soft atmospheric stage pools matching office3d.html
    addGlowHalo([-2.0, -1.45, -0.2], 4.2, accentToken.num, eq.simplest ? 0.22 : 0.10);
    addGlowHalo([2.0, -1.45, -0.2], 4.0, eq.simplest ? AIMERS_THEME.palette.sageHex : accentToken.num, eq.simplest ? 0.22 : 0.08);

    // Clean central reaction arrow
    addSegment([-0.55, 0.08, 0], [0.42, 0.08, 0], 0.036, accentToken.num, { unlit: true, glow: 0.48 });
    const head = addTrack(world.addCone(0.56, 0.08, 0, 0.12, 0.28, "aimers_solid", undefined, 10));
    const hq = quatFromUpTo(1, 0, 0);
    head.setQuaternion(hq[0], hq[1], hq[2], hq[3]).setTint(accentToken.num).setLighting(false).setGlow(0.55);

    const drawCluster = (formulas, side, sideXStart, dir) => {
      formulas.forEach((formula, fi) => {
        const count = coeffs[side === "left" ? fi : reactants.length + fi];
        const tpl = core.moleculeTemplate(formula);
        const colBaseX = sideXStart + fi * (side === "left" ? 1.48 : 1.25);
        for (let ci = 0; ci < count; ci++) {
          const row = ci % 2;
          const col = Math.floor(ci / 2);
          const cx = colBaseX + (col - 0.15) * (side === "left" ? -0.05 : 0.08) + (ci > 1 ? dir * 0.2 : 0);
          const cy = (count === 1 ? 0.28 : (row === 0 ? 0.68 : -0.35)) + (col * 0.22);
          const cz = -col * 0.68;
          const wa = tpl.atoms.map((a) => ({ el: a.element, r: a.r * 0.96, p: [cx + a.x * 1.05, cy + a.y * 1.05, cz + a.z * 1.05] }));
          tpl.bonds.forEach((b) => addSegment(wa[b.a].p, wa[b.b].p, 0.044, 0xbec7d2));
          wa.forEach((a, ai) => {
            const atomId = `${side === "left" ? "L" : "R"}_${fi}_${ci}_${ai}`;
            const isTarget = Boolean(tapEl && a.el === tapEl);
            const isTapped = tappedIds.has(atomId);
            const tint = isTapped ? AIMERS_THEME.palette.sageHex : elementTint(a.el);
            const sp = addTrack(world.addSphere(a.p[0], a.p[1], a.p[2], a.r, "aimers_solid", undefined, 12));
            sp.setTint(tint).setGlow(isTapped ? 0.85 : (isTarget ? 0.55 : (a.el === "O" ? 0.28 : 0.04))).setReflection(0.16);
            if (isTarget) {
              addGlowHalo(a.p, isTapped ? 1.4 : 1.15, isTapped ? AIMERS_THEME.palette.sageHex : accentToken.num, isTapped ? 0.34 : 0.20);
              hitMeshes.push({ id: atomId, kind: "atom", side, label: `${a.el === "O" ? "Oxygen" : a.el} in ${core.formatSubscripts(formula)}`, mesh: sp, world: a.p, r: 24, tapped: isTapped });
            }
          });
        }
        labelAnchors.push({ text: `${count > 1 ? count + " " : ""}${core.formatSubscripts(formula)}`, role: "primary", kind: "formula", pos: [colBaseX, -1.25, 0.15] });
      });
    };
    drawCluster(reactants, "left", -2.95, -1);
    drawCluster(products, "right", 1.82, 1);

    labelAnchors.push({ text: "REACTANTS", role: "side", kind: "side", pos: [-2.15, 1.55, 0] });
    labelAnchors.push({ text: "PRODUCTS", role: "side", kind: "side", pos: [2.05, 1.55, 0] });
    targetEye = fitCameraDist([0, 0.9, 8.6], 4.0);
    targetTarget = [0, 0.05, 0];
  }

  function buildFunctionWorld() {
    const core = S3D();
    const a = Number(runtimeState.a ?? sceneData.expression?.a ?? 1);
    const b = Number(runtimeState.b ?? sceneData.expression?.b ?? 0);
    const c = Number(runtimeState.c ?? sceneData.expression?.c ?? -4);
    const q = core.quadraticInfo(a, b, c);
    const [x0, x1] = sceneData.xRange || [-4, 4];
    const [y0, y1] = sceneData.yRange || [-5.5, 5.5];
    const sx = 0.78, sy = 0.42;

    const plinth = addTrack(world.addBox(0, -0.04, -0.25, (x1 - x0) * sx + 0.6, 0.06, 2.2, "aimers_grid"));
    plinth.setTint(0x526070).setTransparent(true).setAlpha(0.72);
    // Crisp X and Y axes
    addSegment([x0 * sx, 0, 0], [x1 * sx, 0, 0], 0.025, AIMERS_THEME.palette.paperHex, { unlit: true, alpha: 0.75 });
    addSegment([0, y0 * sy, 0], [0, y1 * sy, 0], 0.022, AIMERS_THEME.palette.muteHex, { unlit: true, alpha: 0.55 });

    // Parabola curve segments in World3D!
    const samples = 26;
    let prev = null;
    for (let i = 0; i <= samples; i++) {
      const x = x0 + (x1 - x0) * (i / samples);
      const y = a * x * x + b * x + c;
      if (y < y0 - 0.8 || y > y1 + 0.8) { prev = null; continue; }
      const p = [x * sx, y * sy, 0];
      if (prev) addSegment(prev, p, 0.055, accentToken.num, { unlit: true, glow: 0.55 });
      prev = p;
    }

    // Highlight x-intercept roots!
    q.roots.forEach((rx) => {
      const rp = [rx * sx, 0, 0];
      const sp = addTrack(world.addSphere(rp[0], rp[1], rp[2], 0.16, "aimers_solid", undefined, 12));
      sp.setTint(q.roots.length === 1 ? AIMERS_THEME.palette.sageHex : AIMERS_THEME.palette.paperHex).setLighting(false).setGlow(0.85);
      addGlowHalo(rp, 1.35, q.roots.length === 1 ? AIMERS_THEME.palette.sageHex : accentToken.num, 0.36);
      labelAnchors.push({ text: `x = ${core.formatNumber(rx)}`, role: "accent", kind: "root", pos: [rp[0], rp[1] - 0.52, 0] });
    });

    if (runtimeState.tapContactMode && q.roots.length === 1) {
      const ring = addTrack(world.addBillboard(0, 0, 0.1, "aimers_ring"));
      ring.setUpright(false).setOrigin(0.5, 0.5).setSize(1.25, 1.25).setTint(runtimeState.contactTapped ? AIMERS_THEME.palette.sageHex : AIMERS_THEME.palette.paperHex).setLighting(false).setTransparent(true).setAlpha(0.9).setGlow(0.75);
      hitMeshes.push({ id: "contact_point", kind: "tap_point", label: "Tap where roots meet at (0, 0)", mesh: ring, world: [0, 0], r: 32, tapped: Boolean(runtimeState.contactTapped) });
    }
    labelAnchors.push({ text: "x-axis", role: "muted", kind: "item", pos: [x1 * sx - 0.45, 0.32, 0] });
    targetEye = fitCameraDist([0.35, 1.9, 9.0], 3.7);
    targetTarget = [0, 0.08, 0];
  }

  function buildWatershedWorld() {
    const core = S3D();
    const rain = Number(runtimeState.rainfall ?? sceneData.initialRainfall ?? 65);
    const left = runtimeState.leftLandscape || sceneData.leftLandscape || { label: "Bare slope", vegetation: "barren", soil: "loam", slope: "moderate" };
    const right = runtimeState.rightLandscape || sceneData.rightLandscape || { label: "Vegetated", vegetation: "dense", soil: "loam", slope: "moderate" };
    const lInfo = core.watershedCompareInfo(rain, left);
    const rInfo = core.watershedCompareInfo(rain, right);

    const drawSlope = (cx, land, info, prefix) => {
      const angle = land.slope === "steep" ? -0.34 : land.slope === "gentle" ? -0.14 : -0.24;
      const soilTint = land.soil === "clay" ? 0x6b4738 : land.soil === "sandy" ? 0x877454 : 0x525c48;
      const slab = addTrack(world.addBox(cx - 0.35, 0.15, 0, 2.0, 0.24, 1.6, "aimers_solid"));
      slab.setRotation(0, 0, angle).setTint(soilTint);

      const nTrees = land.vegetation === "dense" ? 6 : land.vegetation === "sparse" ? 3 : 0;
      for (let i = 0; i < nTrees; i++) {
        const lx = cx - 0.98 + (i % 3) * 0.56;
        const ly = 0.42 - (i % 3) * 0.11;
        const lz = (i < 3 ? -0.35 : 0.35);
        const cone = addTrack(world.addCone(lx, ly + 0.18, lz, 0.17, 0.48, "aimers_solid", undefined, 8));
        cone.setTint(AIMERS_THEME.palette.sageHex).setGlow(0.18);
      }

      // Rising runoff pool beside slope!
      const barH = Math.max(0.08, 0.08 + info.waterLevel * 1.15);
      const isHigh = info.runoff > 25;
      const poolCol = isHigh ? AIMERS_THEME.palette.alertHex : AIMERS_THEME.palette.sageHex;
      const pool = addTrack(world.addBox(cx + 0.95, -0.55 + barH * 0.5, 0, 0.72, barH, 1.5, "aimers_solid"));
      pool.setTint(poolCol).setTransparent(true).setAlpha(0.84).setGlow(isHigh ? 0.52 : 0.3);

      // Runoff flow ribbon raised clearly above top slab surface!
      if (info.runoff > 0.5) {
        addSegment([cx - 1.15, 0.52, 0.2], [cx + 0.52, 0.08, 0.2], 0.03 + info.waterLevel * 0.045, poolCol, { unlit: true, glow: 0.5 });
      }
      labelAnchors.push({ text: `${prefix}: ${land.label}`, role: "primary", kind: "item", pos: [cx, 1.15, 0] });
      labelAnchors.push({ text: `${info.runoff} mm/hr`, role: isHigh ? "caution" : "accent", kind: "root", pos: [cx + 0.9, -0.95, 0.2] });
    };

    drawSlope(-1.75, left, lInfo, "A");
    drawSlope(1.65, right, rInfo, "B");
    targetEye = fitCameraDist([0.1, 1.65, 9.6], 4.45);
    targetTarget = [0, 0.0, 0];
  }

  function buildTimelineWorld() {
    const events = sceneData.events || [];
    const seq = runtimeState.sequence || [];
    const railW = 5.4;
    addSegment([-railW * 0.5, -0.85, 0], [railW * 0.5, -0.85, 0], 0.025, accentToken.num, { unlit: true, glow: 0.4 });
    events.forEach((ev, idx) => {
      const slot = seq.indexOf(idx);
      const x = -railW * 0.44 + (slot >= 0 ? slot : idx) * (railW * 0.88 / Math.max(1, events.length - 1));
      const sp = addTrack(world.addSphere(x, -0.85, 0, slot >= 0 ? 0.16 : 0.11, "aimers_solid", undefined, 10));
      sp.setTint(slot >= 0 ? accentToken.num : 0x627080).setGlow(slot >= 0 ? 0.65 : 0.05);
      labelAnchors.push({ text: slot >= 0 ? `${ev.year} · ${ev.label}` : String(slot >= 0 ? ev.year : idx + 1), role: slot >= 0 ? "accent" : "muted", kind: "item", pos: [x, -1.25, 0] });
    });
    // Route arc glowing above rail!
    const stops = sceneData.route?.stops || [];
    if (stops.length >= 2) {
      let prev = null;
      stops.forEach((s) => {
        const p = [s.x * 0.88, s.y * 0.72 + 0.1, -0.35];
        const b = addTrack(world.addSphere(p[0], p[1], p[2], 0.095, "aimers_solid", undefined, 10));
        b.setTint(AIMERS_THEME.palette.paperHex).setGlow(0.65);
        if (prev) addSegment(prev, p, 0.024, accentToken.num, { unlit: true, glow: 0.45 });
        prev = p;
      });
      labelAnchors.push({ text: stops[0].label, role: "accent", kind: "item", pos: [stops[0].x * 0.88, stops[0].y * 0.72 + 0.45, -0.35] });
      const last = stops[stops.length - 1];
      labelAnchors.push({ text: last.label, role: "accent", kind: "item", pos: [last.x * 0.88, last.y * 0.72 + 0.45, -0.35] });
    }
    targetEye = fitCameraDist([0, 1.0, 9.0], 3.3);
    targetTarget = [0, -0.1, 0];
  }

  function buildReveal3DWorld() {
    if (!mapPlateRef || !phaserScene) return;
    const planeW = 5.4, planeD = 5.4;
    // Angled real Natural Earth 1:10m Gujarat plinth!
    const plinthBase = addTrack(world.addBox(0, -0.14, 0, planeW + 0.18, 0.18, planeD + 0.18, "aimers_solid"));
    plinthBase.setTint(0x111923);
    const mapPlane = addTrack(world.addPlane(0, -0.04, 0, planeW, planeD, mapCacheKey));
    mapPlane.setLighting(false);

    const mapData = mapPlateRef.mapData;
    const keepIds = new Set(["sabarmati", "nadiad", "bharuch", "surat", "dandi"]);
    const pts = [];
    const labelOffsets = {
      sabarmati: [-0.4, 0.45, -0.2],
      nadiad: [0.55, 0.48, 0],
      bharuch: [0.6, 0.35, 0.1],
      surat: [-0.65, 0.32, 0.15],
      dandi: [0.0, 0.48, 0.25],
    };
    (mapData.places || []).forEach((p) => {
      if (!keepIds.has(p.id)) return;
      const [wx, wz] = mapPlateRef.toPlane(p.lon, p.lat, planeW, planeD);
      const isHighlight = (sceneData.highlightPlaceId || "dandi") === p.id;
      const col = isHighlight ? AIMERS_THEME.palette.heroHex : accentToken.num;
      const h = isHighlight ? 0.9 : 0.42;
      addSegment([wx, 0, wz], [wx, h, wz], 0.036, col, { unlit: true, glow: 0.55 });
      const orb = addTrack(world.addSphere(wx, h + 0.12, wz, isHighlight ? 0.16 : 0.10, "aimers_solid", undefined, 12));
      orb.setTint(isHighlight ? AIMERS_THEME.palette.paperHex : col).setLighting(false).setGlow(isHighlight ? 0.9 : 0.58);
      addGlowHalo([wx, h + 0.12, wz], isHighlight ? 1.3 : 0.85, col, isHighlight ? 0.38 : 0.22);
      const off = labelOffsets[p.id] || [0, 0.42, 0];
      labelAnchors.push({ text: p.label, role: isHighlight ? "accent" : "primary", kind: isHighlight ? "root" : "item", pos: [wx + off[0], h + off[1], wz + off[2]] });
      pts.push({ id: p.id, p: [wx, h + 0.12, wz], base: [wx, 0.04, wz] });
    });

    // Curved 3D trajectory arc connecting Sabarmati -> Dandi above the Gujarat coast!
    if (pts.length >= 2) {
      const start = pts[0].p, end = pts[pts.length - 1].p;
      const mid = [(start[0] + end[0]) * 0.5 + 0.35, Math.max(start[1], end[1]) + 1.05, (start[2] + end[2]) * 0.5];
      const curvePts = [];
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const it = 1 - t;
        curvePts.push([
          it * it * start[0] + 2 * it * t * mid[0] + t * t * end[0],
          it * it * start[1] + 2 * it * t * mid[1] + t * t * end[1],
          it * it * start[2] + 2 * it * t * mid[2] + t * t * end[2],
        ]);
      }
      for (let i = 1; i < curvePts.length; i++) {
        addSegment(curvePts[i - 1], curvePts[i], 0.025, AIMERS_THEME.palette.paperHex, { unlit: true, glow: 0.55, alpha: 0.82 });
      }
      // Travelling glow orb along the route arc (office3d.html signature pulse!)
      if (!reducedMotion && !lowPower) {
        const orbMesh = addTrack(world.addSphere(start[0], start[1], start[2], 0.11, "aimers_solid", undefined, 10));
        orbMesh.setTint(AIMERS_THEME.palette.heroHex).setLighting(false).setGlow(1.0);
        travelOrbs.push({ mesh: orbMesh, curvePts, t: 0, dur: 2.3 });
      }
      // 2D vector marcher group standing upright as a Billboard3D beside Dandi!
      const bb = addTrack(world.addBillboard(pts[pts.length - 1].base[0] + 0.72, 0.02, pts[pts.length - 1].base[2] + 0.25, "aimers_marchers"));
      bb.setUpright(true).setOrigin(0.5, 1).setSize(1.0, 1.0).setLighting(false);
    }
    if (pts.length) triggerPulse("hint", pts[pts.length - 1].p);
    // Side-elevated angle from west/Arabian Sea spreads Sabarmati -> Dandi cleanly horizontally!
    const dist = Math.hypot(5.8, 3.8, 4.2);
    const aspect = Math.max(0.32, width / Math.max(1, height));
    const zoom = aspect < 0.75 ? Math.min(2.15, 0.78 / aspect) : 1.0;
    targetEye = [-5.4 * zoom, 3.7 * zoom * 0.78, 3.4 * zoom];
    targetTarget = [0.25, 0.28, 0.15];
    void dist;
  }

  function rebuildScene() {
    if (!world || !sceneData) return;
    clearWorldMeshes();
    if (sceneData.kind === "equation_stage") buildEquationWorld();
    else if (sceneData.kind === "object_stage" && sceneData.preset === "side_by_side_compare") {
      runtimeState = { ...runtimeState, compareSideBySide: true };
      buildEquationWorld();
    } else if (sceneData.kind === "function_stage") buildFunctionWorld();
    else if (sceneData.kind === "watershed_stage") buildWatershedWorld();
    else if (sceneData.kind === "timeline_stage") buildTimelineWorld();
    else if (sceneData.kind === "story_reveal_3d") buildReveal3DWorld();
    sceneDirty = false;
    // Dynamically scale fog distance to the fitted portrait/desktop camera distance so hero objects stay crisp!
    const distNow = Math.hypot(targetEye[0] - targetTarget[0], targetEye[1] - targetTarget[1], targetEye[2] - targetTarget[2]);
    world.setFog(AIMERS_THEME.depth.fogColor, Math.max(12, distNow * 1.2), Math.max(42, distNow * 3.1));
    // Snap immediately on first scene build or narrow portrait fit so frame 1 never crops hero edges!
    if (optsSnapCamera) {
      curEye = targetEye.slice();
      curTarget = targetTarget.slice();
      optsSnapCamera = false;
    }
    world.camera.setPosition(curEye[0], curEye[1], curEye[2]);
    world.camera.lookAt(curTarget[0], curTarget[1], curTarget[2]);
  }
  let optsSnapCamera = true;

  function triggerPulse(kind = "balance", pos = [0, 0.25, 0]) {
    if (!world || reducedMotion || lowPower) return;
    const col = kind === "caution" ? AIMERS_THEME.palette.alertHex : (kind === "balance" ? AIMERS_THEME.palette.heroHex : accentToken.num);
    const ring = world.addBillboard(pos[0], pos[1], pos[2], "aimers_ring");
    ring.setUpright(false).setOrigin(0.5, 0.5).setSize(0.5, 0.5).setTint(col).setLighting(false).setTransparent(true).setAlpha(0.95).setGlow(0.8);
    pulseRings.push({ mesh: ring, age: 0, dur: kind === "balance" ? 1.4 : 0.78, maxSize: kind === "balance" ? 3.8 : 1.9 });
  }

  function emitProjectedLabels() {
    if (!world || !options.onLabels) return;
    world.camera.update();
    const out = { x: 0, y: 0, z: 0 };
    const wScale = width / Math.max(1, world.width);
    const hScale = height / Math.max(1, world.height);
    const labels = labelAnchors.map((a) => {
      world.camera.project(a.pos[0], a.pos[1], a.pos[2], out);
      return { text: a.text, role: a.role, kind: a.kind, x: out.x * wScale, y: out.y * hScale };
    });
    const hits = hitMeshes.map((h) => {
      const wp = h.world;
      const pz = h.kind === "tap_point" ? 0 : wp[2];
      world.camera.project(wp[0], wp[1], pz, out);
      return { id: h.id, kind: h.kind, side: h.side, label: h.label, world: wp, r: h.r, tapped: h.tapped, x: out.x * wScale, y: out.y * hScale };
    });
    options.onLabels(labels, hits);
  }

  // Phaser Scene definition
  class AimersLessonScene extends PhaserLib.Scene {
    constructor() { super("AimersLesson"); }
    create() {
      phaserScene = this;
      this.textures.addCanvas("aimers_solid", makeSolidCanvas());
      this.textures.addCanvas("aimers_glow", makeGlowCanvas());
      this.textures.addCanvas("aimers_ring", makeRingCanvas());
      this.textures.addCanvas("aimers_grid", makeGridCanvas());
      this.textures.addCanvas("aimers_marchers", makeMarcherBillboardCanvas(accentToken.hex));

      world = this.add.world3D(width * 0.5, height * 0.5, width, height);
      world.setBackgroundColor(AIMERS_THEME.palette.inkHex, 1);
      world.setFog(AIMERS_THEME.depth.fogColor, AIMERS_THEME.depth.fogNear, AIMERS_THEME.depth.fogFar);
      world.setAmbientColor(AIMERS_THEME.depth.ambientHex);
      const dl = AIMERS_THEME.depth.dirLight;
      world.setDirectionalLight(dl.x, dl.y, dl.z, dl.color, dl.intensity);
      if (!lowPower && !reducedMotion) {
        world.setGlow(AIMERS_THEME.depth.glow.strength, AIMERS_THEME.depth.glow.size, AIMERS_THEME.depth.glow.resolution);
      }
      world.camera.setPerspective(40, 0.2, 80);
      buildBokeh();

      // Pointer drag (vertical curve drag OR calm subtle orbit!) + direct World3D raycast tap!
      this.input.on("pointerdown", (p) => {
        activePointerTap = { x: p.x, y: p.y, t: performance.now() };
        if (sceneData?.kind === "function_stage" && !runtimeState.tapContactMode && sceneData.draggable !== false) {
          draggingCurve = true;
          dragStartY = p.y;
          return;
        }
        orbitPointerDown = true;
        orbitLastX = p.x;
        orbitLastY = p.y;
      });
      this.input.on("pointermove", (p) => {
        if (draggingCurve && sceneData?.kind === "function_stage") {
          const dy = dragStartY - p.y;
          dragStartY = p.y;
          if (Math.abs(dy) > 0.5) {
            lastTouchLatencyMs = Math.round((performance.now() - p.moveTime || 0) * 10) / 10;
            options.onCurveDrag?.(dy / 48);
          }
          return;
        }
        if (orbitPointerDown && p.isDown) {
          targetYaw = Math.max(-0.55, Math.min(0.55, targetYaw + (p.x - orbitLastX) * 0.005));
          targetPitch = Math.max(-0.28, Math.min(0.32, targetPitch + (p.y - orbitLastY) * 0.004));
          orbitLastX = p.x;
          orbitLastY = p.y;
        }
      });
      this.input.on("pointerup", (p) => {
        draggingCurve = false;
        orbitPointerDown = false;
        if (activePointerTap && Math.hypot(p.x - activePointerTap.x, p.y - activePointerTap.y) < 10 && world && hitMeshes.length) {
          const t0 = performance.now();
          const hit = world.hitTestPointer(p, undefined, hitMeshes.map((h) => h.mesh));
          if (hit?.mesh) {
            const match = hitMeshes.find((h) => h.mesh === hit.mesh);
            if (match) {
              lastTouchLatencyMs = Number((performance.now() - t0).toFixed(2));
              options.onMeshTap?.(match);
            }
          }
        }
        activePointerTap = null;
      });

      if (sceneDirty) rebuildScene();
      if (firstReadyMs === null) firstReadyMs = Math.round(performance.now() - createdAt);
      emitProjectedLabels();
    }

    update(_, deltaMs) {
      if (disposed || !visible || !world) return;
      const dt = Math.min(0.05, (deltaMs || 16) / 1000);
      clock += dt;
      if (sceneDirty) rebuildScene();

      // Smooth exponential camera lerp (office3d.html pacing)
      const kPos = reducedMotion || lowPower ? 1 : motionPreset.posLerp;
      const kTgt = reducedMotion || lowPower ? 1 : motionPreset.targetLerp;
      yawOffset += (targetYaw - yawOffset) * kPos;
      pitchOffset += (targetPitch - pitchOffset) * kPos;

    const desiredX = targetEye[0] + Math.sin(yawOffset) * 2.2;
    const desiredY = targetEye[1] + Math.sin(pitchOffset) * 1.4;
    const desiredZ = targetEye[2] * Math.cos(yawOffset * 0.3);
    curEye[0] += (desiredX - curEye[0]) * kPos;
      curEye[1] += (desiredY - curEye[1]) * kPos;
      curEye[2] += (desiredZ - curEye[2]) * kPos;
      curTarget[0] += (targetTarget[0] - curTarget[0]) * kTgt;
      curTarget[1] += (targetTarget[1] - curTarget[1]) * kTgt;
      curTarget[2] += (targetTarget[2] - curTarget[2]) * kTgt;

      world.camera.setPosition(curEye[0], curEye[1], curEye[2]);
      world.camera.lookAt(curTarget[0], curTarget[1], curTarget[2]);

      // Gentle 3-tier bokeh parallax drift
      if (!reducedMotion && !lowPower) {
        for (const b of bokehMeshes) {
          const ang = clock * b.speed;
          const nx = b.baseX * Math.cos(ang) - b.baseZ * Math.sin(ang);
          b.mesh.setPosition(nx, b.baseY + Math.sin(clock * 0.32 + b.phase) * 0.16, b.baseZ);
        }
      }

      // Travelling light orbs along curved arcs
      for (const tr of travelOrbs) {
        tr.t = (tr.t + dt / tr.dur) % 1;
        const f = tr.t * (tr.curvePts.length - 1);
        const i0 = Math.floor(f), i1 = Math.min(tr.curvePts.length - 1, i0 + 1), frac = f - i0;
        const p0 = tr.curvePts[i0], p1 = tr.curvePts[i1];
        tr.mesh.setPosition(p0[0] + (p1[0] - p0[0]) * frac, p0[1] + (p1[1] - p0[1]) * frac, p0[2] + (p1[2] - p0[2]) * frac);
        tr.mesh.setScale(0.75 + pulseCurve(tr.t) * 0.65);
      }

      // Expanding milestone shockwave rings
      for (let i = pulseRings.length - 1; i >= 0; i--) {
        const r = pulseRings[i];
        r.age += dt;
        const p = Math.min(1, r.age / r.dur);
        const s = 0.5 + easeOutCubic(p) * r.maxSize;
        r.mesh.setSize(s, s).setAlpha(Math.max(0, (1 - p) * 0.92));
        if (p >= 1) { world.remove(r.mesh); pulseRings.splice(i, 1); }
      }

      framesDrawn++;
      emitProjectedLabels();
    }
  }

  const dpr = lowPower ? 1 : Math.min(window.devicePixelRatio || 1, width <= 640 ? 1.5 : 2);
  const game = new PhaserLib.Game({
    type: PhaserLib.WEBGL,
    parent: container,
    width,
    height,
    resolution: dpr,
    backgroundColor: AIMERS_THEME.palette.ink,
    banner: false,
    audio: { noAudio: true },
    render: { antialias: !lowPower, powerPreference: "low-power", roundPixels: false },
    scale: { mode: PhaserLib.Scale.NONE },
    scene: [AimersLessonScene],
  });
  game.canvas.className = "aimers3d-canvas aimers-phaser-canvas";
  game.canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;";

  const onResize = () => {
    if (disposed) return;
    const r = container.getBoundingClientRect();
    width = Math.max(200, Math.round(r.width || 360));
    height = Math.max(200, Math.round(r.height || 440));
    game.scale.resize(width, height);
    if (world) { world.setPosition(width * 0.5, height * 0.5); world.resize(width, height); }
    sceneDirty = true;
  };
  const onVis = () => {
    visible = !document.hidden;
    if (visible) game.loop.wake();
    else game.loop.sleep();
  };
  window.addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVis);

  const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((entries) => {
    const inView = entries.some((e) => e.isIntersecting);
    visible = inView && !document.hidden;
    if (visible) game.loop.wake();
    else game.loop.sleep();
  }, { threshold: 0.05 }) : null;
  io?.observe(container);

  async function setScene(nextScene, accentName, nextState, opts = {}) {
    sceneData = nextScene;
    accentToken = AIMERS_THEME.accents[accentName] || AIMERS_THEME.accents.teal;
    runtimeState = { ...(nextState || {}) };
    motionPreset = AIMERS_THEME.resolveMotionPreset(opts.motionPreset || nextScene.motionPreset || (nextScene.kind === "story_reveal_3d" ? "reveal_3d" : "hero_settle"), { reducedMotion, lowPower });
    if (opts.resetCamera !== false) {
      targetYaw = 0; targetPitch = 0;
      optsSnapCamera = true;
    }
    if (nextScene.kind === "story_reveal_3d" && nextScene.mapId) {
      const mapData = await loadMapAsset(nextScene.mapId);
      const plate = makeMapPlateCanvas(mapData, accentToken.hex, 512, 512);
      mapPlateRef = { ...plate, mapData };
      mapCacheKey = `aimers_map_${nextScene.mapId}_${accentToken.name}`;
      if (phaserScene) {
        if (phaserScene.textures.exists(mapCacheKey)) phaserScene.textures.remove(mapCacheKey);
        phaserScene.textures.addCanvas(mapCacheKey, plate.canvas);
      }
    }
    sceneDirty = true;
    if (world && phaserScene) {
      if (nextScene.kind === "story_reveal_3d" && mapCacheKey && !phaserScene.textures.exists(mapCacheKey) && mapPlateRef) {
        phaserScene.textures.addCanvas(mapCacheKey, mapPlateRef.canvas);
      }
      rebuildScene();
      emitProjectedLabels();
    }
  }

    return {
      mode: "phaser-world3d",
      setScene,
      setSuspended(flag) {
        visible = !flag && !document.hidden;
        if (visible) game.loop.wake();
        else game.loop.sleep();
      },
      updateState(nextState) {
      runtimeState = { ...(nextState || {}) };
      sceneDirty = true;
      if (world && phaserScene) { rebuildScene(); emitProjectedLabels(); }
    },
    triggerPulse,
    setOptions(opts = {}) {
      if (typeof opts.reducedMotion === "boolean") reducedMotion = opts.reducedMotion;
      if (typeof opts.lowPower === "boolean") lowPower = opts.lowPower;
      if (world) {
        if (lowPower || reducedMotion) world.clearGlow();
        else world.setGlow(AIMERS_THEME.depth.glow.strength, AIMERS_THEME.depth.glow.size, AIMERS_THEME.depth.glow.resolution);
      }
      buildBokeh();
    },
    resetView() { targetYaw = 0; targetPitch = 0; },
    getCameraState: () => ({ eye: curEye.slice(), target: curTarget.slice(), yawOffset, pitchOffset }),
    getMetrics: () => ({
      mode: "phaser-world3d",
      engineVersion: PhaserLib.VERSION || "4.3.0",
      theme: AIMERS_THEME.id,
      framesDrawn,
      firstReadyMs,
      lastTouchLatencyMs,
      meshes: activeGroupMeshes.length,
      bokehCount: bokehMeshes.length,
      drawCalls: world?.drawCalls ?? null,
    }),
    dispose() {
      if (disposed) return;
      disposed = true;
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVis);
      io?.disconnect();
      clearWorldMeshes();
      game.destroy(true);
    },
  };
}
