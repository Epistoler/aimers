// Teacher screens for lessons: subjects and chapters, the parts of a chapter, the upload editor with the
// checker and a live preview, version history, the AI prompt helpers and the concept manager.
import { S, esc, need, toast, dialog, confirmBox, askBox, route, go, $, $$ } from "./core.js";
import { view } from "./shell.js";
import { analyze, slideTexts, suggestConcepts, injectBridge, FRAME, outlinePrompt, lessonPrompt } from "./lessonlib.js";
import { renameConcept, mergeConcepts, addConcepts } from "./qlib.js";

export function register() {
  route(/^\/lessons$/, home);
  route(/^\/lessons\/([\w-]+)$/, (m) => chapter(m[1]));
  route(/^\/lessons\/([\w-]+)\/new$/, (m) => editor(m[1], null));
  route(/^\/lessons\/([\w-]+)\/edit\/([\w-]+)$/, (m) => editor(m[1], m[2]));
}
let stopListening = null; const stop = () => { if (stopListening) { stopListening(); stopListening = null; } };
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
async function copyFrom(id, note) { const t = $(id); t.select(); try { await navigator.clipboard.writeText(t.value); toast("Copied. Paste it into your AI."); } catch (e) { try { document.execCommand("copy"); toast("Copied."); } catch (x) { toast("Press Ctrl+C to copy the selected text."); } } }

// ---------- subjects and chapters ----------
async function home() {
  stop(); view('<p class="mut">Loading…</p>');
  const subs = need(await S.sb.from("subjects").select("*").order("position")), chs = need(await S.sb.from("chapters").select("*").order("number")), parts = need(await S.sb.from("parts").select("id,chapter_id,status"));
  const v = view(`<h1>Lessons</h1><p class="mut">Choose a chapter to add or manage its lesson parts.</p>
  ${subs.map((s) => `<h2>${esc(s.name)}</h2><div class="row" style="align-items:stretch">${chs.filter((c) => c.subject_id === s.id).map((c) => { const ps = parts.filter((p) => p.chapter_id === c.id), pub = ps.filter((p) => p.status === "published").length;
    return `<a class="card" style="flex:1;min-width:230px;margin:6px 0;text-decoration:none;color:inherit" href="#/lessons/${c.id}"><span class="mut small">Chapter ${c.number}</span><br><b>${esc(c.title)}</b><br><span class="pill ${ps.length ? "" : "w"}">${plural(ps.length, "part")}</span><span class="pill ${pub ? "" : "w"}">${pub} published</span></a>`; }).join("") || '<p class="mut small">No chapters yet.</p>'}</div>
   <button data-a="addch" data-id="${esc(s.id)}">+ Add chapter to ${esc(s.name)}</button>`).join("") || '<div class="card empty">No subjects yet. Add your first one below.</div>'}
  <h2>Subjects</h2><button data-a="addsub">+ Add subject</button>`);
  v.onclick = async (e) => {
    const b = e.target.closest("[data-a]"); if (!b) return;
    try {
      if (b.dataset.a === "addsub") { const n = await askBox("New subject", "Name, e.g. Science", { ok: "Add" }); if (!n) return; need(await S.sb.from("subjects").insert({ id: n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), name: n, position: subs.length + 1 })); }
      if (b.dataset.a === "addch") {
        const sid = b.dataset.id, next = Math.max(0, ...chs.filter((c) => c.subject_id === sid).map((c) => c.number)) + 1;
        const r = await dialog(`<h3>New chapter</h3><label>Chapter number<input id="cn" type="number" min="1" value="${next}"></label><label>Title<input id="ct" placeholder="Chemical Reactions and Equations"></label><div class="row"><button class="pri" data-act="ok">Add</button><button data-act="no">Cancel</button></div>`, { read: (d) => ({ n: +d.querySelector("#cn").value, t: d.querySelector("#ct").value.trim() }) });
        if (!r || !r.t || !r.n) return; need(await S.sb.from("chapters").insert({ subject_id: sid, number: r.n, title: r.t }));
      }
      await home();
    } catch (err) { toast(err.message, "bad"); }
  };
}

