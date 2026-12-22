// Offline chapter/node caching & progress sync outbox.
// Lets a student finish any opened node after connection drops and syncs later.

const CACHE_PREFIX = "aimers_v2_cache:";
const OUTBOX_KEY = "aimers_v2_outbox";
const PROGRESS_KEY = "aimers_v2_progress";

export function cacheGet(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function cacheSet(key, value) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ savedAt: Date.now(), value }));
  } catch { /* ignore quota errors on very small devices */ }
}

export function loadProgressState() {
  const fallback = {
    xp: 0,
    completedNodes: [],
    badges: [],
    combo: 0,
    bestCombo: 0,
    attemptsByItem: {},
    misconceptionsHit: [],
    practiceHistory: [],
    lang: "en",
    theme: "light",
    reducedMotion: false,
  };
  try {
    const raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null");
    return raw && typeof raw === "object" ? { ...fallback, ...raw } : fallback;
  } catch {
    return fallback;
  }
}

export function saveProgressState(state) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(state));
  } catch { /* ignore */ }
}

export function queueProgressEvent(event) {
  const item = {
    id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    ...event,
  };
  const list = getOutbox();
  list.push(item);
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(list.slice(-200)));
  } catch { /* ignore */ }
  return item;
}

export function getOutbox() {
  try {
    const list = JSON.parse(localStorage.getItem(OUTBOX_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function flushOutbox(syncFn) {
  const queue = getOutbox();
  if (!queue.length || !navigator.onLine) return { synced: 0, pending: queue.length };
  try {
    const ok = await syncFn(queue);
    if (ok) {
      localStorage.setItem(OUTBOX_KEY, "[]");
      return { synced: queue.length, pending: 0 };
    }
  } catch { /* keep queued cleanly until next online sync */ }
  return { synced: 0, pending: queue.length };
}

export function computeLevel(xp) {
  const level = Math.floor(xp / 50) + 1;
  const into = xp % 50;
  return { level, xpIntoLevel: into, xpForNext: 50 };
}
