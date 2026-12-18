import { S, esc, need, route } from "./core.js";
import { icon } from "./icons.js";
import { view } from "./shell.js";
import { tutorMarkup, mountTutor } from "./tutor.js";
import { evaluateItem, guideFor } from "./cbse-guide.js";
import { loadRewards } from "./rewards.js";
import { studyCue, syncStudyAudio } from "./study-audio.js";

const bookPortal = "https://ncert.nic.in/textbook.php?ln=en";
const state = new Map();
const chapterLink = (prefix, id) => `#${prefix}/learn/${encodeURIComponent(id)}`;
const empty = {data: []};
const subjectLooks = {
  mathematics: {tone:"amber", symbol:"calculator"},
  science: {tone:"mint", symbol:"flask-conical"},
  "social-science": {tone:"blue", symbol:"globe"},
  english: {tone:"lilac", symbol:"book-open-text"},
};

function evidence(rows) {
  const totals = rows.reduce((acc, row) => {
    acc.marks += Number(row.marks) || 0;
    acc.max += Number(row.max_marks) || 0;
    acc.answers += Number(row.n) || 0;
    return acc;
  }, {marks:0, max:0, answers:0});
  return totals.max ? `${Math.round(100 * totals.marks / totals.max)}% · ${totals.answers} recorded answers` : "No assessment evidence yet";
}

function display(title, text) {
  return view(`<section class="guided-map">
    <h1>${esc(title)}</h1><p class="guided-status" role="status">${esc(text)}</p><div data-map></div>
  </section>`).firstElementChild;
}

async function library(prefix, subjectId) {
  const root = display("The study path", "Loading the textbook map…");
  const [subjects, chapters, links, published, levels] = (await Promise.all([
    S.sb.from("subjects").select("id,name").order("position"),
    S.sb.from("chapters").select("id,title,number,subject_id").order("number"),
    S.sb.from("academic_document_chapters").select("chapter_id,academic_documents!inner(id)").eq("academic_documents.document_type", "textbook_pdf").eq("academic_documents.status", "published"),
    S.sb.from("parts").select("chapter_id").eq("status", "published"),
    prefix || !subjectId ? empty : S.sb.from("v_concept_level").select("chapter_id,n,marks,max_marks").eq("user_id", S.user.id),
  ])).map(need);
  if (!root.isConnected) return;
  const subject = subjects.find(s => s.id === subjectId);
  if (subjectId && !subject) throw Error("Subject unavailable.");
  const covered = new Set(links.map(link => link.chapter_id));
  const hasLessons = new Set(published.map(part => part.chapter_id));
  const canStudy = chapter => guideFor(chapter) || hasLessons.has(chapter.id);
  root.querySelector("h1").textContent = subject?.name || "Choose a subject";
  root.querySelector("[role=status]").textContent = "";
  root.querySelector("[data-map]").innerHTML = `${subject ? `<a class="study-back" href="#${prefix}/learn" aria-label="All subjects">${icon("arrow-left")}</a>` : ""}
    ${prefix ? "" : '<details class="student-moments trail-rewards" hidden></details>'}`;
  if (subject) {
    root.dataset.tone = subjectLook(subject).tone;
    const units = chapters.filter(chapter => chapter.subject_id === subject.id);
    const playable = units.filter(canStudy);
    const resumed = playable.find(chapter => state.get(`${S.user.id}:${prefix}:${chapter.id}`)?.visited);
    const featured = resumed || playable[0];
    root.querySelector("[data-map]").insertAdjacentHTML("beforeend", `
      ${featured ? `<a class="trail-feature" href="${chapterLink(prefix,featured.id)}">
        <span class="trail-emblem">${icon("play")}</span>
        <span><small>${resumed ? "Continue guided study" : "Start guided study"}</small><strong>${esc(featured.title)}</strong></span>
        ${icon("arrow-right")}</a>` : ""}
      <div class="chapter-index">
        <h2>Chapters</h2>
        ${units.length ? `<ol>${units.map(chapter => {
          const data = levels.filter(level => level.chapter_id === chapter.id);
          const assessed = data.some(level => Number(level.max_marks) > 0);
          const format = canStudy(chapter) ? "Guided path" : covered.has(chapter.id) ? "Textbook" : "NCERT library";
          return `<li><a href="${chapterLink(prefix,chapter.id)}">
            <span class="chapter-number" aria-hidden="true">${esc(String(chapter.number).padStart(2,"0"))}</span>
            <span><strong>${esc(chapter.title)}</strong>${assessed ? `<small>${esc(evidence(data))}</small>` : ""}</span>
            <span class="chapter-format${canStudy(chapter) ? " is-guided" : ""}">${esc(format)}</span>${icon("arrow-up-right")}
          </a></li>`;
        }).join("")}</ol>` : "<p>Chapters will appear here when they are added.</p>"}
      </div>`);
  } else {
    root.querySelector("[data-map]").insertAdjacentHTML("beforeend", `<ul class="subject-map">${subjects.map(subject => {
      const units = chapters.filter(chapter => chapter.subject_id === subject.id);
      const look = subjectLook(subject);
      const playable = units.filter(canStudy).length;
      return `<li data-tone="${look.tone}">
        <a href="#${prefix}/learn/subject/${encodeURIComponent(subject.id)}">
          <span class="trail-emblem">${icon(look.symbol)}</span>
          <span><strong>${esc(subject.name)}</strong><small>${units.length} ${units.length === 1 ? "chapter" : "chapters"}${playable ? ` · ${playable} guided` : ""}</small></span>
          ${icon("arrow-up-right")}
        </a></li>`;
    }).join("")}</ul>`);
  }
  loadRewards(root.querySelector(".trail-rewards"));
}

