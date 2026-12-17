import { $, S, esc, here, route } from "./core.js";
import { view } from "./shell.js";

export function openTeacherRoom() {
  view(`<section class="study-room" aria-labelledby="room-title">
    <div class="study-room-content">
      <p class="study-eyebrow">Teacher study room</p>
      <h1 id="room-title">Room to<br>teach.</h1>
      <p>Guide AIMERS on what to teach and how to teach it.</p>
      <div class="study-actions">
        <a class="study-action primary" href="#/command/ask">Ask AIMERS <span aria-hidden="true">↗</span></a>
        <button class="study-action secondary" type="button" data-workspace-open aria-haspopup="dialog">Open workspace</button>
      </div>
    </div>
  </section>`);
}

async function openStudentRoom() {
  view(`<section class="study-room" aria-labelledby="room-title">
    <div class="study-room-content">
      <p class="study-eyebrow">Student study room</p>
      <h1 id="room-title">Room to<br>learn.</h1>
      <p id="study-next-lesson">Pick a subject, or make time for exam practice.</p>
      <div class="study-actions">
        <a id="study-continue" class="study-action primary" href="#/learn">Choose a subject <span aria-hidden="true">↗</span></a>
        <a class="study-action secondary" href="#/exams">Exam prep</a>
      </div>
    </div>
  </section>`);
  const continueLink = $("#study-continue");
  if (!S.sb || !S.user) return;
  try {
    const {data: attempts, error} = await S.sb.from("part_progress").select("part_id,last_slide")
      .eq("user_id", S.user.id).eq("done", false).order("updated_at", {ascending: false}).limit(5);
    if (error || !attempts?.length) return;
    const {data: parts, error: partError} = await S.sb.from("parts").select("id,chapter_id,title")
      .in("id", attempts.map(row => row.part_id)).eq("status", "published");
    if (partError || !continueLink.isConnected) return;
    const last = attempts.find(row => parts?.some(part => part.id === row.part_id));
    const lesson = parts?.find(part => part.id === last?.part_id);
    if (!lesson) return;
    continueLink.href = `#/learn/${encodeURIComponent(lesson.chapter_id)}/${encodeURIComponent(lesson.id)}`;
    continueLink.innerHTML = `Continue lesson <span aria-hidden="true">↗</span>`;
    $("#study-next-lesson").textContent = `Pick up ${lesson.title}${last.last_slide > 1 ? ` on slide ${last.last_slide}` : ""}.`;
  } catch { /* Subject selection remains available if progress is unavailable. */ }
}

function examRoom() {
  view(`<section class="study-focus" aria-labelledby="exam-title">
    <p class="study-eyebrow">Student study room</p>
    <h1 id="exam-title">Exam prep</h1>
    <div class="study-options">
      <a class="study-choice" href="#/practice"><strong>Practise by subject</strong><span>Choose a topic and work through practice questions.</span><b aria-hidden="true">↗</b></a>
      <a class="study-choice" href="#/mytests"><strong>Assigned tests</strong><span>Start or resume a test, or view a released result.</span><b aria-hidden="true">↗</b></a>
    </div>
  </section>`);
}

export function registerStudentRoom() {
  route(/^\/(workspace|home)$/, openStudentRoom);
  route(/^\/exams$/, examRoom);
}

export function updateRoomFrame() {
  const shell = $(".study-shell");
  if (!shell) return;
  shell.classList.toggle("study-home", ["/command", "/workspace", "/home"].includes(here()));
}
