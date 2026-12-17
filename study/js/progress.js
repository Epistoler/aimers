// Student screen: everything about my own performance, by date, subject, chapter and concept.
import { S, esc, need, api, route, $, $$ } from "./core.js";
import { view } from "./shell.js";
import * as T from "./tracklib.js";
import { loadRewards } from "./rewards.js";

export const register = () => route(/^\/progress$/, screen);
const st = { period: "30", subject: "" };
const QL = { mcq: "MCQ", ar: "Assertion-Reason", num: "Numerical", sa: "Short answer", la: "Long answer", case: "Case based", lesson: "In-lesson" };
const pill = (s) => (s.pct == null ? '<span class="pill w">no data</span>' : `<span class="pill ${s.level === "Secure" ? "" : s.level === "Developing" ? "w" : "b"}">${s.pct}% · ${s.level}</span>`);

async function screen() {
  view('<p class="mut">Loading…</p>'); const me = S.user.id, t = T.today();
  const rows = need(await S.sb.from("v_perf").select("*").eq("user_id", me)), cons = need(await S.sb.from("concepts").select("*")), chs = need(await S.sb.from("chapters").select("*").order("number")), subs = need(await S.sb.from("subjects").select("*").order("position")),
    sess = need(await S.sb.from("sessions").select("*").eq("user_id", me).order("started_at", { ascending: false }).limit(6)), rv = need(await S.sb.from("review_schedule").select("*").eq("user_id", me).eq("done", false));
  const [published, progress] = (await Promise.all([
    S.sb.from("parts").select("id,chapter_id,title").eq("status", "published"),
    S.sb.from("part_progress").select("part_id,last_slide,done").eq("user_id", me),
  ])).map(need);
  const lessonActivity = published.flatMap(part => {
    const record = progress.find(row => row.part_id === part.id);
    return record ? [{...part, ...record}] : [];
  });
  let tests = []; try { tests = (await api("test_list")).tests.filter((x) => x.attempts.some((a) => a.released)); } catch (e) { /* no tests yet */ }
  const from = st.period === "all" ? "2000-01-01" : T.addDays(t, -(+st.period - 1)), f = { subject: st.subject, from, to: t }, cur = T.filterRows(rows, f), tot = T.sum(cur), all = T.filterRows(rows, { subject: st.subject });
  const days = T.byDay(cur, from < (cur.length ? cur.reduce((a, r) => (r.day < a ? r.day : a), t) : t) ? cur.reduce((a, r) => (r.day < a ? r.day : a), t) : from, t).slice(-90), lvls = T.groupBy(all.filter((r) => r.concept_id), (r) => r.concept_id);
  const cn = (k) => (cons.find((x) => x.id === k) || {}), chOf = T.groupBy([...lvls].map(([k, r]) => ({ id: k, ch: (cn(k).chapter_id) || "x", ...T.sum(r) })), (x) => x.ch), ty = [...T.groupBy(cur, (r) => r.qtype)].map(([k, r]) => ({ k, ...T.sum(r) })).sort((a, b) => b.n - a.n);
  const v = view(`<section class="progress-flow flow-heading"><h1>My progress</h1>
  <p>${lessonActivity.filter(lesson => lesson.done).length} of ${published.length} published lesson parts complete · ${tot.n} questions answered in the selected period</p>
  <details class="student-moments" hidden></details>
  <details><summary>Lesson activity</summary>
    ${lessonActivity.length ? `<ul class="chapter-tree">${lessonActivity.map(lesson =>
      `<li><a href="#/learn/${encodeURIComponent(lesson.chapter_id)}/${encodeURIComponent(lesson.id)}">${esc(lesson.title)}</a>
      <small>${lesson.done ? "Complete" : "Last opened at slide " + esc(lesson.last_slide)}</small></li>`).join("")}</ul>` : "<p>Open a lesson to begin recording progress.</p>"}
  </details><details ${st.subject || st.period !== "30" ? "open" : ""}><summary>Results and topic levels</summary>
  <div class="row"><div role="group" aria-label="Period">${[["7", "7 days"], ["30", "30 days"], ["all", "All time"]].map(([k, l]) => `<button class="${st.period === k ? "pri" : ""}" data-p="${k}">${l}</button>`).join("")}</div><div class="grow"><select id="ps" aria-label="Subject"><option value="">All subjects</option>${subs.map((s) => `<option value="${s.id}" ${st.subject === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div></div>
  <div class="row" style="align-items:stretch"><div class="card grow"><b style="font-size:28px">${tot.n}</b><br><span class="mut small">questions answered</span></div><div class="card grow"><b style="font-size:28px">${tot.pct == null ? "—" : tot.pct + "%"}</b><br><span class="mut small">score${tot.pct == null ? "" : " · " + tot.level}</span></div><div class="card grow"><b style="font-size:28px">${T.streak(rows.map((r) => r.day), t)}</b><br><span class="mut small">day streak 🔥</span></div><div class="card grow"><b style="font-size:28px">${new Set(cur.map((r) => r.day)).size}</b><br><span class="mut small">days active</span></div></div>
  <div class="card">${T.chart(days, "My questions each day")}<p class="mut small" style="margin:0">Taller bars mean more questions. Green is 80% or more, amber 60 to 79%, red below 60%.</p></div>
  <h2>My levels by topic</h2>${chOf.size ? [...chOf].map(([ck, list]) => { const c = chs.find((x) => x.id === ck); return `<div class="card"><h3>${c ? c.number + ". " + esc(c.title) : "Other"}</h3>${[...list].sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0)).map((x) => `<div class="row" style="padding:4px 0"><span class="grow">${esc(cn(x.id).name || "General")}<div class="prog" aria-hidden="true"><i style="width:${x.pct || 0}%;${x.level === "Reteach" ? "background:var(--bad)" : x.level === "Developing" ? "background:var(--sun)" : ""}"></i></div></span>${pill(x)}${x.level !== "Secure" ? `<a class="btn" href="#/practice?c=${x.id}">Practise</a>` : ""}</div>`).join("")}</div>`; }).join("") : '<div class="card empty">Answer some practice questions and your topic levels will appear here.</div>'}
  ${ty.length ? `<h2>By question type</h2><div class="card scroll"><table><tr><th>Type</th><th>Answered</th><th>Score</th></tr>${ty.map((x) => `<tr><td>${QL[x.k] || x.k}</td><td>${x.n}</td><td>${pill(x)}</td></tr>`).join("")}</table></div>` : ""}
  ${rv.length ? `<h2>Retests due</h2><div class="card">${rv.map((r) => `<div class="row"><span class="grow">${esc(cn(r.concept_id).name || "A topic")}</span><span class="pill ${r.due_on <= t ? "b" : "w"}">${r.due_on <= t ? "due now" : "due " + r.due_on}</span><a class="btn" href="#/practice?c=${r.concept_id}">Practise</a></div>`).join("")}</div>` : ""}
  ${tests.length ? `<h2>Test results</h2><div class="card">${tests.map((x) => x.attempts.filter((a) => a.released).map((a) => `<div class="row" style="padding:3px 0"><span class="grow">${esc(x.title)}</span>${pill(T.sum([{ n: 1, marks: a.score, max_marks: a.total }]))}<a class="btn" href="#/mytests/result/${a.id}">View</a></div>`).join("")).join("")}</div>` : ""}
  ${sess.length ? `<h2>Recent practice</h2><div class="card">${sess.map((s) => `<div class="row" style="padding:3px 0"><span class="grow small">${new Date(s.started_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · ${s.mode === "test" ? "Test" : "Practice"} · ${s.n_questions || 0} questions</span>${s.total ? pill(T.sum([{ n: 1, marks: s.score, max_marks: s.total }])) : '<span class="pill w">not finished</span>'}</div>`).join("")}</div>` : ""}</details></section>`);
  loadRewards(v.querySelector(".student-moments"));
  $$("[data-p]").forEach((b) => (b.onclick = () => { st.period = b.dataset.p; screen(); })); $("#ps").onchange = (e) => { st.subject = e.target.value; screen(); };
}
