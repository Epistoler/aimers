// Reusable AIMERS 3D Scene-First Lesson Player (aimers-3d-v2 + v1 compatible).
// Full-viewport 3D exhibit: students tap, drag, compare, reveal, and sequence directly
// inside the scene with minimal floating prompts — zero stacked answer cards or scrolling!

import { icon } from "./icons.js";
import { supportsWebGL, createWebGLRenderer } from "./player3d-renderer.js";
import { createFallbackRenderer } from "./player3d-fallback.js";
import { createLessonTutor } from "./player3d-tutor.js";
import { createStoryStage } from "./story-stage.js";
import { AIMERS_THEME } from "./aimers-theme.js";
import { AimersToolRegistry } from "./tool-registry.js";
import { loadPhaserEngine } from "./scene3d-loader.js";
import { playSfx, isSfxEnabled, toggleSfx, onSfxChange, unlockSfx } from "./aimers-sfx.js";
import { loadGamify, awardXp, levelForXp, getDailyGoal, spawnXpPop, launchConfetti } from "./aimers-gamify.js";

const S3D = () => globalThis.AimersScene3D;
const CAT3D = () => globalThis.AimersScene3DCatalog;

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function fillTitle(heading, title, emphasis) {
  heading.textContent = "";
  if (!emphasis || !title.includes(emphasis)) {
    heading.textContent = title;
    return;
  }
  const idx = title.indexOf(emphasis);
  heading.append(
    document.createTextNode(title.slice(0, idx)),
    el("em", "", emphasis),
    document.createTextNode(title.slice(idx + emphasis.length)),
  );
}

function defaultLowPower() {
  try {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    if (navigator.connection?.saveData) return true;
    if (Number(navigator.deviceMemory) > 0 && Number(navigator.deviceMemory) <= 2) return true;
  } catch { /* safe default */ }
  return false;
}

