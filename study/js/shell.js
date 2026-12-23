// Spatial Glassmorphic OS Shell: minimal unified navigation for students and Educator Command nav.
import { $, S, esc, diag, isTeacher, toast, dialog } from "./core.js";
import { icon } from "./icons.js";
import { mountStudyAudio, soundControls, syncStudyAudio } from "./study-audio.js";

const TEACHER_NAV = [
  ["Create and review", [
    ["/studio", "Curriculum", "See chapter coverage and review exact lesson drafts"],
    ["/connections", "Relay & providers", "See all 8 Private Relay providers, models, and Cloud keys"],
    ["/studio/activity", "Provider activity", "See the models and tasks recorded by the gateway"],
    ["/create", "Create a chapter", "Choose a chapter and open Curriculum Studio"],
    ["/command/ask", "Ask AIMERS", "Give guidance and review an AI proposal"],
    ["/lessons", "Lessons", "Open chapters and edit teaching materials"],
    ["/command/production", "Production queue", "Schedule and track content jobs"],
    ["/command/review", "Review drafts", "Inspect verified work before publishing"],
    ["/questions", "Questions", "Edit and approve the question bank"],
    ["/tests", "Tests", "Build and review assessments"],
  ]],
  ["Manage class", [
    ["/command/schedule", "Class scheduling", "Set directives, milestones and absences"],
    ["/command/records", "Student records", "Inspect progress and escalations"],
    ["/today", "Today", "Check the day’s class plan"],
    ["/calendar", "Calendar", "See lessons and assessments by date"],
    ["/tracker", "Tracker", "Follow performance trends"],
    ["/students", "Students", "Manage students and classes"],
    ["/settings", "Settings", "Manage AIMERS preferences and connections"],
    ["/preview", "Student preview", "Explore the student room and published lessons"],
  ]],
];

const STUDENT_NAV = [
  ["Study", [
    ["/learn", "Subjects and lessons", "Choose a subject and open a lesson"],
    ["/exams", "Exam prep", "Find practice and assigned tests"],
    ["/help", "Doubt help", "Check student AI availability"],
    ["/atlas", "Curriculum atlas", "Explore how topics fit together"],
  ]],
  ["Your work", [
    ["/mytests", "Assigned tests", "Open tests or check released results"],
    ["/progress", "My progress", "See progress by topic"],
    ["/board", "Leaderboard", "See the current rankings"],
  ]],
];

function applyPerfPreference() {
  try {
    const pref = localStorage.getItem("aimers_perf_mode") || "glass";
    document.documentElement.setAttribute("data-perf", pref);
  } catch (e) { /* private mode */ }
}

export function mountShell() {
  applyPerfPreference();
  const teacher = isTeacher();
  mountStudyShell(teacher ? TEACHER_NAV : STUDENT_NAV, teacher ? "/command" : "/workspace");
}

