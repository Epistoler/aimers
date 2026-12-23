// Student screens: Home, the lesson library, and the lesson player with "Practice this slide" and "Ask a doubt".
import { S, esc, need, api, toast, route, query, $ } from "./core.js";
import { view } from "./shell.js";
import { setReader, seekReader } from "./reader.js";
import { tutorMarkup, mountTutor } from "./tutor.js";
import { soundControls, studyCue } from "./study-audio.js";
import { icon } from "./icons.js";
import { is3DLessonHtml, loadPlayer3D, REVIEW_SAMPLES, fetchReviewSample } from "./scene3d-loader.js";
const requestedSlide = () => Math.max(0, Math.floor(Number(query().get("slide")) || 0));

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
    const part = need(await S.sb.from("parts").select("id,title,html,slide_texts").eq("id", match[2])
      .eq("chapter_id", match[1]).eq("status", "published").maybeSingle());
    if (location.hash !== routeAtStart) return;
    if (!part) throw Error("Only published lessons are available in preview.");
    openReader(part, match[1], null, true);
  });
  route(/^\/preview\/samples$/, () => showReviewSamples());
  route(/^\/preview\/samples\/([\w-]+)$/, (m) => openReviewSample(m[1]));
}

async function showReviewSamples() {
  stop();
  view(`<section class="study-focus lesson-shelf aimers-study-library" aria-label="3D lesson review samples">
    <a class="study-back" href="#/preview" aria-label="Back to student preview">${icon("arrow-left")}</a>
    <p class="study-eyebrow">Teacher preview · Unpublished samples</p>
    <h1>3D lesson samples</h1>
    <p class="mut">These drafts run inside the exact shared 3D player students receive after approval. They remain unpublished until you schedule and approve them in Teacher AIMERS.</p>
    <div class="study-options study-shelf">${REVIEW_SAMPLES.map((s) =>
      `<a class="aimers-library-row" href="#/preview/samples/${encodeURIComponent(s.slug)}"><span class="aimers-library-icon">${icon(subjectIcon(s.subject))}</span><span><strong>${esc(s.title)}</strong><small>${esc(s.subject)} · Unpublished ${s.kind === "draft" ? "generated draft" : "sample"}</small></span>${icon("arrow-right")}</a>`
    ).join("")}</div>
  </section>`);
}

