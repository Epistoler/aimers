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

export function mountTutor(helper, context, excerpt = () => "", lessonNotes = () => []) {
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
  let providerCheck;
  let search;
  let requestNumber = 0;
  async function showProviders() {
    if (!helper.open) return [];
    if (providerCheck) return providerCheck;
    providerCheck = (async () => {
      try {
        const eligible = need(await S.sb.rpc("aimers_approved_student_providers"));
        const names = {groq: "Groq", cloudflare: "Cloudflare", openrouter: "OpenRouter"};
        const approved = eligible.map(row => names[row.provider]).filter(Boolean);
        if (helper.isConnected) providers.textContent = approved.length ? "Approved for students · " + approved.join(", ") :
          lessonNotes().length ? "On-device lesson search · cloud answers unavailable" : "No cloud provider approved for student questions.";
        return approved;
      } catch {
        if (helper.isConnected) providers.textContent = "The approved provider list is temporarily unavailable.";
        return [];
      } finally { providerCheck = undefined; }
    })();
    return providerCheck;
  }
  async function findNotes(question) {
    const notes = lessonNotes().filter(note => note.text?.trim()).slice(0,100);
    if (!notes.length) return [];
    if (!search) search = new Worker(new URL("./tutor-model.js",import.meta.url),{type:"module"});
    const requestId = ++requestNumber;
    return new Promise((resolve,reject) => {
      function finish(error, matches) {
        clearTimeout(timeout);
        search?.removeEventListener("message", onMessage);
        search?.removeEventListener("error", onError);
        if (error) {
          search?.terminate();
          search = undefined;
          reject(error);
        } else resolve(matches.map(index => notes[index]).filter(Boolean));
      }
      function onError() { finish(Error("On-device search could not start. Try again or open the textbook.")); }
      function onMessage({data}) {
        if (data.id !== requestId) return;
        if (data.phase === "loading") { answer.textContent = "Loading the lesson-search model on this device…"; return; }
        if (data.failed) onError();
        else finish(null,data.matches || []);
      }
      const timeout = setTimeout(onError,45000);
      search.addEventListener("message",onMessage);
      search.addEventListener("error",onError);
      search.postMessage({id:requestId,question,passages:notes.map(note => `${note.title}. ${note.text}`)});
    });
  }
  function addTurn(label, question, paragraphs) {
    if (!helper.isConnected) return;
    const turn = document.createElement("div");
    turn.className = "tutor-turn";
    turn.innerHTML = `<small>${esc(label)}</small><p class="tutor-question">${esc(question)}</p>${
      paragraphs.map(paragraph => `<p>${esc(paragraph)}</p>`).join("")}`;
    turns.append(turn);
    turns.scrollTop = turns.scrollHeight;
    answer.textContent = "";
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
    answer.textContent = "Checking lesson help…";
    try {
      if (!(await showProviders()).length) {
        const matches = await findNotes(question);
        addTurn("On-device lesson search", question, matches.length ? matches.map(note => `${note.title}\n${note.text}`) :
          ["I couldn’t find a matching lesson note. Try asking about the current step or open the textbook."]);
        if (input.value.trim() === question) input.value = "";
        return;
      }
      if (!conversationId) conversationId = (await api("chat_new", {kind: "tutor"})).conversation.id;
      if (!helper.isConnected) return;
      const result = await api("chat_send", {
        ...location, conversation_id: conversationId, request_id: request.id, answer_mode: "learn", text,
      });
      if (!helper.isConnected) return;
      addTurn(label || "AIMERS AI",question,[result.turn.ai_answer]);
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