// ---------- one chapter: its parts, prompts and concepts ----------
async function chapter(id) {
  stop(); view('<p class="mut">Loading…</p>');
  const ch = need(await S.sb.from("chapters").select("*").eq("id", id).maybeSingle()); if (!ch) throw new Error("Chapter not found.");
  const sub = need(await S.sb.from("subjects").select("*").eq("id", ch.subject_id).maybeSingle()), parts = need(await S.sb.from("parts").select("id,code,title,position,status,concepts,checks,n_slides,published_at,updated_at").eq("chapter_id", id).order("position")),
    concepts = need(await S.sb.from("concepts").select("*").eq("chapter_id", id).order("position")), txt = need(await S.sb.from("chapter_text").select("body").eq("chapter_id", id).maybeSingle());
  const v = view(`<p class="small"><a href="#/lessons">← All chapters</a></p><h1>${esc(ch.title)}</h1><p class="mut">${esc(sub ? sub.name : "")} · Chapter ${ch.number}</p>
  <div class="row"><a class="btn pri" href="#/lessons/${id}/new">+ Add lesson part</a><button data-a="prompts">Get AI prompts</button></div><div id="pr"></div>
  <h2>Lesson parts (${parts.length})</h2>
  ${parts.length ? `<div class="card scroll"><table><tr><th>Code</th><th>Title</th><th>Slides</th><th>Concepts</th><th>Status</th><th></th></tr>${parts.map((p, i) => `<tr><td><b>${esc(p.code || "")}</b></td><td>${esc(p.title)}</td><td>${p.n_slides == null ? "" : p.n_slides}</td><td>${(p.concepts || []).map((c) => `<span class="pill">${esc(c)}</span>`).join("")}</td>
   <td><span class="pill ${p.status === "published" ? "" : "w"}">${p.status === "published" ? "Published" : "Draft"}</span>${p.checks && p.checks.ok === false ? '<span class="pill b">Has errors</span>' : ""}</td>
   <td style="white-space:nowrap"><a class="btn" href="#/lessons/${id}/edit/${p.id}">Open</a><button data-a="${p.status === "published" ? "unpub" : "pub"}" data-id="${p.id}">${p.status === "published" ? "Unpublish" : "Publish"}</button><button data-a="up" data-id="${p.id}" ${i === 0 ? "disabled" : ""} aria-label="Move up">↑</button><button data-a="down" data-id="${p.id}" ${i === parts.length - 1 ? "disabled" : ""} aria-label="Move down">↓</button><button class="danger" data-a="del" data-id="${p.id}">Delete</button></td></tr>`).join("")}</table></div>` : '<div class="card empty">No lesson parts yet. Use "Get AI prompts" to plan the chapter, then add each part you build.</div>'}
  <h2>Concepts (${concepts.length})</h2><p class="mut small">Concepts are the topics your performance reports are grouped by. Tag every lesson part and question with them.</p>
  <div class="card">${concepts.length ? concepts.map((c) => `<div class="row" style="padding:4px 0"><span class="grow">${esc(c.name)}</span><button data-a="rn" data-id="${c.id}">Rename</button><button data-a="mg" data-id="${c.id}">Merge into…</button><button class="danger" data-a="dc" data-id="${c.id}">Delete</button></div>`).join("") : '<p class="mut small">No concepts yet.</p>'}
   <label for="nc" style="margin-top:12px">Add concepts, one per line</label><textarea id="nc" style="min-height:70px" placeholder="Balancing equations&#10;Types of reactions"></textarea><button class="pri" data-a="addc">Add concepts</button></div>`);
  v.onclick = async (e) => {
    const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a, pid = b.dataset.id, i = parts.findIndex((p) => p.id === pid);
    try {
      if (a === "prompts") return prompts(ch, sub, parts, concepts, txt && txt.body);
      if (a === "pub" || a === "unpub") { if (a === "pub" && parts[i].checks && parts[i].checks.ok === false) return toast("Fix the errors in this lesson before publishing. Open it to see them.", "bad"); need(await S.sb.from("parts").update(a === "pub" ? { status: "published", published_at: new Date().toISOString() } : { status: "draft" }).eq("id", pid)); toast(a === "pub" ? "Published. Students can see it." : "Back to draft. Students can no longer see it."); }
      else if (a === "up" || a === "down") { const j = a === "up" ? i - 1 : i + 1, o = parts[j]; need(await S.sb.from("parts").update({ position: o.position }).eq("id", parts[i].id)); need(await S.sb.from("parts").update({ position: parts[i].position === o.position ? o.position + (a === "up" ? -1 : 1) : parts[i].position }).eq("id", o.id)); }
      else if (a === "del") { if (!(await confirmBox('Delete "' + parts[i].title + '"? Student progress on it is lost.', "Delete"))) return; need(await S.sb.from("parts").delete().eq("id", pid)); }
      else if (a === "addc") { const names = $("#nc").value.split("\n").map((x) => x.trim()).filter(Boolean); if (!names.length) return toast("Type at least one concept.", "bad"); const r = await addConcepts(S.sb, id, names); toast(plural(r.added, "concept") + " added."); }
      else if (a === "rn") { const c = concepts.find((x) => x.id === pid), n = await askBox("Rename concept", "New name", { value: c.name }); if (!n) return; await renameConcept(S.sb, pid, n); }
      else if (a === "mg") { const c = concepts.find((x) => x.id === pid), others = concepts.filter((x) => x.id !== pid); if (!others.length) return toast("There is no other concept to merge into.", "bad");
        const to = await dialog(`<h3>Merge "${esc(c.name)}" into…</h3><p class="mut small">Questions, past answers and lesson tags move to the chosen concept. This cannot be undone.</p>${others.map((o, k) => `<label class="ck"><input type="radio" name="mt" value="${o.id}" ${k ? "" : "checked"}>${esc(o.name)}</label>`).join("")}<div class="row"><button class="pri" data-act="ok">Merge</button><button data-act="no">Cancel</button></div>`, { read: (d) => (d.querySelector("input:checked") || {}).value });
        if (!to) return; await mergeConcepts(S.sb, pid, to); toast("Merged."); }
      else if (a === "dc") { if (!(await confirmBox('Delete the concept "' + concepts.find((x) => x.id === pid).name + '"? Questions keep their text but lose this tag.', "Delete"))) return; need(await S.sb.from("concepts").delete().eq("id", pid)); }
      await chapter(id);
    } catch (err) { toast(err.message, "bad"); }
  };
}
function prompts(ch, sub, parts, concepts, text) {
  const box = $("#pr"); if (box.innerHTML) { box.innerHTML = ""; return; }
  box.innerHTML = `<div class="card"><h3>AI prompts (copy, paste into any AI, bring the answer back)</h3>
  <label for="ps">Source text for this chapter (NCERT pages or your notes)</label><textarea id="ps">${esc(text || "")}</textarea>
  <div class="row"><button id="po" class="pri">1 · Make the chapter-plan prompt</button></div>
  <h3 style="margin-top:14px">2 · Write one lesson part</h3><div class="row"><div class="grow"><label for="pc">Part code</label><input id="pc" value="${esc((sub ? sub.name[0] : "S").toUpperCase() + String(ch.number).padStart(2, "0"))}-${String.fromCharCode(65 + parts.length)}"></div><div class="grow"><label for="pt">Part title</label><input id="pt"></div></div>
  <label for="pv">What this part covers</label><input id="pv"><label>Concepts for this part</label>${concepts.map((c) => `<label class="ck"><input type="checkbox" class="pcc" value="${esc(c.name)}">${esc(c.name)}</label>`).join("") || '<p class="mut small">Add concepts below first.</p>'}
  <button id="pl" class="pri">Make the lesson prompt</button><div id="po2"></div></div>`;
  const show = (t) => { $("#po2").innerHTML = `<textarea id="pxt" readonly style="min-height:200px">${esc(t)}</textarea><button class="pri" id="cp">Copy prompt</button><p class="mut small">When the AI answers with the HTML file, save it as a .html file and add it with "Add lesson part".</p>`; $("#cp").onclick = () => copyFrom("#pxt"); };
  $("#po").onclick = () => show(outlinePrompt({ chapter: ch.title, subject: sub ? sub.name : "", code: $("#pc").value.split("-")[0], source: $("#ps").value }));
  $("#pl").onclick = () => show(lessonPrompt({ code: $("#pc").value, title: $("#pt").value, subject: sub ? sub.name : "", chapter: ch.title, concepts: $$(".pcc:checked").map((x) => x.value), covers: $("#pv").value, outline: parts, source: $("#ps").value }));
}

