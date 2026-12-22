// Real Headless Chrome CDP verification of every Phase C screen (desktop 1280x800 & phone 360x740).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const SITE_DIR = path.resolve("site");
const OUT_DIR = process.env.SHOT_DIR || path.resolve("site/tests/screenshots");
fs.mkdirSync(OUT_DIR, { recursive: true });
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const srv = http.createServer((req, res) => {
  let clean = (req.url || "/").split("?")[0];
  if (clean === "/") clean = "/index.html";
  const fp = path.resolve(SITE_DIR, clean.replace(/^\/+/, ""));
  if (!fp.startsWith(SITE_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    res.writeHead(404); return res.end("Not found");
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(fp).toLowerCase()] || "application/octet-stream" });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const port = srv.address().port;
const dbg = 19450 + Math.floor(Math.random() * 400);
const udir = fs.mkdtempSync(path.join(process.env.TEMP || SITE_DIR, "aimers-phasec-"));
const chrome = spawn(CHROME, [
  "--headless=new", "--disable-gpu",
  `--remote-debugging-port=${dbg}`,
  `--user-data-dir=${udir}`,
  "about:blank",
], { stdio: "ignore" });

try {
  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const p = (await (await fetch(`http://127.0.0.1:${dbg}/json`)).json()).find((t) => t.type === "page");
      if (p) { wsUrl = p.webSocketDebuggerUrl; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 120));
  }
  assert.ok(wsUrl, "Chrome CDP endpoint did not appear");
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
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
      errs.push(m);
    } else if (m.method === "Network.requestWillBeSent") {
      const u = m.params?.request?.url || "";
      if (/^https?:\/\//.test(u) && !u.startsWith(`http://127.0.0.1:${port}`)) externalRequests.push(u);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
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
    const s = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT_DIR, name), Buffer.from(s.data, "base64"));
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");

  // 1. Desktop Path + Sound Defaults OFF + Zero External Requests
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/index.html#/path` });
  await wait(350);
  const pathCheck = await ev(`({
    h1: document.querySelector('h1')?.textContent,
    nodes: document.querySelectorAll('.path-node-card').length,
    sfxPressed: document.querySelector('#btnSfx').getAttribute('aria-pressed'),
    musicPressed: document.querySelector('#btnMusic').getAttribute('aria-pressed'),
  })`);
  assert.equal(pathCheck.nodes, 4);
  assert.equal(pathCheck.sfxPressed, "false");
  assert.equal(pathCheck.musicPressed, "false");
  await shot("01_path_desktop.png");

  // 2. Mobile 360x740 Odia Path Check (zero horizontal overflow & Odia banner visible)
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 740, deviceScaleFactor: 2, mobile: true });
  await ev(`document.querySelector('#btnLang').click()`);
  await wait(250);
  const odiaCheck = await ev(`({
    langAttr: document.querySelector('#main').getAttribute('lang'),
    hasOdiaBanner: document.querySelector('#main').textContent.includes('needs human Odia review'),
    hasOdiaText: /[\u0B00-\u0B7F]/.test(document.querySelector('#main').textContent),
    overflowPx: document.documentElement.scrollWidth - window.innerWidth,
  })`);
  assert.equal(odiaCheck.langAttr, "or");
  assert.equal(odiaCheck.hasOdiaBanner, true);
  assert.equal(odiaCheck.hasOdiaText, true);
  assert.ok(odiaCheck.overflowPx <= 0, `Mobile Odia overflow: ${odiaCheck.overflowPx}px`);
  await shot("02_path_odia_mobile_360.png");

  // Switch back to EN & play through MATH-10-CH04-N01 (phase -> item -> miss -> remedial -> recovery -> correct -> complete!)
  await ev(`document.querySelector('#btnLang').click()`);
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`location.hash = '#/lesson/MATH-10-CH04/MATH-10-CH04-N01'`);
  await wait(250);
  for (let i = 0; i < 4; i++) {
    await ev(`document.querySelector('#btnNext').click()`);
    await wait(80);
  }
  // Intentionally miss item 1 with option b (misconception M0) -> verify remedial + hint 1
  await ev(`document.querySelector('[data-oid="b"]').click()`);
  await wait(50);
  await ev(`document.querySelector('#btnCheck').click()`);
  await wait(120);
  const remCheck = await ev(`({
    hasRemedial: document.querySelector('#main').textContent.includes('Worked example:'),
    hasHint1: document.querySelector('#main').textContent.includes('Hint 1:'),
  })`);
  assert.equal(remCheck.hasRemedial, true);
  assert.equal(remCheck.hasHint1, true);
  await shot("03_lesson_remedial_desktop.png");

  // Open Tutor & test PII refusal + extra checked question
  await ev(`document.querySelector('#btnToggleTutor').click()`);
  await wait(80);
  await ev(`document.querySelector('#tutorInp').value = 'my phone number is 9876543210'; document.querySelector('#btnTutorSend').click();`);
  await wait(120);
  const piiBlocked = await ev(`document.querySelector('#tutorLog').textContent.includes('cannot collect or store personal details')`);
  assert.equal(piiBlocked, true);

  // Answer item 1 right -> item 2 -> item 3 -> Node Complete celebration
  await ev(`document.querySelector('[data-oid="a"]').click()`);
  await wait(50);
  await ev(`document.querySelector('#btnCheck').click()`);
  await wait(80);
  await ev(`document.querySelector('#btnNext').click()`);
  await wait(80);
  await ev(`document.querySelector('#numInput').value = '2'; document.querySelector('#btnCheck').click();`);
  await wait(80);
  await ev(`document.querySelector('#btnNext').click()`);
  await wait(80);
  await ev(`document.querySelector('[data-oid="a"]').click()`);
  await wait(50);
  await ev(`document.querySelector('#btnCheck').click()`);
  await wait(80);
  await ev(`document.querySelector('#btnNext').click()`);
  await wait(150);
  const doneCheck = await ev(`({
    complete: document.querySelector('#main').textContent.includes('Node Complete!'),
    xpHud: document.querySelector('#hudXp').textContent,
  })`);
  assert.equal(doneCheck.complete, true);
  assert.ok(!doneCheck.xpHud.includes("0 XP"), `Expected XP awarded, got ${doneCheck.xpHud}`);
  await shot("04_node_complete_desktop.png");

  // 3. Practice tab on mobile 360px
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 740, deviceScaleFactor: 2, mobile: true });
  await ev(`location.hash = '#/practice'`);
  await wait(250);
  const pracCheck = await ev(`({
    overflowPx: document.documentElement.scrollWidth - window.innerWidth,
    hasProvenance: document.querySelector('#main').textContent.includes('original, CBSE/BSE style'),
  })`);
  assert.ok(pracCheck.overflowPx <= 0, `Practice mobile overflow: ${pracCheck.overflowPx}px`);
  assert.equal(pracCheck.hasProvenance, true);
  await shot("05_practice_mobile_360.png");

  // 4. Teacher Dashboard + Studio + Review Inbox (Odia publish gate locked!)
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`document.querySelector('#btnRole').click()`);
  await wait(250);
  await ev(`document.querySelector('[data-remedial]').click()`);
  await wait(100);
  const dashCheck = await ev(`({
    hasNamedStudent: document.querySelector('#main').textContent.includes('Aarav Dash'),
    strippedNames: document.querySelector('#jobPayloadPreview').textContent.includes('"containsStudentNames": false'),
  })`);
  assert.equal(dashCheck.hasNamedStudent, true);
  assert.equal(dashCheck.strippedNames, true);
  await shot("06_teacher_dashboard_desktop.png");

  await ev(`location.hash = '#/teacher/studio'`);
  await wait(200);
  await shot("07_teacher_studio_desktop.png");

  await ev(`location.hash = '#/teacher/inbox'`);
  await wait(200);
  const inboxCheck = await ev(`({
    odiaDisabledInitially: document.querySelector('[data-approve="REV-102"]').disabled,
    enEnabled: !document.querySelector('[data-approve="REV-101"]').disabled,
  })`);
  assert.equal(inboxCheck.odiaDisabledInitially, true);
  assert.equal(inboxCheck.enEnabled, true);
  await shot("08_teacher_inbox_desktop.png");

  assert.equal(externalRequests.length, 0, `External network requests detected: ${JSON.stringify(externalRequests)}`);
  assert.equal(errs.length, 0, `Uncaught JS errors: ${JSON.stringify(errs)}`);

  console.log(JSON.stringify({
    status: "PASSED",
    pathCheck,
    odiaCheck,
    remCheck,
    piiBlocked,
    doneCheck,
    pracCheck,
    dashCheck,
    inboxCheck,
    externalRequestsCount: externalRequests.length,
    runtimeErrors: errs.length,
  }, null, 2));
} finally {
  chrome.kill();
  srv.close();
  try { fs.rmSync(udir, { recursive: true, force: true }); } catch {}
}
