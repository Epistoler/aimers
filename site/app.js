/**
 * AIMERS Unified Student Experience Controller (v2)
 *
 * Shared flow across all 4 subjects:
 *   Welcome -> Study (subjects & chapters) -> Winding Chapter Path -> Full-screen Activity Player
 * Uses:
 *   - components.js (shared renderer registry)
 *   - activity-help.mjs (shared adaptive support state machine)
 *   - supabase-client.js (authenticated RPCs + scoped offline outbox)
 *   - audio.js (default ON after first tap; fades music OUT during lessons & practice)
 */

import { nextActivityHelp } from "./activity-help.mjs";
import { audio } from "./audio.js";
import { mountVisual } from "./components.js";
import {
  getOutbox,
  getStepHelpState,
  loadStepInput,
  saveStepHelpState,
  saveStepInput,
} from "./offline.js";
import { createAimersClient } from "./supabase-client.js";

const el = (tag, cls = "", text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

const dom = {
  main: document.getElementById("main-stage"),
  progress: document.getElementById("progress"),
  banner: document.getElementById("status-banner"),
  statusText: document.getElementById("status-text"),
  outboxText: document.getElementById("outbox-text"),
  brandBtn: document.getElementById("brand-btn"),
  accountBtn: document.getElementById("account-btn"),
  navPills: [...document.querySelectorAll("[data-nav]")],
  barBack: document.getElementById("bar-back"),
  barCounter: document.getElementById("bar-counter"),
  barNext: document.getElementById("bar-next"),
  tutorBtn: document.getElementById("tutor-btn"),
  sfxBtn: document.getElementById("sfx-btn"),
  musicBtn: document.getElementById("music-btn"),
  caption: document.getElementById("audio-caption"),
  supportModal: document.getElementById("support-modal"),
  supportTitle: document.getElementById("support-title"),
  supportBody: document.getElementById("support-body"),
  supportClose: document.getElementById("support-close"),
  supportDone: document.getElementById("support-done"),
  tutorModal: document.getElementById("tutor-modal"),
  tutorClose: document.getElementById("tutor-close"),
  tutorThread: document.getElementById("tutor-thread"),
  tutorForm: document.getElementById("tutor-form"),
  tutorInput: document.getElementById("tutor-input"),
  accountModal: document.getElementById("account-modal"),
  accountClose: document.getElementById("account-close"),
  accountBody: document.getElementById("account-body"),
  ambient: document.getElementById("ambient"),
};

let client = createAimersClient(window.__AIMERS_SESSION || {});

const state = {
  view: "welcome", // welcome | study | path | player | practice | progress
  catalog: null,
  catalogSource: "fixture",
  activeSubjectId: "mathematics",
  activeChapterCode: null,
  activeLesson: null, // full learner projection { version, chapter: { code, title, subject, nodes } }
  completedSteps: [], // [{ nodeId, stepId }]
  activeNodeId: null,
  slideIndex: 0,
  stepStartedAt: Date.now(),
  activeRenderer: null,
  currentHelpState: null,
  currentEffect: null,
  lastFeedback: null,
  captionTimer: null,
  lastFocusedBeforeSupport: null,
};

// Expose safe diagnostics for automated verification (no secrets or answers)
window.__AIMERS_DEBUG = () => ({
  view: state.view,
  userId: client.userId,
  isAuthenticated: client.isAuthenticated,
  activeSubjectId: state.activeSubjectId,
  activeChapterCode: state.activeChapterCode,
  activeNodeId: state.activeNodeId,
  slideIndex: state.slideIndex,
  outboxCount: client.getOutboxCount(),
  completedCount: state.completedSteps.length,
  audio: audio.lastState,
});

// Safe fixture-preview account switcher (no impact on real Supabase sessions)
window.__AIMERS_SWITCH_ACCOUNT = async (userId) => {
  if (client.isAuthenticated) return false;
  window.__AIMERS_TEST_ACCOUNT = String(userId || "fixture-guest");
  client = createAimersClient({});
  state.activeChapterCode = null;
  state.activeLesson = null;
  state.completedSteps = [];
  state.activeNodeId = null;
  await loadCatalog();
  render();
  return true;
};

function isStepDone(nodeId, stepId) {
  return state.completedSteps.some((s) => s.nodeId === nodeId && s.stepId === stepId);
}

function getNodeById(nodeId) {
  return state.activeLesson?.chapter?.nodes?.find((n) => n.id === nodeId) || null;
}

function isNodeComplete(node) {
  return node.slides.length > 0 && node.slides.every((s) => isStepDone(node.id, s.id));
}

function isNodeUnlocked(node) {
  const prereqs = node.prerequisites || [];
  return prereqs.every((pid) => {
    const p = getNodeById(pid);
    return p ? isNodeComplete(p) : true;
  });
}

function getFirstUnfinishedSlideIndex(node) {
  const idx = node.slides.findIndex((s) => !isStepDone(node.id, s.id));
  return idx === -1 ? 0 : idx;
}

function updateStatusChrome() {
  const outCount = client.getOutboxCount();
  const modeLabel = client.isAuthenticated
    ? `Signed in${client.isTeacher ? " (Teacher)" : ""}`
    : `Fixture Preview · ${client.userId}`;
  dom.accountBtn.textContent = client.isAuthenticated ? "Account" : "Preview";
  dom.banner.hidden = false;
  dom.banner.classList.toggle("is-online-auth", client.isAuthenticated && navigator.onLine);
  dom.statusText.textContent = `${modeLabel} · ${navigator.onLine ? "Online" : "Offline"}`;
  dom.outboxText.textContent = outCount > 0 ? `${outCount} saved event(s) queued` : "Synced / up to date";

  for (const pill of dom.navPills) {
    const match =
      pill.dataset.nav === state.view ||
      (pill.dataset.nav === "study" && (state.view === "path" || state.view === "player"));
    pill.classList.toggle("is-active", match);
  }
}

function showAudioCaption(text) {
  if (!text) return;
  dom.caption.textContent = text;
  dom.caption.hidden = false;
  clearTimeout(state.captionTimer);
  state.captionTimer = setTimeout(() => {
    dom.caption.hidden = true;
  }, 1600);
}

function syncAudioButtons(aState = audio.lastState) {
  dom.sfxBtn.setAttribute("aria-pressed", String(aState.sfxOn));
  dom.sfxBtn.textContent = aState.sfxOn ? "SFX On" : "SFX Off";
  dom.musicBtn.setAttribute("aria-pressed", String(aState.musicOn));
  const musicLabel = !aState.musicOn
    ? "Music Off"
    : aState.mode === "lesson" || aState.mode === "practice"
    ? "Music ↓"
    : "Music On";
  dom.musicBtn.textContent = musicLabel;
  dom.musicBtn.setAttribute(
    "aria-label",
    !aState.musicOn
      ? "Music off"
      : aState.mode === "lesson" || aState.mode === "practice"
      ? "Music faded out during lesson"
      : "Music on"
  );
}

audio.onChange(syncAudioButtons);

// Unlock audio cleanly on first real gesture anywhere
function unlockOnce() {
  audio.unlock();
  syncAudioButtons();
  window.removeEventListener("pointerdown", unlockOnce);
  window.removeEventListener("keydown", unlockOnce);
}
window.addEventListener("pointerdown", unlockOnce, { passive: true });
window.addEventListener("keydown", unlockOnce, { passive: true });

async function loadCatalog() {
  try {
    const { data, source } = await client.getCatalog();
    state.catalog = data;
    state.catalogSource = source;
    if (
      data?.subjects?.length &&
      !data.subjects.some((s) => s.id === state.activeSubjectId)
    ) {
      state.activeSubjectId = data.subjects[0].id;
    }
  } catch (err) {
    state.catalog = { subjects: [] };
    state.catalogSource = "error";
    console.warn("Catalog load failed:", err);
  }
}

async function openChapter(chapterCode) {
  try {
    const res = await client.getVisualLesson(chapterCode);
    if (!res || !res.lesson) return;
    state.activeChapterCode = chapterCode;
    state.activeLesson = res.lesson;
    state.completedSteps = [...(res.completedSteps || [])];
    state.view = "path";
    state.activeNodeId = null;
    audio.play("tap", "Opened chapter path");
    render();
  } catch (err) {
    console.warn("Failed to open chapter:", err);
  }
}

function openNode(nodeId) {
  const node = getNodeById(nodeId);
  if (!node) return;
  state.activeNodeId = node.id;
  state.slideIndex = getFirstUnfinishedSlideIndex(node);
  state.stepStartedAt = Date.now();
  state.lastFeedback = null;
  state.view = "player";
  audio.play("tap", `Opened ${node.title}`);
  render();
}

function updateBottomBar() {
  if (state.view === "player" && state.activeNodeId) {
    const node = getNodeById(state.activeNodeId);
    const total = node ? node.slides.length : 0;
    dom.barBack.disabled = false;
    dom.barBack.textContent = state.slideIndex > 0 ? "Prev step" : "Path";
    dom.barCounter.textContent = `${state.slideIndex + 1} / ${total}`;
    const slide = node?.slides?.[state.slideIndex];
    const done = slide ? isStepDone(node.id, slide.id) : false;
    dom.barNext.disabled = state.slideIndex >= total - 1 && !done;
    dom.barNext.textContent =
      state.slideIndex >= total - 1 ? "Finish" : done ? "Next" : "Skip";
    dom.progress.style.width = total > 0 ? `${Math.round(((state.slideIndex + 1) / total) * 100)}%` : "0%";
    return;
  }

  dom.barBack.disabled = state.view === "welcome" || state.view === "study";
  dom.barBack.textContent = state.view === "path" ? "Study" : "Back";
  dom.barCounter.textContent = state.view.toUpperCase();
  dom.barNext.disabled = true;
  dom.barNext.textContent = "Next";
  dom.progress.style.width = state.view === "path" ? "20%" : "0%";
}

function renderWelcome() {
  dom.main.classList.remove("is-player");
  audio.setMode("study");

  const card = el("section", "welcome-card");
  card.append(
    el("p", "eyebrow", "Class 10 · Guided learning"),
    el("h1", "hero-title", "One small step at a time."),
    el(
      "p",
      "lead",
      "Explore Mathematics, Science, Social Science, and English in one calm, interactive flow. Manipulate first, get gentle hints if stuck, and pick up right where you left off."
    )
  );
  const actions = el("div", "welcome-actions");
  const startBtn = el("button", "btn-primary", "Open Study");
  startBtn.type = "button";
  startBtn.onclick = () => {
    audio.unlock();
    audio.play("tap", "Opening Study");
    state.view = "study";
    render();
  };
  const quickMath = el("button", "btn-secondary", "Jump to Quadratic Equations");
  quickMath.type = "button";
  quickMath.onclick = () => {
    audio.unlock();
    openChapter("MATH-10-CH04");
  };
  actions.append(startBtn, quickMath);
  card.append(actions);

  const hint = el(
    "p",
    "lead",
    "Audio defaults on after your first tap and fades music out gently while you work on a lesson or practice task."
  );
  hint.style.marginTop = "20px";
  hint.style.fontSize = "0.86rem";
  card.append(hint);
  dom.main.append(card);
}

function renderStudy() {
  dom.main.classList.remove("is-player");
  audio.setMode("study");

  dom.main.append(
    el("p", "eyebrow", "Study"),
    el("h1", "", "Choose a subject"),
    el("p", "lead", "Every subject uses the same path and single-task player.")
  );

  const subjects = state.catalog?.subjects || [];
  const tabs = el("div", "subject-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Subjects");
  for (const sub of subjects) {
    const btn = el(
      "button",
      `subject-tab${sub.id === state.activeSubjectId ? " is-active" : ""}`,
      sub.name
    );
    btn.type = "button";
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(sub.id === state.activeSubjectId));
    btn.onclick = () => {
      audio.play("tap", `Switched to ${sub.name}`);
      state.activeSubjectId = sub.id;
      render();
    };
    tabs.append(btn);
  }
  dom.main.append(tabs);

  const active = subjects.find((s) => s.id === state.activeSubjectId) || subjects[0];
  const grid = el("div", "chapter-grid");
  for (const ch of active?.chapters || []) {
    const card = el("article", `chapter-card${ch.available ? "" : " is-unavailable"}`);
    const meta = el("div", "chapter-meta");
    meta.append(el("span", "", `Chapter ${ch.number}`));
    if (!ch.available) {
      meta.append(el("span", "badge is-amber", "Not released"));
    } else if (ch.nodeCount > 0 && ch.completedNodeCount >= ch.nodeCount) {
      meta.append(el("span", "badge is-good", "Complete"));
    } else {
      meta.append(el("span", "badge is-teal", "Available"));
    }
    card.append(meta, el("h2", "", ch.title));

    if (ch.available) {
      card.append(
        el(
          "p",
          "",
          `${ch.completedNodeCount || 0} of ${ch.nodeCount || 0} path steps finished${ch.sourceNote ? ` · ${ch.sourceNote}` : ""}`
        )
      );
      const foot = el("div", "card-foot");
      const openBtn = el(
        "button",
        "btn-primary",
        ch.completedNodeCount > 0 ? "Resume path" : "Open path"
      );
      openBtn.type = "button";
      openBtn.onclick = () => openChapter(ch.chapterCode);
      foot.append(openBtn);
      card.append(foot);
    } else {
      card.append(
        el(
          "p",
          "",
          ch.unavailableReason || "Interactive visual version is not released yet."
        )
      );
      if (ch.legacyPath) {
        const foot = el("div", "card-foot");
        const legacyLink = el("a", "btn-secondary", "Open existing HTML reader");
        legacyLink.href = ch.legacyPath;
        foot.append(legacyLink);
        card.append(foot);
      }
    }
    grid.append(card);
  }
  dom.main.append(grid);
}

