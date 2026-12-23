import { $, S, esc, here, route } from "./core.js";
import { view } from "./shell.js";
import { tutorMarkup, mountTutor } from "./tutor.js";
import { loadRewards } from "./rewards.js";
import { icon } from "./icons.js";

const destinations = entries => `<nav class="focus-path">${entries.map(([url, symbol, title, detail]) => `
  <a href="#${url}"><i aria-hidden="true">${icon(symbol)}</i><span>${title}</span><small>${detail}</small></a>`).join("")}</nav>`;

export function openTeacherRoom() {
  view(`<section class="welcome-flow">
    <h1 class="study-sr">Teacher workspace</h1>
    ${destinations([
      ["/calendar", "calendar-days", "Calendar", "Class activities and production dates"],
      ["/command/ask", "sparkles", "Talk to AIMERS", "Plan lessons, questions and assessments"],
    ])}
  </section>`);
}

function openStudentRoom(preview = false) {
  const prefix = preview === true ? "/preview" : "";
  view(`<section class="welcome-flow">
    ${prefix ? '<p class="study-eyebrow">Read-only student preview</p>' : ""}
    <div class="reference-welcome">
      <span class="reference-signal" aria-hidden="true"></span>
      <p>Class 10</p>
      <h1>Welcome to AIMERS</h1>
      <button class="scene-icon reference-enter" type="button" aria-controls="welcome-paths"
        aria-label="Open study options">${icon("arrow-right")}</button>
    </div>
    <div id="welcome-paths" hidden>${destinations([
      [`${prefix}/learn`, "book-open-text", "Study", "Follow a chapter roadmap and open its textbook"],
      [`${prefix}/exams`, "pencil-line", "Practice", "Try chapter checkpoints or open a scheduled test"],
      [`${prefix}/progress`, "chart-no-axes-combined", "Check progress", "See completion and results"],
    ])}${prefix ? '<p style="margin-top:18px;text-align:center"><a class="flow-action" href="#/preview/samples">Review unpublished 3D samples →</a></p>' : '<details class="student-moments" hidden></details>'}</div>
  </section>`);
  const signal = $(".reference-enter");
  signal.onclick = () => {
    signal.closest(".reference-welcome").hidden = true;
    const paths = $("#welcome-paths");
    paths.hidden = false;
    paths.querySelector("a").focus();
    loadRewards(paths.querySelector(".student-moments"));
  };
}

function examRoom(preview = false) {
  const prefix = preview === true ? "/preview" : "";
  view(`<section class="welcome-flow">
    <h1 class="study-sr">Choose practice or test</h1>
    ${destinations([
      [`${prefix}/learn`, "pencil-line", "Practice", "Open a chapter to practise with its checkpoints"],
      [`${prefix}/mytests`, "timer", "Assigned tests", "Open a teacher-scheduled test"],
    ])}
  </section>`);
}

