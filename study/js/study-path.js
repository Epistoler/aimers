import { S, esc, need, route } from "./core.js";
import { icon } from "./icons.js";
import { view } from "./shell.js";
import { tutorMarkup, mountTutor } from "./tutor.js";
import { evaluateItem, guideFor } from "./cbse-guide.js";
import { loadRewards } from "./rewards.js";
import { studyCue, syncStudyAudio } from "./study-audio.js";

const bookPortal = "https://ncert.nic.in/textbook.php?ln=en";
const state = new Map();
const confirmedCompletions = new Set(); // Deduplicates celebration/reward refreshes across retries.
const chapterLink = (prefix, id) => `#${prefix}/learn/${encodeURIComponent(id)}`;
const empty = { data: [] };
const subjectLooks = {
  mathematics: { tone: "amber", symbol: "calculator" },
  science: { tone: "mint", symbol: "flask-conical" },
  "social-science": { tone: "blue", symbol: "globe" },
  english: { tone: "lilac", symbol: "book-open-text" },
};

// Interactive chemistry equation balancing metadata for open-canvas dot visuals
const BALANCING_MODELS = {
  "Mg + O₂ → MgO": {
    formulas: ["Mg", "O₂", "MgO"],
    leftCount: 2,
    elements: [
      { sym: "Mg", cls: "is-a", left: [1, 0], right: [1] },
      { sym: "O", cls: "is-b", left: [0, 2], right: [1] },
    ],
  },
  "H₂ + O₂ → H₂O": {
    formulas: ["H₂", "O₂", "H₂O"],
    leftCount: 2,
    elements: [
      { sym: "H", cls: "is-a", left: [2, 0], right: [2] },
      { sym: "O", cls: "is-b", left: [0, 2], right: [1] },
    ],
  },
  "Al + O₂ → Al₂O₃": {
    formulas: ["Al", "O₂", "Al₂O₃"],
    leftCount: 2,
    elements: [
      { sym: "Al", cls: "is-a", left: [1, 0], right: [2] },
      { sym: "O", cls: "is-b", left: [0, 2], right: [3] },
    ],
  },
};

function findBalanceModel(promptText = "") {
  for (const [eq, model] of Object.entries(BALANCING_MODELS)) {
    if (promptText.includes(eq)) return { eq, ...model };
  }
  return null;
}

function evidence(rows) {
  const totals = rows.reduce((acc, row) => {
    acc.marks += Number(row.marks) || 0;
    acc.max += Number(row.max_marks) || 0;
    acc.answers += Number(row.n) || 0;
    return acc;
  }, { marks: 0, max: 0, answers: 0 });
  return totals.max ? `${Math.round((100 * totals.marks) / totals.max)}% · ${totals.answers} recorded answers` : "";
}

function display(title, text) {
  return view(`<section class="guided-map">
    <h1>${esc(title)}</h1><p class="guided-status" role="status">${esc(text)}</p><div data-map></div>
  </section>`).firstElementChild;
}