// ---------- add or edit one lesson part ----------
async function editor(chId, partId) {
  stop(); view('<p class="mut">Loading…</p>');
  const ch = need(await S.sb.from("chapters").select("*").eq("id", chId).maybeSingle()); if (!ch) throw new Error("Chapter not found.");
  const concepts = need(await S.sb.from("concepts").select("*").eq("chapter_id", chId).order("position")), sibs = need(await S.sb.from("parts").select("id,position").eq("chapter_id", chId));
  let part = null, versions = []; if (partId) { part = need(await S.sb.from("parts").select("*").eq("id", partId).maybeSingle()); if (!part) throw new Error("Lesson part not found."); versions = need(await S.sb.from("part_versions").select("id,saved_at").eq("part_id", partId).order("saved_at", { ascending: false }).limit(10)); }
  let html = part ? part.html : "", res = null, oldHtml = html;
  const v = view(`<p class="small"><a href="#/lessons/${chId}">← ${esc(ch.title)}</a></p><h1>${part ? "Edit lesson part" : "Add a lesson part"}</h1>
  <div class="card"><div class="row"><div class="grow"><label for="pcd">Code (e.g. SC01-A)</label><input id="pcd" value="${esc(part ? part.code : "")}"></div><div class="grow" style="flex:3"><label for="ptt">Title</label><input id="ptt" value="${esc(part ? part.title : "")}"></div></div>
   <label for="pf">${part ? "Replace the lesson file (optional)" : "Lesson file (.html)"}</label><input id="pf" type="file" accept=".html,.htm,text/html">
   <details><summary class="small mut" style="cursor:pointer">Or paste the HTML</summary><textarea id="pp" style="min-height:140px" placeholder="Paste the whole HTML file here"></textarea></details></div>
  <div id="rep"></div>
  <div id="after" hidden>
   <div class="card"><h3>Concepts in this lesson</h3><div id="cc">${concepts.map((c) => `<label class="ck"><input type="checkbox" class="cb" value="${esc(c.name)}" ${part && (part.concepts || []).includes(c.name) ? "checked" : ""}>${esc(c.name)}<span class="pill w sg" data-n="${esc(c.name)}" hidden>found in slides</span></label>`).join("") || '<p class="mut small">No concepts in this chapter yet.</p>'}</div>
    <label for="nw">New concepts (comma separated)</label><input id="nw" placeholder="Redox, Corrosion"><p id="miss" class="mut small"></p></div>
   <details class="card"><summary style="cursor:pointer"><b>Slides</b> <span class="mut small" id="sc"></span></summary><div class="scroll"><table id="st"></table></div></details>
   <h2>Preview</h2><p class="mut small">This is exactly how a student sees it, in a secure frame. Click through it and answer a few things.</p>
   <div class="card" style="padding:8px"><iframe id="lf" title="Lesson preview" style="width:100%;height:min(620px,70vh);border:0;border-radius:10px;background:#fff"></iframe></div>
   <div class="card" id="mon"><b>Tracking monitor</b> <span class="mut small">what the tracker would receive</span><div id="ml" class="small" style="margin-top:6px">Waiting for the lesson…</div></div></div>
  ${versions.length ? `<details class="card"><summary style="cursor:pointer"><b>Earlier versions</b> (${versions.length})</summary>${versions.map((x) => `<div class="row" style="padding:4px 0"><span class="grow small">${new Date(x.saved_at).toLocaleString("en-IN")}</span><button data-a="restore" data-id="${x.id}">Load this version</button></div>`).join("")}</details>` : ""}
  <div class="row" style="margin:14px 0"><button class="pri" id="sv" disabled>Save as draft</button><button class="sun" id="pb" disabled>${part && part.status === "published" ? "Save and keep published" : "Save and publish"}</button><a class="btn" href="#/lessons/${chId}">Cancel</a></div>`);
  const setBusy = (b) => { $("#sv").disabled = b || !res || !res.ok; $("#pb").disabled = b || !res || !res.ok; };
  function check(text) {
    html = text; res = analyze(html); const st = res.stats;
    $("#rep").innerHTML = `<div class="card"><h3>Check result</h3><p><span class="pill">${plural(st.slides, "slide")}</span><span class="pill">${st.words} words</span><span class="pill">${st.interactivePct}% interactive</span><span class="pill">${Math.round(st.bytes / 1000)} KB</span></p>
     ${res.issues.map((i) => `<div class="${i.level === "error" ? "err" : i.level === "warn" ? "wn" : "okb"}">${i.level === "error" ? "<b>Fix:</b> " : ""}${esc(i.msg)}</div>`).join("")}${res.ok ? '<div class="okb"><b>No errors.</b> This lesson can be published.</div>' : ""}</div>`;
    $("#after").hidden = !res.slides.length; if (!$("#ptt").value && st.title) $("#ptt").value = st.title;
    const sug = suggestConcepts(res.slides, concepts), found = new Set(sug.per.flat());
    $$(".sg").forEach((s) => { const hit = found.has(s.dataset.n); s.hidden = !hit; if (hit && !(part && (part.concepts || []).length)) s.closest("label").querySelector(".cb").checked = true; });
    $("#miss").textContent = concepts.length && sug.missing.length ? "Not found in any slide: " + sug.missing.join(", ") + "." : "";
    $("#sc").textContent = "(" + res.slides.length + ")"; $("#st").innerHTML = '<tr><th>#</th><th>Title</th><th>Words</th><th>Interactive</th></tr>' + res.slides.map((s) => `<tr><td>${s.n}</td><td>${esc(s.title)}</td><td>${s.words}</td><td>${s.interactive ? "Yes" : '<span class="mut">No</span>'}</td></tr>`).join("");
    setBusy(false);
    if (res.slides.length) { const f = $("#lf"); f.setAttribute("sandbox", FRAME.sandbox); f.setAttribute("csp", FRAME.csp); f.srcdoc = injectBridge(html); $("#ml").textContent = "Waiting for the lesson…"; }
  }
  stop(); const log = [], onMsg = (e) => { const f = $("#lf"); if (!f || e.source !== f.contentWindow || !e.data || typeof e.data.type !== "string") return; const d = e.data;
    if (d.type === "aimers:slide") $("#ml").dataset.s = "Slide " + d.slide + " of " + d.total; else if (d.type === "aimers:answer") log.unshift("Slide " + d.slide + ": " + (d.correct ? "correct" : "wrong") + (d.concept ? " · " + d.concept : "")); else if (d.type === "aimers:done") log.unshift("Lesson finished");
    $("#ml").innerHTML = esc($("#ml").dataset.s || "") + (log.length ? "<br>" + log.slice(0, 6).map(esc).join("<br>") : "<br><span class=mut>No answers reported yet.</span>"); };
  addEventListener("message", onMsg); stopListening = () => removeEventListener("message", onMsg);
  $("#pf").onchange = async (e) => { const f = e.target.files[0]; if (f) check(await f.text()); };
  let t; $("#pp").oninput = () => { clearTimeout(t); t = setTimeout(() => $("#pp").value.trim() && check($("#pp").value), 400); };
  if (part) check(html);
  v.addEventListener("click", async (e) => { const b = e.target.closest("[data-a=restore]"); if (!b) return; try { const r = need(await S.sb.from("part_versions").select("html").eq("id", b.dataset.id).maybeSingle()); if (r) { check(r.html); toast("Earlier version loaded. Save to keep it."); } } catch (err) { toast(err.message, "bad"); } });
  async function save(publish) {
    const code = $("#pcd").value.trim(), title = $("#ptt").value.trim(); if (!title) return toast("Give the lesson a title.", "bad"); if (!res || !res.ok) return toast("Fix the errors first.", "bad");
    setBusy(true);
    try {
      const fresh = $("#nw").value.split(",").map((x) => x.trim()).filter(Boolean); if (fresh.length) await addConcepts(S.sb, chId, fresh);
      const names = [...$$(".cb:checked").map((x) => x.value), ...fresh.filter((n) => !$$(".cb:checked").some((x) => x.value.toLowerCase() === n.toLowerCase()))];
      const row = { code, title, html, slide_texts: slideTexts(res.slides), concepts: names, checks: { ok: res.ok, issues: res.issues, stats: res.stats }, updated_at: new Date().toISOString() };
      if (publish || (part && part.status === "published")) { row.status = "published"; if (!part || part.status !== "published") row.published_at = new Date().toISOString(); } else if (!part) row.status = "draft";
      if (part) { if (html !== oldHtml) need(await S.sb.from("part_versions").insert({ part_id: part.id, html: oldHtml })); need(await S.sb.from("parts").update(row).eq("id", part.id)); }
      else need(await S.sb.from("parts").insert({ ...row, chapter_id: chId, position: Math.max(0, ...sibs.map((p) => p.position || 0)) + 1 }));
      toast(row.status === "published" ? "Saved and published." : "Saved as a draft."); go("/lessons/" + chId);
    } catch (err) { toast(err.message, "bad"); setBusy(false); }
  }
  $("#sv").onclick = () => save(false); $("#pb").onclick = () => save(true);
}