function renderPath() {
  dom.main.classList.remove("is-player");
  audio.setMode("study");

  const ch = state.activeLesson?.chapter;
  if (!ch) {
    state.view = "study";
    render();
    return;
  }

  const back = el("button", "back-link", "← Back to Study");
  back.type = "button";
  back.onclick = () => {
    state.view = "study";
    render();
  };
  dom.main.append(
    back,
    el("p", "eyebrow", `${ch.subject} · ${ch.code} v${state.activeLesson.version}`),
    el("h1", "", ch.title),
    el("p", "lead", "Follow the winding path. Finished steps stay open for review, and reloading resumes right where you stopped.")
  );

  const wrap = el("div", "path-wrap");
  wrap.setAttribute("role", "list");
  const nodes = ch.nodes || [];
  let nextFocusNode = null;

  nodes.forEach((node, idx) => {
    const complete = isNodeComplete(node);
    const unlocked = isNodeUnlocked(node);
    if (!complete && unlocked && !nextFocusNode) nextFocusNode = node;

    const btn = el(
      "button",
      `path-node${complete ? " is-complete" : unlocked ? " is-available" : " is-locked"}`
    );
    btn.type = "button";
    btn.setAttribute("role", "listitem");
    btn.disabled = !unlocked;

    const orb = el("span", "node-orb", complete ? "✓" : unlocked ? String(idx + 1) : "🔒");
    const body = el("span", "node-body");
    body.append(
      el("span", "node-title", node.title),
      el(
        "span",
        "node-sub",
        `${node.estimatedMinutes || 3} min · ${
          complete ? "Complete" : unlocked ? "Ready" : "Finish previous step first"
        }`
      )
    );
    const statusBadge = el(
      "span",
      `badge${complete ? " is-good" : unlocked ? " is-amber" : ""}`,
      complete ? "Done" : unlocked ? "Start" : "Locked"
    );
    btn.append(orb, body, statusBadge);
    btn.onclick = () => openNode(node.id);
    wrap.append(btn);
  });

  if (nextFocusNode) {
    const resumeRow = el("div", "welcome-actions");
    const cta = el("button", "btn-primary", `Continue: ${nextFocusNode.title}`);
    cta.type = "button";
    cta.onclick = () => openNode(nextFocusNode.id);
    resumeRow.append(cta);
    dom.main.append(resumeRow);
  } else if (nodes.length > 0 && nodes.every(isNodeComplete)) {
    const doneBox = el("div", "feedback-box is-met", "Chapter path complete! Tap any node to review or replay.");
    dom.main.append(doneBox);
  }

  dom.main.append(wrap);
}

