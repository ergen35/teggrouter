# litellm-proxy

Not a package — no `package.json`, no `bun install`. This is what gets built into the LiteLLM
container: `Dockerfile`, `config.yaml`, and the two Python hooks (§8.1, §8.1bis). The only
non-TypeScript code on the platform.

## What's already settled (verified against the pinned image, not assumed)

Read directly out of `ghcr.io/berriai/litellm:v1.102.0`'s own source and confirmed against a
running container — these are no longer open questions:

- **Q3 — key format.** `POST /key/generate` accepts a caller-supplied `key` and returns it
  verbatim; a `sk-tgr_…` key round-tripped with no flag needed. `server/litellm/index.ts`
  (Phase 3/5) should mint the secret itself, not just the alias.
- **The three call types this proxy actually dispatches.** Read from the route handlers, not
  guessed: `/v1/chat/completions` → `acompletion`, `/v1/responses` → `aresponses`,
  `/v1/messages` → `anthropic_messages`. `custom_callbacks.py`'s `ALLOWED_CALL_TYPES`
  allowlists these plus their less common spellings (`completion`, `aanthropic_messages`)
  defensively.
- **The exception path for a rejected request.** `async_pre_call_hook` must *raise* a
  `fastapi.HTTPException`, never return a string — confirmed by reading
  `ProxyLogging.process_pre_call_hook_response` and `handle_exception_on_proxy`. Verified live
  too: a zero-balance key gets a clean `402` with the actionable message, a schema-less
  database gets `503`, an unknown key gets LiteLLM's own `401`, a non-surface route
  (`/v1/embeddings`) gets our `404`.
- **`original_response` is never touched by `redact_messages.py`.** Grepped the file — no
  reference to that key at all. `turn_off_message_logging` does not protect it. Nothing
  derived from it leaves this process except through `_maybe_dump` (measurement mode only).
- Balance hook, sale-grid read, and the full 403 → 402 → pass-through chain all run correctly
  against the pinned image with a real Postgres — exercised with `curl` while writing this
  file, not just read.
- **Q1 — surfaces × families, resolved against the real upstream.** The catalogue only serves
  two families (`claude`, `gpt` — `qwen`/`deepseek`/`glm` don't exist there; the seed and
  `config.yaml` were corrected to the real model codes, found via `GET
  {PROVIDER_API_BASE}/models`, a real list-models endpoint distinct from LiteLLM's own
  `/v1/models`). Both families route correctly on all three surfaces under the
  `openai/<slug>` hypothesis — six family × surface combinations tested, every one reached
  the real upstream and got a structured error back (`402` balance, `503`
  `temporarily_unavailable`), never a LiteLLM-side routing error. No `config.yaml` correction
  needed.
- **A new finding, not in the original protocol**: the upstream's raw error body passes
  through LiteLLM to whoever called the proxy, unfiltered. Not a problem while the only
  caller is this measurement session, but a real user hitting an upstream-side failure our
  own balance hook didn't catch (our ledger says "fine", the provider's own account is
  empty) would see the provider's exact wording. `async_post_call_failure_hook` in
  `custom_callbacks.py` should rewrite these to a generic message before go-live — not done
  yet, tracked in the spec.
