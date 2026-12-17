// Aimers lesson library: checks an uploaded HTML lesson, reads its slides, adds the tracking
// bridge when a student opens it, and writes the prompts that make lessons. No dependencies.
export const ALLOWED_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];
const ent = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
const strip = (h) => ent(h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

// Every <section> is one slide. Returns number, title, plain text, word count, and whether it has anything to tap.
export function extractSlides(html) {
  const out = [], re = /<section\b[^>]*>([\s\S]*?)<\/section>/gi; let m;
  while ((m = re.exec(html))) {
    const inner = m[1], h = inner.match(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i), text = strip(inner);
    out.push({ n: out.length + 1, title: h ? strip(h[1]).slice(0, 90) : text.slice(0, 50), text, words: text ? text.split(" ").length : 0,
      interactive: /<(button|input|select|textarea|details|canvas)\b|onclick\s*=|oninput\s*=|onchange\s*=/i.test(inner) || /<(div|span|ul|ol)\b[^>]*\bid\s*=\s*["'][^"']+["'][^>]*>\s*<\/\1>/i.test(inner) }); // empty boxes with an id are filled by the lesson's script
  }
  return out;
}
export const slideTexts = (slides) => slides.map((s) => (s.title ? s.title + "\n" : "") + s.text.slice(0, 3000));

// Finds which of the chapter's concepts each slide talks about.
export function suggestConcepts(slides, concepts) {
  const names = concepts.map((c) => (typeof c == "string" ? c : c.name)), seen = new Set();
  const per = slides.map((s) => names.filter((n) => s.text.toLowerCase().includes(n.toLowerCase())).map((n) => (seen.add(n), n)));
  return { per, missing: names.filter((n) => !seen.has(n)) };
}

// The checker. Errors block publishing; warnings are advice; info is for your eyes.
export function analyze(html, o = {}) {
  const maxWords = o.maxWords || 120, issues = [], add = (level, msg) => issues.push({ level, msg });
  const bytes = new TextEncoder().encode(html).length, slides = extractSlides(html);
  if (!/<html[\s>]/i.test(html)) add("error", "This does not look like a full HTML file.");
  if (bytes > 1500000) add("error", "The file is " + Math.round(bytes / 1000) + " KB. Keep it under 1500 KB (inline SVG instead of big images).");
  else if (bytes > 600000) add("warn", "The file is " + Math.round(bytes / 1000) + " KB. It may be slow on phones.");
  if (!slides.length) add("error", 'No slides found. Every slide must be a <section class="slide"> element.');
  else if (slides.length < 6) add("warn", "Only " + slides.length + " slides. A lesson part is usually 10 to 14.");
  else if (slides.length > 18) add("warn", slides.length + " slides is long for one class. Consider splitting it into two parts.");
  if (/<script[^>]+\bsrc\s*=/i.test(html)) add("error", "It loads an outside script. Everything must be inside the file.");
  for (const m of html.matchAll(/<link\b[^>]*\bhref\s*=\s*["']?(https?:)?\/\/([^\/"'\s>]+)/gi)) if (!ALLOWED_HOSTS.includes(m[2])) add("error", "It loads a stylesheet from " + m[2] + ". Only Google Fonts is allowed.");
  if (/<(img|source|video|audio|iframe|embed|object)\b[^>]*\b(src|data)\s*=\s*["']?(https?:)?\/\//i.test(html)) add("error", "It uses an outside image or media file. Use inline SVG or a data: image instead.");
  if (/url\(\s*["']?(https?:)?\/\/(?!fonts\.gstatic)/i.test(html) || /@import\s+(url\()?["']?(https?:)?\/\/(?!fonts\.googleapis)/i.test(html)) add("error", "A CSS rule loads an outside file.");
  if (/\b(fetch|XMLHttpRequest|WebSocket|EventSource)\b|sendBeacon/.test(html)) add("error", "It makes network calls. Lessons must run without the internet; use window.aimers to report answers.");
  if (/\b(localStorage|sessionStorage|indexedDB)\b|document\.cookie/.test(html)) add("error", "It uses browser storage, which is blocked inside the secure lesson frame and would break the lesson.");
  if (/\b(window\.top|top\.location|parent\.location|window\.open)\b|\beval\s*\(|new\s+Function\s*\(/.test(html)) add("warn", "It uses window.open, top/parent access, eval or new Function, which the secure frame blocks.");
  if (/<form\b/i.test(html)) add("warn", "It contains a <form>. Forms cannot submit inside the lesson frame.");
  if (!/<meta[^>]+name=["']viewport/i.test(html)) add("warn", 'Missing <meta name="viewport" ...>. It will look tiny on phones.');
  if (!/prefers-color-scheme/i.test(html)) add("info", "No dark mode styles found.");
  for (const s of slides) if (s.words > maxWords) add("warn", "Slide " + s.n + ' ("' + s.title.slice(0, 40) + '") has ' + s.words + " words. Aim for " + maxWords + " or fewer, or put notes in tap-to-open boxes.");
  const ip = slides.length ? Math.round((100 * slides.filter((s) => s.interactive).length) / slides.length) : 0;
  if (slides.length && ip < 40) add("warn", "Only " + ip + "% of slides have something to tap or answer. Aim for at least 40%.");
  const reports = /aimers\.answer\s*\(|aimers:answer/.test(html);
  add("info", reports ? "Tracking: the lesson reports answers to the tracker." : "Tracking: the lesson does not report answers yet. Slide progress is still tracked.");
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  return { ok: !issues.some((i) => i.level == "error"), issues, slides, stats: { bytes, slides: slides.length, words: slides.reduce((t, s) => t + s.words, 0), interactivePct: ip, reportsAnswers: reports, title: title ? strip(title) : "" } };
}

// Small script added when a student opens a lesson (it is never stored in the file).
// It tells the shell which slide is showing and gives lessons window.aimers.answer(correct, concept).
export const BRIDGE = `(function(){var cur=0,tot=0;function send(m){try{parent.postMessage(m,'*')}catch(e){}}
window.aimers={answer:function(ok,concept){send({type:'aimers:answer',correct:!!ok,concept:String(concept||''),slide:cur||1})},done:function(){send({type:'aimers:done',slide:cur||1})}};
function vis(el){var s=getComputedStyle(el);return s.display!=='none'&&s.visibility!=='hidden'&&!el.hidden}
function where(){var L=[].slice.call(document.querySelectorAll('section'));if(!L.length)return 0;var best=-1,bo=-1,h=innerHeight;
for(var k=0;k<L.length;k++){if(!vis(L[k]))continue;var r=L[k].getBoundingClientRect(),ov=Math.min(r.bottom,h)-Math.max(r.top,0);if(ov>bo){bo=ov;best=k}}
tot=L.length;return best+1}
function tick(){var w=where();if(w&&(w!==cur)){cur=w;send({type:'aimers:slide',slide:cur,total:tot})}}
addEventListener('message',function(e){var d=e.data;if(e.source!==parent||!d||d.type!=='aimers:goto')return;var want=+d.slide,n=0;
(function step(){var w=where();if(!want||w===want||n++>80)return;var key=w<want?'ArrowRight':'ArrowLeft';document.dispatchEvent(new KeyboardEvent('keydown',{key:key,code:key,bubbles:true}));setTimeout(step,70)})()});
setInterval(tick,400);addEventListener('load',tick);})();`;
export function injectBridge(html) {
  const tag = "<script>" + BRIDGE + "<\/script>";
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + tag) : tag + html;
}
// Attributes for the frame that runs a lesson: scripts allowed, nothing else, no network.
export const FRAME = { sandbox: "allow-scripts", csp: "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:; media-src data:" };

// ---------- prompts ----------
export function outlinePrompt(o) {
  return "You are a master Class 10 CBSE teacher. Split the chapter below into 6 to 10 lesson parts in learning order. Each part is one 45-minute class (10 to 14 slides). Give each part a code like " + (o.code || "SC01") + "-A, a title, 2 to 4 short concept names, and what it covers.\n" +
    "Chapter: " + o.chapter + ". Subject: " + o.subject + ".\nReply with ONE JSON code block only: {\"parts\":[{\"code\":\"" + (o.code || "SC01") + "-A\",\"title\":\"\",\"concepts\":[\"\"],\"covers\":\"which NCERT headings or paragraphs\"}]}\n\nSOURCE TEXT:\n" + (o.source || "[none given]");
}
export function lessonPrompt(o) {
  const outline = (o.outline || []).map((p) => p.code + " " + p.title).join(" | ");
  return "You are a master Class 10 CBSE teacher and front-end developer. Build ONE interactive lesson part for the Aimers study site as a single self-contained HTML file. Use the attached sample lesson (Chemical Reactions and Equations, Part 1A) as the reference for quality, tone, layout and kinds of interactions.\n\n" +
    "LESSON: " + o.code + " " + o.title + ". Subject: " + o.subject + ". Chapter: " + o.chapter + ".\nConcepts for this part (use these exact names): " + (o.concepts || []).join("; ") + ".\nThis part covers: " + (o.covers || "") + ".\n" + (outline ? "Chapter outline (context only, do not teach other parts): " + outline + ".\n" : "") +
    "\nTEACHING RULES\n1. Assume the student knows NOTHING. Explain every new word in one simple sentence before using it.\n2. Open with a real-life hook and a predict-first question. Never open with a definition.\n3. One idea per slide. Keep slide text to 80 words or fewer; put long notes inside tap-to-open boxes.\n4. Show an example before the rule. Make students DO things: sort, predict, simulate, balance, drag or tap. At least half the slides need an interaction.\n5. Include one misconception trap with a tempting wrong answer and the fix.\n6. Include the NCERT in-text questions for this part (tap to reveal answers) and finish with a 4-question exit ticket that shows a score and whether the objective was met.\n7. Use ONLY the source text for facts. Check every formula, equation and number.\n\n" +
    "TECHNICAL CONTRACT (the file is rejected if it breaks these)\n- One .html file with all CSS and JS inline. The only outside resource allowed is Google Fonts, with a fallback font stack. Images must be inline SVG or data: URIs.\n- Every slide is <section class=\"slide\">. The first has class \"slide on\". CSS: .slide{display:none} .slide.on{display:flex}. Provide Back and Next buttons, arrow-key navigation, a progress bar and a slide counter.\n- No localStorage, sessionStorage, cookies, fetch, XMLHttpRequest, popups, forms, eval or external scripts.\n- Works on a 360px phone, has <meta name=\"viewport\">, supports dark mode with prefers-color-scheme, body text at least 17px, visible keyboard focus.\n" +
    "- Every time the student answers something (question, sort item, simulator check, exit ticket), call: window.aimers && aimers.answer(isCorrect, \"Exact concept name\"). When the exit ticket is finished, call: window.aimers && aimers.done().\n\n" +
    "OUTPUT: the complete HTML file in ONE code block, nothing else.\n\nSOURCE TEXT:\n" + (o.source || "[none given]");
}
