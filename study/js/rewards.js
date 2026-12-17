import { api, esc } from "./core.js";
import { icon } from "./icons.js";

export async function loadRewards(container) {
  if (!container) return;
  try {
    const {gamification, awards} = await api("student_workspace_sync");
    if (!container.isConnected) return;
    const streak = Number(gamification?.continuity_streak_days) || 0;
    const xp = Number(gamification?.total_xp) || 0;
    const earned = Array.isArray(awards) ? awards : [];
    container.innerHTML = `
      <summary>${icon("flame")} ${streak}-day streak · ${xp} XP · ${earned.length} recent ${earned.length === 1 ? "award" : "awards"}</summary>
      <ul><li>${esc(gamification?.level_title || "Explorer")}</li>
        ${earned.map(award => `<li class="awarded">${icon("award")} ${esc(award.award_title)}</li>`).join("")}
        ${earned.length ? "" : "<li>Earned awards will appear here.</li>"}
      </ul>`;
    container.hidden = false;
  } catch {
    if (!container.isConnected) return;
    container.innerHTML = "<summary>Streaks and awards</summary><p>Rewards are temporarily unavailable.</p>";
    container.hidden = false;
  }
}