- **Q2 — resolved, once the account was funded and a request could actually complete.**
  `original_response`'s *shape* tracks which upstream API LiteLLM actually called, not which
  client-facing surface received the request: under the `openai/<slug>` routing this proxy
  uses, `/v1/responses` **and** `/v1/messages` both reach the upstream's Responses API and get
  back the same Responses-shaped body (a `status` key), where `tool_usage` (incl.
  `web_search.num_requests`) lives at the **top level, a sibling of `usage`, never inside it**
  — confirmed live by watching `web_search.num_requests` go from `0` to `1` on a real search.
  `/v1/chat/completions` gets a Chat-Completions-shaped body (a `choices` key) that
  structurally has no `tool_usage` field at all — and the provider refuses a `web_search` tool
  there outright (400), so that gap can't actually bite for that tool. On a **streaming**
  call, `original_response` is unusable regardless of surface — measured as an un-awaited
  coroutine (`/v1/chat/completions`) or `None` (`/v1/responses`, even mid-tool-call, despite
  the wire's own final SSE event carrying `tool_usage`). `combined_usage_object`, the fallback
  this file used to reach for on a stream, was deleted after confirming live that this image
  never populates it — an untested fallback removed per this file's own rule, not left in as
  a guess. None of this breaks billing: `standard_logging_object.total_tokens` is correct on
  a stream regardless, and that is what pricing keys on.
- **Q4 — resolved.** `status_fields.llm_api_status` is **always `"success"`** on this image
  for any call that reached the upstream — confirmed by forcing a real truncation on all
  three surfaces and reading `"success"` back every time. `_map_status` now reads
  `original_response` by shape instead: `status == "incomplete"` (Responses-shaped),
  `choices[0].finish_reason == "length"` (Chat Completions-shaped), `stop_reason ==
  "max_tokens"` (native Anthropic-shaped, not yet exercised live). **One gap remains, found
  and not fixed**: a *streamed* `/v1/chat/completions` truncation has no reliable signal at
  all — `original_response` is unusable, and even
  `standard_logging_object["response"]["choices"][0]["finish_reason"]` reads back `"stop"`
  when the wire itself said `"length"` (the redaction pass that scrubs `response` for
  `turn_off_message_logging` clobbers it along the way). This doesn't change what's billed
  (`incomplete` costs the same as `success`), only whether it's traced as one.
- **Q5 — resolved.** A real `web_search` call on `/v1/responses` returned real results with
  citations, and `tool_usage.web_search.num_requests` went from `0` to `1`. It is **not**
  billed as a separate line item: the search's own cost already shows up in
  `usage.total_tokens` (8,432 input tokens on that call vs. 62 on a plain tool call), so the
  existing token-tier grid already covers it. `num_requests` is available for audit/telemetry
  if a flat per-search surcharge is ever added later, but nothing requires it today.
- **A second finding while reading `LiteLLM_SpendLogs` directly**: its `request_id` column is
  the *upstream's* response id (`chatcmpl-…`, or an opaque base64 blob for a Responses-shaped
  call) — **not** `litellm_call_id`. The only place `litellm_call_id` survives on that table
  is `metadata->>'litellm_call_id'` (jsonb), confirmed identical to what this callback
  receives, across five consecutive real requests. `reconcile-spend-logs` (Phase 3) must diff
  on that JSON path, not on the `request_id` column.
- **A third finding**: `/key/generate` must be called with `user_id` set explicitly, or
  `standard_logging_object.metadata.user_api_key_user_id` stays `null` on every request made
  with that key — even though our own `litellm_keys.user_id` is correct. `key_alias` alone
  (what this file's own examples used) is not enough.

What's still open: the 10,000-token boundary reading (no request was built exactly on that
line this session), and the one streaming-truncation gap above. Everything else the original
protocol asked for a real completion to answer now has one.

## Local stack

```bash
cp .env.litellm.example .env.litellm   # fill in LITELLM_MASTER_KEY / INGESTION_USAGE_TOKEN
                                        # with `openssl rand -hex 32`; leave PROVIDER_* for now
docker compose -f docker-compose.dev.yml up -d
curl http://127.0.0.1:4000/health/liveliness
```

See `docs/local-dev.md` for the full stack (Postgres, migrations, the web app, the ingestion
service once it exists).

## Measurement protocol — run once the owner supplies the provider key

**Nothing here is committed.** `PROVIDER_API_BASE` and `PROVIDER_API_KEY` go only into
`.env.litellm` (gitignored) and are never pasted into a commit, an issue, or this document —
§8.1ter is explicit that the provider's identity is confidential. What gets written back into
`specs/teggrouter-plan.md` is the **answer** (a boundary, a status string, a field name),
never the request that produced it.

1. **Fill in the real values** in `.env.litellm` and restart: `docker compose -f
   docker-compose.dev.yml up -d --force-recreate litellm`.
2. **Turn on measurement mode**: uncomment `MEASURE_DUMP_DIR=/measure` in `.env.litellm` and
   restart again. The container prints a loud warning on boot while this is set (see
   `custom_callbacks.py`) — confirm it's there before sending a real request. Every request's
   raw provider payload lands in `litellm-proxy/measure/*.json`, gitignored, and **must be
   deleted before this session ends** (step 6 below).
