// Teacher screen: approve sign-ups, manage students and classes.
import { S, esc, need, api, toast, dialog, confirmBox, askBox, route, $ } from "./core.js";
import { view } from "./shell.js";
export const register = () => route(/^\/students$/, screen);

async function screen() {
  view('<p class="mut">Loading…</p>');
  const [P, C, M] = [need(await S.sb.from("profiles").select("*").neq("role", "teacher").order("created_at")), need(await S.sb.from("classes").select("*").order("name")), need(await S.sb.from("class_members").select("*"))];
  const pend = P.filter((p) => !p.approved), stu = P.filter((p) => p.approved), name = (p) => esc(p.display_name || p.username), inCls = (uid) => C.filter((c) => M.some((m) => m.class_id === c.id && m.user_id === uid));
  const v = view(`<h1>Students and classes</h1>
  ${pend.length ? `<h2>Waiting for approval (${pend.length})</h2>${pend.map((p) => `<div class="card row"><div class="grow"><b>${name(p)}</b> <span class="mut small">@${esc(p.username)}</span></div><button class="pri" data-a="approve" data-id="${p.id}">Approve</button><button class="danger" data-a="remove" data-id="${p.id}">Reject</button></div>`).join("")}` : ""}
  <h2>Classes</h2><div class="row"><div class="grow"><input id="nc" placeholder="New class, e.g. 10-A" aria-label="New class name" style="margin:0"></div><button class="pri" data-a="newclass">Add class</button></div>
  ${C.length ? C.map((c) => `<div class="card row"><div class="grow"><b>${esc(c.name)}</b> <span class="pill">${M.filter((m) => m.class_id === c.id).length === 1 ? "1 student" : M.filter((m) => m.class_id === c.id).length + " students"}</span></div><button data-a="members" data-id="${c.id}">Add or remove students</button><button class="danger" data-a="delclass" data-id="${c.id}">Delete</button></div>`).join("") : '<p class="mut small">No classes yet. Add one above, then put students in it.</p>'}
  <h2>Students (${stu.length})</h2>
  ${stu.length ? `<div class="card scroll"><table><tr><th>Name</th><th>Username</th><th>Classes</th><th></th></tr>${stu.map((p) => `<tr><td>${name(p)}</td><td class="mut">@${esc(p.username)}</td><td>${inCls(p.id).map((c) => `<span class="pill">${esc(c.name)}</span>`).join("") || '<span class="mut small">none</span>'}</td><td><button data-a="pw" data-id="${p.id}">Reset password</button><button class="danger" data-a="remove" data-id="${p.id}">Remove</button></td></tr>`).join("")}</table></div>` : '<div class="card empty">Students appear here after they register and you approve them.</div>'}`);
  v.onclick = async (e) => {
    const b = e.target.closest("[data-a]"); if (!b) return; const id = b.dataset.id, p = P.find((x) => x.id === id);
    try {
      if (b.dataset.a === "approve") { need(await S.sb.from("profiles").update({ approved: true }).eq("id", id)); toast(name(p).replace(/&amp;/g, "&") + " approved."); }
      else if (b.dataset.a === "remove") { if (!(await confirmBox("Remove " + (p.display_name || p.username) + " and all their results? This cannot be undone.", "Remove"))) return; await api("delete_user", { user_id: id }); toast("Removed."); }
      else if (b.dataset.a === "pw") { const pw = await askBox("New password for " + (p.display_name || p.username), "At least 6 characters", { type: "text", ok: "Set password" }); if (!pw) return; await api("set_password", { user_id: id, password: pw }); toast("Password changed. Tell the student the new one."); }
      else if (b.dataset.a === "newclass") { const n = $("#nc").value.trim(); if (!n) return toast("Type a class name first.", "bad"); need(await S.sb.from("classes").insert({ name: n })); toast("Class added."); }
      else if (b.dataset.a === "delclass") { if (!(await confirmBox("Delete class " + C.find((c) => c.id === id).name + "? Students stay, but calendar items for this class are removed.", "Delete"))) return; need(await S.sb.from("classes").delete().eq("id", id)); }
      else if (b.dataset.a === "members") { await members(C.find((c) => c.id === id), stu, M); }
      await screen();
    } catch (err) { toast(err.message || "That did not work.", "bad"); }
  };
}
async function members(cls, stu, M) {
  const have = new Set(M.filter((m) => m.class_id === cls.id).map((m) => m.user_id));
  const html = `<h3>Students in ${esc(cls.name)}</h3><div style="max-height:50vh;overflow:auto;margin:8px 0">${stu.length ? stu.map((p) => `<label class="ck"><input type="checkbox" value="${p.id}" ${have.has(p.id) ? "checked" : ""}>${esc(p.display_name || p.username)}</label>`).join("") : '<p class="mut">No approved students yet.</p>'}</div><div class="row"><button class="pri" data-act="ok">Save</button><button data-act="no">Cancel</button></div>`;
  const pick = await dialog(html, { read: (d) => [...d.querySelectorAll("input:checked")].map((i) => i.value) }); if (!pick) return;
  const add = pick.filter((id) => !have.has(id)), del = [...have].filter((id) => !pick.includes(id));
  if (add.length) need(await S.sb.from("class_members").insert(add.map((user_id) => ({ class_id: cls.id, user_id }))));
  for (const id of del) need(await S.sb.from("class_members").delete().eq("class_id", cls.id).eq("user_id", id));
  toast("Class updated.");
}
