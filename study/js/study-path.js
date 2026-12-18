import { S, esc, need, route } from "./core.js";
import { icon } from "./icons.js";
import { view } from "./shell.js";
import { tutorMarkup, mountTutor } from "./tutor.js";
import { evaluateItem, guideFor } from "./cbse-guide.js";
import { loadRewards } from "./rewards.js";

const bookPortal = "https://ncert.nic.in/textbook.php?ln=en";
const state = new Map();
const chapterLink = (prefix, id) => `#${prefix}/learn/${encodeURIComponent(id)}`;
const empty = {data: []};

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
  const [subjects, chapters, links, levels] = (await Promise.all([
    S.sb.from("subjects").select("id,name").order("position"),
    S.sb.from("chapters").select("id,title,number,subject_id").order("number"),
    S.sb.from("academic_document_chapters").select("chapter_id,academic_documents!inner(id)").eq("academic_documents.document_type", "textbook_pdf").eq("academic_documents.status", "published"),
    prefix ? empty : S.sb.from("v_concept_level").select("chapter_id,n,marks,max_marks").eq("user_id", S.user.id),
  ])).map(need);
  if (!root.isConnected) return;
  const subject = subjects.find(s => s.id === subjectId);
  if (subjectId && !subject) throw Error("Subject unavailable.");
  const covered = new Set(links.map(link => link.chapter_id));
  const paths = subject ? chapters.filter(chapter => chapter.subject_id === subject.id).map(chapter => ({
    href:chapterLink(prefix,chapter.id), title:chapter.title,
    status:`${covered.has(chapter.id) ? "Textbook linked" : "Textbook link pending"}${
      prefix ? "" : " · " + evidence(levels.filter(level => level.chapter_id === chapter.id))}`,
    flag:covered.has(chapter.id),
  })) : subjects.map(s => {
    const units = chapters.filter(chapter => chapter.subject_id === s.id);
    return {href:`#${prefix}/learn/subject/${encodeURIComponent(s.id)}`, title:s.name,
      status:`${units.filter(chapter => covered.has(chapter.id)).length} of ${units.length} chapters linked to textbooks`, flag:true};
  });
  root.querySelector("h1").textContent = subject?.name || "Choose a subject";
  root.querySelector("[role=status]").textContent = subject ? "Follow the chapters in order or choose where to start." : "";
  root.querySelector("[data-map]").innerHTML = `${subject ? `<a class="study-back" href="#${prefix}/learn" aria-label="All subjects">${icon("arrow-left")}</a>` : ""}
    ${prefix ? "" : '<details class="student-moments trail-rewards" hidden></details>'}
    <ol class="lesson-trail">${paths.map((item,i) => `<li class="${item.flag ? "has-source" : ""}">
      <a class="trail-unit" href="${item.href}"><span class="trail-orb" aria-hidden="true">${icon(subject ? "book-open-text" : "sparkles")}</span>
      <span><strong>${esc(item.title)}</strong><small>${esc(item.status)}</small></span></a></li>`).join("")}</ol>`;
  loadRewards(root.querySelector(".trail-rewards"));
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
    <details class="guided-sources"><summary>NCERT textbook</summary>
      ${documents.map((d,i) => `<button class="flow-action" type="button" data-book="${i}">${esc(d.title)} ${icon("arrow-up-right")}</button>`).join("")}
      ${fallback}<p role="status"></p><div data-book-view></div>
    </details>
    ${preview ? "" : '<details class="student-moments trail-rewards" hidden></details>'}
    <div class="chapter-trail">
      ${units.length || published.length ? `<ol class="lesson-trail">
        ${units.map(unit => `<li><button class="trail-unit" type="button" data-unit="${unit.steps[0]}">
          <span class="trail-orb">${icon("book-open-text")}</span><span><strong>${esc(unit.title)}</strong><small>${unit.steps.length} ${unit.steps.length === 1 ? "step" : "steps"}</small></span></button>
          <ol class="trail-steps">${unit.steps.map(i => {
            const recorded = !guide && levels.find(row => row.concept_id === topics[i].id);
            return `<li><button type="button" data-stop="${i}"><span class="trail-dot" aria-hidden="true"></span>
              <span>${esc(learning[i].title)}${recorded?.pct != null ? `<small>${esc(recorded.level)} · ${esc(recorded.pct)}%</small>` : ""}</span></button></li>`;
          }).join("")}</ol></li>`).join("")}
        ${published.map(part => {
          const url = `${chapterLink(prefix,id)}/${encodeURIComponent(part.id)}`;
          const record = recordedProgress.get(part.id);
          const contexts = Array.isArray(part.slide_texts) ? part.slide_texts : [];
          const count = Math.min(160, Math.max(Number(part.n_slides) || 0, contexts.length));
          return `<li><a class="trail-unit" href="${url}"><span class="trail-orb">${icon("book-open-text")}</span>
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
    <div class="guided-tutor">${tutorMarkup(preview)}</div>
    ${guide ? `<a class="study-back" href="${guide.scheme}" target="_blank" rel="noopener">CBSE marking reference ${icon("arrow-up-right")}</a>` : ""}`;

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
  const progress = state.get(key) || {reached:0, current:0, attempt:0, done:new Set(), wins:new Set(), streak:0};
  state.set(key,progress);
  let current = progress.current;
  const refreshContext = mountTutor(helper, () => ({chapter_id:id, page:"learn",
    label:learning[current]?.title || entry.title}), () => guide ? learning[current]?.note || "" : "",
    () => [...(guide ? learning.map(stop => ({title:stop.title, text:stop.note})) : []),
      ...published.flatMap(part => (Array.isArray(part.slide_texts) ? part.slide_texts : [])
        .map(passage => ({title:part.title,text:String(passage).slice(0,1200)})))]);

  function updateTrail() {
    root.querySelectorAll("[data-stop],[data-unit]").forEach(button => {
      const index = Number(button.dataset.stop ?? button.dataset.unit);
      button.disabled = Boolean(guide && index > progress.reached);
      button.setAttribute("aria-current", index === current ? "step" : "false");
      button.classList.toggle("done", progress.done.has(index));
    });
    root.querySelector(".guided-status").textContent = `${preview ? "Student preview" : evidence(levels)}${
      progress.done.size ? ` · ${progress.done.size} ${progress.done.size === 1 ? "step" : "steps"} this session` : ""}`;
  }

  function showStop(index, moveFocus = false) {
    if (!learning[index] || (guide && index > progress.reached)) return;
    current = index;
    progress.current = index;
    const stop = learning[index];
    trail.hidden = true;
    stage.hidden = false;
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
      root.querySelector(`[data-stop="${current}"]`)?.focus();
    };
    if (guide) showCheckpoint();
    refreshContext();
    updateTrail();
    if (moveFocus) stage.querySelector("h2").focus();
  }

  function showCheckpoint(missed = -1, focus = false) {
    const coach = stage.querySelector(".guided-checkpoint");
    const currentStop = current;
    const question = guide.stops[currentStop].question(progress.attempt);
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
      const mastered = result.score === result.total;
      if (!progress.done.has(currentStop)) progress.streak = mastered ? progress.streak + 1 : 0;
      progress.done.add(currentStop);
      if (mastered && missed < 0) progress.wins.add(currentStop);
      progress.reached = Math.max(progress.reached, currentStop + 1);
      updateTrail();
      feedback.innerHTML = `<p class="${mastered ? "guided-win" : ""}">${mastered ? "Nicely done." : "Good effort. Here’s what to revisit."} ${result.score} / ${result.total} practice marks.</p>
        <ul>${result.points.map(point => `<li>${esc(point.label)} · ${point.earned}/${point.marks}${point.correct ? "" : `<br>${esc(point.hint)}`}</li>`).join("")}</ul>`;
      stage.querySelector(".guided-cue").textContent = mastered ?
        `Checkpoint cleared!${progress.streak > 1 ? ` · ${progress.streak} first-try steps in a row` :
          progress.wins.size ? ` · ${progress.wins.size} full-mark ${progress.wins.size === 1 ? "step" : "steps"} this session` : ""}` :
        "Checkpoint attempted. Try another example or continue.";
      const next = coach.querySelector("[data-next]");
      next.innerHTML = '<button class="flow-action" type="button" data-try>Try a related question</button>' +
        (currentStop + 1 < learning.length ? '<button class="flow-action" type="button" data-continue>Next topic →</button>' : '<p>Chapter path complete for this session.</p>');
      next.querySelector("[data-try]").onclick = () => {
        progress.attempt++;
        const weakPoint = missed >= 0 && !mastered ? missed : missed < 0 ? result.points.findIndex(point => !point.correct) : -1;
        showCheckpoint(weakPoint,true);
      };
      const advance = next.querySelector("[data-continue]");
      if (advance) advance.onclick = () => showStop(currentStop + 1, true);
    };
  }

  root.querySelectorAll("[data-stop],[data-unit]").forEach(button => {
    button.onclick = () => showStop(Number(button.dataset.stop ?? button.dataset.unit),true);
  });
  updateTrail();
}

export function registerStudyPath(preview = false) {
  const prefix = preview ? "/preview" : "";
  route(new RegExp(`^${prefix}/learn$`), () => library(prefix));
  route(new RegExp(`^${prefix}/learn/subject/([\\w-]+)$`), m => library(prefix,m[1]));
  route(new RegExp(`^${prefix}/learn/([\\w-]+)$`), m => chapter(prefix,m[1]));
}