3. **Q1 — surfaces × families.** For each of the 7 models in `config.yaml`, call all three
   surfaces (`/v1/chat/completions`, `/v1/responses`, `/v1/messages`), streaming and
   non-streaming, with a canary prompt (`MEASURE-<surface>-<model>`) so a leak is
   grep-able. Record the status matrix. A family that 400s on `/v1/responses` under the
   `openai/<slug>` hypothesis: add `use_chat_completions_api: true` to that model's
   `litellm_params` in `config.yaml` and retry. A family actually served natively
   (Anthropic-shaped): change its `model:` prefix to `anthropic/<slug>` instead. Either fix is
   per-model — this file's shape doesn't change.
4. **Q2 — what reaches the callback.** Send at least one request that invokes a tool (however
   the provider expects tool use to be requested) through each surface, then read the
   matching dump in `measure/`:
   - Is `original_response` a JSON string or a dict? Does it have `usage`? Is there a
     `tool_usage` key at the top level, inside `usage`, or nowhere?
   - Does `complete_streaming_response` (the streaming case) carry the same information, or
     does it disappear?
   - Does `usage.total_tokens` equal `input + output`, or does it diverge (§8.1bis's
     divergence signal)?
   - Does `standard_logging_object` carry `model_group`, both
     `metadata.user_api_key_user_id` / `.user_api_key_alias`, and `completionStartTime` on a
     streamed response?

   Whatever a surface's dump does *not* reliably carry, delete that fallback from
   `_extract_raw_usage` in the same pass — an untested fallback is a billing bug waiting for a
   version bump.
5. **Q4 — `incomplete`.** Force it: `max_output_tokens: 16` on `/v1/responses`, `max_tokens:
   16` on `/v1/chat/completions` and `/v1/messages`. Read the dump for whichever field the
   provider actually sets (`status`/`incomplete_details`, `finish_reason == "length"`,
   `stop_reason == "max_tokens"`, or something else) and correct `_map_status` in
   `custom_callbacks.py` to match — its current `status_fields.llm_api_status == "incomplete"`
   check is a placeholder pending this measurement.
6. **Q5 — web search.** Request `tools: [{"type": "web_search"}]` (or the provider's
   equivalent) and check the dump for where a request count lands, or confirm it isn't
   offered at all.
7. **Balance hook, end to end** (no dumps needed for this part — already verified once
   locally, repeat only if `custom_callbacks.py` changed): a 1-cauris balance → `402`; a
   120,000-token prompt against a 10-cauris balance → `402` (proves the tier, not just the
   sign, gates the request); `APP_DATABASE_URL` pointed at a closed port → `503` inside
   ~300 ms; `/v1/embeddings` → `404`; the master key on `/v1/chat/completions` → `403`.
8. **Zero journalisation, proven not assumed.**
   `select messages, response from "LiteLLM_SpendLogs"` — empty or `redacted-by-litellm`.
   `docker compose -f docker-compose.dev.yml logs litellm | grep -c 'MEASURE-'` → `0`. The
   canary must exist only inside `measure/`, never in the container's stdout.
9. **Close the session.** Write the *answers* (not the request bodies) into `specs/
   teggrouter-plan.md` §8.1 (Q1, Q3 — already answered above, still worth a one-line spec
   update) and §8.1bis (Q2, Q4, Q5). Then:
   ```bash
   rm -rf litellm-proxy/measure/*
   git status  # confirm nothing under measure/ is staged
   ```
   and remove `MEASURE_DUMP_DIR` from `.env.litellm` before the container runs again.

## Files

| File | Role |
|---|---|
| `Dockerfile` | Pinned base image + digest, `asyncpg` installed via a pinned `uv` |
| `config.yaml` | Model catalogue, the two hooks wired in, logging/DB posture (§8.1, §8.7) |
| `custom_callbacks.py` | Balance check (`async_pre_call_hook`) + usage report (`async_log_success_event`/`async_log_failure_event`) |
| `tiers.py` | Python mirror of `packages/shared/src/pricing.ts`'s `tierFor`, kept in sync by... |
| `test_tiers.py` | ...loading the same `packages/shared/src/tier-fixtures.json` as `pricing.spec.ts` |
