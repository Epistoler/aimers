// Aimers question library: checks questions pasted from any AI or file, finds duplicates, tags concepts,
// and manages concepts (rename, merge, reorder). No dependencies; the database client is passed in.
export const QTYPES = { mcq: "MCQ", ar: "Assertion-Reason", num: "Numerical", sa: "Short answer", la: "Long answer", case: "Case based" };
export const WRITTEN = ["sa", "la", "case"], CHOICE = ["mcq", "ar"];
const DEFAULT_MARKS = { mcq: 1, ar: 1, num: 2, sa: 3, la: 5, case: 4 };
const clip = (x, n) => String(x == null ? "" : x).trim().slice(0, n);
export const norm = (s) => String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9\u0900-\u097f ]+/g, " ").replace(/\s+/g, " ").trim();

export function parseList(text) { // accepts a code block, loose text, or an object holding a "questions" list
  const m = String(text).match(/```(?:json)?\s*\n([\s\S]*?)```/), s = m ? m[1] : String(text);
  const a = Math.min(...["[", "{"].map((c) => (s.indexOf(c) < 0 ? 1e9 : s.indexOf(c)))), z = Math.max(s.lastIndexOf("]"), s.lastIndexOf("}"));
  const j = JSON.parse(s.slice(a, z + 1).trim()); return Array.isArray(j) ? j : Array.isArray(j.questions) ? j.questions : [j];
}

// One question in, a clean database row (or errors) out.
export function validateQuestion(q) {
  const errors = [], warnings = [], t = q && (q.qtype || q.type);
  if (!q || typeof q != "object") return { errors: ["Not a question object."], warnings, row: null };
  if (!QTYPES[t]) errors.push('Unknown type "' + t + '". Use mcq, ar, num, sa, la or case.');
  if (!q.q || String(q.q).trim().length < 8) errors.push("The question text is missing or too short.");
  const row = { qtype: t, q: clip(q.q, 1500), marks: Math.max(1, Math.min(10, Math.round(Number(q.marks)) || DEFAULT_MARKS[t] || 1)), passage: q.passage ? clip(q.passage, 2500) : null, explain: clip(q.explain, 1500), unit: q.unit ? clip(q.unit, 20) : null,
    difficulty: ["easy", "medium", "hard"].includes(q.difficulty) ? q.difficulty : null, options: null, answer: null, model: null, rubric: null, source: "upload", source_ref: q.source_ref ? clip(q.source_ref, 200) : null, flags: {} };
  if (CHOICE.includes(t)) {
    const o = Array.isArray(q.options) ? q.options.map((x) => clip(x, 400)) : [];
    if (o.length != 4) errors.push("Needs exactly 4 options."); else if (o.some((x) => !x)) errors.push("An option is empty."); else if (new Set(o.map(norm)).size < 4) errors.push("Two options are the same.");
    const a = typeof q.answer == "string" && /^[A-Da-d]$/.test(q.answer.trim()) ? "abcd".indexOf(q.answer.trim().toLowerCase()) : Number(q.answer); // accepts 0-3 or A-D
    if (!Number.isInteger(a) || a < 0 || a > 3) errors.push('The correct "answer" must be 0 to 3 (or A to D).'); else row.answer = String(a);
    row.options = o; row.marks = 1;
    if (t == "ar" && !/assertion/i.test(row.q)) warnings.push("An assertion-reason question should contain Assertion (A) and Reason (R).");
  } else if (t == "num") {
    const a = typeof q.answer == "number" ? q.answer : parseFloat(String(q.answer).replace(",", "."));
    if (!Number.isFinite(a)) errors.push("The numerical answer must be a number."); else row.answer = String(a);
  } else if (WRITTEN.includes(t)) {
    if (!q.model || String(q.model).trim().length < 5) errors.push("A model answer is required.");
    const r = Array.isArray(q.rubric) ? q.rubric.map((x) => clip(x, 300)).filter(Boolean) : []; if (!r.length) errors.push("Marking points (rubric) are required.");
    if (r.length && r.length != row.marks) warnings.push("The rubric has " + r.length + " points for " + row.marks + " marks.");
    if (t == "case" && !row.passage) errors.push("A case question needs its passage.");
    row.model = clip(q.model, 3000); row.rubric = r.slice(0, 10);
  }
  if (q.verify) { row.flags.verify = true; warnings.push("The AI solved this itself: check the answer."); }
  if (q.diagram) { row.flags.diagram = true; warnings.push("Refers to a diagram: add the figure."); }
  if (!row.explain && !WRITTEN.includes(t)) warnings.push("No explanation, so students will not learn from a wrong answer.");
  return { errors, warnings, row: errors.length ? null : row, chapter: q.chapter, concept: q.concept };
}

