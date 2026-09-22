# Local development

Four independent packages, no workspace manager (§2) — `bun install` runs once per package,
in dependency order. Two services run natively under Bun for HMR and `--watch`; the rest
(Postgres, the LiteLLM proxy, Inngest dev) run in Docker, all bound to `127.0.0.1` only.

## Prerequisites

- Bun (matching `apps/web`/`apps/ingestion`'s engines)
- Docker + Docker Compose v2 (`docker compose`, not the standalone `docker-compose`)
- `openssl` for secret generation (any recent OpenSSL works)

## First run

**1. Generate secrets.**

```bash
openssl rand -hex 32   # BETTER_AUTH_SECRET (apps/web/.env)
openssl rand -hex 32   # LITELLM_MASTER_KEY (.env.litellm)
openssl rand -hex 32   # INGESTION_USAGE_TOKEN (.env.litellm, and apps/ingestion/.env once it exists)
```

**2. Root-level secrets.**

```bash
cp .env.litellm.example .env.litellm
```

Fill in `LITELLM_MASTER_KEY` and `INGESTION_USAGE_TOKEN` with the values above. Leave
`PROVIDER_API_BASE`/`PROVIDER_API_KEY` alone unless you are running the measurement protocol
(`litellm-proxy/README.md`) — without them the proxy boots and the balance hook works exactly
as it does with them, only the actual upstream call fails, which is enough for everything in
this document.

**3. `apps/web/.env`.** If you don't already have one, point `DATABASE_URL` at the Postgres
this stack brings up:

```
DATABASE_URL="postgresql://teggrouter:teggrouter@localhost:15432/teggrouter"
ORIGIN="http://localhost:5173"
BETTER_AUTH_SECRET="<generated above>"
```

Port **15432**, not 5432 — chosen so this stack doesn't collide with a Postgres you may
already be running locally for another project. If you already have `apps/web/.env` pointed
at a different Postgres, that's fine too: this stack's Postgres only needs to exist for
LiteLLM's own database (below); the app database can be whichever Postgres you already use.

**4. Bring up the infrastructure.**

```bash
docker compose -f docker-compose.dev.yml up -d
curl http://127.0.0.1:4000/health/liveliness   # "I'm alive!" once litellm finishes booting
```

First boot runs LiteLLM's own Prisma migrations against a fresh `litellm` database (created by
`docker/dev-postgres-init.sh` alongside `teggrouter`) — the container's healthcheck has a
120s `start_period` to allow for this.

**5. Install and migrate, in order** (§2 — `packages/db` needs its own `node_modules`
resolved before anything links to it):

```bash
cd packages/shared && bun install && bun test
cd ../db && bun install && bun run check
DATABASE_URL="postgresql://teggrouter:teggrouter@localhost:15432/teggrouter" bun run db:migrate
DATABASE_URL="postgresql://teggrouter:teggrouter@localhost:15432/teggrouter" bun run db:seed
cd ../../apps/web && bun install
```

(Use whatever `DATABASE_URL` `apps/web/.env` actually points at if you kept a separate
Postgres in step 3 — migrations and seed just need to run once, against that same database,
before the app starts.)

**6. Run the app.**

```bash
cd apps/web && bun run dev        # http://localhost:5173
bun run create-admin              # once, after the first migration
```

`apps/ingestion` doesn't exist as a real service yet (Phase 3) — the Inngest dev container
started above has nothing to talk to until then, and that's expected at this point in the
build.

## URLs

| Service | URL |
|---|---|
| Web app | http://localhost:5173 |
| LiteLLM proxy | http://127.0.0.1:4000 |
| LiteLLM admin UI | http://127.0.0.1:4000/ui |
| Inngest dev UI | http://127.0.0.1:8288 |
| Postgres | `postgresql://teggrouter:teggrouter@127.0.0.1:15432/{teggrouter,litellm}` |

## Exercising the balance hook without a provider

Everything except the actual upstream call works with placeholder `PROVIDER_*` values —
useful for checking the hook itself without touching real inference:

