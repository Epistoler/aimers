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
