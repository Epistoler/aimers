// Teacher settings: AI providers and routing, student limits and AI usage, leaderboard names, and your account.
import { S, esc, need, api, toast, dialog, route, loadConfig, $, $$ } from "./core.js";
import { view } from "./shell.js";
import * as T from "./tracklib.js";

export function register() { route(/^\/settings$/, screen); route(/^\/doubts$/, doubts); }
const st = { tab: "ai" };
const TABS = [["ai", "AI"], ["limits", "Limits and usage"], ["names", "Leaderboard"], ["account", "Account"]];
const TASKS = [["generate", "Questions students ask for", "AI-made practice questions, from a slide or from the practice builder"], ["mark", "Marking written answers", "Short, long and case answers marked against your model answer"], ["doubt", "Answering doubts", "The hint-first tutor on lessons and questions"]];
const DEF_LIMIT = { generate: 20, mark: 150, doubt: 20 };
const ADJ = ["Swift", "Brave", "Clever", "Calm", "Bright", "Bold", "Quick", "Keen", "Lucky", "Noble", "Witty", "Sunny"], ANI = ["Falcon", "Otter", "Tiger", "Panda", "Heron", "Lynx", "Koala", "Eagle", "Dolphin", "Fox", "Owl", "Cheetah"];
const nm = (p) => (p ? p.display_name || p.username : "Student");

