# HANDOFF-REPORT-SITE-antigravity.md

## Checkpoint: 2026-12-22 — Phase C Student Experience & UI (Antigravity lane)

**Branch:** `antigravity/phase-c-student-ui` (isolated worktree `C:\Users\Satyam\aimers-antigravity`, branched from `origin/main` `d61b634`)  
**Scope:** Strictly Antigravity lane from `agent-relay/HANDOFF-SITE-MASTER.md` §8 & §9. Zero edits made to `main`, `codex/*`, `SITE-CONTRACT.md`, Supabase production, or Relay Provider internals.

### What works (with evidence)

1. **Design System & Self-Hosted Assets (`site/tokens.css`, `site/styles.css`, `site/ASSETS.md`)**
   - Light low-glare default + Dark mode toggle (`data-theme="dark"`), WCAG 2.1 AA+ palette, `>= 44px` tap targets, reduced-motion support (`prefers-reduced-motion: reduce` + manual `Motion` toggle).
   - **Zero external CDNs, Google Fonts, ads, or trackers:** system font stack covering English and Odia (`Nirmala UI` / `Kalinga` / `Noto Sans Oriya`).
   - Initial app shell size (`tokens.css`, `styles.css`, `index.html`, `app.js`, `audio.js`, `offline.js`, `api-client.js`): **60.3 KB** (well inside the ~300 KB budget).

2. **Schema-Valid Fixtures (`site/fixtures/`)**
   - `catalog.json`: 4 subjects (Mathematics, Science, Social Science, English), English + Odia (`needsHumanReview: true`).
   - `chapters/MATH-10-CH04.json`: 4 ordered prerequisite nodes (`N01`–`N04`), all 5E phases, 2+ hints, misconception-linked wrong options + worked remedial examples + follow-up checks, Odia preview overlays cleanly flagged `needsHumanOdiaReview: true`, language-independent `verify` / `answer`.
   - Verified with `node agent-relay/aimers-content/validate.cjs`: **0 errors** on `validateChapter` and all 4 `validateNode` checks.
   - `question-bank.json`: pre-built practice bank tagged by difficulty, CBSE type, marks, misconception, thinking level, and provenance (`original, CBSE/BSE style` — zero fabricated PYQs).
   - `tutor-mock.json` & `teacher-data.json`: grounded mock replies + PII/off-topic refusal + named demo students + Review Inbox (English ready, Odia blocked pending human review).

3. **Audio, Offline Cache & Fixture API Client (`site/audio.js`, `site/offline.js`, `site/sw.js`, `site/api-client.js`)**
   - Procedural Web Audio SFX (`tap`, `hint`, `tryAgain`, `correct`, `levelUp`, `nodeComplete`) and calm pentatonic background music — **OFF by default**, separate volume controls, persisted in `localStorage`, visual caption bar for accessibility.
   - `localStorage` chapter/node cache + event outbox + Service Worker (`site/sw.js`) so opened nodes work offline and queue sync events cleanly.

4. **All Student & Teacher UI Screens (`site/index.html`, `site/app.js`)**
   - Student: Winding prerequisite Path (`#/path`), single-step 5E Node Player (`#/lesson/MATH-10-CH04/N01`–`N04`) with progressive hints, non-shaming misconception remedial + follow-up check, XP/combo/node-complete celebration, Cloud AI Tutor drawer with AI-disclosure notice & PII/off-topic refusal, Adaptive Practice (`#/practice`), Progress & Badges (`#/badges`).
   - Teacher (UI only on fixtures): Named per-student Briefing Dashboard (`#/teacher/dashboard`) with de-identified content-only Relay remedial job builder (`containsStudentNames: false`), Studio chat + `"See it as the student sees it"` live preview (`#/teacher/studio`), Review Inbox (`#/teacher/inbox`) with human Odia review checkbox gate blocking `REV-102` until checked.

