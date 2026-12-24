// Student screens: build a practice or test from any chapters, answer the questions, and review the result.
// The server marks every answer (rules for choice and number, AI for written answers) and saves it.
import { S, esc, need, api, toast, askBox, confirmBox, route, go, query, $, $$ } from "./core.js";
import { view } from "./shell.js";
import { tutorMarkup, mountTutor } from "./tutor.js";
import { studyCue } from "./study-audio.js";
import { icon } from "./icons.js";

export function register() { route(/^\/practice$/, builder); route(/^\/practice\/run$/, runner); }
const KEY = "aimers_run";
let R = null; // Current practice or self-test session.
const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(R)); } catch (e) { /* private mode */ } };
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const CH = ["mcq", "ar"];
const lvCls = (p) => (p >= 80 ? "s" : p >= 60 ? "d" : "r");

// ---------- builder ----------
async function builder() {
  view('<p class="mut">Loading…</p>');
  const routeAtStart = location.hash;
  const params = query();
  const itemId = params.get("item");
  const [subjects, chapters, item, concept] = (await Promise.all([
    S.sb.from("subjects").select("id,name").order("position"),
    S.sb.from("chapters").select("id,subject_id,number,title").order("number"),
    itemId ? S.sb.from("calendar_items").select("id,title,config").eq("id", itemId).maybeSingle() : {data: null},
    params.has("c") ? S.sb.from("concepts").select("id,chapter_id").eq("id", params.get("c")).maybeSingle() : {data: null},
  ])).map(need);
  if (location.hash !== routeAtStart) return;
  const settings = item?.config || {};
  const mode = (settings.mode || params.get("mode")) === "test" ? "test" : "practice";
  const recommendedChapter = concept?.chapter_id || params.get("chapter");
  const picked = new Set(settings.chapter_ids || (recommendedChapter ? [recommendedChapter] : []));
  const subjectIds = new Set(chapters.filter(chapter => picked.has(chapter.id)).map(chapter => chapter.subject_id));
  const preset = Boolean(item);
  let step = preset ? 3 : subjectIds.size ? 2 : 1;
  let pending = false;
  const screen = view(`<section class="flow-heading">
    <a class="study-back" href="#/exams" aria-label="Choose practice or test">${icon("arrow-left")}</a>
    <h1>${mode === "test" ? "Self-test" : "Practice"}</h1>
    ${preset ? `<p>From your class calendar · ${esc(item.title)}</p>` : ""}
    <div id="practice-step"></div>
    <p id="practice-status" role="status"></p>
  </section>`).firstElementChild;
  const body = screen.querySelector("#practice-step");
  const status = screen.querySelector("#practice-status");
  function draw(focus = false) {
    status.textContent = "";
    if (step === 1) {
      body.innerHTML = `<h2 tabindex="-1">Choose subjects</h2>
        ${mode === "test" ? '<a class="flow-action" href="#/mytests">Teacher-scheduled tests ↗</a>' : ""}
        <fieldset class="flow-picks"><legend class="study-sr">Subjects</legend>${subjects.map(subject =>
          `<label><input type="checkbox" data-subject="${esc(subject.id)}" ${subjectIds.has(subject.id) ? "checked" : ""}>${esc(subject.name)}</label>`
        ).join("")}</fieldset><button class="flow-action" data-step="2" ${subjectIds.size ? "" : "disabled"}>Choose chapters →</button>`;
    } else if (step === 2) {
      body.innerHTML = `<h2 tabindex="-1">Choose chapters</h2><p>Select from any of the subjects you chose.</p>
        ${subjects.filter(subject => subjectIds.has(subject.id)).map(subject => `<fieldset class="flow-picks">
          <legend>${esc(subject.name)}</legend>${chapters.filter(chapter => chapter.subject_id === subject.id).map(chapter =>
            `<label><input type="checkbox" data-chapter="${esc(chapter.id)}" ${picked.has(chapter.id) ? "checked" : ""}>${esc(chapter.number)} · ${esc(chapter.title)}</label>`
          ).join("")}</fieldset>`).join("")}
        <div class="flow-strip"><button class="flow-action" data-step="1">← Subjects</button>
        <button class="flow-action" data-step="3" ${picked.size && picked.size <= 30 ? "" : "disabled"}>Set options →</button></div>`;
      if (picked.size > 30) status.textContent = "Choose up to 30 chapters per set.";
    } else {
      const ALL_TYPES = [["mcq", "MCQ"], ["ar", "Assertion–Reason"], ["num", "Numerical"], ["sa", "Short answer"], ["la", "Long answer"], ["case", "Case-based"]];
      const defTypes = new Set(Array.isArray(settings.qtypes) && settings.qtypes.length ? settings.qtypes : ALL_TYPES.map(([k]) => k));
      body.innerHTML = `<h2 tabindex="-1">Your set</h2><p>${plural(picked.size, "chapter")}</p>
        <label for="practice-size">Questions</label><input id="practice-size" type="number" min="1" max="40" value="${Number(settings.n) || 10}">
        <fieldset class="flow-picks" style="margin-top:10px"><legend>Question types</legend>${ALL_TYPES.map(([k, lbl]) =>
          `<label><input type="checkbox" data-qtype="${k}" ${defTypes.has(k) ? "checked" : ""}>${esc(lbl)}</label>`
        ).join("")}</fieldset>
        <p class="small mut">MCQs &amp; numericals are auto-checked by rules; written answers are marked against the rubric by AI (and flagged for your teacher if unsure).</p>
        <div class="flow-strip">${preset ? "" : '<button class="flow-action" data-step="2">← Chapters</button>'}
        <button class="flow-action" data-start ${picked.size ? "" : "disabled"}>Start ${mode === "test" ? "self-test" : "practice"} →</button></div>`;
    }
    if (focus) body.querySelector("h2").focus();
  }
  body.onchange = event => {
    const choice = event.target;
    if (choice.dataset.subject) {
      if (choice.checked) subjectIds.add(choice.dataset.subject);
      else {
        subjectIds.delete(choice.dataset.subject);
        for (const chapter of chapters) if (chapter.subject_id === choice.dataset.subject) picked.delete(chapter.id);
      }
      body.querySelector("[data-step='2']").disabled = !subjectIds.size;
    }
    if (choice.dataset.chapter) {
      if (choice.checked) picked.add(choice.dataset.chapter);
      else picked.delete(choice.dataset.chapter);
      body.querySelector("[data-step='3']").disabled = !picked.size || picked.size > 30;
      status.textContent = picked.size > 30 ? "Choose up to 30 chapters per set." : "";
    }
  };
  body.onclick = async event => {
    const button = event.target.closest("button");
    if (!button || pending) return;
    if (button.dataset.step) {
      step = Number(button.dataset.step);
      draw(true);
      return;
    }
    if (!button.hasAttribute("data-start")) return;
    pending = true;
    button.disabled = true;
    status.textContent = "Finding questions…";
    try {
      const n = Math.max(1, Math.min(40, Number(body.querySelector("#practice-size")?.value || body.querySelector("input").value) || 10));
      const allTypes = ["mcq", "ar", "num", "sa", "la", "case"];
      const pickedTypes = [...body.querySelectorAll("input[data-qtype]:checked")].map(el => el.dataset.qtype).filter(t => allTypes.includes(t));
      if (!pickedTypes.length) { status.textContent = "Choose at least one question type."; pending = false; button.disabled = false; return; }
      const requestedTypes = settings.qtypes?.filter(type => allTypes.includes(type));
      const types = pickedTypes.length ? pickedTypes : (requestedTypes?.length ? requestedTypes : allTypes);
      const result = await api("start_session", {
        mode, chapter_ids: [...picked], concept_ids: settings.concept_ids ||
          (concept && picked.has(concept.chapter_id) ? [concept.id] : []),
        qtypes: types, n, source: "static", calendar_item_id: item?.id,
      });
      R = {owner: S.user.id, sid: result.session_id, mode: result.mode, qs: result.questions, i: 0, done: {}};
      keep();
      if (screen.isConnected) go("/practice/run");
    } catch (error) {
      if (screen.isConnected) status.textContent = error.message;
    } finally {
      pending = false;
      button.disabled = false;
    }
  };
  draw();
}

