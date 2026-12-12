# Chapter creation

Open **Lessons → Subject → Chapter** in teacher mode. Pick Auto or one approved
Crew Control alias, choose the linked textbook or paste the source, optionally add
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

## Shared Crew Control gateway

The chapter worker talks to the same native LiteLLM deployment Crew Control uses,
via `GET /v1/models` and `POST /v1/chat/completions`. Crew Control and AIMERS must
point at one shared HTTPS deployment for shared quotas. The default Crew Control
desktop proxy is reachable only on its host. When using a hosted instance, set
`CC_GATEWAY_EXTERNAL=1` and the external gateway settings in Crew Control.
Give AIMERS its own model-scoped virtual key on the same deployment. Provider
keys (including a teacher-only Gemini connection) stay in LiteLLM. Keep teacher
authoring aliases out of student-access keys. Configure provider/project ceilings,
free allowances and any allowed fallback centrally in LiteLLM. Approve only
explicit free authoring aliases unless the owner chooses to permit paid use.
Reuse aliases/pools and provider accounts deliberately so both apps draw from
the same quotas.

Set these in the Supabase Edge Function secrets configuration:

- `AIMERS_CREW_LITELLM_URL` — authenticated HTTPS base ending in `/v1`.
- `AIMERS_CREW_LITELLM_KEY` — AIMERS' scoped virtual key.
- `AIMERS_CREW_LITELLM_MODELS` — JSON mapping exact alias to its verified level
  (1–4), context window and maximum output, both in tokens. For example,
  `{"authoring-small":{"level":3,"context":32768,"output":4096},"authoring-strong":{"level":4,"context":65536,"output":8192}}`.
  Aliases must also be advertised to the key by `/models`. Use fully
  configured aliases whose models and data policies are approved for teacher content.

Auto selects the smallest tier capable of the residual task, after accounting
for source context and enough output capacity. It tries up to three eligible
aliases on gateway or structured-output failure. A pinned alias remains pinned
and must meet the same minimum requirements. LiteLLM owns actual provider
availability, shared quota enforcement and usage logs. The chapter runs show the
latest successful alias and difficulty level.

Deploy `edge/index.ts` with `chapter-run.js`, `crew-proxy.js`, `lesson.ts`,
`ai-gateway/gateway.js` renamed to `gateway.js`, and
`lesson-engine/{subject-tools,engine,catalog,chat-contract}.js`. Keep JWT
verification enabled. Apply `chapter-creation.sql`, then configure the private
scheduler row with the function URL and the project's legacy public anon JWT.
The DB generates and retains its own worker credential. The gateway secrets are
independent of the cron credential. Existing tutor and per-lesson authoring
continue to use the AIMERS gateway.
