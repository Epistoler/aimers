// Teacher calendar: plan lessons, practice and quizzes for each class, see how many students did each, and load your 2026-27 plan.
import { S, esc, need, toast, dialog, confirmBox, route, query, $, $$ } from "./core.js";
import { view } from "./shell.js";
import { buildPlan, allCodes, titleOf, SUBJECT, LESSONS } from "./plan.js";
import { icon } from "./icons.js";

export const register = () => route(/^\/calendar$/, screen);
const st = { cls: "", month: "", sel: "" };
const ICON = { lesson: "📖", practice: "✏️", quiz: "📝", test: "🧪", note: "🗒️" }, KIND = { lesson: "Lesson", practice: "Practice", quiz: "Quiz", test: "Test", note: "Note" };
const ist = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const pad = (n) => String(n).padStart(2, "0"), lastDay = (m) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };
const shift = (m, d) => { const [y, mo] = m.split("-").map(Number), x = new Date(Date.UTC(y, mo - 1 + d, 1)); return x.getUTCFullYear() + "-" + pad(x.getUTCMonth() + 1); };
const words = (s) => String(s).toLowerCase().match(/[a-z]{4,}/g) || [];
const guess = (code, chs) => { const w = new Set(words(titleOf(code))); let best = null, bs = 0; for (const c of chs) { const sc = words(c.title).filter((x) => w.has(x)).length; if (sc > bs) { bs = sc; best = c; } } return best ? best.id : ""; };
const nice = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

