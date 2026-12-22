// AIMERS Phase C Static Front End (Student Path, 5E Node Player, Practice, Tutor & Teacher Screens).
// Built against site/fixtures/ and SPEC.md. Zero external CDNs, zero trackers, offline-ready.
import { ApiClient } from "./api-client.js";
import { createAudioEngine } from "./audio.js";
import {
  computeLevel,
  getOutbox,
  loadProgressState,
  saveProgressState,
} from "./offline.js";

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

let captionTimer = null;
function showCaption(text) {
  const bar = $("#caption");
  if (!bar || !text) return;
  bar.textContent = text;
  bar.hidden = false;
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => { bar.hidden = true; }, 2800);
}

const audio = createAudioEngine(showCaption);
const state = {
  progress: loadProgressState(),
  role: "student", // "student" | "teacher" (fixture preview switch)
  activeSubject: "mathematics",
  catalog: null,
  chapters: {},
  bank: null,
  teacher: null,
  tutorOpen: false,
  tutorMessages: [],
  sessionCombo: 0,
  route: "#/path",
};

function applyDisplayPrefs() {
  document.documentElement.dataset.theme = state.progress.theme || "light";
  document.documentElement.dataset.motion = state.progress.reducedMotion ? "reduced" : "full";
  const main = $("#main");
  if (main) main.setAttribute("lang", state.progress.lang === "or" ? "or" : "en");
  const lvl = computeLevel(state.progress.xp);
  $("#hudXp").textContent = `Lvl ${lvl.level} · ${state.progress.xp} XP${state.sessionCombo >= 2 ? ` · ${state.sessionCombo}×` : ""}`;
  $("#hudNet").textContent = navigator.onLine
    ? (getOutbox().length ? `Online · ${getOutbox().length} syncing` : "Online")
    : `Offline · ${getOutbox().length} saved`;
  $("#hudNet").className = navigator.onLine ? "pill ok" : "pill warn";

  const prefs = audio.getPrefs();
  $("#btnSfx").textContent = prefs.sfxEnabled ? "🔊 Sound On" : "🔇 Sound Off";
  $("#btnSfx").setAttribute("aria-pressed", String(prefs.sfxEnabled));
  $("#btnMusic").textContent = prefs.musicEnabled ? "♫ Music On" : "♪ Music Off";
  $("#btnMusic").setAttribute("aria-pressed", String(prefs.musicEnabled));
  $("#btnTheme").textContent = state.progress.theme === "dark" ? "☀ Light" : "🌙 Dark";
  $("#btnTheme").setAttribute("aria-pressed", String(state.progress.theme === "dark"));
  $("#btnMotion").textContent = state.progress.reducedMotion ? "Motion: Low" : "Motion: Full";
  $("#btnMotion").setAttribute("aria-pressed", String(state.progress.reducedMotion));
  $("#btnLang").textContent = state.progress.lang === "or" ? "ଓଡ଼ିଆ (Preview)" : "EN / ଓଡ଼ିଆ";
  $("#btnRole").textContent = state.role === "teacher" ? "Student View" : "Teacher View";
}

function renderNav() {
  const h = location.hash || (state.role === "teacher" ? "#/teacher/dashboard" : "#/path");
  const tabs = state.role === "teacher"
    ? [
        ["#/teacher/dashboard", "📊 Dashboard"],
        ["#/teacher/studio", "💬 Studio"],
        ["#/teacher/inbox", "📥 Review Inbox"],
      ]
    : [
        ["#/path", "🧭 Path"],
        ["#/practice", "🎯 Practice"],
        ["#/badges", "🏅 Progress"],
      ];
  $("#mainNav").innerHTML = tabs.map(([href, label]) => {
    const active = h.startsWith(href) || (href === "#/path" && h.startsWith("#/lesson"));
    return `<a class="nav-tab" href="${href}" ${active ? 'aria-current="page"' : ""}>${label}</a>`;
  }).join("");
}

function addXp(amount, reason, nodeId = null) {
  const before = computeLevel(state.progress.xp).level;
  state.progress.xp += amount;
  saveProgressState(state.progress);
  ApiClient.recordEvent({ type: "xp", amount, reason, nodeId });
  const after = computeLevel(state.progress.xp).level;
  if (after > before) {
    audio.play("levelUp");
    showCaption(`Level up! Welcome to Level ${after} (+${amount} XP).`);
  }
  applyDisplayPrefs();
}

function nodeText(node, field) {
  if (state.progress.lang === "or" && node.i18n?.or?.[field]) return node.i18n.or[field];
  return node[field];
}
function nodeTitle(node) {
  if (state.progress.lang === "or" && node.title_or) return node.title_or;
  return node.title;
}
function phaseText(node, phaseKey) {
  if (state.progress.lang === "or" && node.i18n?.or?.phases?.[phaseKey]) return node.i18n.or.phases[phaseKey];
  return node.phases[phaseKey];
}
function odiaBannerHtml() {
  if (state.progress.lang !== "or") return "";
  return `<div class="notice warn lang-or" style="margin-bottom:12px"><b>ଓଡ଼ିଆ (Preview only — needs human Odia review):</b> Unapproved Odia text must be reviewed by a teacher before publishing live. Math checks remain language-independent.</div>`;
}