// ---------- runner ----------
function restore() { if (R?.owner === S.user.id) return true; try { R = JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) { R = null; } return R?.owner === S.user.id; }
async function runner() {
  if (!restore()) return go("/practice");
  while (R.i < R.qs.length && R.done[R.qs[R.i].id]) R.i++; // after a refresh, skip what was already answered
  keep(); if (R.i >= R.qs.length) return finish();
  const q = R.qs[R.i], n = R.qs.length, t0 = Date.now(), pm = R.mode === "practice"; let sel = null, answered = false;
  const v = view(`<section class="flow-heading question-flow" data-quiet-study><div class="row"><span class="grow mut small">${pm ? "Practice" : "Self-test"} · ${R.i + 1} of ${n} · ${plural(q.marks, "mark")}</span><button id="fin" class="flow-action">Finish now</button></div><div class="prog"><i style="width:${(R.i / n) * 100}%"></i></div>
   <div>${q.passage ? `<p>${esc(q.passage)}</p>` : ""}<h1>${esc(q.q)}</h1>
   ${CH.includes(q.qtype) ? (q.options || []).map((o, i) => `<button class="opt" data-i="${i}"><b>${"ABCD"[i]}.</b> ${esc(o)}</button>`).join("") : q.qtype === "num" ? `<label for="ans">Your answer${q.unit ? " (in " + esc(q.unit) + ")" : ""}</label><input id="ans" inputmode="decimal" autocomplete="off" style="max-width:240px">` : `<label for="ans">Write your answer</label><textarea id="ans" style="min-height:${q.qtype === "la" ? 220 : 140}px"></textarea>`}
   <div class="row"><button class="flow-action" id="sub" ${CH.includes(q.qtype) ? "disabled" : ""}>${pm ? "Check answer" : "Save answer"}</button></div><div id="fb" role="status"></div></div>
   ${pm ? tutorMarkup() : ""}
   <div class="row"><button class="flow-action" id="nx" hidden>${R.i === n - 1 ? "Finish" : "Next →"}</button></div></section>`);
  if (pm) mountTutor(v.querySelector(".lesson-helper"), () => ({question_id: q.id, page: "practice", label: "Current practice question"}));
  $$(".opt").forEach((b) => (b.onclick = () => { if (answered) return; sel = +b.dataset.i; $$(".opt").forEach((x) => x.classList.toggle("g", x === b)); $("#sub").disabled = false; }));
  $("#sub").onclick = async () => {
    const val = CH.includes(q.qtype) ? String(sel) : ($("#ans").value || "").trim(); if (val === "" || val === "null") return toast("Write or choose an answer first.", "bad");
    answered = true; $("#sub").disabled = true; $$(".opt").forEach((b) => (b.disabled = true)); if ($("#ans")) $("#ans").disabled = true; const ai = !CH.includes(q.qtype) && q.qtype !== "num"; $("#fb").innerHTML = `<div class="okb">${ai ? "Marking your answer…" : "Saving…"}</div>`;
    try {
      const r = await api("answer", { session_id: R.sid, question_id: q.id, answer: val, seconds: Math.round((Date.now() - t0) / 1000) }); R.done[q.id] = true; keep();
      $("#fb").innerHTML = pm && r.reveal ? feedback(q, r, val) : '<div class="okb">Answer saved. Your marks come at the end.</div>'; if (pm && r.reveal && CH.includes(q.qtype)) $$(".opt").forEach((b) => { const i = +b.dataset.i; b.classList.remove("g"); if (String(i) === String(r.reveal.answer)) b.classList.add("g"); else if (i === sel) b.classList.add("x"); });
      studyCue(pm && r.reveal ? (r.marks >= q.marks ? "clear" : "retry") : "open");
      $("#nx").hidden = false; $("#nx").focus();
    } catch (err) { answered = false; $("#sub").disabled = false; $$(".opt").forEach((b) => (b.disabled = false)); if ($("#ans")) $("#ans").disabled = false; $("#fb").innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
  $("#nx").onclick = () => { R.i++; keep(); runner(); scrollTo(0, 0); };
  $("#fin").onclick = async () => { if (await confirmBox("Finish now? Questions you have not answered will not count.", "Finish")) { R.i = n; keep(); runner(); } };
  v.onclick = async (e) => { if (e.target.dataset.rp) { const why = await askBox("What is wrong with this question?", "Tell your teacher in a few words", { ok: "Send report" }); if (!why) return; try { need(await S.sb.from("question_reports").insert({ user_id: S.user.id, question_id: q.id, reason: why })); toast("Thanks. Your teacher will check it."); } catch (err) { toast(err.message, "bad"); } } };
}
function feedback(q, r, val) {
  const full = r.marks >= q.marks, fb = r.feedback || {}, rv = r.reveal;
  const head = `<div class="${full ? "okb" : r.marks > 0 ? "wn" : "err"}"><b>${full ? "Correct." : r.marks > 0 ? "Partly right." : "Not quite."}</b> ${r.marks} / ${q.marks} mark${q.marks === 1 ? "" : "s"}.`;
  if (CH.includes(q.qtype)) return head + ` ${esc(rv.explain || "")}</div>` + rep();
  if (q.qtype === "num") return head + ` ${full ? "" : "The answer is <b>" + esc(rv.answer) + " " + esc(rv.unit || "") + "</b>."} ${esc(rv.explain || "")}</div>` + rep();
  return head + `</div>${fb.error ? `<div class="wn">${esc(fb.error)}</div>` : ""}${fb.right ? `<div class="okb"><b>What you got right:</b> ${esc(fb.right)}</div>` : ""}${fb.missing ? `<div class="wn"><b>What is missing:</b> ${esc(fb.missing)}</div>` : ""}${fb.tip ? `<div class="okb"><b>Tip:</b> ${esc(fb.tip)}</div>` : ""}${fb.review ? `<div class="wn small">Flagged for your teacher to double-check.</div>` : ""}<details class="card"><summary><b>Model answer and marking points</b></summary><p>${esc(rv.model)}</p><ul>${(rv.rubric || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details><p class="mut small">Marked by AI against the rubric. If you think it is wrong, tell your teacher.</p>` + rep();
  function rep() { return `<button class="small" data-rp="1">Report a problem with this question</button>`; }
}

// ---------- result ----------
async function finish() {
  view('<p class="mut">Adding up your marks…</p>'); let r;
  try { r = await api("finish_session", { session_id: R.sid }); } catch (err) { return view(`<div class="err">${esc(err.message)}</div><a class="btn" href="#/practice">Back to Practice</a>`); }
  const cons = need(await S.sb.from("concepts").select("id,name")); try { sessionStorage.removeItem(KEY); } catch (e) { /* ok */ } R = null;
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
