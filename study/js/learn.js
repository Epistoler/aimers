// Student screens: Home, the lesson library, and the lesson player with "Practice this slide" and "Ask a doubt".
import { S, esc, need, api, toast, askBox, route, go, $, $$ } from "./core.js";
import { view } from "./shell.js";
import { injectBridge, FRAME } from "./lessonlib.js";

export function register() {
  route(/^\/home$/, home);
  route(/^\/learn$/, library);
  route(/^\/learn\/subject\/([\w-]+)$/, (m) => library(m[1]));
  route(/^\/learn\/([\w-]+)$/, (m) => chapterParts(m[1]));
  route(/^\/learn\/([\w-]+)\/([\w-]+)$/, (m) => player(m[1], m[2]));
}
let stopListening = null; const stop = () => { if (stopListening) { stopListening(); stopListening = null; } };
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const LVL = { Secure: "s", Developing: "d", Reteach: "r" };
const status = (pr, p) => (!pr ? ["Not started", "w"] : pr.done ? ["Done", ""] : ["In progress · slide " + pr.last_slide + (p && p.n_slides ? " of " + p.n_slides : ""), "w"]);

// ---------- Home ----------
async function home() {
  stop(); view('<p class="mut">Loading…</p>');
  const uid = S.user.id, parts = need(await S.sb.from("parts").select("id,chapter_id,code,title,position,n_slides").eq("status", "published")), prog = need(await S.sb.from("part_progress").select("*").eq("user_id", uid)),
    lv = need(await S.sb.from("v_concept_level").select("*").eq("user_id", uid)), cons = need(await S.sb.from("concepts").select("id,name,chapter_id")), rv = need(await S.sb.from("review_schedule").select("*").eq("user_id", uid).eq("done", false)),
    cal = need(await S.sb.from("v_calendar_status").select("*").eq("user_id", uid).eq("day", today())), dq = need(await S.sb.from("doubt_threads").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(8)), wk = need(await S.sb.from("v_perf").select("day,n").eq("user_id", uid).gte("day", new Date(Date.now() + 19800000 - 6 * 864e5).toISOString().slice(0, 10)));
  const byId = new Map(parts.map((p) => [p.id, p])), last = prog.filter((r) => !r.done && byId.has(r.part_id)).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0];
  let next = null; if (!last) { const seen = new Set(prog.map((r) => r.part_id)); next = parts.filter((p) => !seen.has(p.id)).sort((a, b) => a.position - b.position)[0]; }
  const weak = lv.filter((l) => l.level === "Reteach" || l.level === "Developing").sort((a, b) => a.pct - b.pct).slice(0, 4), cn = (id) => (cons.find((c) => c.id === id) || {}).name || "General", answered = wk.reduce((t, r) => t + Number(r.n || 0), 0);
  view(`<h1>Hi ${esc((S.me.display_name || S.me.username).split(" ")[0])} 👋</h1>
  <div class="card">${last ? `<h3>Continue where you stopped</h3><p>${esc(byId.get(last.part_id).title)} <span class="mut small">· slide ${last.last_slide}${byId.get(last.part_id).n_slides ? " of " + byId.get(last.part_id).n_slides : ""}</span></p><a class="btn pri" href="#/learn/${byId.get(last.part_id).chapter_id}/${last.part_id}">Continue</a>`
    : next ? `<h3>Start your next lesson</h3><p>${esc(next.title)}</p><a class="btn pri" href="#/learn/${next.chapter_id}/${next.id}">Start</a>` : `<h3>Lessons</h3><p class="mut">${parts.length ? "You have finished every lesson that is open. Nice work." : "Your teacher has not published a lesson yet."}</p><a class="btn" href="#/learn">See all lessons</a>`}</div>
  ${cal.length ? `<div class="card"><h3>Planned for today</h3>${cal.map((c) => `<div class="row" style="padding:4px 0"><span aria-hidden="true">${c.done ? "✅" : "⬜"}</span><span class="grow">${esc(c.title)} <span class="pill">${esc(c.kind)}</span></span>${c.done || c.kind === "note" ? "" : `<a class="btn" href="${c.kind === "lesson" ? (byId.get(c.ref_id) ? "#/learn/" + byId.get(c.ref_id).chapter_id + "/" + c.ref_id : "#/learn") : c.kind === "test" ? "#/mytests" : "#/practice?item=" + c.item_id}">Open</a>`}</div>`).join("")}</div>` : ""}
  <div class="row" style="align-items:stretch"><div class="card grow"><b style="font-size:28px">${answered}</b><br><span class="mut small">questions answered in the last 7 days</span></div><div class="card grow"><b style="font-size:28px">${prog.filter((r) => r.done).length}</b><br><span class="mut small">lesson parts finished</span></div></div>
  <div class="card"><h3>Where to improve</h3>${weak.length ? weak.map((w) => `<div class="row" style="padding:4px 0"><span class="grow">${esc(cn(w.concept_id))} <span class="lvl ${LVL[w.level]}">${w.level} ${w.pct}%</span></span><a class="btn" href="#/practice?c=${w.concept_id}">Practise</a></div>`).join("") : '<p class="mut">Answer some practice questions and your weak topics will show up here.</p>'}</div>
  ${dq.filter((d) => d.teacher_reply).length ? `<div class="card"><h3>Your teacher replied</h3>${dq.filter((d) => d.teacher_reply).slice(0, 3).map((d) => `<p class="small"><b>You asked:</b> ${esc(d.text)}<br><b>Teacher:</b> ${esc(d.teacher_reply)}</p>`).join("")}</div>` : ""}
  ${rv.length ? `<div class="card"><h3>Retests due</h3>${rv.map((r) => `<div class="row"><span class="grow">${esc(cn(r.concept_id))}</span><span class="pill ${r.due_on <= today() ? "b" : "w"}">${r.due_on <= today() ? "due now" : "due " + r.due_on}</span></div>`).join("")}</div>` : ""}`);
}

// ---------- library ----------
async function library(subjectId) {
  stop(); view('<p class="mut">Loading…</p>');
  const [subjects, chapters, parts, progress] = (await Promise.all([
    S.sb.from("subjects").select("id,name").order("position"),
    S.sb.from("chapters").select("id,subject_id,number,title").order("number"),
    S.sb.from("parts").select("id,chapter_id").eq("status", "published"),
    S.sb.from("part_progress").select("part_id,done").eq("user_id", S.user.id),
  ])).map(need);
  const available = new Set(parts.map(part => part.chapter_id));
  const subject = subjects.find(row => row.id === subjectId);
  const choices = subject ? chapters.filter(chapter => chapter.subject_id === subjectId && available.has(chapter.id)) : subjects;
  const done = new Set(progress.filter(part => part.done).map(part => part.part_id));
  view(`<section class="study-focus" aria-label="Lessons">
    ${subject ? '<a class="study-back" href="#/learn">← All subjects</a>' : '<p class="study-eyebrow">Lessons</p>'}
    <h1>${subject ? esc(subject.name) : "Choose a subject"}</h1>
    <div class="study-options">${choices.map(choice => {
      if (!subject) {
        const count = chapters.filter(chapter => chapter.subject_id === choice.id && available.has(chapter.id)).length;
        return `<a class="study-choice" href="#/learn/subject/${encodeURIComponent(choice.id)}"><strong>${esc(choice.name)}</strong><span>${count ? plural(count, "chapter") : "No published lessons yet"}</span><b aria-hidden="true">↗</b></a>`;
      }
      const chapterParts = parts.filter(part => part.chapter_id === choice.id);
      const completed = chapterParts.filter(part => done.has(part.id)).length;
      return `<a class="study-choice" href="#/learn/${encodeURIComponent(choice.id)}"><strong>${esc(choice.title)}</strong><span>Chapter ${esc(choice.number)} · ${completed} of ${plural(chapterParts.length, "lesson part")} complete</span><b aria-hidden="true">↗</b></a>`;
    }).join("")}</div>
    ${choices.length ? "" : '<p class="mut">Your teacher has not published lessons here yet.</p>'}
  </section>`);
}
async function chapterParts(id) {
  stop(); view('<p class="mut">Loading…</p>');
  const ch = need(await S.sb.from("chapters").select("*").eq("id", id).maybeSingle()); if (!ch) throw new Error("Chapter not found.");
  const parts = need(await S.sb.from("parts").select("id,code,title,position,n_slides,concepts").eq("chapter_id", id).eq("status", "published").order("position")), prog = need(await S.sb.from("part_progress").select("*").eq("user_id", S.user.id));
  view(`<p class="small"><a href="#/learn/subject/${encodeURIComponent(ch.subject_id)}">← Back to subject</a></p><h1>${esc(ch.title)}</h1>${parts.length ? parts.map((p) => { const pr = prog.find((r) => r.part_id === p.id), [t, cls] = status(pr, p);
    return `<div class="card row"><div class="grow"><b>${esc(p.code || "")}</b> ${esc(p.title)}<br><span class="pill ${cls}">${esc(t)}</span>${(p.concepts || []).map((c) => `<span class="pill">${esc(c)}</span>`).join("")}</div><a class="btn ${pr && pr.done ? "" : "pri"}" href="#/learn/${id}/${p.id}">${!pr ? "Start" : pr.done ? "Review" : "Continue"}</a></div>`; }).join("") : '<div class="card empty">No lessons in this chapter yet.</div>'}`);
}

// ---------- the player ----------
async function player(chId, partId) {
  stop(); view('<p class="mut">Loading…</p>');
  const part = need(await S.sb.from("parts").select("*").eq("id", partId).maybeSingle()); if (!part) throw new Error("This lesson is not available.");
  const old = need(await S.sb.from("part_progress").select("*").eq("user_id", S.user.id).eq("part_id", partId).maybeSingle());
  let cur = 1, total = part.n_slides || 0, resumed = false, done = !!(old && old.done), secs = (old && old.seconds) || 0, t0 = Date.now(), saveT = null, pq = null;
  const startAt = old && !old.done && old.last_slide > 1 ? old.last_slide : 1;
  const v = view(`<div class="player"><p class="small"><a href="#/learn/${chId}">← Back</a></p><div class="row"><h1 class="grow" style="font-size:20px;margin:0">${esc(part.title)}</h1><span id="pos" class="mut small"></span></div><div class="prog"><i id="pb" style="width:0"></i></div><div id="nt"></div>
   <iframe id="lf" title="${esc(part.title)}"></iframe>
   <div class="row" style="margin-top:8px"><button id="bp" class="pri">✏️ Practice this slide</button><button id="bd">💬 Ask a doubt</button></div><div id="pn"></div></div>`);
  const f = $("#lf"); f.setAttribute("sandbox", FRAME.sandbox); f.setAttribute("csp", FRAME.csp); f.srcdoc = injectBridge(part.html);
  const doubts = []; let tab = "";
  async function save(final) {
    secs += Math.round((Date.now() - t0) / 1000); t0 = Date.now();
    try { need(await S.sb.from("part_progress").upsert({ user_id: S.user.id, part_id: partId, last_slide: cur, done, seconds: secs, updated_at: new Date().toISOString() }, { onConflict: "user_id,part_id" })); } catch (e) { if (final) toast("Your progress could not be saved.", "bad"); }
  }
  const onMsg = async (e) => {
    if (e.source !== f.contentWindow || !e.data || typeof e.data.type !== "string") return; const d = e.data;
    if (d.type === "aimers:slide") {
      cur = d.slide; total = d.total || total; $("#pos").textContent = "Slide " + cur + " of " + total; $("#pb").style.width = (cur / total) * 100 + "%";
      if (!resumed) { resumed = true; if (startAt > 1 && startAt <= total) { f.contentWindow.postMessage({ type: "aimers:goto", slide: startAt }, "*"); $("#nt").innerHTML = `<div class="okb small">Continuing from slide ${startAt}. <button id="so">Start from slide 1</button></div>`; $("#so").onclick = () => { f.contentWindow.postMessage({ type: "aimers:goto", slide: 1 }, "*"); $("#nt").innerHTML = ""; }; } }
      if (cur >= total && total > 0) done = true; clearTimeout(saveT); saveT = setTimeout(() => save(false), 1200); if (pq && pq.slide !== cur) { pq = null; if (tab === "p") $("#pn").innerHTML = ""; }
    } else if (d.type === "aimers:answer") { api("lesson_answer", { part_id: partId, slide_no: d.slide, concept: d.concept, correct: d.correct }).catch(() => {}); }
    else if (d.type === "aimers:done") { done = true; save(true); toast("Lesson finished. Well done!"); }
  };
  addEventListener("message", onMsg); const tick = setInterval(() => save(false), 60000), leave = () => save(false); addEventListener("pagehide", leave);
  stopListening = () => { removeEventListener("message", onMsg); removeEventListener("pagehide", leave); clearInterval(tick); clearTimeout(saveT); save(false); };

  // Practice this slide: AI questions made from the slide the student is looking at
  const qCard = (q, k) => { const a = pq.ans[q.id]; return `<div class="card"><b>${k + 1}. ${esc(q.q)}</b>${(q.options || []).map((o, i) => `<button class="opt ${a ? (String(i) === String(a.reveal.answer) ? "g" : i === a.pick ? "x" : "") : ""}" ${a ? "disabled" : ""} data-q="${q.id}" data-i="${i}">${esc(o)}</button>`).join("")}${a ? `<div class="${a.correct ? "okb" : "err"}"><b>${a.correct ? "Correct." : "Not quite."}</b> ${esc(a.reveal.explain || "")}</div><button class="small" data-rp="${q.id}">Report a problem</button>` : ""}</div>`; };
  function drawPractice() {
    const got = Object.values(pq.ans).filter((a) => a.correct).length, all = pq.qs.length === Object.keys(pq.ans).length;
    $("#pn").innerHTML = `<div class="card"><h3>Practice: slide ${pq.slide}</h3>${pq.qs.map(qCard).join("")}${all ? `<p><b>You got ${got} of ${pq.qs.length}.</b></p>` : ""}<button id="pm">New questions</button> <span class="mut small">Made by AI from this slide. If something looks wrong, use Report a problem.</span></div>`;
  }
  async function startPractice(fresh) {
    tab = "p"; $("#pn").innerHTML = `<div class="card"><label for="pc">How many questions?</label><select id="pc" style="width:auto"><option>3</option><option>5</option><option>1</option></select><button class="pri" id="pg">Make questions</button></div>`;
    $("#pg").onclick = async () => { const n = +$("#pc").value; $("#pn").innerHTML = '<div class="card mut">Writing questions from this slide…</div>'; try { const r = await api("practice_slide", { part_id: partId, slide_no: cur, n, fresh: !!fresh }); pq = { slide: cur, qs: r.questions, ans: {}, n, t: Date.now() }; drawPractice(); } catch (err) { $("#pn").innerHTML = `<div class="err">${esc(err.message)}</div>`; } };
  }
  $("#bp").onclick = () => startPractice(false);
  $("#bd").onclick = () => { tab = "d"; drawDoubt(); };
  function drawDoubt() {
    $("#pn").innerHTML = `<div class="card"><h3>Ask a doubt about slide ${cur}</h3><label for="dt">What is confusing you?</label><textarea id="dt" placeholder="Write it in your own words"></textarea><button class="pri" id="ds">Ask</button>
     ${doubts.map((d) => `<div class="card" style="background:var(--bg)"><b>Slide ${d.slide}: ${esc(d.q)}</b><p style="white-space:pre-wrap;margin:6px 0 0">${esc(d.a)}</p></div>`).join("")}</div>`;
    $("#ds").onclick = async () => { const text = $("#dt").value.trim(); if (text.length < 3) return toast("Write your doubt first.", "bad"); $("#ds").disabled = true; try { const r = await api("doubt", { part_id: partId, slide_no: cur, text }); doubts.unshift({ slide: cur, q: text, a: r.text }); drawDoubt(); } catch (err) { toast(err.message, "bad"); $("#ds").disabled = false; } };
  }
  v.addEventListener("click", async (e) => {
    const o = e.target.closest("[data-q]"), r = e.target.closest("[data-rp]");
    if (o && pq) { const q = pq.qs.find((x) => x.id === o.dataset.q); if (pq.ans[q.id]) return; const pick = +o.dataset.i; try { const res = await api("answer", { question_id: q.id, answer: String(pick), seconds: Math.round((Date.now() - pq.t) / 1000) }); pq.ans[q.id] = { pick, correct: res.correct, reveal: res.reveal }; drawPractice(); } catch (err) { toast(err.message, "bad"); } }
    else if (e.target.id === "pm") startPractice(true);
    else if (r) { const why = await askBox("What is wrong with this question?", "Tell your teacher in a few words", { ok: "Send report" }); if (!why) return; try { need(await S.sb.from("question_reports").insert({ user_id: S.user.id, question_id: r.dataset.rp, reason: why })); toast("Thanks. Your teacher will check it."); } catch (err) { toast(err.message, "bad"); } }
  });
}