// ---------- VIEW 1: STUDENT PATH (#/path) ----------
async function viewPath() {
  const { data: cat } = await ApiClient.getCatalog();
  state.catalog = cat;
  const sub = cat.subjects.find((s) => s.id === state.activeSubject) || cat.subjects[0];
  const chMeta = sub.chapters.find((c) => c.available) || sub.chapters[0];
  let chData = null;
  let fromCache = false;
  if (chMeta && chMeta.available) {
    const res = await ApiClient.getChapter(chMeta.code);
    chData = res.data;
    fromCache = res.fromCache;
    state.chapters[chMeta.code] = chData;
  }

  const doneSet = new Set(state.progress.completedNodes);
  let nextNode = null;
  const nodeCards = (chData?.nodes || []).map((n, idx) => {
    const done = doneSet.has(n.id);
    const unlocked = done || (n.prerequisites || []).every((p) => doneSet.has(p));
    const status = done ? "done" : unlocked ? "available" : "locked";
    if (!done && unlocked && !nextNode) nextNode = n;
    return `
      <div class="path-node-card state-${status}">
        <div class="row" style="flex-wrap:nowrap;flex:1;min-width:0">
          <div class="node-orb" aria-hidden="true">${done ? "✓" : unlocked ? idx + 1 : "🔒"}</div>
          <div style="min-width:0">
            <div class="small muted">${esc(n.id)} · ${n.estimatedMinutes} min · +${n.rewards.onComplete.xp} XP</div>
            <div style="font-weight:700" class="${state.progress.lang === "or" ? "lang-or" : ""}">${esc(nodeTitle(n))}</div>
            <div class="small muted">${status === "done" ? `Completed · ${esc(n.rewards.onComplete.badge)}` : unlocked ? "Ready to learn" : "Complete previous node first"}</div>
          </div>
        </div>
        ${unlocked ? `<a class="btn ${done ? "" : "btn-pri"}" href="#/lesson/${esc(chData.code)}/${esc(n.id)}">${done ? "Replay" : "Start"}</a>` : `<span class="pill">Locked</span>`}
      </div>`;
  }).join("");

  const lvl = computeLevel(state.progress.xp);
  $("#main").innerHTML = `
    ${odiaBannerHtml()}
    <section class="card hero">
      <div class="row" style="justify-content:space-between;align-items:center">
        <div>
          <h1>Your Learning Path</h1>
          <p class="muted small" style="margin:0">Short 5E nodes · Hints &amp; recovery built in · Zero countdown pressure${fromCache ? " · <b>Offline copy loaded</b>" : ""}</p>
        </div>
        ${nextNode ? `<a class="btn btn-pri" href="#/lesson/${esc(chData.code)}/${esc(nextNode.id)}">Continue → ${esc(nextNode.id.split("-").pop())}</a>` : ""}
      </div>
      <div style="margin-top:12px">
        <div class="small muted">Level ${lvl.level} progress: ${lvl.xpIntoLevel} / ${lvl.xpForNext} XP</div>
        <div class="step-progress-bar" style="margin:4px 0 0"><div class="step-progress-fill" style="width:${Math.round((lvl.xpIntoLevel / lvl.xpForNext) * 100)}%"></div></div>
      </div>
    </section>

    <div class="row" role="tablist" aria-label="Subjects" style="margin-bottom:12px">
      ${cat.subjects.map((s) => `
        <button role="tab" aria-selected="${s.id === sub.id}" class="${s.id === sub.id ? "pri" : ""}" data-sub="${esc(s.id)}">
          <span aria-hidden="true">${esc(s.icon)}</span> ${esc(state.progress.lang === "or" ? s.nameOr : s.name)}
        </button>`).join("")}
    </div>

    ${chData ? `
      <section class="card">
        <div class="row" style="justify-content:space-between;align-items:center">
          <div>
            <h2>${esc(chData.code)}: ${esc(state.progress.lang === "or" ? chData.title_or : chData.title)}</h2>
            <p class="small muted" style="margin:0">Source: ${esc(chData.source.book)} · ${esc(chData.source.provenance)}</p>
          </div>
          <span class="pill ok">${doneSet.size ? chData.nodes.filter((n) => doneSet.has(n.id)).length : 0} / ${chData.nodes.length} done</span>
        </div>
        <div class="path-wrap">${nodeCards}</div>
      </section>
    ` : `
      <section class="card">
        <h2>${esc(state.progress.lang === "or" ? chMeta.titleOr : chMeta.title)}</h2>
        <p class="muted">${esc(chMeta.sourceNote)}</p>
        <a class="btn btn-pri" href="#/practice">Try Practice Bank Items →</a>
      </section>
    `}
  `;

  $("#main").querySelectorAll("[data-sub]").forEach((b) => {
    b.onclick = () => {
      audio.play("tap");
      state.activeSubject = b.dataset.sub;
      viewPath();
    };
  });
}

