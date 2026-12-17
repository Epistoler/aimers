// Teacher screen: the question bank. Import from any AI, review, approve, tag concepts, edit, and handle reports.
import { S, esc, need, toast, dialog, confirmBox, route, $, $$ } from "./core.js";
import { view } from "./shell.js";
import { QTYPES, CHOICE, WRITTEN, importBatch, importPrompt, tagPrompt, applyTags, validateQuestion, addConcepts, parseList } from "./qlib.js";

export const register = () => route(/^\/questions$/, screen);
const st = { chapter: "", tab: "pending", sel: new Set(), text: "" };
const TABS = [["pending", "To review"], ["approved", "Approved"], ["rejected", "Rejected"], ["reported", "Reported"]];
const COLS = "id,chapter_id,concept_id,qtype,marks,q,passage,options,answer,unit,model,rubric,explain,difficulty,status,flags,source,source_ref,created_at";
const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n) + "…" : String(s));
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const copy = async (id) => { const t = $(id); t.select(); try { await navigator.clipboard.writeText(t.value); toast("Copied. Paste it into your AI."); } catch (e) { try { document.execCommand("copy"); toast("Copied."); } catch (x) { toast("Press Ctrl+C to copy."); } } };

async function screen() {
  view('<p class="mut">Loading…</p>');
  const D = { subs: need(await S.sb.from("subjects").select("*").order("position")), chs: need(await S.sb.from("chapters").select("*").order("number")), cons: need(await S.sb.from("concepts").select("*").order("position")) };
  let q = S.sb.from("bank").select(COLS).neq("status", "private").order("created_at", { ascending: false }).limit(2000); if (st.chapter) q = q.eq("chapter_id", st.chapter); D.bank = need(await q);
  D.rep = need(await S.sb.from("question_reports").select("*").eq("status", "open"));
  D.rq = D.rep.length ? need(await S.sb.from("bank").select(COLS).in("id", D.rep.map((r) => r.question_id))) : [];
  D.who = D.rep.length ? need(await S.sb.from("profiles").select("id,display_name,username").in("id", D.rep.map((r) => r.user_id))) : [];
  paint(D);
}
const chName = (D, id) => { const c = D.chs.find((x) => x.id === id); return c ? c.number + ". " + c.title : ""; };
const conName = (D, id) => { const c = D.cons.find((x) => x.id === id); return c ? c.name : ""; };