function renderPlayer() {
  dom.main.classList.add("is-player");
  audio.setMode("lesson");

  const node = getNodeById(state.activeNodeId);
  if (!node) {
    state.view = "path";
    render();
    return;
  }
  const slide = node.slides[state.slideIndex];
  if (!slide) {
    state.view = "path";
    render();
    return;
  }

  const chapterCode = state.activeLesson.chapter.code;
  const version = state.activeLesson.version;
  const savedHelp = getStepHelpState(client.userId, chapterCode, node.id, slide.id);
  const alreadyDone = isStepDone(node.id, slide.id);
  state.currentHelpState = savedHelp || {
    misses: 0,
    hintsUsed: 0,
    activityOffered: false,
    completed: alreadyDone,
  };

  const card = el("section", "player-card");
  const head = el("div", "player-head");
  const phase = el("span", "eyebrow", `${slide.phase || "task"} · step ${state.slideIndex + 1} of ${node.slides.length}`);
  phase.style.margin = "0";
  const exitBtn = el("button", "bar-btn", "Path");
  exitBtn.type = "button";
  exitBtn.onclick = () => {
    state.view = "path";
    render();
  };
  head.append(phase, exitBtn);

  card.append(
    head,
    el("h1", "", slide.heading),
    el("p", "player-instruction", slide.instruction || "")
  );

  // Mount interactive component (restores saved per-account input!)
  const mountTarget = el("div", "player-visual-host");
  const savedInput = loadStepInput(client.userId, chapterCode, node.id, slide.id);
  state.activeRenderer = mountVisual(mountTarget, slide.visual, {
    node,
    slide,
    savedInput,
    onInputChange: (val) => {
      // Moving sliders / reordering tiles / picking choices saves input ONLY — never a miss!
      saveStepInput(client.userId, chapterCode, node.id, slide.id, val);
    },
  });
  card.append(mountTarget);

  // Dynamic feedback, hints, and adaptive support offer containers
  const feedbackSlot = el("div");
  const hintSlot = el("div");
  const supportSlot = el("div");

  function drawFeedbackAndHelp(effect = null) {
    feedbackSlot.replaceChildren();
    if (state.lastFeedback) {
      const box = el("div", `feedback-box is-${state.lastFeedback.kind}`, state.lastFeedback.text);
      box.setAttribute("role", "status");
      feedbackSlot.append(box);
    } else if (alreadyDone && !effect) {
      feedbackSlot.append(el("div", "feedback-box is-met", "Step completed. Move to the next step or replay."));
    }

    hintSlot.replaceChildren();
    const hints = slide.support?.hints || [];
    const shownCount = state.currentHelpState.hintsUsed || 0;
    for (let i = 0; i < Math.min(shownCount, hints.length); i += 1) {
      hintSlot.append(el("div", "hint-box", `Hint ${i + 1}: ${hints[i]}`));
    }

    supportSlot.replaceChildren();
    if (state.currentHelpState.activityOffered && slide.support?.activity && !state.currentHelpState.completed) {
      const offer = el("div", "support-offer");
      const txt = el(
        "span",
        "",
        `Want a quick visual refresher? Your current answer stays right where you left it.`
      );
      const openSupportBtn = el("button", "btn-secondary", "Try smaller visual task");
      openSupportBtn.type = "button";
      openSupportBtn.onclick = () => openSupportModal(slide.support.activity);
      offer.append(txt, openSupportBtn);
      supportSlot.append(offer);
    }
  }

  // Action bar: Hint, Check, Continue
  const actions = el("div", "player-actions");
  const leftGroup = el("div", "action-group");
  const rightGroup = el("div", "action-group");

  const hints = slide.support?.hints || [];
  if (hints.length > 0) {
    const hintBtn = el("button", "btn-secondary", "Hint");
    hintBtn.type = "button";
    hintBtn.onclick = async () => {
      const next = nextActivityHelp(slide, state.currentHelpState, { type: "hint" });
      state.currentHelpState = next.state;
      saveStepHelpState(client.userId, chapterCode, node.id, slide.id, next.state);
      if (next.effect.kind === "show-hint") {
        audio.play("hint", "Hint opened");
        showAudioCaption("Hint opened");
        await client.recordEvent({
          chapterCode,
          version,
          nodeId: node.id,
          stepId: slide.id,
          eventType: "hint_opened",
          activeMs: Date.now() - state.stepStartedAt,
        });
        updateStatusChrome();
      } else {
        state.lastFeedback = { kind: "retry", text: "No more hints for this step — try the visual refresher or ask the helper." };
      }
      drawFeedbackAndHelp(next.effect);
    };
    leftGroup.append(hintBtn);
  }

  const checkBtn = el("button", "btn-primary", alreadyDone ? "Check again" : "Check");
  checkBtn.type = "button";
  const nextBtn = el("button", "btn-secondary", state.slideIndex >= node.slides.length - 1 ? "Finish step" : "Next step");
  nextBtn.type = "button";
  nextBtn.hidden = !alreadyDone && !state.currentHelpState.completed;
  nextBtn.onclick = () => advanceSlide(node);

  checkBtn.onclick = async () => {
    audio.unlock();
    const currentInput = state.activeRenderer?.getInput?.();
    if (currentInput !== undefined) {
      saveStepInput(client.userId, chapterCode, node.id, slide.id, currentInput);
    }
    const outcome = state.activeRenderer?.check?.() || "invalid";
    const next = nextActivityHelp(slide, state.currentHelpState, { type: "check", outcome });
    state.currentHelpState = next.state;
    saveStepHelpState(client.userId, chapterCode, node.id, slide.id, next.state);

    if (next.effect.kind === "complete") {
      audio.play("complete", "Goal met");
      showAudioCaption("Goal met!");
      state.lastFeedback = { kind: "met", text: "Nice work — step complete!" };
      if (!isStepDone(node.id, slide.id)) {
        state.completedSteps.push({ nodeId: node.id, stepId: slide.id });
        await client.recordEvent({
          chapterCode,
          version,
          nodeId: node.id,
          stepId: slide.id,
          eventType: "step_completed",
          activeMs: Date.now() - state.stepStartedAt,
        });
      }
      nextBtn.hidden = false;
      updateStatusChrome();
      updateBottomBar();
    } else if (next.effect.kind === "offer-activity") {
      audio.play("retry", "Visual help available");
      showAudioCaption("Visual helper offered");
      state.lastFeedback = {
        kind: "retry",
        text: "Not quite yet. A smaller visual task is ready below — your answer will be preserved.",
      };
    } else if (next.effect.kind === "try-again") {
      audio.play("retry", "Try again");
      showAudioCaption("Try again");
      state.lastFeedback = { kind: "retry", text: "Not quite yet — adjust your answer and try Check again." };
    } else if (next.effect.kind === "invalid") {
      audio.play("retry", "Finish prompt first");
      state.lastFeedback = { kind: "invalid", text: "Complete the task above before checking." };
    }

    drawFeedbackAndHelp(next.effect);
  };

  rightGroup.append(checkBtn, nextBtn);
  actions.append(leftGroup, rightGroup);

  card.append(feedbackSlot, hintSlot, supportSlot, actions);
  dom.main.append(card);
  drawFeedbackAndHelp();
}