export function similarity(a, b) { // 1 = the same words, 0 = nothing shared
  const x = new Set(norm(a).split(" ").filter(Boolean)), y = new Set(norm(b).split(" ").filter(Boolean)); if (!x.size || !y.size) return 0;
  let k = 0; for (const w of x) if (y.has(w)) k++; return k / (x.size + y.size - k);
}
export function findDuplicate(text, pool, th = 0.8) { let best = null; for (const p of pool) { const s = similarity(text, p.q); if (s >= th && (!best || s > best.score)) best = { id: p.id, score: Math.round(s * 100) / 100, q: p.q }; } return best; }

// Whole pasted list in; rows to insert, rejected ones with reasons, and near-duplicates out.
// ctx: { chapters:[{id,title,number}], concepts:[{id,chapter_id,name}], existing:[{id,q}], defaultChapterId }
export function importBatch(text, ctx) {
  let list; try { list = parseList(text); } catch (e) { return { rows: [], rejected: [{ index: 0, errors: ["Not valid JSON: " + e.message] }], duplicates: [], notes: [] }; }
  const rows = [], rejected = [], duplicates = [], notes = [], pool = [...(ctx.existing || [])];
  list.forEach((q, i) => {
    const v = validateQuestion(q), errors = [...v.errors], notes_ = [...v.warnings]; let ch = null;
    if (q && q.chapter_id) ch = ctx.chapters.find((c) => c.id == q.chapter_id);
    if (!ch && q && q.chapter) { const n = norm(q.chapter); ch = ctx.chapters.find((c) => norm(c.title) == n) || ctx.chapters.find((c) => n && (norm(c.title).includes(n) || n.includes(norm(c.title)))) || ctx.chapters.find((c) => n == "chapter " + c.number); }
    if (!ch && ctx.defaultChapterId) ch = ctx.chapters.find((c) => c.id == ctx.defaultChapterId);
    if (!ch) errors.push("Could not match the chapter" + (q && q.chapter ? ' "' + q.chapter + '"' : "") + ". Choose a default chapter.");
    if (errors.length) return rejected.push({ index: i, errors, q });
    const cc = (ctx.concepts || []).filter((c) => c.chapter_id == ch.id), cm = v.concept ? cc.find((c) => norm(c.name) == norm(v.concept)) : null;
    if (v.concept && !cm) notes_.push('Concept "' + v.concept + '" does not exist in this chapter yet.');
    const dup = findDuplicate(v.row.q, pool); if (dup) { duplicates.push({ index: i, ...dup }); notes_.push("Looks like a duplicate of an existing question (" + Math.round(dup.score * 100) + "% the same)."); }
    const row = { ...v.row, chapter_id: ch.id, concept_id: cm ? cm.id : null, status: "pending" }; rows.push({ row, notes: notes_, duplicateOf: dup ? dup.id : null, newConcept: v.concept && !cm ? v.concept : null, index: i }); pool.push({ id: "new" + i, q: row.q });
  });
  return { rows, rejected, duplicates, notes };
}
// A question is safe to approve in bulk when nothing needs a person's eyes.
export const safeToApprove = (r) => !r.duplicateOf && !r.row.flags.verify && !r.row.flags.diagram && r.notes.length == 0;