5. **Headless Chrome CDP Browser Verification (`site/tests/browser-check.mjs`)**
   - `status: "PASSED"` across desktop (`1280x800`) and small phone (`360x740`).
   - `externalRequestsCount: 0`, `runtimeErrors: 0`.
   - Mobile Odia (`360x740`): `langAttr: "or"`, Odia glyphs rendered, review banner visible, `overflowPx: 0`.
   - Mobile Practice (`360x740`): `overflowPx: 0`, provenance badge visible.
   - Sound & Music verified OFF by default (`aria-pressed="false"`).
   - PII tutor prompt refused cleanly; `REV-102` Odia approve button verified disabled initially.

### Pending / Unverified / Contract Requests for Codex
- **Backend swap pending:** All endpoints in `site/api-client.js` currently read `site/fixtures/`. Once Codex publishes `SITE-CONTRACT.md` (catalog, chapter node fetch, progress event sync, question bank fetch, cloud tutor chat, teacher dashboard/inbox/studio APIs), Antigravity will wire `site/api-client.js` directly to them.
- **Unverified on real low-end Android / slow 3G & offline reconnect:** Browser checks ran on desktop Headless Chrome; real Android phone rendering of Odia fonts and physical network-drop SW testing remain unverified.
- **Security / Compliance reminders for Satyam:**
  - The previously disclosed Cloudflare token starting `cfut_p78p` must be rotated via Cloudflare and re-run with `Setup-RelayAgent.ps1 -Only cloudflare -FromClipboard` (not repeated here).
  - Confirm India DPDP Act 2023 parental consent handling and NCERT/BSE source copyright terms before student launch.
  - Note: earlier local uncommitted edits remain untouched on `main` in `C:\Users\Satyam\aimers` (`M index.html`, `?? css/`, `?? js/`); Antigravity did not modify or delete them.
- **Existing `site/index.html` vs `Epistoler/aimers` root `index.html`:** Phase C lives cleanly under `site/` on `antigravity/phase-c-student-ui` so the existing live site on `main` is unaffected until PR review and merge.


---

## Checkpoint: 2026-12-22 (v2) — Shared Cross-Subject Student Experience & Adaptive Help

**Branch:** `antigravity/phase-c-student-ui` (`Epistoler/aimers`, isolated worktree `C:\Users\Satyam\aimers-antigravity`)  
**Updated commits:** `9ab3138`, `fd1d5fa`, plus polish/test/report commits below.

### Implemented & Verified (v2)
1. **Shared Study → Subject → Chapter → Node → Full-Screen Player Flow** (`site/index.html`, `site/app.js`, `site/styles.css`, `site/tokens.css`):
   - Styled after AIMERS's chemistry lesson identity (`--bg:#0a0d12`, `--ink:#ece7dc`, `--amber:#f2b35c`, `--teal:#6fd0c0`, `--coral:#ef7d6b`, `--good:#8fd49b`, glowing 3px `#progress` bar, ambient `<canvas id="ambient">` respecting `prefers-reduced-motion`).
   - All 4 subjects (`Mathematics`, `Science`, `Social Science`, `English`) load through `supabase.rpc("aimers_visual_catalog")` (with clearly-labelled fixture fallback `site/fixtures/catalog-v2.json`).
   - Unpublished chapters (`Introduction to Trigonometry`, `Acids, Bases and Salts`) display an honest availability notice plus a link to the existing HTML reader (`../index.html#/learn`).
   - Core shell bundle size: **94.2 KB** (`< 300 KB` budget), **0** external CDN/font/image/audio requests.

2. **Cross-Subject Component Registry (`site/components.js`)** — all sharing `mount(container, visual, ctx) -> { check(), getInput(), setInput() }`:
   - **Mathematics (`MATH-10-CH04-v2.json`):** SymPy-verified pure student learner projection (`0` answer/provenance keys) with winding path and interactive `quadratic-graph` parabola manipulation (`MATH-10-CH04-classify`: move `c` until `D = 0`, touching the x-axis exactly once).
   - **Science (`SCI-10-CH01-v1.json`):** `experiment-predict` magnesium ribbon mass-balance prediction (`24g Mg + 16g O₂ -> 40g MgO`).
   - **Social Science (`SST-10-H02-v1.json`):** `timeline-sequence` schematic India map pins (Champaran, All-India Nagpur/Calcutta, Gujarat coast) + chronological ordering.
   - **English (`ENG-10-CH01-v1.json`):** `sentence-order` clause ordering with live sentence preview.
   - **Shared:** `step-reveal`, `order-steps`, `practice-item` (formative only; official scoring uses server grading once linked).

