import { readSiteAction } from "./production-activity.js";

const historyLimit = 40;

export function teacherChatHistory(accountId) {
  const storageKey = `aimers.teacher-chat.v1:${accountId}`;
  let threads = [];
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (Array.isArray(saved)) threads = saved;
  } catch {
    // Chat remains available if this browser blocks storage.
  }

  return {
    threads: () => threads,
    save(thread) {
      threads = [thread, ...threads.filter(item => item.id !== thread.id)].slice(0, historyLimit);
      try {
        localStorage.setItem(storageKey, JSON.stringify(threads));
        return true;
      } catch {
        return false;
      }
    },
  };
}

export async function fetchTeacherChatHistory(db, accountId) {
  const {data, error} = await db.from("educator_conversations")
    .select("id,title,updated_at").eq("user_id", accountId)
    .order("updated_at", {ascending: false}).limit(historyLimit);
  if (error) throw error;
  return data;
}

export async function fetchTeacherChatTurns(db, accountId, threadId) {
  const {data, error} = await db.from("educator_chat_turns")
    .select("role,text,provider_used,model_used,educator_conversations!inner(user_id)")
    .eq("conversation_id", threadId).eq("educator_conversations.user_id", accountId)
    .order("created_at", {ascending: false}).order("id", {ascending: false}).limit(250);
  if (error) throw error;
  return data.reverse().map(turn => {
    const cleanText = String(turn.text || "").replace(/^\[\[AIMERS_MODEL:[^\]]{1,200}\]\]\r?\n?/, "");
    const {content, action} = turn.role === "assistant" ? readSiteAction(cleanText) : {content: cleanText};
    return {role:turn.role, content, link: action?.type === "open" ? action.target : undefined,
      model: turn.role === "assistant" && turn.model_used !== "deterministic_fallback"
        ? (turn.provider_used || turn.model_used) : ""};
  });
}
