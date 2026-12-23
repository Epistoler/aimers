// Remote Academic Production Host, Persistent AIMERS AI Assistant & Production Calendar.
// Docked inside the unified Spatial Glassmorphic Educator Command Centre (#/command).
import { $, S, esc, toast, api } from "./core.js";
import { icon } from "./icons.js";
import { studioLinks } from "./studio.js";
import { makeProductionPlan, wantsPlan } from "./production-plan.js";
import { providerChoiceMarkup, providerChoiceNames } from "./production-providers.js";
import { teacherReplyMarkup, wantsContentCounts, fetchContentCounts } from "./teacher-chat.js";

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
    chat: [],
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
  const title = {ask: "Talk to AIMERS", production: "Production queue", review: "Review drafts"}[focus];
  return `
  <section class="study-focus flow-heading" id="prodConsoleRoot" aria-label="${title}" data-console-view="${focus}">
    ${focus === "ask" ? "" : studioLinks()}
    <h1>${title}</h1>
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
        <p class="study-chat-start" id="aiChatStart">What would you like to prepare?</p>
        <div class="sg-chat-log" id="aiChatLog" role="log" aria-label="Conversation"></div>
        <div id="aiPlanProposalCard" class="okb small" style="margin-bottom:10px" hidden></div>
        <div class="row" style="gap:8px">
          <textarea id="aiChatInput" rows="2" maxlength="2000" class="grow" placeholder="Try: Prepare Maths Ch 1" aria-label="Message AIMERS AI"></textarea>
          <button class="scene-icon" id="btnAiSend" type="button" aria-label="Send" title="Send">${icon("arrow-up")}</button>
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
  const root = $("#prodConsoleRoot");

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
  if (!root?.isConnected) return;

  let pendingProposal = null;
  let renderedTurns = 0;

  function renderAll() {
    if (!root.isConnected) return;
    // 1. Host beacon
    const host = state.hosts[0];
    const isOnline = state.connected && host && (host.effective_status || host.status) === "online" &&
      Date.now() - Date.parse(host.last_heartbeat_at) <= 90000;
    const relayOnline = host?.capabilities?.ai_provider_online;
    const dot = $("#pcHostDot");
    const lbl = $("#pcHostLabel");
    const offlineBanner = $("#pcOfflineNotice");
    if (dot) dot.className = "sg-host-dot " + (isOnline ? "online" : "offline");
    if (lbl) lbl.textContent = !state.connected ? "AIMERS connection unavailable"
      : !isOnline ? "Personal PC offline · cloud queue available"
      : relayOnline === false ? "Personal PC online · AI relay unavailable"
      : relayOnline === true ? "Personal PC and AI relay online" : "Personal PC online";
    if (offlineBanner) offlineBanner.hidden = offlineBanner.dataset.productionNotice !== "production" || !state.connected || !!isOnline;

    // 2. Chat log
    const log = $("#aiChatLog");
    if (log) {
      const previousScroll = log.scrollTop;
      const showLatest = renderedTurns < state.chat.length;
      log.innerHTML = state.chat.map((t) => `
        <div class="sg-chat-bubble ${t.role === "user" ? "user" : "assistant"}">
          <small class="chat-author">${t.role === "user" ? "You" : "AIMERS"}</small>
          <div class="chat-message">${t.role === "user" ? esc(t.content) : teacherReplyMarkup(t.content)}</div>
          ${t.model ? `<small class="mut">Answered by ${esc(t.model)}</small>` : ""}
          ${t.connections ? '<a class="flow-action" href="#/connections">Open API connections</a>' : ""}
        </div>`).join("");
      log.hidden = !state.chat.length;
      const start = $("#aiChatStart");
      if (start) start.hidden = state.chat.length > 0;
      const latest = log.lastElementChild;
      log.scrollTop = showLatest && latest
        ? log.scrollTop + latest.getBoundingClientRect().top - log.getBoundingClientRect().top
        : previousScroll;
      renderedTurns = state.chat.length;
    }

    // 3. Plan proposal approval card
    const propEl = $("#aiPlanProposalCard");
    if (propEl) {
      if (pendingProposal?.items?.length) {
        propEl.hidden = false;
        const proposed = pendingProposal;
        const availableProviders = Array.isArray(host?.capabilities?.chapter_provider_choices)
          ? host.capabilities.chapter_provider_choices : [];
        const privatePlanners = Array.isArray(host?.capabilities?.private_planner_choices)
          ? host.capabilities.private_planner_choices : [];
        propEl.innerHTML = `
          <h2>Proposed schedule</h2>
          <label for="ai-plan-when">Start (IST)</label>
          <input id="ai-plan-when" type="datetime-local" value="${esc(proposed.when)}" ${proposed.locked ? "disabled" : ""}>
          ${providerChoiceMarkup(availableProviders, proposed.providerChoices, proposed.locked, privatePlanners)}
          <details ${proposed.items.length <= 5 ? "open" : ""}><summary>${proposed.items.length} jobs</summary>
          <ul>${proposed.items.map(item => `<li>${esc(item.label)} · ${esc(JOB_KINDS.find(([id]) => id === item.job_kind)?.[1] || item.job_kind)}</li>`).join("")}</ul></details>
          <button class="flow-action" id="btnApproveAiPlan" type="button">${proposed.items.length === 1 ? "Approve and queue" : `Approve ${proposed.items.length} jobs`} ${icon("arrow-right")}</button>
          <a class="flow-action" href="#/command/production">View production calendar ↗</a>`;
        const when = $("#ai-plan-when");
        when.oninput = () => { proposed.when = when.value; };
        const choiceBox = propEl.querySelector("[data-provider-choices]");
        if (choiceBox) choiceBox.onchange = () => {
          proposed.providerChoices = Object.fromEntries(["plan", "draft", "review"].map(stage => [
            stage, Array.from(choiceBox.querySelectorAll(`input[data-stage="${stage}"]:checked`), input => input.value),
          ]));
          choiceBox.querySelector("summary").textContent = Object.values(proposed.providerChoices).some(list => list.length)
            ? "Provider selection" : "Providers · Automatic";
        };
        $("#btnApproveAiPlan").onclick = async (event) => {
          const button = event.currentTarget;
          const date = proposed.when && new Date(proposed.when + ":00+05:30");
          if (!proposed.locked && (!date || !Number.isFinite(date.getTime()) || date.getTime() <= Date.now())) {
            when.focus();
            return toast("Choose a future date and time in IST.", "bad");
          }
          if (sending || queueing) return;
          queueing = true;
          button.disabled = true;
          when.disabled = true;
          if (choiceBox) choiceBox.querySelectorAll("input").forEach(input => { input.disabled = true; });
          proposed.locked = true;
          try {
            while (proposed.items.length) {
              const item = proposed.items[0];
              const key = `ui:${proposed.id}:${item.chapter_code}:${item.job_kind}`;
              await addJob(item.chapter_code, item.job_kind, `${item.chapter_code} · ${item.job_kind}`,
                date.toISOString(), item.priority, "", key, proposed.providerChoices);
              proposed.items.shift();
            }
            pendingProposal = null;
            state.chat.push({ role: "assistant", content: "AIMERS confirmed the jobs in the production queue. Drafts appear for review after a worker finishes them." });
          } catch (error) {
            toast(error.message, "bad");
          } finally {
            queueing = false;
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
          <div class="small mut">${esc(j.chapter_code)} · ${esc(j.job_kind)} · P${j.priority || 3} · ${esc(
            new Date(j.scheduled_for).toLocaleString("en-IN", {timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short"})
          )} IST</div>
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
        const draftModel = a.payload?.relay_provenance?.model_used;
        const reviewModel = a.independent_review?.reviewer;
        const models = [
          draftModel && `Draft by ${draftModel}`,
          reviewModel && reviewModel !== "deterministic_gate" && `Reviewed by ${reviewModel}`,
        ].filter(Boolean).join(" · ");
        return `
          <div class="atlas-node ${a.published ? "done" : passed ? "" : "excluded"}" style="margin-bottom:8px">
            <div class="row" style="justify-content:space-between;align-items:center;gap:8px">
              <b>${esc(a.title)}</b>
              <span class="pill">${esc(a.provenance_kind)} · ${esc(a.review_status)}</span>
            </div>
            <div class="small mut">${esc(a.chapter_code)} · ${esc(a.source_reference)} · SymPy/Checks: ${passed ? "Passed" : "Rejected / Held"}</div>
            ${models ? `<div class="small mut">${esc(models)}</div>` : ""}
            ${a.published ? '<p>Recorded as approved in the production queue. Check Curriculum for student-visible lessons.</p>' :
              passed ? '<p>Queue artifact ready for review. Open Curriculum to preview and publish a saved lesson.</p><a href="#/studio">Open Curriculum</a>' :
              '<div class="small" style="color:var(--sg-coral);margin-top:4px">Blocked from publication until repaired (verification gate failed).</div>'}
          </div>`;
      }).join("") : '<div class="small mut">No staged artifacts yet.</div>';

    }
  }

  async function addJob(chapter_code, job_kind, title, whenIso, priority, recurrence = "", key = crypto.randomUUID(), choices = {}) {
    if (!chapter_code) throw Error("Enter a chapter code.");
    const job = {
      chapter_code, job_kind, title, scheduled_for: whenIso || new Date().toISOString(),
      priority: Number(priority) || 3, recurrence_rule: recurrence || null,
      timezone_name: "Asia/Kolkata", idempotency_key: key,
    };
    const selected = Object.fromEntries(Object.entries(choices).filter(([,families]) => families.length));
    if (Object.keys(selected).length) {
      job.estimated_resources = { paid_cloud_usd: 0, provider_choices: selected };
    }
    const rt = await runtimeCall("/api/v1/educator/production/jobs", "POST", job);
    const saved = rt?.id ? rt : (await api("prod_schedule", job)).job;
    if (!saved?.id) throw Error("The server did not confirm this job.");
    const confirmed = saved.estimated_resources?.provider_choices;
    if (Object.entries(selected).some(([stage, families]) => {
      const accepted = Array.isArray(confirmed?.[stage]) ? confirmed[stage] : [];
      return accepted.length !== families.length || families.some(family => !accepted.includes(family));
    })) {
      throw Error(`The server did not confirm ${providerChoiceNames(selected)} for this job. Check the production queue before retrying.`);
    }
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

  let sending = false, queueing = false;

  async function planFromMessage(message, id) {
    const known = await S.sb.from("curriculum_backlog").select("chapter_code,chapter_title,status").order("chapter_code");
    if (known.error) throw Error("The curriculum scope could not be verified.");
    return makeProductionPlan(message, known.data || [], id);
  }

  async function sendChat() {
    const input = $("#aiChatInput");
    const message = (input?.value || "").trim();
    if (!message || sending || queueing) return;
    sending = true;
    const request_id = crypto.randomUUID();
    const submit = $("#btnAiSend");
    if (submit) submit.disabled = true;
    try {
      if (wantsContentCounts(message)) {
        const content = await fetchContentCounts(S.sb);
        if (!root.isConnected) return;
        state.chat.push({role:"user", content:message}, {role:"assistant", content});
        if (input.value.trim() === message) input.value = "";
        renderAll();
        return;
      }
      const planning = wantsPlan(message);
      if (planning) {
        try {
          pendingProposal = await planFromMessage(message, request_id);
        } catch (error) {
          pendingProposal = null;
          state.chat.push({role:"user",content:message}, {role:"assistant",content:error.message});
          if (input.value.trim() === message) input.value = "";
          renderAll();
          return;
        }
      }
      let reply = "", result_meta = null;
      try {
        if (planning) {
          state.chat.push({ role: "user", content: message }, { role: "assistant",
            content: `I found ${pendingProposal.scope}. Choose a start time and review the provider choices before queuing.` });
          if (input.value.trim() === message) input.value = "";
          renderAll();
          return;
        }
        const request = {message, request_id, conversation_id:state.conversation_id, timezone_name:"Asia/Kolkata"};
        const rt = await runtimeCall("/api/v1/educator/assistant/chat", "POST", request);
        const result = rt || await api("educator_chat", request);
        result_meta = result;
        reply = String(result?.reply || result?.turn?.text || "").trim();
        if (!result?.conversation_id || !reply) throw Error("AIMERS did not return a saved conversation.");
        state.conversation_id = result.conversation_id;
      } catch (error) {
        if (!planning) throw error;
      }
      const statusReply = /^Live AIMERS telemetry\s*:/i.test(reply) || /Settings\s*→\s*AI\b/i.test(reply);
      const model = String(result_meta?.provider || result_meta?.model || result_meta?.turn?.provider || result_meta?.turn?.model || "").trim().slice(0, 120);
      const planNote = planning
        ? `I found ${pendingProposal.scope}. ${pendingProposal.when ? "Review the start time and approve when ready." : "Choose a start time in IST, then approve to queue the work."}`
        : "";
      const turn = statusReply
        ? {content:[planNote, "You can prepare a schedule here. If you need open-ended AI help, check your approved models in API connections."].filter(Boolean).join("\n\n"), connections:true}
        : {content:[reply, planNote].filter(Boolean).join("\n\n"), model};
      state.chat.push({role:"user",content:message},{role:"assistant",...turn});
      if (!root.isConnected) return;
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
    $("#aiChatInput").onkeydown = (ev) => { if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); sendChat(); } };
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
