// Your 2026-27 teaching plan as data, and the function that lays it out on a calendar.
// Rotation: Mon and Thu Maths, Tue and Fri Science, Wed Social Science, Sat English, Sun revision.
export const LESSONS = {
  M: ["Fundamental Theorem of Arithmetic", "Irrationality of √2, √3 and √5", "Zeros of quadratic polynomials", "Pair of linear equations: graphs", "Linear equations: substitution and elimination", "Quadratic equations: factorisation", "Quadratic formula and discriminant", "Arithmetic progressions: nth term", "Arithmetic progressions: sum of n terms", "Distance and section formula", "Similar triangles", "Basic Proportionality Theorem", "Tangents to a circle", "Introduction to trigonometry", "Trigonometric identities", "Heights and distances", "Areas related to circles", "Surface areas and volumes", "Statistics: grouped data", "Probability", "Mixed practice I", "Mixed practice II"],
  SC: ["Chemical reactions and equations", "Chemical reactions: practice", "Acids, bases and salts", "Metals and non-metals", "Carbon and its compounds", "Life processes I: nutrition", "Life processes II", "Control and coordination", "Reproduction", "Heredity", "Light: spherical mirrors", "Light: refraction and lenses", "Human eye and optical phenomena", "Electricity I", "Electricity II", "Magnetic effects of current", "Our environment", "Practical skills I", "Practical skills II", "Physics numericals", "Biology diagrams and competency", "Science cumulative review"],
  SS: ["Nationalism in Europe", "Nationalism in India", "Global world and print culture", "Resources, forests and wildlife", "Water and agriculture", "Minerals, energy and manufacturing", "Lifelines: map work", "Power sharing and federalism", "Gender, religion, caste, parties and democracy", "Development and sectors of the economy", "Money, credit, globalisation and review"],
  E: ["A Letter to God; Nelson Mandela", "Stories about flying; Anne Frank's diary", "Glimpses of India; Dust of Snow; Fire and Ice", "Mijbil the Otter; A Tiger in the Zoo; How to Tell Wild Animals", "Madam Rides the Bus; The Ball Poem; Amanda!", "The Sermon at Benares; The Trees; Fog", "The Proposal; Custard the Dragon; For Anne Gregory", "Footprints Without Feet I", "Footprints Without Feet II", "English skills and integrated assessment"],
};
export const SUBJECT = { M: "Mathematics", SC: "Science", SS: "Social Science", E: "English" };
const ROT = { 1: "M", 2: "SC", 3: "SS", 4: "M", 5: "SC", 6: "E" }; // JavaScript weekday: 1 = Monday
export const codeOf = (p, n) => p + String(n).padStart(2, "0");
export const titleOf = (code) => { const m = /^([A-Z]+)(\d+)$/.exec(code); return m ? LESSONS[m[1]][+m[2] - 1] : code; };
export const allCodes = () => Object.keys(LESSONS).flatMap((p) => LESSONS[p].map((_, i) => codeOf(p, i + 1)));

// startISO: the first Monday. map: { "SC01": chapterId } so practice items know which chapter to draw from.
export function buildPlan(startISO, map = {}) {
  const d = new Date(startISO + "T00:00:00Z"), left = { M: 22, SC: 22, SS: 11, E: 10 }, cnt = { M: 0, SC: 0, SS: 0, E: 0 }, days = [];
  while (Object.keys(left).some((p) => cnt[p] < left[p])) {
    const dow = d.getUTCDay(), iso = d.toISOString().slice(0, 10);
    if (dow === 0) days.push({ day: iso, sunday: true });
    else { const p = ROT[dow]; if (cnt[p] < left[p]) { cnt[p]++; days.push({ day: iso, code: codeOf(p, cnt[p]) }); } else days.push({ day: iso, free: true }); }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  const teach = days.filter((x) => x.code), items = [], cfg = (extra) => ({ plan: true, ...extra });
  const prac = (day, pos, cycle, code, title, n, mode) => items.push({ day, kind: "practice", title, position: pos, config: cfg({ cycle, code: code || null, n, mode, qtypes: ["mcq", "num", "sa"], chapter_ids: code && map[code] ? [map[code]] : [] }) });
  let week = [];
  for (const x of days) {
    if (x.sunday) { items.push({ day: x.day, kind: "quiz", title: "Weekly cumulative quiz, doubts and corrections", position: 0, config: cfg({ cycle: "weekly", codes: week, n: 15, mode: "test", qtypes: ["mcq", "num", "sa"], chapter_ids: [...new Set(week.map((c) => map[c]).filter(Boolean))] }) }); week = []; continue; }
    if (x.free) { items.push({ day: x.day, kind: "note", title: "No new lesson", position: 0, config: cfg({}) }); continue; }
    const k = teach.indexOf(x), c1 = k >= 1 ? teach[k - 1].code : null, c2 = k >= 2 ? teach[k - 2].code : null; week.push(x.code);
    items.push({ day: x.day, kind: "lesson", title: x.code + " · " + titleOf(x.code), position: 0, config: cfg({ code: x.code }) });
    c1 ? prac(x.day, 1, "retrieval", c1, "Retrieval practice: " + c1 + " · " + titleOf(c1), 8, "practice") : prac(x.day, 1, "diagnostic", null, "Diagnostic practice", 10, "practice");
    c2 ? prac(x.day, 2, "spaced", c2, "Spaced practice: " + c2 + " · " + titleOf(c2), 8, "practice") : prac(x.day, 2, "diagnostic", null, "Diagnostic practice", 10, "practice");
    c2 ? prac(x.day, 3, "test", c2, "Mandatory test: " + c2 + " · " + titleOf(c2), 10, "test") : prac(x.day, 3, "diagnostic", null, "Baseline diagnostic", 10, "test");
  }
  return { days, items };
}
