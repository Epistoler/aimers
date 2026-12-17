// Remote Academic Production Host, Persistent AIMERS AI Assistant & Production Calendar.
// Docked inside the unified Spatial Glassmorphic Educator Command Centre (#/command).
import { $, S, esc, toast, api } from "./core.js";

export const JOB_KINDS = [
  ["chapter_creation", "Chapter Creation"],
  ["canonical_lesson", "Canonical Lesson"],
  ["actai_slides", "ACTAI Interactive Slides"],
  ["manim_visual", "Manim Educational Visualisation"],
  ["authentic_pyq_ingestion", "Authentic CBSE PYQ Ingestion"],
  ["question_generation", "Current-Pattern Questions"],
  ["worked_examples", "Worked Examples & Marking Scheme"],
  ["revision_material", "Spaced Revision Material"],
  ["assessment_creation", "Board Assessment Creation"],
  ["content_repair", "Content Repair & Improvement"],
];

function defaultState() {
  return {
    hosts: [], jobs: [], artifacts: [], connected: false,
    chat: [{ role: "assistant", content: "Tell AIMERS AI which chapter and teaching priorities you want to work on." }],
    conversation_id: null,
  };
}

async function runtimeCall(path, method = "GET", body = null) {
  const base = (window.AIMERS_RUNTIME_URL || "").replace(/\/$/, "");
  if (!base || !S.session?.access_token) return null;
  const r = await fetch(base + path, {
    method,
    headers: {
      Authorization: "Bearer " + S.session.access_token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || ("HTTP " + r.status));
  return r.json();
}

export function renderProductionConsoleHtml(focus = "ask") {
  const title = {ask: "Ask AIMERS", production: "Production queue", review: "Review drafts"}[focus];
  return `
  <section class="study-focus" id="prodConsoleRoot" aria-label="${title}">
    <p class="study-eyebrow">Teacher study room</p><h1>${title}</h1>
    <div class="row study-connection" ${focus === "production" ? "" : "hidden"}>
      <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">
        <div class="sg-host-pill" id="pcHostBeacon">
          <span class="sg-host-dot online" id="pcHostDot"></span>
          <span id="pcHostLabel">Personal PC: Checking...</span>
        </div>
      </div>
    </div>

    <div id="pcOfflineNotice" class="wn small" data-production-notice="${focus}" hidden>
      No recent PC heartbeat. Saved jobs wait in Supabase for an available worker.
    </div>

    <div>
      <!-- Persistent AIMERS AI Assistant -->
      <div class="study-panel study-chat" ${focus === "ask" ? "" : "hidden"}>
        <div class="sg-chat-log" id="aiChatLog" aria-live="polite"></div>
        <div id="aiPlanProposalCard" class="okb small" style="margin-bottom:10px" hidden></div>
        <div class="row" style="gap:8px">
          <input id="aiChatInput" type="text" class="grow" placeholder="What should we work on?" aria-label="Message AIMERS AI">
          <button class="pri" id="btnAiSend" type="button">Send</button>
        </div>
      </div>

      <!-- IST Production Calendar & Queue -->
      <div class="study-panel" ${focus === "production" ? "" : "hidden"}>
        <details class="study-details"><summary>Schedule a job · IST</summary>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <div class="grow">
            <label for="prodCh">Chapter</label>
            <input id="prodCh" type="text" placeholder="MATH-10-CH08">
          </div>
          <div class="grow">
            <label for="prodKind">Production Job Type</label>
            <select id="prodKind">${JOB_KINDS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select>
          </div>
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px">
          <div class="grow">
            <label for="prodWhen">Scheduled Start (IST)</label>
            <input id="prodWhen" type="datetime-local">
          </div>
          <div>
            <label for="prodPriority">Priority (1=Urgent)</label>
            <input id="prodPriority" type="number" min="1" max="5" value="2" style="width:84px">
          </div>
          <div class="grow">
            <label for="prodRecurrence">Recurrence (Optional)</label>
            <select id="prodRecurrence">
              <option value="">One-off job</option>
              <option value="weekly">Weekly Revision</option>
              <option value="daily_window">Nightly PC Window</option>
            </select>
          </div>
        </div>
        <button class="pri small" id="btnAddProdJob" type="button" style="margin-top:8px">+ Schedule Production Job</button>
        </details>
        <div id="prodQueueList" style="margin-top:12px"></div>
      </div>
    </div>

    <!-- Verification & Artifact Library Inspector -->
    <div class="study-panel" ${focus === "review" ? "" : "hidden"}>
      <div id="prodArtifactList"></div>
    </div>
  </section>`;
}

export async function mountProductionConsole() {
  const state = defaultState();

  async function getStatus() {
    try {
      const rtHosts = await runtimeCall("/api/v1/educator/production/hosts");
      const live = rtHosts ? {
        hosts: rtHosts.hosts,
        jobs: (await runtimeCall("/api/v1/educator/production/jobs")).jobs,
        artifacts: (await runtimeCall("/api/v1/educator/production/artifacts")).artifacts,
      } : await api("prod_list", {});
      if (![live.hosts, live.jobs, live.artifacts].every(Array.isArray)) throw Error("Invalid production status.");
      Object.assign(state, live, {connected: true});
    } catch (error) {
      state.connected = false;
      toast(error.message || "AIMERS production connection is unavailable.", "bad");
    }
  }

  await getStatus();

  let pendingProposal = null;

  function renderAll() {
    // 1. Host beacon
    const host = state.hosts[0];
    const isOnline = state.connected && host && (host.effective_status || host.status) === "online" &&
      Date.now() - Date.parse(host.last_heartbeat_at) <= 90000;
    const dot = $("#pcHostDot");
    const lbl = $("#pcHostLabel");
    const offlineBanner = $("#pcOfflineNotice");
    if (dot) dot.className = "sg-host-dot " + (isOnline ? "online" : "offline");
    if (lbl) lbl.textContent = !state.connected ? "AIMERS connection unavailable"
      : isOnline ? `Personal PC online (${host.host_id})` : "Personal PC offline · cloud queue available";
    if (offlineBanner) offlineBanner.hidden = offlineBanner.dataset.productionNotice !== "production" || !state.connected || !!isOnline;

    // 2. Chat log
    const log = $("#aiChatLog");
    if (log) {
      log.innerHTML = state.chat.map((t) => `
        <div class="sg-chat-bubble ${t.role === "user" ? "user" : "assistant"}">
          <div class="small mut" style="margin-bottom:2px">${t.role === "user" ? "Educator" : "AIMERS AI"}</div>
          <div>${esc(t.content)}</div>
        </div>`).join("");
      log.scrollTop = log.scrollHeight;
    }

    // 3. Plan proposal approval card
    const propEl = $("#aiPlanProposalCard");
    if (propEl) {
      if (pendingProposal?.items?.length) {
        propEl.hidden = false;
        propEl.innerHTML = `
          <b>Proposed Plan (${esc(pendingProposal.chapter_code)} · IST · $0 Paid Cap):</b>
          ${(pendingProposal.items || []).map((it) => `${esc(it.job_kind)} (P${it.priority})`).join(" → ")}
          <div style="margin-top:6px"><button class="pri small" id="btnApproveAiPlan" type="button">Approve &amp; Queue ${pendingProposal.items.length} Jobs</button></div>`;
        $("#btnApproveAiPlan").onclick = async (event) => {
          event.currentTarget.disabled = true;
          try {
            while (pendingProposal.items.length) {
              const item = pendingProposal.items[0];
              const key = `ui:${pendingProposal.id}:${item.chapter_code}:${item.job_kind}`;
              await addJob(item.chapter_code, item.job_kind, `${item.chapter_code} · ${item.job_kind}`,
                item.scheduled_for, item.priority, "", key);
              pendingProposal.items.shift();
            }
            pendingProposal = null;
            state.chat.push({ role: "assistant", content: "AIMERS confirmed the jobs in the production queue." });
          } catch (error) {
            toast(error.message, "bad");
          }
          renderAll();
        };
      } else {
        propEl.hidden = true;
        propEl.innerHTML = "";
      }
    }

    // 4. Jobs queue
    const qEl = $("#prodQueueList");
    if (qEl) {
      qEl.innerHTML = state.jobs.length ? state.jobs.map((j) => `
        <div class="atlas-node" style="margin-bottom:8px">
          <div class="row" style="justify-content:space-between;align-items:center;gap:6px">
            <b>${esc(j.title || j.chapter_code)}</b>
            <span class="${j.status === "running" ? "sg-stage-pulse" : "pill"}">${esc(j.status)} · ${j.progress_pct || 0}%</span>
          </div>
          <div class="small mut">${esc(j.chapter_code)} · ${esc(j.job_kind)} · P${j.priority || 3} · ${esc((j.scheduled_for || "").slice(0, 16).replace("T", " "))} IST</div>
          <div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">
            ${j.status === "paused" || j.status === "quota_paused" ? `<button class="small" data-job-act="resume" data-job-id="${esc(j.id)}" type="button">Resume</button>` : ""}
            ${["scheduled", "queued", "running"].includes(j.status) ? `<button class="small" data-job-act="pause" data-job-id="${esc(j.id)}" type="button">Pause</button>` : ""}
            ${j.status !== "cancelled" && j.status !== "completed" ? `<button class="small" data-job-act="cancel" data-job-id="${esc(j.id)}" type="button">Cancel</button>` : ""}
          </div>
        </div>`).join("") : '<div class="small mut">No scheduled production jobs.</div>';

      qEl.querySelectorAll("button[data-job-act]").forEach((btn) => {
        btn.onclick = () => controlJob(btn.dataset.jobId, btn.dataset.jobAct);
      });
    }

    // 5. Artifacts verification inspector
    const aEl = $("#prodArtifactList");
    if (aEl) {
      aEl.innerHTML = state.artifacts.length ? state.artifacts.map((a) => {
        const passed = a.deterministic_checks?.passed && a.independent_review?.approved;
        return `
          <div class="atlas-node ${a.published ? "done" : passed ? "" : "excluded"}" style="margin-bottom:8px">
            <div class="row" style="justify-content:space-between;align-items:center;gap:8px">
              <b>${esc(a.title)}</b>
              <span class="pill">${esc(a.provenance_kind)} · ${esc(a.review_status)}</span>
            </div>
            <div class="small mut">${esc(a.chapter_code)} · ${esc(a.source_reference)} · SymPy/Checks: ${passed ? "Passed" : "Rejected / Held"}</div>
            ${a.published ? '<div class="small" style="color:var(--sg-emerald);margin-top:4px">Published to AIMERS Academic Library</div>' :
              passed ? `<div style="margin-top:6px"><button class="pri small" data-art-pub="${esc(a.id)}" type="button">Approve &amp; Publish Verified Content</button></div>` :
              '<div class="small" style="color:var(--sg-coral);margin-top:4px">Blocked from publication until repaired (verification gate failed).</div>'}
          </div>`;
      }).join("") : '<div class="small mut">No staged artifacts yet.</div>';

      aEl.querySelectorAll("button[data-art-pub]").forEach((btn) => {
        btn.onclick = () => approveArtifact(btn.dataset.artPub);
      });
    }
  }

  async function addJob(chapter_code, job_kind, title, whenIso, priority, recurrence = "", key = crypto.randomUUID()) {
    if (!chapter_code) throw Error("Enter a chapter code.");
    const job = {
      chapter_code, job_kind, title, scheduled_for: whenIso || new Date().toISOString(),
      priority: Number(priority) || 3, recurrence_rule: recurrence || null,
      timezone_name: "Asia/Kolkata", idempotency_key: key,
    };
    const rt = await runtimeCall("/api/v1/educator/production/jobs", "POST", job);
    const saved = rt?.id ? rt : (await api("prod_schedule", job)).job;
    if (!saved?.id) throw Error("The server did not confirm this job.");
    state.jobs = [saved, ...state.jobs.filter(row => row.id !== saved.id)];
  }

  async function controlJob(jobId, action) {
    try {
      const rt = await runtimeCall(`/api/v1/educator/production/jobs/${encodeURIComponent(jobId)}/control`, "POST", { action });
      const saved = rt?.job || rt || (await api("prod_control", {job_id: jobId, action})).job;
      if (saved?.id !== jobId) throw Error("The server did not confirm this change.");
      state.jobs = state.jobs.map(row => row.id === jobId ? saved : row);
      renderAll();
    } catch (error) { toast(error.message, "bad"); }
  }

  async function approveArtifact(artId) {
    try {
      const rt = await runtimeCall(`/api/v1/educator/production/artifacts/${encodeURIComponent(artId)}/review`, "POST", { approve: true });
      const saved = rt?.artifact || rt || (await api("prod_artifact_review", {artifact_id: artId, approve: true})).artifact;
      if (saved?.id !== artId) throw Error("The server did not confirm the artifact review.");
      state.artifacts = state.artifacts.map(row => row.id === artId ? saved : row);
      renderAll();
    } catch (error) { toast(error.message, "bad"); }
  }

  let sending = false;
  async function sendChat() {
    const input = $("#aiChatInput");
    const message = (input?.value || "").trim();
    if (!message || sending) return;
    sending = true;
    const request_id = crypto.randomUUID();
    const submit = $("#btnAiSend");
    if (submit) submit.disabled = true;
    try {
      const request = {message, request_id, conversation_id: state.conversation_id, timezone_name: "Asia/Kolkata"};
      const rt = await runtimeCall("/api/v1/educator/assistant/chat", "POST", request);
      const result = rt || await api("educator_chat", request);
      const reply = result?.reply || result?.turn?.text;
      if (!result?.conversation_id || !reply) throw Error("AIMERS did not return a saved conversation.");
      state.conversation_id = result.conversation_id;
      state.chat.push({role: "user", content: message}, {role: "assistant", content: reply});
      pendingProposal = result.proposed_plan?.items?.length
        ? {...result.proposed_plan, id: request_id, items: [...result.proposed_plan.items]} : null;
      if (pendingProposal) state.chat.push({role: "assistant", content: "Your guidance is saved in this conversation. Existing queue jobs use the chapter and job type only."});
      if (input.value.trim() === message) input.value = "";
      renderAll();
    } catch (error) {
      toast(error.message || "Could not reach AIMERS.", "bad");
    } finally {
      sending = false;
      if (submit) submit.disabled = false;
    }
  }

  if ($("#btnAiSend")) $("#btnAiSend").onclick = sendChat;
  if ($("#aiChatInput")) {
    $("#aiChatInput").onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); sendChat(); } };
  }
  if ($("#btnAddProdJob")) {
    $("#btnAddProdJob").onclick = async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const chapter = $("#prodCh").value.trim();
        const kind = $("#prodKind").value;
        const time = $("#prodWhen").value;
        await addJob(chapter, kind, `${chapter} · ${kind}`, time ? time + ":00+05:30" : "",
          Number($("#prodPriority").value) || 3, $("#prodRecurrence").value || "");
        renderAll();
        toast("AIMERS confirmed the job in the production queue.");
      } catch (error) { toast(error.message, "bad"); }
      finally { button.disabled = false; }
    };
  }

  renderAll();
}
