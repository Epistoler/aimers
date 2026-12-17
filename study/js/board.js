// Leaderboard: rank, name and one score. Never anyone's detailed marks.
import { S, esc, need, route, $, $$ } from "./core.js";
import { view } from "./shell.js";

export const register = () => route(/^\/board$/, screen);
const st = { period: "week", subject: "", metric: "marks", cls: "" };
const MEDAL = ["🥇", "🥈", "🥉"];

async function screen() {
  view('<p class="mut">Loading…</p>');
  const subs = need(await S.sb.from("subjects").select("*").order("position")), mine = need(await S.sb.from("class_members").select("class_id").eq("user_id", S.user.id)), cl = need(await S.sb.from("classes").select("*").order("name"));
  const r = await S.sb.rpc("leaderboard", { p_period: st.period, p_subject: st.subject || null, p_metric: st.metric, p_class: st.cls || null }), rows = r.error ? null : r.data || [], err = r.error ? r.error.message : "";
  const me = rows && rows.find((x) => x.student_id === S.user.id), unit = st.metric === "accuracy" ? "%" : " marks";
  const v = view(`<h1>Leaderboard 🏆</h1><div class="row"><div class="grow"><label for="lp">Period</label><select id="lp">${[["day", "Today"], ["week", "This week"], ["month", "This month"], ["all", "All time"]].map(([k, l]) => `<option value="${k}" ${st.period === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
   <div class="grow"><label for="ls">Subject</label><select id="ls"><option value="">All subjects</option>${subs.map((s) => `<option value="${s.id}" ${st.subject === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div>
   <div class="grow"><label for="lm">Ranked by</label><select id="lm"><option value="marks" ${st.metric === "marks" ? "selected" : ""}>Total marks earned</option><option value="accuracy" ${st.metric === "accuracy" ? "selected" : ""}>Accuracy (20+ answers)</option></select></div>
   <div class="grow"><label for="lc">Who</label><select id="lc"><option value="">Everyone</option>${cl.filter((c) => S.me.role === "teacher" || mine.some((m) => m.class_id === c.id)).map((c) => `<option value="${c.id}" ${st.cls === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div></div>
  ${err ? `<div class="err">The leaderboard could not load. ${esc(err)}</div>` : !rows.length ? '<div class="card empty">Nobody has a score for this yet. Answer some questions to get on the board!</div>' : `${me ? `<div class="okb"><b>You are #${me.pos}</b> with ${me.score}${unit}.</div>` : S.me.role === "teacher" ? "" : '<div class="wn">You are not on this board yet. Answer some questions to appear.</div>'}
   <div class="card">${rows.map((x) => `<div class="row" style="padding:8px 4px;border-bottom:1px solid var(--line);${x.student_id === S.user.id ? "background:var(--okbg);border-radius:8px" : ""}"><b style="width:44px;font-size:20px">${MEDAL[x.pos - 1] || "#" + x.pos}</b><span class="grow">${esc(x.display_name || "Student")}${x.student_id === S.user.id ? " (you)" : ""}</span><b>${x.score}${unit}</b><span class="mut small">${x.answered} answered</span></div>`).join("")}</div>
   <p class="mut small">The board shows rank and one score only. In-lesson answers do not count. Accuracy needs at least 20 answers so a lucky few cannot top it.</p>`}`);
  [["lp", "period"], ["ls", "subject"], ["lm", "metric"], ["lc", "cls"]].forEach(([id, k]) => ($("#" + id).onchange = (e) => { st[k] = e.target.value; screen(); }));
}
