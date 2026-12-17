// Login, registration and the "waiting for approval" screen. Same username scheme as the old site.
import { $, S, esc, mail, need, toast } from "./core.js";

export async function loadMe() {
  const { data: { user } } = await S.sb.auth.getUser(); S.user = user || null; S.me = null; if (!user) return null;
  const r = await S.sb.from("profiles").select("*").eq("id", user.id).maybeSingle(); S.me = r.data || null; return S.me;
}
export function authScreen(mode = "login") {
  const reg = mode === "register";
  $("#app").innerHTML = `<main class="auth"><div class="logo" style="font-size:30px;padding:0 0 10px">Aim<b style="color:var(--teal)">ers</b></div>
  <div class="card"><h1>${reg ? "Create your account" : "Welcome back"}</h1><p class="mut small">${reg ? "Your teacher will approve you before you can start." : "Log in with your username and password."}</p>
  <form id="af" novalidate>
   ${reg ? '<label for="dn">Your name</label><input id="dn" autocomplete="name" placeholder="e.g. Riya Sharma">' : ""}
   <label for="un">Username</label><input id="un" autocomplete="username" autocapitalize="none" spellcheck="false">
   <label for="pw">Password ${reg ? "(6 or more characters)" : ""}</label><input id="pw" type="password" autocomplete="${reg ? "new-password" : "current-password"}">
   <div id="ae" class="err" role="alert" hidden></div>
   <button class="pri" id="ab" style="width:100%">${reg ? "Create account" : "Log in"}</button></form>
  <p class="small" style="text-align:center">${reg ? 'Already have an account? <a href="#/login">Log in</a>' : 'New here? <a href="#/register">Create an account</a>'}</p></div></main>`;
  const fail = (m) => { const e = $("#ae"); e.textContent = m; e.hidden = false; $("#ab").disabled = false; };
  $("#af").addEventListener("submit", async (ev) => {
    ev.preventDefault(); const u = $("#un").value.trim(), pw = $("#pw").value; $("#ae").hidden = true;
    if (!u) return fail("Enter your username."); if (pw.length < 6) return fail("The password needs at least 6 characters.");
    $("#ab").disabled = true;
    try {
      let r;
      if (reg) {
        r = await S.sb.auth.signUp({ email: mail(u), password: pw, options: { data: { username: u, display_name: ($("#dn").value || "").trim() || u } } });
        if (r.error && /already/i.test(r.error.message)) return fail("That username is taken. Choose another, or log in.");
        if (!r.error && !r.data.session) return fail("The site still asks for email confirmation. Ask your teacher to turn that off in Supabase.");
      } else { r = await S.sb.auth.signInWithPassword({ email: mail(u), password: pw }); }
      if (r.error) return fail(reg ? r.error.message : "Wrong username or password.");
      location.hash = "#/"; location.reload();
    } catch (e) { fail(e.message || "Something went wrong. Check your internet and try again."); }
  });
}
export function pendingScreen() {
  $("#app").innerHTML = `<main class="auth"><div class="card" style="text-align:center"><h1>Almost there</h1><p>Hello ${esc((S.me && S.me.display_name) || "")}. Your teacher needs to approve your account first.</p>
  <button class="pri" id="rf">Check again</button> <button id="lo">Log out</button></div></main>`;
  $("#rf").onclick = async () => { await loadMe(); if (S.me && S.me.approved) location.reload(); else toast("Not approved yet. Ask your teacher."); };
  $("#lo").onclick = logout;
}
export async function logout() { await S.sb.auth.signOut(); location.hash = "#/login"; location.reload(); }
export function setupScreen(onSave) {
  $("#app").innerHTML = `<main class="auth"><div class="card"><h1>Connect to Supabase</h1><p class="mut small">One time only. Find both in Supabase under Project Settings → API. The anon key is meant to be public.</p>
  <label for="su">Project URL</label><input id="su" placeholder="https://xxxxx.supabase.co"><label for="sk">anon public key</label><textarea id="sk" style="min-height:90px"></textarea>
  <div id="se" class="err" hidden></div><button class="pri" id="ss">Save and continue</button></div></main>`;
  $("#ss").onclick = () => { const url = $("#su").value.trim().replace(/\/$/, ""), key = $("#sk").value.trim(); if (!/^https:\/\/.+\.supabase\.co$/.test(url) || key.length < 40) { const e = $("#se"); e.textContent = "That does not look right. The URL ends in .supabase.co and the key is a long text."; e.hidden = false; return; } onSave({ url, key }); };
}
