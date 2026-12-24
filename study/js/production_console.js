// Remote Academic Production Host, Persistent AIMERS AI Assistant & Production Calendar.
// Docked inside the unified Spatial Glassmorphic Educator Command Centre (#/command).
import { $, S, esc, toast, api, confirmBox } from "./core.js";
import { icon } from "./icons.js";
import { studioLinks } from "./studio.js?v=live-pane-v1";
import { makeProductionPlan, productionTime, wantsPlan } from "./production-plan.js";
import { providerChoiceMarkup, providerChoiceNames } from "./production-providers.js";
import { teacherReplyMarkup, wantsContentCounts, fetchContentCounts } from "./teacher-chat.js";
import { teacherChatHistory, fetchTeacherChatHistory, fetchTeacherChatTurns } from "./teacher-chat-history.js";
import { asksForProgress, focusJobs, jobDate, jobPercent, jobReceipts, productionLinks,
  productionSummary, progressReply, providerStages, readSiteAction, stageLabel } from "./production-activity.js";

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
  const activity = `<details class="production-activity-fold" aria-label="Live production">
    <summary class="production-activity-pill" id="aiProductionSummary">Live queue · Checking… <a href="#/command/production" onclick="event.stopPropagation()">Queue ↗</a></summary>
    <div class="production-activity">
      <div class="production-activity-heading"><h2>Live production</h2>
        <a href="#/command/production">Schedule ${icon("arrow-right")}</a>
        <a href="#/calendar">Calendar</a>
        <a href="#/command/review">Review drafts</a>
      </div>
      <div id="aiProductionPulse"><p>Checking the live queue…</p></div>
    </div>
  </details>`;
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
        <div class="cw-shell" id="aiWorkspace" data-empty="true" data-sidebar="open" data-task-open="false" data-mobile-tab="chat">
          <div class="cw-backdrop" id="aiSidebarBackdrop" hidden></div>
          <aside class="cw-sidebar" id="aiSidebar" aria-label="Conversations">
            <div class="cw-sidebar-head">
              <a class="cw-wordmark" href="#/command" aria-label="AIMERS home">A<span>.</span></a>
              <button type="button" class="cw-icon-btn" id="btnToggleSidebar" aria-label="Collapse sidebar" title="Collapse sidebar">${icon("panel-left")}</button>
            </div>
            <button type="button" class="cw-new-chat" id="btnNewAiChat">${icon("plus")}<span>New chat</span></button>
            <p id="aiChatHistoryStatus" class="cw-history-status" role="status"></p>
            <nav class="cw-thread-scroll" aria-label="Saved conversations">
              <div id="aiChatThreads"></div>
            </nav>
            <footer class="cw-sidebar-foot">
              <a class="cw-foot-link" href="#/command/production"><span>Queue</span><span class="cw-foot-count" id="aiNavQueueBadge"></span></a>
              <a class="cw-foot-link" href="#/command/review"><span>Drafts</span><span class="cw-foot-count" id="aiNavDraftsBadge"></span></a>
              <a class="cw-foot-link" href="#/connections" id="aiNavRelay"><span class="cw-relay-dot" id="aiNavRelayDot"></span><span id="aiNavRelayText">AI models</span></a>
            </footer>
          </aside>

          <div class="cw-main">
            <header class="cw-topbar">
              <div class="cw-topbar-left">
                <button type="button" class="cw-icon-btn cw-open-sidebar" id="btnOpenSidebar" aria-label="Open sidebar" title="Open sidebar">${icon("menu")}</button>
                <button type="button" class="cw-icon-btn cw-expand-sidebar" id="btnExpandSidebar" aria-label="Show sidebar" title="Show sidebar">${icon("panel-left")}</button>
                <span class="cw-thread-title" id="aiThreadTitle"></span>
                <span class="cw-task-chip" id="aiActiveTaskChip" hidden>
                  <span id="aiActiveTaskChipLabel"></span>
                  <button type="button" id="btnCloseActiveTask" aria-label="Close task">${icon("x")}</button>
                </span>
              </div>
              <div class="cw-topbar-right">
                <div class="cw-mobile-tabs" id="aiMobileTabs" hidden>
                  <button type="button" data-mobile-tab="chat" class="is-active">Chat</button>
                  <button type="button" data-mobile-tab="preview">Preview</button>
                </div>
                <button type="button" class="cw-icon-btn" id="btnChatWorkspace" aria-label="Workspace menu" title="Workspace">${icon("command")}</button>
              </div>
            </header>

            <div class="cw-transcript" id="aiChatTranscript">
              <div class="cw-thread">
                <div class="cw-empty" id="aiChatStart">
                  <h1 class="cw-greeting">What should we work on?</h1>
                </div>
                <div class="sg-chat-log" id="aiChatLog" role="log" aria-label="Conversation" hidden></div>
                <div class="agent-live" id="aiAgentLive" hidden>
                  <span class="agent-live-dot"></span>
                  <span id="aiChatStatus" role="status"></span>
                  <span class="agent-live-time" id="aiLiveElapsed"></span>
                  <button type="button" class="agent-stop-btn" id="btnAiStop">Stop</button>
                </div>
                <div id="aiPlanProposalCard" class="okb small" hidden></div>
                <div id="aiJobProposal" hidden></div>
              </div>
            </div>

            <div class="cw-composer-dock">
              <div class="cw-composer-inner">
                <form class="cw-composer" id="aiChatForm">
                  <textarea id="aiChatInput" rows="1" maxlength="2000" placeholder="Ask AIMERS anything…" aria-label="Message AIMERS" required></textarea>
                  <div class="cw-composer-bar">
                    <div class="cw-plus-wrap">
                      <button type="button" class="cw-icon-btn cw-plus-btn" id="btnAiPlusMenu" aria-label="Quick actions" aria-haspopup="menu" aria-expanded="false">${icon("plus")}</button>
                      <div class="cw-popover cw-plus-menu" id="aiPlusMenu" role="menu" hidden>
                        <button type="button" role="menuitem" data-quick-prompt="Draft a 3D lesson right now for ">Draft 3D lesson</button>
                        <button type="button" role="menuitem" data-quick-prompt="Read chapter source for ">Read chapter source</button>
                        <button type="button" role="menuitem" data-quick-prompt="Write 5 Class 10 NCERT MCQs on ">Write 5 MCQs</button>
                        <button type="button" role="menuitem" id="btnAiChatExample">Check library counts</button>
                        <button type="button" role="menuitem" data-quick-prompt="How is the production queue doing?">Check live queue</button>
                        <button type="button" role="menuitem" data-quick-prompt="Schedule Math Ch 1 for tomorrow at 8:00 pm IST">Schedule for later</button>
                      </div>
                    </div>
                    <div class="cw-composer-right">
                      <div class="cw-model-wrap">
                        <button type="button" class="cw-model-trigger" id="btnModelPicker" aria-haspopup="listbox" aria-expanded="false">
                          <span id="aiModelPickerLabel">Auto</span>${icon("chevron-down")}
                        </button>
                        <div class="cw-popover cw-model-popover" id="aiModelPopover" role="dialog" aria-label="Select model" hidden>
                          <label class="cw-model-search-row">
                            ${icon("search")}
                            <input type="search" id="aiModelSearch" placeholder="Search models…" autocomplete="off">
                          </label>
                          <div class="cw-model-list" id="aiModelList" role="listbox"></div>
                          <a class="cw-model-foot" href="#/connections">Manage AI &amp; models ${icon("arrow-right")}</a>
                        </div>
                        <select id="aiChatProvider" hidden aria-hidden="true" tabindex="-1">
                          <option value="auto" selected>Auto</option>
                          <option value="cloud">Cloud · Auto</option>
                        </select>
                      </div>
                      <button class="cw-send-btn" id="btnAiSend" type="submit" aria-label="Send" title="Send" disabled>${icon("arrow-up")}</button>
                    </div>
                  </div>
                </form>
                <div class="cw-starters" id="aiStarterPills" aria-label="Suggestions">
                  <button type="button" data-quick-prompt="Draft a 3D lesson right now for ">Draft 3D lesson</button>
                  <button type="button" data-quick-prompt="Read chapter source for ">Read chapter</button>
                  <button type="button" data-quick-prompt="Write 5 Class 10 NCERT MCQs on ">Write MCQs</button>
                </div>
              </div>
            </div>
          </div>

          <aside class="cw-artifact-pane" id="cwArtifactPane" aria-label="Live task preview" hidden></aside>
        </div>` : ""}

      <!-- IST Production Calendar & Queue (Microsoft Store-style clean rows) -->
      <div class="study-panel" ${focus === "production" ? "" : "hidden"}>
        <div class="store-toolbar">
          <div class="store-toolbar-meta">
            <h2>Tasks &amp; drafts</h2>
            <small id="prodQueueSummary">Checking queue…</small>
          </div>
          <div class="store-toolbar-actions">
            <button type="button" class="store-btn" id="btnPauseAllJobs">${icon("minus")} Pause all</button>
            <button type="button" class="store-btn is-accent" id="btnResumeAllJobs">${icon("play")} Resume all</button>
            <button type="button" class="store-btn" id="btnRefreshJobs" aria-label="Refresh">${icon("rotate-ccw")} Refresh</button>
          </div>
        </div>
        ${focus === "production" ? activity : ""}
        <details class="study-details" style="margin-top:8px"><summary>Schedule a job · IST</summary>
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
      <div class="store-toolbar">
        <div class="store-toolbar-meta">
          <h2>Drafts &amp; artifacts</h2>
          <small id="prodReviewSummary">Unpublished items awaiting review</small>
        </div>
        <div class="store-toolbar-actions">
          <button type="button" class="store-btn" id="btnRefreshArtifacts">${icon("rotate-ccw")} Refresh</button>
        </div>
      </div>
      <div id="prodArtifactList"></div>
    </div>

    <!-- Task Inspector & Agent Editor Drawer (Microsoft Store "Open" -> edit anything in-thread!) -->
    <div class="task-drawer-backdrop" id="taskDrawerBackdrop" hidden></div>
    <aside class="task-drawer" id="taskDrawer" role="dialog" aria-label="Task inspector and agent editor" hidden></aside>
  </section>`;
}

