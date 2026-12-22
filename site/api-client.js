// Fixture-first data client for Phase C.
// Swap endpoints cleanly once Codex publishes SITE-CONTRACT.md.
import { cacheGet, cacheSet, queueProgressEvent, flushOutbox } from "./offline.js";

async function fetchJsonWithCache(url, cacheKey) {
  try {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    cacheSet(cacheKey, data);
    return { data, fromCache: false };
  } catch {
    const hit = cacheGet(cacheKey);
    if (hit) return { data: hit.value, fromCache: true };
    throw new Error(`Unable to load ${cacheKey} (offline and not yet cached).`);
  }
}

export const ApiClient = {
  mode: "fixtures",

  async getCatalog() {
    return fetchJsonWithCache("./fixtures/catalog.json", "catalog");
  },

  async getChapter(code) {
    return fetchJsonWithCache(`./fixtures/chapters/${encodeURIComponent(code)}.json`, `chapter:${code}`);
  },

  async getQuestionBank() {
    return fetchJsonWithCache("./fixtures/question-bank.json", "question-bank");
  },

  async getTutorMock() {
    return fetchJsonWithCache("./fixtures/tutor-mock.json", "tutor-mock");
  },

  async getTeacherData() {
    return fetchJsonWithCache("./fixtures/teacher-data.json", "teacher-data");
  },

  async askCloudTutor(message, nodeId) {
    const { data, fromCache } = await this.getTutorMock();
    if (!navigator.onLine) {
      return { reply: data.rules.offlineFallback, groundedIn: nodeId, fromCache: true, extraQuestion: null };
    }
    const low = message.toLowerCase();
    // Minor safety: refuse PII or off-topic requests
    if (/\b(phone|number|password|otp|address|whatsapp|instagram|snapchat)\b/i.test(low) || /\b\d{10}\b/.test(low)) {
      return { reply: data.rules.refusePersonalData, groundedIn: nodeId, refusal: true, extraQuestion: null };
    }
    if (/\b(cricket|movie|game|politics|dating|girlfriend|boyfriend|recipe)\b/i.test(low)) {
      return { reply: data.rules.refuseOffTopic, groundedIn: nodeId, refusal: true, extraQuestion: null };
    }
    const base = data.nodeReplies[nodeId] || "Let's focus on the current step: read the objective, check the example, and try Hint 1 before answering.";
    const wantsExtra = /\b(extra|practice|question|quiz|more)\b/i.test(low);
    return {
      reply: base,
      groundedIn: nodeId,
      fromCache,
      extraQuestion: wantsExtra ? data.verifiedExtraQuestion : null,
      disclosure: data.disclosure,
    };
  },

  recordEvent(ev) {
    return queueProgressEvent(ev);
  },

  async syncPendingEvents() {
    // Fixture mode pretends cloud sync succeeded once online (swap to real POST /progress when contract lands).
    return flushOutbox(async () => navigator.onLine);
  },
};