async function openReviewSample(slug) {
  stop();
  view('<p class="mut">Loading 3D review sample…</p>');
  const routeAtOpen = location.hash;
  const [{ mountLesson3D }, doc] = await Promise.all([loadPlayer3D(), fetchReviewSample(slug)]);
  if (location.hash !== routeAtOpen) return;
  const sourceInfo = doc.sourceRef ? `<details class="study-details" style="margin:6px 12px"><summary>Source · ${esc(doc.sourceRef)}</summary>${doc.sourceAnchor ? `<p class="small">${esc(doc.sourceAnchor)}</p>` : ""}</details>` : "";
  const host = view(`${sourceInfo}<div class="p3-host"></div>`).lastElementChild;
  const shell = host.closest(".study-shell");
  shell?.classList.add("reading");
  const player = mountLesson3D(host, doc, {
    preview: true,
    previewBadge: "Review sample · Unpublished",
    backLabel: "Back to samples",
    cloudClient: null,
    onBack: () => { location.hash = "#/preview/samples"; },
  });
  const onLeave = () => { if (location.hash !== routeAtOpen) stop(); };
  addEventListener("hashchange", onLeave);
  stopListening = () => {
    removeEventListener("hashchange", onLeave);
    player.dispose();
    shell?.classList.remove("reading");
  };
}
let stopListening = null; const stop = () => { if (stopListening) { stopListening(); stopListening = null; } };
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const LVL = { Secure: "s", Developing: "d", Reteach: "r" };
const status = (pr, p) => (!pr ? ["Not started", "w"] : pr.done ? ["Done", ""] : ["In progress · slide " + pr.last_slide + (p && p.n_slides ? " of " + p.n_slides : ""), "w"]);
const subjectIcon = name => ({
  Mathematics: "calculator", Science: "flask-conical", "Social Science": "globe",
})[name] || "book-open-text";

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
  view(`<section class="study-focus lesson-shelf aimers-study-library" aria-label="Lessons">
    ${subject ? `<a class="study-back" href="#${prefix}/learn" aria-label="All subjects">${icon("arrow-left")}</a>` : ""}
    ${preview ? '<p class="study-eyebrow">Read-only student preview</p>' : ""}
    <h1>${subject ? esc(subject.name) : "Choose a subject"}</h1>
    <div class="study-options study-shelf">${choices.map(choice => {
      if (!subject) {
        const count = chapters.filter(chapter => chapter.subject_id === choice.id && available.has(chapter.id)).length;
        return `<a class="aimers-library-row" href="#${prefix}/learn/subject/${encodeURIComponent(choice.id)}"><span class="aimers-library-icon">${icon(subjectIcon(choice.name))}</span><span><strong>${esc(choice.name)}</strong><small>${count ? plural(count, "chapter") : "No published lessons yet"}</small></span>${icon("arrow-right")}</a>`;
      }
      const chapterParts = parts.filter(part => part.chapter_id === choice.id);
      const completed = chapterParts.filter(part => done.has(part.id)).length;
      const summary = !chapterParts.length ? "Awaiting publication" : preview ? plural(chapterParts.length, "lesson part") : `${completed} of ${plural(chapterParts.length, "lesson part")} complete`;
      return `<a class="aimers-library-row" href="#${prefix}/learn/${encodeURIComponent(choice.id)}"><span class="aimers-library-icon">${icon(chapterParts.length ? "book-open-text" : "lock")}</span><span><strong>${esc(choice.title)}</strong><small>Chapter ${esc(choice.number)} · ${summary}</small></span>${icon("arrow-right")}</a>`;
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
  const nextPart = parts.find(part => !progressByPart.get(part.id)?.done);
  const topics = concepts.map(concept => {
    const recorded = levelByConcept.get(concept.id);
    const level = recorded?.pct != null ? esc(recorded.level) + " · " + esc(recorded.pct) + "%" : "No assessment data yet";
    return "<li>" + esc(concept.name) + (preview ? "" : "<small>" + level + "</small>") + "</li>";
  }).join("");
  const lessons = parts.map(part => {
    const recorded = progressByPart.get(part.id);
    const slideTexts = Array.isArray(part.slide_texts) ? part.slide_texts : [];
    const slideCount = Math.max(1, Number(part.n_slides) || slideTexts.length);
    const link = "#" + prefix + "/learn/" + encodeURIComponent(id) + "/" + encodeURIComponent(part.id);
    const state = recorded?.done ? "done" : nextPart?.id === part.id && !preview ? "current" : "ready";
    const symbol = state === "done" ? "check" : state === "current" ? "play" : "book-open-text";
    const step = `<a class="aimers-trail-node ${state}" href="${link}" aria-label="${esc(part.title)}">${icon(symbol)}</a>`;
    const slides = Array.from({length: slideCount}, (_, i) => {
      const number = i + 1;
      const title = String(slideTexts[i] || "").trim().split("\n")[0];
      const name = title && title.length <= 90 ? " · " + esc(title) : "";
      const lastOpened = recorded?.last_slide === number ? "<small>Last opened</small>" : "";
      return '<li><a href="' + link + "?slide=" + number + '"><span aria-hidden="true"></span>Topic ' + number + name + "</a>" + lastOpened + "</li>";
    }).join("");
    const completion = preview ? plural(slideCount, "topic") : esc(status(recorded, part)[0]);
    return `<li>${step}<div class="aimers-trail-label"><a href="${link}"><strong>${esc(part.title)}</strong></a><small>${completion}</small>
      ${slideCount > 1 ? `<details><summary>Topics</summary><ol>${slides}</ol></details>` : ""}</div></li>`;
  }).join("");
  const back = "#" + prefix + "/learn/subject/" + encodeURIComponent(chapter.subject_id);
  const tally = !preview && parts.length ? '<p class="mut">' + completed + " of " + plural(parts.length, "lesson part") + " complete</p>" : "";
  const topicBranch = topics && !preview ? `<details class="aimers-topic-levels"><summary>Topic levels</summary><ul>${topics}</ul></details>` : "";
  const lessonBranch = lessons ? `<ol class="aimers-trail" aria-label="Published lessons">${lessons}</ol>` : '<p class="mut">Your teacher hasn’t published a lesson in this chapter yet.</p>';
  view(`<section class="study-focus lesson-shelf aimers-study-library"><a class="study-back" href="${back}" aria-label="Back to subject">${icon("arrow-left")}</a>
    ${preview ? '<p class="study-eyebrow">Read-only student preview</p>' : ""}<h1>${esc(chapter.title)}</h1>${tally}${lessonBranch}${topicBranch}</section>`);
}

async function player(chId, partId) {
  stop(); view('<p class="mut">Loading…</p>');
  const origin = location.hash;
  const [part, previous] = (await Promise.all([
    S.sb.from("parts").select("id,title,html,slide_texts").eq("id", partId).eq("chapter_id", chId).eq("status", "published").maybeSingle(),
    S.sb.from("part_progress").select("last_slide,done,seconds").eq("user_id", S.user.id).eq("part_id", partId).maybeSingle(),
  ])).map(need);
  if (location.hash !== origin) return;
  if (!part) throw new Error("This lesson is not available.");
  openReader(part, chId, previous);
}

function openReader(part, chapterId, previous, preview = false) {
  if (is3DLessonHtml(part.html)) {
    open3DReader(part, chapterId, previous, preview);
    return;
  }
  const prefix = preview ? "/preview" : "";
  const destination = requestedSlide() || previous?.last_slide || 1;
  let index = 1, total = 1, topic = "", excerpt = "", reported = false, started = false;
  let done = Boolean(previous?.done), seconds = previous?.seconds || 0, lastTime = Date.now(), saveTimer;
  const routeAtOpen = location.hash;
  const root = view(`<section class="lesson-reader">
    <header class="reader-chrome">
      <div class="reader-line">
        <a href="#${prefix}/learn/${encodeURIComponent(chapterId)}" aria-label="Back to chapter">${icon("arrow-left")}</a>
        <h1>${esc(part.title)}</h1>
        <label class="study-sr" for="reader-topics">Jump to topic</label>
        <select id="reader-topics" hidden><option>Topics</option></select>
        ${soundControls()}
        ${preview ? '<span class="reader-preview">Preview</span>' : `<button id="reader-done" class="scene-icon" aria-label="Mark lesson complete" title="Mark lesson complete">${icon("check")}</button>`}
      </div>
      <progress id="reader-progress" aria-label="Reading position" value="1" max="1"></progress>
    </header>
    <div class="reader-stage">
      <aside class="reader-margin" aria-label="Lesson conversation">${tutorMarkup(preview)}</aside>
      <iframe id="reader-frame" title="${esc(part.title)}"></iframe>
    </div>
  </section>`).firstElementChild;
  const shell = root.closest(".study-shell");
  shell.classList.add("reading");
  const frame = $("#reader-frame", root);
  const meter = $("#reader-progress", root);
  const outline = $("#reader-topics", root);
  const finish = $("#reader-done", root);
  const tutor = mountTutor(root.querySelector(".lesson-helper"), () => ({
    part_id: part.id, slide_no: index, page: "learn",
    label: topic || part.title,
  }), () => part.slide_texts?.length >= total && part.slide_texts[index - 1] ? "" : excerpt);
  outline.onchange = () => { if (outline.value) seekReader(frame, Number(outline.value)); };
  if (finish) { finish.disabled = done; finish.classList.toggle("lesson-complete", done); finish.onclick = () => complete(); }

  async function save(showError = false) {
    if (preview || !reported) return false;
    const now = Date.now();
    seconds += Math.round((now - lastTime) / 1000);
    lastTime = now;
    try {
      need(await S.sb.from("part_progress").upsert({
        user_id: S.user.id, part_id: part.id, last_slide: index, done, seconds, updated_at: new Date().toISOString(),
      }, {onConflict: "user_id,part_id"}));
      return true;
    } catch {
      if (showError) toast("Your progress could not be saved.", "bad");
      return false;
    }
  }

  async function complete() {
    if (done || !reported || preview) return;
    done = true;
    finish.disabled = true;
    clearTimeout(saveTimer);
    if (await save(true)) {
      finish.classList.add("lesson-complete");
      studyCue("finish");
      toast("Lesson complete");
    } else {
      done = false;
      if (finish.isConnected) finish.disabled = false;
    }
  }

  function receive(event) {
    const data = event.data;
    if (event.source !== frame.contentWindow || !data || typeof data.type !== "string") return;
    if (data.type === "aimers:outline" && Array.isArray(data.topics)) {
      outline.replaceChildren(new Option("Topics", ""), ...data.topics.slice(0, 160)
        .map((name, i) => new Option(String(name || "Topic " + (i + 1)).slice(0, 130), String(i + 1))));
      outline.hidden = outline.options.length < 3;
    } else if (data.type === "aimers:location" && Number.isInteger(data.index) && Number.isInteger(data.total) &&
        data.index > 0 && data.index <= data.total && data.total <= 500) {
      const changed = index !== data.index;
      index = data.index;
      total = data.total;
      topic = String(data.topic || "").slice(0, 130);
      excerpt = String(data.excerpt || "").slice(0, 820);
      meter.max = total;
      meter.value = index;
      meter.title = `Topic ${index} of ${total}`;
      if (!outline.hidden) outline.value = String(index);
      tutor();
      if (!started) {
        started = true;
        if (destination > 1 && destination <= total) { seekReader(frame, destination); return; }
      }
      if (!preview && (changed || !reported)) {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => save(), 700);
      }
      reported = true;
    } else if (!preview && data.type === "aimers:answer") {
      studyCue(data.correct === true ? "clear" : "retry");
      api("lesson_answer", {part_id: part.id, slide_no: index, concept: String(data.concept).slice(0, 160), correct: data.correct === true}).catch(() => {});
    } else if (!preview && data.type === "aimers:done") complete();
  }
  function onLeave() {
    if (location.hash !== routeAtOpen) stop();
  }
  const onPageHide = () => save();
  addEventListener("message", receive);
  addEventListener("pagehide", onPageHide);
  addEventListener("hashchange", onLeave);
  stopListening = () => {
    removeEventListener("message", receive);
    removeEventListener("pagehide", onPageHide);
    removeEventListener("hashchange", onLeave);
    clearTimeout(saveTimer);
    shell.classList.remove("reading");
    save();
  };
  setReader(frame, part.html);
}

async function open3DReader(part, chapterId, previous, preview = false) {
  const prefix = preview ? "/preview" : "";
  const routeAtOpen = location.hash;
  const startIndex = Math.max(0, (requestedSlide() || previous?.last_slide || 1) - 1);
  let seconds = previous?.seconds || 0, lastTime = Date.now(), lastSlide = startIndex + 1, done = Boolean(previous?.done);
  view('<p class="mut">Loading 3D lesson…</p>');
  const { core, mountLesson3D } = await loadPlayer3D();
  if (location.hash !== routeAtOpen) return;
  const doc = core.extractEnvelope(part.html);
  if (!doc) throw new Error("This 3D lesson payload could not be read.");
  const sourceInfo = doc.sourceRef ? `<details class="study-details" style="margin:6px 12px"><summary>Source · ${esc(doc.sourceRef)}</summary>${doc.sourceAnchor ? `<p class="small">${esc(doc.sourceAnchor)}</p>` : ""}</details>` : "";
  const host = view(`${sourceInfo}<div class="p3-host"></div>`).lastElementChild;
  const shell = host.closest(".study-shell");
  shell?.classList.add("reading");

  async function saveProgress(slideNo, finished = false) {
    if (preview) return;
    const now = Date.now();
    seconds += Math.round((now - lastTime) / 1000);
    lastTime = now;
    lastSlide = slideNo;
    if (finished) done = true;
    try {
      need(await S.sb.from("part_progress").upsert({
        user_id: S.user.id, part_id: part.id, last_slide: lastSlide, done, seconds, updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,part_id" }));
    } catch { /* silent background save matching legacy reader */ }
  }

  const player = mountLesson3D(host, doc, {
    preview,
    previewBadge: "Preview",
    chapterId,
    partId: part.id,
    startIndex,
    cloudClient: preview ? null : { sb: S.sb, api },
    backLabel: "Back to chapter",
    onBack: () => { location.hash = `#${prefix}/learn/${encodeURIComponent(chapterId)}`; },
    onProgress: ({ slideNo, done: isDone }) => { saveProgress(slideNo, isDone); },
    onAnswer: ({ concept, slideNo, correct }) => {
      studyCue(correct ? "clear" : "retry");
      api("lesson_answer", { part_id: part.id, slide_no: slideNo, concept: String(concept || doc.concept).slice(0, 160), correct: correct === true }).catch(() => {});
    },
    onComplete: ({ total }) => {
      studyCue("finish");
      saveProgress(total, true);
      toast("Lesson complete");
    },
  });

  const onLeave = () => { if (location.hash !== routeAtOpen) stop(); };
  const onPageHide = () => saveProgress(lastSlide, done);
  addEventListener("hashchange", onLeave);
  addEventListener("pagehide", onPageHide);
  stopListening = () => {
    removeEventListener("hashchange", onLeave);
    removeEventListener("pagehide", onPageHide);
    player.dispose();
    shell?.classList.remove("reading");
    saveProgress(lastSlide, done);
  };
}
