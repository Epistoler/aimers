# Chapter creation

Open **Lessons → Subject → Chapter** in teacher mode. Pick Auto or one approved
AIMERS model, choose the linked textbook or paste the source, optionally add
chapter instructions, and select **Create chapter**. A database schedule starts the
run and checkpoints each source section, lesson draft and review. It continues
after the browser closes. In-flight requests finish when you pause. Resume with
the current model selection. Completed lessons appear under **Manage lesson parts**
as unpublished, editable Lesson Engine drafts.

A standalone linked PDF is extracted automatically. Embedded textbook units need
the exact PDF page range. A scanned PDF needs a transcription. The planner uses
the entire extracted chapter, in source order, with quoted anchors for each
node. Automated review can flag issues or request a rewrite and is followed by
teacher review before publication.

## AIMERS Intelligence Centre

The chapter worker uses the AIMERS gateway. Configure a provider connection and
approve the provider pool and model in **Settings → Intelligence Centre**. The
chapter picker lists approved, connected models supporting structured output,
level 3 or 4, and at least 4,096 output tokens. Auto can also use eligible
models with smaller output limits for smaller requests. Actual eligibility is evaluated for
each batch, including its input context size and output requirements.

Auto ranks eligible models by measured quality, capability fit, available
quota, reliability and speed. It reserves quota atomically before inference,
skips exhausted or cooling-down models, and makes at most three eligible
attempts. A pinned model gets at most one attempt per batch pass. The model
and pool retain their free-only settings. Chapter requests run in the teacher
workflow, and student eligibility continues to be controlled independently.
Use **Intelligence Centre** to see usage and routing decisions.

Deploy `edge/index.ts` with `chapter-run.js`, `lesson.ts`,
`ai-gateway/gateway.js` renamed to `gateway.js`, and
`lesson-engine/{subject-tools,engine,catalog,chat-contract,scene3d,scene3d-catalog}.js`.
Before deploying to production (`fqtvmcknrxnnpifmwefp`), download the currently
deployed `curriculum-studio` and `api` functions and merge changes on top so
production-only files (`edge-worker.mjs`, `content-*.mjs`, `checkpoint-ports.mjs`,
`incremental-lesson.mjs`, `teacher-relay.js`, `site-tools.js`, and the live
`gateway.js`) are preserved. Keep JWT verification enabled for
`curriculum-studio` and disabled (`--no-verify-jwt`) for `api` (which verifies
`x-aimers-host-token` itself). Apply `chapter-creation.sql` on new installations,
then configure the private scheduler row with the function URL and the project's
legacy public anon JWT. The database generates the worker credential.