function paint(D) {
  const cnt = (s) => D.bank.filter((x) => x.status === s).length, list = st.tab === "reported" ? D.rq.filter((x) => !st.chapter || x.chapter_id === st.chapter) : D.bank.filter((x) => x.status === st.tab).filter((x) => !st.text || (x.q + " " + conName(D, x.concept_id)).toLowerCase().includes(st.text.toLowerCase()));
  const nRep = D.rep.length, safe = D.bank.filter((x) => x.status === "pending" && !x.flags.verify && !x.flags.diagram);
  const v = view(`<h1>Question bank</h1><p class="mut">Questions students practise and are tested on. Nothing reaches students until you approve it.</p>
  <div class="row"><div class="grow"><label for="fc">Chapter</label><select id="fc"><option value="">All chapters</option>${D.subs.map((s) => `<optgroup label="${esc(s.name)}">${D.chs.filter((c) => c.subject_id === s.id).map((c) => `<option value="${c.id}" ${st.chapter === c.id ? "selected" : ""}>${c.number}. ${esc(c.title)}</option>`).join("")}</optgroup>`).join("")}</select></div>
   <div class="grow"><label for="fs">Search</label><input id="fs" value="${esc(st.text)}" placeholder="Words in the question or concept"></div></div>
  <div role="tablist" aria-label="Status">${TABS.map(([k, t]) => `<button role="tab" aria-selected="${st.tab === k}" class="${st.tab === k ? "pri" : ""}" data-tab="${k}">${t} (${k === "reported" ? nRep : cnt(k)})</button>`).join("")}</div>
  <details class="card" id="imp"><summary style="cursor:pointer"><b>Add questions with AI</b> <span class="mut small">convert a PDF or book, or write new ones</span></summary>${importPanel(D)}</details>
  ${st.tab === "pending" && safe.length ? `<div class="row"><button class="sun" data-a="safe">Approve all ${safe.length} clean questions</button><button data-a="tag">Tag concepts with AI</button><span class="mut small">Clean means not flagged "check the answer" or "has a diagram".</span></div><div id="tg"></div>` : ""}
  ${st.sel.size ? `<div class="card row" style="position:sticky;top:8px;z-index:5"><b>${st.sel.size} selected</b><button class="pri" data-a="bapp">Approve</button><button data-a="brej">Reject</button><button class="danger" data-a="bdel">Delete</button><select id="bc" aria-label="Set concept" style="width:auto;margin:0"><option value="">Set concept…</option>${D.cons.filter((c) => !st.chapter || c.chapter_id === st.chapter).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select><button data-a="clear">Clear</button></div>` : ""}
  ${list.length ? list.map((x) => card(D, x)).join("") : `<div class="card empty">${st.tab === "pending" ? "Nothing waiting for review." : st.tab === "reported" ? "No open reports from students." : "No questions here yet."}</div>`}`);
  $("#fc").onchange = (e) => { st.chapter = e.target.value; st.sel.clear(); screen(); };
  let t; $("#fs").oninput = (e) => { st.text = e.target.value; clearTimeout(t); t = setTimeout(() => { st.sel.clear(); paint(D); $("#fs").focus(); $("#fs").setSelectionRange(99, 99); }, 300); };
  $$("[data-tab]").forEach((b) => (b.onclick = () => { st.tab = b.dataset.tab; st.sel.clear(); paint(D); }));
  wireImport(D); v.onclick = (e) => act(e, D, safe);
  v.onchange = (e) => { const c = e.target.closest("[data-pick]"); if (c) { c.checked ? st.sel.add(c.dataset.pick) : st.sel.delete(c.dataset.pick); paint(D); } if (e.target.id === "bc" && e.target.value) setConcept(D, e.target.value); };
}
function card(D, x) {
  const rep = D.rep.filter((r) => r.question_id === x.id), who = (id) => { const p = D.who.find((w) => w.id === id); return p ? p.display_name || p.username : "A student"; };
  return `<div class="card"><div class="row" style="align-items:flex-start"><label class="ck" style="padding:0"><input type="checkbox" data-pick="${x.id}" ${st.sel.has(x.id) ? "checked" : ""} aria-label="Select this question"></label><div class="grow">
   <span class="pill">${QTYPES[x.qtype]}</span><span class="pill">${plural(x.marks, "mark")}</span>${x.concept_id ? `<span class="pill">${esc(conName(D, x.concept_id))}</span>` : '<span class="pill w">no concept</span>'}${x.flags.verify ? '<span class="pill w">check the answer</span>' : ""}${x.flags.diagram ? '<span class="pill w">has a diagram</span>' : ""}${x.difficulty ? `<span class="pill">${x.difficulty}</span>` : ""}${!st.chapter ? `<span class="mut small"> ${esc(chName(D, x.chapter_id))}</span>` : ""}
   <p style="margin:6px 0">${esc(clip(x.q, 260))}</p>
   ${CHOICE.includes(x.qtype) ? `<ol type="A" class="small" style="margin:4px 0 4px 20px">${(x.options || []).map((o, i) => `<li ${String(i) === x.answer ? 'style="font-weight:700;color:var(--ok)"' : ""}>${esc(o)}</li>`).join("")}</ol>` : x.qtype === "num" ? `<p class="small">Answer: <b>${esc(x.answer)}</b> ${esc(x.unit || "")}</p>` : `<details class="small"><summary>Model answer and marking points</summary><p>${esc(x.model)}</p><ul>${(x.rubric || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul></details>`}
   ${rep.map((r) => `<div class="wn"><b>${esc(who(r.user_id))}</b> reported: ${esc(r.reason || "no reason given")} <button data-a="resolve" data-id="${r.id}">Dismiss report</button></div>`).join("")}
   <div>${x.status !== "approved" ? `<button class="pri" data-a="approve" data-id="${x.id}">Approve</button>` : ""}<button data-a="edit" data-id="${x.id}">Edit</button>${x.status !== "rejected" ? `<button data-a="reject" data-id="${x.id}">Reject</button>` : ""}<button class="danger" data-a="del" data-id="${x.id}">Delete</button></div></div></div></div>`;
}
async function act(e, D, safe) {
  const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a, id = b.dataset.id, x = D.bank.concat(D.rq).find((q) => q.id === id), ids = [...st.sel];
  try {
    if (a === "approve") need(await S.sb.from("bank").update({ status: "approved" }).eq("id", id));
    else if (a === "reject") { need(await S.sb.from("bank").update({ status: "rejected" }).eq("id", id)); for (const r of D.rep.filter((r) => r.question_id === id)) need(await S.sb.from("question_reports").update({ status: "resolved" }).eq("id", r.id)); }
    else if (a === "del") { if (!(await confirmBox("Delete this question for good? Past answers keep their marks.", "Delete"))) return; need(await S.sb.from("bank").delete().eq("id", id)); }
    else if (a === "resolve") need(await S.sb.from("question_reports").update({ status: "resolved" }).eq("id", id));
    else if (a === "edit") { const r = await editQuestion(x, D); if (!r) return; need(await S.sb.from("bank").update(r).eq("id", id)); toast("Saved."); }
    else if (a === "safe") { if (!(await confirmBox("Approve " + plural(safe.length, "clean question") + " so students can see them?", "Approve"))) return; need(await S.sb.from("bank").update({ status: "approved" }).in("id", safe.map((q) => q.id))); toast(plural(safe.length, "question") + " approved."); }
    else if (a === "bapp") { need(await S.sb.from("bank").update({ status: "approved" }).in("id", ids)); st.sel.clear(); }
    else if (a === "brej") { need(await S.sb.from("bank").update({ status: "rejected" }).in("id", ids)); st.sel.clear(); }
    else if (a === "bdel") { if (!(await confirmBox("Delete " + plural(ids.length, "question") + " for good?", "Delete"))) return; need(await S.sb.from("bank").delete().in("id", ids)); st.sel.clear(); }
    else if (a === "clear") { st.sel.clear(); return paint(D); }
    else if (a === "tag") return tagHelper(D);
    else return;
    await screen();
  } catch (err) { toast(err.message, "bad"); }
}
async function setConcept(D, cid) { try { need(await S.sb.from("bank").update({ concept_id: cid }).in("id", [...st.sel])); toast("Concept set."); st.sel.clear(); await screen(); } catch (err) { toast(err.message, "bad"); } }

// ---------- AI helpers: copy a prompt, paste the answer ----------
function tagHelper(D) {
  const rows = D.bank.filter((x) => x.status === "pending" && !x.concept_id && (!st.chapter || x.chapter_id === st.chapter)), chs = [...new Set(rows.map((r) => r.chapter_id))];
  if (!rows.length) return toast("Every question here already has a concept.");
  if (chs.length > 1) return toast("Choose one chapter first, so the AI picks from that chapter's concepts.", "bad");
  const cons = D.cons.filter((c) => c.chapter_id === chs[0]); if (!cons.length) return toast("Add concepts to this chapter first (Lessons → chapter → Concepts).", "bad");
  const slice = rows.slice(0, 40);
  $("#tg").innerHTML = `<div class="card"><h3>Tag ${slice.length} questions</h3><textarea id="tp" readonly style="min-height:120px">${esc(tagPrompt(slice, cons))}</textarea><button class="pri" id="tc">Copy prompt</button><label for="tr">Paste the AI's reply</label><textarea id="tr" style="min-height:90px"></textarea><button class="pri" id="ta">Apply tags</button></div>`;
  $("#tc").onclick = () => copy("#tp");
  $("#ta").onclick = async () => { try { const r = applyTags($("#tr").value, slice, cons); if (r.error) return toast(r.error, "bad"); for (const x of slice.filter((y) => y.concept_id)) need(await S.sb.from("bank").update({ concept_id: x.concept_id }).eq("id", x.id)); toast(plural(r.applied, "question") + " tagged."); await screen(); } catch (err) { toast(err.message, "bad"); } };
}
function importPanel(D) {
  return `<div class="row" style="margin-top:10px"><div class="grow"><label for="ic">Chapter these questions belong to</label><select id="ic">${D.chs.map((c) => `<option value="${c.id}" ${st.chapter === c.id ? "selected" : ""}>${c.number}. ${esc(c.title)}</option>`).join("")}</select></div>
   <div class="grow"><label for="im">What do you have?</label><select id="im"><option value="convert">Questions from a PDF or book (paste the text)</option><option value="make">Notes only (AI writes new questions)</option></select></div><div class="grow"><label for="in">How many (new questions)</label><input id="in" type="number" min="1" max="40" value="10"></div></div>
   <label>Question types</label><div>${Object.keys(QTYPES).map((k) => `<label class="ck" style="display:inline-flex;margin-right:14px"><input type="checkbox" class="it" value="${k}" ${k === "mcq" || k === "sa" ? "checked" : ""}>${QTYPES[k]}</label>`).join("")}</div>
   <label for="is">Paste the text. For a PDF: open it, select all, copy, paste. For a scanned PDF, give the PDF to an AI that can read images and use the prompt there.</label><textarea id="is">${esc(st.text2 || "")}</textarea>
   <button class="pri" id="ip">1 · Make the prompt</button><div id="ipo"></div>
   <h3 style="margin-top:16px">2 · Paste the AI's answer</h3><textarea id="ir" placeholder="Paste the JSON here" style="min-height:110px"></textarea><input type="file" id="iff" accept=".json,.txt" aria-label="Or open a saved file"><button class="pri" id="ik">Check the questions</button><div id="iro"></div>`;
}
function wireImport(D) {
  const chap = () => D.chs.find((c) => c.id === $("#ic").value);
  $("#ip").onclick = () => { const c = chap(); st.text2 = $("#is").value; const sub = D.subs.find((s) => s.id === c.subject_id); $("#ipo").innerHTML = `<textarea id="ipt" readonly style="min-height:160px">${esc(importPrompt({ subject: sub ? sub.name : "", chapter: c.title, mode: $("#im").value === "convert" ? "convert" : "make", concepts: D.cons.filter((k) => k.chapter_id === c.id), types: $$(".it:checked").map((x) => x.value), n: +$("#in").value || 10, source: $("#is").value.trim() }))}</textarea><button class="pri" id="ic2">Copy prompt</button>`; $("#ic2").onclick = () => copy("#ipt"); };
  $("#iff").onchange = async (e) => { if (e.target.files[0]) { $("#ir").value = await e.target.files[0].text(); $("#ik").click(); } };
  $("#ik").onclick = async () => {
    const ex = need(await S.sb.from("bank").select("id,q").neq("status", "private")), r = importBatch($("#ir").value, { chapters: D.chs, concepts: D.cons, existing: ex, defaultChapterId: $("#ic").value });
    $("#iro").innerHTML = `${r.rows.length ? `<div class="okb"><b>${plural(r.rows.length, "question")} look usable.</b> Untick any you do not want. Duplicates start unticked.</div><div class="card scroll"><table><tr><th></th><th>Type</th><th>Question</th><th>Concept</th><th>Notes</th></tr>${r.rows.map((x, i) => `<tr><td><input type="checkbox" class="ik" value="${i}" ${x.duplicateOf ? "" : "checked"} aria-label="Include question ${x.index + 1}"></td><td>${QTYPES[x.row.qtype]}</td><td>${esc(clip(x.row.q, 110))}</td><td>${x.row.concept_id ? esc(conName(D, x.row.concept_id)) : x.newConcept ? `<span class="pill w">new: ${esc(x.newConcept)}</span>` : '<span class="mut">none</span>'}</td><td class="small">${x.notes.map(esc).join("<br>")}</td></tr>`).join("")}</table></div>
     <label class="ck"><input type="checkbox" id="inc" checked>Create the new concepts the AI mentioned</label><button class="sun" id="iadd">Add to the review queue</button>` : ""}
     ${r.rejected.length ? `<h3>Could not use ${plural(r.rejected.length, "question")}</h3>${r.rejected.map((x) => `<div class="err"><b>#${x.index + 1}</b> ${esc(x.errors.join(" "))}</div>`).join("")}<div class="card"><b>Fix prompt.</b> Send this back to the AI with its reply:<textarea id="ifx" readonly style="min-height:80px">Fix these problems and reply with the full corrected JSON only:\n${esc(r.rejected.map((x) => "Question " + (x.index + 1) + ": " + x.errors.join(" ")).join("\n"))}</textarea><button id="ifc">Copy</button></div>` : ""}`;
    if ($("#ifc")) $("#ifc").onclick = () => copy("#ifx");
    if ($("#iadd")) $("#iadd").onclick = async () => {
      try {
        const keep = $$(".ik:checked").map((x) => r.rows[+x.value]); if (!keep.length) return toast("Tick at least one question.", "bad");
        if ($("#inc").checked) { const by = {}; keep.filter((x) => x.newConcept && !x.row.concept_id).forEach((x) => (by[x.row.chapter_id] = (by[x.row.chapter_id] || new Set()).add(x.newConcept))); for (const ch in by) { await addConcepts(S.sb, ch, [...by[ch]]); const now = need(await S.sb.from("concepts").select("*").eq("chapter_id", ch)); keep.filter((x) => x.row.chapter_id === ch && x.newConcept).forEach((x) => { const c = now.find((k) => k.name.toLowerCase() === x.newConcept.toLowerCase()); if (c) x.row.concept_id = c.id; }); } }
        for (let i = 0; i < keep.length; i += 100) need(await S.sb.from("bank").insert(keep.slice(i, i + 100).map((x) => x.row)));
        toast(plural(keep.length, "question") + " added. Review them in the To review tab."); st.tab = "pending"; st.sel.clear(); await screen();
      } catch (err) { toast(err.message, "bad"); }
    };
  };
}

// ---------- edit one question ----------
function form(d, cons, err) {
  const t = d.type, ch = CHOICE.includes(t);
  return `<h3>Edit ${QTYPES[t]} question</h3>${err ? `<div class="err">${esc(err)}</div>` : ""}<div style="max-height:62vh;overflow:auto;padding:2px">
   <label>Question<textarea id="eq" style="min-height:90px">${esc(d.q)}</textarea></label>
   ${t === "case" || d.passage ? `<label>Case passage<textarea id="ep" style="min-height:80px">${esc(d.passage || "")}</textarea></label>` : ""}
   ${ch ? [0, 1, 2, 3].map((i) => `<div class="row"><label class="ck" style="padding:0"><input type="radio" name="ea" value="${i}" ${String(d.answer) === String(i) ? "checked" : ""} aria-label="Option ${"ABCD"[i]} is correct"></label><div class="grow"><input class="eo" value="${esc((d.options || [])[i] || "")}" aria-label="Option ${"ABCD"[i]}" style="margin:2px 0"></div></div>`).join("") + '<p class="mut small">Tick the circle beside the correct option.</p>'
    : t === "num" ? `<div class="row"><div class="grow"><label>Answer (number)<input id="en" value="${esc(d.answer == null ? "" : d.answer)}"></label></div><div class="grow"><label>Unit<input id="eu" value="${esc(d.unit || "")}"></label></div></div>`
    : `<label>Model answer<textarea id="em">${esc(d.model || "")}</textarea></label><label>Marking points, one per line<textarea id="er">${esc((d.rubric || []).join("\n"))}</textarea></label>`}
   <div class="row"><div class="grow"><label>Marks<input id="emk" type="number" min="1" max="10" value="${d.marks}" ${ch ? "disabled" : ""}></label></div><div class="grow"><label>Difficulty<select id="ed"><option value="">—</option>${["easy", "medium", "hard"].map((x) => `<option ${d.difficulty === x ? "selected" : ""}>${x}</option>`).join("")}</select></label></div><div class="grow"><label>Concept<select id="ec"><option value="">None</option>${cons.map((c) => `<option value="${c.id}" ${d.concept_id === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label></div></div>
   <label>Explanation shown after answering<textarea id="ex" style="min-height:70px">${esc(d.explain || "")}</textarea></label>
   ${d.flags && (d.flags.verify || d.flags.diagram) ? `<label class="ck"><input type="checkbox" id="eck">I have checked the answer${d.flags.diagram ? " and added the diagram" : ""}, remove the warnings</label>` : ""}</div>
   <div class="row" style="margin-top:10px"><button class="pri" data-act="ok">Save</button><button data-act="no">Cancel</button></div>`;
}
async function editQuestion(x, D) {
  const cons = D.cons.filter((c) => c.chapter_id === x.chapter_id); let d = { type: x.qtype, q: x.q, passage: x.passage, options: x.options, answer: x.answer, unit: x.unit, model: x.model, rubric: x.rubric, marks: x.marks, difficulty: x.difficulty, concept_id: x.concept_id, explain: x.explain, flags: x.flags || {} }, err = "";
  for (;;) {
    const r = await dialog(form(d, cons, err), { read: (m) => ({ q: m.querySelector("#eq").value, passage: (m.querySelector("#ep") || {}).value, options: [...m.querySelectorAll(".eo")].map((i) => i.value), answer: (m.querySelector("input[name=ea]:checked") || m.querySelector("#en") || {}).value, unit: (m.querySelector("#eu") || {}).value, model: (m.querySelector("#em") || {}).value, rubric: ((m.querySelector("#er") || {}).value || "").split("\n").map((s) => s.trim()).filter(Boolean), marks: (m.querySelector("#emk") || {}).value, difficulty: m.querySelector("#ed").value || null, concept_id: m.querySelector("#ec").value || null, explain: m.querySelector("#ex").value, checked: !!(m.querySelector("#eck") || {}).checked }) });
    if (!r) return null; const t = x.qtype, vq = validateQuestion({ type: t, q: r.q, passage: r.passage, options: CHOICE.includes(t) ? r.options : undefined, answer: r.answer, unit: r.unit, model: r.model, rubric: r.rubric, marks: r.marks, difficulty: r.difficulty, explain: r.explain });
    d = { ...d, ...r, type: t, flags: d.flags }; if (vq.errors.length) { err = vq.errors.join(" "); continue; }
    const flags = { ...(x.flags || {}) }; if (r.checked) { delete flags.verify; delete flags.diagram; }
    return { q: vq.row.q, passage: vq.row.passage, options: vq.row.options, answer: vq.row.answer, unit: vq.row.unit, model: vq.row.model, rubric: vq.row.rubric, marks: vq.row.marks, difficulty: vq.row.difficulty, explain: vq.row.explain, concept_id: r.concept_id, flags };
  }
}
