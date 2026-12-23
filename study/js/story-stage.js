// Shared AIMERS Illustrated Story + Real-Map + Cross-Section Stage (WebGL-optional!).
// Powers story-driven lessons across History, Geography, Science, and more using:
//  - Attributed offline Natural Earth 1:10m GeoJSON subsets (zero live map tiles!)
//  - Lightweight 2D vector silhouettes with clear poses & gentle route motion
//  - Illustrated soil/hydrology cross-sections with replayable rainfall & vegetation
//  - Full reduced-motion and zero-WebGL usability.

import { drawFigure } from "./story-figures.js";

const NS = "http://www.w3.org/2000/svg";
const MAP_CACHE = new Map();
const ROOT_URL = new URL("../../", import.meta.url);

function el(tag, attrs = {}, text) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

export async function loadMapAsset(mapId) {
  if (!mapId) return null;
  if (MAP_CACHE.has(mapId)) return MAP_CACHE.get(mapId);
  const url = new URL(`study/assets/maps/${encodeURIComponent(mapId)}.json`, ROOT_URL).href;
  const resp = await fetch(url, { cache: "force-cache" });
  if (!resp.ok) throw new Error(`Map asset "${mapId}" unavailable`);
  const data = await resp.json();
  MAP_CACHE.set(mapId, data);
  return data;
}

function makeProjector(bbox, vbW, vbH, padX = 16, padTop = 16, padBottom = 16) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const midLat = (minLat + maxLat) * 0.5;
  const cosLat = Math.cos((midLat * Math.PI) / 180);
  const spanX = (maxLon - minLon) * cosLat;
  const spanY = maxLat - minLat;
  const availW = vbW - padX * 2;
  const availH = vbH - padTop - padBottom;
  const scale = Math.min(availW / spanX, availH / spanY);
  const ox = padX + (availW - spanX * scale) * 0.5;
  const oy = padTop + (availH - spanY * scale) * 0.5;
  return {
    x: (lon) => ox + (lon - minLon) * cosLat * scale,
    y: (lat) => oy + (maxLat - lat) * scale,
    scale,
  };
}

function buildEastLandPath(coastline, proj, eastLon, northLat, southLat) {
  if (!coastline?.length) return "";
  const pts = coastline.map(([lon, lat]) => `${proj.x(lon).toFixed(1)},${proj.y(lat).toFixed(1)}`);
  const rx = proj.x(eastLon).toFixed(1);
  const ty = proj.y(northLat).toFixed(1);
  const by = proj.y(southLat).toFixed(1);
  const sx = proj.x(coastline[0][0]).toFixed(1);
  return `M${pts.join(" L")} L${rx},${by} L${rx},${ty} L${sx},${ty} Z`;
}

function polylineLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return len;
}
function pointAlong(pts, frac) {
  if (!pts.length) return [0, 0];
  const f = Math.max(0, Math.min(1, frac));
  const total = polylineLength(pts);
  let target = total * f;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (target <= seg || i === pts.length - 1) {
      const t = seg > 0 ? target / seg : 0;
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
    }
    target -= seg;
  }
  return pts[pts.length - 1];
}

