// Tracker maths: levels, totals, grouping, heat map, trends, streaks, at-risk rules, charts and CSV.
// Pure functions: rows come from the v_perf view (one row per student, day, subject, chapter, concept and question type).
export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const level = (pct) => (pct == null ? "No data" : pct >= 80 ? "Secure" : pct >= 60 ? "Developing" : "Reteach"); // your plan's bands
export const lvCls = (l) => ({ Secure: "s", Developing: "d", Reteach: "r" }[l] || "");
export const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10); // India time
export const addDays = (iso, k) => new Date(Date.parse(iso + "T00:00:00Z") + k * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);

export function sum(rows) {
  let n = 0, c = 0, m = 0, x = 0; for (const r of rows) { n += +r.n || 0; c += +r.n_correct || 0; m += +r.marks || 0; x += +r.max_marks || 0; }
  const pct = x ? Math.round((100 * m) / x) : null; return { n, c, marks: m, max: x, pct, level: level(pct) };
}
export function filterRows(rows, f = {}) {
  return rows.filter((r) => (!f.users || f.users.has(r.user_id)) && (!f.subject || r.subject_id === f.subject) && (!f.chapter || r.chapter_id === f.chapter) && (!f.concept || r.concept_id === f.concept) && (!f.qtype || r.qtype === f.qtype) && (!f.from || r.day >= f.from) && (!f.to || r.day <= f.to));
}
export function groupBy(rows, kf) { const m = new Map(); for (const r of rows) { const k = kf(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; }
export function byDay(rows, from, to) { // every day in the range, including quiet ones
  const g = groupBy(rows, (r) => r.day), out = []; for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) { const s = sum(g.get(d) || []); out.push({ day: d, ...s, users: new Set((g.get(d) || []).map((r) => r.user_id)).size }); } return out;
}
export function heat(rows, userIds, conceptIds) { // student x concept grid
  const g = groupBy(rows, (r) => r.user_id + "|" + r.concept_id), cells = {}; for (const u of userIds) { cells[u] = {}; for (const c of conceptIds) cells[u][c] = sum(g.get(u + "|" + c) || []); } return cells;
}
export function streak(days, t = today()) { // consecutive days with activity, ending today or yesterday
  const set = new Set(days); let d = set.has(t) ? t : addDays(t, -1), k = 0; while (set.has(d)) { k++; d = addDays(d, -1); } return k;
}
// Students who may need help, and why. rows: all rows for these students (any period).
export function atRisk(rows, users, t = today()) {
  const out = [], g = groupBy(rows, (r) => r.user_id);
  for (const u of users) {
    const mine = g.get(u.id) || [], reasons = []; let score = 0;
    if (!mine.length) { out.push({ user: u, reasons: ["Has not answered anything yet"], score: 2, last: null }); continue; }
    const last = mine.reduce((a, r) => (r.day > a ? r.day : a), ""), gap = daysBetween(last, t);
    const w14 = sum(mine.filter((r) => r.day >= addDays(t, -13))), w7 = sum(mine.filter((r) => r.day >= addDays(t, -6))), p7 = sum(mine.filter((r) => r.day >= addDays(t, -13) && r.day <= addDays(t, -7)));
    if (w14.n >= 5 && w14.pct < 60) { reasons.push("Scoring " + w14.pct + "% over the last 14 days"); score += 3; }
    if (w7.n >= 5 && p7.n >= 5 && w7.pct <= p7.pct - 15) { reasons.push("Dropped from " + p7.pct + "% to " + w7.pct + "% this week"); score += 2; }
    if (gap >= 3) { reasons.push("No activity for " + gap + " days"); score += gap >= 7 ? 3 : 1; }
    const cg = groupBy(mine.filter((r) => r.concept_id), (r) => r.concept_id), weak = [...cg.values()].map(sum).filter((s) => s.n >= 3 && s.level === "Reteach").length;
    if (weak >= 3) { reasons.push(weak + " concepts need reteaching"); score += 2; }
    if (reasons.length) out.push({ user: u, reasons, score, last });
  }
  return out.sort((a, b) => b.score - a.score);
}
export const csv = (rows) => rows.map((r) => r.map((c) => '"' + String(c == null ? "" : c).replace(/"/g, '""') + '"').join(",")).join("\n");

// A bar chart as an SVG: bar height = questions answered, colour = score band. Works in light and dark.
export function chart(days, label = "Questions answered each day") {
  const W = 640, H = 150, P = 22, n = days.length || 1, bw = Math.max(2, Math.min(26, (W - 2 * P) / n - 2)), mx = Math.max(1, ...days.map((d) => d.n)), tot = days.reduce((t, d) => t + d.n, 0);
  const bars = days.map((d, i) => { const h = d.n ? Math.max(3, ((H - 2 * P) * d.n) / mx) : 0, x = P + (i * (W - 2 * P)) / n; return d.n ? `<rect class="b-${d.pct >= 80 ? "s" : d.pct >= 60 ? "d" : "r"}" x="${x.toFixed(1)}" y="${(H - P - h).toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" rx="2"><title>${d.day}: ${d.n} answered, ${d.pct}%</title></rect>` : `<rect class="b-0" x="${x.toFixed(1)}" y="${H - P - 2}" width="${bw}" height="2"><title>${d.day}: no activity</title></rect>`; }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}: ${tot} in total over ${days.length} days" style="width:100%;height:auto"><title>${esc(label)}</title><line class="ax" x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}"/>${bars}<text class="tx" x="${P}" y="${H - 5}">${esc(days.length ? days[0].day.slice(5) : "")}</text><text class="tx" x="${W - P}" y="${H - 5}" text-anchor="end">${esc(days.length ? days[days.length - 1].day.slice(5) : "")}</text><text class="tx" x="${P}" y="12">max ${mx}</text></svg>`;
}
