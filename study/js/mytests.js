// Student screens for static tests: the list, taking a timed test with autosave, and viewing released results.
import { S, esc, api, toast, confirmBox, route, go, $, $$ } from "./core.js";
import { view } from "./shell.js";
import { QTYPES } from "./qlib.js";
import { studyCue } from "./study-audio.js";

export function register() { route(/^\/mytests$/, list); route(/^\/mytests\/run\/([\w-]+)$/, (m) => run(m[1])); route(/^\/mytests\/result\/([\w-]+)$/, (m) => result(m[1])); }
let cleanup = null; const stop = () => { if (cleanup) { cleanup(); cleanup = null; } };
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const when = (iso) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
const CH = ["mcq", "ar"];

async function list() {
  stop(); view('<p class="mut">Loading…</p>');
  const r = await api("test_list"), off = Date.parse(r.server_now) - Date.now(), now = Date.now() + off;
  view(`<h1>Tests</h1>${r.tests.length ? r.tests.map((t) => {
    const open = now >= Date.parse(t.opens_at) && now <= Date.parse(t.closes_at), upcoming = now < Date.parse(t.opens_at), cur = t.attempts.find((a) => a.status === "in_progress" && Date.parse(a.deadline_at) > now), used = t.attempts.length >= t.attempts_allowed;
    return `<div class="card"><div class="row"><div class="grow"><h3>${esc(t.title)}</h3><span class="mut small">${t.minutes} minutes · ${t.total_marks} marks</span><br><span class="small">${upcoming ? "Opens " + when(t.opens_at) : "Open until " + when(t.closes_at)}</span></div>
     ${open && cur ? `<a class="btn pri" href="#/mytests/run/${t.assignment_id}">Resume</a>` : open && !used ? `<a class="btn pri" href="#/mytests/run/${t.assignment_id}">Start</a>` : upcoming ? '<span class="pill w">Not open yet</span>' : !t.attempts.length ? '<span class="pill b">Closed, not attempted</span>' : ""}</div>
     ${t.attempts.filter((a) => a.status !== "in_progress" || Date.parse(a.deadline_at) <= now).map((a) => `<div class="row" style="padding-top:6px;border-top:1px solid var(--line);margin-top:8px"><span class="grow small">${a.released ? "Result" : "Submitted. Your teacher has not released the marks yet."}</span>${a.released ? `<span class="pill ${a.total && (100 * a.score) / a.total >= 60 ? "" : "w"}">${a.score} / ${a.total}</span><a class="btn" href="#/mytests/result/${a.id}">View</a>` : ""}</div>`).join("")}</div>`; }).join("") : '<div class="card empty">Your teacher has not given you a test yet.</div>'}`);
}