function subjectLook(subject) {
  return subjectLooks[subject.id] ??
    subjectLooks[Object.keys(subjectLooks).find(key => subject.name.toLowerCase().startsWith(key.replace("-", " ")))] ??
    {tone:"mint", symbol:"book-open-text"};
}

async function chapter(prefix,id) {
  const root = display("Chapter", "Opening the learning path…");
  const [entry, sources, topics, levels, published, historical] = (await Promise.all([
    S.sb.from("chapters").select("id,title,subject_id").eq("id",id).maybeSingle(),
    S.sb.from("academic_document_chapters").select("relation_type,academic_documents!inner(id,title,bucket_id,object_path)")
      .eq("chapter_id",id).eq("academic_documents.document_type","textbook_pdf").eq("academic_documents.status","published").order("position"),
    S.sb.from("concepts").select("id,name").eq("chapter_id",id).order("position"),
    prefix ? empty : S.sb.from("v_concept_level").select("concept_id,pct,n,marks,max_marks,level").eq("chapter_id",id).eq("user_id",S.user.id),
    S.sb.from("parts").select("id,title,n_slides,slide_texts").eq("chapter_id",id).eq("status","published").order("position"),
    prefix ? empty : S.sb.from("part_progress").select("part_id,last_slide,done").eq("user_id",S.user.id),
  ])).map(need);
  if (!root.isConnected) return;
  if (!entry) throw Error("Chapter unavailable.");
  if (root.querySelector(".guided-status")) root.querySelector(".guided-status").textContent = "";
  const guide = guideFor(entry);
  const fallback = sources.length ? "" : `<a href="${bookPortal}" target="_blank" rel="noopener">Find the textbook on NCERT ${icon("arrow-up-right")}</a>`;
  const documents = sources.map(row => row.academic_documents).filter(Boolean);
  const learning = guide?.stops || topics.map(topic => ({title:topic.name,
    note: "Read this topic in the textbook and use the tutor when you have a question."}));
  const units = guide?.units || (topics.length && !published.length ? [{title:entry.title,steps:topics.map((_, index) => index)}] : []);
  const recordedProgress = new Map(historical.map(record => [record.part_id, record]));
  const preview = Boolean(prefix);
  root.querySelector("h1").textContent = entry.title;
  root.querySelector(".guided-status").textContent = preview ? "Student preview" : evidence(levels);
  root.querySelector("[data-map]").innerHTML = `<a class="study-back" href="#${prefix}/learn/subject/${encodeURIComponent(entry.subject_id)}" aria-label="Back to subject">${icon("arrow-left")}</a>
    <details class="guided-sources"><summary>${guide ? "Textbook and marking reference" : "NCERT textbook"}</summary>
      ${documents.map((d,i) => `<button class="flow-action" type="button" data-book="${i}">${esc(d.title)} ${icon("arrow-up-right")}</button>`).join("")}
      ${fallback}
      ${guide ? `<a class="flow-action" href="${guide.scheme}" target="_blank" rel="noopener">CBSE marking reference ${icon("arrow-up-right")}</a>` : ""}
      <p role="status"></p><div data-book-view></div>
    </details>
    ${preview ? "" : '<details class="student-moments trail-rewards" hidden></details>'}
    <div class="chapter-trail">
      ${units.length || published.length ? `<ol class="lesson-trail">
        ${units.map(unit => `<li><button class="trail-unit" type="button" data-unit="${unit.steps[0]}">
          <span class="trail-orb" data-trail-symbol></span><span><strong>${esc(unit.title)}</strong><small>${unit.steps.length} ${unit.steps.length === 1 ? "step" : "steps"}</small></span></button>
          <ol class="trail-steps">${unit.steps.map(i => {
            const recorded = !guide && levels.find(row => row.concept_id === topics[i].id);
            return `<li><button type="button" data-stop="${i}"><span class="trail-dot" data-trail-symbol></span>
              <span>${esc(learning[i].title)}${recorded?.pct != null ? `<small>${esc(recorded.level)} · ${esc(recorded.pct)}%</small>` : ""}</span>
              <small class="trail-state" data-trail-state></small></button></li>`;
          }).join("")}</ol></li>`).join("")}
        ${published.map(part => {
          const url = `${chapterLink(prefix,id)}/${encodeURIComponent(part.id)}`;
          const record = recordedProgress.get(part.id);
          const contexts = Array.isArray(part.slide_texts) ? part.slide_texts : [];
          const count = Math.min(160, Math.max(Number(part.n_slides) || 0, contexts.length));
          return `<li><a class="trail-unit${record?.done ? " done" : ""}" href="${url}"><span class="trail-orb">${icon(record?.done ? "check" : "book-open-text")}</span>
            <span><strong>${esc(part.title)}</strong><small>${record?.done ? "Completed" : "Published lesson"}</small></span></a>
            ${count > 1 ? `<ol class="trail-steps">${Array.from({length:count},(_,i) => {
              const title = String(contexts[i] || "").trim().split("\n")[0];
              return `<li><a href="${url}?slide=${i+1}" class="${record?.last_slide === i+1 ? "last-read" : ""}">
                <span class="trail-dot" aria-hidden="true"></span>${esc(title && title.length <= 110 ? title : `Step ${i+1}`)}
              </a></li>`;
            }).join("")}</ol>` : ""}</li>`;
        }).join("")}
      </ol>` : "<p>Start with the textbook. Lesson steps appear here when they are published.</p>"}
    </div>
    <div class="guided-stage" hidden></div>
    <div class="guided-tutor">${tutorMarkup(preview)}</div>`;

  root.querySelectorAll("[data-book]").forEach(button => {
    button.onclick = async () => {
      const source = documents[Number(button.dataset.book)];
      const message = root.querySelector(".guided-sources p");
      button.disabled = true;
      message.textContent = "Opening the textbook…";
      try {
        const signed = need(await S.sb.storage.from(source.bucket_id).createSignedUrl(source.object_path, 600));
        if (!root.isConnected) return;
        const pdf = document.createElement("iframe");
        pdf.title = source.title;
        pdf.src = signed.signedUrl;
        const open = document.createElement("a");
        open.href = signed.signedUrl;
        open.textContent = "Open PDF in a new tab";
        open.target = "_blank";
        open.rel = "noopener";
        root.querySelector("[data-book-view]").replaceChildren(open,pdf);
        message.textContent = "";
      } catch (error) { if (root.isConnected) message.textContent = error.message; }
      finally { button.disabled = false; }
    };
  });

  loadRewards(root.querySelector(".trail-rewards"));
  const helper = root.querySelector(".lesson-helper");
  const stage = root.querySelector(".guided-stage");
  const trail = root.querySelector(".chapter-trail");
  const key = `${S.user.id}:${prefix}:${id}`;
  const progress = state.get(key) || {reached:0, current:0, done:new Set(), tried:new Set(), streak:0, visited:false};
  state.set(key,progress);
  let current = progress.current;
  let attempt = 0;
  const refreshContext = mountTutor(helper, () => ({chapter_id:id, page:"learn",
    label:learning[current]?.title || entry.title}), () => guide ? learning[current]?.note || "" : "",
    () => [...(guide ? learning.map(stop => ({title:stop.title, text:stop.note})) : []),
      ...published.flatMap(part => (Array.isArray(part.slide_texts) ? part.slide_texts : [])
        .map(passage => ({title:part.title,text:String(passage).slice(0,1200)})))]);

  function updateTrail() {
    root.querySelectorAll("[data-stop],[data-unit]").forEach(button => {
      const unit = button.hasAttribute("data-unit") && units.find(unit => unit.steps[0] === Number(button.dataset.unit));
      const index = unit ? unit.steps.find(step => !progress.done.has(step)) ?? unit.steps[0] : Number(button.dataset.stop);
      const complete = unit ? unit.steps.every(step => progress.done.has(step)) : progress.done.has(index);
      const next = Boolean(guide && !complete && index === progress.reached);
      button.dataset.openStep = index;
      button.disabled = Boolean(guide && index > progress.reached);
      button.setAttribute("aria-current", !unit && next ? "step" : "false");
      button.classList.toggle("is-next", next);
      button.classList.toggle("done", complete);
      button.querySelector("[data-trail-symbol]").innerHTML = icon(complete ? "check" : button.disabled ? "lock" :
        next ? "play" : unit ? "book-open-text" : "pencil-line");
      const label = button.querySelector("[data-trail-state]");
      if (label) label.textContent = complete ? "Done" : button.disabled ? "Locked" : next ? "Up next" : "";
    });
    const status = [];
    if (preview) status.push("Student preview");
    else if (levels.some(level => Number(level.max_marks) > 0)) status.push(evidence(levels));
    if (guide) status.push(`${progress.done.size} of ${learning.length} steps complete this session`);
    root.querySelector(".guided-status").textContent = status.join(" · ");
  }

  function showStop(index, moveFocus = false) {
    if (!learning[index] || (guide && index > progress.reached)) return;
    current = index;
    progress.current = index;
    progress.visited = true;
    attempt = 0;
    const stop = learning[index];
    trail.hidden = true;
    stage.hidden = false;
    syncStudyAudio();
    stage.innerHTML = `<div class="guided-scene">
      <button type="button" class="flow-action" data-back-trail>${icon("arrow-left")} Chapter path</button>
      ${stop.visual ? `<p class="guided-visual" aria-hidden="true">${esc(stop.visual)}</p>` : ""}
      <h2 tabindex="-1">${esc(stop.title)}</h2><p>${esc(stop.note)}</p>
      <p class="guided-cue" role="status"></p>
      <section class="guided-checkpoint"></section>
    </div>`;
    stage.querySelector("[data-back-trail]").onclick = () => {
      stage.hidden = true;
      trail.hidden = false;
      syncStudyAudio();
      root.querySelector(`[data-stop="${current}"]`)?.focus();
    };
    if (guide) showCheckpoint();
    refreshContext();
    updateTrail();
    if (moveFocus) stage.querySelector("h2").focus({preventScroll: true});
    if (moveFocus) stage.scrollIntoView({block:"start"});
  }

  function showCheckpoint(missed = -1, focus = false) {
    const coach = stage.querySelector(".guided-checkpoint");
    const currentStop = current;
    const question = guide.stops[currentStop].question(attempt);
    const item = missed >= 0 && question.points[missed] ? {...question, points:[question.points[missed]]} : question;
    coach.innerHTML = `<h3>${missed >= 0 ? "Focused retry" : "Checkpoint"}</h3><p>${esc(item.prompt)}</p>
      <form class="guided-marking">${item.points.map((point,i) => `<label>${esc(point.label)}
        ${point.options ? `<select name="point${i}" required><option value="">Choose an answer</option>${point.options.map((option,n) =>
          `<option value="${n}">${esc(option)}</option>`).join("")}</select>` :
          `<input name="point${i}" required maxlength="40" autocomplete="off">`}</label>`).join("")}
        <button class="flow-action" type="submit">Check my work</button>
      </form><div data-marking role="status"></div><div class="flow-strip" data-next></div>`;
    const form = coach.querySelector("form");
    const feedback = coach.querySelector("[data-marking]");
    coach.querySelector("h3").setAttribute("tabindex","-1");
    if (focus) coach.querySelector("h3").focus();
    form.onsubmit = event => {
      event.preventDefault();
      const inputs = new FormData(form);
      const result = evaluateItem(item,item.points.map((_,i) => inputs.get("point"+i)));
      if (!result.accepted) {
        feedback.textContent = "Give an answer in each field. For two roots, separate the numbers with a comma.";
        return;
      }
      form.querySelector('[type="submit"]').disabled = true;
      const mastered = result.score === result.total;
      const cleared = mastered && missed < 0;
      const firstClear = cleared && !progress.done.has(currentStop);
      if (!progress.tried.has(currentStop)) {
        progress.tried.add(currentStop);
        progress.streak = cleared ? progress.streak + 1 : 0;
      }
      if (cleared) {
        progress.done.add(currentStop);
        progress.reached = Math.max(progress.reached, currentStop + 1);
      }
      const finished = firstClear && progress.done.size === learning.length;
      studyCue(finished ? "finish" : mastered ? "clear" : "retry");
      updateTrail();
      feedback.innerHTML = `<p class="${mastered ? "guided-win" : ""}">${mastered ? "Nicely done." : "Good effort. Here’s what to revisit."} ${result.score} / ${result.total} practice marks.</p>
        <ul>${result.points.map(point => `<li>${esc(point.label)} · ${point.earned}/${point.marks}${point.correct ? "" : `<br>${esc(point.hint)}`}</li>`).join("")}</ul>`;
      const cue = stage.querySelector(".guided-cue");
      cue.textContent = finished ? "Chapter trail complete!" : cleared ?
        `Checkpoint cleared!${progress.streak > 1 ? ` · ${progress.streak} first-try steps in a row` : ""}` :
        mastered ? "You got it. Try the full checkpoint to unlock the next step." :
        "Try the missed skill to unlock the next step.";
      if (firstClear && matchMedia("(prefers-reduced-motion: no-preference)").matches) {
        const celebration = document.createElement("span");
        celebration.className = finished ? "trail-celebration is-finish" : "trail-celebration";
        celebration.setAttribute("aria-hidden","true");
        celebration.innerHTML = icon(finished ? "award" : "sparkles") + icon("sparkles") + icon("check");
        cue.append(celebration);
        celebration.addEventListener("animationend", () => celebration.remove(), {once:true});
      }
      const next = coach.querySelector("[data-next]");
      const retry = cleared ? "Try a related question" : mastered ? "Retry full checkpoint" : "Practise the missed skill";
      const unlocked = progress.done.has(currentStop);
      next.innerHTML = `<button class="flow-action" type="button" data-try>${retry}</button>` +
        (unlocked && currentStop + 1 < learning.length ? `<button class="flow-action trail-advance" type="button" data-continue>Next topic ${icon("arrow-right")}</button>` :
          finished ? '<button class="flow-action trail-advance" type="button" data-return>Return to chapter path</button>' : "");
      next.querySelector("[data-try]").onclick = () => {
        attempt++;
        const weakPoint = mastered ? -1 : missed >= 0 ? missed : result.points.findIndex(point => !point.correct);
        showCheckpoint(weakPoint,true);
      };
      const advance = next.querySelector("[data-continue]");
      if (advance) advance.onclick = () => {
        studyCue("open");
        showStop(currentStop + 1, true);
      };
      const back = next.querySelector("[data-return]");
      if (back) back.onclick = () => stage.querySelector("[data-back-trail]").click();
    };
  }

  root.querySelectorAll("[data-stop],[data-unit]").forEach(button => {
    button.onclick = () => {
      studyCue("open");
      showStop(Number(button.dataset.openStep),true);
    };
  });
  updateTrail();
}

export function registerStudyPath(preview = false) {
  const prefix = preview ? "/preview" : "";
  route(new RegExp(`^${prefix}/learn$`), () => library(prefix));
  route(new RegExp(`^${prefix}/learn/subject/([\\w-]+)$`), m => library(prefix,m[1]));
  route(new RegExp(`^${prefix}/learn/([\\w-]+)$`), m => chapter(prefix,m[1]));
}