export function createStoryStage(container, options = {}) {
  const vbW = 360, vbH = 440;
  const svg = el("svg", {
    viewBox: `0 0 ${vbW} ${vbH}`,
    preserveAspectRatio: "xMidYMid meet",
    class: "st-svg",
    role: "img",
    "aria-label": "Interactive story stage",
  });
  container.append(svg);

  let accent = "#7ec4f2";
  let reducedMotion = Boolean(options.reducedMotion);
  let animRaf = 0;
  let activeBeat = null;
  let activeMap = null;
  let lastAnimT = 1;
  let state = {};
  let framesDrawn = 0;
  const onResize = () => { if (activeBeat) renderBeat(activeBeat, activeMap, lastAnimT); };
  window.addEventListener("resize", onResize);

  function stopAnim() {
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
  }

  function renderDefs() {
    const defs = el("defs");
    // Transparent-edged subtle atmospheric gradients so SVG blends seamlessly into #07090d ink!
    const water = el("linearGradient", { id: "st-water-grad", x1: "0", y1: "0", x2: "0", y2: "1" });
    water.append(
      el("stop", { offset: "0%", "stop-color": "#07090d", "stop-opacity": 0 }),
      el("stop", { offset: "18%", "stop-color": "#0b1824", "stop-opacity": 0.9 }),
      el("stop", { offset: "82%", "stop-color": "#0b1824", "stop-opacity": 0.9 }),
      el("stop", { offset: "100%", "stop-color": "#07090d", "stop-opacity": 0 }),
    );
    const land = el("linearGradient", { id: "st-land-grad", x1: "0", y1: "0", x2: "1", y2: "1" });
    land.append(
      el("stop", { offset: "0%", "stop-color": "#273038" }),
      el("stop", { offset: "100%", "stop-color": "#161d24" }),
    );
    const sky = el("linearGradient", { id: "st-sky-grad", x1: "0", y1: "0", x2: "0", y2: "1" });
    sky.append(
      el("stop", { offset: "0%", "stop-color": "#07090d", "stop-opacity": 0 }),
      el("stop", { offset: "24%", "stop-color": "#101e29", "stop-opacity": 0.95 }),
      el("stop", { offset: "82%", "stop-color": "#182630", "stop-opacity": 0.95 }),
      el("stop", { offset: "100%", "stop-color": "#07090d", "stop-opacity": 0 }),
    );
    const glow = el("filter", { id: "st-glow", x: "-40%", y: "-40%", width: "180%", height: "180%" });
    glow.append(el("feGaussianBlur", { stdDeviation: 3, result: "b" }));
    const merge = el("feMerge");
    merge.append(el("feMergeNode", { in: "b" }), el("feMergeNode", { in: "SourceGraphic" }));
    glow.append(merge);
    defs.append(water, land, sky, glow);
    svg.append(defs);
  }

  // ---------- 1. Illustrated Story Scene (Salt Everyday / Dandi Reconstruction / People Impact) ----------
  function renderIllustrated(beat) {
    svg.append(el("rect", { x: 0, y: 0, width: vbW, height: vbH, fill: "url(#st-sky-grad)" }));
    // Subtle horizon glow circle behind focal story action
    const preset = beat.illustration || "salt_everyday";
    const horizY = preset === "dandi_act" ? 286 : 318;
    svg.append(el("circle", { cx: preset === "dandi_act" ? 205 : 185, cy: horizY - 36, r: 108, fill: accent, opacity: 0.12 }));

    if (preset === "dandi_act") {
      // Arabian Sea dawn bands + glistening white tidal flats
      svg.append(
        el("rect", { x: 0, y: 234, width: vbW, height: 38, fill: "#11293d" }),
        el("path", { d: "M0 250 Q90 244 180 251 T360 248", fill: "none", stroke: accent, "stroke-width": 1.3, opacity: 0.45 }),
        el("path", { d: "M0 264 Q80 259 175 265 T360 262", fill: "none", stroke: "#f3ead8", "stroke-width": 1, opacity: 0.28 }),
        el("path", { d: "M0 272 H360 V440 H0 Z", fill: "#1b2025" }),
        el("path", { d: "M0 272 Q120 282 240 274 T360 280 V318 H0 Z", fill: "#283440", opacity: 0.72 }),
        // Rising pale dawn disk
        el("circle", { cx: 280, cy: 218, r: 22, fill: "#f7e3b6", opacity: 0.8 }),
        el("ellipse", { cx: 280, cy: 252, rx: 46, ry: 4, fill: "#f7e3b6", opacity: 0.22 }),
      );
      drawFigure(svg, "dandi_bend", { x: 186, y: 302, scale: 1.44, accent });
    } else if (preset === "salt_tax") {
      // Everyday family on left, colonial monopoly/tax barrier on right
      svg.append(
        el("rect", { x: 0, y: 302, width: vbW, height: 138, fill: "#161b21" }),
        el("line", { x1: 24, y1: 302, x2: 336, y2: 302, stroke: "#3a4552", "stroke-width": 1.5 }),
        // Soft hut roofline behind family
        el("path", { d: "M10 302 V204 L84 170 L158 204 V302 Z", fill: "#11171f", stroke: "#283340", "stroke-width": 1 }),
        // Divider dashed arrow challenging monopoly
        el("line", { x1: 194, y1: 264, x2: 224, y2: 264, stroke: "#ef7d6b", "stroke-width": 2, "stroke-dasharray": "4 4" }),
        el("text", { x: 282, y: 228, fill: "#ef7d6b", "font-size": 10.5, "font-family": "ui-monospace, monospace", "text-anchor": "middle", "letter-spacing": "1.2" }, "SALT TAX"),
      );
      drawFigure(svg, "family_salt", { x: 86, y: 302, scale: 1.04, accent });
      drawFigure(svg, "tax_barrier", { x: 274, y: 302, scale: 1.04, accent });
    } else {
      // Default everyday salt scene (warm domestic hearth + highlighted salt bowl)
      svg.append(
        el("rect", { x: 0, y: 302, width: vbW, height: 138, fill: "#151a20" }),
        el("path", { d: "M44 302 V182 L180 126 L316 182 V302 Z", fill: "#0f151d", stroke: "#273342", "stroke-width": 1.2 }),
        el("line", { x1: 22, y1: 302, x2: 338, y2: 302, stroke: "#394452", "stroke-width": 1.4 }),
        el("text", { x: 242, y: 334, fill: accent, "font-size": 11, "font-family": "ui-monospace, monospace", "text-anchor": "middle", "letter-spacing": "1" }, "DAILY ESSENTIAL"),
      );
      drawFigure(svg, "family_salt", { x: 160, y: 302, scale: 1.46, accent });
    }

    // Extra custom figures defined declaratively by generator
    (beat.figures || []).forEach((f, idx) => {
      drawFigure(svg, f.pose, { x: f.x, y: f.y, scale: f.scale ?? 1, accent, flip: Boolean(f.flip), delay: idx * 0.1 });
    });
  }

  // ---------- 2. Real Attributed Map Stage (Gujarat Coast / Narmada Basin) ----------
  function renderMap(beat, mapData, animT = 1) {
    const layers = new Set(beat.mapLayers || ["coast", "rivers", "route", "places", "labels"]);
    const isGujarat = mapData.id === "gujarat-salt-march";
    const bbox = beat.camera?.mode === "focus" && mapData.focusBox ? mapData.focusBox : mapData.bbox;
    const proj = isGujarat
      ? makeProjector(bbox, vbW, vbH, 24, 20, 26)
      : makeProjector(bbox, vbW, vbH, 26, 24, 24);

    // Ocean / background
    svg.append(el("rect", { x: 0, y: 0, width: vbW, height: vbH, fill: "url(#st-water-grad)" }));

    // Subtle lat/lon graticule ticks for authentic cartographic feel
    for (let lon = Math.ceil(bbox[0]); lon <= Math.floor(bbox[2]); lon += isGujarat ? 1 : 2) {
      const gx = proj.x(lon);
      svg.append(el("line", { x1: gx, y1: 0, x2: gx, y2: vbH, stroke: "#3a4d61", "stroke-width": 0.5, opacity: 0.28 }));
    }
    for (let lat = Math.ceil(bbox[1]); lat <= Math.floor(bbox[3]); lat += 1) {
      const gy = proj.y(lat);
      svg.append(el("line", { x1: 0, y1: gy, x2: vbW, y2: gy, stroke: "#3a4d61", "stroke-width": 0.5, opacity: 0.28 }));
    }

    // Coastline & land mass fill (fill without boxy outer frame stroke; stroke ONLY real coastline!)
    if (layers.has("coast")) {
      if (isGujarat && mapData.coastline?.length) {
        svg.append(
          el("path", { d: buildEastLandPath(mapData.coastline, proj, 75.5, 25.0, 19.4), fill: "url(#st-land-grad)", stroke: "none" }),
          el("polyline", { points: mapData.coastline.map(([x, y]) => `${proj.x(x).toFixed(1)},${proj.y(y).toFixed(1)}`).join(" "), fill: "none", stroke: "#637b92", "stroke-width": 1.4 }),
        );
        (mapData.extraCoasts || []).forEach((seg) => {
          svg.append(el("polyline", { points: seg.map(([x, y]) => `${proj.x(x).toFixed(1)},${proj.y(y).toFixed(1)}`).join(" "), fill: "none", stroke: "#637b92", "stroke-width": 1 }));
        });
      } else if (mapData.coastlines?.length) {
        const primary = mapData.coastlines[0];
        if (primary?.length) {
          svg.append(
            el("path", { d: buildEastLandPath(primary, proj, 83.8, 25.0, 19.8), fill: "url(#st-land-grad)", stroke: "none" }),
            el("polyline", { points: primary.map(([x, y]) => `${proj.x(x).toFixed(1)},${proj.y(y).toFixed(1)}`).join(" "), fill: "none", stroke: "#637b92", "stroke-width": 1.4 }),
          );
        }
        mapData.coastlines.slice(1).forEach((seg) => {
          svg.append(el("polyline", { points: seg.map(([x, y]) => `${proj.x(x).toFixed(1)},${proj.y(y).toFixed(1)}`).join(" "), fill: "none", stroke: "#637b92", "stroke-width": 1.4 }));
        });
      }
    }

    // Schematic basin outline (Narmada Watershed)
    if (layers.has("basin") && mapData.basinOutline?.length) {
      const pts = mapData.basinOutline.map(([x, y]) => `${proj.x(x).toFixed(1)},${proj.y(y).toFixed(1)}`).join(" ");
      svg.append(el("polygon", { points: pts, fill: accent, "fill-opacity": 0.13, stroke: accent, "stroke-width": 1.4, "stroke-dasharray": "5 4", "stroke-opacity": 0.75 }));
    }

    // Real Natural Earth 1:10m Rivers
    if (layers.has("rivers") && mapData.rivers?.length) {
      mapData.rivers.forEach((r) => {
        const isHero = r.name === "Narmada" && !isGujarat;
        const pts = r.coords.map(([x, y]) => `${proj.x(x).toFixed(1)},${proj.y(y).toFixed(1)}`).join(" ");
        svg.append(el("polyline", {
          points: pts, fill: "none",
          stroke: isHero ? accent : "#4e7c9b",
          "stroke-width": isHero ? 3.2 : 1.3,
          "stroke-linecap": "round", "stroke-linejoin": "round",
          opacity: isHero ? 0.96 : 0.55,
          filter: isHero ? "url(#st-glow)" : "",
        }));
      });
    }

    // Animated route trace (Salt March 2D marcher group OR Narmada raindrop!)
    if (layers.has("route")) {
      let pathPts = [];
      if (isGujarat && mapData.places?.length) {
        pathPts = mapData.places.map((p) => [proj.x(p.lon), proj.y(p.lat)]);
      } else if (!isGujarat) {
        const nar = (mapData.rivers || []).find((r) => r.name === "Narmada");
        if (nar) pathPts = nar.coords.map(([x, y]) => [proj.x(x), proj.y(y)]);
      }
      if (pathPts.length >= 2) {
        const [f0, f1] = beat.routeProgress || [0, 1];
        const curFrac = f0 + (f1 - f0) * animT;
        // Full faint dashed trail
        svg.append(el("polyline", {
          points: pathPts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" "),
          fill: "none", stroke: accent, "stroke-width": 1.6, "stroke-dasharray": "4 4", opacity: 0.45,
        }));
        // Glowing active trail up to curFrac
        const steps = 40;
        const activePts = [];
        for (let i = 0; i <= steps; i++) activePts.push(pointAlong(pathPts, curFrac * (i / steps)));
        svg.append(el("polyline", {
          points: activePts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" "),
          fill: "none", stroke: isGujarat ? "#f3ead8" : accent, "stroke-width": isGujarat ? 2.8 : 3.5, "stroke-linecap": "round", filter: "url(#st-glow)",
        }));
        const head = pointAlong(pathPts, curFrac);
        if (isGujarat) {
          // 2D illustrated marcher group traveling along the real Gujarat route!
          // Offset slightly east once arrived at Dandi so the Dandi pin stays fully clear to tap.
          const arrived = curFrac >= 0.96;
          drawFigure(svg, "march_group", {
            x: arrived ? head[0] + 20 : head[0] + 6,
            y: arrived ? head[1] - 2 : head[1] - 5,
            scale: arrived ? 0.56 : 0.72,
            accent,
          });
        } else {
          // Glowing raindrop tracing from Amarkantak to the Arabian Sea estuary!
          const drop = el("g", { transform: `translate(${head[0].toFixed(1)} ${head[1].toFixed(1)})` });
          drop.append(
            el("circle", { cx: 0, cy: 0, r: 10, fill: accent, opacity: 0.3 }),
            el("path", { d: "M0 -9 C5 -2 6 3 0 6 C-6 3 -5 -2 0 -9 Z", fill: "#f3ead8", stroke: accent, "stroke-width": 1.6 }),
          );
          svg.append(drop);
        }
      }
    }

    // Subtle regional / water labels
    if (layers.has("labels") && mapData.labels?.length) {
      const isFocus = beat.camera?.mode === "focus";
      mapData.labels.forEach((l) => {
        if (!isGujarat && l.text === "GULF OF KHAMBHAT") return; // keep Bharuch mouth label crisp on wide river basin view
        let lon = l.lon, lat = l.lat;
        if (isGujarat && l.text === "GULF OF KHAMBHAT") {
          lon = isFocus ? 72.18 : 71.95;
          lat = isFocus ? 21.38 : 21.40;
        }
        if (!isGujarat && l.text === "SATPURA RANGE") lat = 21.22;
        if (!isGujarat && l.text === "MAIKAL") lat = 21.78;
        const lx = proj.x(lon), ly = proj.y(lat);
        if (lx < 14 || lx > vbW - 14 || ly < 14 || ly > vbH - 14) return;
        svg.append(el("text", {
          x: lx.toFixed(1), y: ly.toFixed(1),
          fill: l.kind === "water" ? "#7ea8c9" : "#96a3b0",
          "font-size": l.kind === "water" ? 8 : 7.8,
          "font-family": "ui-monospace, monospace",
          "letter-spacing": "1.1",
          "text-anchor": "middle",
          opacity: 0.78,
        }, l.text));
      });
    }

    // Interactive tappable places (accessible <button> hotspots mounted via options.onHotspots!)
    const hotspots = [];
    if (layers.has("places") && mapData.places?.length) {
      const cRect = container.getBoundingClientRect();
      const sRect = svg.getBoundingClientRect();
      const rw = sRect.width || cRect.width || 360;
      const rh = sRect.height || cRect.height || 440;
      const sc = Math.min(rw / vbW, rh / vbH);
      const ox = (sRect.left - cRect.left) + (rw - vbW * sc) * 0.5;
      const oy = (sRect.top - cRect.top) + (rh - vbH * sc) * 0.5;
      const keepIds = isGujarat
        ? new Set(["sabarmati", "nadiad", "bharuch", "surat", "dandi"])
        : new Set(mapData.places.map((p) => p.id));
      mapData.places.forEach((p) => {
        const px = proj.x(p.lon), py = proj.y(p.lat);
        if (px < 10 || px > vbW - 10 || py < 10 || py > vbH - 10) return;
        const major = keepIds.has(p.id);
        const active = state.activePlaceId === p.id;
        svg.append(el("circle", {
          cx: px.toFixed(1), cy: py.toFixed(1),
          r: active ? 7.5 : (major ? 5 : 2.6),
          fill: active ? "#f3ead8" : (major ? accent : "#9fb2c4"),
          stroke: "#07090d", "stroke-width": 1.3,
        }));
        if (major) {
          let tx = px + 9, ty = py + 4, anchor = "start";
          if (p.id === "sabarmati") { tx = px - 9; anchor = "end"; ty = py + 3; }
          else if (p.id === "nadiad") { tx = px + 9; anchor = "start"; ty = py + 3; }
          else if (p.id === "bharuch" && isGujarat) { tx = px - 9; anchor = "end"; ty = py + 3; }
          else if (p.id === "surat") { tx = px + 9; anchor = "start"; ty = py - 5; }
          else if (p.id === "dandi") { tx = px - 9; anchor = "end"; ty = py + 11; }
          else if (p.id === "bharuch" && !isGujarat) { tx = px - 4; anchor = "start"; ty = py + 22; }
          else if (p.id === "sardar_sarovar") { tx = px + 4; anchor = "middle"; ty = py - 14; }
          else if (p.id === "narmadapuram") { tx = px; anchor = "middle"; ty = py + 18; }
          else if (p.id === "jabalpur") { tx = px; anchor = "middle"; ty = py - 13; }
          else if (p.id === "amarkantak") { tx = px + 6; anchor = "end"; ty = py + 18; }
          svg.append(el("text", {
            x: tx.toFixed(1), y: ty.toFixed(1),
            fill: active ? "#f3ead8" : "#e8eff5",
            "font-size": 10.2, "font-weight": active ? 700 : 600,
            "font-family": "system-ui, sans-serif",
            "text-anchor": anchor,
            stroke: "#07090d", "stroke-width": 3, "paint-order": "stroke",
          }, p.short || p.label));
          hotspots.push({
            id: p.id, label: p.label,
            date: p.date || p.elevation || "",
            x: ox + px * sc, y: oy + py * sc,
          });
        }
      });
    }
    options.onHotspots?.(hotspots);
  }

  // ---------- 3. Illustrated Watershed Soil Cross-Section (Soak In vs Run Off + 2D People!) ----------
  function renderCrossSection(beat, animT = 1) {
    const cs = { ...(beat.crossSection || {}), ...(state.crossSection || {}) };
    const rain = Number(cs.rainMm ?? 75);
    const veg = cs.vegetation || "barren";
    const soil = cs.soil || "loam";
    const slope = cs.slope || "moderate";
    const core = globalThis.AimersScene3D;
    const info = core.watershedCompareInfo(rain, { vegetation: veg, soil, slope });

    // Sky + clouds
    svg.append(el("rect", { x: 0, y: 0, width: vbW, height: vbH, fill: "url(#st-sky-grad)" }));
    svg.append(el("ellipse", { cx: 102, cy: 112, rx: 60, ry: 16, fill: "#283744", opacity: 0.88 }));
    svg.append(el("ellipse", { cx: 152, cy: 106, rx: 48, ry: 14, fill: "#30414f", opacity: 0.82 }));

    // Rain streaks
    const drops = Math.round((rain / 120) * 20);
    for (let i = 0; i < drops; i++) {
      const rx = 24 + (i * 14.5) % 192;
      const ry = 128 + (((animT * 2 + i * 0.17) % 1) * 96);
      svg.append(el("line", { x1: rx, y1: ry, x2: rx - 4, y2: ry + 13, stroke: "#9ed7b4", "stroke-width": 1.3, opacity: 0.55 }));
    }

    // Sloped terrain & soil profile layers (topsoil -> subsoil -> bedrock!) + raised right bank for villager
    const topY = slope === "steep" ? 198 : slope === "gentle" ? 236 : 218;
    const midX = 214;
    const bankX = 292;
    const baseCol = soil === "clay" ? "#5a3d31" : soil === "sandy" ? "#6d5f47" : "#444a3c";
    svg.append(
      // Bedrock
      el("polygon", { points: `0,${topY + 60} ${midX},332 ${bankX},332 360,322 360,418 0,418`, fill: "#14191f" }),
      // Subsoil
      el("polygon", { points: `0,${topY + 26} ${midX},306 ${bankX},306 360,296 360,326 ${bankX},336 ${midX},336 0,${topY + 62}`, fill: "#2e2824" }),
      // Topsoil + raised riverbank terrace
      el("polygon", { points: `0,${topY} ${midX},278 ${bankX},278 302,262 360,262 360,298 ${bankX},310 ${midX},310 0,${topY + 30}`, fill: baseCol, stroke: "#5c6858", "stroke-width": 1 }),
      el("text", { x: 254, y: 314, fill: "#b0b6aa", "font-size": 8.5, "font-family": "ui-monospace, monospace", "letter-spacing": "0.9", "text-anchor": "middle" }, "SUBSOIL"),
    );

    // Trees / root networks matching vegetation cover!
    const treeCount = veg === "dense" ? 6 : veg === "sparse" ? 3 : 0;
    for (let i = 0; i < treeCount; i++) {
      const tx = 24 + (i / Math.max(1, treeCount - 1)) * 162;
      const ty = topY + (tx / midX) * (278 - topY);
      // Roots reaching into topsoil
      svg.append(el("path", { d: `M${tx} ${ty + 2} L${tx - 7} ${ty + 22} M${tx} ${ty + 2} L${tx + 6} ${ty + 25} M${tx} ${ty + 7} L${tx} ${ty + 28}`, stroke: "#8a7052", "stroke-width": 1.4, opacity: 0.78 }));
      // Trunk + layered canopy silhouette
      svg.append(
        el("line", { x1: tx, y1: ty, x2: tx, y2: ty - 16, stroke: "#755d47", "stroke-width": 3 }),
        el("polygon", { points: `${tx},${ty - 42} ${tx - 14},${ty - 12} ${tx + 14},${ty - 12}`, fill: "#5fb57a" }),
        el("polygon", { points: `${tx},${ty - 48} ${tx - 10},${ty - 25} ${tx + 10},${ty - 25}`, fill: "#8fd49b" }),
      );
    }

    // Animated INFILTRATION arrows soaking INTO soil (proportional to info.infiltration!)
    const soakStrength = Math.max(0.2, Math.min(1, info.infiltration / 75));
    const soakCount = veg === "dense" ? 4 : veg === "sparse" ? 2 : 1;
    for (let i = 0; i < soakCount; i++) {
      const ax = 44 + i * (138 / soakCount);
      const ay = topY + (ax / midX) * (278 - topY) + 4;
      const depth = 20 + soakStrength * 34 * animT;
      svg.append(
        el("line", { x1: ax, y1: ay, x2: ax, y2: ay + depth, stroke: "#7ec4f2", "stroke-width": 2 + soakStrength * 2.2, "stroke-linecap": "round", opacity: 0.88 }),
        el("path", { d: `M${ax - 5} ${ay + depth - 5} L${ax} ${ay + depth + 2} L${ax + 5} ${ay + depth - 5}`, fill: "none", stroke: "#7ec4f2", "stroke-width": 2 }),
      );
    }
    svg.append(el("text", { x: 20, y: 336, fill: "#7ec4f2", "font-size": 10.5, "font-family": "ui-monospace, monospace", "font-weight": 700 }, `SOAKS IN: ${info.infiltration} mm/hr`));
    svg.append(el("text", { x: 254, y: 336, fill: "#9fb0c0", "font-size": 9, "font-family": "ui-monospace, monospace", "text-anchor": "middle" }, `${rain} mm/hr RAIN`));

    // Animated SURFACE RUNOFF ribbon rushing downhill into the downstream river channel!
    if (info.runoff > 0.5) {
      const thick = 3 + info.waterLevel * 10;
      const endX = midX * Math.max(0.25, animT);
      const endY = topY + (endX / midX) * (278 - topY);
      svg.append(el("line", { x1: 6, y1: topY - 2, x2: endX, y2: endY - 2, stroke: info.runoff > 25 ? "#ef7d6b" : accent, "stroke-width": thick, "stroke-linecap": "round", opacity: 0.9, filter: "url(#st-glow)" }));
    }

    // Downstream valley river channel (distinct from raised riverbank terrace!)
    const poolH = 6 + info.waterLevel * 48 * animT;
    svg.append(
      el("rect", { x: midX, y: 278 - poolH, width: bankX - midX + 6, height: poolH, fill: info.runoff > 25 ? "#ef7d6b" : accent, opacity: 0.78 }),
      el("text", { x: 256, y: 186, fill: info.runoff > 25 ? "#ffb4a8" : "#8fd49b", "font-size": 10.5, "font-family": "ui-monospace, monospace", "font-weight": 700, "text-anchor": "middle" }, "RUNOFF"),
      el("text", { x: 256, y: 204, fill: info.runoff > 25 ? "#ef7d6b" : "#8fd49b", "font-size": 13.5, "font-family": "ui-monospace, monospace", "font-weight": 700, "text-anchor": "middle" }, `${info.runoff} mm/hr`),
    );

    // 2D village/farmer figure standing on dry raised bank watching the river!
    if (cs.showPeople !== false) {
      drawFigure(svg, info.runoff <= 22 ? "farmer_green" : "farmer_bare", { x: 326, y: 262, scale: 0.84, accent });
    }
    options.onHotspots?.([]);
  }

  function renderBeat(beat, mapData, animT) {
    lastAnimT = animT;
    svg.replaceChildren();
    renderDefs();
    if (beat.layer === "map" && mapData) renderMap(beat, mapData, animT);
    else if (beat.layer === "cross_section") renderCrossSection(beat, animT);
    else { renderIllustrated(beat); options.onHotspots?.([]); }
    framesDrawn++;
  }

  async function setBeat(beat, accentHex = "#7ec4f2", nextState = {}, opts = {}) {
    stopAnim();
    activeBeat = beat;
    accent = accentHex;
    state = { ...nextState };
    if (beat.layer === "map" && beat.mapId) {
      activeMap = await loadMapAsset(beat.mapId);
    }
    const animate = !reducedMotion && (opts.forceAnimate || !options.isPaused?.()) && (beat.layer === "map" || beat.layer === "cross_section");
    if (!animate) {
      renderBeat(beat, activeMap, 1);
      return;
    }
    const dur = beat.durationMs || 1800;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 2.2);
      renderBeat(beat, activeMap, eased);
      if (p < 1 && (opts.forceAnimate || !options.isPaused?.())) animRaf = requestAnimationFrame(tick);
      else animRaf = 0;
    };
    animRaf = requestAnimationFrame(tick);
  }

  function updateState(nextState) {
    state = { ...state, ...nextState };
    if (activeBeat) renderBeat(activeBeat, activeMap, 1);
  }

  function setReducedMotion(flag) {
    reducedMotion = Boolean(flag);
    if (activeBeat && reducedMotion) { stopAnim(); renderBeat(activeBeat, activeMap, 1); }
  }

  return {
    mode: "story-2d",
    setBeat,
    updateState,
    setReducedMotion,
    stopAnim,
    getMetrics: () => ({ mode: "story-2d", framesDrawn, isAnimating: animRaf !== 0 }),
    dispose() { stopAnim(); window.removeEventListener("resize", onResize); svg.remove(); },
  };
}