// ---------- VIEW 2: SINGLE-STEP 5E NODE PLAYER (#/lesson/<code>/<nodeId>) ----------
async function viewLesson(chapterCode, nodeId) {
  const { data: ch } = await ApiClient.getChapter(chapterCode);
  const node = ch.nodes.find((n) => n.id === nodeId);
  if (!node) { location.hash = "#/path"; return; }

  const steps = [
    { kind: "phase", key: "engage", label: "Engage" },
    { kind: "phase", key: "explore", label: "Explore" },
    { kind: "phase", key: "explain", label: "Explain" },
    { kind: "phase", key: "elaborate", label: "Elaborate" },
    ...node.items.map((it, idx) => ({ kind: "item", item: it, label: `Check ${idx + 1}` })),
    { kind: "complete", label: "Done" },
  ];

  let idx = 0;
  let hintsShown = 0;
  let wrongTries = 0;
  let itemSolved = false;
  let remedialState = null; // { misc, solved: bool }
  let selectedOpt = null;
  let tutorReplies = [];
  let nodeRewardGranted = false;

  const miscMap = new Map((node.misconceptions || []).map((m) => [m.id, m]));

  function renderStep() {
    const step = steps[idx];
    const pct = Math.round(((idx + 1) / steps.length) * 100);
    const orClass = state.progress.lang === "or" ? "lang-or" : "";

    let bodyHtml = "";
    if (step.kind === "phase") {
      bodyHtml = `
        <span class="pill">5E · ${esc(step.label)}</span>
        <h2 style="margin-top:8px" class="${orClass}">${esc(nodeTitle(node))}</h2>
        <p class="small muted">Objective: ${esc(nodeText(node, "objective"))}</p>
        <div class="card" style="background:var(--surface-soft);font-size:18px;line-height:1.7">
          <p style="margin:0" class="${orClass}">${esc(phaseText(node, step.key))}</p>
        </div>
        ${step.key === "explain" ? `<div class="row" style="gap:6px;margin-bottom:10px">${(node.newIdeas || []).map((t) => `<span class="pill ok">Key idea: ${esc(t)}</span>`).join("")}</div>` : ""}
        <div class="row" style="justify-content:space-between">
          <button type="button" id="btnPrev" ${idx === 0 ? "disabled" : ""}>← Back</button>
          <button type="button" class="pri" id="btnNext">Next Step →</button>
        </div>`;
    } else if (step.kind === "item") {
      const it = step.item;
      bodyHtml = `
        <div class="row" style="justify-content:space-between">
          <span class="pill">${esc(step.label)} · Difficulty ${it.difficulty}/3</span>
          <span class="pill">${it.verify.method === "sympy" ? "SymPy-verified check" : "Key-verified check"}</span>
        </div>
        <h2 style="margin-top:10px">${esc(it.prompt)}</h2>
        ${it.type === "mcq"
          ? `<div id="optList">${it.options.map((o) => `
              <button type="button" class="option-btn ${selectedOpt === o.id ? (itemSolved && o.correct ? "correct" : "selected") : ""}" data-oid="${esc(o.id)}" ${itemSolved ? "disabled" : ""}>
                <b>${esc(o.id.toUpperCase())}.</b>&nbsp; ${esc(o.text)}
              </button>`).join("")}</div>`
          : `<label for="numInput">Your answer</label>
             <input id="numInput" type="text" inputmode="decimal" placeholder="Enter numeric answer..." ${itemSolved ? "disabled" : ""}>`}

        <div class="row" style="margin-top:8px">
          ${!itemSolved ? `<button type="button" class="pri" id="btnCheck">Check Answer</button>` : ""}
          ${!itemSolved ? `<button type="button" id="btnHint">${hintsShown === 0 ? "Show Hint 1" : hintsShown === 1 ? "Show Hint 2" : "All hints shown"}</button>` : ""}
          <button type="button" id="btnToggleTutor">✨ Ask Tutor</button>
        </div>

        ${hintsShown > 0 ? `<div class="notice warn" style="margin-top:10px">${it.hints.slice(0, hintsShown).map((h, i) => `<div><b>Hint ${i + 1}:</b> ${esc(h)}</div>`).join("")}</div>` : ""}

        ${itemSolved ? `
          <div class="notice ok" style="margin-top:10px">
            <b>Spot on! <span class="xp-pop">+${wrongTries === 0 && hintsShown === 0 ? 7 : 5} XP</span></b>
            <div>${esc(it.explanation)}</div>
          </div>
          <div class="row" style="margin-top:12px;justify-content:flex-end">
            <button type="button" class="pri" id="btnNext">Continue →</button>
          </div>` : ""}

        ${remedialState ? `
          <div class="notice gentle" style="margin-top:10px">
            <b>Let's pause and make this clear (no penalty!):</b>
            <div>${esc(remedialState.misc.remedial.explanation)}</div>
            <div class="small" style="margin-top:6px"><b>Worked example:</b> ${esc(remedialState.misc.remedial.example)}</div>
            ${!remedialState.solved ? `
              <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
                <div class="small"><b>Quick follow-up check:</b> ${esc(remedialState.misc.remedial.checkItem.prompt)}</div>
                ${remedialState.misc.remedial.checkItem.type === "mcq"
                  ? remedialState.misc.remedial.checkItem.options.map((co) => `<button type="button" class="btn-sm" data-coid="${esc(co.id)}" data-right="${co.correct}">${esc(co.text)}</button>`).join(" ")
                  : `<div class="row" style="margin-top:6px"><input id="remInput" type="text" placeholder="Answer..." style="max-width:140px"><button type="button" class="btn-sm pri" id="btnRemCheck">Check</button></div>`}
                ${node.prerequisites?.length ? `<div class="small" style="margin-top:8px">Still stuck? <a href="#/lesson/${esc(chapterCode)}/${esc(node.prerequisites[0])}">Review prerequisite ${esc(node.prerequisites[0])}</a></div>` : ""}
              </div>` : `<div class="small" style="margin-top:8px;color:var(--teal-ink)"><b>Nice recovery!</b> Now try the main question above again.</div>`}
          </div>` : ""}
      `;
    } else {
      if (!nodeRewardGranted) {
        nodeRewardGranted = true;
        if (!state.progress.completedNodes.includes(node.id)) {
          state.progress.completedNodes.push(node.id);
        }
        if (!state.progress.badges.includes(node.rewards.onComplete.badge)) {
          state.progress.badges.push(node.rewards.onComplete.badge);
        }
        addXp(node.rewards.onComplete.xp, "node_complete", node.id);
        audio.play("nodeComplete");
      }
      const dots = state.progress.reducedMotion ? "" : Array.from({ length: 14 }, (_, i) => {
        const colors = ["#4f46e5", "#0f766e", "#f59e0b", "#6d28d9"];
        return `<span class="confetti-dot" style="left:${6 + i * 6.8}%;top:-6px;background:${colors[i % 4]};animation-delay:${(i % 5) * 0.08}s"></span>`;
      }).join("");
      bodyHtml = `
        <div class="confetti-stage">
          ${dots}
          <div style="font-size:42px" aria-hidden="true">🏅</div>
          <h2 class="xp-pop">Node Complete!</h2>
          <p><b>${esc(nodeTitle(node))}</b></p>
          <p class="row" style="justify-content:center">
            <span class="pill xp">+${node.rewards.onComplete.xp} XP</span>
            <span class="pill ok">Badge: ${esc(node.rewards.onComplete.badge)}</span>
          </p>
          <div class="row" style="justify-content:center;margin-top:14px">
            <a class="btn btn-pri" href="#/path">Back to Path →</a>
            <a class="btn" href="#/practice">Practice More</a>
          </div>
        </div>`;
    }

    const tutorDrawer = state.tutorOpen ? `
      <aside class="card" aria-label="Cloud AI Tutor" style="border-color:var(--primary)">
        <div class="row" style="justify-content:space-between">
          <h3 style="margin:0">Cloud AI Tutor (Layer 2)</h3>
          <button type="button" class="btn-sm" id="btnCloseTutor">Close</button>
        </div>
        <div class="notice warn small" style="margin:8px 0">AI Tutor (Mock Preview). Grounded only in ${esc(node.id)}. Do not share phone numbers, passwords, or addresses.</div>
        <div class="stack" style="max-height:220px;overflow:auto;margin-bottom:8px" id="tutorLog">
          ${tutorReplies.length ? tutorReplies.map((m) => `
            <div class="notice ${m.role === "user" ? "" : "ok"}" style="padding:8px 10px">
              <b>${m.role === "user" ? "You" : "Tutor"}:</b> ${esc(m.text)}
              ${m.extra ? `<div class="small" style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border)"><b>Checked Extra (${esc(m.extra.verifiedBy)}):</b> ${esc(m.extra.prompt)} <em>(Answer: ${esc(m.extra.answer)})</em></div>` : ""}
            </div>`).join("") : `<p class="small muted" style="margin:0">Ask for a simpler explanation, an example, or a SymPy-checked extra question.</p>`}
        </div>
        <div class="row" style="gap:6px">
          <input id="tutorInp" type="text" class="grow" placeholder="e.g. Give me an extra question" aria-label="Ask the AI tutor">
          <button type="button" class="pri" id="btnTutorSend">Ask</button>
        </div>
      </aside>` : "";

    $("#main").innerHTML = `
      ${odiaBannerHtml()}
      <div class="row" style="justify-content:space-between;margin-bottom:8px">
        <a class="btn btn-sm" href="#/path">← Path</a>
        <span class="small muted">${esc(node.id)} · Step ${idx + 1} of ${steps.length}</span>
      </div>
      <div class="step-progress-bar" aria-label="Lesson progress"><div class="step-progress-fill" style="width:${pct}%"></div></div>
      <section class="card">${bodyHtml}</section>
      ${tutorDrawer}
    `;

    // Bind navigation
    if ($("#btnPrev")) $("#btnPrev").onclick = () => { audio.play("tap"); idx -= 1; renderStep(); };
    if ($("#btnNext")) $("#btnNext").onclick = () => {
      audio.play("tap");
      idx += 1;
      hintsShown = 0; wrongTries = 0; itemSolved = false; remedialState = null; selectedOpt = null;
      renderStep();
    };

    // Bind MCQ selections
    $("#main").querySelectorAll("[data-oid]").forEach((btn) => {
      btn.onclick = () => { selectedOpt = btn.dataset.oid; audio.play("tap"); renderStep(); };
    });

    if ($("#btnHint")) $("#btnHint").onclick = () => {
      if (hintsShown < step.item.hints.length) {
        hintsShown += 1;
        audio.play("hint");
        renderStep();
      }
    };

    if ($("#btnCheck")) $("#btnCheck").onclick = () => {
      const it = step.item;
      let isRight = false;
      let miscId = null;
      if (it.type === "mcq") {
        if (!selectedOpt) return showCaption("Pick an option first.");
        const opt = it.options.find((o) => o.id === selectedOpt);
        isRight = Boolean(opt?.correct);
        miscId = opt?.misconception || null;
      } else {
        const val = ($("#numInput")?.value || "").trim();
        if (!val) return showCaption("Type your answer first.");
        isRight = val === String(it.answer).trim() || Number(val) === Number(it.answer);
      }
      if (isRight) {
        itemSolved = true;
        remedialState = null;
        state.sessionCombo += 1;
        state.progress.bestCombo = Math.max(state.progress.bestCombo, state.sessionCombo);
        const xpGain = wrongTries === 0 && hintsShown === 0 ? 7 : 5;
        addXp(xpGain, "item_correct", node.id);
        audio.play("correct");
      } else {
        wrongTries += 1;
        state.sessionCombo = 0;
        audio.play("tryAgain");
        if (miscId && !state.progress.misconceptionsHit.includes(miscId)) {
          state.progress.misconceptionsHit.push(miscId);
          saveProgressState(state.progress);
        }
        ApiClient.recordEvent({ type: "item_miss", nodeId: node.id, itemId: it.id, misconception: miscId });
        const misc = miscMap.get(miscId || "") || node.misconceptions[0];
        if (misc) remedialState = { misc, solved: false };
        if (hintsShown === 0) hintsShown = 1;
      }
      renderStep();
    };

    // Remedial follow-up checks
    $("#main").querySelectorAll("[data-coid]").forEach((b) => {
      b.onclick = () => {
        if (b.dataset.right === "true") {
          remedialState.solved = true;
          audio.play("correct");
          addXp(2, "remedial_recovery", node.id);
        } else {
          audio.play("tryAgain");
          showCaption("Read the worked example right above and try again.");
        }
        renderStep();
      };
    });
    if ($("#btnRemCheck")) $("#btnRemCheck").onclick = () => {
      const val = ($("#remInput")?.value || "").trim();
      const exp = String(remedialState.misc.remedial.checkItem.answer).trim();
      if (val === exp || Number(val) === Number(exp)) {
        remedialState.solved = true;
        audio.play("correct");
        addXp(2, "remedial_recovery", node.id);
      } else {
        audio.play("tryAgain");
        showCaption(`Try again — hint: ${remedialState.misc.remedial.checkItem.hints[0]}`);
      }
      renderStep();
    };

    // Tutor drawer controls
    if ($("#btnToggleTutor")) $("#btnToggleTutor").onclick = () => { state.tutorOpen = !state.tutorOpen; renderStep(); };
    if ($("#btnCloseTutor")) $("#btnCloseTutor").onclick = () => { state.tutorOpen = false; renderStep(); };
    if ($("#btnTutorSend")) {
      const send = async () => {
        const msg = ($("#tutorInp")?.value || "").trim();
        if (!msg) return;
        tutorReplies.push({ role: "user", text: msg });
        const res = await ApiClient.askCloudTutor(msg, node.id);
        tutorReplies.push({ role: "tutor", text: res.reply, extra: res.extraQuestion });
        renderStep();
      };
      $("#btnTutorSend").onclick = send;
      $("#tutorInp").onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); send(); } };
    }
  }

  renderStep();
}