async function library(prefix, subjectId) {
  const shell = document.querySelector(".study-shell");
  if (shell) shell.classList.remove("is-activity-open");
  const root = display("Study", "Loading the curriculum…");
  const [subjects, chapters, links, published, levels] = (await Promise.all([
    S.sb.from("subjects").select("id,name").order("position"),
    S.sb.from("chapters").select("id,title,number,subject_id").order("number"),
    S.sb.from("academic_document_chapters").select("chapter_id,academic_documents!inner(id)").eq("academic_documents.document_type", "textbook_pdf").eq("academic_documents.status", "published"),
    S.sb.from("parts").select("chapter_id").eq("status", "published"),
    prefix || !subjectId ? empty : S.sb.from("v_concept_level").select("chapter_id,n,marks,max_marks").eq("user_id", S.user.id),
  ])).map(need);
  if (!root.isConnected) return;
  const subject = subjects.find((s) => s.id === subjectId);
  if (subjectId && !subject) throw Error("Subject unavailable.");
  const covered = new Set(links.map((link) => link.chapter_id));
  const hasLessons = new Set(published.map((part) => part.chapter_id));
  const canStudy = (chapter) => guideFor(chapter) || hasLessons.has(chapter.id);
  root.querySelector("h1").textContent = subject?.name || "Choose a subject";
  root.querySelector("[role=status]").textContent = "";
  root.querySelector("[data-map]").innerHTML = `${subject ? `<a class="study-back" href="#${prefix}/learn" aria-label="All subjects">${icon("arrow-left")}</a><p class="final-eyebrow">${esc(subject.name)}</p>` : '<p class="final-eyebrow">Class 10 · Study</p>'}
    ${prefix ? '<p class="guided-status">Read-only student preview</p>' : '<details class="student-moments trail-rewards" hidden></details>'}`;
  if (subject) {
    root.dataset.tone = subjectLook(subject).tone;
    const units = chapters.filter((chapter) => chapter.subject_id === subject.id);
    const playable = units.filter(canStudy);
    const resumed = playable.find((chapter) => state.get(`${S.user.id}:${prefix}:${chapter.id}`)?.visited);
    const featured = resumed || playable[0];
    root.querySelector("[data-map]").insertAdjacentHTML("beforeend", `
      ${featured ? `<a class="trail-feature" href="${chapterLink(prefix, featured.id)}">
        <span class="trail-emblem">${icon(subjectLook(subject).symbol)}</span>
        <span><small>${resumed ? "Continue learning" : "Start learning"}</small><strong>${esc(featured.title)}</strong></span>
        ${icon("arrow-right")}</a>` : ""}
      <div class="chapter-index">
        <h2>Chapters</h2>
        ${units.length ? `<ol>${units.map((chapter) => {
          const data = levels.filter((level) => level.chapter_id === chapter.id);
          const assessed = data.some((level) => Number(level.max_marks) > 0);
          const format = canStudy(chapter) ? "Guided path" : covered.has(chapter.id) ? "Textbook" : "Awaiting release";
          return `<li><a href="${chapterLink(prefix, chapter.id)}">
            <span class="chapter-number" aria-hidden="true">${esc(String(chapter.number).padStart(2, "0"))}</span>
            <span><strong>${esc(chapter.title)}</strong>${assessed ? `<small>${esc(evidence(data))}</small>` : ""}</span>
            <span class="chapter-format${canStudy(chapter) ? " is-guided" : ""}">${esc(format)}</span>${icon("arrow-up-right")}
          </a></li>`;
        }).join("")}</ol>` : "<p>Chapters will appear here when they are published.</p>"}
      </div>`);
  } else {
    root.querySelector("[data-map]").insertAdjacentHTML("beforeend", `<ul class="subject-map">${subjects.map((subj) => {
      const units = chapters.filter((chapter) => chapter.subject_id === subj.id);
      const look = subjectLook(subj);
      const playable = units.filter(canStudy).length;
      return `<li data-tone="${look.tone}">
        <a href="#${prefix}/learn/subject/${encodeURIComponent(subj.id)}">
          <span class="trail-emblem">${icon(look.symbol)}</span>
          <span><strong>${esc(subj.name)}</strong><small>${units.length} ${units.length === 1 ? "chapter" : "chapters"}${playable ? ` · ${playable} ready` : ""}</small></span>
          ${icon("arrow-up-right")}
        </a></li>`;
    }).join("")}</ul>`);
  }
  loadRewards(root.querySelector(".trail-rewards"));
}

function subjectLook(subject) {
  if (!subject) return { tone: "mint", symbol: "book-open-text" };
  return subjectLooks[subject.id] ??
    subjectLooks[Object.keys(subjectLooks).find((key) => subject.name.toLowerCase().startsWith(key.replace("-", " ")))] ??
    { tone: "mint", symbol: "book-open-text" };
}

