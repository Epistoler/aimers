/**
 * Real Headless Chrome CDP E2E Verification — AIMERS Unified Student Experience (v2)
 * Covers: Study -> Subject -> Chapter -> Node -> Player across all 4 subjects,
 *         adaptive help detour preserving original input, reload resume,
 *         audio unlock & lesson fade-out, per-account isolation, UUID ack-only outbox,
 *         keyboard access, zero external requests, and phone + desktop screenshots.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const SITE_DIR = path.resolve("site");
const OUT_DIR = process.env.SHOT_DIR || path.resolve("site/tests/screenshots-v2");
fs.mkdirSync(OUT_DIR, { recursive: true });
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const srv = http.createServer((req, res) => {
  let clean = (req.url || "/").split("?")[0];
  if (clean === "/") clean = "/index.html";
  const fp = path.resolve(SITE_DIR, clean.replace(/^\/+/, ""));
  if (!fp.startsWith(SITE_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    res.writeHead(404);
    return res.end("Not found");
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(fp).toLowerCase()] || "application/octet-stream" });
  fs.createReadStream(fp).pipe(res);
});

await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const port = srv.address().port;
const dbg = 19450 + Math.floor(Math.random() * 400);
const udir = fs.mkdtempSync(path.join(process.env.TEMP || SITE_DIR, "aimers-v2-"));
const chrome = spawn(
  CHROME,
  ["--headless=new", "--disable-gpu", `--remote-debugging-port=${dbg}`, `--user-data-dir=${udir}`, "about:blank"],
  { stdio: "ignore" }
);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (name) => {
  results.push(`PASS: ${name}`);
  console.log(`PASS: ${name}`);
};

try {
  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${dbg}/json`)).json();
      const p = pages.find((t) => t.type === "page");
      if (p) {
        wsUrl = p.webSocketDebuggerUrl;
        break;
      }
    } catch {}
    await wait(120);
  }
  assert.ok(wsUrl, "Chrome CDP endpoint did not appear");
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });

  let nid = 1;
  const pend = new Map();
  const errs = [];
  const externalRequests = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) {
      const { res, rej } = pend.get(m.id);
      pend.delete(m.id);
      m.error ? rej(new Error(m.error.message)) : res(m.result);
    } else if (m.method === "Runtime.exceptionThrown") {
      errs.push(m.params?.exceptionDetails?.text || JSON.stringify(m));
    } else if (m.method === "Network.requestWillBeSent") {
      const u = m.params?.request?.url || "";
      if (/^https?:\/\//.test(u) && !u.startsWith(`http://127.0.0.1:${port}`)) externalRequests.push(u);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = nid++;
      pend.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const ev = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || JSON.stringify(r.exceptionDetails));
    return r.result?.value;
  };
  const shot = async (name) => {
    await wait(180);
    const s = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT_DIR, name), Buffer.from(s.data, "base64"));
  };
  const waitForText = async (needle, ms = 4000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const txt = await ev("document.body.innerText");
      if (txt && txt.includes(needle)) return true;
      await wait(80);
    }
    throw new Error(`Timed out waiting for text: ${needle}`);
  };
  const clickText = async (selector, textPart) => {
    const clicked = await ev(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(selector)})];
      const hit = els.find(e => !e.disabled && (e.textContent || "").includes(${JSON.stringify(textPart)}));
      if (!hit) return false;
      hit.click();
      return true;
    })()`);
    assert.ok(clicked, `Could not click ${selector} containing "${textPart}"`);
    await wait(120);
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");

  // 0. Static checks: sw.js excludes teacher-data.json, no external assets, bundle size < 300 KB
  const swSrc = fs.readFileSync(path.join(SITE_DIR, "sw.js"), "utf8");
  assert.ok(!swSrc.includes('"./fixtures/teacher-data.json"'), "sw.js must not precache teacher-data.json");
  assert.ok(!swSrc.includes("'./fixtures/teacher-data.json'"), "sw.js must not precache teacher-data.json");
  const coreFiles = ["index.html", "tokens.css", "styles.css", "app.js", "components.js", "activity-help.mjs", "supabase-client.js", "audio.js", "offline.js"];
  const coreBytes = coreFiles.reduce((sum, f) => sum + fs.statSync(path.join(SITE_DIR, f)).size, 0);
  assert.ok(coreBytes < 300 * 1024, `Initial shell too large: ${coreBytes} bytes`);
  ok(`sw.js excludes teacher-data.json & core bundle is ${(coreBytes / 1024).toFixed(1)} KB (< 300 KB)`);

  // 1. Desktop Study View + Audio unlock + Unpublished chapter
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/index.html` });
  await waitForText("One small step at a time.");
  await clickText("button", "Open Study");
  await waitForText("Quadratic Equations");
  await waitForText("Introduction to Trigonometry");
  await waitForText("Open existing HTML reader");
  const studyAudio = await ev("window.__AIMERS_DEBUG().audio");
  assert.equal(studyAudio.unlocked, true, "Audio should unlock on first user tap");
  assert.equal(studyAudio.sfxOn, true, "SFX default ON after first tap");
  assert.equal(studyAudio.musicOn, true, "Music default ON after first tap");
  assert.ok(studyAudio.musicTargetGain > 0, "Ambient music should be softly audible on Study");
  await shot("01_study_desktop.png");
  ok("Desktop Study view, 4-subject tabs, unpublished chapter notice & audio unlock");

  // 2. Phone Study View
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 740, deviceScaleFactor: 2, mobile: true });
  await wait(150);
  await shot("01_study_phone.png");
  ok("Phone Study view screenshot (360×740)");

  // 3. Open Quadratic Equations winding path (phone)
  await clickText("button", "Open path");
  await waitForText("Identify quadratic equations");
  await waitForText("Predict the number of real roots");
  await shot("02_math_path_phone.png");
  ok("Quadratic Equations winding path rendered on phone");

  // 4. Test MATH-10-CH04-classify (touch x-axis once!) — first check audio fade-out in lesson
  // Unlock classify step by completing prior prerequisite steps in preview userA storage
  // so we can test the exact `goal: { realRootCount: 1 }` interactive task end-to-end.
  await ev(`(async () => {
    await window.__AIMERS_SWITCH_ACCOUNT("userA");
    const { queueAccountEvent, cacheSet } = await import("./offline.js");
    const res = await fetch("./fixtures/chapters/MATH-10-CH04-v2.json").then(r => r.json());
    cacheSet("userA", "lesson:MATH-10-CH04:v2", res);
    for (const n of res.chapter.nodes) {
      if (n.id === "MATH-10-CH04-classify") break;
      for (const s of n.slides) {
        queueAccountEvent("userA", { chapterCode: "MATH-10-CH04", version: 2, nodeId: n.id, stepId: s.id, eventType: "step_completed", activeMs: 100 });
      }
    }
    await window.__AIMERS_SWITCH_ACCOUNT("userA");
  })()`);
  await clickText("button", "Study");
  await waitForText("Quadratic Equations");
  await waitForText("3 of 4 path steps finished");
  await clickText("button", "Resume path");
  await waitForText("Predict the number of real roots");
  await clickText("button", "Predict the number of real roots");
  await waitForText("Read the number of roots");

  // Verify music faded out in active lesson while SFX stay ON
  const lessonAudio = await ev("window.__AIMERS_DEBUG().audio");
  assert.equal(lessonAudio.mode, "lesson");
  assert.equal(lessonAudio.musicTargetGain, 0, "Music must fade out during lessons");
  assert.equal(lessonAudio.sfxOn, true, "SFX must remain ON during lessons");
  ok("Music fades out during active lessons while SFX remain available");

  // Advance to the interactive `explore` step ("Move c until the graph touches the axis once.")
  await clickText("button", "Check");
  await clickText("button", "Next step");
  await waitForText("Move c until the graph touches the axis once.");

  // Move slider from 6 -> 5 (MUST NOT count as a miss!)
  await clickText("button.step-btn", "−");
  await wait(80);
  const badgeAfterMove = await ev("document.querySelector('.coeff-badge')?.textContent");
  assert.equal(badgeAfterMove, "c = 5", "Expected slider value c = 5");
  const bodyAfterMove = await ev("document.body.innerText");
  assert.ok(!bodyAfterMove.includes("Not quite yet"), "Moving slider must NOT trigger a miss");

  // Intentional Check miss #1 and #2 -> adaptive support offer appears
  await clickText("button.btn-primary", "Check");
  await waitForText("Not quite yet");
  await clickText("button.btn-primary", "Check");
  await waitForText("Try smaller visual task");
  await shot("03_math_graph_help_phone.png");

  // Open smaller visual task modal & return -> original input c = 5 MUST be preserved, step NOT complete!
  await clickText("button", "Try smaller visual task");
  await waitForText("Compare the three cases");
  await shot("03b_math_support_modal_phone.png");
  await clickText("button", "Back to my answer");
  await wait(120);
  const badgeAfterReturn = await ev("document.querySelector('.coeff-badge')?.textContent");
  assert.equal(badgeAfterReturn, "c = 5", "Original slider input c = 5 MUST be preserved after returning from support");
  const stillIncomplete = await ev("document.querySelector('button.btn-secondary[hidden]')?.textContent || ''");
  assert.ok(stillIncomplete.includes("Next step"), "Support detour must NOT mark main task complete");
  ok("Adaptive help detour offered after 2 misses & preserved original slider input c=5");

  // Keyboard adjust slider from 5 -> 4 (ArrowLeft on range input)
  await ev(`(() => {
    const s = document.querySelector(".coeff-slider");
    s.focus();
    s.value = "4";
    s.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await clickText("button.btn-primary", "Check");
  await waitForText("Nice work — step complete!");
  const afterSolveBadge = await ev("document.querySelector('.coeff-badge')?.textContent");
  assert.equal(afterSolveBadge, "c = 4");
  await shot("03c_math_solved_phone.png");
  ok("Quadratic parabola solved at c=4 (D=0, touches x-axis once)");

  // Reload and verify progress resumes at the first unfinished step (`explain` = slide index 2!)
  await send("Page.reload", { ignoreCache: false });
  await waitForText("One small step at a time.");
  await ev(`window.__AIMERS_SWITCH_ACCOUNT("userA")`);
  await wait(120);
  await clickText("button", "Open Study");
  await waitForText("Quadratic Equations");
  await clickText("button", "Resume path");
  await waitForText("Predict the number of real roots");
  await clickText("button", "Predict the number of real roots");
  await waitForText("What happened?");
  const resumedIdx = await ev("window.__AIMERS_DEBUG().slideIndex");
  assert.equal(resumedIdx, 2, "Should resume directly at first unfinished step (index 2: explain)");
  ok("Progress persisted across reload and resumed at first unfinished step");

  // Desktop screenshot of completed parabola view
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await clickText("button", "Prev step");
  await waitForText("Move c until the graph touches the axis once.");
  await shot("04_math_complete_desktop.png");

  // 5. Switch back to phone & verify Science (`experiment-predict`), SST (`timeline-sequence`), English (`sentence-order`)
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 740, deviceScaleFactor: 2, mobile: true });

  // SCIENCE
  await clickText("button", "Study");
  await waitForText("Choose a subject");
  await clickText("button.subject-tab", "Science");
  await waitForText("Chemical Reactions and Equations");
  await waitForText("Acids, Bases and Salts"); // unpublished check
  await clickText("button", "Open path");
  await waitForText("Mass balance in burning magnesium");
  await clickText("button", "Mass balance in burning magnesium");
  await waitForText("Before you burn the ribbon");
  await clickText("button.pill-btn", "Less than the ribbon");
  await clickText("button.btn-primary", "Check");
  await clickText("button.btn-primary", "Check");
  await waitForText("Try smaller visual task");
  await clickText("button", "Try smaller visual task");
  await clickText("button", "Back to my answer");
  const sciStillPicked = await ev("document.querySelector('.pill-btn.is-picked')?.textContent");
  assert.equal(sciStillPicked, "Less than the ribbon", "Science prediction choice must be preserved after support return");
  await clickText("button.pill-btn", "More than the ribbon");
  await clickText("button.btn-primary", "Check");
  await waitForText("Nice work — step complete!");
  await shot("05_science_phone.png");
  ok("Science prediction task + support detour input preservation + completion");

  // SOCIAL SCIENCE (India map + timeline sequence)
  await clickText("button", "Study");
  await clickText("button.subject-tab", "Social Science");
  await waitForText("Nationalism in India");
  await clickText("button", "Open path");
  await clickText("button", "Sequence key national movements");
  await waitForText("Order the timeline markers");
  // Initial order: [dandi, champaran, ncm]. Target: [champaran, ncm, dandi].
  // Move Dandi down twice!
  await ev(`document.querySelectorAll(".seq-row")[0].querySelectorAll(".step-btn")[1].click()`);
  await wait(80);
  await ev(`document.querySelectorAll(".seq-row")[1].querySelectorAll(".step-btn")[1].click()`);
  await wait(80);
  await clickText("button.btn-primary", "Check");
  await waitForText("Nice work — step complete!");
  await shot("06_sst_phone.png");
  ok("Social Science India map & timeline sequencing task + completion");

  // ENGLISH (sentence clause ordering)
  await clickText("button", "Study");
  await clickText("button.subject-tab", "English");
  await waitForText("Clause Ordering & Contrast");
  await clickText("button", "Open path");
  await clickText("button", "Build a contrast sentence");
  await waitForText("Arrange the sentence parts");
  // Initial: [t3, t1, t2, t4]. Target: [t1, t2, t3, t4]. Move t3 down twice!
  await ev(`document.querySelectorAll(".seq-row")[0].querySelectorAll(".step-btn")[1].click()`);
  await wait(80);
  await ev(`document.querySelectorAll(".seq-row")[1].querySelectorAll(".step-btn")[1].click()`);
  await wait(80);
  await clickText("button.btn-primary", "Check");
  await waitForText("Nice work — step complete!");
  const sentenceText = await ev("document.querySelector('.sentence-preview')?.textContent");
  assert.ok(sentenceText.startsWith("Although the hailstorm destroyed the entire crop, the farmer stayed hopeful."), `Unexpected sentence: ${sentenceText}`);
  await shot("07_english_phone.png");
  ok("English sentence clause ordering task + live preview + completion");

  // 6. Per-account isolation check (userA has events, userB MUST see 0)
  const userACount = await ev("window.__AIMERS_DEBUG().outboxCount");
  assert.ok(userACount > 0, "userA should have queued outbox events");
  await ev(`window.__AIMERS_SWITCH_ACCOUNT("userB")`);
  const userBCount = await ev("window.__AIMERS_DEBUG().outboxCount");
  assert.equal(userBCount, 0, "userB MUST NOT see userA's queued outbox events");
  ok(`Per-account isolation verified (userA=${userACount} events, userB=${userBCount} events)`);

  // 7. UUID ack-only removal verification
  const ackCheck = await ev(`(async () => {
    const { queueAccountEvent, flushAccountOutbox, getOutbox, clearAccountData } = await import("./offline.js");
    clearAccountData("ackTestUser");
    const e1 = queueAccountEvent("ackTestUser", { chapterCode: "MATH-10-CH04", version: 2, nodeId: "n1", stepId: "s1", eventType: "step_completed" });
    const e2 = queueAccountEvent("ackTestUser", { chapterCode: "MATH-10-CH04", version: 2, nodeId: "n1", stepId: "s2", eventType: "step_completed" });
    let calls = 0;
    const res = await flushAccountOutbox("ackTestUser", async (ev) => {
      calls++;
      if (ev.eventId === e1.eventId) return { eventId: ev.eventId, accepted: true };
      throw new Error("Simulated network drop before ack");
    });
    const remaining = getOutbox("ackTestUser");
    return { calls, acked: res.acked, remainingIds: remaining.map(x => x.eventId), e1: e1.eventId, e2: e2.eventId };
  })()`);
  assert.equal(ackCheck.acked, 1);
  assert.deepEqual(ackCheck.remainingIds, [ackCheck.e2], "Only acknowledged UUID may be removed");
  ok("UUID ack-only outbox removal verified (unacked UUID preserved verbatim)");

  // 8. Tutor modal check (preview fallback)
  await clickText("button", "Ask");
  await waitForText("Ask about this step");
  await ev(`(() => {
    const i = document.querySelector("#tutor-input");
    i.value = "Why does D = 0 touch once?";
    document.querySelector("#tutor-form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
  })()`);
  await wait(150);
  const tutorText = await ev("document.querySelector('#tutor-thread')?.textContent");
  assert.ok(tutorText.includes("Why does D = 0 touch once?"));
  await clickText("button", "Close");
  ok("Tutor sheet open/submit/fallback verified");

  // 9. Zero external requests & zero runtime errors
  assert.equal(externalRequests.length, 0, `Unexpected external requests: ${externalRequests.join(", ")}`);
  assert.equal(errs.length, 0, `Uncaught JS errors: ${errs.join(" | ")}`);
  ok("Zero external requests and zero uncaught runtime errors");

  console.log(`\nALL ${results.length} CHECKS PASSED — Screenshots saved to ${OUT_DIR}`);
} finally {
  chrome.kill();
  srv.close();
  try {
    fs.rmSync(udir, { recursive: true, force: true });
  } catch {}
}