function advanceSlide(node) {
  if (state.slideIndex < node.slides.length - 1) {
    state.slideIndex += 1;
    state.stepStartedAt = Date.now();
    state.lastFeedback = null;
    audio.play("tap", "Next step");
    render();
  } else {
    state.view = "path";
    state.activeNodeId = null;
    audio.play("complete", "Node finished");
    render();
  }
}

function openSupportModal(activity) {
  state.lastFocusedBeforeSupport = document.activeElement;
  dom.supportTitle.textContent = activity.heading || "Visual refresher";
  dom.supportBody.replaceChildren();
  // Mount the smaller visual task inside the modal WITHOUT touching the main stage renderer or savedInput!
  mountVisual(dom.supportBody, activity.visual, {
    node: null,
    slide: null,
    savedInput: undefined,
    onInputChange: () => {},
  });
  dom.supportModal.hidden = false;
  dom.supportClose.focus();
}

function closeSupportModal() {
  if (dom.supportModal.hidden) return;
  dom.supportModal.hidden = true;
  const node = getNodeById(state.activeNodeId);
  const slide = node?.slides?.[state.slideIndex];
  if (slide && state.currentHelpState) {
    const next = nextActivityHelp(slide, state.currentHelpState, { type: "return" });
    state.currentHelpState = next.state;
    saveStepHelpState(client.userId, state.activeLesson.chapter.code, node.id, slide.id, next.state);
  }
  audio.play("tap", "Returned to original task");
  if (state.lastFocusedBeforeSupport?.focus) state.lastFocusedBeforeSupport.focus();
}

