import { S, api, esc, need } from "./core.js";
import { icon } from "./icons.js";

export function tutorMarkup(preview = false) {
  return `<details class="lesson-helper"><summary title="AIMERS AI">${icon("sparkles")}<span class="tutor-name">AIMERS AI</span><span class="tutor-dismiss">${icon("minus")}</span></summary>
    ${preview ? "<p>Students can ask about the current topic from their own account.</p>" : `
      <p class="tutor-context"></p>
      <p class="tutor-providers" role="status"></p>
      <div class="tutor-turns" role="log" aria-label="Conversation"></div>
      <form><label class="study-sr" for="tutor-question">Your question</label>
        <input id="tutor-question" placeholder="Ask about this topic…" required minlength="3" maxlength="500" autocomplete="off">
        <button class="scene-icon" type="submit" aria-label="Ask AIMERS" title="Ask AIMERS">${icon("arrow-up")}</button>
      </form><p class="tutor-answer" role="status" aria-live="polite"></p>
    `}
  </details>`;
}

export function mountTutor(helper, context, excerpt = () => "") {
  const form = helper.querySelector("form");
  if (!form) return () => {};
  const input = form.querySelector("input");
  const send = form.querySelector("button");
  const answer = helper.querySelector(".tutor-answer");
  const turns = helper.querySelector(".tutor-turns");
  const describe = () => { helper.querySelector(".tutor-context").textContent = context().label || ""; };
  let conversationId;
  let sending = false;
  let request;
  const providers = helper.querySelector(".tutor-providers");
  let checking = false;
  async function showProviders() {
    if (!helper.open || checking) return;
    checking = true;
    try {
      const eligible = need(await S.sb.rpc("aimers_approved_student_providers"));
      const names = {groq: "Groq", cloudflare: "Cloudflare", openrouter: "OpenRouter"};
      const approved = eligible.map(row => names[row.provider]).filter(Boolean);
      if (helper.isConnected) providers.textContent = approved.length ? "Approved for students · " + approved.join(", ") :
        "No AI provider is currently approved for student questions.";
    } catch {
      if (helper.isConnected) providers.textContent = "The approved provider list is temporarily unavailable.";
    } finally { checking = false; }
  }
  helper.addEventListener("toggle", showProviders);
  showProviders();
  describe();
  helper.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !helper.open) return;
    event.preventDefault();
    helper.open = false;
    helper.querySelector("summary").focus();
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (sending || input.value.trim().length < 3) return;
    const {label, ...location} = context();
    const passage = excerpt().trim().slice(0, 820);
    const question = input.value.trim();
    const text = passage ? `${question}\n\nPublished lesson excerpt:\n${passage}` : question;
    const fingerprint = JSON.stringify([text, location]);
    if (request?.fingerprint !== fingerprint) request = {fingerprint, id: crypto.randomUUID()};
    sending = true;
    send.disabled = true;
    answer.textContent = "Connecting to AIMERS…";
    try {
      if (!conversationId) conversationId = (await api("chat_new", {kind: "tutor"})).conversation.id;
      if (!helper.isConnected) return;
      const result = await api("chat_send", {
        ...location, conversation_id: conversationId, request_id: request.id, answer_mode: "learn", text,
      });
      if (!helper.isConnected) return;
      const turn = document.createElement("div");
      turn.className = "tutor-turn";
      turn.innerHTML = `${label ? `<small>${esc(label)}</small>` : ""}<p class="tutor-question">${esc(question)}</p><p>${esc(result.turn.ai_answer)}</p>`;
      turns.append(turn);
      answer.textContent = "";
      if (input.value.trim() === question) input.value = "";
      request = null;
    } catch (error) {
      if (helper.isConnected) answer.textContent = error.message;
    } finally {
      sending = false;
      send.disabled = false;
    }
  });
  return describe;
}
