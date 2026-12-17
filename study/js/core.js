// Core helpers shared by every screen: the Supabase connection, the server calls, pop-ups and the router.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CONFIG } from "./config.js";

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const VERSION = "1.0";
export const diag = { errors: [], calls: [] }; // the last few problems, for the "Report a problem" button
const note = (a, v) => { a.push(new Date().toISOString().slice(11, 19) + " " + v); if (a.length > 12) a.shift(); };
addEventListener("error", (e) => note(diag.errors, (e.message || "error") + (e.filename ? " (" + e.filename.split("/").pop() + ":" + e.lineno + ")" : "")));
addEventListener("unhandledrejection", (e) => note(diag.errors, "promise: " + ((e.reason && e.reason.message) || e.reason)));
export const S = { sb: null, user: null, me: null }; // me = this person's row in the profiles table
export const isTeacher = () => S.me && S.me.role === "teacher";

export function loadConfig() {
  try { const c = window.AIMERS_CONFIG || (CONFIG.url && CONFIG.key ? CONFIG : null) || JSON.parse(localStorage.getItem("aimers_cfg") || "null"); return c && c.url && c.key ? c : null; } catch (e) { return null; }
}
export const saveConfig = (c) => { try { localStorage.setItem("aimers_cfg", JSON.stringify(c)); } catch (e) { /* private mode */ } };
export const connect = (c) => (S.sb = createClient(c.url, c.key));
export const mail = (u) => String(u).trim().toLowerCase().replace(/[^a-z0-9._-]/g, "") + "@aimers.app"; // same login scheme as the old site

// Calls the server function (marking, tests, AI, admin). Shows the server's own plain-language error.
export async function api(task, body = {}) {
  const r = await S.sb.functions.invoke("api", { body: { task, ...body } });
  if (r.error) {
    let m = r.error.message || "The server could not be reached."; note(diag.calls, task + " failed: " + m);
    try { const j = await r.error.context.json(); if (j && j.error) m = j.error; } catch (e) { /* keep m */ }
    if (/not found|404|Failed to send/i.test(m)) m = "The Aimers server function is not set up yet. Ask the teacher to deploy the 'api' function.";
    throw new Error(m);
  }
  if (r.data && r.data.error) { note(diag.calls, task + " refused: " + r.data.error); throw new Error(r.data.error); }
  note(diag.calls, task + " ok"); return r.data;
}
// Reads from a table and stops with a readable message instead of failing silently.
export const need = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };

export function toast(msg, kind) {
  const box = $("#toast"), d = document.createElement("div"); d.textContent = msg; if (kind === "bad") d.className = "bad"; box.append(d); setTimeout(() => d.remove(), kind === "bad" ? 6000 : 3200);
}
// Pop-ups use the browser's own <dialog>, which traps focus and closes with Escape.
export function dialog(html, onMount) {
  return new Promise((res) => {
    const d = document.createElement("dialog"); d.innerHTML = html; document.body.append(d);
    const done = (v) => { if (d.open) d.close(); d.remove(); res(v); };
    d.addEventListener("cancel", () => done(null)); d.addEventListener("close", () => { d.remove(); res(null); });
    d.addEventListener("click", (e) => { const a = e.target.closest("[data-act]"); if (a) done(a.dataset.act === "ok" ? (onMount && onMount.read ? onMount.read(d) : true) : null); });
    d.showModal(); const f = d.querySelector("input,textarea,select"); if (f) f.focus();
  });
}
export const confirmBox = (msg, yes = "Yes") => dialog(`<h3>${esc(msg)}</h3><div class="row" style="margin-top:14px"><button class="pri" data-act="ok">${esc(yes)}</button><button data-act="no">Cancel</button></div>`);
export const askBox = (title, label, o = {}) => dialog(`<h3>${esc(title)}</h3><label>${esc(label)}<input id="ab" type="${o.type || "text"}" value="${esc(o.value || "")}" autocomplete="off"></label><div class="row"><button class="pri" data-act="ok">${esc(o.ok || "Save")}</button><button data-act="no">Cancel</button></div>`, { read: (d) => d.querySelector("#ab").value.trim() || null });

// Router: #/teacher/students, #/learn, and so on. Screens register themselves with route().
const R = []; export const route = (re, fn) => R.push([re, fn]);
export const go = (p) => { if (location.hash === "#" + p) dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = "#" + p; };
export const here = () => (location.hash.replace(/^#/, "") || "/").split("?")[0];
export const query = () => new URLSearchParams((location.hash.split("?")[1]) || "");
export async function runRoute(fallback) {
  const p = here();
  for (const [re, fn] of R) { const m = p.match(re); if (m) { try { await fn(m); } catch (e) { console.error(e); note(diag.errors, "screen " + here() + ": " + (e.message || e)); const el = $("#view"); if (el) el.innerHTML = `<div class="err"><b>Something went wrong.</b> ${esc(e.message || e)}</div>`; } return; } }
  fallback();
}
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