// ---------- VIEW 3: ADAPTIVE PRACTICE (#/practice) ----------
async function viewPractice() {
  const { data: cat } = await ApiClient.getCatalog();
  const { data: bank, fromCache } = await ApiClient.getQuestionBank();
  let filterSub = "all";
  let answeredMap = {};

  function draw() {
    const pool = bank.items
      .filter((q) => filterSub === "all" || q.subject === filterSub)
      .sort((a, b) => {
        const am = state.progress.misconceptionsHit.includes(a.misconception) ? 0 : 1;
        const bm = state.progress.misconceptionsHit.includes(b.misconception) ? 0 : 1;
        return am - bm || a.difficulty - b.difficulty;
      });

    $("#main").innerHTML = `
      ${odiaBannerHtml()}
      <section class="card hero">
        <h1>Adaptive Practice Bank</h1>
        <p class="small muted" style="margin:0">Pre-built verified questions (no live Relay calls). Prioritises misconceptions you encountered.${fromCache ? " · <b>Offline bank loaded</b>" : ""}</p>
        <div class="row" style="margin-top:10px">
          <button type="button" class="${filterSub === "all" ? "pri" : ""} btn-sm" data-ps="all">All Subjects</button>
          ${cat.subjects.map((s) => `<button type="button" class="${filterSub === s.id ? "pri" : ""} btn-sm" data-ps="${esc(s.id)}">${esc(s.name)}</button>`).join("")}
        </div>
      </section>
      ${pool.map((q) => {
        const st = answeredMap[q.id];
        return `
          <article class="card">
            <div class="row" style="justify-content:space-between;margin-bottom:6px">
              <span class="pill">${esc(q.subject)} · ${esc(q.cbseType)} · ${q.marks}m · Diff ${q.difficulty}</span>
              <span class="pill ${q.source.kind === "original" ? "warn" : "ok"}">${esc(q.source.label)}</span>
            </div>
            <h3 style="margin-bottom:8px">${esc(q.prompt)}</h3>
            <div class="stack" style="gap:6px">
              ${q.options.map((opt, idx) => `
                <button type="button" class="option-btn ${st ? (idx === q.correctIndex ? "correct" : idx === st.choice ? "try-again" : "") : ""}" data-pq="${esc(q.id)}" data-pi="${idx}" ${st ? "disabled" : ""}>
                  ${esc(opt)}
                </button>`).join("")}
            </div>
            ${st ? `<div class="notice ${st.right ? "ok" : "warn"}" style="margin-top:8px"><b>${st.right ? "Correct (+5 XP)!" : "Good attempt — review:"}</b> ${esc(q.explanation)}</div>` : `<div class="small muted" style="margin-top:6px">Hint: ${esc(q.hints[0])}</div>`}
          </article>`;
      }).join("")}`;

    $("#main").querySelectorAll("[data-ps]").forEach((b) => { b.onclick = () => { filterSub = b.dataset.ps; draw(); }; });
    $("#main").querySelectorAll("[data-pq]").forEach((b) => {
      b.onclick = () => {
        const q = bank.items.find((x) => x.id === b.dataset.pq);
        const choice = Number(b.dataset.pi);
        const right = choice === q.correctIndex;
        answeredMap[q.id] = { choice, right };
        if (right) { addXp(5, "practice_correct", q.nodeId); audio.play("correct"); }
        else { audio.play("tryAgain"); }
        draw();
      };
    });
  }
  draw();
}