async function createRoom() {
  const container = view(`<section class="study-focus study-chapter">
    <h1>Create a chapter</h1>
    <p>Choose a chapter to open Curriculum Studio, give it teaching instructions and select Auto or an eligible free model. Student AI approval is separate.</p>
    <form id="scene-create">
      <label for="scene-chapter">Chapter</label>
      <select id="scene-chapter" required disabled><option value="">Loading chapters…</option></select>
      <button class="scene-icon" type="submit" aria-label="Open chapter studio" title="Open chapter studio" disabled>${icon("arrow-up-right")}</button>
    </form>
    <p id="scene-models" role="status"></p>
    <details id="scene-model-detail" hidden><summary>Chapter models</summary><ul></ul></details>
    <a class="study-back" href="../classic.html#/lessons">Open Curriculum Studio directly ↗</a>
  </section>`).firstElementChild;
  const select = container.querySelector("select");
  const launch = container.querySelector("button");
  const status = container.querySelector("[role=status]");
  const detail = container.querySelector("details");
  container.querySelector("form").onsubmit = event => {
    event.preventDefault();
    if (select.value) location.assign(`../classic.html#/lessons/${encodeURIComponent(select.value)}`);
  };
  let request = 0;
  select.onchange = async () => {
    const current = ++request;
    launch.disabled = !select.value;
    status.textContent = "";
    detail.hidden = true;
    if (!select.value) return;
    status.textContent = "Checking the chapter model catalogue…";
    try {
      const {data, error} = await S.sb.functions.invoke("curriculum-studio", {
        body: {action: "chapter_models", chapter_id: select.value},
      });
      if (!container.isConnected || current !== request) return;
      if (error || !Array.isArray(data?.models)) throw Error("Model catalogue unavailable");
      status.textContent = data.models.length ? `${data.models.length} models configured for chapter creation.` :
        "No models are currently configured for chapter creation.";
      detail.querySelector("ul").replaceChildren(...data.models.map(model => {
        const item = document.createElement("li");
        item.textContent = model.label;
        return item;
      }));
      detail.hidden = !data.models.length;
    } catch {
      if (container.isConnected && current === request) status.textContent = "Model catalogue unavailable. Open Curriculum Studio to retry.";
    }
  };
  try {
    const [subjects, chapters] = await Promise.all([
      S.sb.from("subjects").select("id,name").order("position"),
      S.sb.from("chapters").select("id,subject_id,number,title").order("number"),
    ]);
    if (!container.isConnected) return;
    if (subjects.error || chapters.error) throw Error("Chapter catalogue unavailable");
    select.innerHTML = '<option value="">Select a chapter</option>' + (subjects.data || []).map(subject => {
      const options = (chapters.data || []).filter(chapter => chapter.subject_id === subject.id)
        .map(chapter => `<option value="${esc(chapter.id)}">${esc(chapter.number)} · ${esc(chapter.title)}</option>`).join("");
      return options ? `<optgroup label="${esc(subject.name)}">${options}</optgroup>` : "";
    }).join("");
    select.disabled = select.options.length < 2;
    if (select.disabled) status.textContent = "No chapters are available.";
  } catch {
    if (container.isConnected) {
      select.options[0].textContent = "Chapter catalogue unavailable";
      status.textContent = "Open Curriculum Studio to retry.";
    }
  }
}

export function registerStudentRoom() {
  route(/^\/(workspace|home)$/, openStudentRoom);
  route(/^\/exams$/, examRoom);
  route(/^\/help$/, () => {
    const parent = view(`<section class="study-focus study-chapter"><h1>Doubt help</h1>${tutorMarkup()}<a class="study-back" href="#/learn">Open published lessons ↗</a></section>`);
    const helper = parent.querySelector(".lesson-helper");
    helper.open = true;
    mountTutor(helper, () => ({page: "learn", label: "Class 10 learning help"}));
  });
}

export function registerTeacherPreview() {
  route(/^\/create$/, createRoom);
  route(/^\/preview$/, () => openStudentRoom(true));
  route(/^\/preview\/exams$/, () => examRoom(true));
  route(/^\/preview\/(practice|mytests|progress)$/, match => {
    const title = {practice: "Practice and self-tests", mytests: "Assigned tests", progress: "Student progress"}[match[1]];
    view(`<section class="study-focus study-chapter"><p class="study-eyebrow">Read-only student preview</p>
      <h1>${title}</h1>
      <p>Students see their own activity, scores and assignments here.</p>
      <a class="study-back" href="#/preview/exams" aria-label="Back to exam prep">←</a>
    </section>`);
  });
}

export function updateRoomFrame() {
  const shell = $(".study-shell");
  if (!shell) return;
  const path = here();
  shell.classList.toggle("study-home", ["/command", "/workspace", "/home", "/preview"].includes(path));
  shell.classList.toggle("study-preview", path.startsWith("/preview"));
  shell.classList.toggle("signal-home", ["/workspace", "/home", "/preview"].includes(path));
  shell.querySelectorAll("[data-study-navigation] a").forEach(link => {
    const destination = link.hash.slice(1);
    const current = path === destination || path.startsWith(destination + "/") ||
      (destination === "/exams" && ["/practice", "/mytests"].includes(path));
    if (current) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}