3. **Shared Adaptive Help (`site/activity-help.mjs`)**:
   - Sliders, tile reorders, choices, and waiting **never** count as misses.
   - Only intentional **Check** taps emit `{ type: "check", outcome: "met" | "retry" | "invalid" }`.
   - After `support.afterMisses` (default `2`) misses, an optional smaller visual support modal opens (`offer-activity`). Returning (`{ type: "return" }`) **preserves the student's exact original input** and does **not** mark the main task complete or advance.

4. **Authenticated RPC Client, Scoped Outbox & Service Worker (`site/supabase-client.js`, `site/offline.js`, `site/sw.js`)**:
   - All caches, pinned versions, saved inputs, help states, and event outboxes are strictly scoped to `aimers_v2:<userId>:*`.
   - Each event gets one UUID (`crypto.randomUUID()`) and stays queued until the server returns `{ eventId, accepted: true }`.
   - In-progress chapter sessions pin their version and resume at the first unfinished step in slide order after reload.
   - `site/sw.js` (v2) **excludes `teacher-data.json`** and never intercepts Supabase/auth/teacher paths.

5. **Audio Defaults (`site/audio.js`)**:
   - Sound effects & ambient music default **ON after the first user tap/gesture**.
   - Ambient music smoothly **fades OUT during active lessons and practice** while SFX remain available.
   - Manual toggles, separate volumes, visual captions, and `prefers-reduced-motion` are supported.

### Verification Results — Fixture / Headless Chrome CDP (`site/tests/browser-check-v2.mjs`)
- **ALL 15 CHECKS PASSED** on Headless Chrome (`360×740` phone + `1280×800` desktop):
  - `sw.js` excludes `teacher-data.json` & core bundle `94.2 KB (< 300 KB)`.
  - Desktop & phone Study views, 4-subject tabs, unpublished chapter notice, audio unlock.
  - Music fades out during active lessons while SFX remain available.
  - Maths `MATH-10-CH04-classify`: slider move != miss, 2 misses trigger support modal, closing support preserves `c = 5` & keeps step incomplete, solving at `c = 4` (`D = 0`) completes step, reload resumes at slide index `2` (`explain`).
  - Science `experiment-predict`: 2 misses + support detour preserves `"Less than the ribbon"`, solving with `"More than the ribbon"` completes step.
  - Social Science `timeline-sequence`: schematic map pins + reordering to `["champaran", "ncm", "dandi"]` completes step.
  - English `sentence-order`: live sentence preview + reordering to `["t1", "t2", "t3", "t4"]` completes step.
  - Per-account isolation (`userA = 20` events, `userB = 0` events).
  - UUID ack-only removal (acked UUID removed, unacked UUID retained verbatim).
  - Tutor modal submit/fallback verified.
  - `0` external requests, `0` uncaught runtime errors.

### Explicitly Unverified / Pending Live Checks
- **Real signed-in Supabase account checks:** Automated tests above ran in **Local Fixture Preview** mode (`window.__AIMERS_SWITCH_ACCOUNT`), NOT against a real signed-in student or teacher Supabase JWT session. Live verification of `aimers_visual_catalog()`, `aimers_visual_lesson()`, `aimers_visual_record_event()`, and server-verified `role === "teacher"` gating still requires a real test account session.
- **Live cloud AI tutor:** Tested only with local fixture fallback; live Edge Function `api` tutor response remains unverified from this lane.
- **Physical low-end Android / slow 3G & real network drop:** Tested in desktop Headless Chrome only.
- **Teacher review of cross-subject fixtures:** `SCI-10-CH01-v1.json`, `SST-10-H02-v1.json`, and `ENG-10-CH01-v1.json` are original UI fixtures awaiting teacher review before real student publication.
