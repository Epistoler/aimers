// Student screens: build a practice or test from any chapters, answer the questions, and review the result.
// The server marks every answer (rules for choice and number, AI for written answers) and saves it.
import { S, esc, need, api, toast, askBox, confirmBox, route, go, query, $, $$ } from "./core.js";
import { view } from "./shell.js";
import { QTYPES } from "./qlib.js";

export function register() { route(/^\/practice$/, builder); route(/^\/practice\/run$/, runner); }
const KEY = "aimers_run", LAST = "aimers_last";
let R = null; // the session being answered: { sid, mode, qs, i, done:{id:true}, settings }
const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(R)); } catch (e) { /* private mode */ } };
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const CH = ["mcq", "ar"];
const lvCls = (p) => (p >= 80 ? "s" : p >= 60 ? "d" : "r");

// ---------- builder ----------
async function builder() {
  view('<p class="mut">Loading…</p>');
  const subs = need(await S.sb.from("subjects").select("*").order("position")), chs = need(await S.sb.from("chapters").select("*").order("number")), cons = need(await S.sb.from("concepts").select("*").order("position")),
    bank = need(await S.sb.from("bank").select("id,chapter_id,concept_id,qtype").eq("status", "approved")), lv = need(await S.sb.from("v_concept_level").select("*").eq("user_id", S.user.id)),
    sess = need(await S.sb.from("sessions").select("*").eq("user_id", S.user.id).order("started_at", { ascending: false }).limit(5));
  let last = {}; try { last = JSON.parse(localStorage.getItem(LAST) || "{}"); } catch (e) { /* none */ }
  const itemId = query().get("item"), item = itemId ? need(await S.sb.from("calendar_items").select("*").eq("id", itemId).maybeSingle()) : null, ic = (item && item.config) || {};
  const qc = query().get("c"), pre = qc ? cons.find((c) => c.id === qc) : null, f = { ch: new Set(pre ? [pre.chapter_id] : last.ch || []), con: new Set(pre ? [pre.id] : last.con || []), ty: new Set(last.ty || ["mcq", "num", "sa"]), n: last.n || 10, source: last.source || "mixed", mode: last.mode || "practice" };
  if (item) { f.ch = new Set(ic.chapter_ids || []); f.con = new Set(ic.concept_ids || []); f.ty = new Set(ic.qtypes || ["mcq", "num", "sa"]); f.n = ic.n || 10; f.mode = ic.mode || "practice"; f.source = ic.source || "mixed"; }
  const count = (cid) => bank.filter((b) => b.chapter_id === cid).length, weak = lv.filter((l) => l.level !== "Secure" && l.level !== "No data").sort((a, b) => a.pct - b.pct)[0];
  const initialSubject = chs.find(c => f.ch.has(c.id))?.subject_id || "";
  const v = view(`<section class="study-focus"><a class="study-back" href="#/exams">← Exam prep</a><h1>Practice</h1>
  ${item ? `<p class="mut">Assigned by your teacher · ${esc(item.title)}</p>` : ""}
  <div class="study-panel"><label for="practice-subject">Subject</label><select id="practice-subject"><option value="">Choose a subject</option>${subs.map(s => `<option value="${esc(s.id)}" ${s.id === initialSubject ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
    <div id="practice-chapters"></div>
    <details class="study-details"><summary>Practice options</summary><div id="cn"></div><h3>Question types</h3>${Object.keys(QTYPES).map(k => `<label class="ck"><input type="checkbox" class="fty" value="${k}" ${f.ty.has(k) ? "checked" : ""}>${QTYPES[k]}</label>`).join("")}
    <label for="fn">Number of questions</label><input id="fn" type="number" min="1" max="40" value="${f.n}">
    <h3>Question source</h3>${[["mixed", "Mix of both"], ["static", "Teacher’s questions"], ["ai", "AI-made questions"]].map(([k, t]) => `<label class="ck"><input type="radio" name="fsrc" value="${k}" ${f.source === k ? "checked" : ""}>${t}</label>`).join("")}
    <h3>Mode</h3>${[["practice", "Practice with feedback"], ["test", "Test with results at the end"]].map(([k, t]) => `<label class="ck"><input type="radio" name="fmode" value="${k}" ${f.mode === k ? "checked" : ""}>${t}</label>`).join("")}</details>
    <button class="pri" id="go" ${f.ch.size ? "" : "disabled"}>Start practice</button><div id="st" role="status"></div>
  </div>
  ${weak || sess.length ? `<details class="study-details"><summary>Recent practice and suggested topics</summary>
    ${weak ? `<button class="small" id="qs">Practise ${esc(cons.find(c => c.id === weak.concept_id)?.name || "a suggested topic")}</button>` : ""}
    ${sess.map(s => `<div class="row"><span class="grow">${new Date(s.started_at).toLocaleDateString("en-IN", {day:"numeric",month:"short"})} · ${plural(s.n_questions || 0,"question")}</span><span>${s.total ? `${s.score} / ${s.total}` : "Unfinished"}</span></div>`).join("")}
  </details>` : ""}</section>`);
  const drawCons = () => { const ids = [...f.ch], list = cons.filter((c) => ids.includes(c.chapter_id)); $("#cn").innerHTML = list.length ? `<h3 style="margin-top:14px">Topics (optional, leave all unticked for everything)</h3>${list.map((c) => `<label class="ck" style="display:inline-flex;margin-right:16px"><input type="checkbox" class="fco" value="${c.id}" ${f.con.has(c.id) ? "checked" : ""}>${esc(c.name)}</label>`).join("")}` : ""; };
  drawCons();
  function drawChapters() {
    const subject = $("#practice-subject").value;
    const chapters = chs.filter(c => c.subject_id === subject);
    $("#practice-chapters").innerHTML = chapters.length ? `<h3>Chapters</h3>${chapters.map(c => `<label class="ck"><input type="checkbox" class="fch" value="${esc(c.id)}" ${f.ch.has(c.id) ? "checked" : ""}>${esc(c.title)} <span class="mut small">${plural(count(c.id), "question")}</span></label>`).join("")}` : "";
  }
  drawChapters();
  v.onchange = (e) => { const t = e.target; if (t.id === "practice-subject") { f.ch.clear(); f.con.clear(); drawChapters(); drawCons(); } else if (t.classList.contains("fch")) { t.checked ? f.ch.add(t.value) : f.ch.delete(t.value); for (const id of [...f.con]) if (!cons.find((c) => c.id === id && f.ch.has(c.chapter_id))) f.con.delete(id); drawCons(); } else if (t.classList.contains("fco")) t.checked ? f.con.add(t.value) : f.con.delete(t.value); else if (t.classList.contains("fty")) t.checked ? f.ty.add(t.value) : f.ty.delete(t.value); $("#go").disabled = !f.ch.size; };
  async function start(o) {
    $("#go").disabled = true; $("#st").innerHTML = `<div class="okb">${o.source === "static" ? "Getting your questions…" : "Getting your questions. AI-made ones can take up to half a minute…"}</div>`;
    try { const r = await api("start_session", { mode: o.mode, chapter_ids: [...o.ch], concept_ids: [...o.con], qtypes: [...o.ty], n: o.n, source: o.source, calendar_item_id: item ? item.id : undefined }); try { localStorage.setItem(LAST, JSON.stringify({ ch: [...o.ch], con: [...o.con], ty: [...o.ty], n: o.n, source: o.source, mode: o.mode })); } catch (e) { /* ok */ } R = { sid: r.session_id, mode: r.mode, qs: r.questions, i: 0, done: {}, settings: { ...o, ch: [...o.ch], con: [...o.con], ty: [...o.ty] } }; keep(); go("/practice/run"); }
    catch (err) { $("#st").innerHTML = `<div class="err">${esc(err.message)}</div>`; $("#go").disabled = false; }
  }
  $("#go").onclick = () => { const n = Math.max(1, Math.min(40, +$("#fn").value || 10)); if (!f.ch.size) return toast("Choose at least one chapter.", "bad"); if (!f.ty.size) return toast("Choose at least one question type.", "bad"); start({ ch: f.ch, con: f.con, ty: f.ty, n, source: $("input[name=fsrc]:checked").value, mode: $("input[name=fmode]:checked").value }); };
  if ($("#qs")) $("#qs").onclick = () => { const c = cons.find((x) => x.id === weak.concept_id); if (!c) return; start({ ch: new Set([c.chapter_id]), con: new Set([c.id]), ty: new Set(["mcq", "num", "sa"]), n: 8, source: "mixed", mode: "practice" }); };
}

// ---------- runner ----------
function restore() { if (R) return true; try { R = JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) { R = null; } return !!R; }
async function runner() {
  if (!restore()) return go("/practice");
  while (R.i < R.qs.length && R.done[R.qs[R.i].id]) R.i++; // after a refresh, skip what was already answered
  keep(); if (R.i >= R.qs.length) return finish();
  const q = R.qs[R.i], n = R.qs.length, t0 = Date.now(), pm = R.mode === "practice"; let sel = null, answered = false;
  const v = view(`<div class="row"><span class="pill">${pm ? "Practice" : "Test"}</span><span class="grow mut small">Question ${R.i + 1} of ${n} · ${QTYPES[q.qtype]} · ${plural(q.marks, "mark")}</span><button id="fin" class="small">Finish now</button></div><div class="prog"><i style="width:${(R.i / n) * 100}%"></i></div>
   <div class="card">${q.passage ? `<div class="card" style="background:var(--bg)">${esc(q.passage)}</div>` : ""}<h2 style="margin-top:0">${esc(q.q)}</h2>
   ${CH.includes(q.qtype) ? (q.options || []).map((o, i) => `<button class="opt" data-i="${i}"><b>${"ABCD"[i]}.</b> ${esc(o)}</button>`).join("") : q.qtype === "num" ? `<label for="ans">Your answer${q.unit ? " (in " + esc(q.unit) + ")" : ""}</label><input id="ans" inputmode="decimal" autocomplete="off" style="max-width:240px">` : `<label for="ans">Write your answer</label><textarea id="ans" style="min-height:${q.qtype === "la" ? 220 : 140}px"></textarea>`}
   <div class="row"><button class="pri" id="sub" ${CH.includes(q.qtype) ? "disabled" : ""}>${pm ? "Check answer" : "Save answer"}</button><button id="bd">💬 Ask a doubt</button></div><div id="fb" role="status"></div><div id="dp"></div></div>
   <div class="row"><button class="pri" id="nx" hidden>${R.i === n - 1 ? "Finish" : "Next →"}</button></div>`);
  $$(".opt").forEach((b) => (b.onclick = () => { if (answered) return; sel = +b.dataset.i; $$(".opt").forEach((x) => x.classList.toggle("g", x === b)); $("#sub").disabled = false; }));
  $("#sub").onclick = async () => {
    const val = CH.includes(q.qtype) ? String(sel) : ($("#ans").value || "").trim(); if (val === "" || val === "null") return toast("Write or choose an answer first.", "bad");
    answered = true; $("#sub").disabled = true; $$(".opt").forEach((b) => (b.disabled = true)); if ($("#ans")) $("#ans").disabled = true; const ai = !CH.includes(q.qtype) && q.qtype !== "num"; $("#fb").innerHTML = `<div class="okb">${ai ? "Marking your answer…" : "Saving…"}</div>`;
    try {
      const r = await api("answer", { session_id: R.sid, question_id: q.id, answer: val, seconds: Math.round((Date.now() - t0) / 1000) }); R.done[q.id] = true; keep();
      $("#fb").innerHTML = pm && r.reveal ? feedback(q, r, val) : '<div class="okb">Answer saved. Your marks come at the end.</div>'; if (pm && r.reveal && CH.includes(q.qtype)) $$(".opt").forEach((b) => { const i = +b.dataset.i; b.classList.remove("g"); if (String(i) === String(r.reveal.answer)) b.classList.add("g"); else if (i === sel) b.classList.add("x"); });
      $("#nx").hidden = false; $("#nx").focus();
    } catch (err) { answered = false; $("#sub").disabled = false; $$(".opt").forEach((b) => (b.disabled = false)); if ($("#ans")) $("#ans").disabled = false; $("#fb").innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
  $("#nx").onclick = () => { R.i++; keep(); runner(); scrollTo(0, 0); };
  $("#fin").onclick = async () => { if (await confirmBox("Finish now? Questions you have not answered will not count.", "Finish")) { R.i = n; keep(); runner(); } };
  $("#bd").onclick = () => { $("#dp").innerHTML = `<div class="card" style="background:var(--bg)"><label for="dt">What is your doubt about this question?</label><textarea id="dt" style="min-height:70px"></textarea><button class="pri" id="ds">Ask</button><div id="da"></div></div>`; $("#dt").focus(); $("#ds").onclick = async () => { const text = $("#dt").value.trim(); if (text.length < 3) return toast("Write your doubt first.", "bad"); $("#ds").disabled = true; try { const r = await api("doubt", { question_id: q.id, text }); $("#da").innerHTML = `<p style="white-space:pre-wrap">${esc(r.text)}</p>`; } catch (err) { toast(err.message, "bad"); } $("#ds").disabled = false; }; };
  v.onclick = async (e) => { if (e.target.dataset.rp) { const why = await askBox("What is wrong with this question?", "Tell your teacher in a few words", { ok: "Send report" }); if (!why) return; try { need(await S.sb.from("question_reports").insert({ user_id: S.user.id, question_id: q.id, reason: why })); toast("Thanks. Your teacher will check it."); } catch (err) { toast(err.message, "bad"); } } };
}
function feedback(q, r, val) {
  const full = r.marks >= q.marks, fb = r.feedback || {}, rv = r.reveal;
  const head = `<div class="${full ? "okb" : r.marks > 0 ? "wn" : "err"}"><b>${full ? "Correct." : r.marks > 0 ? "Partly right." : "Not quite."}</b> ${r.marks} / ${q.marks} mark${q.marks === 1 ? "" : "s"}.`;
  if (CH.includes(q.qtype)) return head + ` ${esc(rv.explain || "")}</div>` + rep();
  if (q.qtype === "num") return head + ` ${full ? "" : "The answer is <b>" + esc(rv.answer) + " " + esc(rv.unit || "") + "</b>."} ${esc(rv.explain || "")}</div>` + rep();
  return head + `</div>${fb.right ? `<div class="okb"><b>What you got right:</b> ${esc(fb.right)}</div>` : ""}${fb.missing ? `<div class="wn"><b>What is missing:</b> ${esc(fb.missing)}</div>` : ""}${fb.tip ? `<div class="okb"><b>Tip:</b> ${esc(fb.tip)}</div>` : ""}<details class="card"><summary><b>Model answer and marking points</b></summary><p>${esc(rv.model)}</p><ul>${(rv.rubric || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details><p class="mut small">Marked by AI. If you think it is wrong, tell your teacher.</p>` + rep();
  function rep() { return `<button class="small" data-rp="1">Report a problem with this question</button>`; }
}

// ---------- result ----------
async function finish() {
  view('<p class="mut">Adding up your marks…</p>'); let r;
  try { r = await api("finish_session", { session_id: R.sid }); } catch (err) { return view(`<div class="err">${esc(err.message)}</div><a class="btn" href="#/practice">Back to Practice</a>`); }
  const cons = need(await S.sb.from("concepts").select("id,name")), settings = R.settings; try { sessionStorage.removeItem(KEY); } catch (e) { /* ok */ } R = null;
  const wrong = r.review.filter((x) => x.marks < x.max); let only = false;
  const draw = () => { const v = view(`<h1>${r.total ? (r.pct >= 80 ? "Great work!" : r.pct >= 60 ? "Good effort." : "Keep going.") : "Nothing answered"}</h1>
   ${r.total ? `<div class="card" style="text-align:center"><div style="font-size:44px;font-weight:700" class="lvl ${lvCls(r.pct)}">${r.score} / ${r.total}</div><div class="mut">${r.pct}% · ${r.pct >= 80 ? "Secure" : r.pct >= 60 ? "Developing" : "Needs more practice"}</div></div>` : '<div class="card empty">You did not answer any questions in this session.</div>'}
   ${r.retest_concepts && r.retest_concepts.length ? `<div class="wn"><b>Retest planned.</b> We will ask you about ${r.retest_concepts.map((id) => esc((cons.find((c) => c.id === id) || {}).name || "a topic")).join(", ")} again in 7 days.</div>` : ""}
   <div class="row"><a class="btn pri" href="#/practice">Practice again</a><a class="btn" href="#/progress">See my progress</a>${wrong.length ? `<button id="ow">${only ? "Show all" : "Show only what I missed (" + wrong.length + ")"}</button>` : ""}</div>
   ${(only ? wrong : r.review).map((x, k) => { const q = x.question, ch = CH.includes(q.qtype), mine = ch ? (q.options || [])[+x.your_answer] : x.your_answer, right = ch ? (q.options || [])[+x.reveal.answer] : q.qtype === "num" ? x.reveal.answer + " " + (x.reveal.unit || "") : x.reveal.model; const f = x.feedback || {};
    return `<div class="card"><div class="row"><b class="grow">${esc(q.q)}</b><span class="pill ${x.marks >= x.max ? "" : x.marks > 0 ? "w" : "b"}">${x.marks} / ${x.max}</span></div><p class="small"><b>You:</b> ${esc(mine == null ? "(no answer)" : mine)}<br><b>${q.qtype === "sa" || q.qtype === "la" || q.qtype === "case" ? "Model answer" : "Correct"}:</b> ${esc(right)}</p>${x.reveal.explain ? `<p class="small mut">${esc(x.reveal.explain)}</p>` : ""}${f.missing ? `<p class="small"><b>Missing:</b> ${esc(f.missing)}</p>` : ""}${f.tip ? `<p class="small"><b>Tip:</b> ${esc(f.tip)}</p>` : ""}</div>`; }).join("")}`);
    if ($("#ow")) $("#ow").onclick = () => { only = !only; draw(); }; };
  draw();
}
