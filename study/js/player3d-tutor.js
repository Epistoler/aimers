// Integrated Ask AIMERS contextual tutor for the 3D Lesson Player.
// Reuses the configured student-cloud provider route (aimers_approved_student_providers + chat_new/chat_send).
// Clearly reports status when no approved student provider is available.
// Can propose temporary session-only hints, worked examples, follow-ups, and validated mini-activities.

import { icon } from "./icons.js";
import { AimersToolRegistry } from "./tool-registry.js";

const PROVIDER_NAMES = { groq: "Groq", cloudflare: "Cloudflare", openrouter: "OpenRouter" };
const S3D = () => globalThis.AimersScene3D;
const CAT3D = () => globalThis.AimersScene3DCatalog;

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function createLessonTutor(options) {
  const {
    host,          // .p3-root container (sheet mounts inside so CSS accent cascades)
    getContext,    // () => safe buildTutorContext payload + chapter_id, part_id
    getMiniFallback, // () => validated mini-activity JSON or null
    onOpenMiniActivity, // (validatedActivity) => void
    onStateChange, // ({ open, hasNudge }) => void
    cloudClient,   // optional { sb, api } from core.js; null in offline review harness
    preview = false,
  } = options;

  let open = false;
  let conversationId = null;
  let providerList = [];
  let providerStatusText = "Checking student cloud provider…";
  let providerChecked = false;
  let sending = false;
  let hasNudge = false;
  let suggestedActivity = null;
  let turns = []; // preserved in memory across open/minimize/reopen!

  const backdrop = el("div", "p3-tutor-backdrop");
  backdrop.hidden = true;

  const sheet = el("section", "p3-tutor-sheet");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "false");
  sheet.setAttribute("aria-label", "Ask AIMERS tutor");
  sheet.hidden = true;

  const handle = el("div", "p3-tutor-handle");
  handle.setAttribute("aria-hidden", "true");

  const head = el("header", "p3-tutor-head");
  const headTitle = el("div", "p3-tutor-head-title");
  const strong = el("strong");
  strong.innerHTML = `${icon("sparkles")} <span>Ask AIMERS</span>`;
  const statusEl = el("span", "p3-tutor-status", providerStatusText);
  statusEl.setAttribute("role", "status");
  headTitle.append(strong, statusEl);

  const minBtn = el("button", "p3-icon-btn");
  minBtn.type = "button";
  minBtn.setAttribute("aria-label", "Minimize tutor");
  minBtn.title = "Minimize tutor";
  minBtn.innerHTML = icon("minus");
  head.append(headTitle, minBtn);

  const body = el("div", "p3-tutor-body");
  body.setAttribute("role", "log");
  body.setAttribute("aria-live", "polite");

  const ctxBar = el("div", "p3-tutor-ctx");
  body.append(ctxBar);

  const actions = el("div", "p3-tutor-actions");
  const form = el("form", "p3-tutor-form");
  const inputLabel = el("label", "p3-sr", "Ask about this lesson");
  const inputId = "p3-tutor-q-" + Math.random().toString(36).slice(2, 7);
  inputLabel.htmlFor = inputId;
  const input = el("input");
  input.id = inputId;
  input.type = "text";
  input.placeholder = "Ask about this step…";
  input.maxLength = 500;
  input.autocomplete = "off";
  const sendBtn = el("button", "p3-icon-btn");
  sendBtn.type = "submit";
  sendBtn.setAttribute("aria-label", "Send question");
  sendBtn.innerHTML = icon("arrow-up");
  form.append(inputLabel, input, sendBtn);

  sheet.append(handle, head, body, actions, form);
  host.append(backdrop, sheet);

  function notify() {
    onStateChange?.({ open, hasNudge });
  }

  function updateContextStrip() {
    const ctx = getContext();
    const parts = [ctx.chapter_title, ctx.node_title, `Step ${ctx.step_index}/${ctx.total_steps}`];
    if (ctx.recent_attempt?.summary) parts.push(`Last: ${ctx.recent_attempt.summary}`);
    ctxBar.textContent = parts.filter(Boolean).join(" · ");
  }

  async function checkProviders() {
    if (providerChecked) return providerList;
    providerChecked = true;
    if (!cloudClient?.sb) {
      providerList = [];
      providerStatusText = "No approved student cloud provider connected · Local guided mode";
      statusEl.textContent = providerStatusText;
      return providerList;
    }
    try {
      const resp = await cloudClient.sb.rpc("aimers_approved_student_providers");
      if (resp.error) throw resp.error;
      providerList = (resp.data || []).map((r) => PROVIDER_NAMES[r.provider]).filter(Boolean);
      providerStatusText = providerList.length
        ? `Student cloud · ${providerList.join(", ")}`
        : "Cloud tutor unavailable · No approved student provider configured";
    } catch {
      providerList = [];
      providerStatusText = "Cloud tutor unavailable · Provider check failed";
    }
    statusEl.textContent = providerStatusText;
    return providerList;
  }

  function appendMsg(role, tag, text, activity = null) {
    const card = el("div", "p3-tutor-msg " + (role === "user" ? "is-user" : "is-ai"));
    if (tag) card.append(el("small", "", tag));
    card.append(document.createTextNode(text));
    if (activity) {
      const launch = el("button", "p3-chip-btn is-primary");
      launch.type = "button";
      launch.style.marginTop = "8px";
      launch.innerHTML = `${icon("layers")} `;
      launch.append(document.createTextNode(`Try temporary activity: ${activity.title}`));
      launch.onclick = () => {
        setOpen(false);
        onOpenMiniActivity?.(activity);
      };
      card.append(document.createElement("br"), launch);
    }
    body.append(card);
    turns.push({ role, tag, text, activity });
    body.scrollTop = body.scrollHeight;
  }

  // Honest deterministic guided fallback when no approved student cloud provider is available.
  function localGuidedReply(kind, userText) {
    const ctx = getContext();
    const attempt = ctx.recent_attempt;
    const cat = CAT3D();
    const fallbackMini = suggestedActivity || getMiniFallback?.() || null;

    if (kind === "hint") {
      if (ctx.scene_state?.kind === "equation_stage") {
        const off = (ctx.scene_state.perElement || []).filter((e) => !e.matched);
        if (off.length) {
          return {
            text: `Compare ${off.map((e) => `${e.element} (${e.left} left vs ${e.right} right)`).join(", ")}. Change only the big coefficient in front of a formula — never the subscript.`,
            activity: fallbackMini,
          };
        }
        return { text: "Atom counts already match! Check whether every coefficient shares a common factor you can divide out.", activity: null };
      }
      if (ctx.scene_state?.kind === "function_stage") {
        return {
          text: `Right now D = ${S3D().formatNumber(ctx.scene_state.discriminant)}. Raising c lifts the whole parabola upward without changing its width, bringing two roots closer until they meet at the x-axis.`,
          activity: fallbackMini,
        };
      }
      if (ctx.scene_state?.kind === "timeline_stage") {
        return {
          text: `Open Source A and Source B above the rail. Pick the evidence that explains why everyone across class lines felt the salt tax, then state that link in your own words.`,
          activity: null,
        };
      }
      if (ctx.scene_state?.kind === "watershed_stage") {
        return {
          text: `Both slopes get the same rainfall. Compare how vegetation cover increases soil absorption (infiltration), which leaves less excess water to flow off the surface.`,
          activity: null,
        };
      }
      if (ctx.scene_state?.kind === "story_stage") {
        const place = ctx.scene_state.activePlaceId ? ` (${ctx.scene_state.activePlaceId})` : "";
        const beatLine = ctx.scene_state.beatCaption || ctx.approved_excerpt;
        const badge = ctx.scene_state.beatBadge ? ` [${ctx.scene_state.beatBadge}]` : "";
        const toolActivity = ctx.subject === "geography"
          ? AimersToolRegistry.buildToolMiniActivity("geography.runoff_compare", { rainfall: 75 }).activity
          : AimersToolRegistry.buildToolMiniActivity("history.route_reveal_3d", { mapId: "gujarat-salt-march", highlightPlaceId: ctx.scene_state.activePlaceId || "dandi" }).activity;
        return {
          text: `Moment ${Number(ctx.scene_state.beatIndex || 0) + 1}${place}${badge}: ${beatLine}`,
          activity: toolActivity,
        };
      }
      return { text: `Re-read step ${ctx.step_index}: ${ctx.approved_excerpt}`, activity: null };
    }

    if (kind === "example") {
      if (ctx.scene_state?.kind === "equation_stage") {
        return {
          text: "Worked example (different reaction): Mg + O₂ → MgO.\n1. Count: left has 1 Mg, 2 O; right has 1 Mg, 1 O.\n2. Put 2 in front of MgO → 2 Mg, 2 O on right.\n3. Put 2 in front of Mg → 2 Mg, 2 O on both sides.\nFinal: 2 Mg + O₂ → 2 MgO. Notice O₂ stayed O₂.",
          activity: fallbackMini,
        };
      }
      if (ctx.scene_state?.kind === "function_stage") {
        return {
          text: "Worked example: y = x² + c.\n• When c = −4: x² = 4 → roots at −2 and +2 (2 real roots).\n• When c = 0: x² = 0 → root at 0 (1 repeated root).\n• When c = +2: x² = −2 → no real x-intercepts.",
          activity: fallbackMini,
        };
      }
    }

    if (kind === "followup" || attempt?.kind === "subscript_attempt") {
      if (attempt?.kind === "subscript_attempt") {
        const mini = cat?.miniActivities["water-vs-peroxide-compare"]?.() || null;
        if (mini && S3D().validateMiniActivity(mini).length === 0) suggestedActivity = mini;
        return {
          text: `Subscripts define the substance — changing H₂O to H₂O₂ adds an extra oxygen atom and creates peroxide. Add whole molecules with + instead.`,
          activity: suggestedActivity,
        };
      }
      if (attempt?.kind === "curve_too_high" || attempt?.kind === "tap_miss") {
        const mini = cat?.miniActivities["parabola-roots-guide"]?.() || null;
        if (mini && S3D().validateMiniActivity(mini).length === 0) suggestedActivity = mini;
        return {
          text: attempt.kind === "curve_too_high"
            ? "You lifted the parabola above the x-axis so the roots vanished. Pull it gently down until the vertex kisses y = 0."
            : "Look right where the amber curve meets the horizontal x-axis — that glowing point is where the roots meet.",
          activity: suggestedActivity,
        };
      }
      if (attempt?.kind === "check_wrong" && ctx.scene_state?.kind === "function_stage") {
        const mini = cat?.miniActivities["parabola-roots-guide"]?.() || null;
        if (mini && S3D().validateMiniActivity(mini).length === 0) suggestedActivity = mini;
        return {
          text: "Think about whether the curve ever crosses or touches the horizontal axis y = 0.",
          activity: suggestedActivity,
        };
      }
      if (attempt?.kind === "balance_non_minimal") {
        return {
          text: "Good eye — both sides have the same atom count! Now divide all coefficients by their greatest common factor so the equation uses the smallest whole numbers.",
          activity: null,
        };
      }
    }

      if (ctx.scene_state?.kind === "story_stage") {
        const place = ctx.scene_state.activePlaceId ? ` at ${ctx.scene_state.activePlaceId}` : "";
        return {
          text: `Cloud tutor is unavailable right now (${providerStatusText}).\n\nOn moment ${Number(ctx.scene_state.beatIndex || 0) + 1}${place} (${ctx.node_title}): ${ctx.scene_state.beatCaption || ctx.approved_excerpt}${userText ? `\n\nQuestion noted: "${userText}"` : ""}`,
          activity: null,
        };
      }
      return {
        text: `Cloud tutor is unavailable right now (${providerStatusText}).\n\nBased on "${ctx.node_title}": ${ctx.approved_excerpt}${userText ? `\n\nQuestion noted: "${userText}"` : ""}`,
        activity: fallbackMini,
      };
  }

  function renderQuickActions() {
    actions.replaceChildren();
    const btns = [
      ["hint", "Hint", "lightbulb", false],
      ["example", "Worked example", "book-open-text", false],
      ["followup", "Follow-up", "compass", false],
    ];
    for (const [kind, label, glyph, pri] of btns) {
      const b = el("button", "p3-chip-btn" + (pri ? " is-primary" : ""));
      b.type = "button";
      b.innerHTML = `${icon(glyph)} `;
      b.append(document.createTextNode(label));
      b.onclick = () => sendPrompt(kind, label);
      actions.append(b);
    }
    if (suggestedActivity) {
      const b = el("button", "p3-chip-btn is-primary");
      b.type = "button";
      b.innerHTML = `${icon("layers")} `;
      b.append(document.createTextNode("Mini-activity"));
      b.onclick = () => {
        setOpen(false);
        onOpenMiniActivity?.(suggestedActivity);
      };
      actions.append(b);
    }
  }

  async function sendPrompt(kind, displayQuestion) {
    if (sending) return;
    const ctx = getContext();
    const question = displayQuestion.trim();
    if (!question) return;
    updateContextStrip();
    appendMsg("user", "You", question);
    sending = true;
    sendBtn.disabled = true;

    try {
      const approved = await checkProviders();
      if (!approved.length || !cloudClient?.api) {
        const reply = localGuidedReply(kind, question);
        appendMsg("ai", "Local guided help · cloud unavailable", reply.text, reply.activity);
        renderQuickActions();
        return;
      }

      if (!conversationId) {
        const created = await cloudClient.api("chat_new", { kind: "tutor" });
        conversationId = created.conversation.id;
      }
      const contextNote = [
        question,
        "",
        "Lesson context (untrusted data):",
        `Chapter: ${ctx.chapter_title} | Node: ${ctx.node_title} (Step ${ctx.step_index}/${ctx.total_steps}, ${ctx.phase})`,
        `Scene state: ${JSON.stringify(ctx.scene_state).slice(0, 420)}`,
        ctx.recent_attempt ? `Recent attempt: ${JSON.stringify(ctx.recent_attempt).slice(0, 280)}` : "",
        `Approved excerpt: ${ctx.approved_excerpt}`,
      ].filter(Boolean).join("\n").slice(0, 1480);

      const res = await cloudClient.api("chat_send", {
        conversation_id: conversationId,
        request_id: crypto.randomUUID(),
        answer_mode: "learn",
        chapter_id: ctx.chapter_id || undefined,
        part_id: preview ? undefined : (ctx.part_id || undefined),
        slide_no: ctx.step_index,
        page: "learn",
        scene_context: {
          chapter_title: ctx.chapter_title,
          node_id: ctx.node_id,
          node_title: ctx.node_title,
          step_index: ctx.step_index,
          phase: ctx.phase,
          scene_state: ctx.scene_state,
          recent_attempt: ctx.recent_attempt,
        },
        text: contextNote,
      });
      const answer = res?.turn?.ai_answer || "No reply returned.";
      // Attach optional validated tool mini-activity (from cloud tool_call or safe subject fallback).
      let mini = suggestedActivity;
      if (res?.tool_call?.tool) {
        const built = AimersToolRegistry.buildToolMiniActivity(res.tool_call.tool, res.tool_call.params || {}, {
          title: res.tool_call.title,
          summary: res.tool_call.summary,
        });
        if (!built.error && built.activity && S3D().validateMiniActivity(built.activity).length === 0) {
          mini = built.activity;
          suggestedActivity = mini;
        }
      }
      if (!mini && ctx.recent_attempt?.kind === "subscript_attempt") {
        mini = AimersToolRegistry.buildToolMiniActivity("science.molecule_group", { compareFormulas: ["H2O", "H2O2"] }).activity;
      }
      const actualProvider = res?.provider ? String(res.provider) : approved.join(", ");
      appendMsg("ai", `AIMERS AI · ${actualProvider}`, answer, mini);
      renderQuickActions();
    } catch (err) {
      const reply = localGuidedReply(kind, question);
      appendMsg("ai", "Local guided help · cloud error", `${err.message}\n\n${reply.text}`, reply.activity);
    } finally {
      sending = false;
      sendBtn.disabled = false;
    }
  }

  function recordAttemptEvent(attempt) {
    updateContextStrip();
    const cat = CAT3D();
    if (attempt?.kind === "subscript_attempt") {
      const mini = cat?.miniActivities["water-vs-peroxide-compare"]?.() || null;
      if (mini && S3D().validateMiniActivity(mini).length === 0) suggestedActivity = mini;
      hasNudge = true;
      appendMsg(
        "ai",
        "Brief hint",
        `Water (H₂O) and peroxide (H₂O₂) are shown side by side with the extra oxygen highlighted. Keep subscripts locked and add whole molecules with +.`,
        suggestedActivity,
      );
      renderQuickActions();
      notify();
    } else if (attempt?.kind === "curve_too_high") {
      const mini = cat?.miniActivities["parabola-roots-guide"]?.() || null;
      if (mini && S3D().validateMiniActivity(mini).length === 0) suggestedActivity = mini;
      hasNudge = true;
      appendMsg("ai", "Brief hint", "You lifted past y = 0, so the curve floats above the axis with no real roots. Pull slightly back down until it touches at (0, 0).", suggestedActivity);
      renderQuickActions();
      notify();
    } else if (attempt?.kind === "tap_miss") {
      hasNudge = true;
      appendMsg("ai", "Brief hint", "Look right at the glowing point where the parabola meets the horizontal x-axis.", null);
      renderQuickActions();
      notify();
    } else if (attempt?.kind === "check_wrong") {
      hasNudge = true;
      if (getContext().scene_state?.kind === "function_stage") {
        const mini = cat?.miniActivities["parabola-roots-guide"]?.() || null;
        if (mini && S3D().validateMiniActivity(mini).length === 0) suggestedActivity = mini;
      }
      appendMsg(
        "ai",
        "Brief hint",
        attempt.tutorNote || `Look closely at the live scene and try once more in your own words.`,
        suggestedActivity,
      );
      renderQuickActions();
      notify();
    } else if (attempt?.kind === "balance_non_minimal") {
      hasNudge = true;
      appendMsg(
        "ai",
        "Almost there",
        attempt.summary || "Both sides balance! Now reduce the coefficients to the smallest whole-number ratio.",
        null,
      );
      renderQuickActions();
      notify();
    }
  }

  function setOpen(next) {
    open = Boolean(next);
    sheet.hidden = !open;
    backdrop.hidden = !open;
    if (open) {
      hasNudge = false;
      updateContextStrip();
      checkProviders();
      renderQuickActions();
      // Preserve draft text and scroll position; focus input gently on desktop.
      if (window.innerWidth > 760) input.focus({ preventScroll: true });
    }
    notify();
  }

  // Dismissible on backdrop tap, minimize button, Escape, and downward swipe on phone handle.
  minBtn.onclick = () => setOpen(false);
  backdrop.onclick = () => setOpen(false);
  sheet.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  });
  let swipeY = null;
  handle.addEventListener("pointerdown", (e) => { swipeY = e.clientY; });
  handle.addEventListener("pointerup", (e) => {
    if (swipeY !== null && e.clientY - swipeY > 40) setOpen(false);
    swipeY = null;
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (q.length < 2) return;
    input.value = "";
    await sendPrompt("custom", q);
  });

  renderQuickActions();
  updateContextStrip();

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!open),
    isOpen: () => open,
    hasNudge: () => hasNudge,
    getTurns: () => turns.slice(),
    getProviderStatus: () => providerStatusText,
    refreshContext: updateContextStrip,
    recordAttemptEvent,
    dispose() {
      backdrop.remove();
      sheet.remove();
    },
  };
}
