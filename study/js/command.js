// Educator Academic Command Centre & Power Scheduling (#/command).
import { $, S, esc, need, toast, route } from "./core.js";
import { view } from "./shell.js";
import { renderProductionConsoleHtml, mountProductionConsole } from "./production_console.js?v=production-activity";
import { openTeacherRoom } from "./study-room.js?v=reference";

const CHAPTER_CATALOG = [
  ["MATH-10-CH08", "Mathematics · 8. Introduction to Trigonometry (Board Theory)"],
  ["MATH-10-CH09", "Mathematics · 9. Some Applications of Trigonometry (Board Theory)"],
  ["SCI-10-CH01", "Science · 1. Chemical Reactions & Equations (Board Theory)"],
  ["SCI-10-PRAC", "Science · Prescribed Practicals (Internal Assessment)"],
  ["SST-10-H02", "Social Science · History Nationalism in India (+ Map)"],
  ["ENG-10-READ", "English · Reading Comprehension (Section A 20m)"],
];

async function commandCentre(mode) {
  let students = [];
  let auditEntries = [];

  if (S.sb) {
    try {
      const [{ data: profs }, { data: aud }] = await Promise.all([
        S.sb.from("profiles").select("id,display_name,username,role,approved").neq("role", "teacher").eq("approved", true).limit(30),
        S.sb.from("authority_audit_log").select("horizon,actor_role,reason,created_at").order("created_at", { ascending: false }).limit(10),
      ]);
      if (profs && profs.length) {
        students = profs.map((p) => ({
          id: p.id, display_name: p.display_name || p.username, math_profile: "standard_041", readiness: "developing", accuracy: null, conflict: null,
        }));
      }
      if (aud && aud.length) auditEntries = aud;
    } catch (e) { /* Offline / pre-migration preview fallback */ }
  }

  const escalated = students.filter((s) => s.conflict);
  const selectedId = students[0]?.id || "";

  view(`
  <section class="study-focus">
    <p class="study-eyebrow">Teacher study room</p>
    <h1>${mode === "schedule" ? "Class scheduling" : "Student records"}</h1>
    <section class="study-panel" aria-label="Power Scheduler" ${mode === "schedule" ? "" : "hidden"}>
      <div class="row" style="gap:10px">
        <div class="grow">
          <label for="psScope">Scope</label>
          <select id="psScope">
            <option value="cohort">Entire Cohort</option>
            <option value="individual">Individual Student</option>
            <option value="selection">Selected Group</option>
          </select>
        </div>
        <div class="grow">
          <label for="psStudent">Target Student (if individual)</label>
          <select id="psStudent">${students.map((s) => `<option value="${esc(s.id)}">${esc(s.display_name)}</option>`).join("")}</select>
        </div>
      </div>
      <div class="row" style="gap:10px;margin-top:8px">
        <div class="grow">
          <label for="psChapter">Chapter / Module</label>
          <select id="psChapter">${CHAPTER_CATALOG.map(([c, l]) => `<option value="${c}">${esc(l)}</option>`).join("")}</select>
        </div>
        <div class="grow">
          <label for="psKind">Activity Type</label>
          <select id="psKind">
            <option value="assessment">Mandatory Assessment</option>
            <option value="lesson">Canonical Lesson</option>
            <option value="revision">Spaced Revision</option>
            <option value="remedial">Remedial Intervention</option>
          </select>
        </div>
      </div>
      <div class="row" style="gap:10px;margin-top:8px">
        <div><label for="psDay">Scheduled Date</label><input id="psDay" type="date"></div>
        <div><label for="psMin">Est. Minutes</label><input id="psMin" type="number" min="10" max="180" value="35"></div>
        <label class="ck" style="align-self:flex-end;margin-bottom:8px"><input id="psMand" type="checkbox" checked>Mandatory (AI Protected)</label>
      </div>
      <div id="psPreview" class="wn small" style="margin:10px 0" hidden></div>
      <button class="pri" id="psDispatch" type="button" style="margin-top:8px">Save class directive</button>

    </section>

    <section class="study-panel" aria-label="Escalations and individual student records" ${mode === "records" ? "" : "hidden"}>
      ${escalated.length ? escalated.map((s) => `
        <div class="wn" style="margin-bottom:10px">
          <b>${esc(s.display_name)}:</b> ${esc(s.conflict)}
          <div class="small" style="margin-top:6px"><button class="small" data-resolve="${esc(s.id)}" type="button">Approve Split Workload Alternative</button></div>
        </div>`).join("") : '<div class="okb">No unresolved schedule conflicts.</div>'}

      <h3 style="margin-top:14px">Student Drill-Down</h3>
      ${students.map((s) => `
        <div class="atlas-node" style="margin-bottom:8px">
          <div class="row" style="justify-content:space-between">
            <b>${esc(s.display_name)}</b>

          </div>

        </div>`).join("")}

      <details class="study-details"><summary>Recent activity</summary>
      ${auditEntries.slice(0, 4).map((a) => `<div class="small mut" style="padding:4px 0;border-bottom:1px solid var(--line)"><b>[Horizon ${esc(a.horizon)} · ${esc(a.actor_role)}]</b> ${esc(a.reason)}</div>`).join("")}
      </details>
    </section>
  </section>`);

  $("#psDispatch").onclick = async () => {
    const scope = $("#psScope").value;
    const ch = $("#psChapter").value;
    const mins = Number($("#psMin").value) || 35;
    const mand = $("#psMand").checked;
    const day = $("#psDay").value;
    const targets = scope === "individual" ? [$("#psStudent").value || selectedId] : students.map((s) => s.id);
    if (!day || !targets.some(Boolean)) return toast("Choose a date and at least one student.", "bad");
    if (S.sb && S.user) {
      try {
        need(await S.sb.from("educator_directives").insert({
          scope, target_user_ids: targets, activity_kind: $("#psKind").value, title: ch + " · " + $("#psKind").value,
          scheduled_day: day, estimated_minutes: mins, is_mandatory: mand,
          idempotency_key: `ui:${scope}:${ch}:${day}:${mand}`, created_by: S.user.id,
        }));
      } catch (e) { return toast(e.message, "bad"); }
    } else {
      return toast("Sign in to save a class directive.", "bad");
    }
    const prev = $("#psPreview");
    prev.hidden = false;
    prev.className = "okb small";
    prev.textContent = `Directive queued idempotently for ${targets.length} student(s) on ${day} (${mins} min · Mandatory=${mand}).`;
    toast("Power Schedule directive recorded.");
  };

}

export function register() {
  route(/^\/command$/, openTeacherRoom);
  route(/^\/command\/(schedule|records)$/, match => commandCentre(match[1]));
  route(/^\/command\/(ask|production|review)$/, async match => {
    view(renderProductionConsoleHtml(match[1]));
    await mountProductionConsole();
  });
}
