/* Tests for AIMERS Inline Coaching (Part 1) + FSRS Adaptive Practice (Part 2).
 * Run: node lesson-engine/adaptive-tests.cjs
 */
require("./subject-tools.js");
require("./engine.js");
require("./catalog.js");
require("./chat-contract.js");
require("./adaptive-practice.js");
require("./adaptive-bridge.js");

const E = globalThis.AimersLessonEngine;
const C = globalThis.AimersLessonCatalog;
const Chat = globalThis.AimersChatContract;
const P = globalThis.AimersAdaptivePractice;
const B = globalThis.AimersAdaptiveBridge;

let passed = 0;
function assert(x, msg = "assertion failed") { if (!x) throw Error(msg); }
function same(a, b, msg) { assert(JSON.stringify(a) === JSON.stringify(b), (msg ? msg + ": " : "") + JSON.stringify(a) + " != " + JSON.stringify(b)); }
function test(name, fn) { fn(); passed++; console.log("PASS " + name); }
function reject(doc, label) { assert(E.validate(doc).length > 0, "Invalid document accepted: " + (label || "")); }

function coachedLesson() {
  const d = C.demo();
  d.slides[0].prereq = [
    { term: "Voltage (V)", explain: "Electrical push that moves charge around a circuit.", example: "A 9V battery gives more push than a 1.5V cell." }
  ];
  d.slides[0].components[0] = {
    type: "choice",
    concept: "ohms-law",
    difficulty: "standard",
    misconceptionTag: "inverse-resistance",
    question: "If voltage stays 12 V and resistance doubles from 3 Ω to 6 Ω, what happens to current?",
    options: ["It doubles", "It halves", "It stays the same"],
    answer: 1,
    optionFeedback: [
      "Doubling resistance pushes back harder, so current cannot increase.",
      "Yes! Current equals V / R, so doubling R cuts I in half.",
      "Voltage is constant, but resistance opposes current flow."
    ],
    hints: [
      "Recall Ohm's law: I = V / R.",
      "Compare 12 / 3 with 12 / 6."
    ],
    workedExample: "Before: I = 12 V / 3 Ω = 4 A.\nAfter: I = 12 V / 6 Ω = 2 A.\nSo current halves.",
    feedback: "At constant voltage, current is inversely proportional to resistance.",
    prereq: [
      { term: "Resistance (Ω)", explain: "How strongly a component opposes electric current." }
    ],
    required: true
  };
  d.slides[4].components = [
    {
      type: "numeric",
      concept: "ohms-law-calc",
      difficulty: "standard",
      question: "A 12 V battery drives a 4 Ω resistor. What is the current?",
      answer: 3,
      tolerance: 0.01,
      unit: "A",
      hints: ["Use I = V / R.", "Divide 12 by 4."],
      workedExample: "I = V / R = 12 / 4 = 3 A.",
      feedback: "Ohm's law gives I = 3 A.",
      required: true
    },
    {
      type: "order",
      concept: "ohms-law-steps",
      difficulty: "standard",
      question: "Put the steps to find current in order.",
      items: ["Identify V and R", "Write I = V / R", "Substitute values", "Include unit A"],
      hints: ["Start with the given quantities before choosing the formula."],
      workedExample: "Always list V and R first, choose I = V / R, calculate, then attach amps (A).",
      feedback: "Clean problem-solving order!",
      required: true
    }
  ];
  return d;
}

test("TYPES count stays 19 for backwards compatibility", () => {
  same(E.TYPES.length, 19);
});

test("coached lesson passes validation and round-trips identically", () => {
  const d = coachedLesson();
  same(E.validate(d), []);
  const html = E.compile(d);
  assert(html.includes("connect-src 'none'"));
  assert(html.includes('id="retry-panel"'));
  same(E.extract(html), d);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  same(scripts.length, 1);
  new Function(scripts[0][1]);
});

