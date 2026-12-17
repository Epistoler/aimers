// Atlas: Structured Academic Intelligence Visualization + Accessible List Representation (#/atlas).
import { $, S, esc, route } from "./core.js";
import { view } from "./shell.js";

const ATLAS_UNITS = [
  { code: "MATH-10-CH06", subject: "Mathematics", title: "6. Triangles", scope: "board_theory", status: "done", prereqs: [], mandatory: false },
  { code: "MATH-10-CH08", subject: "Mathematics", title: "8. Introduction to Trigonometry", scope: "board_theory", status: "current", prereqs: ["MATH-10-CH06"], mandatory: true, remedial: "sin²θ + cos²θ = 1 primer (reconnects here)" },
  { code: "MATH-10-CH09", subject: "Mathematics", title: "9. Some Applications of Trigonometry", scope: "board_theory", status: "upcoming", prereqs: ["MATH-10-CH08"], mandatory: false },
  { code: "SCI-10-CH09", subject: "Science (086)", title: "9. Light: Reflection and Refraction", scope: "board_theory", status: "done", prereqs: [], mandatory: false },
  { code: "SCI-10-PRAC", subject: "Science (086)", title: "Prescribed Laboratory Practicals (12)", scope: "internal_assessment", status: "upcoming", prereqs: ["SCI-10-CH09"], mandatory: true },
  { code: "SST-10-H02", subject: "Social Science (087)", title: "History · Nationalism in India", scope: "board_theory", status: "current", prereqs: [], mandatory: false },
  { code: "SST-10-E05", subject: "Social Science (087)", title: "Economics · Consumer Rights", scope: "project_work", status: "excluded_board_mock", prereqs: [], mandatory: false },
  { code: "ENG-10-READ", subject: "English (184)", title: "Reading Comprehension (20m)", scope: "board_theory", status: "upcoming", prereqs: [], mandatory: true },
];

let accessibleList = false;

async function atlasScreen() {
  let mathProfile = "Standard (041)";
  if (S.sb && S.user) {
    try {
      const { data } = await S.sb.from("student_profiles_academic").select("math_profile").eq("user_id", S.user.id).maybeSingle();
      if (data && data.math_profile === "basic_241") mathProfile = "Basic (241)";
    } catch (e) { /* ok */ }
  }

  view(`
  <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:14px">
    <div>
      <h1 style="margin:0">Atlas · Academic Journey</h1>
      <p class="mut small" style="margin:2px 0 0 0">Common CBSE 2026–27 Curriculum Graph (82 reconciled units · ${esc(mathProfile)})</p>
    </div>
    <div class="row" style="gap:8px">
      <button id="atlasModeBtn" type="button" aria-pressed="${accessibleList}">
        ${accessibleList ? "Switch to Spatial Graph" : "Accessible List View"}
      </button>
      <a class="btn pri" href="#/workspace">Return to Workspace</a>
    </div>
  </div>

  ${accessibleList ? renderListMode() : renderSpatialGraphMode()}`);

  $("#atlasModeBtn").onclick = () => {
    accessibleList = !accessibleList;
    atlasScreen();
  };
}

function renderSpatialGraphMode() {
  return `
  <section class="card atlas-canvas" aria-label="Living Spatial Curriculum Graph">
    <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px">
      <span class="small mut">Living Atlas Progression · Animated flow shows active prerequisites & adaptive recovery</span>
      <span class="pill xp">⚡ Active Node: Trigonometry (Ch. 8)</span>
    </div>
    <svg viewBox="0 0 820 118" width="100%" height="118" role="img" aria-label="Living Prerequisite Path from Triangles through Trigonometry (with temporary remedial branch) to Applications">
      <defs>
        <linearGradient id="edgeCyan" gradientUnits="userSpaceOnUse" x1="110" y1="45" x2="620" y2="45">
          <stop offset="0%" stop-color="#34d399"/><stop offset="50%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#818cf8"/>
        </linearGradient>
      </defs>
      <path class="sg-flow-edge" d="M 110 45 L 360 45 L 620 45" stroke="url(#edgeCyan)" stroke-width="3" fill="none"/>
      <path class="sg-flow-edge" d="M 360 45 Q 360 96 450 86 Q 520 76 400 45" stroke="#fbbf24" stroke-width="2.2" fill="none"/>
      <circle cx="110" cy="45" r="10" fill="#34d399"/><text x="65" y="22" fill="#cbd5e1" font-size="12">CH06 Done</text>
      <circle class="sg-node-beacon" cx="360" cy="45" r="12" fill="rgba(56,189,248,0.28)"/>
      <circle cx="360" cy="45" r="10" fill="#38bdf8"/><text x="315" y="22" fill="#f1f5f9" font-size="12" font-weight="bold">CH08 Living Node</text>
      <circle cx="445" cy="84" r="7" fill="#fbbf24"/><text x="462" y="88" fill="#fef3c7" font-size="11">Remedial branch reconnects</text>
      <circle cx="620" cy="45" r="10" fill="#818cf8"/><text x="580" y="22" fill="#cbd5e1" font-size="12">CH09 Next</text>
    </svg>

    <div class="atlas-row" style="margin-top:12px">
      ${ATLAS_UNITS.map((u) => `
        <article class="atlas-node ${u.status === "done" ? "done" : u.remedial ? "remedial" : u.scope !== "board_theory" ? "excluded" : ""}">
          <div class="small mut">${esc(u.subject)} · ${esc(u.code)}</div>
          <b style="display:block;margin:4px 0">${esc(u.title)}</b>
          <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">
            <span class="pill ${u.status === "done" ? "ok" : ""}">${esc(u.status)}</span>
            <span class="pill">${esc(u.scope)}</span>
            ${u.mandatory ? '<span class="pill mandatory">Mandatory</span>' : ""}
          </div>
          ${u.remedial ? `<div class="wn small" style="margin-top:8px">Branch: ${esc(u.remedial)}</div>` : ""}
        </article>`).join("")}
    </div>
  </section>`;
}

function renderListMode() {
  return `
  <section class="card" aria-label="Accessible Curriculum List">
    <table style="width:100%;border-collapse:collapse">
      <thead>
        <tr><th style="text-align:left;padding:8px">Code</th><th style="text-align:left;padding:8px">Chapter / Module</th><th style="text-align:left;padding:8px">Exam Scope</th><th style="text-align:left;padding:8px">Status</th></tr>
      </thead>
      <tbody>
        ${ATLAS_UNITS.map((u) => `
          <tr style="border-top:1px solid var(--line)">
            <td style="padding:8px">${esc(u.code)}</td>
            <td style="padding:8px"><b>${esc(u.title)}</b>${u.prereqs.length ? `<div class="small mut">Requires: ${esc(u.prereqs.join(", "))}</div>` : ""}</td>
            <td style="padding:8px"><span class="pill">${esc(u.scope)}</span></td>
            <td style="padding:8px">${esc(u.status)}${u.mandatory ? " · Mandatory" : ""}</td>
          </tr>`).join("")}
      </tbody>
    </table>
  </section>`;
}

export const register = () => route(/^\/atlas$/, atlasScreen);