// ---------- prompts (copy into any AI, paste the answer back) ----------
const SHAPE = '[{"chapter":"","concept":"","type":"mcq","marks":1,"difficulty":"easy","q":"","options":["","","",""],"answer":0,"explain":""},{"type":"num","marks":2,"q":"","answer":0,"unit":"","explain":""},{"type":"sa","marks":3,"q":"","model":"","rubric":["(1 mark) ...","(1 mark) ...","(1 mark) ..."]},{"type":"case","marks":4,"passage":"","q":"","model":"","rubric":[""]}]';
export function importPrompt(o) {
  const conc = (o.concepts || []).map((c) => c.name || c).join("; "), types = (o.types || ["mcq"]).join(", ");
  return "You are an expert CBSE Class 10 examiner preparing questions for the Aimers practice site.\nSubject: " + o.subject + ". Chapter: " + o.chapter + ".\nConcepts you may use (put the exact name in each question's \"concept\" field): " + (conc || "none yet, suggest short concept names") + ".\n" +
    (o.mode == "convert" ? "TASK: Convert the questions in the SOURCE into the JSON format. Keep each question's meaning and wording. Use the printed answer or solution if there is one. If there is none, solve it carefully yourself and add \"verify\":true. For a question that depends on a figure, describe the figure in words inside \"q\" and add \"diagram\":true. Put the book or paper in \"source_ref\".\n"
      : "TASK: Write " + (o.n || 10) + " new questions from the SOURCE. Use ONLY facts in it. Mix easy, medium and hard. Wrong options must come from common student mistakes.\n") +
    "Allowed types: " + types + ".\nRULES: Check every calculation. mcq and ar need exactly 4 different options and \"answer\" as the 0-based index. num needs a number only. sa, la and case need a \"model\" answer and a \"rubric\" list with one point per mark. Plain text only; write formulas like H2O and x^2.\n" +
    "OUTPUT: ONE JSON code block and nothing else. Strict JSON, double quotes, no trailing commas. Shape:\n" + SHAPE + "\n\nSOURCE:\n" + (o.source || "[nothing pasted]");
}
export function tagPrompt(rows, concepts) {
  const list = rows.map((r, i) => i + 1 + ". " + clip(r.q, 220)).join("\n");
  return "Assign each question to exactly one concept from this list. Use the exact name, or null if none fits.\nConcepts: " + concepts.map((c) => c.name).join("; ") + "\nReply with ONE JSON code block only: [{\"n\":1,\"concept\":\"Exact concept name\"}]\n\nQUESTIONS:\n" + list;
}
export function applyTags(text, rows, concepts) { // returns how many questions got a concept
  let list; try { list = parseList(text); } catch (e) { return { applied: 0, error: "Not valid JSON." }; }
  let k = 0; for (const t of list) { const r = rows[Number(t.n) - 1], c = t.concept && concepts.find((x) => norm(x.name) == norm(t.concept)); if (r && c) { r.concept_id = c.id; k++; } }
  return { applied: k };
}

// ---------- concept manager (sb = the Supabase client) ----------
const must = (r) => { if (r.error) throw new Error(r.error.message); return r; };
export async function renameConcept(sb, id, name) {
  const c = must(await sb.from("concepts").select("*").eq("id", id).single()).data, nn = clip(name, 120), was = c.name; if (!nn) throw new Error("Give the concept a name.");
  must(await sb.from("concepts").update({ name: nn }).eq("id", id));
  const ps = must(await sb.from("parts").select("id,concepts").eq("chapter_id", c.chapter_id)).data || []; // keep each lesson's concept list in step
  for (const p of ps) if ((p.concepts || []).includes(was)) must(await sb.from("parts").update({ concepts: p.concepts.map((x) => (x == was ? nn : x)) }).eq("id", p.id));
  return { renamed: true };
}
// Everything tagged "from" becomes "to": questions, past answers, retests, lesson lists. Then "from" is removed.
export async function mergeConcepts(sb, fromId, toId) {
  if (fromId == toId) throw new Error("Choose two different concepts.");
  const f = must(await sb.from("concepts").select("*").eq("id", fromId).single()).data, t = must(await sb.from("concepts").select("*").eq("id", toId).single()).data;
  if (f.chapter_id != t.chapter_id) throw new Error("You can only merge concepts of the same chapter.");
  for (const tb of ["bank", "answers", "review_schedule"]) must(await sb.from(tb).update({ concept_id: toId }).eq("concept_id", fromId));
  const ps = must(await sb.from("parts").select("id,concepts").eq("chapter_id", f.chapter_id)).data || [];
  for (const p of ps) if ((p.concepts || []).includes(f.name)) must(await sb.from("parts").update({ concepts: [...new Set(p.concepts.map((x) => (x == f.name ? t.name : x)))] }).eq("id", p.id));
  must(await sb.from("concepts").delete().eq("id", fromId)); return { merged: f.name + " into " + t.name };
}
export async function reorderConcepts(sb, ids) { for (let i = 0; i < ids.length; i++) must(await sb.from("concepts").update({ position: i }).eq("id", ids[i])); return { ok: true }; }
export async function addConcepts(sb, chapterId, names) { // from a pasted list, skipping ones that already exist
  const have = (must(await sb.from("concepts").select("name").eq("chapter_id", chapterId)).data || []).map((c) => norm(c.name)), add = [...new Set(names.map((n) => clip(n, 120)).filter(Boolean))].filter((n) => !have.includes(norm(n)));
  if (add.length) must(await sb.from("concepts").insert(add.map((name, i) => ({ chapter_id: chapterId, name, position: have.length + i })))); return { added: add.length };
}
