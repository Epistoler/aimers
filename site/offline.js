/**
 * AIMERS Scoped Offline Storage & Event Outbox (v2).
 *
 * Security & correctness invariants:
 * - Every key is strictly scoped to signed-in `userId` (`aimers_v2:<userId>:*`).
 * - Switching accounts NEVER leaks cached chapters, pins, step states, or queued events.
 * - Each event receives a single UUID created ONCE (`crypto.randomUUID()`) and stays in
 *   the account's outbox until the server explicitly returns `{ eventId, accepted: true }`.
 * - In-progress chapter sessions pin the chapter version so mid-session republishes do not
 *   invalidate the learner's active step index.
 */

const PREFIX = "aimers_v2";

function safeKey(userId, suffix) {
  const uid = String(userId || "anonymous").replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${PREFIX}:${uid}:${suffix}`;
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function createEventId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function cacheGet(userId, key) {
  return readJson(safeKey(userId, `cache:${key}`), null);
}

export function cacheSet(userId, key, value) {
  return writeJson(safeKey(userId, `cache:${key}`), {
    value,
    savedAt: new Date().toISOString(),
  });
}

export function getOutbox(userId) {
  const list = readJson(safeKey(userId, "outbox"), []);
  return Array.isArray(list) ? list : [];
}

export function queueAccountEvent(userId, payload) {
  const outbox = getOutbox(userId);
  const event = {
    eventId: payload.eventId || createEventId(),
    chapterCode: payload.chapterCode,
    version: payload.version,
    nodeId: payload.nodeId,
    stepId: payload.stepId,
    eventType: payload.eventType, // "step_completed" | "hint_opened"
    activeMs: Math.max(0, Math.round(Number(payload.activeMs) || 0)),
    createdAt: payload.createdAt || new Date().toISOString(),
  };
  if (!outbox.some((item) => item.eventId === event.eventId)) {
    outbox.push(event);
    writeJson(safeKey(userId, "outbox"), outbox);
  }
  return event;
}

export function acknowledgeEvents(userId, ackList) {
  const accepted = new Set();
  for (const ack of ackList || []) {
    if (ack && ack.eventId && ack.accepted === true) {
      accepted.add(ack.eventId);
    }
  }
  if (accepted.size === 0) return getOutbox(userId);
  const remaining = getOutbox(userId).filter((ev) => !accepted.has(ev.eventId));
  writeJson(safeKey(userId, "outbox"), remaining);
  return remaining;
}

export async function flushAccountOutbox(userId, sendFn) {
  const outbox = getOutbox(userId);
  if (outbox.length === 0) return { acked: 0, remaining: 0, mode: "synced" };
  const acks = [];
  for (const ev of outbox) {
    try {
      const res = await sendFn(ev);
      if (res && res.eventId === ev.eventId && res.accepted === true) {
        acks.push({ eventId: res.eventId, accepted: true });
      }
    } catch {
      // Leave unacknowledged events in the outbox with their original UUID.
      break;
    }
  }
  const remaining = acknowledgeEvents(userId, acks);
  return { acked: acks.length, remaining: remaining.length, mode: "synced" };
}

export function getCompletedStepsFromOutbox(userId, chapterCode, version) {
  return getOutbox(userId)
    .filter(
      (ev) =>
        ev.chapterCode === chapterCode &&
        (version === null || version === undefined || ev.version === version) &&
        ev.eventType === "step_completed"
    )
    .map((ev) => ({ nodeId: ev.nodeId, stepId: ev.stepId }));
}

export function getPinnedVersion(userId, chapterCode) {
  const pins = readJson(safeKey(userId, "pins"), {});
  return Number.isInteger(pins[chapterCode]) ? pins[chapterCode] : null;
}

export function pinChapterVersion(userId, chapterCode, version) {
  if (!chapterCode || !Number.isInteger(version)) return;
  const pins = readJson(safeKey(userId, "pins"), {});
  pins[chapterCode] = version;
  writeJson(safeKey(userId, "pins"), pins);
}

export function saveStepInput(userId, chapterCode, nodeId, stepId, inputVal) {
  const all = readJson(safeKey(userId, `inputs:${chapterCode}`), {});
  all[`${nodeId}::${stepId}`] = inputVal;
  writeJson(safeKey(userId, `inputs:${chapterCode}`), all);
}

export function loadStepInput(userId, chapterCode, nodeId, stepId) {
  const all = readJson(safeKey(userId, `inputs:${chapterCode}`), {});
  const key = `${nodeId}::${stepId}`;
  return Object.prototype.hasOwnProperty.call(all, key) ? all[key] : undefined;
}

export function getStepHelpState(userId, chapterCode, nodeId, stepId) {
  const all = readJson(safeKey(userId, `help:${chapterCode}`), {});
  return all[`${nodeId}::${stepId}`] || null;
}

export function saveStepHelpState(userId, chapterCode, nodeId, stepId, state) {
  const all = readJson(safeKey(userId, `help:${chapterCode}`), {});
  all[`${nodeId}::${stepId}`] = state;
  writeJson(safeKey(userId, `help:${chapterCode}`), all);
}

export function clearAccountData(userId) {
  const prefix = safeKey(userId, "");
  const toRemove = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i);
    if (k && k.startsWith(prefix)) toRemove.push(k);
  }
  for (const k of toRemove) localStorage.removeItem(k);
}