async function chapter(prefix, id) {
  const shell = document.querySelector(".study-shell");
  if (shell) shell.classList.remove("is-activity-open");
  const root = display("Chapter", "Opening the learning path…");
  const [entry, subjects, sources, topics, levels, published, historical] = (await Promise.all([
    S.sb.from("chapters").select("id,title,subject_id").eq("id", id).maybeSingle(),
    S.sb.from("subjects").select("id,name"),
    S.sb.from("academic_document_chapters").select("relation_type,academic_documents!inner(id,title,bucket_id,object_path)")
      .eq("chapter_id", id).eq("academic_documents.document_type", "textbook_pdf").eq("academic_documents.status", "published").order("position"),
    S.sb.from("concepts").select("id,name").eq("chapter_id", id).order("position"),
    prefix ? empty : S.sb.from("v_concept_level").select("concept_id,pct,n,marks,max_marks,level").eq("chapter_id", id).eq("user_id", S.user.id),
    S.sb.from("parts").select("id,title,n_slides,slide_texts").eq("chapter_id", id).eq("status", "published").order("position"),
    prefix ? empty : S.sb.from("part_progress").select("part_id,last_slide,done").eq("user_id", S.user.id),
  ])).map(need);
  if (!root.isConnected) return;
  if (!entry) throw Error("Chapter unavailable.");

  const subjectObj = subjects.find((s) => s.id === entry.subject_id);
  const look = subjectLook(subjectObj);
  const guide = guideFor(entry);
  const fallback = sources.length ? "" : `<a href="${bookPortal}" target="_blank" rel="noopener">Find the textbook on NCERT ${icon("arrow-up-right")}</a>`;
  const documents = sources.map((row) => row.academic_documents).filter(Boolean);
  const learning = guide?.stops || topics.map((topic) => ({
    title: topic.name,
    note: "Read this topic in the textbook and open the tutor when you have a question.",
  }));
  const units = guide?.units || (topics.length && !published.length ? [{ title: entry.title, steps: topics.map((_, index) => index) }] : []);
  const recordedProgress = new Map(historical.map((record) => [record.part_id, record]));
  const preview = Boolean(prefix);

  root.querySelector("h1").textContent = entry.title;
  root.querySelector(".guided-status").innerHTML = `${icon("flame")} <span>Loading progress…</span>`;
  root.querySelector("[data-map]").innerHTML = `
    <a class="study-back" href="#${prefix}/learn/subject/${encodeURIComponent(entry.subject_id)}" aria-label="Back to subject">${icon("arrow-left")}</a>
    <p class="final-eyebrow">${esc(subjectObj?.name || "Class 10")}${preview ? " · Teacher Preview" : ""}</p>
    ${preview ? "" : '<details class="student-moments trail-rewards" hidden></details>'}
    <div class="chapter-trail">
      ${units.length || published.length ? `<ol class="lesson-trail final-path" aria-label="Chapter learning path">
        ${units.map((unit) => `<li>
          <button class="final-node-row" type="button" data-unit="${unit.steps[0]}">
            <span class="final-orb" data-trail-symbol></span>
            <span class="final-node-copy">
              <strong>${esc(unit.title)}</strong>
              <span class="final-step-dots" data-step-dots></span>
            </span>
          </button>
          ${unit.steps.length > 1 ? `<details class="final-topic-disclosure">
            <summary>${unit.steps.length} topics</summary>
            <ol class="final-subtopics">${unit.steps.map((i) => {
              const recorded = !guide && levels.find((row) => row.concept_id === topics[i].id);
              return `<li><button type="button" data-stop="${i}">
                <span class="final-sub-dot" data-sub-dot></span>
                <span>${esc(learning[i].title)}${recorded?.pct != null ? ` · ${esc(recorded.pct)}%` : ""}</span>
              </button></li>`;
            }).join("")}</ol>
          </details>` : ""}
        </li>`).join("")}
        ${published.map((part) => {
          const url = `${chapterLink(prefix, id)}/${encodeURIComponent(part.id)}`;
          const record = recordedProgress.get(part.id);
          const contexts = Array.isArray(part.slide_texts) ? part.slide_texts : [];
          const count = Math.min(160, Math.max(Number(part.n_slides) || 0, contexts.length));
          const cls = record?.done ? "is-done" : "is-current";
          return `<li>
            <a class="final-node-row ${cls}" href="${url}">
              <span class="final-orb">${icon(record?.done ? "check" : look.symbol)}</span>
              <span class="final-node-copy">
                <strong>${esc(part.title)}</strong>
                <span class="final-step-dots">${Array.from({ length: Math.min(5, Math.max(1, count)) }, (_, k) =>
                  `<span class="final-step-dot${record?.done || (record?.last_slide && k < record.last_slide) ? " is-done" : ""}"></span>`
                ).join("")}</span>
              </span>
            </a>
            ${count > 1 ? `<details class="final-topic-disclosure">
              <summary>${count} topics</summary>
              <ol class="final-subtopics">${Array.from({ length: count }, (_, i) => {
                const title = String(contexts[i] || "").trim().split("\n")[0];
                return `<li><a href="${url}?slide=${i + 1}">
                  <span class="final-sub-dot${record?.done || (record?.last_slide && i + 1 <= record.last_slide) ? " is-done" : ""}" aria-hidden="true"></span>
                  <span>${esc(title && title.length <= 90 ? title : `Topic ${i + 1}`)}</span>
                </a></li>`;
              }).join("")}</ol>
            </details>` : ""}
          </li>`;
        }).join("")}
      </ol>` : `<p class="final-scene-note">Start with the textbook. Interactive lessons appear here once published by your teacher.</p>`}
      <details class="guided-sources"><summary>${guide ? "Textbook &amp; marking reference" : "NCERT textbook"}</summary>
        ${documents.map((d, i) => `<button class="flow-action" type="button" data-book="${i}">${esc(d.title)} ${icon("arrow-up-right")}</button>`).join("")}
        ${fallback}
        ${guide ? `<a class="flow-action" href="${guide.scheme}" target="_blank" rel="noopener">CBSE marking reference ${icon("arrow-up-right")}</a>` : ""}
        <p role="status"></p><div data-book-view></div>
      </details>
    </div>
    <div class="guided-stage" hidden></div>
    <div class="guided-tutor">${tutorMarkup(preview)}</div>`;

  // Put eyebrow cleanly above h1 (matching Screenshot 1)
  const eyebrow = root.querySelector(".final-eyebrow");
  const backLink = root.querySelector(".study-back");
  const h1 = root.querySelector("h1");
  if (backLink && eyebrow && h1) {
    root.insertBefore(backLink, h1);
    root.insertBefore(eyebrow, h1);
  }

  root.querySelectorAll("[data-book]").forEach((button) => {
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
        root.querySelector("[data-book-view]").replaceChildren(open, pdf);
        message.textContent = "";
      } catch (error) {
        if (root.isConnected) message.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    };
  });

  loadRewards(root.querySelector(".trail-rewards"));
  const helper = root.querySelector(".lesson-helper");
  const stage = root.querySelector(".guided-stage");
  const trail = root.querySelector(".chapter-trail");
  const headerStatus = root.querySelector(".guided-status");
  const key = `${S.user.id}:${prefix}:${id}`;
  const progress = state.get(key) || {
    reached: 0,
    current: 0,
    done: new Set(),
    tried: new Set(),
    streak: 0,
    visited: false,
    savedInputs: {}, // Preserves student's original input across hints & smaller practice retries!
  };
  state.set(key, progress);

  let current = progress.current;
  let attempt = 0;

  const refreshContext = mountTutor(
    helper,
    () => ({ chapter_id: id, page: "learn", label: learning[current]?.title || entry.title }),
    () => (guide ? learning[current]?.note || "" : ""),
    () => [
      ...(guide ? learning.map((stop) => ({ title: stop.title, text: stop.note })) : []),
      ...published.flatMap((part) => (Array.isArray(part.slide_texts) ? part.slide_texts : [])
        .map((passage) => ({ title: part.title, text: String(passage).slice(0, 1200) }))),
    ]
  );

  function updateTrail() {
    root.querySelectorAll("[data-unit]").forEach((button) => {
      const unit = units.find((u) => u.steps[0] === Number(button.dataset.unit));
      if (!unit) return;
      const firstIncomplete = unit.steps.find((step) => !progress.done.has(step));
      const complete = unit.steps.every((step) => progress.done.has(step));
      const locked = Boolean(guide && !preview && unit.steps[0] > progress.reached);
      const isCurrent = !complete && !locked && (firstIncomplete === progress.reached || (preview && unit.steps[0] === 0));
      button.dataset.openStep = firstIncomplete ?? unit.steps[0];
      button.disabled = locked;
      button.classList.toggle("is-current", isCurrent);
      button.classList.toggle("is-done", complete);
      button.querySelector("[data-trail-symbol]").innerHTML = icon(
        complete ? "check" : locked ? "lock" : look.symbol
      );
      const dotsEl = button.querySelector("[data-step-dots]");
      if (dotsEl) {
        dotsEl.innerHTML = unit.steps.map((s) =>
          `<span class="final-step-dot${progress.done.has(s) ? " is-done" : s === progress.reached && !locked ? " is-active" : ""}"></span>`
        ).join("");
      }
    });

    root.querySelectorAll("[data-stop]").forEach((button) => {
      const idx = Number(button.dataset.stop);
      const done = progress.done.has(idx);
      const locked = Boolean(guide && !preview && idx > progress.reached);
      button.dataset.openStep = idx;
      button.disabled = locked;
      const dot = button.querySelector("[data-sub-dot]");
      if (dot) dot.classList.toggle("is-done", done);
    });

    const totalActivities = learning.length + published.length;
    const clearedActivities = progress.done.size + published.filter((p) => recordedProgress.get(p.id)?.done).length;
    const countText = guide || published.length
      ? `${clearedActivities} of ${totalActivities} ${totalActivities === 1 ? "activity" : "activities"} cleared`
      : "No interactive activities yet";
    headerStatus.innerHTML = `${icon("flame")} <span>${esc(countText)}</span>`;
  }

  function showStop(index, moveFocus = false) {
    if (!learning[index] || (guide && !preview && index > progress.reached)) return;
    current = index;
    progress.current = index;
    progress.visited = true;
    attempt = 0;
    const stop = learning[index];

    if (shell) shell.classList.add("is-activity-open");
    backLink.hidden = true;
    eyebrow.hidden = true;
    h1.hidden = true;
    headerStatus.hidden = true;
    const rw = root.querySelector(".trail-rewards");
    if (rw) rw.hidden = true;
    trail.hidden = true;
    stage.hidden = false;
    syncStudyAudio();

    const pct = Math.max(8, Math.round(((index + 1) / Math.max(1, learning.length)) * 100));
    stage.innerHTML = `
      <header class="final-player-top">
        <button type="button" class="study-icon-btn" data-back-trail aria-label="Back to chapter path">${icon("arrow-left")}</button>
        <div class="final-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="${learning.length}" aria-valuenow="${index + 1}">
          <div class="final-progress-fill" style="width:${pct}%"></div>
        </div>
        <button type="button" class="study-icon-btn" data-open-tutor aria-label="Ask AIMERS AI" title="Ask AIMERS AI">${icon("sparkles")}</button>
      </header>
      <div class="final-scene">
        <p class="final-eyebrow">${preview ? "Teacher preview · " : ""}${esc(stop.title)}</p>
        <h2 tabindex="-1">${esc(stop.title)}</h2>
        <p class="final-scene-note">${esc(stop.note)}</p>
        <div class="final-canvas" data-canvas></div>
        <div class="guided-cue final-feedback" role="status"></div>
        <div class="final-footer-bar">
          <button type="button" class="final-hint-btn" data-hint>Hint</button>
          <button type="button" class="final-check-pill" data-primary-check>Check ${icon("arrow-right")}</button>
        </div>
      </div>`;

    stage.querySelector("[data-back-trail]").onclick = () => {
      if (shell) shell.classList.remove("is-activity-open");
      backLink.hidden = false;
      eyebrow.hidden = false;
      h1.hidden = false;
      headerStatus.hidden = false;
      if (rw) rw.hidden = false;
      stage.hidden = true;
      trail.hidden = false;
      syncStudyAudio();
      updateTrail();
    };

    stage.querySelector("[data-open-tutor]").onclick = () => {
      helper.open = !helper.open;
      if (helper.open) helper.querySelector("input, summary")?.focus();
    };

    if (guide) showCheckpoint(-1, false);
    else {
      stage.querySelector("[data-canvas]").innerHTML = `<p class="final-visual-expr">${esc(stop.title)}</p>`;
      stage.querySelector("[data-hint]").hidden = true;
      stage.querySelector("[data-primary-check]").textContent = "Back to path";
      stage.querySelector("[data-primary-check]").onclick = () => stage.querySelector("[data-back-trail]").click();
    }

    refreshContext();
    if (moveFocus) stage.querySelector("h2")?.focus({ preventScroll: true });
  }

  function showCheckpoint(missed = -1, focus = false) {
    const currentStop = current;
    const question = guide.stops[currentStop].question(attempt);
    const item = missed >= 0 && question.points[missed] ? { ...question, points: [question.points[missed]] } : question;
    const canvas = stage.querySelector("[data-canvas]");
    const cue = stage.querySelector(".guided-cue");
    const hintBtn = stage.querySelector("[data-hint]");
    const checkBtn = stage.querySelector("[data-primary-check]");
    const saveKey = `${currentStop}:${attempt}:${missed}`;
    const saved = progress.savedInputs[saveKey] || {};

    // Restore heading for balancing tasks matching Screenshot 2
    const balanceModel = missed < 0 ? findBalanceModel(item.prompt) : null;
    stage.querySelector("h2").textContent = balanceModel ? "Make both sides match" : (missed >= 0 ? "Smaller practice step" : guide.stops[currentStop].title);
    stage.querySelector(".final-scene-note").textContent = balanceModel
      ? "Tap the coefficients to balance the reaction. Find the smallest ratio of whole numbers."
      : item.prompt;

    let hintIdx = 0;
    let coeffValues = balanceModel ? balanceModel.formulas.map((_, i) => Number(saved[`c${i}`]) || 1) : [];

    const drawBalance = () => {
      if (!balanceModel) return;
      const rowsHtml = balanceModel.elements.map((el) => {
        const leftTotal = el.left.reduce((sum, count, i) => sum + count * coeffValues[i], 0);
        const rightTotal = el.right.reduce((sum, count, i) => sum + count * coeffValues[balanceModel.leftCount + i], 0);
        const mkDots = (n) => Array.from({ length: Math.min(12, Math.max(0, n)) }, () => `<span class="chem-dot ${el.cls}"></span>`).join("");
        return `<div class="chem-dot-row">
          <div class="chem-dot-side is-left" aria-label="${leftTotal} ${el.sym} on left">${mkDots(leftTotal)}</div>
          <span class="chem-el-label ${el.cls}">${esc(el.sym)}</span>
          <div class="chem-dot-side is-right" aria-label="${rightTotal} ${el.sym} on right">${mkDots(rightTotal)}</div>
        </div>`;
      }).join("");

      const termsHtml = balanceModel.formulas.map((f, i) => {
        const sep = i === 0 ? "" : i === balanceModel.leftCount ? `<span class="chem-op" aria-hidden="true">→</span>` : `<span class="chem-op" aria-hidden="true">+</span>`;
        return `${sep}<div class="chem-term">
          <button type="button" class="chem-coeff-btn" data-coeff="${i}" aria-label="${esc(f)} coefficient ${coeffValues[i]}">${coeffValues[i]}</button>
          <span class="chem-formula">${esc(f)}</span>
        </div>`;
      }).join("");

      canvas.innerHTML = `<div class="chem-eq-row">${termsHtml}</div>
        <div class="chem-dots-table" aria-live="polite">${rowsHtml}</div>
        <div class="final-form-fields" data-extra-choice></div>
        <div class="final-hint-banner" data-hint-slot hidden></div>`;

      canvas.querySelectorAll("[data-coeff]").forEach((btn) => {
        btn.onclick = () => {
          const i = Number(btn.dataset.coeff);
          coeffValues[i] = (coeffValues[i] % 5) + 1;
          progress.savedInputs[saveKey] = { ...progress.savedInputs[saveKey], [`c${i}`]: coeffValues[i] };
          studyCue("open");
          drawBalance();
        };
      });

      // Keep any extra conceptual choice point subtle below the equation
      const extraHost = canvas.querySelector("[data-extra-choice]");
      item.points.slice(balanceModel.formulas.length).forEach((pt, idx) => {
        const fieldName = `point${balanceModel.formulas.length + idx}`;
        const prev = saved[fieldName] ?? "";
        const wrap = document.createElement("label");
        wrap.textContent = pt.label;
        const sel = document.createElement("select");
        sel.name = fieldName;
        sel.innerHTML = `<option value="">Choose an answer</option>${(pt.options || []).map((opt, n) =>
          `<option value="${n}"${String(prev) === String(n) ? " selected" : ""}>${esc(opt)}</option>`
        ).join("")}`;
        sel.onchange = () => {
          progress.savedInputs[saveKey] = { ...progress.savedInputs[saveKey], [fieldName]: sel.value };
        };
        wrap.append(sel);
        extraHost.append(wrap);
      });
    };

    if (balanceModel) {
      drawBalance();
    } else {
      const stopVis = guide.stops[currentStop].visual || "";
      canvas.innerHTML = `${stopVis ? `<p class="final-visual-expr" aria-hidden="true">${esc(stopVis)}</p>` : ""}
        <form class="final-form-fields" data-form>${item.points.map((point, i) => {
          const val = saved[`point${i}`] ?? "";
          return `<label>${esc(point.label)}${point.options
            ? `<select name="point${i}" required><option value="">Choose an answer</option>${point.options.map((opt, n) =>
                `<option value="${n}"${String(val) === String(n) ? " selected" : ""}>${esc(opt)}</option>`
              ).join("")}</select>`
            : `<input name="point${i}" required maxlength="40" autocomplete="off" value="${esc(val)}">`}</label>`;
        }).join("")}</form>
        <div class="final-hint-banner" data-hint-slot hidden></div>`;

      canvas.querySelector("form").oninput = (e) => {
        const name = e.target.name;
        if (name) progress.savedInputs[saveKey] = { ...progress.savedInputs[saveKey], [name]: e.target.value };
      };
    }

    cue.textContent = "";
    cue.classList.remove("is-win");
    hintBtn.hidden = false;
    hintBtn.textContent = "Hint";
    hintBtn.onclick = () => {
      const slot = canvas.querySelector("[data-hint-slot]");
      const pt = item.points[hintIdx % item.points.length];
      hintIdx += 1;
      if (slot && pt?.hint) {
        slot.textContent = `Hint: ${pt.hint}`;
        slot.hidden = false;
        studyCue("hint");
      }
    };

    checkBtn.disabled = false;
    checkBtn.innerHTML = `Check ${icon("arrow-right")}`;
    checkBtn.onclick = () => {
      const answers = balanceModel
        ? [
            ...coeffValues.map(String),
            ...item.points.slice(balanceModel.formulas.length).map((_, idx) => {
              const sel = canvas.querySelector(`select[name="point${balanceModel.formulas.length + idx}"]`);
              return sel ? sel.value : "";
            }),
          ]
        : item.points.map((_, i) => {
            const field = canvas.querySelector(`[name="point${i}"]`);
            return field ? field.value : "";
          });

      const result = evaluateItem(item, answers);
      if (!result.accepted) {
        cue.textContent = "Enter or select an answer for every part first.";
        studyCue("retry");
        return;
      }

      const mastered = result.score === result.total;
      const cleared = mastered && missed < 0;
      const completionKey = `${S.user.id}:${id}:${currentStop}`;
      const firstClear = cleared && !progress.done.has(currentStop) && !confirmedCompletions.has(completionKey);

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

      // Refresh rewards ONLY on server-confirmed real student path (never duplicate on retries)
      if (firstClear && !preview) {
        confirmedCompletions.add(completionKey);
        loadRewards(root.querySelector(".trail-rewards"));
      }

      cue.classList.toggle("is-win", mastered);
      cue.innerHTML = mastered
        ? `${finished ? "Chapter path complete!" : cleared ? "Nice work — step cleared!" : "You got it! Return to try the full check."}${progress.streak > 1 && cleared ? ` · ${progress.streak} in a row` : ""}`
        : `Not quite yet (${result.score}/${result.total}). Try a smaller practice step — your answers stay saved.<ul>${result.points.filter((p) => !p.correct).map((p) => `<li>${esc(p.label)}: ${esc(p.hint)}</li>`).join("")}</ul>`;

      if (firstClear && matchMedia("(prefers-reduced-motion: no-preference)").matches) {
        const celebration = document.createElement("span");
        celebration.className = finished ? "trail-celebration is-finish" : "trail-celebration";
        celebration.setAttribute("aria-hidden", "true");
        celebration.innerHTML = icon(finished ? "award" : "sparkles") + icon("check");
        cue.append(celebration);
        celebration.addEventListener("animationend", () => celebration.remove(), { once: true });
      }

      if (missed >= 0 && mastered) {
        hintBtn.textContent = "Back to full check";
        hintBtn.onclick = () => showCheckpoint(-1, true); // Preserves original full-check input via progress.savedInputs!
        checkBtn.innerHTML = `Return ${icon("arrow-right")}`;
        checkBtn.onclick = () => showCheckpoint(-1, true);
      } else if (!mastered && missed < 0) {
        const weakIdx = result.points.findIndex((p) => !p.correct);
        hintBtn.textContent = "Smaller step";
        hintBtn.onclick = () => showCheckpoint(weakIdx, true);
      } else if (cleared && currentStop + 1 < learning.length) {
        checkBtn.innerHTML = `Next ${icon("arrow-right")}`;
        checkBtn.onclick = () => { studyCue("open"); showStop(currentStop + 1, true); };
      } else if (finished) {
        checkBtn.innerHTML = `Chapter path ${icon("arrow-right")}`;
        checkBtn.onclick = () => stage.querySelector("[data-back-trail]").click();
      }
    };

    if (focus) canvas.querySelector("button, input, select")?.focus();
  }

  root.querySelectorAll("[data-stop],[data-unit]").forEach((button) => {
    button.onclick = () => {
      studyCue("open");
      showStop(Number(button.dataset.openStep), true);
    };
  });
  updateTrail();
}

export function registerStudyPath(preview = false) {
  const prefix = preview ? "/preview" : "";
  route(new RegExp(`^${prefix}/learn$`), () => library(prefix));
  route(new RegExp(`^${prefix}/learn/subject/([\\w-]+)$`), (m) => library(prefix, m[1]));
  route(new RegExp(`^${prefix}/learn/([\\w-]+)$`), (m) => chapter(prefix, m[1]));
}
