// Start-up: connect, check who is logged in, then show the right screens for a teacher or a student.
import { $, S, loadConfig, saveConfig, connect, route, runRoute, go, here, isTeacher, esc } from "./core.js";
import { authScreen, pendingScreen, setupScreen, loadMe } from "./auth.js";
import { mountShell, soon } from "./shell.js?v=live-pane-v1";
import * as students from "./students.js";
import * as lessons from "./lessons.js";
import * as questions from "./questions.js";
import * as learn from "./learn.js?v=duo-sfx-v1";
import * as practice from "./practice.js?v=all-qtypes-v1";
import * as tests from "./tests.js";
import * as mytests from "./mytests.js";
import * as calendar from "./calendar.js";
import * as today from "./today.js";
import * as tracker from "./tracker.js";
import * as progress from "./progress.js";
import * as board from "./board.js";
import * as settings from "./settings.js";
import * as atlas from "./atlas.js";
import * as command from "./command.js?v=live-pane-v1";
import { registerStudentRoom, registerTeacherPreview, updateRoomFrame } from "./study-room.js?v=duo-sfx-v1";
import { registerStudio } from "./studio.js?v=live-pane-v1";
import { registerConnections } from "./connections.js?v=live-pane-v1";
import { registerStudyPath } from "./study-path.js";

const fatal = (m) => ($("#app").innerHTML = `<main class="auth"><div class="err">${esc(m)}</div></main>`);
const LATER = {
  "/today": ["Today", "What the calendar plans for today, who has not done it, and what needs your attention."],
  "/lessons": ["Lessons", "Upload lesson parts, check them, preview them and publish them."],
  "/questions": ["Question bank", "Import, review and approve questions, and manage concepts."],
  "/tests": ["Tests", "Build, freeze and give static tests, then review the marks."],
  "/calendar": ["Calendar", "Plan lessons, practice and tests for each class."],
  "/tracker": ["Tracker", "Performance by date, subject, concept and student."],
  "/home": ["Home", "Continue your lesson and see your weak concepts."],
  "/learn": ["Lessons", "Open a subject, a chapter and then a lesson part."],
  "/practice": ["Practice", "Build your own practice or test from any chapters."],
  "/mytests": ["Tests", "Tests your teacher has given you."],
  "/progress": ["My progress", "All your results by date, subject, chapter and concept."],
  "/board": ["Leaderboard", "See where you rank this week, this month or overall."],
};
async function boot() {
  const cfg = loadConfig(); if (!cfg) return setupScreen((c) => { saveConfig(c); location.reload(); });
  connect(cfg);
  const { data: { session } } = await S.sb.auth.getSession();
  if (!session) { const show = () => authScreen(location.hash === "#/register" ? "register" : "login"); addEventListener("hashchange", show); return show(); }
  await loadMe(); if (!S.me) return fatal("Your account has no profile yet. Log out and register again, or ask your teacher.");
  if (!S.me.approved && !isTeacher()) return pendingScreen();
  const home = isTeacher() ? "/command" : "/workspace";
  const want = isTeacher() ? ["/command", "/today", "/lessons", "/questions", "/tests", "/calendar", "/tracker"] : ["/workspace", "/atlas", "/record", "/home", "/learn", "/practice", "/mytests", "/progress"];
  if (isTeacher()) { command.register(); registerStudio(); registerTeacherPreview(); registerStudyPath(true); learn.registerReadOnlyPreview(); lessons.register(); questions.register(); tests.register(); calendar.register(); today.register(); tracker.register(); board.register(); settings.register(); students.register(); } else { registerStudentRoom(); registerStudyPath(); atlas.register(); learn.register(); practice.register(); mytests.register(); progress.register(); board.register(); }
  if (isTeacher()) registerConnections();
  for (const p of want) route(new RegExp("^" + p + "(/.*)?$"), () => soon(...LATER[p]));
  route(/^\/(login|register)?$/, () => go(home));
  mountShell();
  let lastPath;
  const render = async () => {
    const path = here();
    if (path !== lastPath) window.scrollTo(0, 0);
    lastPath = path;
    updateRoomFrame();
    await runRoute(() => soon("Not found", "Open Workspace to choose a tool."));
    if (path !== here()) return;
    document.title = "AIMERS";
    $("#view").focus({preventScroll: true});
  };
  addEventListener("hashchange", render); render();
}
boot().catch((e) => { console.error(e); fatal("Aimers could not start: " + (e.message || e)); });