async function screen() {
  view('<p class="mut">Loading…</p>');
  const classes = need(await S.sb.from("classes").select("*").order("name")); if (!classes.length) return view('<h1>Calendar</h1><div class="card empty">Create a class first, then plan its calendar. <a href="#/students">Go to Students</a></div>');
  if (!classes.some((c) => c.id === st.cls)) st.cls = classes[0].id; const qm = query().get("m"); if (qm) st.month = qm; if (!st.month) st.month = ist().slice(0, 7);
  const from = st.month + "-01", to = st.month + "-" + pad(lastDay(st.month));
  const items = need(await S.sb.from("calendar_items").select("*").eq("class_id", st.cls).gte("day", from).lte("day", to).order("day")), sums = need(await S.sb.from("v_calendar_day").select("*").eq("class_id", st.cls).gte("day", from).lte("day", to)),
    chs = need(await S.sb.from("chapters").select("*").order("number")), subs = need(await S.sb.from("subjects").select("*")), parts = need(await S.sb.from("parts").select("id,code,title,chapter_id,position,status").order("position")), pm = need(await S.sb.from("app_settings").select("*").eq("key", "plan_map").maybeSingle()), map = (pm && pm.value) || {};
  const mem = need(await S.sb.from("class_members").select("user_id").eq("class_id", st.cls)), ppl = mem.length ? need(await S.sb.from("profiles").select("id,display_name,username").in("id", mem.map((m) => m.user_id))) : [];
  const today = ist(), first = new Date(from + "T00:00:00Z"), off = (first.getUTCDay() + 6) % 7, nd = lastDay(st.month), cells = [];
  for (let i = 0; i < off; i++) cells.push("<div></div>");
  for (let d = 1; d <= nd; d++) { const iso = st.month + "-" + pad(d), its = items.filter((x) => x.day === iso).sort((a, b) => a.position - b.position), sm = sums.find((x) => x.day === iso), past = iso <= today, cls = sm && sm.assigned > 0 && past ? (sm.pct_done >= 80 ? "g" : sm.pct_done >= 40 ? "w" : "b") : "";
    cells.push(`<button class="cell ${cls} ${iso === today ? "today" : ""} ${iso === st.sel ? "sel" : ""}" data-day="${iso}" aria-label="${nice(iso)}: ${its.length} items${sm && sm.assigned && past ? ", " + sm.pct_done + "% done" : ""}"><b>${d}</b><span class="chips">${its.slice(0, 4).map((x) => (x.kind === "lesson" && x.config && x.config.code ? `<i class="cd">${esc(x.config.code)}</i>` : ICON[x.kind])).join("")}</span>${sm && past && sm.assigned ? `<span class="cp">${sm.pct_done}%</span>` : ""}</button>`); }
  const monthName = new Date(from + "T00:00:00Z").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  const v = view(`<section class="teacher-calendar"><h1>Calendar</h1><div class="flow-strip"><a href="#/command/production" class="flow-action">Production calendar ↗</a><a href="#/command/ask" class="flow-action">Talk to AIMERS ✦</a></div><div class="row"><div class="grow"><label for="cc">Class</label><select id="cc">${classes.map((c) => `<option value="${c.id}" ${c.id === st.cls ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
   <div style="display:flex;gap:4px;align-items:flex-end"><button data-a="prev" aria-label="Previous month">${icon("arrow-left")}</button><b style="min-width:150px;text-align:center;padding:10px 0">${monthName}</b><button data-a="next" aria-label="Next month">${icon("arrow-right")}</button><button data-a="now">Today</button></div></div>
   <div class="calg" role="grid" aria-label="${monthName}">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => `<div class="mut small" style="text-align:center">${x}</div>`).join("")}${cells.join("")}</div>
   <p class="mut small">Green: most of the class did it. Amber: about half. Red: few did. Days still ahead have no colour.</p><div id="dd"></div>
   <details class="flow-unboxed" id="pt"><summary style="cursor:pointer">Curriculum plan</summary>${planTools(chs, subs, map, classes)}</details></section>`);
  async function day(iso) {
    st.sel = iso; $$(".cell").forEach((c) => c.classList.toggle("sel", c.dataset.day === iso)); const its = items.filter((x) => x.day === iso).sort((a, b) => a.position - b.position);
    const stt = iso <= today && its.length ? need(await S.sb.from("v_calendar_status").select("*").eq("class_id", st.cls).eq("day", iso)) : [];
    $("#dd").innerHTML = `<h2>${nice(iso)}</h2>${its.map((x) => { const rows = stt.filter((r) => r.item_id === x.id), dn = rows.filter((r) => r.done);
      return `<div class="card"><div class="row"><span aria-hidden="true">${ICON[x.kind]}</span><div class="grow"><b>${esc(x.title)}</b> <span class="pill">${KIND[x.kind]}</span>${x.config && x.config.cycle ? `<span class="pill">${esc(x.config.cycle)}</span>` : ""}</div><button data-a="edit" data-id="${x.id}">Edit</button><button class="danger" data-a="del" data-id="${x.id}">Delete</button></div>
       ${rows.length ? `<details class="small"><summary>${dn.length} of ${rows.length} done</summary><div>${rows.map((r) => `<span class="pill ${r.done ? "" : "b"}">${r.done ? "✓" : "✗"} ${esc((ppl.find((p) => p.id === r.user_id) || { display_name: "Student" }).display_name || (ppl.find((p) => p.id === r.user_id) || {}).username)}</span>`).join("")}</div></details>` : ""}</div>`; }).join("") || '<p class="mut">Nothing planned for this day.</p>'}<button class="pri" data-a="add" data-day="${iso}">+ Add item</button>`;
  }
  if (st.sel && st.sel.startsWith(st.month)) day(st.sel);
  $("#cc").onchange = (e) => { st.cls = e.target.value; st.sel = ""; screen(); };
  v.onclick = async (e) => {
    const b = e.target.closest("[data-a],[data-day]"); if (!b) return;
    try {
      if (b.dataset.a === "prev" || b.dataset.a === "next") { st.month = shift(st.month, b.dataset.a === "prev" ? -1 : 1); st.sel = ""; return screen(); }
      if (b.dataset.a === "now") { st.month = ist().slice(0, 7); st.sel = ist(); return screen(); }
      if (b.dataset.day && !b.dataset.a) return day(b.dataset.day);
      if (b.dataset.a === "add" || b.dataset.a === "edit") { const cur = items.find((x) => x.id === b.dataset.id), r = await itemForm(cur, chs, parts); if (!r) return; const row = { class_id: st.cls, day: cur ? cur.day : b.dataset.day, ...r }; if (cur) need(await S.sb.from("calendar_items").update(row).eq("id", cur.id)); else need(await S.sb.from("calendar_items").insert({ ...row, position: 9 })); toast("Saved."); st.sel = row.day; return screen(); }
      if (b.dataset.a === "del") { if (!(await confirmBox("Remove this item from the calendar?", "Remove"))) return; need(await S.sb.from("calendar_items").delete().eq("id", b.dataset.id)); return screen(); }
      if (b.dataset.a === "savemap") { const m = {}; $$(".pmap").forEach((s) => s.value && (m[s.dataset.code] = s.value)); need(await S.sb.from("app_settings").upsert({ key: "plan_map", value: m }, { onConflict: "key" })); toast("Saved. Rebuild the plan to use it."); return; }
      if (b.dataset.a === "build") { const start = $("#pst").value; if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || new Date(start + "T00:00:00Z").getUTCDay() !== 1) return toast("Choose a Monday as the first day.", "bad");
        if (!(await confirmBox("Build the plan for " + classes.find((c) => c.id === st.cls).name + "? The plan items already on its calendar are replaced. Anything you added yourself stays.", "Build"))) return;
        const m = {}; $$(".pmap").forEach((s) => s.value && (m[s.dataset.code] = s.value)); const old = need(await S.sb.from("calendar_items").select("id,config").eq("class_id", st.cls)).filter((x) => x.config && x.config.plan).map((x) => x.id);
        for (let i = 0; i < old.length; i += 100) need(await S.sb.from("calendar_items").delete().in("id", old.slice(i, i + 100)));
        const { items: its } = buildPlan(start, m), link = (code) => (parts.find((p) => p.code && (p.code === code || p.code.toUpperCase().startsWith(code + "-"))) || {}).id || null, rows = its.map((x) => ({ class_id: st.cls, day: x.day, kind: x.kind, title: x.title, position: x.position, config: x.config, ref_id: x.kind === "lesson" ? link(x.config.code) : null }));
        for (let i = 0; i < rows.length; i += 150) need(await S.sb.from("calendar_items").insert(rows.slice(i, i + 150)));
        toast("Plan built: " + rows.length + " items."); st.month = start.slice(0, 7); st.sel = start; return screen(); }
    } catch (err) { toast(err.message, "bad"); }
  };
}
function planTools(chs, subs, map, classes) {
  const opt = (sel) => '<option value="">Not linked</option>' + chs.map((c) => `<option value="${c.id}" ${sel === c.id ? "selected" : ""}>${esc((subs.find((s) => s.id === c.subject_id) || {}).name || "")} · ${c.number}. ${esc(c.title)}</option>`).join("");
  return `<p class="mut small" style="margin-top:10px">Practice and quiz items need to know which chapter each plan lesson belongs to. Matches I could guess are filled in. Check them, link the rest, and save.</p>
  ${Object.keys(LESSONS).map((p) => `<details style="margin:6px 0"><summary style="cursor:pointer"><b>${SUBJECT[p]}</b> <span class="mut small">${LESSONS[p].length} lessons</span></summary>${LESSONS[p].map((_, i) => { const code = p + pad(i + 1); return `<div class="row" style="padding:2px 0"><span style="width:230px" class="small">${code} · ${esc(titleOf(code))}</span><select class="pmap grow" data-code="${code}" aria-label="Chapter for ${code}" style="margin:0">${opt(map[code] || guess(code, chs))}</select></div>`; }).join("")}</details>`).join("")}
  <div class="row" style="margin-top:10px"><button data-a="savemap">Save links</button></div><h3 style="margin-top:14px">Build the calendar</h3><div class="row"><div><label for="pst">First Monday of the plan</label><input id="pst" type="date" value="2026-11-02" style="margin:0"></div><button class="sun" data-a="build" style="align-self:flex-end">Build the plan for this class</button></div><p class="mut small">Each teaching day gets the live lesson, retrieval practice on yesterday's lesson, spaced practice on the lesson before that, and the mandatory test. Sundays get the weekly quiz.</p>`;
}
async function itemForm(cur, chs, parts) {
  const c = (cur && cur.config) || {}, kind = cur ? cur.kind : "lesson", sel = new Set(c.chapter_ids || []);
  const html = `<h3>${cur ? "Edit" : "Add"} calendar item</h3><div style="max-height:62vh;overflow:auto"><label>Type<select id="ik">${["lesson", "practice", "quiz", "note"].map((k) => `<option value="${k}" ${kind === k ? "selected" : ""}>${KIND[k]}</option>`).join("")}</select></label>
   <label>Title<input id="it" value="${esc(cur ? cur.title : "")}"></label><label>Lesson part (for a lesson)<select id="ip"><option value="">None</option>${parts.map((p) => `<option value="${p.id}" ${cur && cur.ref_id === p.id ? "selected" : ""}>${esc(p.code || "")} ${esc(p.title)}</option>`).join("")}</select></label>
   <div class="row"><label class="grow">Questions<input id="in" type="number" min="1" max="40" value="${c.n || 10}"></label><label class="grow">Mode<select id="im"><option value="practice" ${c.mode !== "test" ? "selected" : ""}>Practice</option><option value="test" ${c.mode === "test" ? "selected" : ""}>Test</option></select></label></div>
   <label>Chapters (for practice and quiz)</label>${chs.map((x) => `<label class="ck"><input type="checkbox" class="ic" value="${x.id}" ${sel.has(x.id) ? "checked" : ""}>${x.number}. ${esc(x.title)}</label>`).join("")}</div>
   <div class="row" style="margin-top:10px"><button class="pri" data-act="ok">Save</button><button data-act="no">Cancel</button></div>`;
  return dialog(html, { read: (d) => { const k = d.querySelector("#ik").value, t = d.querySelector("#it").value.trim() || KIND[k]; return { kind: k, title: t, ref_id: k === "lesson" ? d.querySelector("#ip").value || null : null, config: { ...c, ...(k === "practice" || k === "quiz" ? { n: +d.querySelector("#in").value || 10, mode: d.querySelector("#im").value, qtypes: c.qtypes || ["mcq", "num", "sa"], chapter_ids: [...d.querySelectorAll(".ic:checked")].map((x) => x.value) } : {}) }, position: cur ? cur.position : 9 }; } });
}