async function run(asgId) {
  stop(); const list0 = await api("test_list"), t = list0.tests.find((x) => x.assignment_id === asgId); if (!t) throw new Error("This test is not available to you.");
  const started = t.attempts.some((a) => a.status === "in_progress");
  if (!started) { const go_ = await new Promise((res) => { const v = view(`<p class="small"><a href="#/mytests">← Tests</a></p><h1>${esc(t.title)}</h1><div class="card"><p><b>${t.minutes} minutes · ${t.total_marks} marks</b></p><ul><li>The clock starts when you press Start and cannot be paused.</li><li>Your answers save automatically as you go.</li><li>Leaving this tab or window is recorded and your teacher can see it.</li><li>When time ends, your answers are submitted for you.</li></ul><button class="pri" id="gs" style="font-size:18px;padding:12px 28px">Start the test</button></div>`); $("#gs").onclick = () => res(true); }); if (!go_) return; }
  view('<p class="mut">Getting your test…</p>'); const r = await api("test_start", { assignment_id: asgId });
  const off = Date.parse(r.attempt.server_now) - Date.now(), end = Date.parse(r.attempt.deadline_at), at = r.attempt.id, qs = r.questions, ans = { ...r.saved }; let leaves = 0, lastPos = 1, pend = 0, over = false, submitting = false;
  const remain = () => Math.max(0, Math.round((end - (Date.now() + off)) / 1000)), fmt = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  const answered = () => qs.filter((q) => ans[q.position] != null && String(ans[q.position]).trim() !== "").length;
  let sec = ""; const body = qs.map((q, i) => { const h = q.section && q.section !== sec ? `<h2>Section ${esc(q.section)}</h2>` : ""; sec = q.section || sec; const val = ans[q.position] == null ? "" : String(ans[q.position]);
    return h + `<div class="card" id="q${q.position}"><div class="row"><b class="grow">Question ${i + 1}</b><span class="pill">${QTYPES[q.qtype]}</span><span class="pill">${plural(q.marks, "mark")}</span></div>${q.passage ? `<div class="card" style="background:var(--bg)">${esc(q.passage)}</div>` : ""}<p style="font-size:18px">${esc(q.q)}</p>
     ${CH.includes(q.qtype) ? q.options.map((o, k) => `<button class="opt ${val === String(k) ? "g" : ""}" data-p="${q.position}" data-i="${k}"><b>${"ABCD"[k]}.</b> ${esc(o)}</button>`).join("") : q.qtype === "num" ? `<input class="ai" data-p="${q.position}" inputmode="decimal" autocomplete="off" value="${esc(val)}" style="max-width:240px" aria-label="Answer to question ${i + 1}">${q.unit ? " " + esc(q.unit) : ""}` : `<textarea class="ai" data-p="${q.position}" aria-label="Answer to question ${i + 1}" style="min-height:${q.qtype === "la" ? 220 : 140}px">${esc(val)}</textarea>`}</div>`; }).join("");
  const v = view(`<div data-quiet-study style="position:sticky;top:0;z-index:6;background:var(--bg);padding:8px 0;border-bottom:1px solid var(--line)"><div class="row"><b class="grow">${esc(r.test.title)}</b><span id="sv" class="mut small" role="status">Saved</span><b id="tm" style="font-size:22px">${fmt(remain())}</b><button class="pri" id="sb">Submit</button></div>
   <div class="small mut"><span id="pg">${answered()}</span> of ${qs.length} answered</div><div id="pal" class="row" style="gap:4px;margin-top:4px">${qs.map((q, i) => `<a href="#q${q.position}" data-pal="${q.position}" class="pill ${ans[q.position] != null && String(ans[q.position]).trim() !== "" ? "" : "w"}" style="text-decoration:none">${i + 1}</a>`).join("")}</div><div id="lv" class="wn" hidden><b>You left this tab.</b> This is recorded for your teacher.</div></div>${body}<div class="row"><button class="pri" id="sb2" style="font-size:18px;padding:12px 28px">Submit test</button></div>`);
  const paint = () => { $("#pg").textContent = answered(); $$("[data-pal]").forEach((a) => a.classList.toggle("w", !(ans[a.dataset.pal] != null && String(ans[a.dataset.pal]).trim() !== ""))); };
  async function save(pos, val) { pend++; $("#sv").textContent = "Saving…"; lastPos = pos; try { await api("test_save", { attempt_id: at, position: pos, answer: val == null ? "" : String(val), leaves }); } catch (e) { if (/over|submitted/i.test(e.message)) over = true; else $("#sv").textContent = "Not saved. Check your internet."; } pend--; if (!pend && !over) $("#sv").textContent = "Saved"; }
  const timers = {};
  v.addEventListener("click", (e) => { const o = e.target.closest(".opt"); if (!o) return; const p = +o.dataset.p; ans[p] = o.dataset.i; $$(`.opt[data-p="${p}"]`).forEach((x) => x.classList.toggle("g", x === o)); paint(); save(p, o.dataset.i); });
  v.addEventListener("input", (e) => { const i = e.target.closest(".ai"); if (!i) return; const p = +i.dataset.p; ans[p] = i.value; paint(); $("#sv").textContent = "Saving…"; clearTimeout(timers[p]); timers[p] = setTimeout(() => save(p, i.value), 700); });
  async function submit(auto) {
    if (submitting) return; submitting = true; clearInterval(tick); Object.values(timers).forEach(clearTimeout);
    for (const q of qs) if (ans[q.position] != null && !over && Object.prototype.hasOwnProperty.call(timers, q.position)) await save(q.position, ans[q.position]); // push anything still waiting
    view(`<div class="card empty"><p>${auto ? "Time is up. " : ""}Submitting your test…</p></div>`);
    try { const x = await api("test_submit", { attempt_id: at }); stop(); studyCue("finish"); view(`<div class="card" style="text-align:center"><h1>${auto ? "Time is up" : "Submitted"} ✅</h1><p>${x.released ? `Your result: <b>${x.score} / ${x.total}</b>` : "Your answers are in. Your teacher will release the marks after checking them."}</p><a class="btn pri" href="#/mytests">Back to tests</a></div>`); }
    catch (err) { view(`<div class="err">${esc(err.message)}</div><a class="btn" href="#/mytests">Back to tests</a>`); }
  }
  const tick = setInterval(() => { const s = remain(); $("#tm").textContent = fmt(s); $("#tm").style.color = s <= 60 ? "var(--bad)" : ""; if (s <= 0) submit(true); }, 1000);
  $("#sb").onclick = $("#sb2").onclick = async () => { const left = qs.length - answered(); if (await confirmBox(left ? "You have " + plural(left, "unanswered question") + ". Submit anyway?" : "Submit your test now?", "Submit")) submit(false); };
  const vis = () => { if (document.hidden) { leaves++; $("#lv").hidden = false; } else save(lastPos, ans[lastPos]); }, warn = (e) => { if (!submitting) { e.preventDefault(); e.returnValue = ""; } };
  document.addEventListener("visibilitychange", vis); addEventListener("beforeunload", warn);
  cleanup = () => { clearInterval(tick); document.removeEventListener("visibilitychange", vis); removeEventListener("beforeunload", warn); };
}

