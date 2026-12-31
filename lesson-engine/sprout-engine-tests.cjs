/* Verification tests for Sprout Studio Engine v2 (sole AIMERS engine).
 * Run: node lesson-engine/sprout-engine-tests.cjs
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const S = require("./sprout-studio-engine.js");

// 1. Metadata & presets
assert.strictEqual(S.ENGINE_ID, "sprout-studio");
assert.strictEqual(S.VERSION, 2);
assert.ok(S.STYLE_PRESETS["editorial-sky"]);
assert.ok(S.STYLE_PRESETS["paper-minimal"]);
assert.ok(S.STYLE_PRESETS["chalkboard"]);

// 2. Validate & reject unsafe markup
const bad = S.validate({ name: "Bad", scenes: [{ id: "s1", say: "<script>alert(1)</script>", actors: [] }] });
assert.ok(bad.length > 0, "Expected XSS markup to be rejected");

const emptyErr = S.validate({ name: "Empty", scenes: [] });
assert.ok(emptyErr.length > 0, "Expected empty scenes to be rejected");

// 3. Round-trip compile -> detect -> extract with rich runtime widgets
const proj = {
  id: "sprout-ready-demo",
  name: "Forces & <Motion> Lab",
  concept: "Ohm's Law & Quadratics",
  subject: "Science",
  plan: "pro",
  style: { preset: "editorial-sky", aspect: "16:9", backdrop: "aurora" },
  defaultMascot: { id: "sprout", name: "Sprout", bodyColor: "#f7f3ea", cheekColor: "#f4978e", limbColor: "#8fd49b", eyeColor: "#252932", accessory: "sprout" },
  scenes: [
    {
      id: "s1",
      title: "Live DC Circuit Mechanism",
      say: "Tap the switch or slide Voltage — watch current and lamp glow respond live.",
      mascotX: 0.16,
      mascotY: 0.24,
      actors: [
        { id: "c1", kind: "open_circuit", x: 0.5, y: 0.58, label: "Series DC Circuit", color: "teal", config: { voltage: 12, resistors: [10, 20] } },
      ],
      links: [],
    },
    {
      id: "s2",
      title: "Math, Plot & Atom",
      say: "Every visual renders inline with zero external CDN inside AIMERS iframes.",
      mascotX: 0.16,
      mascotY: 0.24,
      actors: [
        { id: "m1", kind: "math", x: 0.30, y: 0.50, label: "y = x^2 - 2", sub: "Quadratic curve", color: "amber" },
        { id: "p1", kind: "plot", x: 0.68, y: 0.54, label: "y = x^2 - 2", fn: "x^2 - 2", color: "teal" },
        { id: "a1", kind: "atom", x: 0.30, y: 0.74, label: "Electron", color: "blue" },
      ],
      links: [{ from: "m1", to: "p1", label: "plots", color: "amber", dashed: true }],
    },
    {
      id: "s3",
      title: "Quick Check",
      say: "Pick the SI unit of electric current.",
      mascotX: 0.16,
      mascotY: 0.24,
      actors: [
        { id: "q1", kind: "choice", x: 0.52, y: 0.58, label: "SI unit of current?", options: ["Ampere", "Volt", "Ohm"], answer: 0, feedback: "1 A = 1 C/s." },
      ],
      links: [],
    },
  ],
};

assert.deepStrictEqual(S.validate(proj), []);
const html = S.compile(proj);
assert.ok(S.isSproutLessonHtml(html), "Compiled HTML must be detected as Sprout lesson");
assert.ok(html.includes("aimers:outline") && html.includes("aimers:location") && html.includes("aimers:answer") && html.includes("aimers:done"));
assert.ok(html.includes("mascotSvg") && html.includes("makePlotSvg") && html.includes("formatMath") && html.includes("open_circuit") && html.includes("electron-wire"));
assert.ok(!html.includes("Forces & <Motion>"), "Title must be HTML-escaped");
assert.ok(!html.includes("Made with Sprout Studio"), "Pro/AIMERS compile hides watermark");

// Inline compiled script parses cleanly
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, "Compiled HTML must contain inline runtime script");
new Function(scriptMatch[1]);

const extracted = S.extract(html);
assert.strictEqual(extracted.id, "sprout-ready-demo");
assert.strictEqual(extracted.style.preset, "editorial-sky");
assert.strictEqual(extracted.style.aspect, "16:9");
assert.strictEqual(extracted.style.backdrop, "aurora");
assert.strictEqual(extracted.scenes.length, 3);
assert.strictEqual(extracted.scenes[1].links.length, 1);

// 4. Write live preview file for browser QA
const outDir = path.join(__dirname, "drafts", "aimers-outbox");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "sprout-ready-demo.html"), html, "utf8");

// 5. Legacy v1 auto-conversion (incl. circuit -> open_circuit & graph -> plot)
const converted = S.fromLegacyV1({
  title: "Legacy Combo",
  concept: "Electricity",
  slides: [
    {
      phase: "Explore",
      title: "Circuit & Graph",
      body: "Legacy v1 auto-converts cleanly.",
      components: [
        { type: "circuit", label: "Old Circuit", voltage: 12, resistors: [6, 6] },
        { type: "graph", label: "Old Graph" },
        { type: "choice", question: "SI unit?", options: ["Ampere", "Volt"], answer: 0, feedback: "Ampere." },
      ],
    },
  ],
});
assert.strictEqual(converted.scenes[0].actors[0].kind, "open_circuit");
assert.strictEqual(converted.scenes[0].actors[1].kind, "plot");
assert.strictEqual(converted.scenes[0].actors[2].kind, "choice");

// 6. Widget compile
const wHtml = S.compileWidget({ kind: "math", label: "a^2 + b^2 = c^2", color: "gold" });
assert.ok(S.isSproutLessonHtml(wHtml));

// 7. Paper Minimal + 9:16 aspect
const paperHtml = S.compile({ ...proj, id: "paper-test", style: { preset: "paper-minimal", aspect: "9:16", backdrop: "grid" } });
assert.ok(paperHtml.includes("aspect-ratio:9/16"));
assert.ok(paperHtml.includes("darkText") || paperHtml.includes("#1e1b18"));

console.log("SPROUT_ENGINE_TESTS_OK");
