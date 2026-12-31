/* AIMERS Adaptive Practice & Spaced Repetition (FSRS-4.5, zero dependencies).
 * Only practice questions and repetition adapt — the structured core lesson stays intact.
 * Safe for sandboxed CSP iframes (no eval, no network, no external libs) and Node require().
 */
(function (root) {
  "use strict";

  const DAY_MS = 24 * 60 * 60 * 1000;
  const RELEARN_MS = 10 * 60 * 1000;
  const FACTOR = 19 / 81;
  const DECAY = -0.5;
  const RATINGS = Object.freeze({ AGAIN: 1, HARD: 2, GOOD: 3, EASY: 4 });
  const DIFFICULTIES = Object.freeze(["easy", "standard", "hard"]);

  // Calibrated FSRS-4.5 weights tuned for school mastery cadence:
  // First Good -> ~1d, Second Good -> ~4d, Third Good -> ~12d, Fourth Good -> ~30d+.
  const DEFAULT_WEIGHTS = Object.freeze([
    0.4,   // w0: initial stability for Again (days)
    0.7,   // w1: initial stability for Hard (days)
    1.0,   // w2: initial stability for Good (days)
    4.0,   // w3: initial stability for Easy (days)
    5.0,   // w4: initial difficulty anchor
    1.0,   // w5: initial difficulty slope
    0.86,  // w6: difficulty delta per rating step
    0.02,  // w7: mean reversion toward D0(Good)
    1.35,  // w8: recall stability gain exponent
    0.14,  // w9: recall stability decay exponent
    0.95,  // w10: retrievability sensitivity on recall
    1.9,   // w11: lapse stability multiplier
    0.11,  // w12: lapse difficulty exponent
    0.29,  // w13: lapse stability exponent
    2.2,   // w14: lapse retrievability gain
    0.45,  // w15: Hard penalty multiplier
    2.35   // w16: Easy bonus multiplier
  ]);

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function validateRating(rating) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 4) {
      throw Error("Rating must be an integer 1 (Again), 2 (Hard), 3 (Good), or 4 (Easy).");
    }
  }

  function initCard(concept, nowMs = Date.now()) {
    if (typeof concept !== "string" || !concept.trim() || concept.length > 120) {
      throw Error("Concept must be a non-empty string (max 120 chars).");
    }
    return {
      concept: concept.trim(),
      stability: 0,
      difficulty: 5.0,
      reps: 0,
      lapses: 0,
      state: "new",
      lastReview: null,
      due: nowMs,
      lastRating: null,
      lastItemId: null,
      streak: 0,
      intervalDays: 0
    };
  }

  function retrievability(card, nowMs = Date.now()) {
    if (!card || card.state === "new" || !card.lastReview || card.stability <= 0) {
      return 0;
    }
    const elapsedDays = Math.max(0, (nowMs - card.lastReview) / DAY_MS);
    return Math.pow(1 + FACTOR * (elapsedDays / card.stability), DECAY);
  }

  function nextIntervalDays(stability, requestRetention = 0.9) {
    const r = clamp(requestRetention, 0.7, 0.97);
    const raw = (stability / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
    return Math.max(1, Math.round(raw));
  }

  function initDifficulty(rating, w) {
    return clamp(w[4] - Math.exp(w[5] * (rating - 1)) + 1, 1, 10);
  }

  function nextDifficulty(d, rating, w) {
    const d0Good = initDifficulty(RATINGS.GOOD, w);
    const next = d - w[6] * (rating - 3);
    return clamp(w[7] * d0Good + (1 - w[7]) * next, 1, 10);
  }

  function nextRecallStability(d, s, r, rating, w) {
    const hardPenalty = rating === RATINGS.HARD ? w[15] : 1;
    const easyBonus = rating === RATINGS.EASY ? w[16] : 1;
    const gain =
      Math.exp(w[8]) *
      (11 - d) *
      Math.pow(Math.max(0.1, s), -w[9]) *
      (Math.exp((1 - r) * w[10]) - 1) *
      hardPenalty *
      easyBonus;
    return Math.max(0.1, Number((s * (1 + gain)).toFixed(4)));
  }

  function nextForgetStability(d, s, r, w) {
    const raw =
      w[11] *
      Math.pow(d, -w[12]) *
      (Math.pow(Math.max(0.1, s) + 1, w[13]) - 1) *
      Math.exp((1 - r) * w[14]);
    return Math.max(0.1, Math.min(s, Number(raw.toFixed(4))));
  }

  function reviewCard(card, rating, nowMs = Date.now(), opts = {}) {
    validateRating(rating);
    const w = opts.weights || DEFAULT_WEIGHTS;
    const retention = opts.requestRetention ?? 0.9;
    const prev = card ? { ...card } : initCard(opts.concept || "concept", nowMs);
    const elapsedDays = prev.lastReview ? Math.max(0, (nowMs - prev.lastReview) / DAY_MS) : 0;

    let stability = prev.stability;
    let difficulty = prev.difficulty;
    let state = prev.state;
    let lapses = prev.lapses;
    let streak = prev.streak;
    let intervalDays = 0;
    let due = nowMs;

    if (prev.state === "new") {
      stability = w[rating - 1];
      difficulty = initDifficulty(rating, w);
      if (rating === RATINGS.AGAIN) {
        lapses += 1;
        streak = 0;
        state = "learning";
        intervalDays = 0;
        due = nowMs + RELEARN_MS;
      } else {
        streak = 1;
        state = "review";
        intervalDays = nextIntervalDays(stability, retention);
        due = nowMs + intervalDays * DAY_MS;
      }
    } else {
      // For early review within the same day on a good card, still allow progression when explicitly reviewed.
      const r = elapsedDays > 0 ? retrievability(prev, nowMs) : 0.9;
      difficulty = nextDifficulty(prev.difficulty, rating, w);
      if (rating === RATINGS.AGAIN) {
        stability = nextForgetStability(difficulty, prev.stability, r, w);
        lapses += 1;
        streak = 0;
        state = "relearning";
        intervalDays = 0;
        due = nowMs + RELEARN_MS;
      } else {
        stability = nextRecallStability(difficulty, prev.stability, r, rating, w);
        streak = prev.streak + 1;
        state = "review";
        intervalDays = nextIntervalDays(stability, retention);
        if (intervalDays <= prev.intervalDays && rating >= RATINGS.GOOD) {
          intervalDays = prev.intervalDays + 1;
        }
        due = nowMs + intervalDays * DAY_MS;
      }
    }

    return {
      concept: prev.concept,
      stability: Number(stability.toFixed(4)),
      difficulty: Number(difficulty.toFixed(4)),
      reps: prev.reps + 1,
      lapses,
      state,
      lastReview: nowMs,
      due,
      lastRating: rating,
      lastItemId: opts.itemId !== undefined ? opts.itemId : prev.lastItemId,
      streak,
      intervalDays
    };
  }

  function previewIntervals(card, nowMs = Date.now(), opts = {}) {
    const out = {};
    for (let r = 1; r <= 4; r++) {
      out[r] = reviewCard(card, r, nowMs, opts).intervalDays;
    }
    return out;
  }

  function formatInterval(days) {
    if (!days || days <= 0) return "Now";
    if (days === 1) return "1d";
    if (days < 14) return days + "d";
    if (days < 60) return Math.round(days / 7) + "w";
    return Math.round(days / 30) + "mo";
  }

  function ratingFromAttempt({ ok, attempts = 1, usedHint = false, gaveUp = false, confidence = null } = {}) {
    if (!ok || gaveUp) return RATINGS.AGAIN;
    if (attempts > 1 || usedHint) return RATINGS.HARD;
    if (confidence === "easy") return RATINGS.EASY;
    return RATINGS.GOOD;
  }

  function targetDifficulty(card) {
    if (!card || card.reps === 0 || card.state === "new") return "easy";
    if (card.lastRating === RATINGS.AGAIN || card.lastRating === RATINGS.HARD) return "easy";
    if (card.lapses > 0 && card.streak < 2) return "easy";
    if (card.stability >= 4 && card.streak >= 2 && (card.lastRating || 0) >= RATINGS.GOOD) return "hard";
    return "standard";
  }

  function difficultyFallbackOrder(target) {
    if (target === "easy") return ["easy", "standard", "hard"];
    if (target === "hard") return ["hard", "standard", "easy"];
    return ["standard", "easy", "hard"];
  }

  function pickVariant(variants, target, lastItemId, strictDifficulty) {
    const order = strictDifficulty ? [target] : difficultyFallbackOrder(target);
    for (const diff of order) {
      const pool = variants.filter((item) => (item.difficulty || "standard") === diff);
      if (!pool.length) continue;
      const fresh = pool.filter((item) => item.id !== lastItemId);
      const chosen = fresh.length ? fresh[0] : (strictDifficulty ? null : null);
      if (chosen) return { item: chosen, exact: diff === target, exhausted: false };
      // If only the just-seen item exists at this difficulty, treat as reusable only if no other difficulty exists.
    }
    if (!strictDifficulty) {
      const anyFresh = variants.filter((item) => item.id !== lastItemId);
      if (anyFresh.length) return { item: anyFresh[0], exact: (anyFresh[0].difficulty || "standard") === target, exhausted: false };
    }
    return { item: null, exact: false, exhausted: true };
  }

  function buildPracticeSession(cards, bank, options = {}) {
    const nowMs = options.nowMs ?? Date.now();
    const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 10;
    const strictDifficulty = Boolean(options.strictDifficulty);
    const list = Array.isArray(cards) ? cards : Object.values(cards || {});
    const items = Array.isArray(bank) ? bank : [];

    const scored = list.map((card) => {
      const overdueDays = card.due <= nowMs ? Math.max(0, (nowMs - card.due) / DAY_MS) : -((card.due - nowMs) / DAY_MS);
      const isDue = card.due <= nowMs;
      const isRelearn = card.state === "relearning" || card.lastRating === RATINGS.AGAIN;
      // Priority: relearning/lapsed first, then overdue, then weakness (difficulty/lapses).
      const priority =
        (isRelearn ? 1000 : 0) +
        (isDue ? 200 + Math.min(300, overdueDays * 20) : 0) +
        card.lapses * 35 +
        card.difficulty * 5 -
        card.streak * 10;
      return { card, overdueDays, isDue, isRelearn, priority };
    });

    scored.sort((a, b) => b.priority - a.priority);

    const queue = [];
    const inSessionRetry = [];
    const needsAiVariant = [];
    let masteredCount = 0;
    let dueCount = 0;

    for (const entry of scored) {
      const { card, overdueDays, isDue, isRelearn } = entry;
      if (isDue || isRelearn) dueCount++;
      if (card.intervalDays >= 12 && card.streak >= 2 && card.state === "review") {
        masteredCount++;
      }
      if (isRelearn) inSessionRetry.push(card.concept);
      if (queue.length >= limit) continue;
      if (!isDue && !isRelearn && !options.includeFuture) continue;

      const diff = targetDifficulty(card);
      const conceptBank = items.filter((it) => it && it.concept === card.concept);
      const picked = pickVariant(conceptBank, diff, card.lastItemId, strictDifficulty);
      const reason = isRelearn
        ? "Missed recently — repeat with extra support"
        : isDue
          ? (overdueDays >= 1 ? "Overdue by " + Math.round(overdueDays) + "d" : "Due for spaced review")
          : "Practice ahead";

      if (picked.item) {
        queue.push({
          concept: card.concept,
          targetDifficulty: diff,
          matchedDifficulty: picked.item.difficulty || "standard",
          item: picked.item,
          reason,
          overdueDays: Math.max(0, Number(overdueDays.toFixed(2))),
          card
        });
      } else {
        needsAiVariant.push({
          concept: card.concept,
          targetDifficulty: diff,
          reason: conceptBank.length
            ? "Static bank exhausted unused variants for " + diff
            : "No static practice items for concept"
        });
      }
    }

    return {
      queue,
      inSessionRetry,
      masteredCount,
      dueCount,
      needsAiVariant,
      totalConcepts: list.length
    };
  }

  function saveState(cards) {
    const map = {};
    const list = Array.isArray(cards) ? cards : Object.values(cards || {});
    for (const c of list) {
      if (c && typeof c.concept === "string") map[c.concept] = c;
    }
    return JSON.stringify({ version: 1, algorithm: "fsrs-4.5", cards: map });
  }

  function loadState(raw) {
    if (typeof raw !== "string" || !raw.trim()) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.cards || typeof parsed.cards !== "object") {
      throw Error("Invalid adaptive practice state.");
    }
    return parsed.cards;
  }

  root.AimersAdaptivePractice = Object.freeze({
    VERSION: 1,
    ALGORITHM: "fsrs-4.5",
    DAY_MS,
    RATINGS,
    DIFFICULTIES,
    DEFAULT_WEIGHTS,
    initCard,
    retrievability,
    reviewCard,
    previewIntervals,
    formatInterval,
    ratingFromAttempt,
    targetDifficulty,
    buildPracticeSession,
    saveState,
    loadState
  });
})(typeof globalThis !== "undefined" ? globalThis : window);