```bash
# Mint a key for a real user id already in your database (via /api-keys in the app, or
# directly against the proxy for a quick check). `user_id` is required here, not optional —
# measured live: without it, standard_logging_object.metadata.user_api_key_user_id stays
# null on every request this key makes, even though litellm_keys.user_id is correct.
curl -X POST http://127.0.0.1:4000/key/generate \
  -H "authorization: Bearer $LITELLM_MASTER_KEY" -H "content-type: application/json" \
  -d '{"key_alias": "tr_<uuid>", "key": "sk-tgr_<hex>", "user_id": "<the same uuid>"}'

curl -X POST http://127.0.0.1:4000/v1/chat/completions \
  -H "authorization: Bearer sk-tgr_<hex>" -H "content-type: application/json" \
  -d '{"model":"claude-opus-5","messages":[{"role":"user","content":"hi"}]}'
```

A zero balance answers `402` with a link to `/credits/buy`; a funded balance passes the hook
and fails only once it tries to actually reach `PROVIDER_API_BASE` — which is the signal that
the hook, not the provider, is what you're testing.

## Logs

```bash
docker compose -f docker-compose.dev.yml logs -f litellm
docker compose -f docker-compose.dev.yml logs -f inngest
```

LiteLLM logs as one JSON object per line (`json_logs: true` in `config.yaml`) — pipe through
`jq` for anything beyond a quick grep.

## Measurement sessions

See `litellm-proxy/README.md`. Requires the real provider key, pasted only into
`.env.litellm`, never committed.

## Tests

```bash
cd litellm-proxy && python3 -m unittest test_tiers -v
```

No container needed for this one — `tiers.py` has no dependency on `litellm` or `asyncpg`.

```bash
cd packages/shared && bun test
cd packages/db && DATABASE_URL=postgresql://teggrouter:teggrouter@127.0.0.1:15432/teggrouter bun test
```

`apps/ingestion`'s own suite needs a **disposable database whose name ends in `_test`**
(`test/setup.ts` refuses to run against anything else, `TEST_ALLOW_SHARED_DB=1` overrides it
for a one-off run against the dev database — never in CI). It migrates that database itself
on the first run, so an empty one is enough:

```bash
PGPASSWORD=teggrouter createdb -h 127.0.0.1 -p 15432 -U teggrouter teggrouter_test   # once
cd apps/ingestion
DATABASE_URL=postgresql://teggrouter:teggrouter@127.0.0.1:15432/teggrouter_test \
LITELLM_DATABASE_URL=postgresql://teggrouter:teggrouter@127.0.0.1:15432/litellm \
bun test
```

Every account it creates is prefixed `test-<runId>-` and torn down after the run; `msw`
intercepts every outgoing `fetch` (`onUnhandledRequest: 'error'`), so a test that reaches a
real provider or DodoPayments endpoint without a handler fails loudly instead of making the
call.

## Troubleshooting

- **`docker compose down` then `up` doesn't fix a stuck LiteLLM container**: `docker compose
  -f docker-compose.dev.yml down -v` drops the Postgres volume too, forcing a clean Prisma
  migration on next boot — use this when the LiteLLM database is the suspect, not when you
  just want a restart.
- **Port already in use**: something else on this machine is already listening on 15432,
  4000, 8288, or 8289. Check with `ss -ltnp` (or `lsof -i :<port>` on macOS) before assuming
  it's a leftover container — the compose file's port numbers were chosen to avoid the
  *common* defaults (5432), not every possible collision.
- **`host.docker.internal` unreachable from the `litellm` container (Linux)**: confirm
  `extra_hosts: host.docker.internal:host-gateway` is present in `docker-compose.dev.yml` —
  it's what makes the container able to reach `apps/ingestion` running natively on the host.
  Docker Desktop (macOS/Windows) doesn't need this, but it's harmless there either way.
- **A `402` from the balance hook**: not a bug — it means the account has less balance than
  the tier the prompt's size implies. Top up, or lower the prompt.
- **`node build` doesn't read `apps/web/.env`**: that's Vite's job in development only; a
  production build needs every variable supplied by the process environment (§12) — not
  relevant to this stack, but a common point of confusion when comparing `bun run dev` to a
  production run.