dom.supportClose.onclick = closeSupportModal;
dom.supportDone.onclick = closeSupportModal;

async function renderPractice() {
  dom.main.classList.remove("is-player");
  audio.setMode("practice");

  dom.main.append(
    el("p", "eyebrow", "Practice · Formative"),
    el("h1", "", "Quick practice"),
    el("p", "lead", "Music fades out quietly during practice while sound effects remain available. Official grading runs on the server once linked.")
  );

  try {
    const { data } = await client.getQuestionBank();
    const list = el("div", "chapter-grid");
    for (const q of (data?.questions || []).slice(0, 6)) {
      const card = el("article", "chapter-card");
      card.append(
        el("span", "badge is-teal", q.subject || "Maths"),
        el("h2", "", q.prompt || q.question || "Practice prompt"),
        el("p", "", q.difficulty ? `Level: ${q.difficulty} · Formative` : "Formative item")
      );
      list.append(card);
    }
    dom.main.append(list);
  } catch {
    dom.main.append(el("div", "feedback-box is-retry", "Practice bank unavailable offline until cached."));
  }
}

function renderProgress() {
  dom.main.classList.remove("is-player");
  audio.setMode("study");

  const outbox = getOutbox(client.userId);
  const completedTotal = state.completedSteps.length;

  dom.main.append(
    el("p", "eyebrow", "Progress"),
    el("h1", "", "Your learning snapshot"),
    el(
      "p",
      "lead",
      client.isAuthenticated
        ? "Synced with your signed-in account. Unsent offline events stay safely queued until acknowledged."
        : "Showing local progress for this preview account only. Switching accounts never mixes saved progress."
    )
  );

  const stats = el("div", "stat-grid");
  const addStat = (num, lbl) => {
    const s = el("div", "stat-card");
    s.append(el("span", "stat-num", String(num)), el("span", "stat-lbl", lbl));
    stats.append(s);
  };
  addStat(completedTotal, "Completed steps (current chapter)");
  addStat(outbox.length, "Queued offline event UUIDs");
  addStat(client.isAuthenticated ? "Live" : "Preview", "Session mode");
  dom.main.append(stats);

  const syncRow = el("div", "welcome-actions");
  const syncBtn = el("button", "btn-primary", "Sync queued events");
  syncBtn.type = "button";
  const syncNote = el("p", "lead", "");
  syncNote.style.marginTop = "12px";
  syncBtn.onclick = async () => {
    const res = await client.syncOutbox();
    syncNote.textContent =
      res.mode === "fixture_local_only"
        ? `Preview mode: ${res.remaining} event(s) kept safely in local account storage (not sent to a server).`
        : `Sync result (${res.mode}): ${res.acked} acknowledged, ${res.remaining} remaining.`;
    updateStatusChrome();
  };
  syncRow.append(syncBtn);
  dom.main.append(syncRow, syncNote);
}