// ---------- VIEW 4: PROGRESS & BADGES (#/badges) ----------
function viewBadges() {
  const lvl = computeLevel(state.progress.xp);
  $("#main").innerHTML = `
    <section class="card hero">
      <h1>Your Progress &amp; Badges</h1>
      <p class="muted small">Effort, recovery, and completion — no loss-of-lives or countdown guilt.</p>
      <div class="row">
        <span class="pill xp">Level ${lvl.level}</span>
        <span class="pill ok">${state.progress.xp} Total XP</span>
        <span class="pill">Best Combo: ${state.progress.bestCombo}×</span>
        <span class="pill">Nodes Completed: ${state.progress.completedNodes.length}</span>
      </div>
    </section>
    <section class="card">
      <h2>Unlocked Badges</h2>
      <div class="row">
        ${state.progress.badges.length
          ? state.progress.badges.map((b) => `<span class="pill ok" style="font-size:14px;padding:8px 14px">🏅 ${esc(b)}</span>`).join("")
          : `<p class="muted">Complete your first 5E node on the Path to earn your first badge!</p>`}
      </div>
    </section>`;
}

// ---------- TEACHER SCREENS (UI only on fixtures; backend owned by Codex) ----------
async function viewTeacherDashboard() {
  const { data: td } = await ApiClient.getTeacherData();
  $("#main").innerHTML = `
    <section class="card hero">
      <h1>Teacher Briefing Dashboard</h1>
      <p class="small muted" style="margin:0">Named per-student view for live online classes (demo fixtures). Student names stay local and are NEVER sent to Relay.</p>
    </section>
    <div class="card scroll-x">
      <table>
        <thead><tr><th>Student (Alias)</th><th>Nodes</th><th>Mastery</th><th>Hints / Time</th><th>Misconceptions</th><th>Tutor Summary</th><th>Action</th></tr></thead>
        <tbody>
          ${td.students.map((s) => `
            <tr>
              <td><b>${esc(s.name)}</b><div class="small muted">${esc(s.alias)}</div>${s.needsTeacher ? '<span class="pill gentle-err">Needs you</span>' : '<span class="pill ok">On track</span>'}</td>
              <td>${s.completedNodes} / ${s.totalNodes}</td>
              <td><b>${s.masteryPct}%</b>${s.stuckNode ? `<div class="small muted">Stuck: ${esc(s.stuckNode)}</div>` : ""}</td>
              <td>${s.hintsUsed} hints · ${s.minutesSpent}m</td>
              <td>${s.misconceptionsHit.map((m) => `<span class="pill warn">${esc(m)}</span>`).join(" ")}</td>
              <td class="small">${esc(s.tutorSummary)}</td>
              <td><button type="button" class="btn-sm pri" data-remedial="${esc(s.stuckNode || "MATH-10-CH04-N02")}" data-misc="${esc(s.misconceptionsHit[0] || "M2")}">Draft Remedial Job</button></td>
            </tr>`).join("")}
        </tbody>
      </table>
    </div>
    <div id="jobPayloadPreview"></div>
  `;
  $("#main").querySelectorAll("[data-remedial]").forEach((btn) => {
    btn.onclick = () => {
      const payload = {
        chapter: "MATH-10-CH04",
        nodeId: btn.dataset.remedial,
        misconceptionId: btn.dataset.misc,
        affectedStudentsCount: td.students.filter((s) => s.misconceptionsHit.includes(btn.dataset.misc)).length,
        containsStudentNames: false,
      };
      $("#jobPayloadPreview").innerHTML = `<div class="notice ok"><b>De-identified content-only Relay job payload prepared (zero student names or answers):</b><pre style="margin:6px 0 0;overflow:auto">${esc(JSON.stringify(payload, null, 2))}</pre></div>`;
      showCaption("Content-only remedial draft prepared (names stripped).");
    };
  });
}