export async function mountProductionConsole() {
  const state = defaultState();
  const root = $("#prodConsoleRoot");

  let refresh = null;
  function getStatus() {
    refresh ||= readStatus().finally(() => { refresh = null; });
    return refresh;
  }
  async function readStatus() {
    try {
      const rtHosts = await runtimeCall("/api/v1/educator/production/hosts");
      const live = rtHosts ? {
        hosts: rtHosts.hosts,
        jobs: (await runtimeCall("/api/v1/educator/production/jobs")).jobs,
        artifacts: (await runtimeCall("/api/v1/educator/production/artifacts")).artifacts,
      } : await api("prod_list", {});
      if (![live.hosts, live.jobs, live.artifacts].every(Array.isArray)) throw Error("Invalid production status.");
      Object.assign(state, live, {connected: true, refreshedAt: Date.now()});
    } catch {
      state.connected = false;
    }
  }

  if (!root?.isConnected) return;

  let pendingProposal = null;
  let pendingJobAction = null;
  let queueMarkup = "";
  let pulseMarkup = "";
  let renderedTurns = -1;
  let sending = false, queueing = false, opening = false;
  let activeTurnSeq = 0;
  let elapsedTimer = 0;
  const chat = root.dataset.consoleView === "ask";
  const accountId = S.user?.id;
  const history = chat && accountId ? teacherChatHistory(accountId) : null;
  const transcript = root.querySelector("#aiChatTranscript");
  const status = root.querySelector("#aiChatStatus");
  const liveBar = root.querySelector("#aiAgentLive");
  const liveElapsed = root.querySelector("#aiLiveElapsed");
  const stopBtn = root.querySelector("#btnAiStop");
  const modeBadge = root.querySelector("#aiAgentModeBadge");
  const historyStatus = root.querySelector("#aiChatHistoryStatus");
  const input = root.querySelector("#aiChatInput");
  const submit = root.querySelector("#btnAiSend");
  const provider = root.querySelector("#aiChatProvider");
  const threads = root.querySelector("#aiChatThreads");
  const newChat = root.querySelector("#btnNewAiChat");
  const desktop = window.matchMedia("(min-width: 760px)");
  let activeId = null;
  let cloudThreads = [];
  let relayOnlineFamilies = [];
  let modelChoiceCatalog = { relay: [], cloud: [] };
  const workspace = root.querySelector("#aiWorkspace");
  const sidebar = root.querySelector("#aiSidebar");
  const sidebarBackdrop = root.querySelector("#aiSidebarBackdrop");
  const threadTitleEl = root.querySelector("#aiThreadTitle");
  const starterPills = root.querySelector("#aiStarterPills");
  const plusBtn = root.querySelector("#btnAiPlusMenu");
  const plusMenu = root.querySelector("#aiPlusMenu");
  const modelBtn = root.querySelector("#btnModelPicker");
  const modelLabel = root.querySelector("#aiModelPickerLabel");
  const modelPopover = root.querySelector("#aiModelPopover");
  const modelSearch = root.querySelector("#aiModelSearch");
  const modelList = root.querySelector("#aiModelList");
  const navQueueBadge = root.querySelector("#aiNavQueueBadge");
  const navDraftsBadge = root.querySelector("#aiNavDraftsBadge");
  const navRelayDot = root.querySelector("#aiNavRelayDot");
  const navRelayText = root.querySelector("#aiNavRelayText");
  const historyPanel = { open: true };
  let modelItems = [{ value: "auto", group: "Recommended", label: "Auto", hint: "Smart Select · best free model" },
    { value: "cloud", group: "Recommended", label: "Cloud · Auto", hint: "Always-on fallback" }];

  function syncModeBadge() {
    if (!provider) return;
    const val = provider.value || "auto";
    let label = "Auto";
    if (val === "cloud") label = "Cloud · Auto";
    else if (val === "relay") label = "Relay · Auto";
    else if (val.startsWith("cloud:")) {
      const m = modelChoiceCatalog.cloud.find(x => `cloud:${x.id}` === val);
      label = m ? m.model.split("/").pop() : "Cloud model";
    } else if (val.startsWith("relay-model:")) {
      const alias = val.slice("relay-model:".length);
      const [fam, rest] = alias.includes("/") ? alias.split("/") : ["", alias];
      label = AGENT_FAMILIES.has(fam) ? (PROVIDER_NAMES[fam] || fam) : (rest || alias);
    } else if (val.startsWith("relay:")) {
      label = val.slice("relay:".length) + " · Auto";
    }
    if (modelLabel) modelLabel.textContent = label;
    if (modeBadge) modeBadge.textContent = label;
  }

  function renderModelList(query = "") {
    if (!modelList) return;
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? modelItems.filter(it => `${it.group} ${it.label} ${it.hint || ""} ${it.value}`.toLowerCase().includes(needle))
      : modelItems;
    if (!filtered.length) {
      modelList.innerHTML = '<p class="cw-model-empty">No matching models</p>';
      return;
    }
    const current = provider?.value || "auto";
    const grouped = new Map();
    for (const it of filtered) {
      if (!grouped.has(it.group)) grouped.set(it.group, []);
      grouped.get(it.group).push(it);
    }
    modelList.innerHTML = [...grouped.entries()].map(([grp, list]) => `
      <div class="cw-model-group">
        <div class="cw-model-group-label">${esc(grp)}</div>
        ${list.map(it => `<button type="button" role="option" aria-selected="${it.value === current}" class="cw-model-opt${it.value === current ? " is-selected" : ""}" data-pick-model="${esc(it.value)}">
          <span class="cw-model-opt-name">${esc(it.label)}</span>
          ${it.hint ? `<small>${esc(it.hint)}</small>` : ""}
        </button>`).join("")}
      </div>`).join("");
  }

  function closePopovers() {
    if (plusMenu) plusMenu.hidden = true;
    if (plusBtn) plusBtn.setAttribute("aria-expanded", "false");
    if (modelPopover) modelPopover.hidden = true;
    if (modelBtn) modelBtn.setAttribute("aria-expanded", "false");
  }

  function setLive(text, on = true, startedAt = null) {
    if (status) status.textContent = text || "";
    if (liveBar) liveBar.hidden = !on;
    clearInterval(elapsedTimer);
    if (on && liveElapsed) {
      const t0 = startedAt || Date.now();
      const paint = () => { liveElapsed.textContent = `${((Date.now() - t0) / 1000).toFixed(1)}s`; };
      paint();
      elapsedTimer = setInterval(paint, 150);
    } else if (liveElapsed) {
      liveElapsed.textContent = "";
    }
  }

  const PROVIDER_NAMES = {cloudflare: "Cloudflare", openrouter: "OpenRouter", groq: "Groq",
    gemini: "Gemini", codex: "Codex", antigravity: "Antigravity", copilot: "GitHub Copilot", kiro: "Kiro"};
  const AGENT_FAMILIES = new Set(["codex", "antigravity", "copilot", "kiro"]);

  function buildDrawerModelSelectMarkup(prev = "") {
    const relayModels = modelChoiceCatalog.relay || [];
    const cloudModels = modelChoiceCatalog.cloud || [];
    const agents = relayModels.filter(m => AGENT_FAMILIES.has(m.family));
    const opt = (val, label) => `<option value="${esc(val)}"${val === prev ? " selected" : ""}>${esc(label)}</option>`;
    const parts = [
      `<optgroup label="Recommended">${opt("", "Auto")}</optgroup>`,
    ];
    if (agents.length) {
      parts.push(`<optgroup label="Agents">${agents.map(m =>
        opt(`relay-model:${m.alias}`, `${PROVIDER_NAMES[m.family] || m.family} (L${m.level}${m.cooling ? " · busy" : ""})`)
      ).join("")}</optgroup>`);
    }
    const seen = new Set();
    const list = [];
    for (const m of relayModels.filter(x => !AGENT_FAMILIES.has(x.family))) {
      const name = String(m.model || "").split("/").pop();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      list.push([`relay-model:${m.alias}`, `${name} (L${m.level}${m.tools ? " · tools" : ""})`, Number(m.level) || 2]);
    }
    for (const m of cloudModels) {
      const name = String(m.model || "").split("/").pop();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      list.push([`cloud:${m.id}`, `${name} (L${m.level})`, Number(m.level) || 2]);
    }
    list.sort((a, b) => b[2] - a[2] || a[1].localeCompare(b[1]));
    if (list.length) {
      parts.push(`<optgroup label="Models">${list.map(([v, l]) => opt(v, l)).join("")}</optgroup>`);
    }
    return parts.join("");
  }

  async function refreshChatProviders() {
    try {
      const result = await api("teacher_relay_status", {});
      if (!root.isConnected) return;
      const names = PROVIDER_NAMES;
      relayOnlineFamilies = Array.isArray(result.families) ? result.families : [];
      const relayModels = Array.isArray(result.relay_models) ? result.relay_models : [];
      const cloudModels = Array.isArray(result.cloud_models) ? result.cloud_models : [];
      modelChoiceCatalog = { relay: relayModels, cloud: cloudModels };

      const drawerSel = root.querySelector("#taskDrawerModel");
      if (drawerSel && drawer && !drawer.hidden) {
        const prevDrawer = drawerSel.value || "";
        drawerSel.innerHTML = buildDrawerModelSelectMarkup(prevDrawer);
      }

      if (navRelayDot && navRelayText) {
        const totalModels = new Set([...relayModels.map(m => m.model), ...cloudModels.map(m => m.model)]).size;
        const anyReady = totalModels > 0 || relayOnlineFamilies.length > 0 || cloudModels.length > 0;
        navRelayDot.className = "cw-relay-dot " + (anyReady ? "is-online" : "is-offline");
        navRelayText.textContent = anyReady
          ? `AI · ${totalModels} model${totalModels === 1 ? "" : "s"}`
          : "AI unavailable";
      }

      if (!provider) return;
      const previous = provider.value || "auto";
      modelItems = [];

      provider.replaceChildren();
      const autoGroup = document.createElement("optgroup");
      autoGroup.label = "Recommended";
      autoGroup.append(new Option("Auto", "auto"));
      modelItems.push({ value: "auto", group: "Recommended", label: "Auto", hint: "Best available model" });
      provider.append(autoGroup);

      // Provider-independent flat Agents list (Codex, Antigravity, GitHub Copilot, Kiro)
      const relayAgents = relayModels.filter(m => AGENT_FAMILIES.has(m.family));
      if (relayAgents.length) {
        const ag = document.createElement("optgroup");
        ag.label = "Agents";
        for (const m of relayAgents) {
          const hint = [`L${m.level}`, m.cooling ? "busy" : "ready"].join(" · ");
          ag.append(new Option(names[m.family] || m.family, `relay-model:${m.alias}`));
          modelItems.push({ value: `relay-model:${m.alias}`, group: "Agents", label: names[m.family] || m.family, hint });
        }
        provider.append(ag);
      }

      // Unified, deduplicated Models list (routes seamlessly to local or cloud backend)
      const seenModelNames = new Set();
      const unifiedModels = [];
      for (const m of relayModels.filter(x => !AGENT_FAMILIES.has(x.family))) {
        const shortName = String(m.model || "").split("/").pop();
        const key = shortName.toLowerCase();
        if (!shortName || seenModelNames.has(key)) continue;
        seenModelNames.add(key);
        unifiedModels.push({
          value: `relay-model:${m.alias}`,
          label: shortName,
          level: Number(m.level) || 2,
          hint: [`L${Number(m.level) || 2}`, m.tools ? "tools" : "", m.cooling ? "busy" : ""].filter(Boolean).join(" · "),
        });
      }
      for (const m of cloudModels) {
        const shortName = String(m.model || "").split("/").pop();
        const key = shortName.toLowerCase();
        if (!shortName || seenModelNames.has(key)) continue;
        seenModelNames.add(key);
        unifiedModels.push({
          value: `cloud:${m.id}`,
          label: shortName,
          level: Number(m.level) || 2,
          hint: [`L${Number(m.level) || 2}`, m.structured ? "structured" : ""].filter(Boolean).join(" · "),
        });
      }
      unifiedModels.sort((a, b) => b.level - a.level || a.label.localeCompare(b.label));
      if (unifiedModels.length) {
        const mg = document.createElement("optgroup");
        mg.label = "Models";
        for (const u of unifiedModels) {
          mg.append(new Option(u.label, u.value));
          modelItems.push({ value: u.value, group: "Models", label: u.label, hint: u.hint });
        }
        provider.append(mg);
      }

      let preferred = "";
      try { preferred = sessionStorage.getItem("aimers_preferred_model") || ""; } catch { /* ignore */ }
      if (preferred && [...provider.options].some(o => o.value === preferred)) {
        provider.value = preferred;
        try { sessionStorage.removeItem("aimers_preferred_model"); } catch { /* ignore */ }
      } else if (previous && [...provider.options].some(o => o.value === previous)) {
        provider.value = previous;
      } else {
        provider.value = "auto";
      }
      renderModelList(modelSearch?.value || "");
      syncModeBadge();
    } catch {
      syncModeBadge();
    }
  }

  async function sendViaRelay(request, family, pinnedModel, mySeq, startedAt) {
    await api("teacher_relay_send", {
      ...request,
      family: family || null,
      model: pinnedModel || undefined,
    });
    const deadline = Date.now() + 240000;
    while (Date.now() < deadline && root.isConnected && mySeq === activeTurnSeq) {
      const result = await api("teacher_relay_result", {request_id: request.request_id});
      if (mySeq !== activeTurnSeq) throw Object.assign(Error("Stopped"), { aborted: true });
      if (result.state === "done") return result;
      if (result.state === "failed") throw Error("The selected Relay model couldn’t answer. Pick another model or switch to Auto.");
      if (result.state === "expired") break;
      const who = pinnedModel ? pinnedModel.split("/").pop() : (family || "Auto");
      setLive(result.state === "running" ? `${who} is thinking & writing…` : `Sending to ${who}…`, true, startedAt);
      await new Promise(resolve => setTimeout(resolve, 1600));
    }
    if (mySeq !== activeTurnSeq) throw Object.assign(Error("Stopped"), { aborted: true });
    throw Error("The Relay reply timed out. Reopen the conversation or switch to Cloud / Auto.");
  }

  function threadBucket(iso) {
    if (!iso) return "Earlier";
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return "Earlier";
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const diffDays = (startToday - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000;
    if (diffDays <= 0) return "Today";
    if (diffDays <= 1) return "Yesterday";
    if (diffDays <= 7) return "Previous 7 days";
    return "Earlier";
  }

  function renderHistory() {
    if (!history || !root.isConnected || !threads) return;
    const local = history.threads();
    const localCloudIds = new Set(local.map(thread => thread.conversationId));
    const all = [...local, ...cloudThreads.filter(thread => !localCloudIds.has(thread.id))]
      .sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || ""));
    const buckets = new Map();
    for (const t of all) {
      const b = threadBucket(t.updated_at);
      if (!buckets.has(b)) buckets.set(b, []);
      buckets.get(b).push(t);
    }
    threads.innerHTML = [...buckets.entries()].map(([label, list]) => `
      <div class="cw-thread-group">
        <div class="cw-thread-group-label">${esc(label)}</div>
        <ul>${list.map(thread => `<li><button type="button" data-thread="${esc(thread.id)}"${thread.id === activeId ? ' aria-current="true"' : ""}>${esc(thread.title || "Untitled")}</button></li>`).join("")}</ul>
      </div>`).join("");
    if (threadTitleEl) {
      const cur = all.find(t => t.id === activeId);
      threadTitleEl.textContent = cur ? (cur.title || "") : "";
    }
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
      pendingJobAction = null;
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

  function renderAll({quiet = false} = {}) {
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

    if (navQueueBadge) {
      const runningOrQueued = state.jobs.filter(j => ["scheduled", "queued", "running"].includes(j.status)).length;
      navQueueBadge.textContent = runningOrQueued ? String(runningOrQueued) : "";
    }
    if (navDraftsBadge) {
      navDraftsBadge.textContent = state.artifacts.length ? String(state.artifacts.length) : "";
    }
    if (workspace) {
      const empty = state.chat.length === 0;
      workspace.dataset.empty = empty ? "true" : "false";
      if (starterPills) starterPills.hidden = !empty;
    }
    const summaryPill = root.querySelector("#aiProductionSummary");
    if (summaryPill && (state.refreshedAt || !refresh)) {
      const counts = productionSummary(state);
      const worker = !state.connected ? "Queue unavailable" : !isOnline ? "PC offline" : "Worker online";
      summaryPill.innerHTML = `<span>${esc(worker)} · ${counts.running} running · ${counts.scheduled} queued · ${counts.drafts} drafts</span> <a href="#/command/production" onclick="event.stopPropagation()">Queue ↗</a>`;
    }
    const pulse = root.querySelector("#aiProductionPulse");
    if (pulse && (state.refreshedAt || !refresh)) {
      const counts = productionSummary(state);
      const active = chat ? focusJobs(state.jobs).filter(job => !["cancelled", "completed"].includes(job.status)).slice(0, 2) : [];
      const numbers = [[counts.scheduled, "Scheduled"], [counts.running, "Running"],
        [counts.completed, "Completed"], [counts.blocked, "Paused or failed"], [counts.drafts, "Staged drafts"]];
      const agents = providerStages(state.jobs, state.artifacts);
      const markup = !state.refreshedAt && !state.connected
        ? '<p>Live production is unavailable. AIMERS will retry.</p>'
        : `<p class="production-worker">${!state.connected ? "Showing the last confirmed queue" : !isOnline ? "Worker offline" :
            relayOnline === false ? "Worker online · Relay unavailable" : "Worker online"}
          ${counts.partial ? " · Recent jobs only" : ""}</p>
          <ul class="production-metrics">${numbers.map(([number, label]) => `<li><b>${number}</b> ${label}</li>`).join("")}</ul>
          ${counts.scheduled + counts.running + counts.blocked > 0 ? `<div class="production-quick-controls">
            <button type="button" class="store-btn" data-bulk-act="pause_all" ${counts.scheduled + counts.running ? "" : "disabled"}>${icon("minus")} Pause all</button>
            <button type="button" class="store-btn is-accent" data-bulk-act="resume_all" ${state.jobs.some(j => ["paused", "quota_paused"].includes(j.status)) ? "" : "disabled"}>${icon("play")} Resume all</button>
          </div>` : ""}
          ${agents.length ? `<details><summary>Model activity · ${agents.reduce((sum, [, count]) => sum + count, 0)} recorded stages</summary>
            <ul>${agents.map(([model, count]) => `<li>${esc(model)} · ${count}</li>`).join("")}</ul></details>` : ""}
          ${active.length ? `<ul class="production-focus-jobs">${active.map(job => `<li>
            <strong>${esc(job.title || job.chapter_code)}</strong>
            <small>${esc([stageLabel(job.stage || job.status), `${jobPercent(job)}%`, jobDate(job.scheduled_for)].filter(Boolean).join(" · "))}</small>
            ${jobReceipts(job, state.artifacts).map(receipt => `<small>${esc(receipt)}</small>`).join("")}
          </li>`).join("")}</ul>` : !counts.total ? "<p>No scheduled jobs yet.</p>" : ""}`;
      if (markup !== pulseMarkup && !pulse.contains(document.activeElement)) {
        const open = pulse.querySelector("details")?.open;
        pulse.innerHTML = pulseMarkup = markup;
        if (open && pulse.querySelector("details")) pulse.querySelector("details").open = true;
      }
    }

    // 2. Chat log
    const log = $("#aiChatLog");
    if (!quiet && log && renderedTurns !== state.chat.length) {
      const showLatest = renderedTurns < state.chat.length;
      log.innerHTML = state.chat.map((t, idx) => {
        const stepsHtml = Array.isArray(t.steps) && t.steps.length
          ? `<details class="agent-steps"><summary>${t.steps.length} step${t.steps.length === 1 ? "" : "s"} · ${esc(t.steps.map(s => s.label).slice(0, 2).join(" → "))}${t.ms ? ` · ${(t.ms / 1000).toFixed(1)}s` : ""}</summary>
              <ul>${t.steps.map(s => `<li><strong>${esc(s.label)}</strong>${s.detail ? ` — ${esc(s.detail)}` : ""}</li>`).join("")}</ul></details>`
          : "";
        const draftHtml = t.draft
          ? `<div class="agent-draft-card">
              <div class="agent-draft-head"><strong>${esc(t.draft.title)}</strong><span>${esc(t.draft.format || "aimers-3d-v2")} · draft</span></div>
              <p>${t.draft.node_count} interactive steps · ${t.draft.source_grounded ? "Grounded in saved textbook source" : "Needs textbook source check"} · Unpublished</p>
              <div class="agent-draft-actions">
                <a class="flow-action" href="#/studio">Open in Curriculum ${icon("arrow-right")}</a>
                <a class="flow-action" href="#/preview/samples">3D Samples</a>
              </div>
            </div>`
          : "";
        return `<div class="sg-chat-bubble ${t.role === "user" ? "user" : "assistant"}">
          ${stepsHtml}
          <div class="chat-message">${t.role === "user" ? esc(t.content) : teacherReplyMarkup(t.content)}</div>
          ${draftHtml}
          ${t.role === "assistant" ? `<div class="agent-turn-meta">
            ${t.model ? `<span>${esc(t.model)}${t.ms ? ` · ${(t.ms / 1000).toFixed(1)}s` : ""}</span>` : "<span></span>"}
            <button type="button" class="agent-copy-btn" data-copy-turn="${idx}">Copy</button>
          </div>` : ""}
          ${Object.hasOwn(productionLinks, t.link) ? `<a class="flow-action" href="#${productionLinks[t.link][1]}">${productionLinks[t.link][0]} ${icon("arrow-right")}</a>` : ""}
          ${t.connections ? '<a class="flow-action" href="#/connections">Relay &amp; providers</a>' : ""}
        </div>`;
      }).join("");
      log.querySelectorAll("[data-copy-turn]").forEach(btn => {
        btn.onclick = () => {
          const txt = state.chat[Number(btn.dataset.copyTurn)]?.content || "";
          navigator.clipboard?.writeText(txt).then(() => { btn.textContent = "Copied"; setTimeout(() => { btn.textContent = "Copy"; }, 1200); }).catch(() => {});
        };
      });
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
    if (propEl && !quiet) {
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
            await getStatus();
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

    const jobProposal = root.querySelector("#aiJobProposal");
    if (jobProposal && !quiet) {
      jobProposal.hidden = !pendingJobAction;
      jobProposal.replaceChildren();
      if (pendingJobAction) {
        const proposed = pendingJobAction;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "flow-action";
        button.textContent = `Confirm ${proposed.operation} · ${proposed.title}`;
        button.onclick = async () => {
          if (sending || queueing) return;
          button.disabled = true;
          if (await controlJob(proposed.id, proposed.operation)) pendingJobAction = null;
          renderAll();
        };
        jobProposal.append(button);
      }
    }

    // 4. Jobs queue — clean Microsoft Store-style full-width rows with Open + overflow menu!
    const qSum = $("#prodQueueSummary");
    const activeCount = state.jobs.filter(j => ["scheduled", "queued", "running"].includes(j.status)).length;
    const pausedCount = state.jobs.filter(j => ["paused", "quota_paused"].includes(j.status)).length;
    if (qSum) qSum.textContent = `${activeCount} active · ${pausedCount} paused · ${state.jobs.length} total`;
    const btnPauseAll = $("#btnPauseAllJobs");
    const btnResumeAll = $("#btnResumeAllJobs");
    if (btnPauseAll) btnPauseAll.disabled = !activeCount;
    if (btnResumeAll) btnResumeAll.disabled = !pausedCount;

    const kindIcon = (kind, ch) => {
      const s = `${kind || ""} ${ch || ""}`.toLowerCase();
      if (s.includes("math")) return ["calculator", "amber"];
      if (s.includes("sci")) return ["flask-conical", "teal"];
      if (s.includes("sst") || s.includes("geo") || s.includes("hist")) return ["globe", "sky"];
      if (s.includes("question") || s.includes("assessment") || s.includes("pyq")) return ["pencil-line", "sage"];
      return ["layers", "teal"];
    };

    const qEl = $("#prodQueueList");
    if (qEl) {
      const markup = state.jobs.length ? `<div class="store-list">${focusJobs(state.jobs).map((j) => {
        const [ic, tint] = kindIcon(j.job_kind, j.chapter_code);
        const pct = jobPercent(j);
        const canPause = ["scheduled", "queued", "running"].includes(j.status);
        const canResume = ["paused", "quota_paused"].includes(j.status);
        const canCancel = !["cancelled", "completed"].includes(j.status);
        return `
        <div class="store-row" data-status="${esc(j.status)}">
          <div class="store-icon is-${tint}">${icon(ic)}</div>
          <div class="store-main">
            <strong>${esc(j.title || j.chapter_code)}</strong>
            <small>${esc([j.chapter_code, stageLabel(j.job_kind), jobReceipts(j, state.artifacts)[0]].filter(Boolean).join(" · "))}</small>
          </div>
          <div class="store-state">
            <span class="store-pill is-${esc(j.status)}">${esc(stageLabel(j.status))}${pct > 0 && pct < 100 ? ` · ${pct}%` : ""}</span>
            ${canPause && pct > 0 ? `<div class="store-bar"><i style="width:${pct}%"></i></div>` : ""}
          </div>
          <span class="store-time">${esc(jobDate(j.updated_at || j.scheduled_for) || "—")}</span>
          <div class="store-actions">
            <button type="button" class="store-open-btn" data-open-task="job" data-task-id="${esc(j.id)}">Open</button>
            ${canPause || canResume || canCancel ? `<details class="store-more">
              <summary aria-label="More actions">⋯</summary>
              <div class="store-menu">
                ${canPause ? `<button type="button" data-job-act="pause" data-job-id="${esc(j.id)}">Pause</button>` : ""}
                ${canResume ? `<button type="button" data-job-act="resume" data-job-id="${esc(j.id)}">Resume</button>` : ""}
                ${canCancel ? `<button type="button" class="is-danger" data-job-act="cancel" data-job-id="${esc(j.id)}">Cancel</button>` : ""}
              </div>
            </details>` : `<span class="store-more-spacer" aria-hidden="true"></span>`}
          </div>
        </div>`;
      }).join("")}</div>` : '<div class="small mut">No scheduled production jobs.</div>';
      if (markup !== queueMarkup && (!quiet || !qEl.contains(document.activeElement))) {
        qEl.innerHTML = queueMarkup = markup;
      }
    }

    // 5. Artifacts verification inspector — matching Microsoft Store clean rows!
    const aSum = $("#prodReviewSummary");
    if (aSum) aSum.textContent = `${state.artifacts.length} staged draft${state.artifacts.length === 1 ? "" : "s"}`;
    const aEl = $("#prodArtifactList");
    if (aEl && !quiet) {
      aEl.innerHTML = state.artifacts.length ? `<div class="store-list">${state.artifacts.map((a) => {
        const passed = a.deterministic_checks?.passed && a.independent_review?.approved;
        const [ic, tint] = kindIcon(a.artifact_kind, a.chapter_code);
        const draftModel = a.payload?.relay_provenance?.model_used || "";
        return `
        <div class="store-row">
          <div class="store-icon is-${tint}">${icon(ic)}</div>
          <div class="store-main">
            <strong>${esc(a.title)}</strong>
            <small>${esc([a.chapter_code, a.provenance_kind, draftModel].filter(Boolean).join(" · "))}</small>
          </div>
          <div class="store-state">
            <span class="store-pill ${a.published ? "is-completed" : passed ? "is-ready" : "is-failed"}">${a.published ? "Published" : passed ? "Ready to review" : "Needs edit"}</span>
          </div>
          <span class="store-time">${esc(jobDate(a.created_at) || "—")}</span>
          <div class="store-actions">
            <button type="button" class="store-open-btn" data-open-task="artifact" data-task-id="${esc(a.id)}">Open</button>
            <details class="store-more">
              <summary aria-label="More actions">⋯</summary>
              <div class="store-menu">
                <a href="#/studio">Open Curriculum</a>
              </div>
            </details>
          </div>
        </div>`;
      }).join("")}</div>` : '<div class="small mut">No staged artifacts yet.</div>';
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
      await getStatus();
      return true;
    } catch (error) {
      toast(error.message, "bad");
      return false;
    }
  }

  async function planFromMessage(message, id) {
    const known = await S.sb.from("curriculum_backlog").select("chapter_code,chapter_title,status").order("chapter_code");
    if (known.error) throw Error("The curriculum scope could not be verified.");
    return makeProductionPlan(message, known.data || [], id);
  }

  async function proposeSchedule(message, id) {
    pendingProposal = await planFromMessage(message, id);
    return `I found ${pendingProposal.scope}. Review the work and the start time before queuing.`;
  }

  function resolveModelSelection() {
    const val = provider?.value || "auto";
    if (val === "cloud") return { route: "cloud", cloudModelId: null, relayFamily: null, relayModel: null, label: "Cloud · Auto" };
    if (val.startsWith("cloud:")) {
      const id = val.slice("cloud:".length);
      return { route: "cloud", cloudModelId: id, relayFamily: null, relayModel: null, label: modeBadge?.textContent || "Cloud model" };
    }
    if (val === "relay") return { route: "relay", cloudModelId: null, relayFamily: null, relayModel: null, label: "Relay · Auto" };
    if (val.startsWith("relay:")) {
      const fam = val.slice("relay:".length);
      return { route: "relay", cloudModelId: null, relayFamily: fam, relayModel: null, label: `${fam} · Auto` };
    }
    if (val.startsWith("relay-model:")) {
      const alias = val.slice("relay-model:".length);
      const fam = alias.includes("/") ? alias.split("/")[0] : null;
      return { route: "relay", cloudModelId: null, relayFamily: fam, relayModel: alias, label: alias };
    }
    return { route: relayOnlineFamilies.length ? "relay" : "cloud", cloudModelId: null, relayFamily: null, relayModel: null, label: "Auto" };
  }

  async function replyWithSiteTools(result, requestId, modelSel, startedAt) {
    const reply = String(result?.reply || result?.turn?.text || "").trim();
    if (!result?.conversation_id || !reply) throw Error("AIMERS did not return a saved conversation.");
    state.conversation_id = result.conversation_id;
    const model = String(result.provider || result.model || result.turn?.provider || result.turn?.model || "").trim().slice(0, 120);
    const ms = Number(result.ms) || (Date.now() - startedAt);
    const steps = Array.isArray(result.tool_steps) ? result.tool_steps.slice() : [];
    const {content, action} = readSiteAction(reply);

    if (action?.type === "draft_now") {
      setLive(`Drafting 3D lesson for "${action.chapter}"…`, true, startedAt);
      const drafted = await api("teacher_agent_draft_now", {
        chapter: action.chapter, topic: action.topic || undefined,
        ...(modelSel?.cloudModelId ? { model_id: modelSel.cloudModelId } : {}),
      });
      return {
        content: content || `Drafted **${drafted.title}** (${drafted.node_count} interactive steps) as an unpublished draft in **${drafted.chapter_title}**. Review it in Curriculum before publishing.`,
        draft: drafted,
        steps: [...steps, ...(drafted.tool_steps || [])],
        model: drafted.provider || model,
        ms: Date.now() - startedAt,
      };
    }
    if (action?.type === "read_chapter") {
      setLive(`Reading chapter "${action.chapter}"…`, true, startedAt);
      const info = await api("teacher_agent_read_chapter", { chapter: action.chapter });
      const preview = info.source_preview ? `\n\n> ${info.source_preview.slice(0, 420).replace(/\n/g, " ")}…` : "\n\nNo textbook text is saved for this chapter yet.";
      return {
        content: `**${info.chapter.title}** — **${info.source_chars}** chars saved textbook source · **${info.drafts.length}** draft(s) · **${info.published_count}** published.${preview}`,
        steps: [...steps, ...(info.tool_steps || [])],
        model,
        ms: Date.now() - startedAt,
      };
    }
    if (action?.type === "progress") {
      await getStatus();
      return {content: progressReply(state), link: "schedule", steps: [...steps, { tool: "read_production_queue", label: "Read live queue", detail: `${state.jobs.length} recent job(s)` }], model, ms};
    }
    if (action?.type === "open") return {content: content || "Open this area of AIMERS to continue.", link: action.target, steps, model, ms};
    if (action?.type === "schedule") {
      try {
        return {content: await proposeSchedule(action.request, requestId), steps, model, ms};
      } catch (error) {
        return {content: error.message, link: "schedule", steps, model, ms};
      }
    }
    if (action?.type === "job") {
      await getStatus();
      const job = state.connected && state.jobs.find(item => item.id === action.id);
      const valid = job && {
        pause: ["scheduled", "queued", "running"],
        resume: ["paused", "quota_paused"],
        cancel: ["scheduled", "queued", "running", "paused", "quota_paused", "failed"],
      }[action.operation].includes(job.status);
      if (!valid) return {content:"I couldn’t confirm a matching job you can change. Open the schedule to choose it.", link:"schedule", steps, model, ms};
      pendingJobAction = {id: job.id, operation: action.operation, title: job.title || job.chapter_code};
      return {content:"I found the job. Confirm the change below.", steps, model, ms};
    }
    if (/^Live AIMERS telemetry\s*:/i.test(reply) || /Settings\s*→\s*AI\b/i.test(reply)) {
      return {content:"AIMERS couldn’t get a chat reply. Pick another model or check API connections.", connections:true, steps, ms};
    }
    return {content: content || "I couldn’t turn that into a site action.", steps, model, ms};
  }

  async function sendChat() {
    const message = (input?.value || "").trim();
    if (!message || sending || queueing || opening) return;
    sending = true;
    const mySeq = ++activeTurnSeq;
    const startedAt = Date.now();
    const request_id = crypto.randomUUID();
    const modelSel = resolveModelSelection();
    submit.disabled = true;
    input.value = "";
    state.chat.push({role:"user", content:message});
    pendingJobAction = null;
    setLive(`Reading live context · routing to ${modelSel.label}…`, true, startedAt);
    renderAll();
    try {
      let turn;
      const newTime = pendingProposal && !pendingProposal.locked && productionTime(message);
      const explicitSchedule = /\b(schedule|tomorrow|tonight|nightly|weekly|recurring|\d{4}-\d{2}-\d{2}|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i.test(message);
      const directDraftMatch = message.match(/^(?:please\s+)?(?:draft|create|build|make)\s+(?:a\s+|an\s+)?(?:3d\s+)?(?:interactive\s+)?lesson\s+(?:now\s+|right\s+now\s+)?(?:for|on|about)\s+(.{3,100}?)(?:\s+right\s+now|\s+now)?[.!?]*$/i);
      const directReadMatch = message.match(/^(?:inspect|read|check)\s+(?:the\s+)?(?:chapter\s+)?(?:source\s+)?(?:for|of)\s+(.{3,80}?)[.!?]*$/i);

      if (activeChatTask && chat) {
        turn = await reviseActiveTask(message, modelSel, mySeq, startedAt);
      } else if (wantsContentCounts(message)) {
        const txt = await fetchContentCounts(S.sb);
        turn = {content: txt, steps: [{ tool: "read_library_counts", label: "Read live library counts", detail: "chapters · parts · bank" }], ms: Date.now() - startedAt};
      } else if (asksForProgress(message)) {
        await getStatus();
        turn = {content: progressReply(state), link:"schedule", steps: [{ tool: "read_production_queue", label: "Read live queue", detail: `${state.jobs.length} jobs loaded` }], ms: Date.now() - startedAt};
      } else if (newTime && /^(?:(?:please|actually)\s+)*(?:(?:make|move|change|start|queue|schedule) (?:it|this|them)(?: for| to)?\s+|(?:set|change) (?:the )?(?:time|date)(?: to)?\s+)?(?:today|tomorrow|\d{4}-\d{2}-\d{2})\b/i.test(message)) {
        pendingProposal.when = newTime;
        turn = {content:`Updated the proposed start to ${jobDate(newTime + ":00+05:30")}. Review the schedule before queuing.`};
      } else if (directDraftMatch && !explicitSchedule) {
        const target = directDraftMatch[1].trim();
        setLive(`Generating 3D lesson draft for "${target}"…`, true, startedAt);
        const drafted = await api("teacher_agent_draft_now", {
          chapter: target,
          ...(modelSel.cloudModelId ? { model_id: modelSel.cloudModelId } : {}),
        });
        turn = {
          content: `Drafted **${drafted.title}** (${drafted.node_count} interactive steps) as an unpublished draft in **${drafted.chapter_title}**. Review it in Curriculum before publishing.`,
          draft: drafted,
          steps: drafted.tool_steps || [],
          model: drafted.provider || modelSel.label,
          ms: drafted.ms || (Date.now() - startedAt),
        };
      } else if (directReadMatch && !explicitSchedule) {
        const target = directReadMatch[1].trim();
        setLive(`Reading chapter source for "${target}"…`, true, startedAt);
        const info = await api("teacher_agent_read_chapter", { chapter: target });
        const preview = info.source_preview ? `\n\n> ${info.source_preview.slice(0, 420).replace(/\n/g, " ")}…` : "\n\nNo textbook text is saved for this chapter yet.";
        turn = {
          content: `**${info.chapter.title}** — **${info.source_chars}** chars saved source · **${info.drafts.length}** draft(s) · **${info.published_count}** published.${preview}`,
          steps: info.tool_steps || [],
          ms: Date.now() - startedAt,
        };
      } else if (explicitSchedule && wantsPlan(message)) {
        try {
          turn = {content: await proposeSchedule(message, request_id)};
        } catch { /* Let the selected model interpret natural follow-up instructions. */ }
      }

      if (!turn) {
        const request = {
          message, request_id, conversation_id: state.conversation_id,
          timezone_name: "Asia/Kolkata", site_tools: true,
          ...(modelSel.cloudModelId ? { model_id: modelSel.cloudModelId } : {}),
        };
        const result = modelSel.route === "cloud"
          ? await api("educator_chat", request)
          : await sendViaRelay(request, modelSel.relayFamily, modelSel.relayModel, mySeq, startedAt);
        if (mySeq !== activeTurnSeq) return;
        turn = await replyWithSiteTools(result, request_id, modelSel, startedAt);
      }
      if (mySeq !== activeTurnSeq) return;
      state.chat.push({role:"assistant", ...turn});
      saveChat();
      setLive("", false);
    } catch (error) {
      if (error?.aborted || mySeq !== activeTurnSeq) {
        setLive("Stopped.", false);
        return;
      }
      state.chat.pop();
      if (!input.value) input.value = message;
      setLive("", false);
      toast(error.message || "Could not reach AIMERS. Try another model or Auto.", "bad");
    } finally {
      if (mySeq === activeTurnSeq) {
        sending = false;
        submit.disabled = !(input?.value || "").trim();
        renderAll();
      }
    }
  }

  if (chat) {
    const form = root.querySelector("#aiChatForm");
    const syncSendState = () => { if (submit) submit.disabled = sending || !(input?.value || "").trim(); };
    if (input) input.addEventListener("input", syncSendState);
    syncSendState();
    form.onsubmit = event => { event.preventDefault(); closePopovers(); sendChat(); };
    provider.onfocus = refreshChatProviders;
    provider.onchange = syncModeBadge;
    const setSidebarState = (open) => {
      if (!workspace) return;
      workspace.dataset.sidebar = open ? "open" : "closed";
      if (sidebarBackdrop) sidebarBackdrop.hidden = !(open && !desktop.matches);
    };
    setSidebarState(desktop.matches);
    desktop.addEventListener?.("change", (e) => setSidebarState(e.matches));
    root.querySelector("#btnToggleSidebar")?.addEventListener("click", () => setSidebarState(false));
    root.querySelector("#btnExpandSidebar")?.addEventListener("click", () => setSidebarState(true));
    root.querySelector("#btnOpenSidebar")?.addEventListener("click", () => setSidebarState(true));
    sidebarBackdrop?.addEventListener("click", () => setSidebarState(false));
    root.querySelector("#btnChatWorkspace")?.addEventListener("click", () => {
      const dlg = document.getElementById("study-tools");
      if (dlg?.showModal) dlg.showModal();
    });
    if (plusBtn && plusMenu) {
      plusBtn.onclick = (e) => {
        e.stopPropagation();
        const willOpen = plusMenu.hidden;
        closePopovers();
        plusMenu.hidden = !willOpen;
        plusBtn.setAttribute("aria-expanded", String(willOpen));
      };
    }
    if (modelBtn && modelPopover) {
      modelBtn.onclick = (e) => {
        e.stopPropagation();
        const willOpen = modelPopover.hidden;
        closePopovers();
        modelPopover.hidden = !willOpen;
        modelBtn.setAttribute("aria-expanded", String(willOpen));
        if (willOpen) {
          renderModelList(modelSearch?.value || "");
          refreshChatProviders();
          setTimeout(() => modelSearch?.focus(), 0);
        }
      };
    }
    if (modelSearch) {
      modelSearch.oninput = () => renderModelList(modelSearch.value);
    }
    if (modelList) {
      modelList.onclick = (e) => {
        const opt = e.target.closest("[data-pick-model]");
        if (!opt) return;
        provider.value = opt.dataset.pickModel;
        syncModeBadge();
        closePopovers();
        input?.focus();
      };
    }
    root.addEventListener("click", (e) => {
      if (!e.target.closest(".cw-plus-wrap") && !e.target.closest(".cw-model-wrap")) closePopovers();
    });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closePopovers();
    });
    if (stopBtn) stopBtn.onclick = () => {
      activeTurnSeq++;
      sending = false;
      syncSendState();
      setLive("Stopped.", false);
    };
    root.querySelectorAll("[data-quick-prompt]").forEach(btn => {
      btn.onclick = () => {
        if (opening || sending || queueing) return;
        closePopovers();
        input.value = btn.dataset.quickPrompt || "";
        syncSendState();
        input.focus();
      };
    });
    renderModelList("");
    refreshChatProviders();
    input.onkeydown = event => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (!submit.disabled) form.requestSubmit();
      }
    };
    root.querySelector("#btnAiChatExample")?.addEventListener("click", () => {
      if (opening || sending || queueing) return;
      closePopovers();
      input.value = "How many chapters and questions have been prepared?";
      syncSendState();
      input.focus();
    });
    newChat?.addEventListener("click", () => {
      closePopovers();
      if (!desktop.matches) setSidebarState(false);
      if (activeId) openThread(null);
      else if (!opening && !sending && !queueing) {
        state.chat = [];
        renderedTurns = -1;
        renderAll();
        input.focus();
      }
    });
    threads.onclick = event => {
      const button = event.target.closest("button[data-thread]");
      if (button) {
        if (!desktop.matches) setSidebarState(false);
        openThread(button.dataset.thread);
      }
    };
    renderHistory();
    if (history) {
      historyStatus.textContent = "";
      fetchTeacherChatHistory(S.sb, accountId).then(items => {
        cloudThreads = items;
        if (root.isConnected) {
          historyStatus.textContent = items.length || history.threads().length ? "" : "No conversations yet";
          renderHistory();
        }
      }).catch(() => {
        if (root.isConnected) historyStatus.textContent = "Offline history only";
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
        await getStatus();
        renderAll();
        toast("AIMERS confirmed the job in the production queue.");
      } catch (error) { toast(error.message, "bad"); }
      finally { button.disabled = false; }
    };
  }

  // ---------- Bulk Pause All / Resume All + Task Inspector & Agent Editor Drawer ----------
  const drawer = root.querySelector("#taskDrawer");
  const drawerBg = root.querySelector("#taskDrawerBackdrop");
  let activeDrawerTask = null;
  let drawerLog = [];
  let activeChatTask = null;
  let activePaneTab = "preview";
  const artifactPane = root.querySelector("#cwArtifactPane");
  const activeTaskChip = root.querySelector("#aiActiveTaskChip");
  const activeTaskChipLabel = root.querySelector("#aiActiveTaskChipLabel");
  const mobileTabs = root.querySelector("#aiMobileTabs");

  function findTaskItem(ref) {
    if (!ref) return null;
    return ref.taskType === "artifact"
      ? state.artifacts.find(a => a.id === ref.id) || null
      : state.jobs.find(j => j.id === ref.id) || null;
  }

  function renderHumanPreview(item, isArt) {
    const cp = isArt ? (item.payload || {}) : (item.checkpoint_state || {});
    const draft = isArt ? cp : (cp.draft?.content || cp.draft || {});
    const review = isArt ? (item.independent_review || cp.review) : cp.review;
    const checks = isArt ? (item.deterministic_checks || cp.checks) : cp.checks;
    const outline = Array.isArray(cp.private_outline) ? cp.private_outline : (Array.isArray(draft?.outline) ? draft.outline : []);
    const questions = Array.isArray(draft?.items) ? draft.items
      : Array.isArray(draft?.questions) ? draft.questions
      : Array.isArray(cp?.items) ? cp.items
      : Array.isArray(cp?.questions) ? cp.questions : [];
    const nodes = Array.isArray(draft?.nodes) ? draft.nodes : (Array.isArray(draft?.slides) ? draft.slides : []);
    const summaryText = typeof draft?.summary === "string" ? draft.summary
      : typeof draft?.overview === "string" ? draft.overview : "";
    const parts = [];

    if (!isArt) {
      const pct = jobPercent(item);
      parts.push(`<div class="cw-pv-progress">
        <div class="store-bar"><i style="width:${pct}%"></i></div>
        <small>${pct}% · ${esc(stageLabel(item.stage || item.status))}</small>
      </div>`);
    }
    if (item.error_message) {
      parts.push(`<div class="cw-pv-error"><strong>Issue detected</strong><p>${esc(item.error_message)}</p></div>`);
    }
    if (cp.teacher_instructions) {
      parts.push(`<div class="cw-pv-card cw-pv-note"><small>Latest instruction</small><p>${esc(cp.teacher_instructions)}</p></div>`);
    }
    if (review && (review.notes || typeof review.passed === "boolean")) {
      parts.push(`<div class="cw-pv-card">
        <div class="cw-pv-card-head"><strong>Academic review</strong><span class="store-pill ${review.passed || review.approved ? "is-ready" : "is-failed"}">${review.passed || review.approved ? "Passed" : "Needs edit"}</span></div>
        ${review.notes ? `<p>${esc(review.notes)}</p>` : ""}
      </div>`);
    }
    if (checks && typeof checks.passed === "boolean") {
      parts.push(`<div class="cw-pv-checks">
        <span class="cw-pv-check ${checks.passed ? "is-ok" : "is-bad"}">${checks.passed ? "✓" : "!"} Automated checks</span>
        ${checks.sympy_verified ? `<span class="cw-pv-check is-ok">✓ Math verified</span>` : ""}
        ${checks.provenance_verified ? `<span class="cw-pv-check is-ok">✓ Source grounded</span>` : ""}
      </div>`);
    }
    if (summaryText) {
      parts.push(`<div class="cw-pv-card"><small>Summary</small><p>${esc(summaryText)}</p></div>`);
    }
    if (outline.length) {
      parts.push(`<div class="cw-pv-card"><small>Outline</small><ol class="cw-pv-list">${outline.map(h => `<li>${esc(typeof h === "string" ? h : (h.title || JSON.stringify(h)))}</li>`).join("")}</ol></div>`);
    }
    if (questions.length) {
      parts.push(`<div class="cw-pv-section">
        <small class="cw-pv-label">Questions (${questions.length})</small>
        ${questions.slice(0, 20).map((q, i) => {
          const stem = q.stem || q.question || q.prompt || q.title || "";
          const opts = Array.isArray(q.options) ? q.options : [];
          const ans = q.answer ?? q.correct_answer ?? q.solution ?? "";
          const marks = q.marks ? `${q.marks} mark${q.marks === 1 ? "" : "s"}` : "";
          return `<article class="cw-pv-q">
            <div class="cw-pv-q-head"><span>Q${i + 1}</span>${marks ? `<small>${esc(marks)}</small>` : ""}</div>
            <p>${esc(stem)}</p>
            ${opts.length ? `<ul class="cw-pv-opts">${opts.map(o => `<li>${esc(typeof o === "string" ? o : (o.text || JSON.stringify(o)))}</li>`).join("")}</ul>` : ""}
            ${ans ? `<div class="cw-pv-ans"><strong>Answer:</strong> ${esc(typeof ans === "string" ? ans : JSON.stringify(ans))}</div>` : ""}
          </article>`;
        }).join("")}
      </div>`);
    }
    if (nodes.length) {
      parts.push(`<div class="cw-pv-section">
        <small class="cw-pv-label">Slides / Interactive steps (${nodes.length})</small>
        ${nodes.slice(0, 16).map((n, i) => `<article class="cw-pv-q">
          <div class="cw-pv-q-head"><span>Step ${i + 1}</span>${n.kind || n.type ? `<small>${esc(n.kind || n.type)}</small>` : ""}</div>
          <strong>${esc(n.title || n.heading || "")}</strong>
          ${n.body || n.narration || n.prompt ? `<p>${esc(n.body || n.narration || n.prompt)}</p>` : ""}
        </article>`).join("")}
      </div>`);
    }
    if (!questions.length && !nodes.length && !outline.length && !summaryText && !review && !item.error_message) {
      parts.push(`<div class="cw-pv-empty"><p>${isArt ? "Draft saved and awaiting review." : ["running", "queued", "scheduled"].includes(item.status) ? "Working on this task — live updates appear here automatically." : "No generated preview yet. Ask AI in chat to draft or revise it."}</p></div>`);
    }
    return parts.join("");
  }

  function renderActiveTaskPane() {
    if (!workspace || !artifactPane) return;
    const item = findTaskItem(activeChatTask);
    if (!activeChatTask || !item) {
      workspace.dataset.taskOpen = "false";
      artifactPane.hidden = true;
      if (activeTaskChip) activeTaskChip.hidden = true;
      if (mobileTabs) mobileTabs.hidden = true;
      const greet = root.querySelector(".cw-greeting");
      if (greet) greet.textContent = "What should we work on?";
      if (input) input.placeholder = "Ask AIMERS anything…";
      return;
    }
    const isArt = activeChatTask.taskType === "artifact";
    const title = item.title || item.chapter_code;
    const statusLabel = isArt ? (item.review_status || "awaiting_approval") : stageLabel(item.status);
    const pct = isArt ? 100 : jobPercent(item);
    const canPause = !isArt && ["scheduled", "queued", "running"].includes(item.status);
    const canResume = !isArt && ["paused", "quota_paused", "failed"].includes(item.status);
    const canCancel = !isArt && !["cancelled", "completed"].includes(item.status);
    const cp = isArt ? (item.payload || {}) : (item.checkpoint_state || {});
    const stages = Array.isArray(cp.completed_stages) ? cp.completed_stages : [];
    const revisions = Array.isArray(cp.revisions) ? cp.revisions : [];

    workspace.dataset.taskOpen = "true";
    artifactPane.hidden = false;
    if (activeTaskChip && activeTaskChipLabel) {
      activeTaskChipLabel.textContent = title;
      activeTaskChip.hidden = false;
    }
    if (mobileTabs) {
      mobileTabs.hidden = false;
      mobileTabs.querySelectorAll("[data-mobile-tab]").forEach(b =>
        b.classList.toggle("is-active", b.dataset.mobileTab === (workspace.dataset.mobileTab || "chat"))
      );
    }
    const greet = root.querySelector(".cw-greeting");
    if (greet) greet.textContent = `Ask AI to edit ${item.chapter_code || "this task"}`;
    if (input) input.placeholder = `Ask AI to change anything on ${item.chapter_code || "this task"}…`;
    if (starterPills) {
      const presets = ["Simplify wording for Class 10", "Add 2 extra board-style MCQs", "Fix any errors or weak steps"];
      const labels = ["Simplify wording", "Add 2 MCQs", "Fix mistakes"];
      starterPills.querySelectorAll("button").forEach((b, i) => {
        if (labels[i]) { b.textContent = labels[i]; b.dataset.quickPrompt = presets[i]; }
      });
    }

    let bodyHtml = "";
    if (activePaneTab === "preview") {
      bodyHtml = renderHumanPreview(item, isArt);
    } else if (activePaneTab === "activity") {
      bodyHtml = `<div class="cw-pv-section">
        ${stages.length ? `<div class="cw-pv-card"><small>Completed stages</small><ul class="cw-pv-list">${stages.map(s => `<li>✓ ${esc(stageLabel(s))}</li>`).join("")}</ul></div>` : ""}
        <div class="cw-pv-card"><small>Revision history (${revisions.length})</small>${revisions.length ? `<ul class="cw-pv-list">${revisions.slice().reverse().map(r => `<li><strong>${esc(r.summary || r.instruction)}</strong><br><span class="mut">${esc(jobDate(r.at))}</span></li>`).join("")}</ul>` : `<p class="mut">No edits yet — ask AI in chat to revise anything.</p>`}</div>
      </div>`;
    } else {
      bodyHtml = `<div class="cw-pv-json-wrap">
        <button type="button" class="agent-copy-btn" data-copy-task-json>Copy JSON</button>
        <pre class="chat-code">${esc(JSON.stringify(cp, null, 2).slice(0, 12000))}</pre>
      </div>`;
    }

    artifactPane.innerHTML = `
      <header class="cw-ap-head">
        <div class="cw-ap-title">
          <span class="store-pill is-${esc(isArt ? "ready" : item.status)}">${esc(statusLabel)}${!isArt && pct > 0 && pct < 100 ? ` · ${pct}%` : ""}</span>
          <h2>${esc(title)}</h2>
          <small>${esc([item.chapter_code, isArt ? item.source_reference : stageLabel(item.job_kind), jobDate(item.updated_at || item.created_at)].filter(Boolean).join(" · "))}</small>
        </div>
        <button type="button" class="cw-icon-btn" id="btnCloseArtifactPane" aria-label="Close preview">${icon("x")}</button>
      </header>
      <div class="cw-ap-actions">
        ${canPause ? `<button type="button" class="store-btn" data-pane-act="pause">${icon("minus")} Pause</button>` : ""}
        ${canResume ? `<button type="button" class="store-btn is-accent" data-pane-act="resume">${icon("play")} ${item.status === "failed" ? "Retry" : "Resume"}</button>` : ""}
        ${canCancel ? `<button type="button" class="store-btn is-danger" data-pane-act="cancel">Cancel</button>` : ""}
        ${isArt ? `<a class="store-btn is-accent" href="#/studio">Open in Curriculum ↗</a>` : ""}
        <button type="button" class="store-btn" data-pane-refresh aria-label="Refresh">${icon("rotate-ccw")} Refresh</button>
      </div>
      <nav class="cw-ap-tabs" aria-label="Task view tabs">
        ${[["preview", "Preview"], ["activity", "Activity"], ["json", "JSON"]].map(([id, label]) =>
          `<button type="button" class="cw-ap-tab${activePaneTab === id ? " is-active" : ""}" data-pane-tab="${id}">${label}</button>`
        ).join("")}
      </nav>
      <div class="cw-ap-body">${bodyHtml}</div>`;

    artifactPane.querySelector("#btnCloseArtifactPane").onclick = closeActiveChatTask;
    artifactPane.querySelector("[data-pane-refresh]")?.addEventListener("click", async () => {
      await getStatus();
      renderActiveTaskPane();
    });
    artifactPane.querySelector("[data-copy-task-json]")?.addEventListener("click", (e) => {
      navigator.clipboard?.writeText(JSON.stringify(cp, null, 2)).then(() => {
        e.currentTarget.textContent = "Copied";
        setTimeout(() => { e.currentTarget.textContent = "Copy JSON"; }, 1200);
      }).catch(() => {});
    });
    artifactPane.querySelectorAll("[data-pane-tab]").forEach(b => {
      b.onclick = () => { activePaneTab = b.dataset.paneTab; renderActiveTaskPane(); };
    });
    artifactPane.querySelectorAll("[data-pane-act]").forEach(b => {
      b.onclick = async () => {
        const act = b.dataset.paneAct;
        if (act === "cancel" && !await confirmBox("Cancel this task?", "Cancel")) return;
        b.disabled = true;
        await controlJob(activeChatTask.id, act);
        renderActiveTaskPane();
        renderAll();
      };
    });
  }

  function closeActiveChatTask() {
    activeChatTask = null;
    if (workspace) workspace.dataset.mobileTab = "chat";
    renderActiveTaskPane();
  }

  async function reviseActiveTask(instruction, modelSel, mySeq, startedAt) {
    const item = findTaskItem(activeChatTask);
    if (!item) throw Error("This task is no longer available.");
    const isArt = activeChatTask.taskType === "artifact";
    const cp = isArt ? (item.payload || {}) : (item.checkpoint_state || {});
    const val = provider?.value || "auto";
    const useRelay = val === "relay" || val.startsWith("relay:") || val.startsWith("relay-model:");
    let res;
    if (useRelay) {
      const alias = val.startsWith("relay-model:") ? val.slice("relay-model:".length) : null;
      const fam = alias && alias.includes("/") ? alias.split("/")[0] : (val.startsWith("relay:") ? val.slice("relay:".length) : null);
      const who = alias ? (PROVIDER_NAMES[fam] || alias.split("/").pop()) : (fam ? (PROVIDER_NAMES[fam] || fam) : "AI");
      setLive(`Updating ${item.chapter_code} with ${who}…`, true, startedAt);
      const snippet = JSON.stringify({ title: item.title, chapter: item.chapter_code, status: item.status || item.review_status, state: cp }).slice(0, 1050);
      const prompt = `Revise this AIMERS task per teacher request. Reply JSON {"summary":"...","updated_instructions":"..."}.\nREQUEST: ${instruction.slice(0, 500)}\nTASK: ${snippet}`.slice(0, 1850);
      const relayReply = await sendViaRelay({ request_id: crypto.randomUUID(), message: prompt, timezone_name: "Asia/Kolkata", site_tools: false }, fam, alias, mySeq, startedAt);
      let summary = String(relayReply.reply || "").trim().slice(0, 600);
      let updated_instructions = instruction;
      try {
        const parsed = JSON.parse(summary.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
        if (parsed?.summary) summary = String(parsed.summary).slice(0, 600);
        if (typeof parsed?.updated_instructions === "string" && parsed.updated_instructions.trim()) updated_instructions = parsed.updated_instructions.slice(0, 1600);
      } catch { /* plain text reply saved cleanly */ }
      res = await api("teacher_agent_revise_task", {
        task_type: activeChatTask.taskType,
        id: activeChatTask.id,
        instruction,
        relay_result: { summary, updated_instructions, provider: relayReply.provider || who, model: alias || fam || "ai" },
      });
    } else {
      setLive(`Updating ${item.chapter_code}…`, true, startedAt);
      res = await api("teacher_agent_revise_task", {
        task_type: activeChatTask.taskType,
        id: activeChatTask.id,
        instruction,
        ...(modelSel.cloudModelId ? { model_id: modelSel.cloudModelId } : {}),
      });
    }
    if (res.job) state.jobs = state.jobs.map(j => j.id === res.job.id ? { ...j, ...res.job } : j);
    if (res.artifact) state.artifacts = state.artifacts.map(a => a.id === res.artifact.id ? { ...a, ...res.artifact } : a);
    renderActiveTaskPane();
    return {
      content: res.summary || "Task updated.",
      steps: res.tool_steps || [],
      model: res.provider || res.model || modelSel.label,
      ms: Date.now() - startedAt,
    };
  }

  function closeTaskDrawer() {
    if (drawer) drawer.hidden = true;
    if (drawerBg) drawerBg.hidden = true;
    activeDrawerTask = null;
  }
  if (drawerBg) drawerBg.onclick = closeTaskDrawer;

  async function bulkControl(action) {
    try {
      const res = await api("prod_control_bulk", { action });
      toast(action === "pause_all" ? `Paused ${res.count} task(s).` : `Resumed ${res.count} task(s).`);
      await getStatus();
      renderAll();
    } catch (err) {
      toast(err.message || "Could not update tasks.", "bad");
    }
  }

  function openTaskDrawer(taskType, taskId) {
    const item = taskType === "artifact"
      ? state.artifacts.find(a => a.id === taskId)
      : state.jobs.find(j => j.id === taskId);
    if (!item || !drawer || !drawerBg) return;
    activeDrawerTask = { taskType, id: taskId };
    drawerLog = [];
    renderTaskDrawer(item);
    drawerBg.hidden = false;
    drawer.hidden = false;
    refreshChatProviders();
  }

  function renderTaskDrawer(item) {
    if (!drawer || !activeDrawerTask) return;
    const isArt = activeDrawerTask.taskType === "artifact";
    const title = item.title || item.chapter_code;
    const statusLabel = isArt ? (item.review_status || "awaiting_approval") : stageLabel(item.status);
    const pct = isArt ? 100 : jobPercent(item);
    const canPause = !isArt && ["scheduled", "queued", "running"].includes(item.status);
    const canResume = !isArt && ["paused", "quota_paused"].includes(item.status);
    const canCancel = !isArt && !["cancelled", "completed"].includes(item.status);
    const previewObj = isArt ? (item.payload || {}) : (item.checkpoint_state || {});
    const revisions = Array.isArray(previewObj.revisions) ? previewObj.revisions : [];
    const modelOptions = buildDrawerModelSelectMarkup();

    drawer.innerHTML = `
      <header class="task-drawer-head">
        <div>
          <span class="store-pill is-${esc(isArt ? "ready" : item.status)}">${esc(statusLabel)}</span>
          <h2>${esc(title)}</h2>
          <small>${esc([item.chapter_code, isArt ? item.source_reference : stageLabel(item.job_kind), jobDate(item.updated_at || item.created_at)].filter(Boolean).join(" · "))}</small>
        </div>
        <button type="button" class="task-drawer-close" id="btnCloseTaskDrawer" aria-label="Close">${icon("x")}</button>
      </header>
      <div class="task-drawer-controls">
        ${canPause ? `<button type="button" class="store-btn" data-drawer-act="pause">${icon("minus")} Pause</button>` : ""}
        ${canResume ? `<button type="button" class="store-btn is-accent" data-drawer-act="resume">${icon("play")} Resume</button>` : ""}
        ${canCancel ? `<button type="button" class="store-btn is-danger" data-drawer-act="cancel">Cancel</button>` : ""}
        ${isArt ? `<a class="store-btn is-accent" href="#/studio">Open in Curriculum ↗</a>` : ""}
      </div>
      <div class="task-drawer-body">
        ${!isArt ? `<div class="task-progress-box"><div class="store-bar"><i style="width:${pct}%"></i></div><small>${pct}% · ${esc(stageLabel(item.stage || item.status))}</small></div>` : ""}
        ${item.error_message ? `<div class="err small">${esc(item.error_message)}</div>` : ""}
        ${previewObj.teacher_instructions ? `<div class="task-note-box"><small>Latest instruction</small><p>${esc(previewObj.teacher_instructions)}</p></div>` : ""}
        <details class="task-preview-box">
          <summary>Current task content &amp; checkpoint (JSON)</summary>
          <pre class="chat-code">${esc(JSON.stringify(previewObj, null, 2).slice(0, 4000))}</pre>
        </details>
        ${revisions.length ? `<details class="agent-steps"><summary>Revision history (${revisions.length})</summary>
          <ul>${revisions.slice(-6).reverse().map(r => `<li><strong>${esc(r.summary || r.instruction)}</strong> — ${esc(r.model || "")} · ${esc(jobDate(r.at))}</li>`).join("")}</ul>
        </details>` : ""}
        <section class="task-agent-box" aria-label="Ask agent to modify this task">
          <h3>Ask AIMERS to change anything on this task</h3>
          <div class="agent-chips">
            <button type="button" data-task-chip="Simplify wording for Class 10 students">Simplify wording</button>
            <button type="button" data-task-chip="Add allowlisted sound effects cues">Add SFX cues</button>
            <button type="button" data-task-chip="Add 2 extra board-style MCQ questions with answers">Add 2 MCQs</button>
            <button type="button" data-task-chip="Check for factual or calculation errors and fix them">Fix mistakes</button>
          </div>
          <div class="task-agent-log" id="taskDrawerLog">${drawerLog.map(m => `
            <div class="sg-chat-bubble ${m.role === "user" ? "user" : "assistant"}">
              <small class="chat-author">${m.role === "user" ? "You" : "AIMERS Agent"}</small>
              <div class="chat-message">${m.role === "user" ? esc(m.text) : teacherReplyMarkup(m.text)}</div>
              ${m.model ? `<small class="mut">Updated by ${esc(m.model)}</small>` : ""}
            </div>`).join("")}</div>
          <form id="taskDrawerForm" class="teacher-chat-composer">
            <textarea id="taskDrawerInput" rows="2" maxlength="1600" placeholder="Tell the agent exactly what to change on this task…" required></textarea>
            <div class="agent-composer-bar">
              <label class="teacher-chat-provider">
                <span class="study-sr">Model for this edit</span>
                <select id="taskDrawerModel">${modelOptions}</select>
              </label>
              <button type="submit" class="scene-icon" id="btnTaskDrawerSend" aria-label="Apply edit">${icon("arrow-up")}</button>
            </div>
          </form>
        </section>
      </div>`;

    drawer.querySelector("#btnCloseTaskDrawer").onclick = closeTaskDrawer;
    drawer.querySelectorAll("[data-drawer-act]").forEach(b => {
      b.onclick = async () => {
        const act = b.dataset.drawerAct;
        if (act === "cancel" && !await confirmBox("Cancel this task?", "Cancel")) return;
        b.disabled = true;
        await controlJob(activeDrawerTask.id, act);
        const fresh = state.jobs.find(j => j.id === activeDrawerTask?.id);
        if (fresh) renderTaskDrawer(fresh);
        renderAll();
      };
    });
    drawer.querySelectorAll("[data-task-chip]").forEach(b => {
      b.onclick = () => {
        const inp = drawer.querySelector("#taskDrawerInput");
        if (inp) { inp.value = b.dataset.taskChip; inp.focus(); }
      };
    });
    const form = drawer.querySelector("#taskDrawerForm");
    form.onsubmit = async (e) => {
      e.preventDefault();
      const inp = drawer.querySelector("#taskDrawerInput");
      const sendB = drawer.querySelector("#btnTaskDrawerSend");
      const modelSel = drawer.querySelector("#taskDrawerModel")?.value || "";
      const instruction = (inp?.value || "").trim();
      if (!instruction || !activeDrawerTask) return;
      sendB.disabled = true;
      drawerLog.push({ role: "user", text: instruction });
      renderTaskDrawer(item);
      try {
        let res;
        if (modelSel === "relay" || modelSel.startsWith("relay:") || modelSel.startsWith("relay-model:")) {
          const alias = modelSel.startsWith("relay-model:") ? modelSel.slice("relay-model:".length) : null;
          const fam = alias && alias.includes("/") ? alias.split("/")[0] : (modelSel.startsWith("relay:") ? modelSel.slice("relay:".length) : null);
          const who = alias ? (PROVIDER_NAMES[fam] || alias.split("/").pop()) : (fam ? (PROVIDER_NAMES[fam] || fam) : "Relay");
          const statusEl = drawer.querySelector("#taskDrawerLog");
          const pendingNote = document.createElement("small");
          pendingNote.className = "mut";
          pendingNote.textContent = `Sending to ${who} via Private Relay…`;
          statusEl?.append(pendingNote);
          const snippet = JSON.stringify({ title, chapter: item.chapter_code, status: item.status || item.review_status, state: previewObj }).slice(0, 1050);
          const prompt = `Revise this AIMERS task per teacher request. Reply JSON {"summary":"...","updated_instructions":"..."}.\nREQUEST: ${instruction.slice(0, 500)}\nTASK: ${snippet}`.slice(0, 1850);
          const rSeq = ++activeTurnSeq;
          const relayReply = await sendViaRelay({ request_id: crypto.randomUUID(), message: prompt, timezone_name: "Asia/Kolkata", site_tools: false }, fam, alias, rSeq, Date.now());
          pendingNote.remove();
          let summary = String(relayReply.reply || "").trim().slice(0, 600);
          let updated_instructions = instruction;
          try {
            const parsed = JSON.parse(summary.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
            if (parsed?.summary) summary = String(parsed.summary).slice(0, 600);
            if (typeof parsed?.updated_instructions === "string" && parsed.updated_instructions.trim()) updated_instructions = parsed.updated_instructions.slice(0, 1600);
          } catch { /* plain text reply saved cleanly */ }
          res = await api("teacher_agent_revise_task", {
            task_type: activeDrawerTask.taskType,
            id: activeDrawerTask.id,
            instruction,
            relay_result: { summary, updated_instructions, provider: relayReply.provider || who, model: alias || fam || "relay" },
          });
        } else {
          const cloudId = modelSel.startsWith("cloud:") ? modelSel.slice("cloud:".length) : (modelSel && modelSel !== "cloud" ? modelSel : "");
          res = await api("teacher_agent_revise_task", {
            task_type: activeDrawerTask.taskType,
            id: activeDrawerTask.id,
            instruction,
            ...(cloudId ? { model_id: cloudId } : {}),
          });
        }
        drawerLog.push({ role: "assistant", text: res.summary || "Task updated.", model: res.provider || res.model || "" });
        if (res.job) state.jobs = state.jobs.map(j => j.id === res.job.id ? { ...j, ...res.job } : j);
        if (res.artifact) state.artifacts = state.artifacts.map(a => a.id === res.artifact.id ? { ...a, ...res.artifact } : a);
        const latest = activeDrawerTask.taskType === "artifact"
          ? state.artifacts.find(a => a.id === activeDrawerTask.id)
          : state.jobs.find(j => j.id === activeDrawerTask.id);
        if (latest) renderTaskDrawer(latest);
        renderAll();
        toast("Task updated.");
      } catch (err) {
        drawerLog.push({ role: "assistant", text: `Could not update task: ${err.message}` });
        renderTaskDrawer(item);
      }
    };
  }

  root.querySelector("#btnPauseAllJobs")?.addEventListener("click", () => bulkControl("pause_all"));
  root.querySelector("#btnResumeAllJobs")?.addEventListener("click", () => bulkControl("resume_all"));
  root.querySelector("#btnRefreshJobs")?.addEventListener("click", async () => { await getStatus(); renderAll(); toast("Queue refreshed."); });
  root.querySelector("#btnRefreshArtifacts")?.addEventListener("click", async () => { await getStatus(); renderAll(); toast("Drafts refreshed."); });

  root.querySelector("#btnCloseActiveTask")?.addEventListener("click", closeActiveChatTask);
  if (mobileTabs) {
    mobileTabs.onclick = (e) => {
      const b = e.target.closest("[data-mobile-tab]");
      if (!b || !workspace) return;
      workspace.dataset.mobileTab = b.dataset.mobileTab;
      mobileTabs.querySelectorAll("[data-mobile-tab]").forEach(x => x.classList.toggle("is-active", x === b));
    };
  }
  root.addEventListener("click", (event) => {
    const bulkBtn = event.target.closest("[data-bulk-act]");
    if (bulkBtn && !bulkBtn.disabled) {
      bulkControl(bulkBtn.dataset.bulkAct);
      return;
    }
    const menuItem = event.target.closest(".store-menu button, .store-menu a");
    if (menuItem) {
      const det = menuItem.closest("details.store-more");
      if (det) det.open = false;
    }
    root.querySelectorAll("details.store-more[open]").forEach(det => {
      if (!det.contains(event.target)) det.open = false;
    });
    const openBtn = event.target.closest("[data-open-task]");
    if (openBtn) {
      try { sessionStorage.setItem("aimers_open_task", JSON.stringify({ taskType: openBtn.dataset.openTask, id: openBtn.dataset.taskId })); } catch { /* ignore */ }
      if (chat) {
        activeChatTask = { taskType: openBtn.dataset.openTask, id: openBtn.dataset.taskId };
        activePaneTab = "preview";
        renderActiveTaskPane();
      } else {
        location.hash = "#/command/ask";
      }
      return;
    }
  });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drawer && !drawer.hidden) closeTaskDrawer();
  });

  const queue = root.querySelector("#prodQueueList");
  if (queue) queue.onclick = async event => {
    const button = event.target.closest("[data-job-act]");
    if (!button || button.disabled) return;
    const {jobId, jobAct} = button.dataset;
    if (jobAct === "cancel" && !await confirmBox("Cancel this production job?", "Cancel job")) return;
    button.disabled = true;
    await controlJob(jobId, jobAct);
    button.disabled = false;
    renderAll();
  };

  const initial = getStatus();
  renderAll();
  await initial;
  if (chat) {
    try {
      const pending = JSON.parse(sessionStorage.getItem("aimers_open_task") || "null");
      if (pending?.id && pending?.taskType) {
        sessionStorage.removeItem("aimers_open_task");
        activeChatTask = pending;
        activePaneTab = "preview";
        renderActiveTaskPane();
      }
    } catch { /* ignore */ }
  }
  renderAll();
  async function refreshVisible() {
    if (!root.isConnected) return;
    if (!document.hidden) {
      await getStatus();
      renderAll({quiet:true});
      if (chat && activeChatTask) renderActiveTaskPane();
    }
    if (root.isConnected) setTimeout(refreshVisible, activeChatTask ? 6000 : 12000);
  }
  setTimeout(refreshVisible, activeChatTask ? 6000 : 12000);
}
