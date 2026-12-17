import { FRAME } from "./lessonlib.js";

function readerBridge() {
  let current = 0;
  let sections = [];
  let flow = false;
  let lastReport = "";
  const send = data => parent.postMessage(data, "*");
  const clean = value => String(value || "").replace(/\s+/g, " ").trim();
  const isVisible = node => node && !node.hidden && getComputedStyle(node).display !== "none";
  const title = node => clean(node?.querySelector("h1,h2,h3")?.textContent || node?.dataset.title).slice(0, 130);
  window.aimers = {
    answer: (correct, concept) => send({type: "aimers:answer", correct: Boolean(correct), concept: String(concept || ""), slide: current || 1}),
    done: () => send({type: "aimers:done"}),
  };
  function report() {
    const dynamic = document.querySelector("#stage #head");
    const deck = dynamic && window.deck;
    let topic = "";
    let excerpt = "";
    let total = sections.length || 1;
    let index = 1;
    if (dynamic) {
      const count = document.querySelector("#sn")?.textContent.match(/(\d+)\s*\/\s*(\d+)/);
      index = Number(count?.[1]) || (Number(deck?.idx) + 1) || 1;
      total = Number(count?.[2]) || deck?.S?.length || 1;
      topic = clean(dynamic.textContent);
      excerpt = clean([document.querySelector("#kick")?.textContent, topic, document.querySelector("#sub")?.textContent].join(" "));
    } else if (sections.length) {
      const line = innerHeight * .38;
      let distance = Infinity;
      for (const [i, section] of sections.entries()) {
        if (!isVisible(section)) continue;
        const r = section.getBoundingClientRect();
        if (r.bottom <= 0 || r.top >= innerHeight) continue;
        const delta = Math.max(r.top - line, line - r.bottom, 0);
        if (delta < distance) { index = i + 1; distance = delta; }
      }
      const section = sections[index - 1];
      topic = title(section);
      excerpt = Array.from(section.querySelectorAll("h1,h2,h3,p,li,th,td"))
        .filter(isVisible).slice(0, 24).map(node => clean(node.textContent)).join("\n");
    } else {
      topic = title(document.body);
      excerpt = clean(document.querySelector("main, article")?.innerText || "");
    }
    const packet = {type: "aimers:location", index, total, topic: topic.slice(0, 130), excerpt: excerpt.slice(0, 820)};
    current = index;
    const signature = JSON.stringify(packet);
    if (signature !== lastReport) { lastReport = signature; send(packet); }
  }
  function boot() {
    const scenes = [...document.querySelectorAll("main > section.scene")];
    const legacy = [...document.querySelectorAll("main > section.slide, body > section.slide")];
    sections = scenes.length ? scenes : legacy.length ? legacy : [...document.querySelectorAll("main > section, body > section")];
    flow = sections.length > 1 && (scenes.length > 0 || legacy.length > 0);
    if (flow) {
      document.documentElement.classList.add("aimers-reading-document");
      sections.forEach(section => { section.classList.add("aimers-reading-topic"); section.removeAttribute("hidden"); });
    }
    const authored = (document.querySelector("#stage #head") && window.deck?.S) || [];
    const topics = sections.length ? sections.map(title) : Array.from(authored, (item, i) =>
      clean(item.sec || item.k || `Part ${i + 1}`).slice(0, 130));
    send({type: "aimers:outline", topics: topics.slice(0, 160)});
    report();
    addEventListener("scroll", report, {passive: true});
    setInterval(report, 450);
  }
  addEventListener("message", event => {
    const data = event.data;
    if (event.source !== parent || data?.type !== "aimers:goto" || !Number.isInteger(data.index)) return;
    if (flow && sections[data.index - 1]) {
      sections[data.index - 1].scrollIntoView({block: "start"});
      report();
    } else if (document.querySelector("#stage #head") && typeof window.deck?.go === "function") {
      window.deck.go(data.index - 1, true);
    }
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, {once: true});
  else boot();
}

const readerStyles = `
html { color: #172522; background: #f5f6f2; }
html.aimers-reading-document, html.aimers-reading-document body {
  overflow: visible !important; height: auto !important;
}
html.aimers-reading-document body > header,
html.aimers-reading-document body > footer,
html.aimers-reading-document body > nav,
html.aimers-reading-document body > .top,
html.aimers-reading-document body > .bottom,
html.aimers-reading-document body > .nav,
html.aimers-reading-document body > .progress,
html.aimers-reading-document #phasebar { display: none !important; }
html.aimers-reading-document main { max-width: 68rem !important; margin-inline: auto !important; }
html.aimers-reading-document .aimers-reading-topic {
  display: block !important; visibility: visible !important; opacity: 1 !important;
  position: relative !important; transform: none !important;
  min-height: min(58vh, 37rem); padding-block: clamp(2rem, 7vh, 5rem);
  border-bottom: 1px solid color-mix(in srgb, currentColor 24%, transparent);
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after {
  animation-duration: .01ms !important; transition-duration: .01ms !important;
} }`;

export function setReader(frame, html) {
  frame.setAttribute("sandbox", FRAME.sandbox);
  frame.setAttribute("csp", FRAME.csp);
  const setup = `<meta http-equiv="Content-Security-Policy" content="${FRAME.csp}"><style>${readerStyles}</style><script>(${readerBridge.toString()})();<\/script>`;
  frame.srcdoc = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, tag => tag + setup) : setup + html;
}

export function seekReader(frame, index) {
  frame.contentWindow.postMessage({type: "aimers:goto", index}, "*");
}