async function screen() {
  view('<p class="mut">Loading…</p>');
  const D = { set: need(await S.sb.from("app_settings").select("*")), profs: need(await S.sb.from("profiles").select("*")),
    log: need(await S.sb.from("ai_log").select("created_at,task,cached,ok,provider,user_id").gte("created_at", new Date(Date.now() - 14 * 864e5).toISOString()).limit(5000)) };
  paint(D);
}
function paint(D) {
  const v = view(`<h1>Settings</h1><div role="tablist" aria-label="Settings">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${st.tab === k}" class="${st.tab === k ? "pri" : ""}" data-tab="${k}">${l}</button>`).join("")}</div><div id="tab">${({ ai, limits, names, account })[st.tab](D)}</div>`);
  $$("[data-tab]").forEach((b) => (b.onclick = () => { st.tab = b.dataset.tab; paint(D); }));
  v.onclick = async (e) => { const b = e.target.closest("[data-a]"); if (!b) return; try { if (await act(b, D)) await screen(); } catch (err) { toast(err.message, "bad"); } };
}
const setting = (D, k) => ((D.set.find((x) => x.key === k) || {}).value) || {};
const put = async (k, value) => need(await S.sb.from("app_settings").upsert({ key: k, value }, { onConflict: "key" }));

// ---------- AI ----------
function ai() { return '<a class="flow-action" href="#/connections">Open API connections</a>'; }

function limits(D) {
  const lim = setting(D, "limits"), L = D.log, tot = L.length, cached = L.filter((x) => x.cached).length, bad = L.filter((x) => !x.ok).length, today = T.today(), days = T.byDay(Object.values(L.reduce((m, x) => { const d = x.created_at.slice(0, 10); (m[d] = m[d] || []).push(x); return m; }, {})).flat().map((x) => ({ user_id: x.user_id, day: x.created_at.slice(0, 10), n: 1, n_correct: x.ok ? 1 : 0, marks: x.ok ? 1 : 0, max_marks: 1 })), T.addDays(today, -13), today);
  const by = (k) => [...T.groupBy(L, (x) => x[k] || "—")].map(([a, r]) => [a, r.length, r.filter((x) => x.cached).length, r.filter((x) => !x.ok).length]).sort((a, b) => b[1] - a[1]), top = [...T.groupBy(L.filter((x) => x.user_id), (x) => x.user_id)].map(([u, r]) => [u, r.length]).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return `<h2>Daily limits for each student</h2><p class="mut small">These protect your AI budget. A student who reaches a limit sees a polite message and can try again tomorrow. Use 0 to switch a feature off. You are never limited.</p>
  <div class="card"><div class="row">${TASKS.map(([k, t]) => `<div class="grow"><label for="lm-${k}">${t}</label><input id="lm-${k}" class="lim" data-k="${k}" type="number" min="0" max="1000" value="${lim[k] != null ? lim[k] : DEF_LIMIT[k]}"></div>`).join("")}</div><button class="pri" data-a="savelimits">Save limits</button></div>
  <h2>AI use in the last 14 days</h2>${tot ? `<div class="row" style="align-items:stretch"><div class="card grow"><b style="font-size:26px">${tot}</b><br><span class="mut small">AI calls</span></div><div class="card grow"><b style="font-size:26px">${Math.round((100 * cached) / tot)}%</b><br><span class="mut small">answered from saved replies (free)</span></div><div class="card grow"><b style="font-size:26px">${bad}</b><br><span class="mut small">failed</span></div></div>
  <div class="card">${T.chart(days, "AI calls each day")}<p class="mut small" style="margin:0">Bar height is the number of calls. Green days had few failures.</p></div>
  <div class="card scroll"><table><tr><th>Job</th><th>Calls</th><th>Free (saved)</th><th>Failed</th></tr>${by("task").map(([a, n, c, f]) => `<tr><td>${esc(a)}</td><td>${n}</td><td>${c}</td><td>${f ? `<span class="pill b">${f}</span>` : 0}</td></tr>`).join("")}</table></div>
  <div class="card scroll"><table><tr><th>AI used</th><th>Calls</th><th>Failed</th></tr>${by("provider").map(([a, n, , f]) => `<tr><td>${esc(a)}</td><td>${n}</td><td>${f}</td></tr>`).join("")}</table></div>
  <h3>Most AI use</h3><div class="card">${top.map(([u, n]) => `<div class="row"><span class="grow">${esc(nm(D.profs.find((p) => p.id === u)))}</span><b>${n}</b></div>`).join("")}</div>` : '<div class="card empty">No AI use yet.</div>'}`;
}
// ---------- leaderboard names ----------
function names(D) {
  const mode = setting(D, "leaderboard").names || "real", studs = D.profs.filter((p) => p.role !== "teacher" && p.approved);
  return `<h2>Names on the leaderboard</h2><div class="card">${[["real", "Real names, as students signed up"], ["nicknames", "Nicknames only, so classmates cannot tell who is who"]].map(([k, t]) => `<label class="ck"><input type="radio" name="ln" value="${k}" ${mode === k ? "checked" : ""}>${t}</label>`).join("")}<button class="pri" data-a="savenames">Save</button></div>
  <h2>Nicknames</h2><p class="mut small">Students without a nickname show as "Student". Fill the empty ones, or set your own.</p><button data-a="fillnick">Give every empty one a random nickname</button>
  <div class="card scroll"><table><tr><th>Student</th><th>Nickname</th></tr>${studs.map((p) => `<tr><td>${esc(nm(p))}</td><td><input class="nk" data-id="${p.id}" value="${esc(p.nickname || "")}" aria-label="Nickname for ${esc(nm(p))}" style="margin:0;max-width:260px" maxlength="30"></td></tr>`).join("") || '<tr><td class="mut">No students yet</td></tr>'}</table></div><button class="pri" data-a="savenick">Save nicknames</button>`;
}
// ---------- account ----------
function account(D) {
  const me = D.profs.find((p) => p.id === S.user.id) || S.me, cfg = loadConfig();
  return `<h2>Your account</h2><div class="card"><label for="dn">Your name</label><input id="dn" value="${esc(me.display_name || "")}" style="max-width:340px"><button data-a="savename">Save name</button></div>
  <div class="card"><h3>Change your password</h3><label for="p1">New password (6 or more characters)</label><input id="p1" type="password" autocomplete="new-password" style="max-width:340px"><label for="p2">Type it again</label><input id="p2" type="password" autocomplete="new-password" style="max-width:340px"><div id="pe" class="err" role="alert" hidden></div><button class="pri" data-a="savepw">Change password</button></div>
  <div class="card"><h3>Connection</h3><p class="small mut">This site is connected to <b>${esc(cfg ? cfg.url : "")}</b>.</p><p class="small"><a href="#/doubts">See every student doubt and your replies</a></p></div>`;
}
async function act(b, D) {
  const a = b.dataset.a;
  if (a === "savelimits") { const v = {}; $$(".lim").forEach((i) => (v[i.dataset.k] = Math.max(0, Math.min(1000, Math.round(+i.value || 0))))); await put("limits", v); toast("Limits saved. They apply from the next request."); return true; }
  if (a === "savenames") { await put("leaderboard", { names: $("input[name=ln]:checked").value }); toast("Saved."); return true; }
  if (a === "fillnick") { const used = new Set(D.profs.map((x) => (x.nickname || "").toLowerCase())); let k = 0; for (const s of D.profs.filter((x) => x.role !== "teacher" && x.approved && !x.nickname)) { let n; do { n = ADJ[Math.floor(Math.random() * ADJ.length)] + " " + ANI[Math.floor(Math.random() * ANI.length)] + (k++ > 90 ? " " + (k % 99) : ""); } while (used.has(n.toLowerCase())); used.add(n.toLowerCase()); need(await S.sb.from("profiles").update({ nickname: n }).eq("id", s.id)); } toast("Nicknames filled in."); return true; }
  if (a === "savenick") { for (const i of $$(".nk")) { const v = i.value.trim() || null, was = (D.profs.find((x) => x.id === i.dataset.id) || {}).nickname || null; if (v !== was) need(await S.sb.from("profiles").update({ nickname: v }).eq("id", i.dataset.id)); } toast("Saved."); return true; }
  if (a === "savename") { const n = $("#dn").value.trim(); if (!n) throw new Error("Type your name."); need(await S.sb.from("profiles").update({ display_name: n }).eq("id", S.user.id)); S.me.display_name = n; toast("Saved."); return true; }
  if (a === "savepw") { const e = $("#pe"), p1 = $("#p1").value, p2 = $("#p2").value; e.hidden = true; if (p1.length < 6) { e.textContent = "The password needs at least 6 characters."; e.hidden = false; return false; } if (p1 !== p2) { e.textContent = "The two passwords are not the same."; e.hidden = false; return false; } const r = await S.sb.auth.updateUser({ password: p1 }); if (r.error) { e.textContent = r.error.message; e.hidden = false; return false; } toast("Password changed."); $("#p1").value = $("#p2").value = ""; return false; }
  return false;
}

// ---------- all doubts ----------
async function doubts() {
  view('<p class="mut">Loading…</p>');
  const rows = need(await S.sb.from("doubt_threads").select("*").order("created_at", { ascending: false }).limit(100)), profs = need(await S.sb.from("profiles").select("id,display_name,username"));
  const v = view(`<p class="small"><a href="#/today">← Today</a></p><h1>Student doubts</h1>${rows.length ? rows.map((d) => `<div class="card"><div class="row"><b class="grow">${esc(nm(profs.find((p) => p.id === d.user_id)))}</b><span class="pill ${d.status === "open" ? "w" : ""}">${d.status === "open" ? "Open" : "Answered"}</span><span class="mut small">${new Date(d.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}${d.slide_no ? " · slide " + d.slide_no : ""}</span></div><p style="margin:6px 0">${esc(d.text)}</p>${d.ai_answer ? `<details class="small"><summary>What the AI answered</summary><p style="white-space:pre-wrap">${esc(d.ai_answer)}</p></details>` : ""}
   <label class="small">Your reply<textarea class="dr" data-id="${d.id}" style="min-height:60px">${esc(d.teacher_reply || "")}</textarea></label><button class="pri" data-id="${d.id}">${d.status === "open" ? "Send reply" : "Update reply"}</button></div>`).join("") : '<div class="card empty">No doubts yet.</div>'}`);
  v.onclick = async (e) => { const b = e.target.closest("button[data-id]"); if (!b) return; const t = $(`.dr[data-id="${b.dataset.id}"]`).value.trim(); try { need(await S.sb.from("doubt_threads").update({ status: "answered", teacher_reply: t || null, answered_at: new Date().toISOString() }).eq("id", b.dataset.id)); toast("Saved."); await doubts(); } catch (err) { toast(err.message, "bad"); } };
}
