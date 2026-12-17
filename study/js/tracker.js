// Teacher tracker: performance by date, subject, chapter, concept, question type and student, plus who needs help.
import { S, esc, need, toast, route, $, $$ } from "./core.js";
import { view } from "./shell.js";
import * as T from "./tracklib.js";

export function register() { route(/^\/tracker$/, screen); route(/^\/tracker\/s\/([\w-]+)$/, (m) => student(m[1])); }
const QL = { mcq: "MCQ", ar: "Assertion-Reason", num: "Numerical", sa: "Short answer", la: "Long answer", case: "Case based", lesson: "In-lesson" };
const F = { cls: "", subject: "", chapter: "", qtype: "", period: "30", from: "", to: "", tab: "overview", sort: ["name", 1], q: "" };
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const pill = (s) => (s.pct == null ? '<span class="pill w">no data</span>' : `<span class="pill ${s.level === "Secure" ? "" : s.level === "Developing" ? "w" : "b"}">${s.pct}% · ${s.level}</span>`);
const nm = (p) => (p ? p.display_name || p.username : "Student");
const range = () => { const t = T.today(); if (F.period === "custom") return [F.from || T.addDays(t, -29), F.to || t]; if (F.period === "all") return ["2000-01-01", t]; return [T.addDays(t, -(+F.period - 1)), t]; };
const download = (name, rows) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + T.csv(rows)], { type: "text/csv" })); a.download = name; a.click(); };

