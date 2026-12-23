import { $, S, api, confirmBox, esc, need, route } from "./core.js";
import { icon } from "./icons.js";
import { setReader } from "./reader.js";
import { view } from "./shell.js";
import { is3DLessonHtml, loadPlayer3D } from "./scene3d-loader.js";

const classic = new URL("../../classic.html", import.meta.url);
const advanced = path => esc(classic.href + "#" + path);
const fmt = value => new Date(value).toLocaleString("en-IN", {timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short"});

export function studioLinks() {
  return `<nav class="studio-links" aria-label="Teacher workspace">
    <a href="#/command/ask">AIMERS chat</a><a href="#/connections">Relay &amp; providers</a>
    <a href="#/studio">Curriculum</a><a href="#/preview/samples">3D review samples</a>
    <a href="#/studio/activity">Provider activity</a><a href="#/command/production">Job queue</a>
  </nav>`;
}

function screen(title, content) {
  return view(`<section class="studio-area">${studioLinks()}<h1>${title}</h1>${content}</section>`).firstElementChild;
}

async function curriculum() {
  const root = screen("Curriculum", '<p role="status">Reading published lessons and drafts…</p><div data-results></div>');
  const [subjects, chapters, parts] = (await Promise.all([
    S.sb.from("subjects").select("id,name").order("position"),
    S.sb.from("chapters").select("id,subject_id,title,number").order("number"),
    S.sb.from("parts").select("id,chapter_id,title,status,position").order("position"),
  ])).map(need);
  if (!root.isConnected) return;
  const counts = chapter => parts.filter(part => part.chapter_id === chapter.id && part.status === "published").length;
  const started = chapters.filter(chapter => counts(chapter)).length;
  root.querySelector("[role=status]").textContent = `${started} of ${chapters.length} chapters have published lessons.`;
  root.querySelector("[data-results]").innerHTML = subjects.map(subject => {
    const nodes = chapters.filter(chapter => chapter.subject_id === subject.id);
    return `<details class="studio-node"><summary>${esc(subject.name)} <small>${nodes.filter(chapter => counts(chapter)).length} of ${nodes.length} chapters have published lessons</small></summary>
      <ul>${nodes.map(chapter => {
        const drafts = parts.filter(part => part.chapter_id === chapter.id && part.status === "draft").length;
        return `<li><a href="#/studio/chapter/${encodeURIComponent(chapter.id)}">${esc(chapter.title)}</a>
          <small>${counts(chapter)} published · ${drafts} drafts</small></li>`;
      }).join("")}</ul></details>`;
  }).join("");
}

async function chapter(id) {
  const root = screen("Chapter", '<p role="status">Reading the chapter…</p><div data-results></div>');
  const [entry, parts] = (await Promise.all([
    S.sb.from("chapters").select("id,title").eq("id", id).maybeSingle(),
    S.sb.from("parts").select("id,title,status,position,checks").eq("chapter_id", id).order("position"),
  ])).map(need);
  if (!root.isConnected) return;
  if (!entry) throw Error("Chapter unavailable.");
  root.querySelector("h1").textContent = entry.title;
  root.querySelector("[role=status]").textContent = `${parts.filter(part => part.status === "published").length} published · ${parts.filter(part => part.status === "draft").length} drafts`;
  root.querySelector("[data-results]").innerHTML = `
    <a class="flow-action" href="${advanced("/lessons/" + encodeURIComponent(id))}">Open chapter generation ${icon("arrow-up-right")}</a>
    <ul class="studio-list">${parts.map(part => `<li><a href="#/studio/review/${encodeURIComponent(id)}/${encodeURIComponent(part.id)}">${esc(part.title)}</a>
      <small>${esc(part.status)}${part.checks?.ai_review?.approved ? " · AI review passed" : ""}</small></li>`).join("")}</ul>
    <p data-runs role="status">Checking chapter runs…</p>`;
  const runs = root.querySelector("[data-runs]");
  try {
    const result = await S.sb.functions.invoke("curriculum-studio", {body: {action:"chapter_status", chapter_id:id}});
    if (!root.isConnected) return;
    if (result.error || !Array.isArray(result.data?.runs)) throw Error("Chapter runs unavailable.");
    if (!result.data.runs.length) { runs.textContent = "No chapter runs recorded for your account."; return; }
    runs.outerHTML = `<section><h2>Chapter runs</h2><ul class="studio-list">${result.data.runs.map(run =>
      `<li>${run.paused ? "Paused" : esc(run.stage)} · ${Number(run.node_cursor) || 0} of ${run.plan?.length || 0} lessons checked
        <small>${run.last_model ? "Latest recorded model: " + esc(run.last_model) : "No model receipt yet"}${run.error ? " · " + esc(run.error) : ""}</small></li>`
    ).join("")}</ul></section>`;
  } catch (error) {
    if (root.isConnected) runs.textContent = error.message;
  }
}

async function review(chapterId, partId) {
  const root = screen("Review lesson", '<p role="status">Loading the saved lesson…</p>');
  const part = need(await S.sb.from("parts").select("id,title,html,status,checks")
    .eq("id", partId).eq("chapter_id", chapterId).maybeSingle());
  if (!root.isConnected) return;
  if (!part) throw Error("This lesson is unavailable.");
  root.querySelector("h1").textContent = part.title;
  const allowed = part.status === "draft" && part.checks?.ok === true &&
    (!part.checks.generated || part.checks.ai_review?.approved === true);
  root.querySelector("[role=status]").textContent = part.status === "published" ? "Published in the student library." :
    allowed ? "This is the saved draft students will receive if you approve it." : "This draft needs passing checks before publication.";
  const sourceRef = part.checks?.source_ref || "";
  const sourceAnchor = part.checks?.source_anchor || "";
  const sourceBlock = (sourceRef || sourceAnchor)
    ? `<details class="study-details" style="margin:8px 0"><summary>Approved textbook source${sourceRef ? " · " + esc(sourceRef) : ""}</summary>${sourceAnchor ? `<p class="small">${esc(sourceAnchor)}</p>` : ""}</details>`
    : "";
  root.insertAdjacentHTML("beforeend", `${sourceBlock}<div data-review-stage></div>
    <div class="flow-strip"><a class="flow-action" href="#/studio/chapter/${encodeURIComponent(chapterId)}">${icon("arrow-left")} Chapter</a>
    ${allowed ? '<button class="flow-action" type="button">Approve and publish this lesson</button>' : ""}</div>`);
  const stageSlot = root.querySelector("[data-review-stage]");
  if (is3DLessonHtml(part.html)) {
    const { core, mountLesson3D } = await loadPlayer3D();
    if (!root.isConnected) return;
    const doc = core.extractEnvelope(part.html);
    if (!doc) throw Error("Saved 3D lesson payload could not be decoded.");
    const instance = mountLesson3D(stageSlot, doc, {
      preview: true,
      embedded: true,
      previewBadge: "Exact draft preview",
      chapterId,
      partId: part.id,
      cloudClient: null,
      onBack: () => { location.hash = `#/studio/chapter/${encodeURIComponent(chapterId)}`; },
    });
    const cleanup = () => {
      if (!stageSlot.isConnected) {
        instance.dispose();
        removeEventListener("hashchange", cleanup);
      }
    };
    addEventListener("hashchange", cleanup);
  } else {
    const frame = document.createElement("iframe");
    frame.className = "studio-preview";
    frame.title = part.title;
    stageSlot.append(frame);
    setReader(frame, part.html);
  }
  const button = root.querySelector("button");
  if (!button) return;
  button.onclick = async () => {
    if (!(await confirmBox(`Publish “${part.title}” to students?`, "Publish lesson")) || !root.isConnected) return;
    button.disabled = true;
    const status = root.querySelector("[role=status]");
    try {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(part.html));
      const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
      const changed = need(await S.sb.rpc("aimers_publish_exact_lesson", {
        p_part_id:part.id, p_chapter_id:chapterId, p_sha256:hash,
      }));
      if (changed !== true) throw Error("The draft changed or its checks no longer pass. Reopen it to review the current version.");
      if (root.isConnected) { status.textContent = "Published in the student library."; button.remove(); }
    } catch (error) {
      if (root.isConnected) { status.textContent = error.message; button.disabled = false; }
    }
  };
}

async function activity() {
  const root = screen("Provider activity", '<p role="status">Reading gateway receipts…</p><button type="button" class="flow-action">Refresh</button><div data-results></div>');
  const refresh = root.querySelector("button");
  const status = root.querySelector("[role=status]");
  async function load() {
    refresh.disabled = true;
    try {
      const data = await api("gateway_dashboard");
      if (!root.isConnected) return;
      const entries = Array.isArray(data.attempts) ? data.attempts : [];
      status.textContent = entries.length ? "Recent recorded model attempts · Time shown in IST" : "No recent provider attempts recorded.";
      root.querySelector("[data-results]").innerHTML = `<ol class="studio-list">${entries.map(item =>
        `<li><strong>${esc(String(item.task).replaceAll("_", " "))}</strong> · ${esc(item.status)}
          <small>${esc(item.family)} / ${esc(item.model)} · ${esc(fmt(item.created_at))}${
            item.actual_input != null && item.actual_output != null ? ` · ${esc(item.actual_input)} input / ${esc(item.actual_output)} output tokens` : ""
          }</small></li>`).join("")}</ol>`;
    } catch (error) {
      if (root.isConnected) status.textContent = error.message;
    } finally { refresh.disabled = false; }
  }
  refresh.onclick = load;
  await load();
}

export function registerStudio() {
  route(/^\/studio$/, curriculum);
  route(/^\/studio\/activity$/, activity);
  route(/^\/studio\/chapter\/([\w-]+)$/, m => chapter(m[1]));
  route(/^\/studio\/review\/([\w-]+)\/([\w-]+)$/, m => review(m[1], m[2]));
}
