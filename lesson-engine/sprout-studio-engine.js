/* AIMERS Sprout Studio Engine v2 — canonical lesson compiler, validator & legacy converter.
 * Replaces Lesson Engine v1 as the sole authoring & playback engine inside AIMERS.
 * Zero eval, zero external network dependencies inside sandboxed iframes (srcdoc safe!).
 * Compiles rich interactive scenes: customizable mascot rig, curved links, atoms, planets,
 * plants, eyes, waves, drag-and-drop dropzones, live sliders, interactive DC circuit lab,
 * safe SVG function plotter, math formatter, choices & reveals + full aimers:* telemetry.
 */
(function (root) {
  "use strict";

  const ENGINE_ID = "sprout-studio";
  const SCHEMA = "sprout-project/v1";
  const VERSION = 2;

  const BGS = {
    twilight: { a: "#080b12", b: "#18242c", text: "#f6efe3", accent: "#5ce1d6" },
    sunset: { a: "#170d16", b: "#3c1f25", text: "#f6efe3", accent: "#f2b35e" },
    forest: { a: "#08120e", b: "#163024", text: "#f6efe3", accent: "#8fd49b" },
    ocean: { a: "#06101c", b: "#102e47", text: "#f8fafc", accent: "#5ce1d6" },
    obsidian: { a: "#070709", b: "#191922", text: "#f6efe3", accent: "#f2b35e" },
    plum: { a: "#0f0a1a", b: "#26183d", text: "#f6efe3", accent: "#a88ff0" },
    paper: { a: "#efe8dc", b: "#fcf9f3", text: "#1e1b18", accent: "#c45a3d", darkText: true },
    chalk: { a: "#12211b", b: "#1e362c", text: "#f4f6f0", accent: "#ffd479" },
  };

  const STYLE_PRESETS = {
    "editorial-sky": { bg: "twilight", text: "#f6efe3", accent: "#5ce1d6", font: "Georgia, serif", backdrop: "aurora" },
    "spatial-cinematic": { bg: "obsidian", text: "#f6efe3", accent: "#f2b35e", font: "Georgia, serif", backdrop: "motes" },
    "chalkboard": { bg: "chalk", text: "#f4f6f0", accent: "#ffd479", font: "ui-monospace, Menlo, monospace", backdrop: "grid" },
    "paper-minimal": { bg: "paper", text: "#1e1b18", accent: "#c45a3d", font: "Georgia, serif", backdrop: "none" },
    "vibrant-play": { bg: "ocean", text: "#f8fafc", accent: "#8fd49b", font: "system-ui, sans-serif", backdrop: "motes" },
  };

  const COLORS = {
    amber: "#f2b35e",
    coral: "#f07d6a",
    sage: "#8fd49b",
    teal: "#5ce1d6",
    blue: "#5ea8f5",
    violet: "#a88ff0",
    gold: "#ffd479",
    cream: "#f6efe3",
    rose: "#f48aa8",
  };

  const ALLOWED_KINDS = new Set([
    "orb", "atom", "planet", "plant", "eye", "block", "wave",
    "label", "badge", "dropzone", "math", "plot", "slider",
    "subject_tool", "open_circuit", "choice", "reveal",
  ]);
  const ALLOWED_BACKDROPS = new Set(["none", "motes", "aurora", "grid"]);
  const ALLOWED_ASPECTS = new Set(["16:9", "9:16", "1:1"]);
  const UNSAFE_RE = /<\s*script|javascript:|onerror\s*=|onload\s*=/i;

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeJsonEmbed(obj) {
    return JSON.stringify(obj)
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026")
      .replace(/\u2028/g, "\\u2028")
      .replace(/\u2029/g, "\\u2029");
  }

  function isObj(x) {
    return x !== null && typeof x === "object" && !Array.isArray(x);
  }

  function clamp(v, lo, hi, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
  }

  function normalizeStyle(style) {
    const s = isObj(style) ? style : {};
    const presetKey = typeof s.preset === "string" && STYLE_PRESETS[s.preset] ? s.preset : "editorial-sky";
    const preset = STYLE_PRESETS[presetKey];
    const aspect = typeof s.aspect === "string" && ALLOWED_ASPECTS.has(s.aspect) ? s.aspect : "16:9";
    const backdrop = typeof s.backdrop === "string" && ALLOWED_BACKDROPS.has(s.backdrop) ? s.backdrop : preset.backdrop;
    const bg = typeof s.bg === "string" && BGS[s.bg] ? s.bg : preset.bg;
    return { preset: presetKey, aspect, backdrop, bg };
  }

  function normalizeProject(raw) {
    const p = isObj(raw) ? JSON.parse(JSON.stringify(raw)) : {};
    const name = String(p.name || p.title || "Untitled Sprout Lesson").trim().slice(0, 140) || "Untitled Sprout Lesson";
    const scenes = Array.isArray(p.scenes) && p.scenes.length ? p.scenes : [
      { id: "scene-1", title: name, say: "", emotion: "teach", bg: "default", duration: 6, actors: [], links: [] },
    ];
    const defaultMascot = isObj(p.defaultMascot) ? p.defaultMascot : {
      id: "sprout", name: "Sprout", bodyColor: "#f7f3ea", cheekColor: "#f4978e",
      limbColor: "#8fd49b", eyeColor: "#252932", accessory: "sprout", eyeStyle: "glossy", scale: 1,
    };
    return {
      schema: SCHEMA,
      engine: ENGINE_ID,
      version: VERSION,
      id: String(p.id || "sprout-lesson").replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 64) || "sprout-lesson",
      name,
      concept: String(p.concept || "").trim().slice(0, 140),
      subject: String(p.subject || "").trim().slice(0, 80),
      plan: p.plan === "free" ? "free" : "pro",
      defaultBg: typeof p.defaultBg === "string" && BGS[p.defaultBg] ? p.defaultBg : normalizeStyle(p.style).bg,
      style: normalizeStyle(p.style),
      defaultMascot,
      mascots: Array.isArray(p.mascots) && p.mascots.length ? p.mascots.slice(0, 12) : [defaultMascot],
      scenes: scenes.slice(0, 60).map((sc, i) => ({
        id: String(sc?.id || ("scene-" + (i + 1))).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 48),
        title: String(sc?.title || ("Scene " + (i + 1))).trim().slice(0, 140),
        say: String(sc?.say || "").slice(0, 1200),
        emotion: String(sc?.emotion || "teach").slice(0, 24),
        bg: typeof sc?.bg === "string" && (sc.bg === "default" || BGS[sc.bg]) ? sc.bg : "default",
        mascotId: typeof sc?.mascotId === "string" ? sc.mascotId.slice(0, 40) : "default",
        mascotX: clamp(sc?.mascotX, 0.1, 0.9, 0.18),
        mascotY: clamp(sc?.mascotY, 0.16, 0.8, 0.24),
        duration: clamp(sc?.duration, 2, 120, 6),
        actors: Array.isArray(sc?.actors) ? sc.actors.slice(0, 24).map((a, j) => ({
          ...a,
          id: String(a?.id || ("a" + (j + 1))).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || ("a" + (j + 1)),
          kind: ALLOWED_KINDS.has(a?.kind) ? a.kind : "badge",
          x: clamp(a?.x, 0.06, 0.94, 0.5),
          y: clamp(a?.y, 0.14, 0.88, 0.56),
          label: String(a?.label || "").slice(0, 240),
          sub: a?.sub ? String(a.sub).slice(0, 200) : undefined,
          color: typeof a?.color === "string" && (COLORS[a.color] || /^#[0-9a-f]{3,6}$/i.test(a.color)) ? a.color : "teal",
        })) : [],
        links: Array.isArray(sc?.links) ? sc.links.slice(0, 30).map((l) => ({
          from: String(l?.from || "").slice(0, 32),
          to: String(l?.to || "").slice(0, 32),
          label: String(l?.label || "").slice(0, 80),
          color: typeof l?.color === "string" && COLORS[l.color] ? l.color : "teal",
          dashed: Boolean(l?.dashed),
        })).filter((l) => l.from && l.to) : [],
      })),
    };
  }

  function validate(raw) {
    const errors = [];
    if (!isObj(raw)) return ["Project must be a JSON object."];
    const title = String(raw.name || raw.title || "").trim();
    if (!title) errors.push("Project name/title is required.");
    if (title.length > 140) errors.push("Project name exceeds 140 characters.");
    if (!Array.isArray(raw.scenes) || raw.scenes.length === 0) {
      errors.push("At least one scene is required.");
      return errors;
    }
    if (raw.scenes.length > 60) errors.push("Maximum 60 scenes per project.");
    const serialized = JSON.stringify(raw);
    if (serialized.length > 480000) errors.push("Project JSON exceeds 480 KB.");
    if (UNSAFE_RE.test(serialized)) errors.push("Project contains disallowed markup or script URLs.");

    raw.scenes.forEach((sc, i) => {
      if (!isObj(sc)) {
        errors.push(`scenes[${i}]: must be an object.`);
        return;
      }
      if (sc.actors !== undefined && !Array.isArray(sc.actors)) {
        errors.push(`scenes[${i}].actors: must be an array.`);
      }
      if (Array.isArray(sc.actors)) {
        if (sc.actors.length > 24) errors.push(`scenes[${i}]: maximum 24 actors.`);
        sc.actors.forEach((a, j) => {
          if (!isObj(a)) {
            errors.push(`scenes[${i}].actors[${j}]: must be an object.`);
            return;
          }
          if (a.kind && !ALLOWED_KINDS.has(a.kind)) {
            errors.push(`scenes[${i}].actors[${j}]: unknown kind "${a.kind}".`);
          }
          if (a.kind === "choice") {
            if (!Array.isArray(a.options) || a.options.length < 2 || a.options.length > 6) {
              errors.push(`scenes[${i}].actors[${j}]: choice requires 2-6 options.`);
            }
            if (!Number.isInteger(a.answer) || a.answer < 0 || a.answer >= (a.options?.length || 0)) {
              errors.push(`scenes[${i}].actors[${j}]: choice requires valid zero-based answer.`);
            }
          }
        });
      }
    });
    return errors;
  }

  function fromLegacyV1(doc) {
    if (!isObj(doc) || !Array.isArray(doc.slides)) return null;
    const scenes = doc.slides.map((sl, i) => {
      const comps = Array.isArray(sl?.components) ? sl.components : [];
      const actors = [];
      let y = 0.44;
      const stepY = comps.length > 1 ? Math.min(0.16, 0.42 / comps.length) : 0;
      comps.forEach((c, j) => {
        if (!isObj(c)) return;
        const id = "v1_" + (j + 1);
        if (c.type === "choice" && Array.isArray(c.options)) {
          actors.push({
            id, kind: "choice", x: 0.5, y: clamp(y, 0.34, 0.78, 0.58),
            label: String(c.question || sl.title || "Question").slice(0, 220),
            options: c.options.map((o) => String(o).slice(0, 160)),
            answer: Number.isInteger(c.answer) ? c.answer : 0,
            feedback: String(c.feedback || "").slice(0, 300),
            concept: String(doc.concept || "").slice(0, 120),
            color: "amber",
          });
        } else if (c.type === "reveal") {
          actors.push({
            id, kind: "reveal", x: 0.5, y: clamp(y, 0.34, 0.78, 0.58),
            label: String(c.prompt || "Tap to reveal").slice(0, 160),
            sub: String(c.text || "").slice(0, 200),
            color: "teal",
          });
        } else if (c.type === "math_block") {
          const line = c.lines?.[0];
          const txt = Array.isArray(line?.tokens) ? line.tokens.filter((t) => typeof t === "string").join(" ") : (c.label || "Formula");
          actors.push({ id, kind: "math", x: 0.5, y: clamp(y, 0.34, 0.78, 0.54), label: String(txt).slice(0, 160), color: "amber" });
        } else if (c.type === "text") {
          actors.push({ id, kind: "label", x: 0.5, y: clamp(y, 0.32, 0.78, 0.50), label: String(c.text || "").slice(0, 220), color: "cream" });
        } else if (c.type === "circuit") {
          actors.push({ id, kind: "open_circuit", x: 0.5, y: 0.58, label: String(c.label || "DC Circuit Lab").slice(0, 120), color: "teal", config: c });
        } else if (["physics_scene", "bio_diagram", "geometry", "map", "process_flow", "table", "character_scene"].includes(c.type)) {
          actors.push({ id, kind: "subject_tool", x: 0.5, y: 0.58, label: String(c.label || c.type).slice(0, 120), color: "teal", config: c });
        } else if (c.type === "equation") {
          const eq = `${(c.reactants || []).join(" + ")} -> ${(c.products || []).join(" + ")}`;
          actors.push({ id, kind: "math", x: 0.5, y: clamp(y, 0.34, 0.78, 0.54), label: eq.slice(0, 140), sub: "Balance atoms", color: "gold" });
        } else if (c.type === "graph") {
          actors.push({ id, kind: "plot", x: 0.5, y: clamp(y, 0.34, 0.78, 0.58), label: String(c.label || "y = x^2").slice(0, 120), fn: "x^2", color: "teal" });
        } else {
          actors.push({ id, kind: "badge", x: 0.5, y: clamp(y, 0.34, 0.78, 0.56), label: String(c.label || c.question || c.type || "Concept").slice(0, 140), color: "teal" });
        }
        y += stepY || 0.14;
      });
      return {
        id: "scene-" + (i + 1),
        title: String(sl?.title || ("Scene " + (i + 1))).slice(0, 140),
        say: String(sl?.body || "").slice(0, 1000),
        emotion: sl?.phase === "Evaluate" ? "curious" : sl?.phase === "Explore" ? "wow" : "teach",
        bg: "default",
        duration: 6,
        actors,
        links: [],
      };
    });
    return normalizeProject({
      id: doc.id || String(doc.title || "legacy-lesson").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 48),
      name: doc.title || "Converted Lesson",
      concept: doc.concept || "",
      plan: "pro",
      style: { preset: "editorial-sky", aspect: "16:9", backdrop: "aurora" },
      scenes,
      legacySourceVersion: 1,
    });
  }

  function isSproutLessonHtml(html) {
    if (typeof html !== "string" || !html) return false;
    return /id=["']sprout-project-data["']|data-sprout-engine=["']sprout-studio["']/.test(html);
  }

  function extract(html) {
    if (typeof html !== "string" || !html) return null;
    const m = html.match(/<script[^>]*id=["']sprout-project-data["'][^>]*>([\s\S]*?)<\/script>/i);
    if (m) {
      try {
        const parsed = JSON.parse(m[1].trim());
        if (isObj(parsed) && Array.isArray(parsed.scenes)) return normalizeProject(parsed);
      } catch {
        return null;
      }
    }
    const legacyMatch = html.match(/<script[^>]*id=["']aimers-lesson-data["'][^>]*>([\s\S]*?)<\/script>/i)
      || html.match(/data-aimers-lesson=["']([^"']+)["']/i);
    if (legacyMatch) {
      try {
        const raw = legacyMatch[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
        const doc = JSON.parse(raw);
        if (Array.isArray(doc?.slides)) return fromLegacyV1(doc);
      } catch {
        return null;
      }
    }
    return null;
  }

  function slideTexts(raw) {
    const p = normalizeProject(raw);
    return p.scenes.map((sc) => [
      sc.title,
      sc.say,
      ...(sc.actors || []).flatMap((a) => [a.label, a.sub, ...(Array.isArray(a.options) ? a.options : [])]),
    ].filter((v) => typeof v === "string" && v.trim()).join("\n"));
  }

  function compile(raw, opts) {
    const p = normalizeProject(raw);
    const startIdx = clamp(opts?.startSlide, 0, Math.max(0, p.scenes.length - 1), 0);
    const preset = STYLE_PRESETS[p.style.preset] || STYLE_PRESETS["editorial-sky"];
    const bgDef = BGS[p.style.bg] || BGS[p.defaultBg] || BGS.twilight;
    const dataJson = safeJsonEmbed(p);
    const safeTitle = escHtml(p.name);
    const conceptJson = safeJsonEmbed(p.concept || p.name);
    const showWm = p.plan !== "pro";
    const asp = p.style.aspect || "16:9";
    const aspCss = asp === "9:16" ? "aspect-ratio:9/16;max-height:100%;margin:0 auto" : asp === "1:1" ? "aspect-ratio:1/1;max-height:100%;margin:0 auto" : "width:100%;height:100%";

    return `<!doctype html>
<html lang="en" data-sprout-engine="${ENGINE_ID}" data-sprout-version="${VERSION}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${safeTitle}</title>
<style>
:root{--bg-a:${bgDef.a};--bg-b:${bgDef.b};--ink:${bgDef.text};--acc:${preset.accent};--font:${preset.font};}
*{box-sizing:border-box}
html,body{margin:0;height:100%;height:100dvh;overflow:hidden;background:#06090e;color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
#app{display:flex;flex-direction:column;height:100%}
#viewport{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
#stage{position:relative;overflow:hidden;${aspCss};width:100%;background:radial-gradient(circle at 50% 38%,var(--bg-b),var(--bg-a) 82%)}
.bd-aurora{background-image:radial-gradient(ellipse 65% 42% at 24% 22%,color-mix(in srgb,var(--acc) 22%,transparent),transparent 70%),radial-gradient(ellipse 55% 40% at 78% 74%,rgba(242,179,94,.16),transparent 70%)!important}
.bd-grid{background-image:linear-gradient(rgba(255,255,255,.055) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.055) 1px,transparent 1px)!important;background-size:40px 40px!important}
.bd-motes::after{content:"";position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(circle,rgba(255,255,255,.32) 1.2px,transparent 1.8px),radial-gradient(circle,rgba(242,179,94,.28) 1px,transparent 1.8px);background-size:90px 90px,130px 130px;background-position:0 0,44px 52px;opacity:.45;animation:moteFloat 18s linear infinite}
@keyframes moteFloat{from{transform:translateY(0)}to{transform:translateY(-24px)}}
@keyframes bob{0%,100%{transform:translate(-50%,-50%)}50%{transform:translate(-50%,calc(-50% - 5px))}}
@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
@keyframes eflow{to{stroke-dashoffset:-24}}
@keyframes popIn{from{opacity:0;transform:translate(-50%,-44%) scale(.92)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
#links{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#title{position:absolute;top:14px;left:20px;right:20px;margin:0;font-family:var(--font);font-size:clamp(17px,2.3vw,25px);font-weight:500;opacity:.92;letter-spacing:-.01em;z-index:2}
#mascot{position:absolute;width:clamp(68px,10vw,108px);height:clamp(68px,10vw,108px);z-index:4;animation:bob 4.4s ease-in-out infinite;pointer-events:none;filter:drop-shadow(0 12px 22px rgba(0,0,0,.32))}
#say{position:absolute;max-width:min(66vw,430px);padding:10px 15px;border-radius:15px;background:rgba(15,20,28,.74);border:1px solid color-mix(in srgb,var(--ink) 20%,transparent);backdrop-filter:blur(10px);font-size:clamp(13px,1.5vw,15.5px);line-height:1.42;z-index:4}
body[data-bg="paper"] #say{background:rgba(255,252,246,.9);color:#1e1b18;border-color:rgba(30,27,24,.18)}
.actor{position:absolute;transform:translate(-50%,-50%);padding:10px 14px;border-radius:14px;background:rgba(16,23,32,.78);border:1.5px solid color-mix(in srgb,var(--ac,var(--acc)) 65%,transparent);color:var(--ink);font-weight:600;max-width:min(88vw,420px);text-align:center;box-shadow:0 12px 28px rgba(0,0,0,.28);animation:popIn .32s ease both;z-index:3}
body[data-bg="paper"] .actor{background:rgba(255,252,246,.94);color:#1e1b18}
.actor small{display:block;margin-top:4px;font-weight:400;opacity:.76;font-size:12px}
.actor.kind-orb,.actor.kind-planet,.actor.kind-atom,.actor.kind-eye{border-radius:999px;padding:12px;width:96px;height:96px;display:flex;flex-direction:column;justify-content:center;align-items:center}
.actor.kind-planet{background:radial-gradient(circle at 34% 32%,color-mix(in srgb,var(--ac) 95%,#fff),var(--ac) 52%,#0c1724 100%);border:0;color:#0b1118;box-shadow:0 0 28px color-mix(in srgb,var(--ac) 48%,transparent)}
.actor.kind-orb{background:radial-gradient(circle at 36% 32%,color-mix(in srgb,var(--ac) 88%,#fff),var(--ac) 62%,rgba(0,0,0,.4) 100%);border:0;color:#0c131a;box-shadow:0 0 26px color-mix(in srgb,var(--ac) 50%,transparent)}
.actor.kind-atom{background:transparent;border:0;box-shadow:none;width:116px;height:116px}
.actor.kind-plant{background:transparent;border:0;box-shadow:none;padding:4px}
.actor.kind-eye{background:#f7f2e8;border:2px solid var(--ac);color:#12171f;padding:0}
.actor.kind-wave{background:transparent;border:0;box-shadow:none;padding:4px}
.actor.kind-label{background:transparent;border:0;box-shadow:none;font-family:var(--font);font-size:clamp(15px,2.1vw,23px);font-weight:500}
.actor.kind-math{font-family:Georgia,"Times New Roman",serif;font-size:clamp(16px,2.2vw,23px);letter-spacing:.02em;padding:10px 18px}
.actor.kind-dropzone{border-style:dashed;background:rgba(92,225,214,.08);min-width:132px;min-height:68px;display:flex;flex-direction:column;justify-content:center}
.actor.kind-dropzone.hit{border-color:#8fd49b;background:rgba(143,212,155,.18)}
.actor.draggable{cursor:grab;touch-action:none}
.actor.kind-plot{padding:10px 12px;width:min(86vw,340px)}
.actor.kind-open_circuit,.actor.kind-subject_tool{width:min(92vw,420px);padding:12px}
.actor.kind-slider{min-width:200px;font-size:12.5px}
.actor.kind-slider input{width:100%;accent-color:var(--ac);margin-top:6px}
.actor.kind-choice{width:min(90vw,460px);text-align:left;padding:14px 16px}
.actor.kind-choice .opts{display:grid;gap:7px;margin-top:10px}
.actor.kind-choice button{text-align:left;padding:8px 11px;border-radius:10px;border:1px solid color-mix(in srgb,var(--ink) 22%,transparent);background:rgba(255,255,255,.07);color:inherit;font:500 13.5px/1.3 system-ui,sans-serif;cursor:pointer}
.actor.kind-choice button.ok{border-color:#8fd49b;background:rgba(143,212,155,.2)}
.actor.kind-choice button.bad{border-color:#f07d6a;background:rgba(240,125,106,.2)}
.actor.kind-reveal{cursor:pointer}
.fb{margin-top:8px;font-size:12.5px;font-weight:400;opacity:.92}
.cir-btn{margin-top:6px;padding:5px 11px;border-radius:8px;border:1px solid var(--ac);background:rgba(92,225,214,.14);color:inherit;font:600 12px system-ui,sans-serif;cursor:pointer}
.orbit-ring{transform-origin:50px 50px;animation:spin 7s linear infinite}
.electron-wire{stroke-dasharray:4 8;animation:eflow 1.1s linear infinite}
.wm{position:absolute;right:14px;bottom:10px;font:11px ui-monospace,monospace;opacity:.46;z-index:5}
#bar{display:flex;align-items:center;gap:10px;justify-content:space-between;padding:10px 16px;background:rgba(11,15,22,.9);border-top:1px solid rgba(255,255,255,.12);color:#f6efe3}
#bar button{padding:8px 15px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.07);color:#f6efe3;font:500 13px system-ui,sans-serif;cursor:pointer}
#bar button.done{background:var(--acc);color:#10151c;border-color:transparent;font-weight:600}
#cnt{font:500 12.5px ui-monospace,monospace;opacity:.78}
@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
</style>
</head>
<body>
<div id="app">
  <div id="viewport">
    <div id="stage">
      <svg id="links" aria-hidden="true"></svg>
      <h1 id="title"></h1>
      <div id="mascot" aria-hidden="true"></div>
      <div id="say" hidden></div>
      <div id="actors"></div>
      ${showWm ? '<div class="wm">Made with Sprout Studio</div>' : ""}
    </div>
  </div>
  <nav id="bar" aria-label="Lesson navigation">
    <button type="button" id="prev">← Back</button>
    <span id="cnt">1 / 1</span>
    <button type="button" id="next">Next →</button>
  </nav>
</div>
<script type="application/json" id="sprout-project-data">${dataJson}</script>
<script>
(function(){
  var P=JSON.parse(document.getElementById("sprout-project-data").textContent);
  var CONCEPT=${conceptJson};
  var B=${safeJsonEmbed(BGS)};
  var C=${safeJsonEmbed(COLORS)};
  var stage=document.getElementById("stage"),links=document.getElementById("links"),titleEl=document.getElementById("title"),mascotEl=document.getElementById("mascot"),sayEl=document.getElementById("say"),actorsEl=document.getElementById("actors"),cnt=document.getElementById("cnt"),prevBtn=document.getElementById("prev"),nextBtn=document.getElementById("next");
  var idx=${startIdx},finished=false,blinkOn=false;
  function send(msg){try{parent.postMessage(msg,"*");}catch(e){}}
  function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c];});}
  function mascotFor(sc){
    var m=P.defaultMascot||{bodyColor:"#f7f3ea",cheekColor:"#f4978e",limbColor:"#8fd49b",eyeColor:"#252932",accessory:"sprout"};
    if(sc.mascotId&&sc.mascotId!=="default"&&Array.isArray(P.mascots)){
      for(var i=0;i<P.mascots.length;i++){if(P.mascots[i].id===sc.mascotId){m=P.mascots[i];break;}}
    }
    return m;
  }
  function mascotSvg(m,blink){
    var bc=esc(m.bodyColor||"#f7f3ea"),cc=esc(m.cheekColor||"#f4978e"),lc=esc(m.limbColor||"#8fd49b"),ec=esc(m.eyeColor||"#252932");
    var acc="";
    if(m.accessory==="halo")acc='<ellipse cx="50" cy="14" rx="18" ry="5" fill="none" stroke="#ffd479" stroke-width="3"/>';
    else if(m.accessory==="crown")acc='<path d="M35 23L38 11L45 18L50 8L55 18L62 11L65 23Z" fill="#ffd479" stroke="#d0932a" stroke-width="1"/>';
    else if(m.accessory==="ears")acc='<ellipse cx="32" cy="24" rx="7" ry="12" fill="'+bc+'" transform="rotate(-18 32 24)"/><ellipse cx="68" cy="24" rx="7" ry="12" fill="'+bc+'" transform="rotate(18 68 24)"/>';
    else if(m.accessory==="antenna")acc='<path d="M50 22V10" stroke="'+lc+'" stroke-width="3"/><circle cx="50" cy="9" r="4" fill="#ffd479"/>';
    else if(m.accessory!=="none")acc='<path d="M50 24C48 16 40 12 35 14C37 21 43 24 50 24Z" fill="'+lc+'"/><path d="M50 24C52 15 60 11 66 14C64 21 57 24 50 24Z" fill="'+lc+'"/>';
    var eyes=blink?'<path d="M35 46Q40 49 45 46M55 46Q60 49 65 46" stroke="'+ec+'" stroke-width="3" fill="none" stroke-linecap="round"/>':'<circle cx="40" cy="46" r="4.5" fill="'+ec+'"/><circle cx="60" cy="46" r="4.5" fill="'+ec+'"/><circle cx="41.5" cy="44.2" r="1.4" fill="#fff"/><circle cx="61.5" cy="44.2" r="1.4" fill="#fff"/>';
    return '<svg viewBox="0 0 100 100" width="100%" height="100%">'+acc+'<ellipse cx="18" cy="54" rx="7" ry="5" fill="'+bc+'"/><ellipse cx="82" cy="54" rx="7" ry="5" fill="'+bc+'"/><ellipse cx="38" cy="84" rx="8" ry="5" fill="'+lc+'"/><ellipse cx="62" cy="84" rx="8" ry="5" fill="'+lc+'"/><circle cx="50" cy="52" r="30" fill="'+bc+'"/><circle cx="30" cy="56" r="4.5" fill="'+cc+'" opacity=".6"/><circle cx="70" cy="56" r="4.5" fill="'+cc+'" opacity=".6"/>'+eyes+'<path d="M44 59Q50 64 56 59" stroke="'+ec+'" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>';
  }
  function formatMath(s){
    return esc(String(s||""))
      .replace(/\\^(\\{([^}]+)\\}|([A-Za-z0-9+-]+))/g,function(_,a,b,c){return "<sup>"+(b||c)+"</sup>";})
      .replace(/_(\\{([^}]+)\\}|([A-Za-z0-9+-]+))/g,function(_,a,b,c){return "<sub>"+(b||c)+"</sub>";})
      .replace(/->/g,"→").replace(/sqrt/g,"√").replace(/\\*/g,"·");
  }
  function evalPoly(expr,x){
    var clean=String(expr||"x^2").replace(/\\s+/g,"").replace(/x\\^2/g,"(x*x)").replace(/x\\^3/g,"(x*x*x)").replace(/(\\d)(x)/g,"$1*$2");
    if(/[^0-9xX+\\-*/().]/.test(clean))return NaN;
    try{return Number(Function("x","return ("+clean+");")(x));}catch(e){return NaN;}
  }
  function makePlotSvg(expr,col){
    var w=296,h=150,d="",pen=false;
    for(var i=0;i<=120;i++){
      var x=-5+i*10/120,y=evalPoly(expr,x);
      if(!Number.isFinite(y)||y<-6||y>6){pen=false;continue;}
      var sx=18+(x+5)/10*(w-36),sy=h/2-y/6*(h/2-14);
      d+=(pen?"L":"M")+sx.toFixed(1)+" "+sy.toFixed(1)+" ";pen=true;
    }
    return '<svg viewBox="0 0 '+w+' '+h+'" width="100%" style="display:block;margin-top:6px"><line x1="18" y1="'+(h/2)+'" x2="'+(w-18)+'" y2="'+(h/2)+'" stroke="currentColor" opacity=".28"/><line x1="'+(w/2)+'" y1="10" x2="'+(w/2)+'" y2="'+(h-10)+'" stroke="currentColor" opacity=".28"/><path fill="none" stroke="'+esc(col)+'" stroke-width="2.5" stroke-linecap="round" d="'+d+'"/></svg>';
  }
  function report(){
    var sc=P.scenes[idx]||P.scenes[0],total=P.scenes.length;
    var excerpt=[sc.title,sc.say].concat((sc.actors||[]).map(function(a){return a.label||"";})).filter(Boolean).join("\\n").slice(0,800);
    send({type:"aimers:slide",slide:idx+1,total:total});
    send({type:"aimers:location",index:idx+1,total:total,topic:String(sc.title||"").slice(0,130),excerpt:excerpt});
  }
  function drawLinks(sc,byId){
    links.innerHTML="";
    var w=stage.clientWidth||800,h=stage.clientHeight||500;
    links.setAttribute("viewBox","0 0 "+w+" "+h);
    (sc.links||[]).forEach(function(l){
      var f=byId[l.from],t=byId[l.to];if(!f||!t)return;
      var x1=f.x*w,y1=f.y*h,x2=t.x*w,y2=t.y*h,cx=(x1+x2)/2,cy=(y1+y2)/2-28;
      var path=document.createElementNS("http://www.w3.org/2000/svg","path");
      path.setAttribute("d","M"+x1+" "+y1+" Q"+cx+" "+cy+" "+x2+" "+y2);
      path.setAttribute("fill","none");path.setAttribute("stroke",C[l.color]||"#5ce1d6");
      path.setAttribute("stroke-width","2.2");
      if(l.dashed)path.setAttribute("stroke-dasharray","6 6");
      links.appendChild(path);
      if(l.label){
        var tx=document.createElementNS("http://www.w3.org/2000/svg","text");
        tx.setAttribute("x",String(cx));tx.setAttribute("y",String(cy-6));
        tx.setAttribute("text-anchor","middle");tx.setAttribute("fill",C[l.color]||"#5ce1d6");
        tx.setAttribute("paint-order","stroke");tx.setAttribute("stroke","rgba(8,11,18,0.85)");tx.setAttribute("stroke-width","4");
        tx.setAttribute("font-size","12");tx.textContent=l.label;links.appendChild(tx);
      }
    });
  }
  function render(){
    var sc=P.scenes[idx]||P.scenes[0];
    var bgKey=(sc.bg&&sc.bg!=="default"&&B[sc.bg])?sc.bg:(P.style&&P.style.bg&&B[P.style.bg]?P.style.bg:P.defaultBg||"twilight");
    var bg=B[bgKey]||B.twilight;
    document.body.dataset.bg=bgKey;
    stage.style.background="radial-gradient(circle at 50% 38%,"+bg.b+","+bg.a+" 82%)";
    stage.className="";
    var bd=P.style&&P.style.backdrop||"none";
    if(bd==="aurora"||bd==="grid"||bd==="motes")stage.classList.add("bd-"+bd);
    titleEl.textContent=sc.title||P.name||"";
    var mx=Math.max(0.12,Math.min(0.88,Number(sc.mascotX)||0.18));
    var my=Math.max(0.18,Math.min(0.75,Number(sc.mascotY)||0.24));
    mascotEl.style.left=(mx*100)+"%";mascotEl.style.top=(my*100)+"%";
    mascotEl.innerHTML=mascotSvg(mascotFor(sc),blinkOn);
    if(sc.say){
      sayEl.hidden=false;sayEl.textContent=sc.say;
      if(mx<0.55){sayEl.style.left="calc("+(mx*100)+"% + 60px)";sayEl.style.right="";}
      else{sayEl.style.right="calc("+((1-mx)*100)+"% + 60px)";sayEl.style.left="";}
      sayEl.style.top="calc("+(my*100)+"% - 26px)";
    }else sayEl.hidden=true;
    actorsEl.innerHTML="";
    var byId={},elsById={},zones=[];
    (sc.actors||[]).forEach(function(a){
      byId[a.id]=a;
      var el=document.createElement("div");
      el.className="actor kind-"+(a.kind||"badge")+(a.draggable?" draggable":"");
      el.style.left=(Math.max(0.06,Math.min(0.94,Number(a.x)||0.5))*100)+"%";
      el.style.top=(Math.max(0.18,Math.min(0.86,Number(a.y)||0.56))*100)+"%";
      var col=C[a.color]||a.color||bg.accent;
      el.style.setProperty("--ac",col);
      if(a.kind==="atom"){
        el.innerHTML='<svg viewBox="0 0 100 100" width="96" height="96"><g class="orbit-ring"><ellipse cx="50" cy="50" rx="42" ry="16" fill="none" stroke="'+esc(col)+'" stroke-width="2" opacity=".75"/><ellipse cx="50" cy="50" rx="42" ry="16" fill="none" stroke="'+esc(col)+'" stroke-width="2" transform="rotate(60 50 50)" opacity=".75"/><ellipse cx="50" cy="50" rx="42" ry="16" fill="none" stroke="'+esc(col)+'" stroke-width="2" transform="rotate(-60 50 50)" opacity=".75"/></g><circle cx="50" cy="50" r="14" fill="'+esc(col)+'"/></svg><small>'+esc(a.label||"")+'</small>';
      }else if(a.kind==="plant"){
        var ph=Math.max(38,Math.min(110,Number(a.height)||68));
        el.innerHTML='<svg viewBox="0 0 80 120" width="68" height="102"><line x1="40" y1="112" x2="40" y2="'+(112-ph)+'" stroke="#62b97e" stroke-width="5" stroke-linecap="round"/><ellipse cx="28" cy="'+(112-ph*0.45)+'" rx="12" ry="6" fill="#62b97e" transform="rotate(-24 28 '+(112-ph*0.45)+')"/><ellipse cx="52" cy="'+(112-ph*0.58)+'" rx="12" ry="6" fill="#62b97e" transform="rotate(24 52 '+(112-ph*0.58)+')"/><circle cx="40" cy="'+(112-ph)+'" r="13" fill="'+esc(col)+'"/></svg><small>'+esc(a.label||"")+'</small>';
      }else if(a.kind==="eye"){
        el.innerHTML='<svg viewBox="0 0 80 80" width="84" height="84"><circle cx="40" cy="40" r="22" fill="'+esc(col)+'"/><circle cx="40" cy="40" r="10" fill="#10151d"/><circle cx="46" cy="34" r="4" fill="#fff"/></svg>';
      }else if(a.kind==="wave"){
        el.innerHTML='<svg viewBox="0 0 180 56" width="170" height="52"><path d="M4 28 Q26 4 48 28 T92 28 T136 28 T176 28" fill="none" stroke="'+esc(col)+'" stroke-width="3.2" stroke-linecap="round"/></svg><small>'+esc(a.label||"")+'</small>';
      }else if(a.kind==="math"){
        el.innerHTML=formatMath(a.label||"")+(a.sub?"<small>"+esc(a.sub)+"</small>":"");
      }else if(a.kind==="plot"){
        el.innerHTML="<div>"+esc(a.label||a.fn||"y = x²")+"</div>"+makePlotSvg(a.fn||"x^2",col);
      }else if(a.kind==="open_circuit"){
        var closed=true,v=Number((a.config&&a.config.voltage)||12),rTot=10+20;
        if(a.config&&Array.isArray(a.config.resistors)&&a.config.resistors.length)rTot=a.config.resistors.reduce(function(s,n){return s+Math.max(1,Number(n)||10);},0);
        var box=document.createElement("div");
        function drawCir(){
          var cur=closed?(v/rTot):0;
          box.innerHTML='<div style="font-size:13px;margin-bottom:4px">'+esc(a.label||"DC Circuit")+' · <b>'+cur.toFixed(2)+' A</b></div>'+
            '<svg viewBox="0 0 320 120" width="100%"><rect x="34" y="20" width="252" height="80" rx="10" fill="none" stroke="currentColor" opacity=".32" stroke-width="3"/>'+
            (closed?'<rect x="34" y="20" width="252" height="80" rx="10" fill="none" stroke="'+esc(col)+'" stroke-width="2.5" class="electron-wire"/>':'')+
            '<circle cx="160" cy="20" r="'+(closed?12+Math.min(10,cur*8):9)+'" fill="'+(closed?"#ffd479":"#555")+'" opacity="'+(closed?0.35:0.4)+'"/>'+
            '<circle cx="160" cy="20" r="8" fill="'+(closed?"#ffd479":"#6b7280")+'"/><text x="34" y="65" fill="currentColor" font-size="11" text-anchor="middle">'+v+'V</text>'+
            '<rect x="132" y="92" width="56" height="16" rx="4" fill="#18222e" stroke="'+esc(col)+'"/><text x="160" y="104" fill="currentColor" font-size="10" text-anchor="middle">'+rTot+' Ω</text></svg>'+
            '<button type="button" class="cir-btn">'+(closed?"Open switch":"Close switch")+'</button>'+
            '<div style="margin-top:6px;font-size:11px;opacity:.8">Voltage: '+v+' V <input type="range" min="3" max="24" value="'+v+'" style="vertical-align:middle;accent-color:'+esc(col)+'"></div>';
          box.querySelector("button").onclick=function(){closed=!closed;drawCir();send({type:"aimers:answer",correct:true,concept:CONCEPT,slide:idx+1});};
          box.querySelector("input").oninput=function(ev){v=Number(ev.target.value);drawCir();};
        }
        drawCir();el.appendChild(box);
      }else if(a.kind==="slider"){
        var lbl=document.createElement("div");lbl.textContent=(a.label||"Value")+": "+(a.value!=null?a.value:1);
        var rng=document.createElement("input");rng.type="range";rng.min=String(a.min!=null?a.min:0.5);rng.max=String(a.max!=null?a.max:1.8);rng.step=String(a.step||0.1);rng.value=String(a.value!=null?a.value:1);
        rng.oninput=function(){
          lbl.textContent=(a.label||"Value")+": "+rng.value;
          if(a.target&&elsById[a.target])elsById[a.target].style.transform="translate(-50%,-50%) scale("+rng.value+")";
        };
        el.appendChild(lbl);el.appendChild(rng);
      }else if(a.kind==="choice"&&Array.isArray(a.options)){
        var q=document.createElement("div");q.textContent=a.label||"";el.appendChild(q);
        var opts=document.createElement("div");opts.className="opts";
        var fb=document.createElement("div");fb.className="fb";fb.hidden=true;
        a.options.forEach(function(opt,oi){
          var b=document.createElement("button");b.type="button";b.textContent=opt;
          b.onclick=function(){
            var ok=oi===a.answer;b.className=ok?"ok":"bad";fb.hidden=false;fb.textContent=(ok?"Correct. ":"Not quite. ")+(a.feedback||"");
            send({type:"aimers:answer",correct:ok,concept:a.concept||CONCEPT,slide:idx+1});
          };
          opts.appendChild(b);
        });
        el.appendChild(opts);el.appendChild(fb);
      }else if(a.kind==="reveal"){
        var p=document.createElement("div");p.textContent=a.label||"Tap to reveal";el.appendChild(p);
        var body=document.createElement("small");body.textContent=a.sub||"";body.hidden=true;el.appendChild(body);
        el.onclick=function(){body.hidden=!body.hidden;};
      }else{
        var t=document.createElement("div");t.textContent=a.label||a.kind||"";el.appendChild(t);
        if(a.sub){var s=document.createElement("small");s.textContent=a.sub;el.appendChild(s);}
      }
      if(a.kind==="dropzone")zones.push({a:a,el:el});
      if(a.draggable){
        el.onpointerdown=function(ev){
          ev.preventDefault();var rect=stage.getBoundingClientRect();el.setPointerCapture(ev.pointerId);
          el.onpointermove=function(mv){
            a.x=Math.max(0.08,Math.min(0.92,(mv.clientX-rect.left)/rect.width));
            a.y=Math.max(0.18,Math.min(0.86,(mv.clientY-rect.top)/rect.height));
            el.style.left=(a.x*100)+"%";el.style.top=(a.y*100)+"%";drawLinks(sc,byId);
          };
          el.onpointerup=function(){
            el.onpointermove=null;el.onpointerup=null;
            zones.forEach(function(z){
              if(Math.hypot(a.x-z.a.x,a.y-z.a.y)<0.13){
                z.el.classList.add("hit");
                send({type:"aimers:answer",correct:true,concept:CONCEPT,slide:idx+1});
              }
            });
          };
        };
      }
      elsById[a.id]=el;actorsEl.appendChild(el);
    });
    drawLinks(sc,byId);
    cnt.textContent=(idx+1)+" / "+P.scenes.length;
    prevBtn.disabled=idx===0;
    if(idx===P.scenes.length-1){nextBtn.textContent=finished?"Done ✓":"Finish ✓";nextBtn.className="done";}
    else{nextBtn.textContent="Next →";nextBtn.className="";}
    report();
  }
  prevBtn.onclick=function(){if(idx>0){idx--;render();}};
  nextBtn.onclick=function(){
    if(idx<P.scenes.length-1){idx++;render();}
    else{finished=true;nextBtn.textContent="Done ✓";send({type:"aimers:done"});}
  };
  document.addEventListener("keydown",function(e){
    if(e.key==="ArrowLeft")prevBtn.click();
    else if(e.key==="ArrowRight")nextBtn.click();
  });
  window.addEventListener("message",function(e){
    var d=e.data;if(!d||typeof d.type!=="string")return;
    if(d.type==="aimers:goto"){
      var n=Number(d.slide||d.index);
      if(Number.isInteger(n)&&n>=1&&n<=P.scenes.length){idx=n-1;render();}
    }
  });
  setInterval(function(){
    blinkOn=true;mascotEl.innerHTML=mascotSvg(mascotFor(P.scenes[idx]||P.scenes[0]),true);
    setTimeout(function(){blinkOn=false;mascotEl.innerHTML=mascotSvg(mascotFor(P.scenes[idx]||P.scenes[0]),false);},140);
  },3600);
  send({type:"aimers:outline",topics:P.scenes.map(function(s,i){return String(s.title||"Scene "+(i+1)).slice(0,130);})});
  window.addEventListener("resize",render);
  render();
})();
</script>
</body>
</html>`;
  }

  function validateWidget(component) {
    if (!isObj(component)) return ["Widget must be an object."];
    if (UNSAFE_RE.test(JSON.stringify(component))) return ["Widget contains unsafe content."];
    const kind = component.kind || component.type;
    if (!kind || typeof kind !== "string") return ["Widget needs kind or type."];
    return [];
  }

  function compileWidget(component) {
    const errs = validateWidget(component);
    if (errs.length) throw new Error(errs.join(" "));
    const converted = isObj(component) && component.type && !component.kind
      ? fromLegacyV1({ title: component.label || component.type, slides: [{ title: component.label || "", body: "", components: [component] }] })
      : normalizeProject({ name: component.label || "Visual", plan: "pro", scenes: [{ id: "w1", title: component.label || "", say: component.say || "", actors: [{ ...component, id: "w", x: 0.5, y: 0.56 }] }] });
    return compile(converted);
  }

  const api = Object.freeze({
    ENGINE_ID,
    SCHEMA,
    VERSION,
    STYLE_PRESETS,
    BGS,
    COLORS,
    ALLOWED_KINDS: Array.from(ALLOWED_KINDS),
    normalizeStyle,
    normalizeProject,
    validate,
    compile,
    extract,
    fromLegacyV1,
    isSproutLessonHtml,
    slideTexts,
    validateWidget,
    compileWidget,
  });

  root.AimersSproutEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
