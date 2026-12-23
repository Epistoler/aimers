const aliasCodes = {
  math:"MATH", maths:"MATH", mathematics:"MATH", sci:"SCI", science:"SCI",
  sst:"SST", "social science":"SST", "social studies":"SST", eng:"ENG", english:"ENG",
};
const subjectNames = {MATH:"Mathematics", SCI:"Science", SST:"Social Science", ENG:"English"};
const subject = Object.keys(aliasCodes).join("|");
const chapter = "(?:chapter|ch)\\.?\\s*#?\\s*(\\d{1,2})";
const references = [
  [new RegExp(`\\b(${subject})\\s+${chapter}\\b`, "gi"), 1, 2],
  [new RegExp(`\\b${chapter}\\s+(?:of|in)\\s+(${subject})\\b`, "gi"), 2, 1],
];
const words = value => " " + String(value || "").toLowerCase().replace(/[^a-z0-9]+/g," ").trim() + " ";
const exact = message => message.toUpperCase().match(/\b(?:MATH|SCI|SST|ENG)-10-[A-Z0-9]+\b/g) || [];
const allChapters = message => /\ball (?:chapters|units)\b/i.test(message);

export const wantsPlan = message =>
  /^(?:(?:please|can you|could you|would you)\s+)*(?:schedule|prepare|generate|produce|draft|queue)\b/i.test(message.trim());

export function productionTime(message, now = Date.now()) {
  const supplied = message.match(/\b(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})\b/);
  if (supplied) return `${supplied[1]}T${supplied[2]}`;
  const relative = message.match(/\b(today|tomorrow)(?:\s+at)?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (!relative) return "";
  const [, day, hour, minutes = "00", meridiem] = relative;
  const numericHour = Number(hour);
  if (Number(minutes) > 59 || (meridiem ? numericHour < 1 || numericHour > 12 : numericHour > 23 || !relative[3])) return "";
  const localHour = meridiem ? numericHour % 12 + (meridiem.toLowerCase() === "pm" ? 12 : 0) : numericHour;
  const shifted = new Date(now + (330 + (day.toLowerCase() === "tomorrow" ? 1440 : 0)) * 60000);
  return shifted.toISOString().slice(0, 10) + "T" + String(localHour).padStart(2, "0") + ":" + minutes;
}

export function makeProductionPlan(message, units, id, now = Date.now()) {
  const current = units.filter(unit => unit.status !== "deleted_rationalised");
  const catalogue = new Map(current.map(unit => [unit.chapter_code, unit]));
  const codes = new Set(exact(message));
  for (const [pattern, subjectIndex, numberIndex] of references) {
    for (const match of message.matchAll(pattern)) {
      codes.add(`${aliasCodes[match[subjectIndex].toLowerCase()]}-10-CH${match[numberIndex].padStart(2,"0")}`);
    }
  }
  const named = current.filter(unit => unit.chapter_title && words(message).includes(words(unit.chapter_title)));
  const matches = named.filter(unit => !named.some(other => other !== unit &&
    words(other.chapter_title) !== words(unit.chapter_title) && words(other.chapter_title).includes(words(unit.chapter_title))));
  const selected = allChapters(message) ? [...catalogue.keys()] : codes.size ? [...codes] : matches.map(unit => unit.chapter_code);
  if (!selected.length) throw Error("Which chapter should I prepare? Try “Maths Ch 1” or give the chapter title.");
  if (selected.some(code => !catalogue.has(code))) throw Error("That chapter reference is outside the current curriculum. Check the subject and chapter number.");
  const kinds = [];
  if (/\b(?:test|assessment|quiz|exam)s?\b/i.test(message)) kinds.push("assessment_creation");
  if (/\b(?:question|practice)s?\b/i.test(message)) kinds.push("question_generation");
  if (/\b(?:visuali[sz]ation|manim)s?\b/i.test(message)) kinds.push("manim_visual");
  if (/\binteractive slides?\b/i.test(message)) kinds.push("actai_slides");
  if (/\b(?:worked examples?|marking schemes?)\b/i.test(message)) kinds.push("worked_examples");
  if (/\b(?:revision|spaced practice)\b/i.test(message)) kinds.push("revision_material");
  if (/\b(?:previous.year questions?|pyqs?)\b/i.test(message)) kinds.push("authentic_pyq_ingestion");
  if (/\b(?:repair|correct|improve)\b/i.test(message)) kinds.push("content_repair");
  if (!kinds.length || /\b(?:lesson|content)s?\b/i.test(message) && !kinds.includes("content_repair")) kinds.push("chapter_creation");
  const label = code => {
    const [,family,number] = code.match(/^(\w+)-10-CH(\d+)$/) || [];
    const title = catalogue.get(code).chapter_title;
    return family && title ? `${subjectNames[family] || family} Chapter ${Number(number)} · ${title}` : title || code;
  };
  return {id, when:productionTime(message, now),
    scope:selected.length === 1 ? label(selected[0]) : `${selected.length} chapters`,
    items:selected.flatMap(chapter_code => kinds.map(job_kind =>
      ({chapter_code, job_kind, label:label(chapter_code), priority:3})))};
}
