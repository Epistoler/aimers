# Curriculum Studio — development only

This branch adds a first vertical slice of the AIMERS interactive curriculum factory.
It is not deployed. Do not merge before running the tests and staging a full chapter.

## What is implemented
- Teacher-only Lessons > Curriculum Studio, source-ready chapter/subject queues, status and draft inspection.
- Extraction from existing linked PDFs, with explicit page boundaries for embedded units; teacher verifies extracted text before saving.
- Source snapshot and hash, checkpointed chapter plans and node generation/review, resumable browser-driven processing.
- Explicit allowlist and atomic daily API-call cap; no fallback to other models.
- 5E JSON contract, deterministic dark lesson renderer (choice, reveal, ordering), inline styles and JS, keyboard navigation, sound toggle, progress and existing answer bridge.
- Reviewed drafts exported into existing lesson parts and concept tables. Existing lessons are not replaced; teacher publishes through existing workflow.

## Before staging
1. Use a test Supabase project with AIMERS's existing schema and auth RPCs. Apply schema.sql after reviewing it.
2. Deploy edge/index.ts and edge/lesson.ts as the new curriculum-studio Edge Function, retaining JWT verification. Run deno check and deno test in the edge directory first.
3. Only configure an AI provider verified to have a free-only billing configuration. Set CURRICULUM_FREE_PROVIDER_IDS to approved ai_providers UUIDs and CURRICULUM_DAILY_CAP to a positive integer (maximum 500). Zero/unset disables generation. The gateway currently supports Gemini and OpenRouter models explicitly ending in :free. Gemini billing must be verified at the provider independently.
4. Run one primary chapter end-to-end: extract and verify pages, queue, plan, generate, review, save drafts, preview on mobile and desktop, test answer tracking and completion, manually publish in staging. Test student denial and quota exhaustion. Then test embedded PDF ranges and retry/duplicate behavior.
5. Add lockfile, CI runtime validation, and test with actual deployed dependencies before release.

## Remaining work
The renderer is a starting subset of the reference HTML, not equivalent to its bespoke labs, animation engine, molecular graphics, ambient music or adaptive simulations. Add reusable visual/interactive components, safe isolated custom component support and automated browser tests. The review is AI-assisted, not an accuracy guarantee. The current chapter planner uses one bounded source payload and verifies source anchors but does not independently prove complete coverage. Long or image-only sources need chunking/OCR/diagram review. Queue processing currently requires the teacher page to stay open; a scheduled durable worker, stronger quota/token accounting, independent reviewer provider, per-node regeneration/versioning and persistent in-node resume are future work. There is no production schema change, provider call, or publication in this branch.