async function viewTeacherStudio() {
  const { data: td } = await ApiClient.getTeacherData();
  const { data: ch } = await ApiClient.getChapter("MATH-10-CH04");
  const sampleNode = ch.nodes[1];
  const messages = [...td.studioSeedChat];

  function draw() {
    $("#main").innerHTML = `
      <div class="grid-2">
        <section class="card">
          <h1>Teacher Studio Chat</h1>
          <p class="small muted">Talk naturally to draft node edits or extra questions (fixture preview; backend wired by Codex).</p>
          <div class="stack" style="max-height:280px;overflow:auto;margin-bottom:10px">
            ${messages.map((m) => `<div class="notice ${m.role === "user" ? "" : "ok"}"><b>${m.role === "user" ? "Teacher" : "Studio AI"}:</b> ${esc(m.text)}</div>`).join("")}
          </div>
          <div class="row" style="gap:6px">
            <input id="studioInp" class="grow" placeholder="e.g. Add a hint about moving constants to LHS">
            <button type="button" class="pri" id="btnStudioSend">Send</button>
          </div>
        </section>
        <section class="card">
          <h2>See it as the student sees it</h2>
          <span class="pill ok">Live Preview · ${esc(sampleNode.id)}</span>
          <h3 style="margin-top:8px">${esc(sampleNode.title)}</h3>
          <p class="small muted">${esc(sampleNode.objective)}</p>
          <div class="notice" style="margin-bottom:8px"><b>Engage:</b> ${esc(sampleNode.phases.engage)}</div>
          <div class="notice" style="margin-bottom:8px"><b>Explain:</b> ${esc(sampleNode.phases.explain)}</div>
          <div class="small muted"><b>Check 1:</b> ${esc(sampleNode.items[0].prompt)}</div>
        </section>
      </div>`;
    $("#btnStudioSend").onclick = () => {
      const val = ($("#studioInp").value || "").trim();
      if (!val) return;
      messages.push({ role: "user", text: val });
      messages.push({ role: "assistant", text: `Drafted update note for ${sampleNode.id}: "${val}". Ready for independent verifier and your review in Review Inbox.` });
      draw();
    };
  }
  draw();
}

