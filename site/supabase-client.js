// Authenticated Supabase Visual Lesson Client + Per-Account Offline Outbox.
// Falls back cleanly to clearly-labelled local learner-projection fixtures when no
// signed-in Supabase session is active. Never fakes server acknowledgements.
import {
  cacheGet,
  cacheSet,
  flushAccountOutbox,
  getCompletedStepsFromOutbox,
  getOutbox,
  getPinnedVersion,
  pinChapterVersion,
  queueAccountEvent,
} from "./offline.js";

async function fetchJsonCached(userId, url, cacheKey) {
  try {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    cacheSet(userId, cacheKey, data);
    return { data, fromCache: false };
  } catch {
    const hit = cacheGet(userId, cacheKey);
    if (hit) return { data: hit.value, fromCache: true };
    throw new Error(`Unable to load ${cacheKey} (offline and not yet cached for this account).`);
  }
}

export function createAimersClient({ supabase = null, user = null, profile = null } = {}) {
  const isAuthenticated = Boolean(supabase && user?.id);
  const userId = isAuthenticated ? String(user.id) : (window.__AIMERS_TEST_ACCOUNT || "fixture-guest");
  const isTeacher = isAuthenticated ? profile?.role === "teacher" : false;

  async function getCatalog() {
    if (isAuthenticated) {
      try {
        const { data, error } = await supabase.rpc("aimers_visual_catalog");
        if (error) throw error;
        cacheSet(userId, "visual_catalog", data);
        return { data, source: "supabase", fromCache: false };
      } catch (err) {
        const hit = cacheGet(userId, "visual_catalog");
        if (hit) return { data: hit.value, source: "supabase-cache", fromCache: true };
        throw err;
      }
    }
    const { data, fromCache } = await fetchJsonCached(userId, "./fixtures/catalog-v2.json", "visual_catalog");
    // Annotate completion count from THIS account's local outbox/cache only
    const out = structuredClone(data);
    for (const sub of out.subjects || []) {
      for (const ch of sub.chapters || []) {
        if (!ch.available || !ch.chapterCode) continue;
        const donePairs = getCompletedStepsFromOutbox(userId, ch.chapterCode, ch.version);
        const chHit = cacheGet(userId, `lesson:${ch.chapterCode}:v${ch.version}`);
        if (chHit?.value?.chapter?.nodes) {
          const doneSet = new Set(donePairs.map((p) => `${p.nodeId}::${p.stepId}`));
          ch.completedNodeCount = chHit.value.chapter.nodes.filter((n) =>
            n.slides.length > 0 && n.slides.every((s) => doneSet.has(`${n.id}::${s.id}`))
          ).length;
        }
      }
    }
    return { data: out, source: "fixture", fromCache };
  }

  async function getVisualLesson(chapterCode, requestedVersion = null) {
    const pinned = getPinnedVersion(userId, chapterCode);
    const versionToLoad = requestedVersion ?? pinned ?? null;

    if (isAuthenticated) {
      const cacheKey = `lesson:${chapterCode}:v${versionToLoad ?? "latest"}`;
      try {
        const { data, error } = await supabase.rpc("aimers_visual_lesson", {
          p_chapter_code: chapterCode,
          p_version: versionToLoad,
        });
        if (error) throw error;
        if (!data || !data.lesson) return null;
        const actualVer = data.lesson.version;
        pinChapterVersion(userId, chapterCode, actualVer);
        cacheSet(userId, `lesson:${chapterCode}:v${actualVer}`, data.lesson);
        cacheSet(userId, `completed:${chapterCode}:v${actualVer}`, data.completedSteps || []);
        const merged = mergeCompleted(data.lesson.version, chapterCode, data.completedSteps || []);
        return { lesson: data.lesson, completedSteps: merged, source: "supabase", fromCache: false };
      } catch {
        const ver = versionToLoad ?? pinned;
        const hit = ver ? cacheGet(userId, `lesson:${chapterCode}:v${ver}`) : null;
        if (!hit) return null;
        const savedDone = cacheGet(userId, `completed:${chapterCode}:v${ver}`)?.value || [];
        return {
          lesson: hit.value,
          completedSteps: mergeCompleted(ver, chapterCode, savedDone),
          source: "supabase-cache",
          fromCache: true,
        };
      }
    }

    // Fixture lookup via catalog
    const { data: cat } = await fetchJsonCached(userId, "./fixtures/catalog-v2.json", "visual_catalog");
    let meta = null;
    for (const s of cat.subjects || []) {
      const found = (s.chapters || []).find((c) => c.chapterCode === chapterCode);
      if (found) { meta = found; break; }
    }
    if (!meta || !meta.fixtureFile) return null;
    const { data: lesson, fromCache } = await fetchJsonCached(
      userId, meta.fixtureFile, `lesson:${chapterCode}:v${meta.version}`
    );
    pinChapterVersion(userId, chapterCode, lesson.version);
    const localDone = mergeCompleted(lesson.version, chapterCode, []);
    return { lesson, completedSteps: localDone, source: "fixture", fromCache };
  }

  function mergeCompleted(version, chapterCode, serverSteps) {
    const outboxSteps = getCompletedStepsFromOutbox(userId, chapterCode, version);
    const map = new Map();
    for (const s of [...(serverSteps || []), ...outboxSteps]) {
      map.set(`${s.nodeId}::${s.stepId}`, { nodeId: s.nodeId, stepId: s.stepId });
    }
    return [...map.values()];
  }

  async function recordEvent({ chapterCode, version, nodeId, stepId, eventType, activeMs = 0 }) {
    const ev = queueAccountEvent(userId, { chapterCode, version, nodeId, stepId, eventType, activeMs });
    if (isAuthenticated && navigator.onLine) {
      const syncResult = await syncOutbox();
      return { event: ev, syncResult };
    }
    return { event: ev, syncResult: { acked: 0, remaining: getOutbox(userId).length } };
  }

  async function syncOutbox() {
    if (!isAuthenticated) {
      // Never pretend fixture mode synced with a real server!
      return { acked: 0, remaining: getOutbox(userId).length, mode: "fixture_local_only" };
    }
    if (!navigator.onLine) {
      return { acked: 0, remaining: getOutbox(userId).length, mode: "offline" };
    }
    return flushAccountOutbox(userId, async (ev) => {
      const { data, error } = await supabase.rpc("aimers_visual_record_event", {
        p_event_id: ev.eventId,
        p_chapter_code: ev.chapterCode,
        p_version: ev.version,
        p_node_id: ev.nodeId,
        p_step_id: ev.stepId,
        p_event_type: ev.eventType,
        p_active_ms: ev.activeMs,
      });
      if (error) throw error;
      return data;
    });
  }

  async function getQuestionBank() {
    const { data, fromCache } = await fetchJsonCached(userId, "./fixtures/question-bank.json", "question_bank");
    return { data, fromCache, source: "fixture" };
  }

  async function askTutor(message, context) {
    if (isAuthenticated && supabase.functions) {
      try {
        const { data, error } = await supabase.functions.invoke("api", {
          body: { task: "doubt", text: message, chapter_code: context.chapterCode, node_id: context.nodeId },
        });
        if (error) throw error;
        return { reply: data?.text || "Tutor replied.", available: true, source: "cloud" };
      } catch {
        return {
          reply: "Cloud tutor is unavailable right now. Use the hints and step-by-step comparison activity right inside this lesson!",
          available: false,
          source: "unavailable",
        };
      }
    }
    const { data: mock } = await fetchJsonCached(userId, "./fixtures/tutor-mock.json", "tutor_mock");
    if (!navigator.onLine) {
      return { reply: mock.rules.offlineFallback, available: false, source: "offline" };
    }
    const low = message.toLowerCase();
    if (/\b(phone|password|otp|address|whatsapp|number)\b/i.test(low) || /\b\d{10}\b/.test(low)) {
      return { reply: mock.rules.refusePersonalData, available: true, refusal: true, source: "fixture" };
    }
    return {
      reply: mock.nodeReplies[context.nodeId] || "Let's look closely at the active step and try Hint 1 before checking.",
      available: true,
      disclosure: mock.disclosure,
      source: "fixture",
    };
  }

  return {
    userId,
    isAuthenticated,
    isTeacher,
    getCatalog,
    getVisualLesson,
    recordEvent,
    syncOutbox,
    getOutboxCount: () => getOutbox(userId).length,
    getQuestionBank,
    askTutor,
  };
}