function render() {
  dom.main.replaceChildren();
  state.activeRenderer = null;

  switch (state.view) {
    case "welcome":
      renderWelcome();
      break;
    case "study":
      renderStudy();
      break;
    case "path":
      renderPath();
      break;
    case "player":
      renderPlayer();
      break;
    case "practice":
      renderPractice();
      break;
    case "progress":
      renderProgress();
      break;
    default:
      renderWelcome();
  }
  updateStatusChrome();
  updateBottomBar();
  syncAudioButtons();
}

// Navigation & bottom bar wiring
dom.brandBtn.onclick = () => {
  state.view = "study";
  render();
};
dom.navPills.forEach((pill) => {
  pill.onclick = () => {
    audio.unlock();
    audio.play("tap");
    state.view = pill.dataset.nav;
    render();
  };
});

dom.barBack.onclick = () => {
  audio.play("tap");
  if (state.view === "player") {
    if (state.slideIndex > 0) {
      state.slideIndex -= 1;
      state.lastFeedback = null;
    } else {
      state.view = "path";
      state.activeNodeId = null;
    }
    render();
  } else if (state.view === "path") {
    state.view = "study";
    render();
  } else {
    state.view = "study";
    render();
  }
};

dom.barNext.onclick = () => {
  if (state.view === "player" && state.activeNodeId) {
    const node = getNodeById(state.activeNodeId);
    if (node) advanceSlide(node);
  }
};