async function viewTeacherInbox() {
  const { data: td } = await ApiClient.getTeacherData();
  const checkedOdia = new Set();
  const approved = new Set();

  function draw() {
    $("#main").innerHTML = `
      <section class="card hero">
        <h1>Review Inbox &amp; Approval Gate</h1>
        <p class="small muted" style="margin:0">Every node shows writer, independent verifier, source hash, and checks. Unreviewed Odia stays blocked until a human confirms review.</p>
      </section>
      ${td.inbox.map((item) => {
        const isApproved = approved.has(item.id);
        const odiaOk = !item.needsHumanOdiaReview || checkedOdia.has(item.id);
        return `
          <article class="card">
            <div class="row" style="justify-content:space-between">
              <div>
                <h3>${esc(item.title)}</h3>
                <div class="small muted">${esc(item.chapterCode)} · ${esc(item.nodeId)} · lang: ${esc(item.language)}</div>
              </div>
              <span class="pill ${isApproved ? "ok" : item.needsHumanOdiaReview ? "warn" : ""}">${isApproved ? "Approved (Demo)" : esc(item.status)}</span>
            </div>
            <div class="small" style="margin:8px 0">
              <b>Source:</b> ${esc(item.provenance.source)}<br>
              <b>Writer / Verifier:</b> ${esc(item.provenance.writerModel)} / ${esc(item.provenance.verifierModel)} (${esc(item.provenance.family)})<br>
              <b>Checks:</b> ${esc(item.provenance.checksPassed.join(", "))}
            </div>
            ${item.needsHumanOdiaReview ? `<label class="row" style="color:var(--amber-ink);margin:8px 0"><input type="checkbox" style="width:auto;min-height:auto" data-odia-ok="${esc(item.id)}" ${checkedOdia.has(item.id) ? "checked" : ""}> I have completed human Odia review for this node.</label>` : ""}
            <button type="button" class="pri btn-sm" data-approve="${esc(item.id)}" ${!odiaOk || isApproved ? "disabled" : ""}>${isApproved ? "Scheduled (Demo)" : "Approve & Schedule"}</button>
          </article>`;
      }).join("")}`;

    $("#main").querySelectorAll("[data-odia-ok]").forEach((cb) => {
      cb.onchange = () => { cb.checked ? checkedOdia.add(cb.dataset.odiaOk) : checkedOdia.delete(cb.dataset.odiaOk); draw(); };
    });
    $("#main").querySelectorAll("[data-approve]").forEach((btn) => {
      btn.onclick = () => { approved.add(btn.dataset.approve); showCaption("Approval recorded in preview (nothing pushed to production)."); draw(); };
    });
  }
  draw();
}