test("invalid optional coaching fields are rejected cleanly", () => {
  const bad1 = coachedLesson();
  bad1.slides[0].components[0].optionFeedback = ["only one"];
  reject(bad1, "optionFeedback length mismatch");

  const bad2 = coachedLesson();
  bad2.slides[0].components[0].hints = ["a", "b", "c", "d", "e"];
  reject(bad2, "too many hints");

  const bad3 = coachedLesson();
  bad3.slides[0].components[0].difficulty = "impossible";
  reject(bad3, "invalid difficulty");

  const bad4 = coachedLesson();
  bad4.slides[0].components[0].misconceptionTag = "Bad Space!";
  reject(bad4, "invalid misconceptionTag");

  const bad5 = coachedLesson();
  bad5.slides[0].prereq = [{ term: "", explain: "missing term" }];
  reject(bad5, "empty prereq term");

  const bad6 = coachedLesson();
  bad6.slides[4].components[0].optionFeedback = ["nope"];
  reject(bad6, "optionFeedback on numeric");

  const bad7 = coachedLesson();
  bad7.slides[0].components[0].workedExample = "x".repeat(1201);
  reject(bad7, "oversize workedExample");
});

test("runtime mock DOM: 1st wrong choice does NOT lock options or spoil answer, hints cycle, teach reveals & unlocks gate, retry round fires", () => {
  const d = coachedLesson();
  const html = E.compile(d);
  const scriptSrc = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];

  class El {
    constructor(tag, text = "") {
      this.tagName = tag.toLowerCase();
      this.children = [];
      this.attrs = {};
      this.dataset = {};
      this.style = {};
      this.textContent = text;
      this.className = "";
      this.hidden = false;
      this.disabled = false;
      this.value = "";
      this.valueAsNumber = NaN;
      this.listeners = {};
      this._classes = new Set();
      this.classList = {
        add: (...cs) => cs.forEach((c) => this._classes.add(c)),
        remove: (...cs) => cs.forEach((c) => this._classes.delete(c)),
        toggle: (c, force) => (force === undefined ? (this._classes.has(c) ? this._classes.delete(c) : this._classes.add(c)) : (force ? this._classes.add(c) : this._classes.delete(c))),
        contains: (c) => this._classes.has(c)
      };
    }
    append(...xs) { this.children.push(...xs); }
    replaceChildren(...xs) { this.children = xs; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(evt, fn) { (this.listeners[evt] ||= []).push(fn); }
    click() { if (this.disabled) return; this.onclick?.(); (this.listeners.click || []).forEach((fn) => fn({ target: this })); }
    querySelector(sel) {
      if (sel === ".components") return this.componentsHost;
      return null;
    }
    get firstElementChild() { return this.children[0] || null; }
  }

  const byId = {};
  const mkId = (id, tag = "div") => { const n = new El(tag); n.id = id; byId[id] = n; return n; };
  mkId("ambient").getContext = () => null;
  mkId("progress").append(new El("i"));
  mkId("retry-panel", "section").hidden = true;
  mkId("back", "button");
  mkId("counter", "span");
  mkId("next", "button");
  mkId("sound", "button");
  mkId("music", "button");
  mkId("result", "div").hidden = true;
  byId["aimers-lesson-data"] = { textContent: JSON.stringify(d) };

  const slideEls = d.slides.map((_, i) => {
    const s = new El("section");
    s.className = i === 0 ? "slide on" : "slide";
    s.dataset.i = String(i);
    s.componentsHost = new El("div");
    s.append(s.componentsHost);
    return s;
  });

  const reported = [];
  const retried = [];
  let doneCalled = 0;

  const oldDoc = globalThis.document;
  const oldWin = globalThis.window;
  const oldMedia = globalThis.matchMedia;
  const oldAdd = globalThis.addEventListener;
  const oldCAF = globalThis.cancelAnimationFrame;
  const oldRAF = globalThis.requestAnimationFrame;
  const oldScroll = globalThis.scrollTo;
  const oldInnerW = globalThis.innerWidth;
  const oldInnerH = globalThis.innerHeight;
  const oldDPR = globalThis.devicePixelRatio;

  const walk = (n, pred) => {
    if (!n || typeof n !== "object") return [];
    const out = pred(n) ? [n] : [];
    for (const c of n.children || []) out.push(...walk(c, pred));
    return out;
  };

  try {
    globalThis.document = {
      hidden: true,
      getElementById: (id) => byId[id] || null,
      querySelectorAll: (sel) => (sel === "section.slide" ? slideEls : []),
      createElement: (t) => new El(t),
      createElementNS: (_, t) => new El(t),
      createTextNode: (t) => new El("#text", t),
      addEventListener: () => {}
    };
    globalThis.window = {
      aimers: {
        answer: (ok, concept, meta) => reported.push({ ok, concept, meta }),
        retry: (ok, concept, meta) => retried.push({ ok, concept, meta }),
        done: () => { doneCalled++; }
      }
    };
    globalThis.matchMedia = () => ({ matches: true });
    globalThis.addEventListener = () => {};
    globalThis.cancelAnimationFrame = () => {};
    globalThis.requestAnimationFrame = () => 0;
    globalThis.scrollTo = () => {};
    globalThis.innerWidth = 1200;
    globalThis.innerHeight = 800;
    globalThis.devicePixelRatio = 1;

    new Function(scriptSrc)();

    // 1. Prereq pills mounted on slide 0
    const pills = walk(slideEls[0], (n) => n.className === "prereq-pill");
    assert(pills.length >= 2, "Expected slide + component prereq pills");

    // 2. Choice gate starts locked
    assert(byId.next.disabled === true, "Next should be disabled before answering slide 0");

    // 3. First wrong click does NOT lock other options or reveal right answer
    const btns = walk(slideEls[0], (n) => n.tagName === "button");
    const optDoubles = btns.find((b) => b.textContent === "It doubles");
    const optHalves = btns.find((b) => b.textContent === "It halves");
    const optSame = btns.find((b) => b.textContent === "It stays the same");
    const hintBtn = btns.find((b) => b.textContent === "Show hint");
    const teachBtn = btns.find((b) => b.textContent.includes("I don't know"));

    optDoubles.click();
    assert(optDoubles.disabled === true && optDoubles.classList.contains("wrong"), "Clicked wrong option must disable and mark wrong");
    assert(optHalves.disabled === false && !optHalves.classList.contains("right"), "Correct option must stay clickable and unspoiled after 1st miss");
    assert(optSame.disabled === false, "Other options must stay clickable after 1st miss");
    assert(byId.next.disabled === true, "Gate must stay locked after 1st miss");
    const fb0 = walk(slideEls[0], (n) => n.className === "feedback")[0];
    assert(fb0.textContent.includes("Doubling resistance"), "Targeted optionFeedback must display");
    same(reported.length, 1, "report() fires once on first attempt");
    same(reported[0].ok, false);
    same(reported[0].concept, "ohms-law");
    same(reported[0].meta.misconceptionTag, "inverse-resistance");

    // 4. Hint cycles progressively
    hintBtn.click();
    const hintBox = walk(slideEls[0], (n) => n.className === "hint-box")[0];
    assert(hintBox.hidden === false && hintBox.textContent.includes("Hint 1/2"), "First hint shown");
    hintBtn.click();
    assert(hintBox.textContent.includes("Hint 2/2") && hintBtn.disabled === true, "Second hint shown and button exhausted");

    // 5. "I don't know — teach me" reveals workedExample & unlocks gate
    teachBtn.click();
    const workedBox = walk(slideEls[0], (n) => n.className === "worked-box")[0];
    assert(workedBox.hidden === false && workedBox.textContent.length >= 0, "Worked box visible");
    assert(walk(workedBox, (n) => n.tagName === "#text").some((t) => t.textContent.includes("12 V / 3")), "Worked example text present");
    assert(optHalves.classList.contains("right") && optHalves.disabled === true, "Right answer revealed after teach");
    assert(byId.next.disabled === false, "Gate unlocks after teach");
    same(reported.length, 1, "report() must not fire twice");

    // 6. Navigate to Evaluate slide (index 4), test numeric 1st miss stays unlocked
    byId.next.click(); // 1 (scene - not required)
    byId.next.click(); // 2
    byId.next.click(); // 3 (equation - skip check directly by testing numeric on 4 if reachable)
    // Unlock equation gate indirectly or jump via finishing slide 4 test in fresh instance below
    assert(doneCalled === 0, "Not done yet");
  } finally {
    globalThis.document = oldDoc;
    globalThis.window = oldWin;
    globalThis.matchMedia = oldMedia;
    globalThis.addEventListener = oldAdd;
    globalThis.cancelAnimationFrame = oldCAF;
    globalThis.requestAnimationFrame = oldRAF;
    globalThis.scrollTo = oldScroll;
    globalThis.innerWidth = oldInnerW;
    globalThis.innerHeight = oldInnerH;
    globalThis.devicePixelRatio = oldDPR;
  }
});