async function result(attId) {
  stop(); view('<p class="mut">Loading…</p>'); const r = await api("test_view", { attempt_id: attId }), pct = r.total ? Math.round((100 * r.score) / r.total) : 0;
  view(`<p class="small"><a href="#/mytests">← Tests</a></p><h1>Your result</h1><div class="card" style="text-align:center"><div style="font-size:44px;font-weight:700">${r.score} / ${r.total}</div><div class="mut">${pct}% · ${pct >= 80 ? "Secure" : pct >= 60 ? "Developing" : "Needs more practice"}</div></div>${r.answers_visible ? "" : '<div class="wn">Correct answers will be shown later, as your teacher has set.</div>'}
  ${r.answers.map((x) => { const q = x.question, ch = CH.includes(q.qtype), mine = ch ? (q.options || [])[+x.your_answer] : x.your_answer, f = x.feedback || {};
    return `<div class="card"><div class="row"><b class="grow">${x.position}. ${esc(q.q)}</b><span class="pill ${x.marks >= x.max ? "" : x.marks > 0 ? "w" : "b"}">${x.marks} / ${x.max}</span></div><p class="small"><b>You:</b> ${esc(mine == null || mine === "" ? "(no answer)" : mine)}</p>
     ${x.reveal ? `<p class="small"><b>${ch ? "Correct" : "Model answer"}:</b> ${esc(ch ? (q.options || [])[+x.reveal.answer] : q.qtype === "num" ? x.reveal.answer + " " + (x.reveal.unit || "") : x.reveal.model)}</p>${x.reveal.explain ? `<p class="small mut">${esc(x.reveal.explain)}</p>` : ""}` : ""}${f.missing ? `<p class="small"><b>Missing:</b> ${esc(f.missing)}</p>` : ""}${f.tip ? `<p class="small"><b>Tip:</b> ${esc(f.tip)}</p>` : ""}</div>`; }).join("")}`);
}
