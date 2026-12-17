// Student screens: Home, the lesson library, and the lesson player with "Practice this slide" and "Ask a doubt".
import { S, esc, need, api, toast, route, query, $ } from "./core.js";
import { view } from "./shell.js";
import { injectBridge, FRAME } from "./lessonlib.js";
import { doubtAvailability } from "./study-room.js";
const requestedSlide = () => Math.max(0, Math.floor(Number(query().get("slide")) || 0));
const seekSlide = (frame, slide) => frame.contentWindow.postMessage({type: "aimers:goto", slide}, "*");

export function register() {
  route(/^\/home$/, home);
  route(/^\/learn$/, library);
  route(/^\/learn\/subject\/([\w-]+)$/, (m) => library(m[1]));
  route(/^\/learn\/([\w-]+)$/, (m) => chapterParts(m[1]));
  route(/^\/learn\/([\w-]+)\/([\w-]+)$/, (m) => player(m[1], m[2]));
}

export function registerReadOnlyPreview() {
  route(/^\/preview\/learn$/, () => library(undefined, true));
  route(/^\/preview\/learn\/subject\/([\w-]+)$/, match => library(match[1], true));
  route(/^\/preview\/learn\/([\w-]+)$/, match => chapterParts(match[1], true));
  route(/^\/preview\/learn\/([\w-]+)\/([\w-]+)$/, async match => {
    const routeAtStart = location.hash;
    const part = need(await S.sb.from("parts").select("title,html").eq("id", match[2])
      .eq("chapter_id", match[1]).eq("status", "published").maybeSingle());
    if (location.hash !== routeAtStart) return;
    if (!part) throw Error("Only published lessons are available in preview.");
    view(`<section class="lesson-shelf">
      <a class="study-back" href="#/preview/learn/${match[1]}" aria-label="Back to lesson parts">←</a>
      <p class="study-eyebrow">Read-only student preview</p><h1>${esc(part.title)}</h1>
      <iframe class="scene-lesson-frame" id="preview-lesson" title="Published lesson"></iframe>
    </section>`);
    const frame = $("#preview-lesson");
    frame.setAttribute("sandbox", FRAME.sandbox);
    frame.setAttribute("csp", FRAME.csp);
    const slide = requestedSlide();
    if (slide > 1) frame.addEventListener("load", () => seekSlide(frame, slide), {once: true});
    frame.srcdoc = injectBridge(part.html);
  });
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
async function library(subjectId, preview = false) {
  stop(); view('<p class="mut">Loading…</p>');
  const routeAtStart = location.hash;
  const prefix = preview ? "/preview" : "";
  const [subjects, chapters, parts, progress] = (await Promise.all([
    S.sb.from("subjects").select("id,name").order("position"),
    S.sb.from("chapters").select("id,subject_id,number,title").order("number"),
    S.sb.from("parts").select("id,chapter_id").eq("status", "published"),
    preview ? {data: []} : S.sb.from("part_progress").select("part_id,done").eq("user_id", S.user.id),
  ])).map(need);
  if (location.hash !== routeAtStart) return;
  const available = new Set(parts.map(part => part.chapter_id));
  const subject = subjects.find(row => row.id === subjectId);
  const choices = subject ? chapters.filter(chapter => chapter.subject_id === subjectId) : subjects;
  const done = new Set(progress.filter(part => part.done).map(part => part.part_id));
  view(`<section class="study-focus lesson-shelf" aria-label="Lessons">
    ${subject ? `<a class="study-back" href="#${prefix}/learn" aria-label="All subjects">←</a>` : ""}
    ${preview ? '<p class="study-eyebrow">Read-only student preview</p>' : ""}
    <h1>${subject ? esc(subject.name) : "Choose a subject"}</h1>
    <div class="study-options study-shelf">${choices.map(choice => {
      if (!subject) {
        const count = chapters.filter(chapter => chapter.subject_id === choice.id && available.has(chapter.id)).length;
        return `<a class="study-choice" href="#${prefix}/learn/subject/${encodeURIComponent(choice.id)}"><strong>${esc(choice.name)}</strong><span>${count ? plural(count, "chapter") : "No published lessons yet"}</span><b aria-hidden="true">↗</b></a>`;
      }
      const chapterParts = parts.filter(part => part.chapter_id === choice.id);
      const completed = chapterParts.filter(part => done.has(part.id)).length;
      const summary = !chapterParts.length ? "Awaiting publication" : preview ? plural(chapterParts.length, "lesson part") : `${completed} of ${plural(chapterParts.length, "lesson part")} complete`;
      return `<a class="study-choice" href="#${prefix}/learn/${encodeURIComponent(choice.id)}"><strong>${esc(choice.title)}</strong><span>Chapter ${esc(choice.number)} · ${summary}</span><b aria-hidden="true">↗</b></a>`;
    }).join("")}</div>
    ${choices.length ? "" : '<p class="mut">Your teacher has not published lessons here yet.</p>'}
  </section>`);
}
async function chapterParts(id, preview = false) {
  stop(); view('<p class="mut">Loading…</p>');
  const routeAtStart = location.hash;
  const prefix = preview ? "/preview" : "";
  const [chapter, parts, prog, concepts, levels] = (await Promise.all([
    S.sb.from("chapters").select("title,subject_id").eq("id", id).maybeSingle(),
    S.sb.from("parts").select("id,title,position,n_slides,slide_texts").eq("chapter_id", id).eq("status", "published").order("position"),
    preview ? {data: []} : S.sb.from("part_progress").select("part_id,last_slide,done").eq("user_id", S.user.id),
    S.sb.from("concepts").select("id,name").eq("chapter_id", id).order("position"),
    preview ? {data: []} : S.sb.from("v_concept_level").select("concept_id,level,pct").eq("user_id", S.user.id),
  ])).map(need);
  if (location.hash !== routeAtStart) return;
  if (!chapter) throw Error("Chapter not found.");
  const progressByPart = new Map(prog.map(row => [row.part_id, row]));
  const levelByConcept = new Map(levels.map(row => [row.concept_id, row]));
  const completed = parts.filter(part => progressByPart.get(part.id)?.done).length;
  const topics = concepts.map(concept => {
    const recorded = levelByConcept.get(concept.id);
    const level = recorded?.pct != null ? esc(recorded.level) + " · " + esc(recorded.pct) + "%" : "No assessment data yet";
    return "<li>" + esc(concept.name) + (preview ? "" : "<small>" + level + "</small>") + "</li>";
  }).join("");
  const lessons = parts.map((part, index) => {
    const recorded = progressByPart.get(part.id);
    const slideTexts = Array.isArray(part.slide_texts) ? part.slide_texts : [];
    const slideCount = Math.max(1, Number(part.n_slides) || slideTexts.length);
    const link = "#" + prefix + "/learn/" + id + "/" + encodeURIComponent(part.id);
    const slides = Array.from({length: slideCount}, (_, i) => {
      const number = i + 1;
      const title = String(slideTexts[i] || "").trim().split("\n")[0];
      const name = title && title.length <= 90 ? " · " + esc(title) : "";
      const lastOpened = recorded?.last_slide === number ? "<small>Last opened</small>" : "";
      return '<li><a href="' + link + "?slide=" + number + '">Slide ' + number + name + "</a>" + lastOpened + "</li>";
    }).join("");
    const completion = preview ? plural(slideCount, "slide") : esc(status(recorded, part)[0]);
    return "<li><details" + (index === 0 ? " open" : "") + "><summary>" + esc(part.title) +
      "<small>" + completion + "</small></summary><ul>" + slides + "</ul></details></li>";
  }).join("");
  const back = "#" + prefix + "/learn/subject/" + encodeURIComponent(chapter.subject_id);
  const tally = !preview && parts.length ? '<p class="mut">' + completed + " of " + plural(parts.length, "lesson part") + " complete</p>" : "";
  const topicBranch = topics ? "<li><details><summary>Topic levels</summary><ul>" + topics + "</ul></details></li>" : "";
  const lessonBranch = lessons ? "<ul>" + lessons + "</ul>" : '<p class="mut">No published lessons in this chapter yet.</p>';
  view('<section class="study-focus lesson-shelf"><a class="study-back" href="' + back +
    '" aria-label="Back to subject">←</a><h1>' + esc(chapter.title) + "</h1>" + tally +
    '<ul class="chapter-tree">' + topicBranch + "<li>Published lessons" + lessonBranch + "</li></ul></section>");
}

// ---------- the player ----------
async function player(chId, partId) {
  stop(); view('<p class="mut">Loading…</p>');
  const routeAtStart = location.hash;
  const part = need(await S.sb.from("parts").select("*").eq("id", partId).eq("chapter_id", chId).eq("status", "published").maybeSingle()); if (!part) throw new Error("This lesson is not available.");
  const old = need(await S.sb.from("part_progress").select("*").eq("user_id", S.user.id).eq("part_id", partId).maybeSingle());
  if (location.hash !== routeAtStart) return;
  let cur = 1, total = part.n_slides || 0, resumed = false, done = !!(old && old.done), secs = (old && old.seconds) || 0, t0 = Date.now(), saveT = null;
  const selectedSlide = requestedSlide();
  const startAt = selectedSlide || (old && !old.done && old.last_slide > 1 ? old.last_slide : 1);
  view(`<div class="player"><p class="small"><a href="#/learn/${chId}">← Back</a></p><div class="row"><h1 class="grow" style="font-size:20px;margin:0">${esc(part.title)}</h1><span id="pos" class="mut small"></span></div><div class="prog"><i id="pb" style="width:0"></i></div><div id="nt"></div>
   <details class="lesson-helper"><summary>AIMERS AI</summary><p>${doubtAvailability}</p></details>
   <iframe id="lf" title="${esc(part.title)}"></iframe>
   <div class="row" style="margin-top:8px"><a class="flow-action" href="#/practice?chapter=${encodeURIComponent(chId)}&amp;mode=practice" aria-label="Practise this chapter">✎</a></div></div>`);
  const f = $("#lf"); f.setAttribute("sandbox", FRAME.sandbox); f.setAttribute("csp", FRAME.csp); f.srcdoc = injectBridge(part.html);
  async function save(final) {
    secs += Math.round((Date.now() - t0) / 1000); t0 = Date.now();
    try { need(await S.sb.from("part_progress").upsert({ user_id: S.user.id, part_id: partId, last_slide: cur, done, seconds: secs, updated_at: new Date().toISOString() }, { onConflict: "user_id,part_id" })); } catch (e) { if (final) toast("Your progress could not be saved.", "bad"); }
  }
  const onMsg = async (e) => {
    if (e.source !== f.contentWindow || !e.data || typeof e.data.type !== "string") return; const d = e.data;
    if (d.type === "aimers:slide") {
      cur = d.slide; total = d.total || total; $("#pos").textContent = "Slide " + cur + " of " + total; $("#pb").style.width = (cur / total) * 100 + "%";
      if (!resumed) { resumed = true; if (startAt > 1 && startAt <= total) { seekSlide(f, startAt); if (!selectedSlide) { $("#nt").innerHTML = `<div class="small">Continuing from slide ${startAt}. <button id="so">Start from slide 1</button></div>`; $("#so").onclick = () => { seekSlide(f, 1); $("#nt").innerHTML = ""; }; } } }
      if (!selectedSlide && cur >= total && total > 0) done = true;
      clearTimeout(saveT); saveT = setTimeout(() => save(false), 1200);
    } else if (d.type === "aimers:answer") { api("lesson_answer", { part_id: partId, slide_no: d.slide, concept: d.concept, correct: d.correct }).catch(() => {}); }
    else if (d.type === "aimers:done") { done = true; save(true); toast("Lesson finished. Well done!"); }
  };
  addEventListener("message", onMsg); const tick = setInterval(() => save(false), 60000), leave = () => save(false); addEventListener("pagehide", leave);
  const leaveSlide = () => { if (location.hash !== routeAtStart) stop(); };
  addEventListener("hashchange", leaveSlide);
  stopListening = () => { removeEventListener("message", onMsg); removeEventListener("pagehide", leave); removeEventListener("hashchange", leaveSlide); clearInterval(tick); clearTimeout(saveT); save(false); };
}
