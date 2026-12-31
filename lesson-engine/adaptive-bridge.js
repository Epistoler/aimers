/* AIMERS Adaptive Practice Bridge (zero dependencies).
 * Connects Lesson Engine iframe events (aimers:answer, aimers:retry, aimers:done)
 * to AimersAdaptivePractice (FSRS-4.5) and any pluggable storage backend.
 */
(function (root) {
  "use strict";

  function memoryStore() {
    let raw = "";
    return {
      load: () => raw,
      save: (next) => { raw = String(next || ""); }
    };
  }

  function createTracker(options = {}) {
    const P = root.AimersAdaptivePractice;
    if (!P) throw Error("Load adaptive-practice.js before adaptive-bridge.js.");
    const now = typeof options.now === "function" ? options.now : () => Date.now();
    const store = options.store || memoryStore();
    const bank = Array.isArray(options.bank) ? options.bank : [];
    const onChange = typeof options.onChange === "function" ? options.onChange : () => {};

    let cards = {};
    try {
      const saved = store.load();
      if (saved) cards = P.loadState(saved);
    } catch {
      cards = {};
    }

    const events = [];

    function persist() {
      try {
        store.save(P.saveState(cards));
      } catch {
        // Ignore storage errors inside restricted/sandboxed contexts.
      }
    }

    function ensureCard(concept) {
      const key = String(concept || "general").trim().slice(0, 120) || "general";
      if (!cards[key]) cards[key] = P.initCard(key, now());
      return key;
    }

    function recordAnswer(ok, concept, meta = {}) {
      const key = ensureCard(concept);
      const rating = P.ratingFromAttempt({
        ok: Boolean(ok),
        attempts: meta?.attempts || 1,
        usedHint: Boolean(meta?.usedHint),
        gaveUp: Boolean(meta?.gaveUp),
        confidence: meta?.confidence || null
      });
      cards[key] = P.reviewCard(cards[key], rating, now(), { itemId: meta?.itemId });
      const entry = {
        type: "answer",
        concept: key,
        ok: Boolean(ok),
        rating,
        intervalDays: cards[key].intervalDays,
        misconceptionTag: meta?.misconceptionTag || null,
        at: now()
      };
      events.push(entry);
      persist();
      onChange(entry, getSnapshot());
      return entry;
    }

    function recordRetry(ok, concept, meta = {}) {
      const key = ensureCard(concept);
      const entry = {
        type: "retry",
        concept: key,
        ok: Boolean(ok),
        attempts: meta?.attempts || 1,
        at: now()
      };
      // Clearing an in-session retry reinforces recall slightly without skipping spaced review.
      if (ok && (cards[key].state === "relearning" || cards[key].state === "learning")) {
        cards[key] = P.reviewCard(cards[key], P.RATINGS.HARD, now(), { itemId: meta?.itemId });
      }
      events.push(entry);
      persist();
      onChange(entry, getSnapshot());
      return entry;
    }

    function handleMessage(data) {
      if (!data || typeof data !== "object" || typeof data.type !== "string") return null;
      if (data.type === "aimers:answer") {
        return recordAnswer(data.correct, data.concept, data.meta || {});
      }
      if (data.type === "aimers:retry") {
        return recordRetry(data.correct, data.concept, data.meta || {});
      }
      if (data.type === "aimers:done") {
        const entry = { type: "done", at: now() };
        events.push(entry);
        onChange(entry, getSnapshot());
        return entry;
      }
      return null;
    }

    function getCards() {
      return Object.values(cards).map((c) => ({ ...c }));
    }

    function getSession(sessionOpts = {}) {
      return P.buildPracticeSession(cards, bank, { nowMs: now(), ...sessionOpts });
    }

    function getSnapshot() {
      return {
        cards: getCards(),
        session: getSession(),
        events: events.slice(-50)
      };
    }

    function reset(initialConcepts = []) {
      cards = {};
      events.length = 0;
      for (const c of initialConcepts) ensureCard(c);
      persist();
      onChange({ type: "reset", at: now() }, getSnapshot());
    }

    return Object.freeze({
      recordAnswer,
      recordRetry,
      handleMessage,
      getCards,
      getSession,
      getSnapshot,
      reset
    });
  }

  root.AimersAdaptiveBridge = Object.freeze({
    VERSION: 1,
    memoryStore,
    createTracker
  });
})(typeof globalThis !== "undefined" ? globalThis : window);