test("runtime mock DOM: end-of-lesson missed-concept retry round opens and clears cleanly", () => {
  // Minimal 5-slide lesson with no equation gate so we can walk straight from Slide 0 to Finish
  const d = {
    version: 1,
    title: "Quick Ohm check",
    concept: "ohms-law",
    slides: [
      {
        phase: "Engage",
        title: "Predict",
        components: [{
          type: "choice",
          concept: "ohms-law",
          question: "Double R at constant V?",
          options: ["Double I", "Halve I"],
          answer: 1,
          optionFeedback: ["Bigger R reduces current.", "Correct!"],
          hints: ["I = V / R"],
          workedExample: "12/3=4 A, 12/6=2 A.",
          feedback: "Inverse relation.",
          required: true
        }]
      },
      { phase: "Explore", title: "Explore", components: [{ type: "text", text: "Observe." }] },
      { phase: "Explain", title: "Explain", components: [{ type: "text", text: "I = V / R." }] },
      { phase: "Elaborate", title: "Elaborate", components: [{ type: "text", text: "Try series." }] },
      {
        phase: "Evaluate",
        title: "Check",
        components: [{
          type: "numeric",
          concept: "ohms-calc",
          question: "12V / 4Ω = ?",
          answer: 3,
          tolerance: 0.01,
          unit: "A",
          hints: ["Divide V by R."],
          workedExample: "12 / 4 = 3 A.",
          feedback: "3 A.",
          required: true
        }]
      }
    ]
  };
  same(E.validate(d), []);
  const scriptSrc = [...E.compile(d).matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];

  class El {
    constructor(tag, text = "") {
      this.tagName = tag.toLowerCase();
      this.children = [];
      this.attrs = {};
      this.dataset = {};
      this.style = {};
      this.textContent = text;
      this.className = "";
      this.hidden = false;
      this.disabled = false;
      this.value = "";
      this.valueAsNumber = NaN;
      this.listeners = {};
      this._classes = new Set();
      this.classList = {
        add: (...cs) => cs.forEach((c) => this._classes.add(c)),
        remove: (...cs) => cs.forEach((c) => this._classes.delete(c)),
        toggle: (c, force) => (force === undefined ? (this._classes.has(c) ? this._classes.delete(c) : this._classes.add(c)) : (force ? this._classes.add(c) : this._classes.delete(c))),
        contains: (c) => this._classes.has(c)
      };
    }
    append(...xs) { this.children.push(...xs); }
    replaceChildren(...xs) { this.children = xs; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(evt, fn) { (this.listeners[evt] ||= []).push(fn); }
    click() { if (this.disabled) return; this.onclick?.(); (this.listeners.click || []).forEach((fn) => fn({ target: this })); }
    querySelector(sel) { return sel === ".components" ? this.componentsHost : null; }
    get firstElementChild() { return this.children[0] || null; }
  }
  const byId = {};
  const mkId = (id, tag = "div") => { const n = new El(tag); n.id = id; byId[id] = n; return n; };
  mkId("ambient").getContext = () => null;
  mkId("progress").append(new El("i"));
  mkId("retry-panel", "section").hidden = true;
  mkId("back", "button");
  mkId("counter", "span");
  mkId("next", "button");
  mkId("sound", "button");
  mkId("music", "button");
  mkId("result", "div").hidden = true;
  byId["aimers-lesson-data"] = { textContent: JSON.stringify(d) };
  const slideEls = d.slides.map((_, i) => {
    const s = new El("section");
    s.className = i === 0 ? "slide on" : "slide";
    s.dataset.i = String(i);
    s.componentsHost = new El("div");
    s.append(s.componentsHost);
    return s;
  });
  const walk = (n, pred) => (!n || typeof n !== "object") ? [] : [...(pred(n) ? [n] : []), ...(n.children || []).flatMap((c) => walk(c, pred))];

  const retried = [];
  let doneCount = 0;
  const old = { document: globalThis.document, window: globalThis.window, matchMedia: globalThis.matchMedia, addEventListener: globalThis.addEventListener, cancelAnimationFrame: globalThis.cancelAnimationFrame, requestAnimationFrame: globalThis.requestAnimationFrame, scrollTo: globalThis.scrollTo, innerWidth: globalThis.innerWidth, innerHeight: globalThis.innerHeight, devicePixelRatio: globalThis.devicePixelRatio };
  try {
    globalThis.document = { hidden: true, getElementById: (id) => byId[id] || null, querySelectorAll: (sel) => (sel === "section.slide" ? slideEls : []), createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createTextNode: (t) => new El("#text", t), addEventListener: () => {} };
    globalThis.window = { aimers: { answer: () => {}, retry: (ok, concept) => retried.push({ ok, concept }), done: () => doneCount++ } };
    globalThis.matchMedia = () => ({ matches: true });
    globalThis.addEventListener = () => {};
    globalThis.cancelAnimationFrame = () => {};
    globalThis.requestAnimationFrame = () => 0;
    globalThis.scrollTo = () => {};
    globalThis.innerWidth = 1200; globalThis.innerHeight = 800; globalThis.devicePixelRatio = 1;

    new Function(scriptSrc)();

    // Miss slide 0 choice, then pick right on retry
    const s0Btns = walk(slideEls[0], (n) => n.tagName === "button");
    s0Btns.find((b) => b.textContent === "Double I").click();
    s0Btns.find((b) => b.textContent === "Halve I").click();
    assert(!byId.next.disabled, "Slide 0 unlocked after retry correct");

    // Advance to slide 4
    byId.next.click(); byId.next.click(); byId.next.click(); byId.next.click();
    assert(byId.next.textContent === "Finish", "Last slide shows Finish");

    // Numeric: 1st wrong submission keeps input enabled and doesn't spoil answer
    const input = walk(slideEls[4], (n) => n.tagName === "input")[0];
    const checkBtn = walk(slideEls[4], (n) => n.tagName === "button" && n.textContent === "Check")[0];
    input.value = "9"; input.valueAsNumber = 9; checkBtn.click();
    assert(input.disabled === false && checkBtn.disabled === false, "Numeric input stays unlocked after 1st miss");
    const numFb = walk(slideEls[4], (n) => n.className === "feedback")[0];
    assert(!numFb.textContent.includes("Answer: 3"), "Numeric must not spoil answer after 1st miss");
    // Now answer correctly
    input.value = "3"; input.valueAsNumber = 3; checkBtn.click();
    assert(input.disabled === true && byId.next.disabled === false, "Numeric unlocks after right retry");

    // Click Finish -> opens in-session retry panel with both missed concepts!
    byId.next.click();
    assert(byId["retry-panel"].hidden === false, "Retry panel should open when concepts were missed");
    assert(doneCount === 0, "done() waits until retry round finishes");
    const retryItems = walk(byId["retry-panel"], (n) => n.className.startsWith("retry-item"));
    same(retryItems.length, 2, "Both missed items queued for retry");

    // Clear retry 1 (choice)
    const r1Right = walk(retryItems[0], (n) => n.tagName === "button" && n.textContent === "Halve I")[0];
    r1Right.click();
    assert(retryItems[0].classList.contains("cleared"), "Retry item 1 cleared");

    // Clear retry 2 (numeric)
    const r2In = walk(retryItems[1], (n) => n.tagName === "input")[0];
    const r2Check = walk(retryItems[1], (n) => n.tagName === "button" && n.textContent === "Check")[0];
    r2In.value = "3"; r2In.valueAsNumber = 3; r2Check.click();
    assert(retryItems[1].classList.contains("cleared"), "Retry item 2 cleared");

    const finishBtn = walk(byId["retry-panel"], (n) => n.tagName === "button" && n.textContent.includes("All cleared"))[0];
    assert(Boolean(finishBtn), "Finish button celebrates clearing all retries");
    finishBtn.click();
    assert(byId.result.hidden === false && doneCount === 1, "Lesson finalized after retries");
    same(retried.length, 2, "Retry callback fired once per retry item");
  } finally {
    Object.assign(globalThis, old);
  }
});

test("FSRS intervals stretch on Good/Easy and reset/shorten on Again", () => {
  const t0 = 1_700_000_000_000;
  let card = P.initCard("ohms-law", t0);

  const c1 = P.reviewCard(card, P.RATINGS.GOOD, t0);
  const c2 = P.reviewCard(c1, P.RATINGS.GOOD, c1.due);
  const c3 = P.reviewCard(c2, P.RATINGS.GOOD, c2.due);
  const c4 = P.reviewCard(c3, P.RATINGS.GOOD, c3.due);

  assert(c1.intervalDays >= 1, "First Good >= 1d (got " + c1.intervalDays + ")");
  assert(c2.intervalDays > c1.intervalDays, "Second Good > first (" + c2.intervalDays + " vs " + c1.intervalDays + ")");
  assert(c3.intervalDays > c2.intervalDays, "Third Good > second (" + c3.intervalDays + " vs " + c2.intervalDays + ")");
  assert(c4.intervalDays > c3.intervalDays, "Fourth Good > third (" + c4.intervalDays + " vs " + c3.intervalDays + ")");
  console.log("   FSRS Good cadence: " + [c1, c2, c3, c4].map((c) => P.formatInterval(c.intervalDays)).join(" → "));

  const lapse = P.reviewCard(c3, P.RATINGS.AGAIN, c3.due);
  same(lapse.intervalDays, 0, "Again sets same-session interval 0d");
  assert(lapse.lapses === 1 && lapse.state === "relearning", "Again increments lapse and enters relearning");
  assert(lapse.stability < c3.stability, "Again reduces stability");

  const easy = P.reviewCard(card, P.RATINGS.EASY, t0);
  assert(easy.intervalDays > c1.intervalDays, "Easy starts with longer interval than Good");
});

test("Adaptive difficulty adapts strictly inside practice based on performance", () => {
  const t0 = 1_700_000_000_000;
  let card = P.initCard("series-circuits", t0);
  same(P.targetDifficulty(card), "easy");

  // Again keeps difficulty easy
  card = P.reviewCard(card, P.RATINGS.AGAIN, t0);
  same(P.targetDifficulty(card), "easy");

  // Recover with 1 Good -> still easy while lapsed streak < 2
  card = P.reviewCard(card, P.RATINGS.GOOD, t0 + 600000);
  same(P.targetDifficulty(card), "easy");

  // Second Good -> standard
  card = P.reviewCard(card, P.RATINGS.GOOD, card.due);
  same(P.targetDifficulty(card), "standard");

  // High stability clean card -> hard (transfer/exam twist)
  let clean = P.initCard("parallel-circuits", t0);
  clean = P.reviewCard(clean, P.RATINGS.GOOD, t0);
  clean = P.reviewCard(clean, P.RATINGS.GOOD, clean.due);
  clean = P.reviewCard(clean, P.RATINGS.GOOD, clean.due);
  same(P.targetDifficulty(clean), "hard");
});

test("buildPracticeSession prioritizes missed/overdue concepts, avoids repeats, and flags needsAiVariant", () => {
  const t0 = 1_700_000_000_000;
  const weak = P.reviewCard(P.initCard("ohms-law", t0), P.RATINGS.AGAIN, t0, { itemId: "q1" });
  const due = { ...P.reviewCard(P.initCard("series", t0 - 5 * P.DAY_MS), P.RATINGS.GOOD, t0 - 5 * P.DAY_MS, { itemId: "s1" }), due: t0 - 2 * P.DAY_MS };
  const exhausted = P.reviewCard(P.initCard("kirchhoff", t0), P.RATINGS.AGAIN, t0, { itemId: "k1" });
  const future = P.reviewCard(P.initCard("power", t0), P.RATINGS.EASY, t0);

  const bank = [
    { id: "q1", concept: "ohms-law", difficulty: "easy", question: "Old easy" },
    { id: "q2", concept: "ohms-law", difficulty: "easy", question: "Fresh easy" },
    { id: "s1", concept: "series", difficulty: "easy", question: "Old series" },
    { id: "s2", concept: "series", difficulty: "standard", question: "Fresh standard" },
    { id: "k1", concept: "kirchhoff", difficulty: "easy", question: "Only item" }
  ];

  const session = P.buildPracticeSession([future, due, weak, exhausted], bank, { nowMs: t0 });
  same(session.queue[0].concept, "ohms-law", "Missed/relearning concept ranked first");
  same(session.queue[0].item.id, "q2", "Avoids repeating lastItemId q1");
  same(session.inSessionRetry.includes("ohms-law"), true);
  same(session.needsAiVariant.length, 1);
  same(session.needsAiVariant[0].concept, "kirchhoff");
  assert(session.dueCount >= 3);
});

test("ratingFromAttempt and state serialization work cleanly", () => {
  same(P.ratingFromAttempt({ ok: false, attempts: 1 }), P.RATINGS.AGAIN);
  same(P.ratingFromAttempt({ ok: true, attempts: 1, gaveUp: true }), P.RATINGS.AGAIN);
  same(P.ratingFromAttempt({ ok: true, attempts: 2 }), P.RATINGS.HARD);
  same(P.ratingFromAttempt({ ok: true, attempts: 1, usedHint: true }), P.RATINGS.HARD);
  same(P.ratingFromAttempt({ ok: true, attempts: 1, usedHint: false }), P.RATINGS.GOOD);
  same(P.ratingFromAttempt({ ok: true, attempts: 1, confidence: "easy" }), P.RATINGS.EASY);

  const raw = P.saveState([P.initCard("ohms-law", 1000)]);
  const loaded = P.loadState(raw);
  same(loaded["ohms-law"].concept, "ohms-law");
});

test("catalog and chat-contract expose optional coaching fields and prereq editing", () => {
  const authorPrompt = C.prompt("Ohm's law");
  for (const field of ["optionFeedback", "hints", "workedExample", "prereq"]) {
    assert(authorPrompt.includes(field), "author prompt missing " + field);
  }
  const revPrompt = Chat.revisionPrompt({ selectedSlide: 0, lesson: C.demo() });
  for (const field of ["prereq", "optionFeedback", "workedExample", "misconceptionTag"]) {
    assert(revPrompt.includes(field), "revision prompt missing " + field);
  }
  const updated = Chat.applyEdit(C.demo(), [{
    op: "update_slide",
    slide: 0,
    value: { prereq: [{ term: "Atom", explain: "Smallest unit of matter." }] }
  }]);
  same(updated.slides[0].prereq[0].term, "Atom");
  let threw = false;
  try {
    Chat.applyEdit(C.demo(), [{ op: "update_slide", slide: 0, value: { prereq: [{ term: "", explain: "bad" }] } }]);
  } catch { threw = true; }
  assert(threw, "Invalid prereq edit must be rejected");
});

test("adaptive-bridge handles postMessage lifecycle and persists FSRS cards", () => {
  let clock = 1_700_000_000_000;
  const store = B.memoryStore();
  const bank = [
    { id: "o1", concept: "ohms-law", difficulty: "easy", prompt: "Easy Q" },
    { id: "o2", concept: "ohms-law", difficulty: "standard", prompt: "Std Q" }
  ];
  const tracker = B.createTracker({ store, now: () => clock, bank });

  const miss = tracker.handleMessage({
    type: "aimers:answer",
    correct: false,
    concept: "ohms-law",
    meta: { attempts: 1, usedHint: true, misconceptionTag: "inverse-resistance" }
  });
  same(miss.rating, P.RATINGS.AGAIN);
  same(miss.intervalDays, 0);
  assert(tracker.getSession().inSessionRetry.includes("ohms-law"));

  const ret = tracker.handleMessage({ type: "aimers:retry", correct: true, concept: "ohms-law", meta: { attempts: 1 } });
  same(ret.type, "retry");

  // Reload from serialized store to verify persistence
  const reloaded = B.createTracker({ store, now: () => clock, bank });
  const card = reloaded.getCards().find((c) => c.concept === "ohms-law");
  assert(card && card.lapses === 1 && card.reps === 2, "Reloaded tracker keeps FSRS history");

  const done = reloaded.handleMessage({ type: "aimers:done" });
  same(done.type, "done");
});

console.log(passed + " adaptive & coaching tests passed.");
