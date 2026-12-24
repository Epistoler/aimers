// Interactive Practice (Duolingo-style) & Timed Test preview runner for demo3d.html.
// Uses original unpublished Class 10 sample questions (no production DB mutations).

import { icon } from "./icons.js";
import { playSfx, isSfxEnabled, toggleSfx, onSfxChange, unlockSfx } from "./aimers-sfx.js";
import { loadGamify, awardXp, levelForXp, getDailyGoal, spawnXpPop, launchConfetti } from "./aimers-gamify.js";

const SAMPLE_QUESTIONS = [
  {
    id: "q_sci_bal",
    subject: "Science · Ch. 1",
    qtype: "mcq",
    marks: 1,
    q: "Which balanced equation shows hydrogen reacting with oxygen to form water?",
    options: ["H₂ + O₂ → H₂O₂", "2 H₂ + O₂ → 2 H₂O", "H₂ + 2 O₂ → H₂O", "2 H₂ + 2 O₂ → 2 H₂O"],
    answer: 1,
    explain: "Coefficients keep water as H₂O while giving 4 H and 2 O atoms on both sides.",
  },
  {
    id: "q_math_disc",
    subject: "Mathematics · Ch. 4",
    qtype: "mcq",
    marks: 1,
    q: "When y = x² + c just touches the x-axis at a single point, what is c?",
    options: ["−4", "−1", "0", "+2"],
    answer: 2,
    explain: "At c = 0, the discriminant D = b² − 4ac = 0, so both roots meet at x = 0.",
  },
  {
    id: "q_hist_salt",
    subject: "History · Ch. 2",
    qtype: "mcq",
    marks: 1,
    q: "Why did Mahatma Gandhi pick salt as the symbol of the 1930 Civil Disobedience Movement?",
    options: [
      "Only coastal merchants bought it",
      "It was a basic daily need used by everyone and taxed under a colonial monopoly",
      "It was imported exclusively from Europe",
      "It was only used during festivals",
    ],
    answer: 1,
    explain: "Salt touched rich and poor kitchens alike, uniting diverse groups against an everyday tax.",
  },
  {
    id: "q_geo_runoff",
    subject: "Geography · Ch. 3",
    qtype: "mcq",
    marks: 1,
    q: "Under the same heavy rainfall, how does dense vegetation change surface runoff compared to bare soil?",
    options: [
      "It increases surface runoff and stops soaking",
      "It removes all rainfall before reaching soil",
      "It slows water and boosts soil infiltration, cutting surface runoff",
      "It has no effect on runoff",
    ],
    answer: 2,
    explain: "Leaves and roots break raindrop speed and open soil pores so more rain soaks underground.",
  },
  {
    id: "q_math_num",
    subject: "Mathematics · Ch. 4",
    qtype: "num",
    marks: 1,
    q: "For y = x² − 4, enter the positive x-intercept (root).",
    answer: 2,
    explain: "Setting x² − 4 = 0 gives x = ±2, so the positive x-intercept is 2.",
  },
  {
    id: "q_sci_sub_sa",
    subject: "Science · Ch. 1 · Short answer (2 marks)",
    qtype: "sa",
    marks: 2,
    q: "Explain briefly why we change coefficients instead of subscripts when balancing a chemical equation.",
    model: "Changing a subscript alters the chemical formula and creates a different substance (e.g. H₂O becomes H₂O₂). Changing a coefficient only adjusts the number of molecules while keeping each substance the same.",
    keywords: [["subscript", "formula", "identity", "different", "substance"], ["coefficient", "molecule", "number", "amount", "same"]],
    explain: "In live practice, AI grades your explanation against the teacher's rubric and shows what was right, what's missing, and a short tip.",
  },
];

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function mountQuizPreview(container, mode = "practice", options = {}) {
  const isTest = mode === "test";
  const qs = SAMPLE_QUESTIONS.slice();
  let idx = 0;
  let hearts = 5;
  let combo = 0;
  let bestCombo = 0;
  let sessionXp = 0;
  let picked = null;
  let checked = false;
  let numVal = "";
  let answers = {}; // for test mode
  let secsLeft = 300;
  let timer = 0;
  let done = false;

  const root = document.createElement("div");
  root.className = "qp-root" + (isTest ? " is-test" : "");
  container.replaceChildren(root);

  const reducedMotion = () => {
    try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
  };

  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  const sfxBtnHtml = () => `<button type="button" class="p3-icon-btn" data-qp-sfx aria-label="Toggle sound effects" aria-pressed="${isSfxEnabled()}">${icon(isSfxEnabled() ? "volume-2" : "volume-x")}</button>`;

  const offSfx = onSfxChange((on) => {
    const b = root.querySelector("[data-qp-sfx]");
    if (b) { b.setAttribute("aria-pressed", String(on)); b.innerHTML = icon(on ? "volume-2" : "volume-x"); }
  });

  function cleanup() {
    clearInterval(timer);
    offSfx?.();
  }

  function scoreOne(q, raw) {
    if (q.qtype === "num") {
      const n = Number(String(raw ?? "").trim().replace("−", "-"));
      return Number.isFinite(n) && Math.abs(n - q.answer) < 1e-6;
    }
    if (q.qtype === "sa") {
      const txt = String(raw ?? "").toLowerCase();
      return Array.isArray(q.keywords) && q.keywords.every(group => group.some(w => txt.includes(w)));
    }
    return Number(raw) === q.answer;
  }

  function renderSummary() {
    done = true;
    clearInterval(timer);
    let score = 0;
    const rows = qs.map((q) => {
      const val = answers[q.id];
      const ok = val !== undefined && val !== "" && scoreOne(q, val);
      if (ok) score++;
      const yours = val === undefined || val === "" ? "(blank)" : (q.qtype === "num" || q.qtype === "sa" ? val : q.options[Number(val)]);
      const right = q.qtype === "num" ? String(q.answer) : q.qtype === "sa" ? q.model : q.options[q.answer];
      return { q, ok, yours, right };
    });
    const pct = Math.round((score / qs.length) * 100);
    const bonus = isTest ? 25 + score * 5 : 20;
    sessionXp += bonus;
    const award = awardXp(bonus, { quizDone: true, combo: bestCombo || 1 });
    const g = award.state;
    const lvl = levelForXp(g.xp);
    const goal = getDailyGoal();
    const goalPct = Math.min(100, Math.round((g.todayXp / goal) * 100));
    playSfx("fanfare");
    launchConfetti(root, { reducedMotion: reducedMotion(), count: pct >= 60 ? 85 : 36 });

    root.innerHTML = `
      <header class="qp-top">
        <div class="qp-top-row">
          <button type="button" class="p3-icon-btn" data-qp-back aria-label="All previews">${icon("arrow-left")}</button>
          <div class="qp-prog"><i style="width:100%"></i></div>
          <span class="qp-stat is-xp">${icon("zap")} ${g.xp}</span>
          ${sfxBtnHtml()}
        </div>
      </header>
      <main class="qp-body" style="padding-bottom:48px;text-align:center;">
        <div class="p3-celeb-trophy" style="margin-top:8px">${icon("trophy")}</div>
        <p class="p3-celeb-kick">${isTest ? "TEST PREVIEW RESULT · UNPUBLISHED SAMPLE" : "PRACTICE PREVIEW COMPLETE · UNPUBLISHED SAMPLE"}</p>
        <h1 style="font:600 30px/1.1 Georgia,serif;margin:0 0 6px;">${pct >= 80 ? "Brilliantly done!" : pct >= 60 ? "Solid work!" : "Good warm-up!"}</h1>
        <p class="p3-celeb-sub">Level ${lvl.level} ${lvl.title} · Daily goal ${Math.min(g.todayXp, goal)} / ${goal} XP</p>
        <div class="p3-celeb-stats">
          <div><strong>${score}/${qs.length}</strong><span>${pct}% score</span></div>
          <div><strong>+${sessionXp}</strong><span>XP earned</span></div>
          <div><strong>${isTest ? fmtTime(Math.max(0, 300 - secsLeft)) : (bestCombo || 1) + "×"}</strong><span>${isTest ? "Time used" : "Best combo"}</span></div>
        </div>
        <div class="p3-celeb-goal"><div class="p3-celeb-goal-bar"><i style="width:${goalPct}%"></i></div></div>
        <div class="p3-celeb-actions" style="margin-bottom:14px;">
          <button type="button" class="p3-secondary-btn" data-qp-retry>${icon("rotate-ccw")} Try again</button>
          <button type="button" class="p3-primary-btn" data-qp-back>All previews</button>
        </div>
        <div class="qp-review-list">
          ${rows.map((r, i) => `<article class="qp-review-card ${r.ok ? "is-good" : "is-wrong"}">
            <strong>${i + 1}. ${esc(r.q.subject)} · ${r.ok ? "Correct" : "Review"}</strong>
            <p>${esc(r.q.q)}</p>
            <p><b>You:</b> ${esc(r.yours)} · <b>Correct:</b> ${esc(r.right)}</p>
            <p>${esc(r.q.explain)}</p>
          </article>`).join("")}
        </div>
      </main>`;
    root.querySelectorAll("[data-qp-back]").forEach((b) => { b.onclick = () => { playSfx("select"); cleanup(); options.onBack?.(); }; });
    root.querySelector("[data-qp-sfx]").onclick = () => { unlockSfx(); toggleSfx(); };
    root.querySelector("[data-qp-retry]").onclick = () => {
      playSfx("select");
      idx = 0; hearts = 5; combo = 0; bestCombo = 0; sessionXp = 0;
      picked = null; checked = false; numVal = ""; answers = {}; secsLeft = 300; done = false;
      if (isTest) startTimer();
      renderQuestion();
    };
  }

  function startTimer() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (done) return;
      secsLeft--;
      const el = root.querySelector("[data-qp-timer]");
      if (el) {
        el.innerHTML = `${icon("timer")} ${fmtTime(Math.max(0, secsLeft))}`;
        el.classList.toggle("is-low", secsLeft <= 60);
      }
      if (secsLeft <= 0) renderSummary();
    }, 1000);
  }

  function renderQuestion() {
    const q = qs[idx];
    const g = loadGamify();
    const curVal = isTest ? answers[q.id] : (q.qtype === "num" || q.qtype === "sa" ? numVal : picked);
    const pct = Math.round(((idx + (checked && !isTest ? 1 : 0)) / qs.length) * 100);
    const okNow = checked ? scoreOne(q, curVal) : false;

    const inputHtml = q.qtype === "num"
      ? `<input class="qp-num" type="text" inputmode="decimal" autocomplete="off" placeholder="Enter a number" value="${esc(curVal ?? "")}" ${checked && !isTest ? "disabled" : ""} aria-label="Numeric answer">`
      : q.qtype === "sa"
      ? `<textarea class="qp-num" rows="4" style="min-height:110px;resize:vertical;text-align:left;" placeholder="Write your answer in your own words…" ${checked && !isTest ? "disabled" : ""} aria-label="Written answer">${esc(curVal ?? "")}</textarea>`
      : `<div class="qp-opts">${q.options.map((opt, i) => {
          let cls = "qp-opt";
          if (!isTest && checked) {
            if (i === q.answer) cls += " is-good";
            else if (i === Number(curVal)) cls += " is-wrong";
          } else if (curVal !== undefined && curVal !== null && Number(curVal) === i) {
            cls += " is-picked";
          }
          return `<button type="button" class="${cls}" data-qp-opt="${i}" ${checked && !isTest ? "disabled" : ""}>
            <span class="qp-key">${"ABCD"[i]}</span><span>${esc(opt)}</span>
          </button>`;
        }).join("")}</div>`;

    const palHtml = isTest ? `<div class="qp-pal" aria-label="Question palette">${qs.map((item, k) => {
      const doneItem = answers[item.id] !== undefined && String(answers[item.id]).trim() !== "";
      return `<button type="button" class="${doneItem ? "is-done" : ""} ${k === idx ? "is-cur" : ""}" data-qp-jump="${k}">${k + 1}</button>`;
    }).join("")}</div>` : "";

    let drawerHtml = "";
    if (!isTest && checked) {
      drawerHtml = `<div class="qp-drawer ${okNow ? "is-good" : "is-wrong"}" role="status">
        <div class="qp-drawer-inner">
          <div class="qp-drawer-msg">
            <strong>${okNow ? (combo >= 3 ? `On fire! ${combo}× combo` : "Nicely done!") : "Not quite — keep going!"}</strong>
            <p>${esc(q.explain)}${q.model ? ` Model answer: ${esc(q.model)}` : ""}</p>
          </div>
          <button type="button" class="qp-cta" data-qp-next>${idx === qs.length - 1 ? "See summary" : "Continue"}</button>
        </div>
      </div>`;
    } else if (!isTest) {
      const ready = q.qtype === "num" || q.qtype === "sa" ? String(numVal).trim() !== "" : picked !== null;
      drawerHtml = `<div class="qp-drawer"><div class="qp-drawer-inner">
        <button type="button" class="qp-cta" data-qp-check ${ready ? "" : "disabled"}>Check</button>
      </div></div>`;
    } else {
      const answeredCount = qs.filter((item) => answers[item.id] !== undefined && String(answers[item.id]).trim() !== "").length;
      drawerHtml = `<div class="qp-drawer"><div class="qp-drawer-inner">
        <div style="display:flex;justify-content:space-between;font-size:12px;color:#c9c0ad;">
          <span>Autosaved · ${answeredCount}/${qs.length} answered</span><span>Quiet test mode</span>
        </div>
        <button type="button" class="qp-cta" data-qp-test-next>${idx === qs.length - 1 ? "Submit test" : "Next question"}</button>
      </div></div>`;
    }

    root.innerHTML = `
      <header class="qp-top">
        <div class="qp-top-row">
          <button type="button" class="p3-icon-btn" data-qp-back aria-label="All previews">${icon("arrow-left")}</button>
          <div class="qp-prog"><i style="width:${isTest ? Math.round(((idx + 1) / qs.length) * 100) : pct}%"></i></div>
          ${isTest
            ? `<span class="qp-stat is-timer ${secsLeft <= 60 ? "is-low" : ""}" data-qp-timer>${icon("timer")} ${fmtTime(secsLeft)}</span>`
            : `<span class="qp-stat is-heart">${icon("heart")} ${hearts}</span><span class="qp-stat is-xp">${icon("zap")} ${g.xp}</span>`}
          ${sfxBtnHtml()}
        </div>
        ${palHtml}
      </header>
      <main class="qp-body">
        <p class="qp-tag">${isTest ? `Test preview · Q${idx + 1}/${qs.length}` : `Practice preview · ${idx + 1}/${qs.length}`} · ${esc(q.subject)}</p>
        <h1 class="qp-q">${esc(q.q)}</h1>
        ${inputHtml}
      </main>
      ${drawerHtml}`;

    root.querySelector("[data-qp-back]").onclick = () => { playSfx("select"); cleanup(); options.onBack?.(); };
    root.querySelector("[data-qp-sfx]").onclick = () => { unlockSfx(); toggleSfx(); };

    root.querySelectorAll("[data-qp-opt]").forEach((btn) => {
      btn.onclick = () => {
        unlockSfx();
        playSfx("select");
        const val = Number(btn.dataset.qpOpt);
        if (isTest) { answers[q.id] = val; renderQuestion(); }
        else { picked = val; renderQuestion(); }
      };
    });

    const numInput = root.querySelector(".qp-num");
    if (numInput) {
      numInput.oninput = () => {
        if (isTest) answers[q.id] = numInput.value;
        else {
          numVal = numInput.value;
          const ck = root.querySelector("[data-qp-check]");
          if (ck) ck.disabled = numVal.trim() === "";
        }
      };
    }

    root.querySelectorAll("[data-qp-jump]").forEach((b) => {
      b.onclick = () => { unlockSfx(); playSfx("select"); idx = Number(b.dataset.qpJump); renderQuestion(); };
    });

    const checkBtn = root.querySelector("[data-qp-check]");
    if (checkBtn) {
      checkBtn.onclick = () => {
        unlockSfx();
        const raw = q.qtype === "num" || q.qtype === "sa" ? numVal : picked;
        checked = true;
        const ok = scoreOne(q, raw);
        answers[q.id] = raw;
        if (ok) {
          combo++;
          if (combo > bestCombo) bestCombo = combo;
          const pts = 15 + (combo >= 3 ? 5 : 0);
          sessionXp += pts;
          awardXp(pts, { combo });
          playSfx("correct", { combo });
          spawnXpPop(root, combo >= 3 ? `+${pts} XP · ${combo}×!` : `+${pts} XP`, { combo, x: root.clientWidth * 0.5, y: 120, silent: combo < 3 });
          launchConfetti(root, { reducedMotion: reducedMotion(), count: combo >= 3 ? 42 : 22 });
        } else {
          hearts = Math.max(1, hearts - 1);
          combo = 0;
          playSfx("wrong");
        }
        renderQuestion();
      };
    }

    const nextBtn = root.querySelector("[data-qp-next]");
    if (nextBtn) {
      nextBtn.onclick = () => {
        unlockSfx();
        playSfx("select");
        if (idx < qs.length - 1) {
          idx++; picked = null; numVal = ""; checked = false;
          renderQuestion();
        } else renderSummary();
      };
    }

    const testNext = root.querySelector("[data-qp-test-next]");
    if (testNext) {
      testNext.onclick = () => {
        unlockSfx();
        playSfx("select");
        if (idx < qs.length - 1) { idx++; renderQuestion(); }
        else renderSummary();
      };
    }
  }

  if (isTest) startTimer();
  renderQuestion();

  return {
    getState: () => ({ mode, idx, total: qs.length, hearts, combo, bestCombo, sessionXp, done, sfxEnabled: isSfxEnabled() }),
    dispose: cleanup,
  };
}
