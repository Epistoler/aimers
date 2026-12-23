export const outcomes = {
  scheduled: ["scheduled", "queued"],
  running: ["running"],
  completed: ["completed"],
  blocked: ["paused", "quota_paused", "failed"],
};

export const productionLinks = {
  schedule: ["Production schedule", "/command/production"],
  calendar: ["Calendar", "/calendar"],
  curriculum: ["Curriculum", "/studio"],
  create: ["Create a chapter", "/create"],
  review: ["Review drafts", "/command/review"],
  lessons: ["Lessons", "/lessons"],
  questions: ["Question bank", "/questions"],
  tests: ["Tests", "/tests"],
  connections: ["API connections", "/connections"],
  providers: ["Provider activity", "/studio/activity"],
  students: ["Students", "/students"],
  tracker: ["Tracker", "/tracker"],
  class_schedule: ["Class scheduling", "/command/schedule"],
  preview: ["Student preview", "/preview"],
  settings: ["Settings", "/settings"],
};

const stageLabels = {
  private_plan_ready: "Outline saved",
  draft_generation: "Generating draft",
  draft_complete: "Draft saved",
  deterministic_verification: "Checks recorded",
  independent_review: "Independent review recorded",
  artifact_staged: "Draft staged",
  quota_paused: "Paused for provider capacity",
};

export const stageLabel = value => stageLabels[value] || String(value || "").replaceAll("_", " ");
export const jobPercent = job => job.status === "completed" ? 100 :
  Math.min(100, Math.max(0, Number(job.progress_pct) || 0));
export const jobDate = value => Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString("en-IN", {timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short"}) + " IST"
  : "";

export function productionSummary(state) {
  const counts = Object.fromEntries(Object.entries(outcomes).map(([label, statuses]) =>
    [label, state.counts?.[label] ?? state.jobs.filter(job => statuses.includes(job.status)).length]));
  return {...counts, drafts: state.counts?.drafts ?? state.artifacts.length,
    total: state.counts?.total ?? state.jobs.length,
    partial: !state.counts && state.jobs.length >= 80};
}

export function progressReply(state) {
  if (!state.connected) return "I couldn’t verify the production queue. Open the schedule to retry.";
  const count = productionSummary(state);
  const recent = focusJobs(state.jobs).slice(0, 5);
  const lines = [
    count.partial ? "**Recent production jobs**" : "**Live production**",
    `- Scheduled or queued: **${count.scheduled}**`,
    `- Running: **${count.running}**`,
    `- Completed: **${count.completed}**`,
    `- Paused or failed: **${count.blocked}**`,
    `- Staged drafts: **${count.drafts}**`,
  ];
  for (const job of recent) {
    const info = jobReceipts(job, state.artifacts);
    const date = jobDate(job.scheduled_for);
    lines.push(`- ${job.title || job.chapter_code} · ${stageLabel(job.stage || job.status)} · ${jobPercent(job)}%`
      + [date, ...info].filter(Boolean).map(value => " · " + value).join(""));
  }
  if (!count.total) lines.push("", "There are no saved production jobs yet.");
  const agents = providerStages(state.jobs, state.artifacts);
  if (agents.length) lines.push("", "**Recorded model stages**", ...agents.map(([model, count]) =>
    `- ${model} · ${count} ${count === 1 ? "stage" : "stages"}`));
  return lines.join("\n");
}

export function focusJobs(jobs) {
  const priority = job => ({running: 0, quota_paused: 1, failed: 1, paused: 1, queued: 2, scheduled: 2}[job.status] ?? 3);
  return [...jobs].sort((a, b) => priority(a) - priority(b) ||
    (priority(a) === 2 ? Date.parse(a.scheduled_for) - Date.parse(b.scheduled_for)
      : Date.parse(b.updated_at) - Date.parse(a.updated_at)));
}

export function jobReceipts(job, artifacts) {
  const saved = artifacts.find(artifact => artifact.job_id === job.id);
  const checkpoint = job.checkpoint_state;
  const planner = checkpoint?.planning_model;
  const draft = checkpoint?.draft?.model_used || saved?.payload?.relay_provenance?.model_used;
  const review = checkpoint?.review?.reviewer || saved?.independent_review?.reviewer;
  return [planner && `Outline · ${planner}`, draft && `Draft · ${draft}`,
    review && review !== "deterministic_gate" && `Review · ${review}`].filter(Boolean);
}

export function providerStages(jobs, artifacts) {
  const counts = new Map();
  for (const job of jobs) {
    for (const receipt of jobReceipts(job, artifacts)) {
      const model = receipt.split(" · ").slice(1).join(" · ");
      counts.set(model, (counts.get(model) || 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function asksForProgress(message) {
  const read = /\b(?:check|show|list|view|status|progress|improvements?|how (?:much|many|far)|what(?:'s| has| is| did)|where (?:are|is)|when (?:is|are)|upcoming|completed|finished|done)\b/i;
  const topic = /\b(?:schedule|scheduled|scheduling|queue|production|jobs?|tasks?|agents?|workers?|drafts?|progress|work)\b/i;
  const change = /^(?:(?:please|can you|could you|would you)\s+)*(?:pause|resume|cancel|approve|schedule|reschedule)\b/i;
  return /^(?:schedule|production|progress|queue)[.!?]?$/i.test(message.trim()) ||
    (read.test(message) && topic.test(message) && !change.test(message));
}

// Model output may propose a supported action. Only the page can confirm and execute it.
export function readSiteAction(reply) {
  const match = String(reply).match(/\n?^AIMERS_ACTION[ \t]+([^\r\n]{1,1600})[ \t]*$/m);
  if (!match) return {content: reply};
  const content = reply.replace(match[0], "").trim();
  let action;
  try { action = JSON.parse(match[1]); } catch { return {content}; }
  if (action?.type === "open" && Object.hasOwn(productionLinks, action.target)) return {content, action};
  if (action?.type === "progress") return {content, action};
  if (action?.type === "draft_now" && typeof action.chapter === "string" && action.chapter.trim() && action.chapter.length <= 160) {
    return {content, action};
  }
  if (action?.type === "read_chapter" && typeof action.chapter === "string" && action.chapter.trim() && action.chapter.length <= 160) {
    return {content, action};
  }
  if (action?.type === "schedule" && typeof action.request === "string" && action.request.length <= 400) {
    return {content, action};
  }
  if (action?.type === "job" && ["pause", "resume", "cancel"].includes(action.operation) &&
      typeof action.id === "string" && action.id.length <= 60) return {content, action};
  return {content};
}