async function screen() {
  view('<p class="mut">Loading…</p>'); const [from] = range(), t = T.today(), fetchFrom = from < T.addDays(t, -27) ? from : T.addDays(t, -27);
  const D = { classes: need(await S.sb.from("classes").select("*").order("name")), members: need(await S.sb.from("class_members").select("*")), profs: need(await S.sb.from("profiles").select("id,display_name,username,role,approved")), subs: need(await S.sb.from("subjects").select("*").order("position")),
    chs: need(await S.sb.from("chapters").select("*").order("number")), cons: need(await S.sb.from("concepts").select("*")), rows: need(await S.sb.from("v_perf").select("*").gte("day", fetchFrom)), errs: need(await S.sb.from("answers").select("error_type,user_id,created_at").not("error_type", "is", null)) };
  D.studs = D.profs.filter((p) => p.role !== "teacher" && p.approved); paint(D);
}
function paint(D) {
  const [from, to] = range(), scope = F.cls ? new Set(D.members.filter((m) => m.class_id === F.cls).map((m) => m.user_id)) : null, studs = D.studs.filter((s) => !scope || scope.has(s.id)), ids = new Set(studs.map((s) => s.id));
  const all = T.filterRows(D.rows, { users: ids, subject: F.subject, chapter: F.chapter, qtype: F.qtype }), rows = all.filter((r) => r.day >= from && r.day <= to), tot = T.sum(rows);
  const chOpts = D.chs.filter((c) => !F.subject || c.subject_id === F.subject), TABS = [["overview", "Overview"], ["concepts", "Concepts"], ["students", "Students"], ["dates", "By date"], ["risk", "Needs help"]];
  const v = view(`<h1>Tracker</h1><div class="card"><div class="row">
   <div class="grow"><label for="fc">Class</label><select id="fc"><option value="">All students</option>${D.classes.map((c) => `<option value="${c.id}" ${F.cls === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
   <div class="grow"><label for="fs">Subject</label><select id="fs"><option value="">All</option>${D.subs.map((s) => `<option value="${s.id}" ${F.subject === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div>
   <div class="grow"><label for="fh">Chapter</label><select id="fh"><option value="">All</option>${chOpts.map((c) => `<option value="${c.id}" ${F.chapter === c.id ? "selected" : ""}>${c.number}. ${esc(c.title)}</option>`).join("")}</select></div>
   <div class="grow"><label for="fq">Question type</label><select id="fq"><option value="">All</option>${Object.entries(QL).map(([k, l]) => `<option value="${k}" ${F.qtype === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
   <div class="grow"><label for="fp">Period</label><select id="fp">${[["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["all", "All time"], ["custom", "Custom dates"]].map(([k, l]) => `<option value="${k}" ${F.period === k ? "selected" : ""}>${l}</option>`).join("")}</select></div></div>
   ${F.period === "custom" ? `<div class="row"><div><label for="ff">From</label><input id="ff" type="date" value="${from}"></div><div><label for="ft">To</label><input id="ft" type="date" value="${to}"></div></div>` : ""}</div>
  <div role="tablist" aria-label="Report">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${F.tab === k}" class="${F.tab === k ? "pri" : ""}" data-tab="${k}">${l}</button>`).join("")}<a class="btn" href="#/board" style="float:right">🏆 Leaderboard</a></div><div id="tab">${({ overview, concepts, students, dates, risk })[F.tab](D, { rows, all, studs, ids, from, to, tot })}</div>`);
  [["fc", "cls"], ["fs", "subject"], ["fh", "chapter"], ["fq", "qtype"], ["fp", "period"]].forEach(([id, k]) => ($("#" + id).onchange = (e) => { F[k] = e.target.value; if (k === "subject") F.chapter = ""; paint(D); }));
  if ($("#ff")) { $("#ff").onchange = (e) => { F.from = e.target.value; screen(); }; $("#ft").onchange = (e) => { F.to = e.target.value; screen(); }; }
  $$("[data-tab]").forEach((b) => (b.onclick = () => { F.tab = b.dataset.tab; paint(D); }));
  v.onclick = (e) => { const s = e.target.closest("[data-sort]"); if (s) { F.sort = [s.dataset.sort, F.sort[0] === s.dataset.sort ? -F.sort[1] : 1]; paint(D); } const x = e.target.closest("[data-csv]"); if (x) exportCsv(x.dataset.csv, D, { rows, all, studs, ids, from, to, tot }); };
  const q = $("#sq"); if (q) q.oninput = (e) => { F.q = e.target.value; paint(D); $("#sq").focus(); $("#sq").setSelectionRange(99, 99); };
}
const table = (head, body) => `<div class="card scroll"><table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${body}</table></div>`;
const group = (rows, kf, label) => [...T.groupBy(rows, kf)].map(([k, r]) => ({ k, label: label(k), ...T.sum(r) })).sort((a, b) => b.n - a.n);
function overview(D, c) {
  const act = new Set(c.rows.map((r) => r.user_id)), per = [...act].map((u) => T.sum(c.rows.filter((r) => r.user_id === u))), secure = per.filter((s) => s.level === "Secure").length;
  const real = c.rows.length ? c.rows.reduce((a, r) => (r.day < a ? r.day : a), c.to) : c.from, days = T.byDay(c.rows, c.from < real ? real : c.from, c.to).slice(-120);
  const sub = group(c.rows, (r) => r.subject_id, (k) => (D.subs.find((s) => s.id === k) || {}).name || "Other"), ch = group(c.rows, (r) => r.chapter_id, (k) => { const x = D.chs.find((y) => y.id === k); return x ? x.number + ". " + x.title : "Other"; }), ty = group(c.rows, (r) => r.qtype, (k) => QL[k] || k);
  const es = D.errs.filter((e) => c.ids.has(e.user_id) && e.created_at.slice(0, 10) >= c.from && e.created_at.slice(0, 10) <= c.to), eg = [...T.groupBy(es, (e) => e.error_type)].map(([k, r]) => [k, r.length]).sort((a, b) => b[1] - a[1]);
  const rowsOf = (g) => g.map((x) => `<tr><td>${esc(x.label)}</td><td>${x.n}</td><td>${pill(x)}</td></tr>`).join("") || '<tr><td colspan="3" class="mut">No data</td></tr>';
  return `<div class="row" style="align-items:stretch;margin-top:10px"><div class="card grow"><b style="font-size:26px">${act.size} / ${c.studs.length}</b><br><span class="mut small">students active</span></div><div class="card grow"><b style="font-size:26px">${c.tot.n}</b><br><span class="mut small">questions answered</span></div><div class="card grow"><b style="font-size:26px">${c.tot.pct == null ? "—" : c.tot.pct + "%"}</b><br><span class="mut small">average score</span></div><div class="card grow"><b style="font-size:26px">${secure} / ${act.size}</b><br><span class="mut small">students Secure overall</span></div></div>
  <div class="card">${T.chart(days)}<p class="mut small" style="margin:0">Bar height is how many questions were answered. Green bars scored 80% or more, amber 60 to 79%, red below 60%.</p></div>
  <h2>By subject</h2>${table(["Subject", "Answered", "Score"], rowsOf(sub))}<h2>By chapter</h2>${table(["Chapter", "Answered", "Score"], rowsOf(ch))}<h2>By question type</h2>${table(["Type", "Answered", "Score"], rowsOf(ty))}
  ${eg.length ? `<h2>What goes wrong</h2><div class="card">${eg.map(([k, n]) => `<div class="row"><span style="width:110px;text-transform:capitalize">${esc(k)}</span><div class="prog grow"><i style="width:${(100 * n) / eg[0][1]}%"></i></div><b>${n}</b></div>`).join("")}<p class="mut small">From the error types you tag on a student's wrong answers.</p></div>` : ""}`;
}
function concepts(D, c) {
  const cn = new Map(D.cons.map((x) => [x.id, x])), cg = [...T.groupBy(c.rows.filter((r) => r.concept_id), (r) => r.concept_id)].map(([k, r]) => ({ id: k, ...T.sum(r) })).sort((a, b) => b.n - a.n).slice(0, 14);
  if (!cg.length) return '<div class="card empty">No concept-tagged answers in this period yet.</div>';
  const ids = cg.map((x) => x.id), order = [...c.studs].sort((a, b) => (T.sum(c.rows.filter((r) => r.user_id === a.id)).pct ?? -1) - (T.sum(c.rows.filter((r) => r.user_id === b.id)).pct ?? -1)), H = T.heat(c.rows, order.map((s) => s.id), ids);
  const cell = (s) => `<td class="hc hc-${s.pct == null ? "0" : T.lvCls(s.level)}" title="${s.pct == null ? "no data" : s.n + " answered, " + s.level}">${s.pct == null ? "·" : s.pct}<span class="sr"> ${s.level}</span></td>`, weak = [...cg].filter((x) => x.pct != null).sort((a, b) => a.pct - b.pct).slice(0, 4);
  return `<h2>Weakest concepts</h2><div class="card">${weak.map((x) => { const rt = c.studs.filter((s) => H[s.id] && H[s.id][x.id] && H[s.id][x.id].level === "Reteach").length; return `<div class="row" style="padding:3px 0"><span class="grow">${esc((cn.get(x.id) || {}).name || "?")}</span>${pill(x)}<span class="pill ${rt ? "b" : ""}">${plural(rt, "student")} to reteach</span></div>`; }).join("")}</div>
  <h2>Student by concept</h2><p class="mut small">Percent correct. Green is Secure (80+), amber Developing (60 to 79), red Reteach (below 60), a dot means no answers.</p><div class="card scroll"><table class="hm"><tr><th></th>${cg.map((x) => `<th>${esc((cn.get(x.id) || {}).name || "?")}</th>`).join("")}</tr>
   <tr><th>Class</th>${cg.map((x) => cell(x)).join("")}</tr>${order.map((s) => `<tr><th style="text-align:left"><a href="#/tracker/s/${s.id}">${esc(nm(s))}</a></th>${ids.map((k) => cell(H[s.id][k])).join("")}</tr>`).join("")}</table></div><button data-csv="concepts">Export CSV</button>`;
}
function stats(D, c) {
  const t = T.today();
  return c.studs.map((s) => { const mine = c.all.filter((r) => r.user_id === s.id), inP = mine.filter((r) => r.day >= c.from && r.day <= c.to), sm = T.sum(inP), last = mine.reduce((a, r) => (r.day > a ? r.day : a), ""), w7 = T.sum(mine.filter((r) => r.day >= T.addDays(t, -6))), p7 = T.sum(mine.filter((r) => r.day >= T.addDays(t, -13) && r.day <= T.addDays(t, -7))),
    trend = w7.n >= 3 && p7.n >= 3 ? (w7.pct - p7.pct >= 5 ? "↑" : p7.pct - w7.pct >= 5 ? "↓" : "→") : "", cl = D.classes.filter((k) => D.members.some((m) => m.class_id === k.id && m.user_id === s.id)).map((k) => k.name).join(", ");
    return { s, name: nm(s), cls: cl, ...sm, last, ago: last ? T.daysBetween(last, t) : null, streak: T.streak(mine.map((r) => r.day), t), trend }; });
}
function students(D, c) {
  const L = stats(D, c).filter((x) => !F.q || x.name.toLowerCase().includes(F.q.toLowerCase())), [k, dir] = F.sort, val = (x) => (k === "name" ? x.name.toLowerCase() : k === "ago" ? (x.ago == null ? 9999 : x.ago) : x[k] == null ? -1 : x[k]);
  L.sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * dir); const th = (key, l) => `<button class="small" data-sort="${key}" style="border:0;background:none;padding:0;min-height:0">${l}${F.sort[0] === key ? (F.sort[1] > 0 ? " ▲" : " ▼") : ""}</button>`;
  return `<div class="row" style="margin-top:10px"><div class="grow"><label for="sq">Find a student</label><input id="sq" value="${esc(F.q)}"></div><button data-csv="students" style="align-self:flex-end">Export CSV</button></div>` + table([th("name", "Student"), "Class", th("n", "Answered"), th("pct", "Score"), th("ago", "Last active"), th("streak", "Streak"), "Trend"],
    L.map((x) => `<tr><td><a href="#/tracker/s/${x.s.id}">${esc(x.name)}</a></td><td>${esc(x.cls)}</td><td>${x.n}</td><td>${pill(x)}</td><td>${x.ago == null ? '<span class="mut">never</span>' : x.ago === 0 ? "today" : x.ago + " d ago"}</td><td>${x.streak ? "🔥 " + x.streak : ""}</td><td>${x.trend}</td></tr>`).join("") || '<tr><td colspan="7" class="mut">No students</td></tr>');
}
function dates(D, c) {
  const real = c.rows.length ? c.rows.reduce((a, r) => (r.day < a ? r.day : a), c.to) : c.from, days = T.byDay(c.rows, c.from < real ? real : c.from, c.to).reverse(), mx = Math.max(1, ...days.map((d) => d.n));
  return `<div class="card">${T.chart([...days].reverse().slice(-120))}</div><button data-csv="dates">Export CSV</button>` + table(["Date", "Active students", "Answered", "Score", ""], days.map((d) => `<tr><td>${new Date(d.day + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</td><td>${d.users}</td><td>${d.n}</td><td>${d.n ? pill(d) : '<span class="mut">—</span>'}</td><td style="width:30%"><div class="prog"><i style="width:${(100 * d.n) / mx}%"></i></div></td></tr>`).join(""));
}
function risk(D, c) {
  const A = T.atRisk(T.filterRows(D.rows, { users: c.ids, subject: F.subject, chapter: F.chapter, qtype: F.qtype }), c.studs);
  return A.length ? `<p class="mut small" style="margin-top:10px">Based on the last 14 days. Most urgent first.</p>` + A.map((a) => `<div class="card row"><div class="grow"><b>${esc(nm(a.user))}</b>${a.last ? ` <span class="mut small">last active ${a.last}</span>` : ""}<br>${a.reasons.map((r) => `<span class="pill b">${esc(r)}</span>`).join("")}</div><a class="btn" href="#/tracker/s/${a.user.id}">Open</a></div>`).join("") : '<div class="okb" style="margin-top:10px">Nobody needs help right now. 🎉</div>';
}
function exportCsv(kind, D, c) {
  if (kind === "students") download("students.csv", [["Student", "Class", "Answered", "Score %", "Level", "Last active", "Streak"], ...stats(D, c).map((x) => [x.name, x.cls, x.n, x.pct == null ? "" : x.pct, x.level, x.last, x.streak])]);
  else if (kind === "dates") download("by_date.csv", [["Date", "Active students", "Answered", "Score %"], ...T.byDay(c.rows, c.from, c.to).map((d) => [d.day, d.users, d.n, d.pct == null ? "" : d.pct])]);
  else { const ids = [...T.groupBy(c.rows.filter((r) => r.concept_id), (r) => r.concept_id)].map(([k, r]) => [k, T.sum(r).n]).sort((a, b) => b[1] - a[1]).slice(0, 14).map((x) => x[0]), cn = new Map(D.cons.map((x) => [x.id, x.name])), H = T.heat(c.rows, c.studs.map((s) => s.id), ids); download("concepts.csv", [["Student", ...ids.map((k) => cn.get(k))], ...c.studs.map((s) => [nm(s), ...ids.map((k) => (H[s.id][k].pct == null ? "" : H[s.id][k].pct))])]); }
}

// ---------- one student ----------
async function student(id) {
  view('<p class="mut">Loading…</p>');
  const p = need(await S.sb.from("profiles").select("*").eq("id", id).maybeSingle()); if (!p) throw new Error("Student not found.");
  const rows = need(await S.sb.from("v_perf").select("*").eq("user_id", id)), lv = need(await S.sb.from("v_concept_level").select("*").eq("user_id", id)), cons = need(await S.sb.from("concepts").select("*")), chs = need(await S.sb.from("chapters").select("*")), subs = need(await S.sb.from("subjects").select("*")),
    sess = need(await S.sb.from("sessions").select("*").eq("user_id", id).order("started_at", { ascending: false }).limit(8)), rv = need(await S.sb.from("review_schedule").select("*").eq("user_id", id).eq("done", false)),
    ans = need(await S.sb.from("answers").select("*").eq("user_id", id).order("created_at", { ascending: false }).limit(60)), cm = need(await S.sb.from("class_members").select("class_id").eq("user_id", id)), cls = cm.length ? need(await S.sb.from("classes").select("*").in("id", cm.map((m) => m.class_id))) : [];
  const wrong = ans.filter((a) => Number(a.marks) < Number(a.max_marks) && a.question_id).slice(0, 15), qs = wrong.length ? need(await S.sb.from("bank").select("id,q,qtype").in("id", wrong.map((a) => a.question_id))) : [], t = T.today(), days = T.byDay(T.filterRows(rows, { from: T.addDays(t, -29) }), T.addDays(t, -29), t), tot = T.sum(rows);
  const cn = (k) => (cons.find((x) => x.id === k) || {}).name || "General", chn = (k) => { const x = chs.find((y) => y.id === k); return x ? x.number + ". " + x.title : "Other"; };
  const v = view(`<p class="small"><a href="#/tracker">← Tracker</a></p><h1>${esc(nm(p))}</h1><p class="mut">@${esc(p.username)}${cls.length ? " · " + cls.map((c) => esc(c.name)).join(", ") : ""}</p>
  <div class="row" style="align-items:stretch"><div class="card grow"><b style="font-size:26px">${tot.n}</b><br><span class="mut small">questions answered</span></div><div class="card grow"><b style="font-size:26px">${tot.pct == null ? "—" : tot.pct + "%"}</b><br><span class="mut small">overall score</span></div><div class="card grow"><b style="font-size:26px">${T.streak(rows.map((r) => r.day), t)}</b><br><span class="mut small">day streak</span></div><div class="card grow"><b style="font-size:26px">${new Set(rows.map((r) => r.day)).size}</b><br><span class="mut small">days active</span></div></div>
  <div class="card">${T.chart(days, "Last 30 days")}</div>
  <h2>Concepts</h2>${lv.length ? table(["Chapter", "Concept", "Answered", "Score"], [...lv].sort((a, b) => a.pct - b.pct).map((x) => `<tr><td>${esc(chn(x.chapter_id))}</td><td>${esc(cn(x.concept_id))}</td><td>${x.n}</td><td>${pill({ pct: x.pct, level: x.level })}</td></tr>`).join("")) : '<div class="card empty">No concept-tagged answers yet.</div>'}
  ${rv.length ? `<h2>Retests due</h2><div class="card">${rv.map((r) => `<div class="row"><span class="grow">${esc(cn(r.concept_id))} <span class="mut small">${esc(r.reason || "")}</span></span><span class="pill ${r.due_on <= t ? "b" : "w"}">${r.due_on <= t ? "due now" : "due " + r.due_on}</span></div>`).join("")}</div>` : ""}
  <h2>Recent sessions</h2>${sess.length ? `<div class="card">${sess.map((s) => `<div class="row" style="padding:3px 0"><span class="grow small">${new Date(s.started_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · ${s.mode === "test" ? "Test" : "Practice"} · ${plural(s.n_questions || 0, "question")}</span>${s.total ? pill(T.sum([{ n: 1, marks: s.score, max_marks: s.total }])) : '<span class="pill w">not finished</span>'}</div>`).join("")}</div>` : '<div class="card empty">No sessions yet.</div>'}
  <h2>Recent wrong answers</h2><p class="mut small">Tag why a student got it wrong, and the Overview shows what goes wrong across the class.</p>${wrong.length ? wrong.map((a) => { const q = qs.find((x) => x.id === a.question_id) || { q: "(question removed)" };
    return `<div class="card"><b>${esc(q.q.slice(0, 160))}</b><p class="small">Answered: ${esc(String(a.answer == null ? "" : a.answer).slice(0, 160))} · ${a.marks} / ${a.max_marks}</p><label class="small">Why was it wrong?<select class="et" data-id="${a.id}" style="max-width:240px"><option value="">Not tagged</option>${["concept", "procedure", "careless", "formula", "time"].map((e) => `<option ${a.error_type === e ? "selected" : ""}>${e}</option>`).join("")}</select></label></div>`; }).join("") : '<div class="card empty">No wrong answers recorded.</div>'}`);
  v.onchange = async (e) => { const s = e.target.closest(".et"); if (!s) return; try { need(await S.sb.from("answers").update({ error_type: s.value || null }).eq("id", +s.dataset.id)); toast("Saved."); } catch (err) { toast(err.message, "bad"); } };
}
