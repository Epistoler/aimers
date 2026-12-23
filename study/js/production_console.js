// Remote Academic Production Host, Persistent AIMERS AI Assistant & Production Calendar.
// Docked inside the unified Spatial Glassmorphic Educator Command Centre (#/command).
import { $, S, esc, toast, api } from "./core.js";
import { icon } from "./icons.js";
import { studioLinks } from "./studio.js";
import { makeProductionPlan, wantsPlan } from "./production-plan.js";
import { providerChoiceMarkup, providerChoiceNames } from "./production-providers.js";
import { teacherReplyMarkup, wantsContentCounts, fetchContentCounts } from "./teacher-chat.js";
import { teacherChatHistory, fetchTeacherChatHistory, fetchTeacherChatTurns } from "./teacher-chat-history.js";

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
    ${focus === "ask" ? "" : `<h1>${title}</h1>`}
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
      ${focus === "ask" ? `
        <div class="teacher-chat-room">
          <details class="teacher-chat-history" id="aiChatHistory">
            <summary>Conversations</summary>
            <button id="btnNewAiChat" type="button">${icon("pencil-line")} New chat</button>
            <p id="aiChatHistoryStatus" class="small" role="status"></p>
            <ul id="aiChatThreads" aria-label="Saved conversations"></ul>
          </details>
          <div class="teacher-chat-main">
            <header class="teacher-chat-heading">
              <h1>${title}</h1>
              <label class="teacher-chat-provider">
                <span class="study-sr">Chat provider</span>
                <select id="aiChatProvider" aria-label="Chat provider">
                  <option value="relay">Private Relay · Automatic</option>
                  <option value="cloud">Cloud chat</option>
                </select>
              </label>
            </header>
            <div class="teacher-chat-transcript" id="aiChatTranscript">
              <div class="study-chat-start" id="aiChatStart">
                ${icon("sparkles")}
                <h2>What are you working on?</h2>
                <button type="button" id="btnAiChatExample">Check how much content is ready ${icon("arrow-right")}</button>
              </div>
              <div class="sg-chat-log" id="aiChatLog" role="log" aria-label="Conversation"></div>
              <div id="aiPlanProposalCard" class="okb small" hidden></div>
              <p id="aiChatStatus" role="status"></p>
            </div>
            <form class="teacher-chat-composer" id="aiChatForm">
              <textarea id="aiChatInput" rows="1" maxlength="2000" placeholder="Message AIMERS" aria-label="Message AIMERS" required></textarea>
              <button class="scene-icon" id="btnAiSend" type="submit" aria-label="Send" title="Send">${icon("arrow-up")}</button>
            </form>
          </div>
        </div>` : ""}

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

  if (!root?.isConnected) return;

  let pendingProposal = null;
  let renderedTurns = -1;
  let sending = false, queueing = false, opening = false;
  const chat = root.dataset.consoleView === "ask";
  const accountId = S.user?.id;
  const history = chat && accountId ? teacherChatHistory(accountId) : null;
  const transcript = root.querySelector("#aiChatTranscript");
  const status = root.querySelector("#aiChatStatus");
  const historyStatus = root.querySelector("#aiChatHistoryStatus");
  const input = root.querySelector("#aiChatInput");
  const submit = root.querySelector("#btnAiSend");
  const provider = root.querySelector("#aiChatProvider");
  const threads = root.querySelector("#aiChatThreads");
  const historyPanel = root.querySelector("#aiChatHistory");
  const newChat = root.querySelector("#btnNewAiChat");
  const desktop = window.matchMedia("(min-width: 760px)");
  let activeId = null;
  let cloudThreads = [];

  async function refreshChatProviders() {
    try {
      const result = await api("teacher_relay_status", {});
      if (!root.isConnected || !Array.isArray(result.families)) return;
      const previous = provider.value;
      const names = {cloudflare: "Cloudflare", openrouter: "OpenRouter", groq: "Groq",
        gemini: "Gemini", codex: "Codex", antigravity: "Antigravity", copilot: "GitHub Copilot", kiro: "Kiro"};
      provider.options.length = 2;
      for (const family of result.families) {
        provider.add(new Option(Object.hasOwn(names, family) ? names[family] : family, family));
      }
      if (previous && ![...provider.options].some(option => option.value === previous)) {
        provider.add(new Option(previous + " · unavailable", previous));
      }
      provider.value = previous || "relay";
    } catch {
      // Cloud remains a choice if Relay status cannot be reached.
    }
  }

  async function sendViaRelay(request, family) {
    await api("teacher_relay_send", {...request, family: family === "relay" ? null : family});
    const deadline = Date.now() + 240000;
    while (Date.now() < deadline && root.isConnected) {
      const result = await api("teacher_relay_result", {request_id: request.request_id});
      if (result.state === "done") return result;
      if (result.state === "failed") throw Error("The selected Relay provider couldn’t answer. Try again or pick another provider.");
      if (result.state === "expired") break;
      status.textContent = result.state === "running" ? "Your Relay provider is writing…" : "Waiting for your private Relay…";
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    throw Error("Your Relay reply didn’t arrive in time. Reopen the conversation to check for a saved reply.");
  }

  function renderHistory() {
    if (!history || !root.isConnected) return;
    const local = history.threads();
    const localCloudIds = new Set(local.map(thread => thread.conversationId));
    const all = [...local, ...cloudThreads.filter(thread => !localCloudIds.has(thread.id))]
      .sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || ""));
    threads.innerHTML = all.map(thread => `<li><button type="button" data-thread="${esc(thread.id)}"
      ${thread.id === activeId ? 'aria-current="true"' : ""}>${esc(thread.title || "Conversation")}</button></li>`).join("");
  }

  function saveChat() {
    if (!history || !state.chat.length) return;
    activeId ||= crypto.randomUUID();
    const title = state.chat.find(turn => turn.role === "user")?.content.replace(/\s+/g, " ").slice(0, 64);
    const saved = history.save({
      id: activeId, title, updated_at: new Date().toISOString(),
      conversationId: state.conversation_id, turns: state.chat.slice(-250), proposal: pendingProposal,
    });
    if (root.isConnected && (!saved || cloudThreads.length === 0)) {
      historyStatus.textContent = saved ? "" : "This browser could not save the conversation locally.";
    }
    renderHistory();
  }

  async function openThread(id) {
    if (sending || queueing || opening || id === activeId) return;
    const local = history?.threads().find(thread => thread.id === id);
    const cloud = cloudThreads.find(thread => thread.id === id);
    opening = true;
    input.disabled = submit.disabled = true;
    status.textContent = "Opening conversation…";
    try {
      const turns = local?.turns || (cloud ? await fetchTeacherChatTurns(S.sb, accountId, id) : []);
      if (!root.isConnected) return;
      activeId = id;
      state.chat = turns;
      state.conversation_id = local?.conversationId || cloud?.id || null;
      pendingProposal = local?.proposal || null;
      renderedTurns = -1;
      input.value = "";
      status.textContent = "";
      renderAll();
      renderHistory();
      if (!desktop.matches) historyPanel.open = false;
    } catch {
      status.textContent = "This conversation could not be opened. Try again.";
    } finally {
      opening = false;
      input.disabled = submit.disabled = false;
      if (activeId === id && root.isConnected) input.focus({preventScroll: true});
    }
  }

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
    if (log && renderedTurns !== state.chat.length) {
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
      if (showLatest && latest) {
        transcript.scrollTop += latest.getBoundingClientRect().top - transcript.getBoundingClientRect().top;
      } else if (!state.chat.length) {
        transcript.scrollTop = 0;
      }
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
        when.oninput = () => { proposed.when = when.value; saveChat(); };
        const choiceBox = propEl.querySelector("[data-provider-choices]");
        if (choiceBox) choiceBox.onchange = () => {
          proposed.providerChoices = Object.fromEntries(["plan", "draft", "review"].map(stage => [
            stage, Array.from(choiceBox.querySelectorAll(`input[data-stage="${stage}"]:checked`), input => input.value),
          ]));
          choiceBox.querySelector("summary").textContent = Object.values(proposed.providerChoices).some(list => list.length)
            ? "Provider selection" : "Providers · Automatic";
          saveChat();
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
          saveChat();
          try {
            while (proposed.items.length) {
              const item = proposed.items[0];
              const key = `ui:${proposed.id}:${item.chapter_code}:${item.job_kind}`;
              await addJob(item.chapter_code, item.job_kind, `${item.chapter_code} · ${item.job_kind}`,
                date.toISOString(), item.priority, "", key, proposed.providerChoices);
              proposed.items.shift();
              saveChat();
            }
            pendingProposal = null;
            state.chat.push({ role: "assistant", content: "AIMERS confirmed the jobs in the production queue. Drafts appear for review after a worker finishes them." });
          } catch (error) {
            toast(error.message, "bad");
          } finally {
            queueing = false;
          }
          saveChat();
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

  async function planFromMessage(message, id) {
    const known = await S.sb.from("curriculum_backlog").select("chapter_code,chapter_title,status").order("chapter_code");
    if (known.error) throw Error("The curriculum scope could not be verified.");
    return makeProductionPlan(message, known.data || [], id);
  }

  async function sendChat() {
    const message = (input?.value || "").trim();
    if (!message || sending || queueing || opening) return;
    sending = true;
    const request_id = crypto.randomUUID();
    submit.disabled = true;
    input.value = "";
    state.chat.push({role:"user", content:message});
    status.textContent = "AIMERS is working…";
    renderAll();
    try {
      if (wantsContentCounts(message)) {
        const content = await fetchContentCounts(S.sb);
        state.chat.push({role:"assistant", content});
      } else if (wantsPlan(message)) {
        try {
          pendingProposal = await planFromMessage(message, request_id);
          state.chat.push({role:"assistant",
            content:`I found ${pendingProposal.scope}. Choose a start time and review the provider choices before queuing.`});
        } catch (error) {
          state.chat.push({role:"assistant", content:error.message});
        }
      } else {
        const request = {message, request_id, conversation_id:state.conversation_id, timezone_name:"Asia/Kolkata"};
        const result = provider.value === "cloud"
          ? await api("educator_chat", request)
          : await sendViaRelay(request, provider.value);
        const reply = String(result?.reply || result?.turn?.text || "").trim();
        if (!result?.conversation_id || !reply) throw Error("AIMERS did not return a saved conversation.");
        state.conversation_id = result.conversation_id;
        const statusReply = /^Live AIMERS telemetry\s*:/i.test(reply) || /Settings\s*→\s*AI\b/i.test(reply);
        const model = String(result.provider || result.model || result.turn?.provider || result.turn?.model || "").trim().slice(0, 120);
        const turn = statusReply
          ? {content:"AIMERS couldn’t get a chat reply. You can check the API connections or still prepare a schedule here.", connections:true}
          : {content:reply, model};
        state.chat.push({role:"assistant", ...turn});
      }
      saveChat();
      status.textContent = "";
    } catch (error) {
      state.chat.pop();
      if (!input.value) input.value = message;
      status.textContent = error.message || "Could not reach AIMERS. Try again.";
    } finally {
      sending = false;
      submit.disabled = false;
      renderAll();
    }
  }

  if (chat) {
    const form = root.querySelector("#aiChatForm");
    form.onsubmit = event => { event.preventDefault(); sendChat(); };
    provider.onfocus = refreshChatProviders;
    refreshChatProviders();
    input.onkeydown = event => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        form.requestSubmit();
      }
    };
    root.querySelector("#btnAiChatExample").onclick = () => {
      if (opening || sending || queueing) return;
      input.value = "How many chapters and questions have been prepared?";
      input.focus();
    };
    historyPanel.open = desktop.matches;
    newChat.onclick = () => {
      if (activeId) openThread(null);
      else if (!opening && !sending && !queueing) input.focus();
    };
    threads.onclick = event => {
      const button = event.target.closest("button[data-thread]");
      if (button) openThread(button.dataset.thread);
    };
    renderHistory();
    if (history) {
      historyStatus.textContent = "Loading conversations…";
      fetchTeacherChatHistory(S.sb, accountId).then(items => {
        cloudThreads = items;
        if (root.isConnected) {
          historyStatus.textContent = items.length || history.threads().length ? "" : "No saved conversations yet.";
          renderHistory();
        }
      }).catch(() => {
        if (root.isConnected) historyStatus.textContent = "Online history is unavailable. Chats saved here are still available.";
      });
    }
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
  await getStatus();
  renderAll();
}