dom.sfxBtn.onclick = () => {
  audio.toggleSfx();
  showAudioCaption(audio.sfxOn ? "Sound effects on" : "Sound effects off");
};

dom.musicBtn.onclick = () => {
  audio.toggleMusic();
  showAudioCaption(audio.musicOn ? "Music enabled" : "Music muted");
};

// Tutor modal
dom.tutorBtn.onclick = () => {
  audio.unlock();
  dom.tutorModal.hidden = false;
  dom.tutorInput.focus();
};
dom.tutorClose.onclick = () => {
  dom.tutorModal.hidden = true;
};
dom.tutorForm.onsubmit = async (e) => {
  e.preventDefault();
  const q = dom.tutorInput.value.trim();
  if (!q) return;
  dom.tutorInput.value = "";
  dom.tutorThread.append(el("div", "reveal-card", `You: ${q}`));
  const res = await client.askTutor(q, {
    chapterCode: state.activeLesson?.chapter?.code || "",
    nodeId: state.activeNodeId || "",
  });
  dom.tutorThread.append(el("div", "hint-box", res.reply));
};

// Account & audio settings modal
dom.accountBtn.onclick = () => {
  dom.accountBody.replaceChildren();
  dom.accountBody.append(
    el(
      "p",
      "lead",
      client.isAuthenticated
        ? `Signed in as ${client.userId}. Server-verified role controls teacher access.`
        : `Running in local Fixture Preview mode (${client.userId}). No student data or teacher dashboard is exposed without real server sign-in.`
    )
  );
  const volWrap = el("div", "comp-stage");
  const sfxRow = el("label", "slider-row");
  sfxRow.append(el("span", "coeff-badge", "SFX"));
  const sfxRange = el("input", "coeff-slider");
  sfxRange.type = "range";
  sfxRange.min = "0";
  sfxRange.max = "100";
  sfxRange.value = String(Math.round(audio.sfxVolume * 100));
  sfxRange.oninput = () => audio.setSfxVolume(Number(sfxRange.value) / 100);
  sfxRow.append(sfxRange);

  const musRow = el("label", "slider-row");
  musRow.append(el("span", "coeff-badge", "Music"));
  const musRange = el("input", "coeff-slider");
  musRange.type = "range";
  musRange.min = "0";
  musRange.max = "100";
  musRange.value = String(Math.round(audio.musicVolume * 100));
  musRange.oninput = () => audio.setMusicVolume(Number(musRange.value) / 100);
  musRow.append(musRange);

  volWrap.append(sfxRow, musRow);
  dom.accountBody.append(volWrap);
  dom.accountModal.hidden = false;
  dom.accountClose.focus();
};
dom.accountClose.onclick = () => {
  dom.accountModal.hidden = true;
};