export function mountLesson3D(container, lessonDoc, options = {}) {
  const core = S3D();
  if (!core) throw new Error("Load lesson-engine/scene3d.js before mounting the 3D player.");
  const errors = core.validate(lessonDoc, { requireFull5E: false });
  if (errors.length) throw new Error("Invalid 3D lesson: " + errors.join(" · "));

  const preview = Boolean(options.preview);
  const accent = AIMERS_THEME.resolveAccent(lessonDoc.subject, lessonDoc.accent, lessonDoc.styleReason);
  const startIndex = Math.max(0, Math.min(lessonDoc.nodes.length - 1, Number(options.startIndex) || 0));
  const requestedEngine = options.engine || lessonDoc.engine || "webgl-lite";
  let phaserFactory = null;
  let phaserLoadAttempted = false;
  let lastTouchLatencyMs = null;

  let nodeIndex = startIndex;
  let tempActivity = null;
  let savedSnapshot = null;
  let compareOverlayReturn = null; // restores exact equation after side-by-side subscript compare!
  let lowPower = typeof options.lowPower === "boolean" ? options.lowPower : defaultLowPower();
  let reducedMotion = typeof options.reducedMotion === "boolean"
    ? options.reducedMotion
    : matchMedia("(prefers-reduced-motion: reduce)").matches;
  let forceFallback = Boolean(options.forceFallback);
  let webglAvailable = !forceFallback && supportsWebGL();
  let checkStates = new Map();
  let recentAttempt = null;
  let sceneState = {};
  let lessonFinished = false;
  let pulseFired = new Set();
  let missedCurveOnce = false;
  let sessionXp = 0;
  let combo = 0;
  let bestCombo = 0;
  let correctChecks = 0;
  let wrongAttempts = 0;
  let rewardedChecks = new Set();
  let rewardedBeats = new Set();
  let userInteracted = false;

  // Root shell — full viewport, never unmounted when Ask AIMERS opens!
  container.replaceChildren();
  const root = el("section", "p3-root" + (reducedMotion ? " is-reduced-motion" : "") + (options.embedded ? " is-embedded" : ""));
  AIMERS_THEME.applyThemeCssVars(root, accent);
  root.setAttribute("aria-label", lessonDoc.title);

  // Full-bleed 3D stage layer.
  const stage = el("div", "p3-stage");
  const vignette = el("div", "p3-vignette");
  const labelLayer = el("div", "p3-labels");
  labelLayer.setAttribute("aria-hidden", "true");
  const hotspotLayer = el("div", "p3-hotspots");
  stage.append(vignette, labelLayer, hotspotLayer);

  // Minimal floating header (back, title, low-power, reset view, hairline progress).
  const header = el("header", "p3-header");
  const headerRow = el("div", "p3-header-row");
  const backBtn = el("button", "p3-icon-btn");
  backBtn.type = "button";
  backBtn.setAttribute("aria-label", options.backLabel || "Back");
  backBtn.innerHTML = icon("arrow-left");
  backBtn.onclick = () => options.onBack?.();

  const meta = el("div", "p3-header-meta");
  meta.append(el("h1", "p3-doc-title", lessonDoc.title));

  const badge = preview ? el("span", "p3-badge", options.previewBadge || "Preview") : null;

  const sfxBtn = el("button", "p3-icon-btn");
  sfxBtn.type = "button";
  sfxBtn.setAttribute("aria-label", "Toggle sound effects");
  sfxBtn.title = "Sound effects";
  const syncSfxBtn = () => {
    const on = isSfxEnabled();
    sfxBtn.setAttribute("aria-pressed", String(on));
    sfxBtn.innerHTML = icon(on ? "volume-2" : "volume-x");
  };
  syncSfxBtn();
  const offSfxListener = onSfxChange(syncSfxBtn);
  sfxBtn.onclick = () => { unlockSfx(); toggleSfx(); };

  const powerBtn = el("button", "p3-icon-btn");
  powerBtn.type = "button";
  powerBtn.setAttribute("aria-label", "Toggle low-power and reduced-motion view");
  powerBtn.title = "Low-power / reduced motion";
  const syncPowerBtn = () => {
    powerBtn.setAttribute("aria-pressed", String(lowPower));
    powerBtn.innerHTML = icon(lowPower ? "zap-off" : "zap");
    root.classList.toggle("is-reduced-motion", reducedMotion || lowPower);
  };
  syncPowerBtn();

  const resetBtn = el("button", "p3-icon-btn");
  resetBtn.type = "button";
  resetBtn.setAttribute("aria-label", "Reset view");
  resetBtn.innerHTML = icon("rotate-ccw");

  headerRow.append(backBtn, meta);
  if (badge) headerRow.append(badge);
  headerRow.append(sfxBtn, powerBtn, resetBtn);

  // Compact Duolingo-style live HUD strip: XP, Streak Flame, Combo multiplier, Daily Goal bar!
  const hudStrip = el("div", "p3-hud-strip");
  const xpPill = el("span", "p3-hud-pill is-xp");
  const streakPill = el("span", "p3-hud-pill is-streak");
  const comboPill = el("span", "p3-hud-pill is-combo");
  comboPill.hidden = true;
  hudStrip.append(xpPill, streakPill, comboPill);
  const bump = (node) => {
    if (reducedMotion || lowPower) return;
    node.classList.remove("is-bump");
    void node.offsetWidth;
    node.classList.add("is-bump");
  };
  const syncHud = (opts = {}) => {
    const g = loadGamify();
    const goal = getDailyGoal();
    xpPill.innerHTML = `${icon("zap")} <span>${g.xp} XP</span>`;
    streakPill.innerHTML = `${icon("flame")} <span>${g.streakDays}</span>`;
    if (combo >= 2) {
      comboPill.hidden = false;
      comboPill.textContent = `${combo}× combo`;
      if (opts.comboBump) bump(comboPill);
    } else {
      comboPill.hidden = true;
    }
    if (opts.xpBump) bump(xpPill);
    if (opts.goalHit) {
      spawnXpPop(root, `Daily goal ${goal} XP!`, { tone: "goal", x: root.clientWidth * 0.5, y: 120, silent: true });
    }
  };
  syncHud();

  const progressWrap = el("div", "p3-progress");
  progressWrap.setAttribute("role", "progressbar");
  progressWrap.setAttribute("aria-valuemin", "1");
  progressWrap.setAttribute("aria-valuemax", String(lessonDoc.nodes.length));
  const progressBar = el("div", "p3-progress-bar");
  progressWrap.append(progressBar);
  header.append(headerRow, hudStrip, progressWrap);

  // Quiet single-idea floating prompt right above the hero!
  const promptOverlay = el("div", "p3-prompt-overlay");
  const promptTitle = el("h2", "p3-prompt-title");
  const promptLine = el("p", "p3-prompt-line");
  const liveChip = el("div", "p3-live-chip");
  liveChip.setAttribute("aria-live", "polite");
  const modelBtn = el("button", "p3-model-chip");
  modelBtn.type = "button";
  modelBtn.hidden = true;
  const sourcePillsBar = el("div", "p3-source-pills");
  sourcePillsBar.hidden = true;
  const modelNoteCard = el("div", "p3-source-card");
  modelNoteCard.setAttribute("role", "dialog");
  modelNoteCard.setAttribute("aria-label", "Source or model note");
  modelNoteCard.hidden = true;
  promptOverlay.append(promptTitle, promptLine, liveChip, modelBtn, sourcePillsBar);

  function openInfoCard(title, body, citation = "") {
    modelNoteCard.replaceChildren();
    const hdr = el("header");
    hdr.append(el("strong", "", title));
    const close = el("button", "p3-icon-btn");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.innerHTML = icon("x");
    close.onclick = () => { modelNoteCard.hidden = true; };
    hdr.append(close);
    modelNoteCard.append(hdr, el("p", "", body));
    if (citation) modelNoteCard.append(el("small", "", citation));
    modelNoteCard.hidden = false;
  }

  // Compact bottom floating action dock (zero stacked cards, zero scroll!).
  const dock = el("div", "p3-dock");
  const feedbackEl = el("p", "p3-feedback-toast");
  feedbackEl.setAttribute("role", "status");

  // Persistent minimal bottom nav bar (Ask AIMERS minimized by default!).
  const navBar = el("nav", "p3-nav-bar");
  navBar.setAttribute("aria-label", "Lesson controls");
  const navLeft = el("div", "p3-nav-group");
  const tutorFab = el("button", "p3-tutor-fab");
  tutorFab.type = "button";
  tutorFab.setAttribute("aria-haspopup", "dialog");
  tutorFab.setAttribute("aria-expanded", "false");
  tutorFab.innerHTML = `${icon("sparkles")} <span>Ask AIMERS</span>`;
  navLeft.append(tutorFab);

  const navRight = el("div", "p3-nav-group");
  const prevBtn = el("button", "p3-secondary-btn");
  prevBtn.type = "button";
  prevBtn.setAttribute("aria-label", "Previous step");
  prevBtn.innerHTML = icon("chevron-left");
  const nextBtn = el("button", "p3-primary-btn");
  nextBtn.type = "button";
  navRight.append(prevBtn, nextBtn);
  navBar.append(navLeft, navRight);

  root.append(stage, header, promptOverlay, modelNoteCard, dock, navBar);
  container.append(root);

  const markGesture = () => { userInteracted = true; unlockSfx(); };
  root.addEventListener("pointerdown", markGesture, { passive: true });
  root.addEventListener("keydown", markGesture, { passive: true });

  const celebOverlay = el("div", "p3-celeb-overlay");
  celebOverlay.hidden = true;
  celebOverlay.setAttribute("role", "dialog");
  celebOverlay.setAttribute("aria-label", "Lesson complete");
  root.append(celebOverlay);

  function showCelebration(resAward) {
    const g = resAward?.state || loadGamify();
    const goal = getDailyGoal();
    const lvl = levelForXp(g.xp);
    const totalAttempts = Math.max(1, correctChecks + wrongAttempts);
    const acc = Math.round((correctChecks / totalAttempts) * 100);
    const goalPct = Math.min(100, Math.round((g.todayXp / goal) * 100));
    const badgeHtml = (resAward?.newBadges || []).map((b) => `<span class="p3-celeb-badge">${icon("award")} ${b.label}</span>`).join("");
    celebOverlay.innerHTML = `<div class="p3-celeb-card">
      <div class="p3-celeb-trophy">${icon("trophy")}</div>
      <p class="p3-celeb-kick">${preview ? "PREVIEW COMPLETE · UNPUBLISHED SAMPLE" : "LESSON COMPLETE"}</p>
      <h2>Awesome work!</h2>
      <p class="p3-celeb-sub">${lessonDoc.title} · Level ${lvl.level} ${lvl.title}</p>
      <div class="p3-celeb-stats">
        <div><strong>+${sessionXp}</strong><span>XP earned</span></div>
        <div><strong>${bestCombo || 1}×</strong><span>Best combo</span></div>
        <div><strong>${correctChecks ? acc + "%" : "100%"}</strong><span>Accuracy</span></div>
      </div>
      <div class="p3-celeb-goal">
        <div class="p3-celeb-goal-row"><span>Daily goal</span><span>${Math.min(g.todayXp, goal)} / ${goal} XP</span></div>
        <div class="p3-celeb-goal-bar"><i style="width:${goalPct}%"></i></div>
      </div>
      ${badgeHtml ? `<div class="p3-celeb-badges">${badgeHtml}</div>` : ""}
      <div class="p3-celeb-actions">
        ${preview ? `<button type="button" class="p3-primary-btn p3-celeb-practice">${icon("zap")} Try Practice</button>` : ""}
        <button type="button" class="p3-secondary-btn p3-celeb-replay">${icon("rotate-ccw")} Replay</button>
        <button type="button" class="p3-primary-btn p3-celeb-done">${options.backLabel || "Done"}</button>
      </div>
    </div>`;
    celebOverlay.hidden = false;
    celebOverlay.querySelector(".p3-celeb-replay").onclick = () => {
      celebOverlay.hidden = true;
      lessonFinished = false;
      nodeIndex = 0;
      checkStates = new Map();
      pulseFired = new Set();
      sceneState = initStateForNode(lessonDoc.nodes[0]);
      renderNode(true);
    };
    celebOverlay.querySelector(".p3-celeb-done").onclick = () => {
      playSfx("select");
      celebOverlay.hidden = true;
      options.onBack?.();
    };
    const prac = celebOverlay.querySelector(".p3-celeb-practice");
    if (prac) prac.onclick = () => {
      playSfx("select");
      celebOverlay.hidden = true;
      if (options.onOpenPractice) options.onOpenPractice();
      else location.hash = "#practice-preview";
    };
  }

  function rewardMicroXp(key, amount, label, x, y, sfxId = "xp") {
    if (rewardedBeats.has(key)) return;
    rewardedBeats.add(key);
    sessionXp += amount;
    const res = awardXp(amount);
    syncHud({ xpBump: true, goalHit: res.goalJustHit });
    spawnXpPop(root, label || `+${amount} XP`, { x: x ?? root.clientWidth * 0.5, y: y ?? Math.max(130, root.clientHeight * 0.3), silent: sfxId === null });
    if (sfxId && sfxId !== "xp" && userInteracted) playSfx(sfxId);
  }

  function activeNode() {
    if (tempActivity) {
      return {
        id: tempActivity.id,
        phase: "Mini-activity",
        action: "compare",
        title: tempActivity.title,
        body: tempActivity.summary,
        scene: tempActivity.scene,
        controls: tempActivity.controls || [],
        checks: tempActivity.checks || [],
        isTemporary: true,
      };
    }
    return lessonDoc.nodes[nodeIndex];
  }

  function initStateForNode(node) {
    const sc = node.scene;
    if (sc.kind === "equation_stage") {
      const total = sc.reactants.length + sc.products.length;
      const coeffs = (sc.initial || new Array(total).fill(1)).slice();
      const tapEl = node.action === "tap" ? (sc.tapElement || "O") : null;
      const eq = core.equationState(sc.reactants, sc.products, coeffs);
      const tapTotal = tapEl ? (eq.left[tapEl] || 0) + (eq.right[tapEl] || 0) : 0;
      return {
        kind: "equation_stage", reactants: sc.reactants.slice(), products: sc.products.slice(),
        coeffs, tapElement: tapEl, tappedIds: new Set(), tappedCount: 0, tapTotal,
        compareSideBySide: false, ...eq,
      };
    }
    if (sc.kind === "function_stage") {
      const { a, b, c } = sc.expression;
      const info = core.quadraticInfo(a, b, c);
      return {
        kind: "function_stage", a, b, c,
        tapContactMode: node.action === "tap",
        discriminant: info.discriminant, roots: info.roots, nature: info.nature, vertex: info.vertex,
      };
    }
    if (node.scene.kind === "story_stage") {
      return {
        kind: "story_stage",
        beatIndex: 0,
        beatId: node.scene.beats?.[0]?.id || "",
        beatLayer: node.scene.beats?.[0]?.layer || "illustrated",
        beatCaption: node.scene.beats?.[0]?.caption || "",
        activePlaceId: null,
        crossSection: node.scene.beats?.find((b) => b.crossSection)?.crossSection ? { ...node.scene.beats.find((b) => b.crossSection).crossSection } : null,
      };
    }
    if (sc.kind === "timeline_stage") {
      return { kind: "timeline_stage", sequence: [], eventCount: (sc.events || []).length, selectedEvidence: [] };
    }
    if (sc.kind === "watershed_stage") {
      const rain = sc.initialRainfall ?? 15;
      if (sc.compareMode) {
        const leftLandscape = { ...(sc.leftLandscape || { label: "Bare slope", vegetation: "barren", soil: "loam", slope: "moderate" }) };
        const rightLandscape = { ...(sc.rightLandscape || { label: "Vegetated slope", vegetation: "dense", soil: "loam", slope: "moderate" }) };
        return {
          kind: "watershed_stage", compareMode: true, rainfall: rain,
          leftLandscape, rightLandscape,
          leftInfo: core.watershedCompareInfo(rain, leftLandscape),
          rightInfo: core.watershedCompareInfo(rain, rightLandscape),
          changedRight: false,
        };
      }
      return { kind: "watershed_stage", rainfall: rain, ...core.watershedInfo(rain) };
    }
    return { kind: "object_stage", ...(sc.variables || {}) };
  }

  function refreshDerived(node) {
    const sc = node.scene;
    if (sc.kind === "equation_stage") {
      Object.assign(sceneState, core.equationState(sc.reactants, sc.products, sceneState.coeffs));
    } else if (sc.kind === "function_stage") {
      const info = core.quadraticInfo(sceneState.a, sceneState.b, sceneState.c);
      sceneState.discriminant = info.discriminant;
      sceneState.roots = info.roots;
      sceneState.nature = info.nature;
      sceneState.vertex = info.vertex;
    } else if (sc.kind === "watershed_stage") {
      if (sc.compareMode) {
        sceneState.leftInfo = core.watershedCompareInfo(sceneState.rainfall, sceneState.leftLandscape);
        sceneState.rightInfo = core.watershedCompareInfo(sceneState.rainfall, sceneState.rightLandscape);
      } else {
        Object.assign(sceneState, core.watershedInfo(sceneState.rainfall));
      }
    }
  }

  function updateLiveChip(node) {
    liveChip.className = "p3-live-chip";
    if (sceneState.compareSideBySide) {
      liveChip.className = "p3-live-chip is-caution";
      liveChip.textContent = "H₂O vs H₂O₂ · extra O highlighted";
      return;
    }
    if (node.scene.kind === "equation_stage") {
      if (node.action === "tap" && sceneState.tapElement) {
        const leftCount = [...sceneState.tappedIds].filter((id) => id.startsWith("L_")).length;
        const rightCount = [...sceneState.tappedIds].filter((id) => id.startsWith("R_")).length;
        const done = sceneState.tappedCount >= sceneState.tapTotal;
        liveChip.className = "p3-live-chip" + (done ? " is-good" : "");
        liveChip.textContent = done
          ? `Counted: ${leftCount} left · ${rightCount} right`
          : `Oxygen tapped: ${sceneState.tappedCount} / ${sceneState.tapTotal}`;
      } else {
        const h = sceneState.perElement.find((e) => e.element === "H");
        const o = sceneState.perElement.find((e) => e.element === "O");
        liveChip.className = "p3-live-chip" + (sceneState.simplest ? " is-good" : "");
        liveChip.textContent = sceneState.simplest
          ? "Balanced ✓"
          : [h ? `H ${h.left}:${h.right}` : "", o ? `O ${o.left}:${o.right}` : ""].filter(Boolean).join("  ·  ");
      }
    } else if (node.scene.kind === "function_stage") {
      const rTxt = sceneState.roots.length === 0
        ? "No real roots"
        : sceneState.roots.length === 1
          ? (sceneState.tapContactMode && !sceneState.contactTapped ? "1 repeated root" : "1 root at x = " + core.formatNumber(sceneState.roots[0]))
          : `Roots: ${sceneState.roots.map((r) => core.formatNumber(r)).join(", ")}`;
      const isTouch = Math.abs(sceneState.discriminant) < 0.1;
      liveChip.className = "p3-live-chip" + (isTouch ? " is-good" : (sceneState.roots.length === 0 ? " is-caution" : ""));
      liveChip.textContent = `${core.formatQuadratic(sceneState.a, sceneState.b, sceneState.c)}  ·  ${rTxt}`;
    } else if (node.scene.kind === "watershed_stage") {
      if (sceneState.compareMode) {
        liveChip.textContent = `Rain ${Math.round(sceneState.rainfall)} mm/hr · A ${sceneState.leftInfo.runoff} vs B ${sceneState.rightInfo.runoff}`;
      } else {
        liveChip.textContent = `Rain ${Math.round(sceneState.rainfall)} mm/hr · Runoff ${sceneState.runoff} mm/hr`;
      }
    } else {
      liveChip.textContent = "";
    }
    if (node.scene.kind === "watershed_stage" && node.scene.modelNote) {
      modelBtn.hidden = false;
      modelBtn.textContent = "Simplified model · About these numbers";
      modelBtn.onclick = () => openInfoCard("Simplified watershed model", node.scene.modelNote, lessonDoc.sourceRef || "");
    } else {
      modelBtn.hidden = true;
    }
    if (node.scene.kind === "timeline_stage" && Array.isArray(node.scene.sources) && node.scene.sources.length) {
      sourcePillsBar.replaceChildren();
      node.scene.sources.forEach((src) => {
        const sb = el("button", "p3-model-chip", src.title);
        sb.type = "button";
        sb.onclick = () => openInfoCard(src.title, src.text, src.citation);
        sourcePillsBar.append(sb);
      });
      sourcePillsBar.hidden = false;
    } else {
      sourcePillsBar.hidden = true;
    }
  }

  function showFeedback(text, tone = "") {
    feedbackEl.className = "p3-feedback-toast" + (tone ? " is-" + tone : "");
    feedbackEl.textContent = text || "";
  }

  function areChecksDone(node) {
    const req = (node.checks || []).filter((c) => c.required !== false);
    if (!req.length) return true;
    return req.every((c) => checkStates.get(c.id)?.correct === true);
  }

  function syncNav() {
    const node = activeNode();
    const total = lessonDoc.nodes.length;
    progressWrap.setAttribute("aria-valuenow", String(nodeIndex + 1));
    progressBar.style.width = `${Math.round(((nodeIndex + 1) / total) * 100)}%`;

    if (tempActivity) {
      prevBtn.hidden = true;
      nextBtn.disabled = false;
      nextBtn.textContent = "Back to lesson";
      return;
    }
    if (sceneState.compareSideBySide) {
      prevBtn.hidden = true;
      nextBtn.disabled = false;
      nextBtn.textContent = "Back to my equation";
      return;
    }
    prevBtn.hidden = false;
    prevBtn.disabled = nodeIndex === 0;
    const ready = areChecksDone(node);
    const isLast = nodeIndex === total - 1;
    nextBtn.disabled = !ready || (isLast && lessonFinished);
    if (isLast) {
      nextBtn.textContent = lessonFinished ? "Done" : "Finish";
    } else {
      nextBtn.innerHTML = "";
      nextBtn.append(document.createTextNode("Next "), el("span", "", ""));
      nextBtn.lastChild.innerHTML = icon("chevron-right");
    }
  }

  function reportAttempt(attempt) {
    recentAttempt = { ...attempt, timestamp: Date.now() };
    tutor.refreshContext();
    if (!preview && attempt.checkId && typeof attempt.correct === "boolean") {
      options.onAnswer?.({ concept: lessonDoc.concept, checkId: attempt.checkId, slideNo: nodeIndex + 1, correct: attempt.correct });
    }
    if (attempt.kind === "check_correct" && attempt.checkId && !rewardedChecks.has(attempt.checkId)) {
      rewardedChecks.add(attempt.checkId);
      correctChecks++;
      combo++;
      if (combo > bestCombo) bestCombo = combo;
      const bonus = combo >= 3 ? 5 : 0;
      const pts = 15 + bonus;
      sessionXp += pts;
      const res = awardXp(pts, { combo });
      syncHud({ xpBump: true, comboBump: combo >= 2, goalHit: res.goalJustHit });
      if (userInteracted) playSfx("correct", { combo });
      spawnXpPop(root, bonus ? `+${pts} XP · ${combo}×!` : `+${pts} XP`, {
        combo,
        x: root.clientWidth * 0.5,
        y: Math.max(150, root.clientHeight * 0.34),
        silent: combo < 3,
      });
      launchConfetti(root, { reducedMotion: reducedMotion || lowPower, count: combo >= 3 ? 52 : 28 });
    } else if (["subscript_attempt", "check_wrong", "curve_too_high", "tap_miss", "balance_non_minimal"].includes(attempt.kind)) {
      if (attempt.kind === "check_wrong" || attempt.kind === "subscript_attempt" || attempt.kind === "tap_miss") {
        wrongAttempts++;
        combo = 0;
        syncHud();
        if (userInteracted) playSfx("wrong");
      } else if (userInteracted) {
        playSfx("toggle");
      }
      tutor.recordAttemptEvent(recentAttempt);
    }
  }

  // ---------- Direct 3D Scene Hit Targets (Touch + Pointer + Keyboard!) ----------
  // Reuses existing buttons keyed by id so keyboard focus and clicks survive animation frames.
  const hotspotMap = new Map();
  function paintLabelsAndTargets(labels, hitTargets = []) {
    labelLayer.replaceChildren();
    for (const l of labels) {
      const n = el("span", `p3-label is-${l.role || "primary"} is-${l.kind || "item"}`, l.text);
      const padX = Math.min(stage.clientWidth * 0.25, Math.max(28, l.text.length * 4 + 10));
      n.style.left = `${Math.max(padX, Math.min(stage.clientWidth - padX, l.x))}px`;
      n.style.top = `${Math.max(20, Math.min(stage.clientHeight - 20, l.y))}px`;
      labelLayer.append(n);
    }

    const node = activeNode();
    const keep = new Set();
    for (const ht of hitTargets) {
      if (ht.kind === "atom" && node.action === "tap" && !sceneState.compareSideBySide) {
        keep.add(ht.id);
        let b = hotspotMap.get(ht.id);
        if (!b || b.dataset.kind !== "atom") {
          b?.remove();
          b = el("button", "p3-hotspot is-atom");
          b.type = "button";
          b.dataset.kind = "atom";
          b.dataset.atomId = ht.id;
          hotspotLayer.append(b);
          hotspotMap.set(ht.id, b);
        }
        b.className = "p3-hotspot is-atom" + (ht.tapped ? " is-tapped" : "");
        b.style.left = `${ht.x}px`;
        b.style.top = `${ht.y}px`;
        b.style.width = `${Math.max(48, Math.round(ht.r * 2))}px`;
        b.style.height = `${Math.max(48, Math.round(ht.r * 2))}px`;
        b.setAttribute("aria-label", ht.tapped ? `${ht.label}, counted` : `Count ${ht.label}`);
        b.onclick = () => onTapAtom(ht);
        const wantPip = ht.tapped ? String([...sceneState.tappedIds].indexOf(ht.id) + 1) : "";
        if (b.textContent !== wantPip) {
          b.replaceChildren();
          if (wantPip) b.append(el("span", "p3-pip", wantPip));
        }
      } else if (ht.kind === "tap_point") {
        keep.add(ht.id);
        let b = hotspotMap.get(ht.id);
        if (!b || b.dataset.kind !== "tap_point") {
          b?.remove();
          b = el("button", "p3-hotspot is-tap-point");
          b.type = "button";
          b.dataset.kind = "tap_point";
          b.dataset.tapPoint = ht.id;
          hotspotLayer.append(b);
          hotspotMap.set(ht.id, b);
        }
        b.className = "p3-hotspot is-tap-point" + (ht.tapped ? " is-tapped" : "");
        b.style.left = `${ht.x}px`;
        b.style.top = `${ht.y}px`;
        b.style.width = "64px";
        b.style.height = "64px";
        b.setAttribute("aria-label", ht.tapped ? "Contact point found at (0, 0)" : (ht.label || "Tap contact point"));
        b.onclick = () => onTapContactPoint(ht);
      }
    }
    for (const [id, b] of hotspotMap) {
      if (!keep.has(id)) { b.remove(); hotspotMap.delete(id); }
    }
  }

  function onTapAtom(ht) {
    const node = activeNode();
    if (sceneState.tappedIds.has(ht.id)) return;
    sceneState.tappedIds.add(ht.id);
    sceneState.tappedCount = sceneState.tappedIds.size;
    if (userInteracted) playSfx("chem_pop", { combo: sceneState.tappedCount });
    renderer.updateState(sceneState);
    renderer.triggerPulse(sceneState.tappedCount >= sceneState.tapTotal ? "balance" : "hint", [ht.side === "left" ? -1.8 : 2.1, 0.2, 0]);
    updateLiveChip(node);
    const tapCheck = (node.checks || []).find((c) => c.type === "tap_all");
    if (tapCheck) {
      const res = core.scoreCheck(tapCheck, sceneState.tappedCount, sceneState);
      checkStates.set(tapCheck.id, res);
      if (res.correct) {
        showFeedback(res.message, "good");
        reportAttempt({ kind: "check_correct", checkId: tapCheck.id, correct: true, summary: `Counted all ${sceneState.tapTotal} oxygen atoms` });
      }
    }
    syncNav();
  }

  function onTapContactPoint(ht) {
    const node = activeNode();
    const ch = (node.checks || []).find((c) => c.type === "tap_target");
    if (!ch) return;
    const res = core.scoreCheck(ch, ht.world || [0, 0], sceneState);
    checkStates.set(ch.id, res);
    if (res.correct) {
      sceneState.contactTapped = true;
      renderer.updateState(sceneState);
      renderer.triggerPulse("balance", [0, 0.1, 0]);
      updateLiveChip(node);
      showFeedback(res.message, "good");
      reportAttempt({ kind: "check_correct", checkId: ch.id, correct: true, summary: "Tapped where the roots meet at (0, 0)" });
    }
    syncNav();
  }

  // Detect tapping off-target inside Maths Step 2 (teaches gently with caution ring + hint!).
  stage.addEventListener("pointerdown", (e) => {
    const node = activeNode();
    if (node.scene.kind !== "function_stage" || !sceneState.tapContactMode) return;
    if (e.target.closest(".p3-hotspot, button, input")) return;
    const r = stage.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const ring = el("div", "p3-miss-ring");
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    stage.append(ring);
    setTimeout(() => ring.remove(), 680);
    const ch = (node.checks || []).find((c) => c.type === "tap_target");
    showFeedback(ch?.hint || "Look where the curve touches the horizontal x-axis.", "caution");
    reportAttempt({ kind: "tap_miss", checkId: ch?.id, correct: false, summary: "Tapped away from where the curve touches the x-axis" });
  });

  // Live vertical parabola drag handler (shared by WebGL + 2D fallback!).
  function applyCurveC(nextC) {
    const node = activeNode();
    if (node.scene.kind !== "function_stage") return;
    const clamped = Math.max(-5, Math.min(3.5, Number(nextC)));
    // Soft magnetic snap right around c = 0 so touching the axis feels tactile & joyful!
    const snapped = Math.abs(clamped) < 0.18 ? 0 : Number(clamped.toFixed(2));
    sceneState.c = snapped;
    refreshDerived(node);
    renderer.updateState(sceneState);
    updateLiveChip(node);

    // Sync accessible range slider if present.
    const sl = dock.querySelector('input[type="range"]');
    if (sl) sl.value = String(snapped);

    const dragCheck = (node.checks || []).find((c) => c.type === "drag_target" && c.param === "c");
    if (dragCheck) {
      const prev = checkStates.get(dragCheck.id);
      const res = core.scoreCheck(dragCheck, snapped, sceneState);
      checkStates.set(dragCheck.id, res);
      if (res.correct && !prev?.correct) {
        renderer.triggerPulse("balance", [0, 0.25, 0]);
        showFeedback(res.message, "good");
        reportAttempt({ kind: "check_correct", checkId: dragCheck.id, correct: true, summary: `Moved curve to c = ${core.formatNumber(snapped)}` });
      } else if (!res.correct && snapped > 0.7 && dragCheck.value === 0 && !missedCurveOnce) {
        missedCurveOnce = true;
        showFeedback("Too high — the curve left the x-axis. Pull slightly back down.", "caution");
        reportAttempt({ kind: "curve_too_high", checkId: dragCheck.id, correct: false, summary: `Lifted c to ${core.formatNumber(snapped)} (above x-axis)` });
      }
    }
    syncNav();
  }

  let renderer = null;
  let storyStage = null;
  let storyBeatIdx = 0;
  let storyPaused = false;
  let storyAutoTimer = 0;
  let storyReqSeq = 0;
  let storyPinsLayer = el("div", "st-pins");
  stage.append(storyPinsLayer);

  const storyCaptionBar = el("div", "st-caption-box");
  storyCaptionBar.hidden = true;
  const storyBadge = el("span", "st-honesty-badge");
  const storyCaptionText = el("p", "st-caption-text");
  storyCaptionBar.append(storyBadge, storyCaptionText);

  function clearStoryTimer() {
    if (storyAutoTimer) { clearTimeout(storyAutoTimer); storyAutoTimer = 0; }
  }
  function paintStoryPins(hotspots = []) {
    storyPinsLayer.replaceChildren();
    const node = activeNode();
    if (node.scene.kind !== "story_stage") return;
    for (const h of hotspots) {
      const b = el("button", "st-pin-btn");
      b.type = "button";
      b.style.left = `${h.x}px`;
      b.style.top = `${h.y}px`;
      b.setAttribute("aria-label", `Inspect ${h.label}`);
      b.onclick = () => {
        sceneState.activePlaceId = h.id;
        storyStage?.updateState({ activePlaceId: h.id });
        const note = node.scene.placeNotes?.[h.id];
        if (note) {
          openInfoCard(note.title, note.text, [note.citation, node.scene.mapAttribution].filter(Boolean).join(" · "));
        }
        const mapCheck = (node.checks || []).find((c) => c.type === "map_tap");
        if (mapCheck) {
          const res = core.scoreCheck(mapCheck, h.id, sceneState);
          checkStates.set(mapCheck.id, res);
          showFeedback(res.message, res.correct ? "good" : "caution");
          if (res.correct) reportAttempt({ kind: "check_correct", checkId: mapCheck.id, correct: true, summary: `Revisited ${h.label} on the map` });
          else reportAttempt({ kind: "check_wrong", checkId: mapCheck.id, correct: false, summary: `Tapped ${h.label} — looking for another stop`, tutorNote: res.message });
          syncNav();
        }
        tutor.refreshContext();
      };
      storyPinsLayer.append(b);
    }
  }
  async function showStoryBeat(idx, autoAdvance = false, opts = {}) {
    root.classList.remove("has-story");
    clearStoryTimer();
    const mySeq = ++storyReqSeq;
    const node = activeNode();
    if (node.scene.kind !== "story_stage") return;
    const beats = node.scene.beats || [];
    if (!beats.length) return;
    storyBeatIdx = Math.max(0, Math.min(beats.length - 1, idx));
    const beat = beats[storyBeatIdx];
    sceneState.beatIndex = storyBeatIdx;
    sceneState.beatId = beat.id;
    sceneState.beatLayer = beat.layer;
    if (beat.layer !== "map") sceneState.activePlaceId = null;
    let liveCaption = beat.caption || "";
    if (beat.layer === "cross_section" && sceneState.crossSection?.vegetation && sceneState.crossSection.vegetation !== (beat.crossSection?.vegetation || "barren")) {
      const cs = sceneState.crossSection;
      const rain = cs.rainMm ?? 75;
      const info = core.watershedCompareInfo(rain, cs);
      const vegWord = cs.vegetation === "dense" ? "Dense vegetation" : cs.vegetation === "sparse" ? "Sparse plants" : "Bare soil";
      liveCaption = `${vegWord} under ${rain} mm/hr rain: ${info.infiltration} mm/hr soaks in, cutting runoff to ${info.runoff} mm/hr.`;
    }
    sceneState.beatCaption = liveCaption;
    sceneState.beatBadge = beat.badge || "";
    storyBadge.textContent = beat.badge || (beat.layer === "reveal_3d" ? "3D Spatial Reveal · World3D" : beat.layer === "map" ? "Real map · Natural Earth 1:10m" : beat.layer === "cross_section" ? "Simplified model · Illustrative units" : "Illustrated reconstruction");
    storyCaptionText.textContent = liveCaption;
    storyCaptionBar.hidden = false;
    if (userInteracted && beat.soundEffect) playSfx(beat.soundEffect);
    if (storyBeatIdx > 0 && !tempActivity) {
      rewardMicroXp(`beat:${node.id}:${beat.id}`, 5, "+5 XP", root.clientWidth * 0.5, Math.max(150, root.clientHeight * 0.25), null);
    }

    // Purposeful 3D spatial reveal inside a story lesson (uses Phaser World3D or 2D fallback!).
    if (beat.layer === "reveal_3d") {
      stage.querySelector(".st-svg")?.setAttribute("hidden", "true");
      storyPinsLayer.hidden = true;
      stage.querySelector(".aimers3d-canvas")?.removeAttribute("hidden");
      stage.querySelector(".aimers3d-fallback-svg")?.removeAttribute("hidden");
      labelLayer.hidden = false;
      hotspotLayer.hidden = false;
      if (renderer.mode === "phaser-world3d") {
        renderer.setSuspended?.(false);
        await renderer.setScene({
          kind: "story_reveal_3d",
          mapId: beat.mapId || "gujarat-salt-march",
          highlightPlaceId: beat.highlightPlaceId || "dandi",
          motionPreset: "reveal_3d",
          camera: { pos: [0.9, 3.6, 8.2], target: [0, 0.15, 0.1], fov: 40, revealFrom: [1.8, 5.2, 12.2] },
        }, accent.name, sceneState, { reveal: true, animate: !reducedMotion && !lowPower });
      } else {
        // WebGL-free / low-power fallback: render clean attributed map with complete route!
        stage.querySelector(".st-svg")?.removeAttribute("hidden");
        stage.querySelector(".aimers3d-canvas")?.setAttribute("hidden", "true");
        stage.querySelector(".aimers3d-fallback-svg")?.setAttribute("hidden", "true");
        labelLayer.hidden = true;
        hotspotLayer.hidden = true;
        if (!storyStage) {
          storyStage = createStoryStage(stage, { reducedMotion: true, isPaused: () => true, onHotspots: paintStoryPins });
        }
        await storyStage.setBeat({ ...beat, layer: "map", camera: { mode: "focus" }, routeProgress: [0, 1] }, accent.hex, sceneState, { forceAnimate: false });
      }
      buildDock();
      syncNav();
      tutor.refreshContext();
      return;
    }

    stage.querySelector(".st-svg")?.removeAttribute("hidden");
    stage.querySelector(".aimers3d-canvas")?.setAttribute("hidden", "true");
    stage.querySelector(".aimers3d-fallback-svg")?.setAttribute("hidden", "true");
    renderer.setSuspended?.(true);
    labelLayer.hidden = true;
    hotspotLayer.hidden = true;
    storyPinsLayer.hidden = false;
    if (!storyStage) {
      storyStage = createStoryStage(stage, {
        reducedMotion: reducedMotion || lowPower,
        isPaused: () => storyPaused,
        onHotspots: paintStoryPins,
      });
    }
    storyStage.setReducedMotion(reducedMotion || lowPower);
    buildDock();
    syncNav();
    tutor.refreshContext();
    try {
      await storyStage.setBeat(beat, accent.hex, sceneState, opts);
    } catch {
      if (mySeq !== storyReqSeq) return;
      storyCaptionText.textContent = `${beat.caption || ""} (Map asset unavailable offline.)`.trim();
      return;
    }
    if (mySeq !== storyReqSeq || activeNode().scene.kind !== "story_stage") return;
    if (autoAdvance && !storyPaused && !reducedMotion && !lowPower && storyBeatIdx < beats.length - 1) {
      storyAutoTimer = setTimeout(() => showStoryBeat(storyBeatIdx + 1, true), (beat.durationMs || 2600) + 1200);
    }
  }
  function createActiveRenderer() {
    if (renderer) renderer.dispose();
    labelLayer.replaceChildren();
    hotspotLayer.replaceChildren();
    hotspotMap.clear();
    const callbacks = {
      lowPower, reducedMotion,
      onLabels: paintLabelsAndTargets,
      onCurveDrag: (deltaC) => applyCurveC(Number(sceneState.c ?? 0) + deltaC),
      onMeshTap: (ht) => {
        if (ht.kind === "atom") onTapAtom(ht);
        else if (ht.kind === "tap_point") onTapContactPoint(ht);
      },
      onContextLost: () => {
        webglAvailable = false;
        createActiveRenderer();
        syncScene(false);
      },
    };
    if (webglAvailable && !lowPower && !forceFallback) {
      if (requestedEngine === "phaser-world3d" && phaserFactory) {
        try { renderer = phaserFactory(stage, callbacks); }
        catch { renderer = createWebGLRenderer(stage, callbacks); }
      } else {
        try { renderer = createWebGLRenderer(stage, callbacks); }
        catch { webglAvailable = false; renderer = createFallbackRenderer(stage, callbacks); }
      }
    } else {
      renderer = createFallbackRenderer(stage, callbacks);
    }
    stage.append(vignette, labelLayer, hotspotLayer);
  }
  createActiveRenderer();

  // Measure real touch/pointer-to-next-paint responsiveness across all engines.
  root.addEventListener("pointerdown", () => {
    const t0 = performance.now();
    requestAnimationFrame(() => { lastTouchLatencyMs = Number((performance.now() - t0).toFixed(2)); });
  }, { passive: true });

  function syncScene(reveal = false) {
    const node = activeNode();
    if (node.scene.kind === "story_stage") {
      root.classList.add("has-story");
      stage.querySelector(".aimers3d-canvas")?.setAttribute("hidden", "true");
      stage.querySelector(".aimers3d-fallback-svg")?.setAttribute("hidden", "true");
      labelLayer.hidden = true;
      hotspotLayer.hidden = true;
      storyPinsLayer.hidden = false;
      storyCaptionBar.hidden = false;
      if (reveal) {
        storyBeatIdx = 0;
        storyPaused = reducedMotion || lowPower;
      }
      showStoryBeat(storyBeatIdx, !storyPaused, { forceAnimate: false });
      return;
    }
    root.classList.remove("has-story");
    clearStoryTimer();
    if (storyStage) { storyStage.stopAnim(); storyStage.dispose(); storyStage = null; }
    storyPinsLayer.replaceChildren();
    storyPinsLayer.hidden = true;
    storyCaptionBar.hidden = true;
    stage.querySelector(".aimers3d-canvas")?.removeAttribute("hidden");
    stage.querySelector(".aimers3d-fallback-svg")?.removeAttribute("hidden");
    renderer.setSuspended?.(false);
    labelLayer.hidden = false;
    hotspotLayer.hidden = false;
    renderer.setScene(node.scene, tempActivity?.accent || lessonDoc.accent, sceneState, {
      reveal, animate: !reducedMotion && !lowPower, clearEffects: reveal,
    });
    updateLiveChip(node);
  }

  // ---------- Inline Scene Controls (zero card stacks!) ----------
  function openSubscriptCompare(formula) {
    compareOverlayReturn = { coeffs: sceneState.coeffs.slice() };
    sceneState.compareSideBySide = true;
    renderer.updateState(sceneState);
    updateLiveChip(activeNode());
    promptTitle.textContent = "Same formula, different substance";
    promptLine.textContent = `Changing the subscript adds an extra oxygen atom — turning water (H₂O) into peroxide (H₂O₂).`;
    showFeedback(`Keep ${formula} locked. Add whole molecules using + instead.`, "caution");
    buildDock();
    syncNav();
    reportAttempt({ kind: "subscript_attempt", formula, correct: false, summary: `Tapped subscript in ${formula} — compared H₂O vs H₂O₂` });
  }

  function closeSubscriptCompare() {
    sceneState.compareSideBySide = false;
    if (compareOverlayReturn) {
      sceneState.coeffs = compareOverlayReturn.coeffs.slice();
      compareOverlayReturn = null;
    }
    const node = activeNode();
    refreshDerived(node);
    renderer.updateState(sceneState);
    fillTitle(promptTitle, node.title, node.titleEmphasis);
    promptLine.textContent = node.body || "";
    showFeedback("");
    updateLiveChip(node);
    buildDock();
    syncNav();
  }

  function buildEquationStrip(node) {
    const sc = node.scene;
    const all = [...sc.reactants, ...sc.products];
    const maxC = sc.maxCoefficient || 6;
    const strip = el("div", "p3-eq-strip");

    const onChange = () => {
      refreshDerived(node);
      renderer.updateState(sceneState);
      updateLiveChip(node);
      // Rebuild numbers inline smoothly.
      all.forEach((_, idx) => {
        const num = strip.querySelector(`[data-c-idx="${idx}"]`);
        if (num) num.textContent = String(sceneState.coeffs[idx]);
        const dec = strip.querySelector(`[data-dec-idx="${idx}"]`);
        const inc = strip.querySelector(`[data-inc-idx="${idx}"]`);
        if (dec) dec.disabled = sceneState.coeffs[idx] <= 1;
        if (inc) inc.disabled = sceneState.coeffs[idx] >= maxC;
      });
      const balCheck = (node.checks || []).find((c) => c.type === "equation_balance");
      if (sceneState.simplest) {
        if (!pulseFired.has(node.id)) {
          pulseFired.add(node.id);
          renderer.triggerPulse("balance", [0, 0.15, 0]);
        }
        showFeedback(balCheck?.feedback || "Balanced! Every atom matches.", "good");
        if (balCheck) {
          checkStates.set(balCheck.id, { correct: true, status: "balanced_simplest" });
          reportAttempt({ kind: "check_correct", checkId: balCheck.id, correct: true, summary: `Balanced ${sceneState.coeffs.join(", ")}` });
        }
      } else if (sceneState.balanced) {
        pulseFired.delete(node.id);
        showFeedback(`Balanced — divide every number by ${sceneState.gcd} for the smallest whole numbers.`, "caution");
        reportAttempt({ kind: "balance_non_minimal", checkId: balCheck?.id, correct: false, summary: "Balanced non-minimal ratio" });
      } else {
        pulseFired.delete(node.id);
        showFeedback("");
        if (balCheck) checkStates.set(balCheck.id, { correct: false, status: "unbalanced" });
      }
      syncNav();
    };

    all.forEach((formula, idx) => {
      if (idx > 0) strip.append(el("span", "p3-eq-op", idx === sc.reactants.length ? "→" : "+"));
      const sp = el("div", "p3-species");
      const fRow = el("div", "p3-formula-row");
      const coeffNum = el("span", "p3-coeff-num", String(sceneState.coeffs[idx]));
      coeffNum.dataset.cIdx = String(idx);
      fRow.append(coeffNum);
      core.tokenizeFormula(formula).forEach((tok) => {
        fRow.append(el("span", "", tok.symbol));
        if (tok.subscript !== null) {
          const subTxt = core.formatSubscripts(String(tok.subscript));
          if (sc.showSubscriptTrap) {
            const subBtn = el("button", "p3-sub-btn", subTxt);
            subBtn.type = "button";
            subBtn.setAttribute("aria-label", `Subscript ${tok.subscript} in ${core.formatSubscripts(formula)} (locked)`);
            subBtn.onclick = () => openSubscriptCompare(core.formatSubscripts(formula));
            fRow.append(subBtn);
          } else {
            fRow.append(el("sub", "", String(tok.subscript)));
          }
        }
      });

      const pair = el("div", "p3-stepper-pair");
      const dec = el("button", "p3-step-btn", "−");
      dec.type = "button";
      dec.dataset.decIdx = String(idx);
      dec.setAttribute("aria-label", `Remove one ${core.formatSubscripts(formula)} molecule`);
      dec.disabled = sceneState.coeffs[idx] <= 1;
      dec.onclick = () => { if (userInteracted) playSfx("select"); sceneState.coeffs[idx] = Math.max(1, sceneState.coeffs[idx] - 1); onChange(); };

      const inc = el("button", "p3-step-btn", "+");
      inc.type = "button";
      inc.dataset.incIdx = String(idx);
      inc.setAttribute("aria-label", `Add one ${core.formatSubscripts(formula)} molecule`);
      inc.disabled = sceneState.coeffs[idx] >= maxC;
      inc.onclick = () => { if (userInteracted) playSfx("chem_pop", { combo: sceneState.coeffs[idx] }); sceneState.coeffs[idx] = Math.min(maxC, sceneState.coeffs[idx] + 1); onChange(); };
      pair.append(dec, inc);
      sp.append(fRow, pair);
      strip.append(sp);
    });
    dock.append(strip);
  }

  function buildDock() {
    dock.replaceChildren();
    dock.append(feedbackEl);
    const node = activeNode();

    if (sceneState.compareSideBySide) {
      return;
    }

    if (node.scene.kind === "story_stage") {
      storyCaptionBar.hidden = false;
      dock.append(storyCaptionBar);
      const beats = node.scene.beats || [];
      const curBeat = beats[storyBeatIdx] || beats[0];
      if (beats.length > 1) {
        const ctrl = el("div", "st-controls");
        const bPrev = el("button", "p3-secondary-btn"); bPrev.type = "button"; bPrev.setAttribute("aria-label", "Previous moment"); bPrev.innerHTML = icon("chevron-left"); bPrev.disabled = storyBeatIdx === 0;
        bPrev.onclick = () => { storyPaused = true; showStoryBeat(storyBeatIdx - 1, false, { forceAnimate: false }); };

        const bPlay = el("button", "p3-secondary-btn", storyPaused ? "Play" : "Pause"); bPlay.type = "button";
        bPlay.onclick = () => {
          storyPaused = !storyPaused;
          if (!storyPaused) showStoryBeat(storyBeatIdx < beats.length - 1 ? storyBeatIdx + 1 : 0, true, { forceAnimate: false });
          else { clearStoryTimer(); storyStage?.stopAnim(); buildDock(); }
        };

        const bReplay = el("button", "p3-secondary-btn"); bReplay.type = "button"; bReplay.setAttribute("aria-label", "Replay moment"); bReplay.innerHTML = icon("rotate-ccw");
        bReplay.onclick = () => { storyPaused = false; showStoryBeat(storyBeatIdx, false, { forceAnimate: true }); };

        const bNextBeat = el("button", "p3-secondary-btn"); bNextBeat.type = "button"; bNextBeat.setAttribute("aria-label", "Next moment"); bNextBeat.innerHTML = icon("chevron-right"); bNextBeat.disabled = storyBeatIdx >= beats.length - 1;
        bNextBeat.onclick = () => { storyPaused = true; showStoryBeat(storyBeatIdx + 1, false, { forceAnimate: true }); };

        const meter = el("span", "st-beat-meter", `${storyBeatIdx + 1} / ${beats.length}`);
        ctrl.append(bPrev, bPlay, bReplay, meter, bNextBeat);
        dock.append(ctrl);
      }

      // Cross-section vegetation replay right inside the story!
      const vegToggle = (node.controls || []).find((c) => c.kind === "toggle" && c.param === "vegetation");
      if (curBeat?.layer === "cross_section" && vegToggle && Array.isArray(vegToggle.options)) {
        const curVeg = sceneState.crossSection?.vegetation || curBeat.crossSection?.vegetation || "barren";
        const row = el("div", "p3-toggle-row");
        vegToggle.options.forEach((opt) => {
          const val = String(opt.value);
          const active = curVeg === val;
          const b = el("button", "p3-pill-btn" + (active ? " is-selected" : ""), opt.label);
          b.type = "button";
          b.setAttribute("aria-pressed", String(active));
          b.onclick = () => {
            sceneState.crossSection = { ...(curBeat.crossSection || {}), vegetation: val };
            const baseRain = curBeat.crossSection?.rainMm ?? 75;
            const infoBare = core.watershedCompareInfo(baseRain, { ...(curBeat.crossSection || {}), vegetation: "barren" });
            const infoNow = core.watershedCompareInfo(baseRain, sceneState.crossSection);
            storyPaused = false;
            showStoryBeat(storyBeatIdx, false, { forceAnimate: true });
            const ch = (node.checks || []).find((c) => c.type === "drag_target" && c.param === "vegetation_diff");
            if (ch && infoBare.runoff - infoNow.runoff >= 5) {
              checkStates.set(ch.id, { correct: true, status: "understood" });
              showFeedback(ch.feedback, "good");
              reportAttempt({ kind: "check_correct", checkId: ch.id, correct: true, summary: `Replayed rain with ${val} vegetation: runoff dropped to ${infoNow.runoff} mm/hr` });
              syncNav();
            } else if (val === "barren") {
              showFeedback(`Replayed ${baseRain} mm/hr on bare soil — runoff rises sharply (${infoNow.runoff} mm/hr).`, "caution");
            }
          };
          row.append(b);
        });
        dock.append(row);
      }
    }

    if (node.scene.kind === "equation_stage" && node.action !== "tap" && (node.controls || []).some((c) => c.kind === "equation_coeffs")) {
      buildEquationStrip(node);
    } else if (node.scene.kind === "function_stage" && (node.scene.draggable || (node.controls || []).some((c) => c.kind === "slider"))) {
      if (!sceneState.tapContactMode) {
        const bar = el("div", "p3-nudge-bar");
        const down = el("button", "p3-step-btn", "↓");
        down.type = "button";
        down.setAttribute("aria-label", "Move parabola down");
        down.onclick = () => applyCurveC(Number(sceneState.c ?? 0) - 0.5);

        const sl = el("input", "p3-slider");
        sl.type = "range";
        sl.min = "-5";
        sl.max = "3.5";
        sl.step = "0.25";
        sl.value = String(sceneState.c ?? 0);
        sl.setAttribute("aria-label", "Move parabola vertically (c)");
        sl.oninput = () => applyCurveC(sl.value);

        const up = el("button", "p3-step-btn", "↑");
        up.type = "button";
        up.setAttribute("aria-label", "Move parabola up");
        up.onclick = () => applyCurveC(Number(sceneState.c ?? 0) + 0.5);

        bar.append(down, sl, up);
        dock.append(bar);
      }
      const toggleCtrl = (node.controls || []).find((c) => c.kind === "toggle" && c.param === "c");
      if (toggleCtrl && Array.isArray(toggleCtrl.options)) {
        const row = el("div", "p3-toggle-row");
        toggleCtrl.options.forEach((opt) => {
          const b = el("button", "p3-pill-btn", opt.label);
          b.type = "button";
          b.onclick = () => applyCurveC(Number(opt.value));
          row.append(b);
        });
        dock.append(row);
      }
    } else if (node.scene.kind === "watershed_stage") {
      if (sceneState.compareMode) {
        const vegToggle = (node.controls || []).find((c) => c.kind === "toggle" && c.param === "vegetation");
        if (vegToggle && Array.isArray(vegToggle.options)) {
          const row = el("div", "p3-toggle-row");
          vegToggle.options.forEach((opt) => {
            const val = String(opt.value);
            const active = sceneState.rightLandscape.vegetation === val;
            const b = el("button", "p3-pill-btn" + (active ? " is-selected" : ""), opt.label);
            b.type = "button";
            b.setAttribute("aria-pressed", String(active));
            b.onclick = () => {
              sceneState.rightLandscape = {
                ...sceneState.rightLandscape,
                vegetation: val,
                label: val === "dense" ? "Vegetated" : val === "sparse" ? "Sparse plants" : "Bare slope",
              };
              sceneState.changedRight = true;
              refreshDerived(node);
              renderer.updateState(sceneState);
              updateLiveChip(node);
              const ch = (node.checks || []).find((c) => c.type === "drag_target" && c.param === "vegetation_diff");
              if (ch) {
                const diff = sceneState.leftInfo.runoff - sceneState.rightInfo.runoff;
                if (diff > 5) {
                  checkStates.set(ch.id, { correct: true, status: "understood" });
                  renderer.triggerPulse("balance", [0, 0, 0]);
                  showFeedback(ch.feedback, "good");
                  reportAttempt({ kind: "check_correct", checkId: ch.id, correct: true, summary: `Changed vegetation to ${val}; runoff dropped by ${diff.toFixed(1)} mm/hr` });
                }
              }
              buildDock();
              syncNav();
            };
            row.append(b);
          });
          dock.append(row);
        }
      }
      if (!sceneState.compareMode || (node.controls || []).some((c) => c.kind === "slider" && c.param === "rainfall")) {
        const bar = el("div", "p3-nudge-bar");
        const less = el("button", "p3-step-btn", "−");
        less.type = "button";
        less.setAttribute("aria-label", "Decrease rainfall");
        const sl = el("input", "p3-slider");
        sl.type = "range"; sl.min = "0"; sl.max = "120"; sl.step = "5"; sl.value = String(sceneState.rainfall ?? 15);
        sl.setAttribute("aria-label", "Rainfall in mm per hour");
        const more = el("button", "p3-step-btn", "+");
        more.type = "button";
        more.setAttribute("aria-label", "Increase rainfall");
        const applyRain = (val) => {
          sceneState.rainfall = Math.max(0, Math.min(120, Number(val)));
          sl.value = String(sceneState.rainfall);
          refreshDerived(node);
          renderer.updateState(sceneState);
          updateLiveChip(node);
          const ch = (node.checks || []).find((c) => c.type === "drag_target" && c.param === "rainfall");
          if (ch) {
            const res = core.scoreCheck(ch, sceneState.rainfall, sceneState);
            checkStates.set(ch.id, res);
            if (res.correct) showFeedback(res.message, "good");
          }
          syncNav();
        };
        less.onclick = () => applyRain(sceneState.rainfall - 10);
        more.onclick = () => applyRain(sceneState.rainfall + 10);
        sl.oninput = () => applyRain(sl.value);
        bar.append(less, sl, more);
        dock.append(bar);
      }
    } else if (node.scene.kind === "timeline_stage") {
      if ((node.checks || []).some((c) => c.type === "sequence_order")) {
        const row = el("div", "p3-seq-chips");
        const events = node.scene.events || [];
        events.forEach((ev, idx) => {
          const b = el("button", "p3-pill-btn", ev.label);
          b.type = "button";
          b.disabled = sceneState.sequence.includes(idx);
          b.onclick = () => {
            if (sceneState.sequence.includes(idx)) return;
            sceneState.sequence.push(idx);
            b.disabled = true;
            renderer.updateState(sceneState);
            const ch = (node.checks || []).find((c) => c.type === "sequence_order");
            if (sceneState.sequence.length === events.length && ch) {
              const res = core.scoreCheck(ch, sceneState.sequence, sceneState);
              checkStates.set(ch.id, res);
              showFeedback(res.message, res.correct ? "good" : "caution");
              if (res.correct) {
                renderer.triggerPulse("balance", [0, -0.5, 0]);
                reportAttempt({ kind: "check_correct", checkId: ch.id, correct: true, summary: "Placed timeline events in order" });
              } else {
                reportAttempt({ kind: "check_wrong", checkId: ch.id, correct: false, summary: "Timeline events out of chronological order", tutorNote: ch.hint });
                buildDock();
              }
              syncNav();
            }
          };
          row.append(b);
        });
        if (sceneState.sequence.length > 0 && !areChecksDone(node)) {
          const resetSeq = el("button", "p3-secondary-btn", "Reset");
          resetSeq.type = "button";
          resetSeq.onclick = () => {
            sceneState.sequence = [];
            showFeedback("");
            renderer.updateState(sceneState);
            buildDock();
            syncNav();
          };
          row.append(resetSeq);
        }
        dock.append(row);
      }
    }

    // Evidence selection + own-words reasoning (History Salt March & evidence-based checks).
    const evReasonCheck = (node.checks || []).find((c) => c.type === "evidence_reason");
    if (evReasonCheck && !tempActivity) {
      const evRow = el("div", "p3-ev-chips");
      evReasonCheck.evidenceOptions.forEach((opt) => {
        const picked = (sceneState.selectedEvidence || []).includes(opt.id);
        const b = el("button", "p3-pill-btn" + (picked ? " is-selected" : ""), opt.label);
        b.type = "button";
        b.setAttribute("aria-pressed", String(picked));
        b.onclick = () => {
          const list = new Set(sceneState.selectedEvidence || []);
          if (list.has(opt.id)) list.delete(opt.id); else list.add(opt.id);
          sceneState.selectedEvidence = [...list];
          b.classList.toggle("is-selected", list.has(opt.id));
          b.setAttribute("aria-pressed", String(list.has(opt.id)));
        };
        evRow.append(b);
      });
      dock.append(evRow);
      const form = el("form", "p3-reason-form");
      const inp = el("input");
      inp.type = "text";
      inp.placeholder = "Explain why in your own words…";
      inp.maxLength = 260;
      inp.setAttribute("aria-label", evReasonCheck.prompt);
      const send = el("button", "p3-primary-btn", "Check"); send.type = "submit";
      form.append(inp, send);
      form.onsubmit = (e) => {
        e.preventDefault();
        const res = core.scoreCheck(evReasonCheck, { evidenceIds: sceneState.selectedEvidence || [], text: inp.value }, sceneState);
        checkStates.set(evReasonCheck.id, res);
        showFeedback(res.message, res.correct ? "good" : "caution");
        if (res.correct) {
          renderer.triggerPulse("balance", [0, 0.2, 0]);
          reportAttempt({ kind: "check_correct", checkId: evReasonCheck.id, correct: true, summary: "Supported reasoning with matching source evidence" });
        } else {
          reportAttempt({
            kind: "check_wrong", checkId: evReasonCheck.id, correct: false,
            summary: !res.evidenceOk ? "Selected evidence did not match the source link" : "Reasoning needs one stronger connection to the sources",
            tutorNote: res.message,
          });
        }
        syncNav();
      };
      dock.append(form);
    }

    // Legacy aimers-3d-v1 check controls (only rendered when an older v1 lesson declares them).
    const choiceCheck = (node.checks || []).find((c) => c.type === "choice");
    if (choiceCheck && !tempActivity) {
      const row = el("div", "p3-seq-chips");
      choiceCheck.options.forEach((label, idx) => {
        const b = el("button", "p3-pill-btn", label);
        b.type = "button";
        b.onclick = () => {
          const res = core.scoreCheck(choiceCheck, idx, sceneState);
          checkStates.set(choiceCheck.id, res);
          showFeedback(res.message, res.correct ? "good" : "caution");
          reportAttempt({ kind: res.correct ? "check_correct" : "check_wrong", checkId: choiceCheck.id, correct: res.correct, summary: label.slice(0, 80) });
          syncNav();
        };
        row.append(b);
      });
      dock.append(row);
    }
    const numCheck = (node.checks || []).find((c) => c.type === "numeric");
    if (numCheck && !tempActivity) {
      const form = el("form", "p3-reason-form");
      const inp = el("input");
      inp.type = "number"; inp.step = "any"; inp.placeholder = numCheck.prompt;
      inp.setAttribute("aria-label", numCheck.prompt);
      const send = el("button", "p3-primary-btn", "Check"); send.type = "submit";
      form.append(inp, send);
      form.onsubmit = (e) => {
        e.preventDefault();
        const res = core.scoreCheck(numCheck, inp.value, sceneState);
        checkStates.set(numCheck.id, res);
        showFeedback(res.message, res.correct ? "good" : "caution");
        syncNav();
      };
      dock.append(form);
    }

    // Optional natural-language reasoning bar (compact 1-line floating input!).
    const reasonCheck = (node.checks || []).find((c) => c.type === "reason");
    if (reasonCheck && !tempActivity) {
      const form = el("form", "p3-reason-form");
      const inp = el("input");
      inp.type = "text";
      inp.placeholder = "Explain in your own words…";
      inp.maxLength = 240;
      inp.setAttribute("aria-label", reasonCheck.prompt);
      const send = el("button", "p3-primary-btn", "Check");
      send.type = "submit";
      form.append(inp, send);
      form.onsubmit = (e) => {
        e.preventDefault();
        const res = core.scoreCheck(reasonCheck, inp.value, sceneState);
        checkStates.set(reasonCheck.id, res);
        showFeedback(res.message, res.correct ? "good" : "caution");
        if (res.correct) {
          renderer.triggerPulse("balance", [0, 0.2, 0]);
          reportAttempt({ kind: "check_correct", checkId: reasonCheck.id, correct: true, summary: "Explained concept in own words" });
        } else {
          reportAttempt({ kind: "check_wrong", checkId: reasonCheck.id, correct: false, summary: "Reasoning needs one more idea" });
        }
        syncNav();
      };
      dock.append(form);
    }
  }

  function renderNode(reveal = false) {
    const node = activeNode();
    compareOverlayReturn = null;
    modelNoteCard.hidden = true;
    fillTitle(promptTitle, node.title, node.titleEmphasis);
    promptLine.textContent = node.body || "";
    const existingGood = (node.checks || []).find((c) => checkStates.get(c.id)?.correct);
    showFeedback(existingGood ? existingGood.feedback : "", existingGood ? "good" : "");
    buildDock();
    syncScene(reveal);
    syncNav();
    tutor.refreshContext();
    if (reveal && userInteracted && node.soundEffect && node.scene.kind !== "story_stage") playSfx(node.soundEffect);
    if (!preview && !tempActivity) options.onProgress?.({ slideNo: nodeIndex + 1, total: lessonDoc.nodes.length, done: lessonFinished });
  }

  function enterMiniActivity(activity) {
    if (core.validateMiniActivity(activity).length) return;
    if (!tempActivity) {
      savedSnapshot = {
        nodeIndex,
        storyBeatIdx,
        storyPaused,
        compareOverlayReturn: compareOverlayReturn ? { coeffs: compareOverlayReturn.coeffs.slice() } : null,
        sceneState: { ...sceneState, tappedIds: new Set(sceneState.tappedIds || []), coeffs: sceneState.coeffs?.slice(), sequence: sceneState.sequence?.slice(), crossSection: sceneState.crossSection ? { ...sceneState.crossSection } : null },
        recentAttempt,
      };
    }
    tempActivity = activity;
    sceneState = initStateForNode(activity);
    renderNode(true);
    if (userInteracted && activity.soundEffect) playSfx(activity.soundEffect);
  }

  function exitMiniActivity() {
    if (!tempActivity) return;
    tempActivity = null;
    if (savedSnapshot) {
      nodeIndex = savedSnapshot.nodeIndex;
      storyBeatIdx = savedSnapshot.storyBeatIdx ?? 0;
      storyPaused = savedSnapshot.storyPaused ?? false;
      const savedCompare = savedSnapshot.compareOverlayReturn;
      sceneState = savedSnapshot.sceneState;
      // Restore directly to the student's intact equation rather than trapping them in compare mode.
      if (savedCompare?.coeffs) {
        sceneState.coeffs = savedCompare.coeffs.slice();
        sceneState.compareSideBySide = false;
      }
      recentAttempt = savedSnapshot.recentAttempt;
      savedSnapshot = null;
    }
    renderNode(false);
  }

  const tutor = createLessonTutor({
    host: root,
    preview,
    cloudClient: options.cloudClient || null,
    getContext: () => ({
      ...core.buildTutorContext(lessonDoc, nodeIndex, { sceneState, recentAttempt }),
      chapter_id: options.chapterId || null,
      part_id: options.partId || null,
    }),
    getMiniFallback: () => {
      const n = lessonDoc.nodes[nodeIndex];
      if (n.scene.kind === "equation_stage") return AimersToolRegistry.buildToolMiniActivity("science.molecule_group", { compareFormulas: ["H2O", "H2O2"] }).activity;
      if (n.scene.kind === "function_stage") return AimersToolRegistry.buildToolMiniActivity("maths.function_plot", { a: 1, b: 0, c: -4 }).activity;
      if (n.scene.kind === "watershed_stage") return AimersToolRegistry.buildToolMiniActivity("geography.runoff_compare", { rainfall: 75 }).activity;
      if (n.scene.kind === "story_stage" && lessonDoc.subject === "geography") return AimersToolRegistry.buildToolMiniActivity("geography.runoff_compare", { rainfall: 75 }).activity;
      if (n.scene.kind === "story_stage" && lessonDoc.subject === "history") return AimersToolRegistry.buildToolMiniActivity("history.route_reveal_3d", { mapId: "gujarat-salt-march", highlightPlaceId: "dandi" }).activity;
      return null;
    },
    onOpenMiniActivity: enterMiniActivity,
    onStateChange: ({ open, hasNudge }) => {
      tutorFab.setAttribute("aria-expanded", String(open));
      tutorFab.classList.toggle("has-nudge", hasNudge);
    },
  });

  tutorFab.onclick = () => tutor.toggle();
  powerBtn.onclick = () => {
    lowPower = !lowPower;
    reducedMotion = lowPower || matchMedia("(prefers-reduced-motion: reduce)").matches;
    syncPowerBtn();
    createActiveRenderer();
    syncScene(false);
  };
  resetBtn.onclick = () => {
    if (activeNode().scene.kind === "story_stage") {
      storyPaused = false;
      showStoryBeat(storyBeatIdx, false, { forceAnimate: true });
      return;
    }
    renderer.resetView();
  };

  prevBtn.onclick = () => {
    if (tempActivity) { exitMiniActivity(); return; }
    if (sceneState.compareSideBySide) { closeSubscriptCompare(); return; }
    if (nodeIndex > 0) {
      nodeIndex--;
      sceneState = initStateForNode(lessonDoc.nodes[nodeIndex]);
      renderNode(true);
    }
  };
  nextBtn.onclick = () => {
    if (tempActivity) { exitMiniActivity(); return; }
    if (sceneState.compareSideBySide) { closeSubscriptCompare(); return; }
    const node = lessonDoc.nodes[nodeIndex];
    if (!areChecksDone(node)) return;
    if (nodeIndex < lessonDoc.nodes.length - 1) {
      nodeIndex++;
      sceneState = initStateForNode(lessonDoc.nodes[nodeIndex]);
      renderNode(true);
    } else {
      lessonFinished = true;
      renderer.triggerPulse("balance", [0, 0.2, 0]);
      sessionXp += 30;
      const finAward = awardXp(30, { lessonId: lessonDoc.id, combo: bestCombo || 1 });
      syncHud({ xpBump: true, goalHit: finAward.goalJustHit });
      if (userInteracted) playSfx("fanfare");
      launchConfetti(root, { reducedMotion: reducedMotion || lowPower, count: 90 });
      showFeedback(preview ? "Preview complete — unpublished sample." : "Lesson complete!", "good");
      syncNav();
      showCelebration(finAward);
      if (!preview) options.onComplete?.({ lessonId: lessonDoc.id, total: lessonDoc.nodes.length, xp: sessionXp });
    }
  };

  sceneState = initStateForNode(lessonDoc.nodes[nodeIndex]);
  renderNode(true);

  // Lazy-load Phaser 4.3.0 + World3D ONLY when an engine-backed lesson requests it!
  if (requestedEngine === "phaser-world3d" && webglAvailable && !lowPower && !forceFallback && !phaserLoadAttempted) {
    phaserLoadAttempted = true;
    loadPhaserEngine()
      .then((mod) => {
        if (!root.isConnected) return;
        phaserFactory = mod.createPhaserEngine;
        createActiveRenderer();
        syncScene(false);
        root.dataset.aimersEngine = renderer.mode;
      })
      .catch((err) => { console.warn("Phaser engine fallback:", err); });
  }
  root.dataset.aimersEngine = renderer.mode;

  return {
    getState: () => ({
      nodeIndex,
      storyBeatIdx,
      storyPaused,
      engineMode: renderer.mode,
      themeId: AIMERS_THEME.id,
      registeredTools: AimersToolRegistry.listTools().map((t) => t.id),
      sfxEnabled: isSfxEnabled(),
      sessionXp,
      combo,
      bestCombo,
      lastTouchLatencyMs,
      isTemporaryActivity: Boolean(tempActivity),
      isCompareMode: Boolean(sceneState.compareSideBySide),
      lessonFinished,
      lowPower,
      reducedMotion,
      sceneState: { ...sceneState, tappedIds: [...(sceneState.tappedIds || [])] },
      rendererMetrics: renderer.getMetrics(),
      tutorOpen: tutor.isOpen(),
      tutorTurns: tutor.getTurns().length,
      tutorStatus: tutor.getProviderStatus(),
    }),
    openTutor: () => tutor.open(),
    closeTutor: () => tutor.close(),
    goToNode: (i) => {
      if (i >= 0 && i < lessonDoc.nodes.length) {
        tempActivity = null;
        nodeIndex = i;
        sceneState = initStateForNode(lessonDoc.nodes[i]);
        renderNode(true);
      }
    },
    dispose() {
      offSfxListener?.();
      root.classList.remove("has-story");
      clearStoryTimer();
      storyStage?.dispose();
      tutor.dispose();
      renderer.dispose();
      root.remove();
    },
  };
}
