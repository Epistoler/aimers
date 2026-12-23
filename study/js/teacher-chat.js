const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = value => value.replace(/[&<>"']/g, character => entities[character]);
const inline = value => escape(value).replace(/`([^`\n]+)`|\*\*([^*\n]+)\*\*/g,
  (_, code, bold) => code !== undefined ? `<code>${code}</code>` : `<strong>${bold}</strong>`);

// Only generate tags we own. Links, embedded media and raw model HTML stay text.
export function teacherReplyMarkup(text) {
  const blocks = [];
  let list = null;
  let code = null;
  const flush = () => {
    if (list) blocks.push(`<${list.tag}${list.start > 1 ? ` start="${list.start}"` : ""}>${list.items.join("")}</${list.tag}>`);
    list = null;
  };
  for (const raw of String(text).split(/\r?\n/)) {
    const fence = raw.trim().match(/^```([a-zA-Z0-9_-]{0,20})$/);
    if (fence) {
      flush();
      if (code === null) code = { lang: fence[1], lines: [] };
      else {
        blocks.push(`<pre class="chat-code"><code>${escape(code.lines.join("\n"))}</code></pre>`);
        code = null;
      }
      continue;
    }
    if (code !== null) { code.lines.push(raw); continue; }
    const line = raw.trim();
    const item = line.match(/^(?:([-*+])|(\d{1,5})\.)\s+(.+)$/);
    if (item) {
      const tag = item[2] ? "ol" : "ul";
      if (tag !== list?.tag) { flush(); list = {tag, start: Number(item[2]), items: []}; }
      list.items.push(`<li>${inline(item[3])}</li>`);
      continue;
    }
    flush();
    if (!line) continue;
    const heading = line.match(/^#{1,6}\s+(.+)$/);
    blocks.push(heading ? `<h2>${inline(heading[1])}</h2>` : `<p>${inline(line)}</p>`);
  }
  if (code !== null) blocks.push(`<pre class="chat-code"><code>${escape(code.lines.join("\n"))}</code></pre>`);
  flush();
  return blocks.join("");
}

export function wantsContentCounts(message) {
  return /\b(?:how many|count|number of)\b.{0,40}\b(?:chapter\w*|questi\w*|lesson\w*)\b/i.test(message)
    && /\b(?:prepared|published|saved|ready|staged|completed|finished|generated)\b/i.test(message)
    && !/\b(?:maths?|mathematics|science|english|hindi|sst|chapter\s+#?\d+)\b/i.test(message)
    && !/\b(?:can|could|will|should) (?:i|we|you|aimers)\b.{0,35}\b(?:prepare|create|generate|schedule)\b/i.test(message);
}

export async function fetchContentCounts(sb) {
  const [chapters, draftParts, questions] = await Promise.all([
    sb.from("chapters").select("id,parts!inner(id)", {count: "exact", head: true}).eq("parts.status", "published"),
    sb.from("parts").select("id", {count: "exact", head: true}).neq("status", "published"),
    sb.from("bank").select("id", {count: "exact", head: true}),
  ]);
  if ([chapters, draftParts, questions].some(result => result.error || !Number.isInteger(result.count))) {
    throw Error("AIMERS could not confirm the lesson and question counts.");
  }
  return `**Current AIMERS library**\n- Chapters with published lessons: **${chapters.count}**\n- Unpublished lesson parts: **${draftParts.count}**\n- Saved questions: **${questions.count}**`;
}