function mountStudyShell(groups, home) {
  $("#app").innerHTML = `
    <div class="study-shell" data-role="${home === "/command" ? "teacher" : "student"}">
      <header class="study-header">
        <a class="study-wordmark" href="#${home}" aria-label="AIMERS study room" title="Return to your room">A<span>.</span></a>
        ${home === "/workspace" ? `<nav data-study-navigation aria-label="Study navigation">
          <a href="#/learn" aria-label="Study" title="Study">${icon("book-open-text")}</a>
          <a href="#/exams" aria-label="Practice" title="Practice">${icon("pencil-line")}</a>
          <a href="#/progress" aria-label="Progress" title="Progress">${icon("chart-no-axes-combined")}</a>
        </nav>` : ""}
        <div class="study-header-tools">${soundControls()}<button class="study-workspace-link scene-icon" type="button" aria-label="Workspace" title="Workspace" data-workspace-open aria-haspopup="dialog">${icon("command")}</button></div>
      </header>
      <main id="view" class="study-view" tabindex="-1"></main>
    </div>
    <dialog id="study-tools" class="study-tools" aria-labelledby="study-tools-title">
      <div class="study-tools-head"><h2 id="study-tools-title">Workspace</h2><form method="dialog"><button type="submit" class="scene-icon" aria-label="Close workspace">${icon("x")}</button></form></div>
      <label class="study-sr" for="study-search">Find a tool</label>
      <input id="study-search" type="search" placeholder="Find a tool…" autocomplete="off" autofocus>
      ${groups.map(([group, items]) => `<section class="study-tool-group" aria-label="${group}">
        <h3>${group}</h3>
        ${items.map(([href, name, detail]) => `<a class="study-tool" href="#${href}"><span><strong>${name}</strong><small>${detail}</small></span><span>${icon("arrow-up-right")}</span></a>`).join("")}
      </section>`).join("")}
      <p id="study-no-tools" hidden>No tools match that search.</p>
      <div class="study-account">${home === "/command" ? '<a href="../classic.html#/lessons" class="study-action secondary">Advanced curriculum tools</a>' : ""}<button type="button" id="study-perf">${document.documentElement.dataset.perf === "lite" ? "Visuals: Lite" : "Visuals: Full"}</button><button type="button" id="study-diag">Diagnostics</button><button type="button" id="study-signout">Sign out</button></div>
    </dialog>`;
  mountStudyAudio($("#app"));

  const tools = $("#study-tools");
  const search = $("#study-search");
  const filter = () => {
    const query = search.value.trim().toLowerCase();
    let count = 0;
    for (const group of tools.querySelectorAll(".study-tool-group")) {
      let visible = 0;
      for (const link of group.querySelectorAll("a")) {
        link.hidden = !link.textContent.toLowerCase().includes(query);
        if (!link.hidden) visible++;
      }
      group.hidden = visible === 0;
      count += visible;
    }
    $("#study-no-tools").hidden = count !== 0;
  };
  let opener;
  const open = (source) => {
    if (tools.open) return;
    opener = source;
    search.value = "";
    filter();
    tools.showModal();
    search.focus();
  };
  $("#app").addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-workspace-open]");
    if (trigger) open(trigger);
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      open(document.activeElement);
    }
  });
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (event) => {
    if (event.key === "Enter") tools.querySelector(".study-tool:not([hidden])")?.click();
  });
  tools.addEventListener("click", (event) => {
    if (event.target.closest(".study-tool")) tools.close();
  });
  tools.addEventListener("close", () => { if (opener?.isConnected) opener.focus(); });
  $("#study-perf").onclick = (event) => {
    const mode = document.documentElement.dataset.perf === "lite" ? "glass" : "lite";
    document.documentElement.dataset.perf = mode;
    try { localStorage.setItem("aimers_perf_mode", mode); } catch { /* optional preference */ }
    event.currentTarget.textContent = mode === "lite" ? "Visuals: Lite" : "Visuals: Full";
  };
  $("#study-diag").onclick = () => {
    tools.close();
    dialog(`<h3>Session diagnostics</h3><pre style="max-height:42vh;overflow:auto">${esc(JSON.stringify(diag, null, 2))}</pre><button type="button" data-act="ok">Close</button>`);
  };
  $("#study-signout").onclick = async () => {
    try { await S.sb?.auth.signOut(); } catch { toast("Could not sign out. Try again.", "bad"); return; }
    location.hash = "#/login";
    location.reload();
  };
}

export function view(html) {
  const el = $("#view");
  if (!el) return null;
  el.innerHTML = html;
  const isChat = Boolean(el.querySelector('#prodConsoleRoot[data-console-view="ask"]'));
  if (isChat) document.documentElement.dataset.aimersMode = "chat";
  else delete document.documentElement.dataset.aimersMode;
  syncStudyAudio();
  return el;
}

export function soon(title, msg) {
  view(`<div class="card"><h1>${esc(title)}</h1><p class="mut">${esc(msg)}</p></div>`);
}