// Escape closes open modals cleanly
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!dom.supportModal.hidden) closeSupportModal();
    if (!dom.tutorModal.hidden) dom.tutorModal.hidden = true;
    if (!dom.accountModal.hidden) dom.accountModal.hidden = true;
  }
});

// Online/offline listeners
window.addEventListener("online", async () => {
  updateStatusChrome();
  if (client.isAuthenticated) {
    await client.syncOutbox();
    updateStatusChrome();
  }
});
window.addEventListener("offline", updateStatusChrome);

// Subtle drifting ambient motes (chemistry lesson visual spirit)
function startAmbient() {
  const c = dom.ambient;
  if (!c) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const resize = () => {
    c.width = window.innerWidth;
    c.height = window.innerHeight;
  };
  resize();
  window.addEventListener("resize", resize);
  const motes = Array.from({ length: 24 }, () => ({
    x: Math.random() * c.width,
    y: Math.random() * c.height,
    r: 0.9 + Math.random() * 1.9,
    vy: 0.1 + Math.random() * 0.22,
    a: 0.12 + Math.random() * 0.25,
    hue: Math.random() > 0.4 ? "242,179,92" : "111,208,192",
  }));
  const tick = () => {
    ctx.clearRect(0, 0, c.width, c.height);
    for (const m of motes) {
      m.y -= m.vy;
      if (m.y < -10) {
        m.y = c.height + 10;
        m.x = Math.random() * c.width;
      }
      ctx.fillStyle = `rgba(${m.hue},${m.a})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Register service worker (never caches teacher-data.json or Supabase RPCs)
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

// Boot
startAmbient();
(async () => {
  await loadCatalog();
  render();
})();
