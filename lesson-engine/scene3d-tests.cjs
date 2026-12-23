/* Dependency-free tests for AIMERS 3D Scene-First Contract (aimers-3d-v2 + v1 compatible).
 * Run: node lesson-engine/scene3d-tests.cjs
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

require("./scene3d.js");
require("./scene3d-catalog.js");

const S = globalThis.AimersScene3D;
const C = globalThis.AimersScene3DCatalog;
let passed = 0;

function assert(cond, msg = "assertion failed") { if (!cond) throw new Error(msg); }
function same(a, b, msg) { assert(JSON.stringify(a) === JSON.stringify(b), (msg ? msg + ": " : "") + JSON.stringify(a) + " !== " + JSON.stringify(b)); }
const pendingTests = [];
function test(name, fn) {
  const res = fn();
  if (res && typeof res.then === "function") {
    pendingTests.push(res.then(() => { passed++; console.log("PASS " + name); }));
    return;
  }
  passed++;
  console.log("PASS " + name);
}

const chemSample = JSON.parse(fs.readFileSync(path.join(__dirname, "samples/chemistry-balancing.json"), "utf8"));
const mathSample = JSON.parse(fs.readFileSync(path.join(__dirname, "samples/maths-quadratics.json"), "utf8"));

test("both unpublished v2 samples pass scene-first validation", () => {
  same(S.validate(chemSample, { requireFull5E: false }), [], "chemistry sample");
  same(S.validate(mathSample, { requireFull5E: false }), [], "maths sample");
  same(chemSample.format, "aimers-3d-v2");
  same(mathSample.format, "aimers-3d-v2");
  same(chemSample.status, "sample");
  same(mathSample.status, "sample");
  same(chemSample.accent, "teal");
  same(mathSample.accent, "amber");
  // Chemistry: tap -> move/balance -> reason.
  same(chemSample.nodes.map((n) => n.action), ["tap", "move", "reveal"]);
  same(chemSample.nodes[0].checks[0].type, "tap_all");
  same(chemSample.nodes[1].checks[0].type, "equation_balance");
  same(chemSample.nodes[2].checks[0].type, "reason");
  // Maths: NO opening multiple-choice prediction; drag -> tap -> reason.
  same(mathSample.nodes.map((n) => n.action), ["move", "tap", "reveal"]);
  assert(mathSample.nodes[0].checks.every((c) => c.type !== "choice"), "maths opening must not use MCQ");
  same(mathSample.nodes[0].checks[0].type, "drag_target");
  same(mathSample.nodes[1].checks[0].type, "tap_target");
  same(mathSample.nodes[2].checks[0].type, "reason");
});

test("samples stay ultra-compact (< 6 KB raw, < 2 KB gzipped)", () => {
  for (const [name, doc] of [["chemistry", chemSample], ["maths", mathSample]]) {
    const raw = Buffer.from(JSON.stringify(doc), "utf8");
    const gz = zlib.gzipSync(raw);
    console.log(`  [size] ${name}: raw=${raw.length} B, gzip=${gz.length} B`);
    assert(raw.length < 6000, `${name} raw too large: ${raw.length}`);
    assert(gz.length < 2000, `${name} gzip too large: ${gz.length}`);
  }
});

test("envelope roundtrip preserves exact JSON with zero bundled renderer script", () => {
  for (const doc of [chemSample, mathSample]) {
    const html = S.encodeEnvelope(doc, { requireFull5E: false });
    assert(html.includes('id="aimers-scene3d-data"'));
    assert(!html.includes("gl.createShader"), "renderer leaked into envelope!");
    assert(!html.includes("requestAnimationFrame"), "loop leaked into envelope!");
    assert(html.length < 8000, "envelope bloated: " + html.length);
    const back = S.extractEnvelope(html);
    same(back, doc);
    same(S.slideTexts(doc).length, doc.nodes.length);
  }
});

test("aimers-3d-v1 envelopes remain backward-compatible", () => {
  const legacy = {
    format: "aimers-3d-v1",
    version: 1,
    id: "legacy-v1-check",
    subject: "science",
    title: "Legacy V1 Check",
    concept: "Legacy compatibility",
    accent: "sky",
    status: "draft",
    nodes: [{
      id: "legacy-step",
      phase: "Engage",
      title: "Old choice check",
      body: "Verify legacy choice checks still validate.",
      scene: { kind: "object_stage", objects: [{ type: "sphere", pos: [0, 0, 0], scale: 0.5 }] },
      controls: [],
      checks: [{ id: "old_c", type: "choice", prompt: "Pick one", options: ["A", "B"], answer: 0, feedback: "Good." }],
    }],
  };
  same(S.validate(legacy, { requireFull5E: false }), []);
  const html = S.encodeEnvelope(legacy, { requireFull5E: false });
  same(S.extractEnvelope(html).format, "aimers-3d-v1");
  assert(S.scoreCheck(legacy.nodes[0].checks[0], 0).correct);
});

test("rejects malicious or malformed 3D scene payloads", () => {
  const bad1 = JSON.parse(JSON.stringify(chemSample));
  bad1.title = "<script>alert(1)</script>";
  assert(S.validate(bad1).length > 0, "unsafe title accepted");

  const bad2 = JSON.parse(JSON.stringify(chemSample));
  bad2.accent = "rainbow";
  assert(S.validate(bad2).length > 0, "invalid accent accepted");

  const bad3 = JSON.parse(JSON.stringify(chemSample));
  bad3.nodes[1].scene.solution = [1, 1, 1];
  assert(S.validate(bad3).length > 0, "unbalanced solution accepted");

  const bad4 = JSON.parse(JSON.stringify(mathSample));
  bad4.nodes[0].scene.expression.a = 999;
  assert(S.validate(bad4).length > 0, "out-of-bounds coefficient accepted");

  const bad5 = JSON.parse(JSON.stringify(chemSample));
  bad5.nodes[0].action = "teleport";
  assert(S.validate(bad5).length > 0, "unknown action accepted");
});

test("deterministic tap_all, equation_balance, drag_target, and tap_target scoring", () => {
  const tapCheck = chemSample.nodes[0].checks[0];
  assert(!S.scoreCheck(tapCheck, 2, { tappedCount: 2, tapTotal: 3 }).correct);
  assert(S.scoreCheck(tapCheck, 3, { tappedCount: 3, tapTotal: 3 }).correct);
  assert(S.scoreCheck(tapCheck, 3, { tapTotal: 3 }).correct);

  const balCheck = chemSample.nodes[1].checks[0];
  assert(S.scoreCheck(balCheck, null, { reactants: ["H2", "O2"], products: ["H2O"], coeffs: [1, 1, 1] }).status === "unbalanced");
  assert(S.scoreCheck(balCheck, null, { reactants: ["H2", "O2"], products: ["H2O"], coeffs: [4, 2, 4] }).status === "balanced_non_minimal");
  const okBal = S.scoreCheck(balCheck, null, { reactants: ["H2", "O2"], products: ["H2O"], coeffs: [2, 1, 2] });
  assert(okBal.correct && okBal.status === "balanced_simplest");
  same([okBal.equation.massLeft, okBal.equation.massRight], [36, 36]);

  const dragCheck = mathSample.nodes[0].checks[0];
  assert(!S.scoreCheck(dragCheck, -4, { c: -4 }).correct);
  assert(S.scoreCheck(dragCheck, 0, { c: 0 }).correct);
  assert(S.scoreCheck(dragCheck, 0.15, { c: 0.15 }).correct);
  assert(!S.scoreCheck(dragCheck, 1.5, { c: 1.5 }).correct);

  const tapPt = mathSample.nodes[1].checks[0];
  assert(S.scoreCheck(tapPt, [0, 0]).correct);
  assert(S.scoreCheck(tapPt, [0.4, 0.3]).correct);
  assert(!S.scoreCheck(tapPt, [2.0, 1.5]).correct);
});

test("natural-language reason check accepts varied wording and rejects empty/short input", () => {
  const chemReason = chemSample.nodes[2].checks[0];
  assert(!S.scoreCheck(chemReason, "no").valid);
  assert(S.scoreCheck(chemReason, "it turns water into a different compound").correct);
  assert(S.scoreCheck(chemReason, "that makes peroxide instead of water").correct);
  assert(!S.scoreCheck(chemReason, "because I like big numbers").correct);

  const mathReason = mathSample.nodes[2].checks[0];
  assert(S.scoreCheck(mathReason, "the curve floats above the axis and never crosses").correct);
  assert(S.scoreCheck(mathReason, "discriminant is negative so no x works").correct);
  assert(!S.scoreCheck(mathReason, "it looks nice and warm").correct);
});

test("History timeline_stage and Geography watershed_stage validate and score deterministically", () => {
  const historyDoc = {
    format: "aimers-3d-v2", version: 2, id: "hist-ch02-timeline", subject: "history",
    title: "Freedom Movement Timeline", concept: "Chronological evidence", accent: "sky", status: "draft",
    nodes: [{
      id: "seq-events", phase: "Explore", action: "sequence",
      title: "Place events in order", body: "Tap each event from earliest to latest.",
      scene: C.templates.timeline_stage,
      controls: [],
      checks: [{ id: "h_seq", type: "sequence_order", prompt: "Order events chronologically", feedback: "Exact chronological order!", hint: "Start in 1919.", required: true }],
    }],
  };
  same(S.validate(historyDoc), []);
  assert(S.scoreCheck(historyDoc.nodes[0].checks[0], [0, 1, 2, 3], { eventCount: 4 }).correct);
  assert(!S.scoreCheck(historyDoc.nodes[0].checks[0], [1, 0, 2, 3], { eventCount: 4 }).correct);

  const geoDoc = {
    format: "aimers-3d-v2", version: 2, id: "geo-ch03-runoff", subject: "geography",
    title: "Rainfall and Runoff", concept: "Soil infiltration threshold", accent: "sage", status: "draft",
    nodes: [{
      id: "rain-sim", phase: "Explore", action: "move",
      title: "Raise rainfall past absorption", body: "Watch runoff grow once soil saturates.",
      scene: C.templates.watershed_stage,
      controls: [{ id: "rain_sl", kind: "slider", param: "rainfall", label: "Rainfall", min: 0, max: 120, step: 5 }],
      checks: [{ id: "g_runoff", type: "drag_target", param: "rainfall", op: "gte", value: 60, tolerance: 1, prompt: "Push rainfall to 60 mm/hr.", feedback: "Runoff surges once rain passes 22 mm/hr soil absorption.", required: true }],
    }],
  };
  same(S.validate(geoDoc), []);
  assert(S.watershedInfo(15).runoff === 0);
  assert(S.watershedInfo(60).runoff > 25);
  assert(S.watershedInfo(100).waterLevel > S.watershedInfo(60).waterLevel);
  assert(!S.scoreCheck(geoDoc.nodes[0].checks[0], 15, { rainfall: 15 }).correct);
  assert(S.scoreCheck(geoDoc.nodes[0].checks[0], 65, { rainfall: 65 }).correct);
});

test("tutor mini-activities validate cleanly against the exact same contract", () => {
  const m1 = C.miniActivities["water-vs-peroxide-compare"]();
  const m2 = C.miniActivities["parabola-roots-guide"]();
  same(S.validateMiniActivity(m1), []);
  same(S.validateMiniActivity(m2), []);
  assert(S.validateMiniActivity({ id: "bad", title: "<script>", summary: "x", scene: {} }).length > 0);
});

test("AI authoring contract documents v2 scene-first format, all 5 actions, and all scene kinds", () => {
  const p = C.prompt("NCERT Chapter excerpt");
  assert(p.includes("aimers-3d-v2"));
  for (const k of S.SCENE_KINDS) assert(p.includes(k), "missing scene kind: " + k);
  for (const a of S.ACTION_TYPES) assert(p.includes(a), "missing action: " + a);
  assert(p.includes("NCERT Chapter excerpt"));
});

test("tutor context strips answer keys and includes scene state + attempt", () => {
  const ctx = S.buildTutorContext(chemSample, 1, {
    sceneState: { coeffs: [1, 1, 1], balanced: false },
    recentAttempt: { kind: "subscript_attempt", formula: "H₂O", summary: "Compared H₂O vs H₂O₂" },
  });
  same(ctx.node_id, "balance-molecules");
  same(ctx.action, "move");
  same(ctx.recent_attempt.kind, "subscript_attempt");
  assert(!JSON.stringify(ctx).includes("solution"));
});

test("script escaping neutralises closing script tags inside lesson JSON", () => {
  const d = JSON.parse(JSON.stringify(chemSample));
  d.nodes[0].body = "Safe note </script><img src=x>";
  const html = S.encodeEnvelope(d, { requireFull5E: false });
  assert(!html.includes("</script><img"));
  same(S.extractEnvelope(html).nodes[0].body, d.nodes[0].body);
});

test("timeline route/sources + evidence_reason score evidence and reasoning separately", () => {
  const hist = {
    format: "aimers-3d-v2", version: 2, id: "hist-salt-march-test", subject: "history",
    title: "The Salt March", concept: "Civil Disobedience", accent: "sky", status: "draft",
    sourceRef: "NCERT Class 10, Nationalism in India (adapted summary)",
    sourceAnchor: "Salt tax and the 1930 Dandi March.",
    nodes: [{
      id: "salt-evidence", phase: "Explore", action: "compare",
      title: "Why salt?", body: "Open both sources and explain why salt united people.",
      scene: C.templates.timeline_stage,
      controls: [],
      checks: [{
        id: "ev_salt", type: "evidence_reason",
        prompt: "Pick the supporting evidence and explain in your own words.",
        evidenceOptions: [
          { id: "ev_daily", label: "Everyone ate salt daily" },
          { id: "ev_luxury", label: "Only merchants traded salt" },
        ],
        requiredEvidenceIds: ["ev_daily"],
        evidenceGood: "Good evidence — salt reached every household.",
        evidenceHint: "Check Source A for who used salt.",
        conceptGroups: [["everyone", "all", "rich", "poor", "daily", "essential", "tax", "monopoly", "unite"]],
        minGroups: 1,
        feedback: "Strong evidence and clear reasoning.",
        hint: "Explain why taxing an everyday item affected everyone.",
        required: true,
      }],
    }],
  };
  same(S.validate(hist), []);
  const badEv = S.scoreCheck(hist.nodes[0].checks[0], { evidenceIds: ["ev_luxury"], text: "everyone used salt daily so it united people" });
  assert(!badEv.correct && !badEv.evidenceOk && badEv.reasoningOk);
  const badReason = S.scoreCheck(hist.nodes[0].checks[0], { evidenceIds: ["ev_daily"], text: "it happened near the sea" });
  assert(!badReason.correct && badReason.evidenceOk && !badReason.reasoningOk);
  const okBoth = S.scoreCheck(hist.nodes[0].checks[0], { evidenceIds: ["ev_daily"], text: "salt was an essential daily food taxed by the monopoly so everyone cared" });
  assert(okBoth.correct && okBoth.evidenceOk && okBoth.reasoningOk);
});

test("watershedCompareInfo models vegetation, soil, and slope consistently under same rainfall", () => {
  const bare = S.watershedCompareInfo(65, { vegetation: "barren", soil: "loam", slope: "moderate" });
  const dense = S.watershedCompareInfo(65, { vegetation: "dense", soil: "loam", slope: "moderate" });
  assert(bare.runoff > dense.runoff, "bare slope should produce higher runoff than dense vegetation");
  assert(dense.infiltration > bare.infiltration, "dense vegetation should increase infiltration");
  const steepClay = S.watershedCompareInfo(65, { vegetation: "sparse", soil: "clay", slope: "steep" });
  const gentleSandy = S.watershedCompareInfo(65, { vegetation: "sparse", soil: "sandy", slope: "gentle" });
  assert(steepClay.runoff > gentleSandy.runoff, "steep clay should shed more runoff than gentle sandy slope");
});

test("scene3d-catalog prompt emits object schema shapes (no bare string scene placeholder)", () => {
  const p = C.prompt("Test NCERT source");
  assert(p.includes('"scene": {'), "schema should show object scene shape");
  assert(p.includes("lowercase-slug-id"), "schema should guide lowercase slug IDs");
  assert(p.includes("sourceRef") && p.includes("evidence_reason"));
});

test("unified scheduling routes keep 403 pause on legacy bulk and use aimers-3d-v2 + source_ref", () => {
  const idxTs = fs.readFileSync(path.join(__dirname, "../curriculum-studio/edge/index.ts"), "utf8");
  const runJs = fs.readFileSync(path.join(__dirname, "../curriculum-studio/edge/chapter-run.js"), "utf8");
  const studioJs = fs.readFileSync(path.join(__dirname, "../study/js/studio.js"), "utf8");
  const apiTs = fs.readFileSync(path.join(__dirname, "../ai-chat/edge/index.ts"), "utf8");
  const tutorJs = fs.readFileSync(path.join(__dirname, "../study/js/player3d-tutor.js"), "utf8");
  assert(idxTs.includes('if(["queue","step","save"].includes(b.action))fail("Bulk curriculum generation is paused'), "legacy bulk pause must stay intact");
  assert(idxTs.includes("AimersScene3D") && idxTs.includes("encodeEnvelope"), "legacy bulk generate/save must route through scene3d");
  assert(runJs.includes("source_ref") && runJs.includes("source_anchor"), "chapter-run must preserve NCERT source provenance");
  assert(studioJs.includes("source_ref") && studioJs.includes("aimers_publish_exact_lesson"), "studio review must display source provenance and keep exact SHA-256 publish");
  assert(apiTs.includes("provider:doubtMeta?.provider||null") && tutorJs.includes("res?.provider"), "chat_send must return and display actual provider/model used");
});

test("story_stage drafts validate, cite maps separately, and keep offline Natural Earth maps compact", () => {
  const histDraft = JSON.parse(fs.readFileSync(path.join(__dirname, "drafts/history-salt-march.json"), "utf8"));
  const geoDraft = JSON.parse(fs.readFileSync(path.join(__dirname, "drafts/geography-watershed-runoff.json"), "utf8"));
  same(S.validate(histDraft, { requireFull5E: false }), [], "history story draft");
  same(S.validate(geoDraft, { requireFull5E: false }), [], "geography story draft");
  same(histDraft.status, "draft");
  same(geoDraft.status, "draft");
  same(histDraft.nodes[0].scene.kind, "story_stage");
  same(geoDraft.nodes[0].scene.kind, "story_stage");
  assert(histDraft.nodes[0].scene.mapAttribution.includes("Natural Earth"), "history map attribution required");
  assert(geoDraft.nodes[0].scene.mapAttribution.includes("Natural Earth"), "geography map attribution required");
  assert(geoDraft.nodes[0].scene.mapAttribution.toLowerCase().includes("schematic"), "watershed schematic basin label required");
  assert(histDraft.nodes[0].scene.placeNotes.dandi.citation !== histDraft.nodes[0].scene.mapAttribution, "historical & map citations must be separate");
  assert(S.scoreCheck(histDraft.nodes[0].checks[0], "dandi").correct);
  assert(!S.scoreCheck(histDraft.nodes[0].checks[0], "surat").correct);

  // Verify bundled offline map assets + manifest.json
  const mapDir = path.join(__dirname, "../study/assets/maps");
  const manifest = JSON.parse(fs.readFileSync(path.join(mapDir, "manifest.json"), "utf8"));
  assert(manifest.license.toLowerCase().includes("public domain"), "manifest must note public domain license");
  for (const id of S.ALLOWED_MAPS) {
    const file = path.join(mapDir, id + ".json");
    assert(fs.existsSync(file), "missing map asset: " + id);
    const raw = fs.readFileSync(file);
    const gz = zlib.gzipSync(raw);
    console.log(`  [map] ${id}: raw=${raw.length} B, gzip=${gz.length} B`);
    assert(raw.length < 6000, `map ${id} raw too large: ${raw.length}`);
    assert(gz.length < 2500, `map ${id} gzip too large: ${gz.length}`);
    const parsed = JSON.parse(raw.toString("utf8"));
    assert(parsed.attribution && parsed.attribution.includes("Natural Earth"), `map ${id} missing attribution`);
    assert(Array.isArray(parsed.places) && parsed.places.length >= 5, `map ${id} missing documented places`);
  }

  // Reject unknown map ids, invalid story poses, and invalid cross-sections
  const badStory = JSON.parse(JSON.stringify(histDraft));
  badStory.nodes[0].scene.beats[2].mapId = "evil-external-tiles";
  assert(S.validate(badStory).length > 0, "unknown mapId accepted");
  const badPose = JSON.parse(JSON.stringify(histDraft));
  badPose.nodes[0].scene.beats[0].figures = [{ pose: "unknown_pose", x: 100, y: 100 }];
  assert(S.validate(badPose).length > 0, "unknown figure pose accepted");
  const badCs = JSON.parse(JSON.stringify(geoDraft));
  badCs.nodes[0].scene.beats[2].crossSection.rainMm = 9999;
  assert(S.validate(badCs).length > 0, "out-of-bounds rainMm accepted");

  // Generator prompt exposes story_stage & reusable story primitives
  const p = C.prompt("Story context");
  assert(p.includes("story_stage") && p.includes("place_figures") && p.includes("move_along_route") && p.includes("reveal_map_layers") && p.includes("cross_section_replay"));
});

test("AIMERS theme locks visual defaults and rejects unapproved style overrides", async () => {
  const { AIMERS_THEME } = await import("../study/js/aimers-theme.js");
  same(AIMERS_THEME.id, "abstract-motion-v1");
  same(AIMERS_THEME.resolveAccent("history", "violet").name, "sky", "override without styleReason must fall back to subject default");
  same(AIMERS_THEME.resolveAccent("history", "violet", "Contrast for timeline comparison").name, "violet", "override with teaching styleReason allowed");
  same(AIMERS_THEME.resolveMotionPreset("reveal_3d", { reducedMotion: true }).id, "still");

  const badStyle = JSON.parse(JSON.stringify(chemSample));
  badStyle.customColors = { bg: "#ff00ff" };
  assert(S.validate(badStyle).length > 0, "customColors without styleReason must fail");
});

test("AimersToolRegistry registers built-in subject tools and supports custom tool registration without rewriting player", async () => {
  const { AimersToolRegistry } = await import("../study/js/tool-registry.js");
  const expected = [
    "history.map_figures", "history.illustrated_event", "history.route_reveal_3d", "history.evidence_reveal",
    "geography.map_layers", "geography.river_trace", "geography.terrain_cutaway", "geography.runoff_compare",
    "science.molecule_group", "maths.function_plot",
  ];
  for (const id of expected) assert(AimersToolRegistry.getTool(id), "missing registered tool: " + id);

  // Tutor-callable temporary activities across all 4 subjects validate against scene3d contract!
  const histMini = AimersToolRegistry.buildToolMiniActivity("history.route_reveal_3d", { mapId: "gujarat-salt-march" });
  assert(!histMini.error && S.validateMiniActivity(histMini.activity).length === 0, "history tutor mini-activity invalid");
  const geoMini = AimersToolRegistry.buildToolMiniActivity("geography.runoff_compare", { rainfall: 80 });
  assert(!geoMini.error && S.validateMiniActivity(geoMini.activity).length === 0, "geography runoff mini-activity invalid");
  const sciMini = AimersToolRegistry.buildToolMiniActivity("science.molecule_group", { compareFormulas: ["H2O", "H2O2"] });
  assert(!sciMini.error && S.validateMiniActivity(sciMini.activity).length === 0, "science mini-activity invalid");
  const mathMini = AimersToolRegistry.buildToolMiniActivity("maths.function_plot", { a: 1, b: 0, c: -4 });
  assert(!mathMini.error && S.validateMiniActivity(mathMini.activity).length === 0, "maths mini-activity invalid");

  // Reject unsafe tool call params
  assert(AimersToolRegistry.validateToolCall("history.illustrated_event", { illustration: "salt_tax", caption: "<script>x</script>" }).length > 0, "unsafe script caption must be rejected");
  assert(AimersToolRegistry.validateToolCall("history.illustrated_event", { illustration: "salt_tax", caption: "ok" }).length === 0);

  // Verify extensibility: a content developer can register a new tool with zero player changes
  AimersToolRegistry.registerTool({
    id: "physics.pendulum_demo",
    subject: "physics",
    title: "Simple Pendulum",
    description: "Adjust length to inspect oscillation period.",
    inputSchema: { type: "object", required: ["lengthM"], properties: { lengthM: { type: "number" } } },
    validate: (p) => (typeof p.lengthM === "number" && p.lengthM > 0 ? [] : ["lengthM must be > 0"]),
  });
  assert(AimersToolRegistry.getTool("physics.pendulum_demo"), "custom tool failed to register");
  assert(AimersToolRegistry.validateToolCall("physics.pendulum_demo", { lengthM: 1.2 }).length === 0);
  assert(AimersToolRegistry.validateToolCall("physics.pendulum_demo", { lengthM: -1 }).length > 0);

  // Verify both primary previews declare phaser-world3d + abstract-motion-v1 + valid registered tools
  const histDraft = JSON.parse(fs.readFileSync(path.join(__dirname, "drafts/history-salt-march.json"), "utf8"));
  same(histDraft.engine, "phaser-world3d");
  same(histDraft.theme, "abstract-motion-v1");
  assert(histDraft.nodes[0].scene.beats.some((b) => b.layer === "reveal_3d" && b.tool === "history.route_reveal_3d"), "history must include purposeful 3D reveal beat");
  same(chemSample.engine, "phaser-world3d");
  same(chemSample.theme, "abstract-motion-v1");
  same(chemSample.nodes[0].tool, "science.molecule_group");
});

Promise.all(pendingTests).then(() => console.log(`${passed} 3D lesson tests passed.`)).catch((e) => { console.error(e); process.exit(1); });