// ---------- ROUTER & BOOT ----------
async function renderRoute() {
  renderNav();
  applyDisplayPrefs();
  const h = location.hash || (state.role === "teacher" ? "#/teacher/dashboard" : "#/path");
  state.route = h;
  try {
    if (h.startsWith("#/teacher/dashboard")) return await viewTeacherDashboard();
    if (h.startsWith("#/teacher/studio")) return await viewTeacherStudio();
    if (h.startsWith("#/teacher/inbox")) return await viewTeacherInbox();
    if (h.startsWith("#/lesson/")) {
      const [, , code, nodeId] = h.split("/");
      return await viewLesson(decodeURIComponent(code), decodeURIComponent(nodeId));
    }
    if (h.startsWith("#/practice")) return await viewPractice();
    if (h.startsWith("#/badges")) return viewBadges();
    return await viewPath();
  } catch (err) {
    $("#main").innerHTML = `<div class="notice gentle"><b>Could not open view:</b> ${esc(err.message)}</div>`;
  }
}

function bindGlobalControls() {
  $("#btnSfx").onclick = () => { audio.toggleSfx(); applyDisplayPrefs(); };
  $("#btnMusic").onclick = () => { audio.toggleMusic(); applyDisplayPrefs(); };
  $("#btnAudioSettings").onclick = () => {
    const p = $("#audioPanel");
    p.hidden = !p.hidden;
    $("#btnAudioSettings").setAttribute("aria-expanded", String(!p.hidden));
  };
  $("#rngSfxVol").oninput = (e) => audio.setSfxVolume(e.target.value);
  $("#rngMusicVol").oninput = (e) => audio.setMusicVolume(e.target.value);
  $("#btnTheme").onclick = () => {
    state.progress.theme = state.progress.theme === "dark" ? "light" : "dark";
    saveProgressState(state.progress);
    applyDisplayPrefs();
  };
  $("#btnMotion").onclick = () => {
    state.progress.reducedMotion = !state.progress.reducedMotion;
    saveProgressState(state.progress);
    applyDisplayPrefs();
  };
  $("#btnLang").onclick = () => {
    state.progress.lang = state.progress.lang === "or" ? "en" : "or";
    saveProgressState(state.progress);
    applyDisplayPrefs();
    renderRoute();
  };
  $("#btnRole").onclick = () => {
    state.role = state.role === "teacher" ? "student" : "teacher";
    location.hash = state.role === "teacher" ? "#/teacher/dashboard" : "#/path";
    renderRoute();
  };
  window.addEventListener("hashchange", renderRoute);
  window.addEventListener("online", () => {
    ApiClient.syncPendingEvents().then((r) => {
      if (r.synced > 0) showCaption(`Synced ${r.synced} offline progress event(s).`);
      applyDisplayPrefs();
    });
  });
  window.addEventListener("offline", applyDisplayPrefs);
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
bindGlobalControls();
applyDisplayPrefs();
renderRoute();
