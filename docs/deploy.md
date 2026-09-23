# Production deployment

Everything except the reverse proxy runs in Docker on one VPS (§12). nginx is not one of
those containers — it is already installed natively on the VPS, managed by aaPanel, and this
repository only supplies `deployments/nginx.conf`, the routing to transplant into it.

## Prerequisites

- VPS: 4 vCPU / 8 GB RAM / 80 GB disk recommended (2 vCPU / 4 GB minimum). LiteLLM alone
  holds 0.7–1 GB RSS, and this VPS also runs two Postgres instances, Node, Bun, Inngest,
  Valkey and aaPanel itself alongside it.
- Docker + Docker Compose v2 already installed.
- nginx 1.30.x and aaPanel already installed and reachable — this document does not cover
  installing either.
- DNS: `teggrouter.com`, `www.teggrouter.com` and `api.teggrouter.com` all point at this
  VPS's IP. `api` in particular must be **DNS-only** (no orange-cloud/CDN proxying) — a CDN
  in front of it would apply its own timeout to a long generation this stack is deliberately
  configured to let run past a minute.
- The values §8.7 lists as provisioned by the owner: DodoPayments, Resend, Telegram, R2,
  Google OAuth, and the AI provider's own base URL/key/health endpoint.

## 1. Secrets

Four gitignored files, mirroring the same per-service `.env` convention `docs/local-dev.md`
already uses — nothing new in kind, only in the values:

```bash
cp .env.postgres.example .env.postgres
cp .env.litellm.example .env.litellm
cp .env.inngest.example .env.inngest
cp apps/web/.env.example apps/web/.env
cp apps/ingestion/.env.example apps/ingestion/.env
```

- **`.env.postgres`** — one `POSTGRES_PASSWORD` (`openssl rand -hex 24`), shared by both
  Postgres containers (they are separate server processes on separate service names, not
  shared data, so one password costs nothing here). ⚠️ This value is read **once**, by
  `initdb`, on the first boot of an empty volume. Changing it later and redeploying is a
  silent no-op — see "Rotating a Postgres password" below before you need it.
- **`.env.inngest`** — `INNGEST_SIGNING_KEY` and `INNGEST_EVENT_KEY`. See §2: the
  self-hosted server refuses to boot without both, and both SDK clients need the same values
  plus a base URL or nothing they do is ever executed.
- **`apps/web/.env`** — `DATABASE_URL=postgresql://teggrouter:<the password above>@postgres-app:5432/teggrouter`
  (the compose *service name*, not `127.0.0.1:15432` — dev's own address). `ORIGIN=https://teggrouter.com`.
  A real `BETTER_AUTH_SECRET`.
  `LITELLM_ADMIN_BASE_URL=http://litellm:4000` and `LITELLM_ADMIN_API_KEY=` the same value as
  `.env.litellm`'s `LITELLM_MASTER_KEY`. ⚠️ The compose **service name**, over the Docker
  network — never `https://api.teggrouter.com`: `deployments/nginx.conf` allowlists six
  inference routes and 404s `/key/*` on purpose (§7's smoke test asserts exactly that), and a
  404 here makes key creation throw, a ban silently not apply, and self-service account
  deletion abort. Left empty instead, the app mints placeholder `sk-local-` keys that
  authenticate against nothing and revokes nothing at the gateway — so this pair is
  effectively required before taking a paying customer, not optional.
  `INNGEST_BASE_URL` and `INNGEST_EVENT_KEY` per §2, and **no** `INNGEST_DEV`.
  The DodoPayments/Resend/R2/Google values from §8.7 as they become available — those are
  genuinely optional at boot and each says on-screen when it is missing, so this deployment
  can go live in stages.
- **`apps/ingestion/.env`** — `DATABASE_URL` identical to web's above.
  `LITELLM_DATABASE_URL=postgresql://litellm:<the same password>@postgres-litellm:5432/litellm`.
  `ORIGIN=https://teggrouter.com`. `INGESTION_USAGE_TOKEN` — same value as `.env.litellm`'s,
  below. `INNGEST_BASE_URL`, `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` per §2, and
  **no** `INNGEST_DEV` — dev mode disables Inngest request-signature verification entirely.
  `PROVIDER_HEALTH_URL` is **required** here once `NODE_ENV=production` (baked into
  the ingestion image) — the app refuses to boot without it, loudly, rather than silently
  never polling the provider.
- **`.env.litellm`** — `LITELLM_MASTER_KEY`, `INGESTION_USAGE_TOKEN` (same value as
  `apps/ingestion/.env`'s), `PROVIDER_API_BASE`/`PROVIDER_API_KEY`,
  `PUBLIC_APP_ORIGIN=https://teggrouter.com`, `APP_DATABASE_URL` and
  `LITELLM_PROXY_DATABASE_URL` — same shape as the two `DATABASE_URL`s above, against
  `postgres-app`/`postgres-litellm`.

Nothing checks that a password embedded in one file matches what another file assumes — the
same posture `apps/ingestion/.env.example` already documents for `INGESTION_USAGE_TOKEN`
against `.env.litellm`.

## 2. Inngest keys

Self-hosted Inngest is not `inngest dev`. Two things differ, and both fail in ways nothing
reports:

```bash
openssl rand -hex 32   # -> INNGEST_SIGNING_KEY   (bare hex, even length; NOT signkey-prod-…)
openssl rand -hex 32   # -> INNGEST_EVENT_KEY
```

- `inngest start` **refuses to boot** without both (`Error: signing-key is required`). Under
  `restart: unless-stopped` that is a crash loop, and the service has no healthcheck, so the
  only symptom is a queue that never runs anything: no usage debited, no payment credited, no
  cron firing. A `signkey-prod-…` prefix is rejected outright — it must be bare hex.
- Both SDK clients must be pointed at it with `INNGEST_BASE_URL=http://inngest:8288`. Unset,
  they send events and register their functions against Inngest Cloud instead, while the
  self-hosted server's own `--sdk-url` probe still reaches `/api/inngest` and reports the app
  as healthy. Everything looks right and nothing runs.

| file | keys |
|---|---|
| `.env.inngest` | `INNGEST_SIGNING_KEY`, `INNGEST_EVENT_KEY` |
| `apps/ingestion/.env` | both of the above, plus `INNGEST_BASE_URL`, and no `INNGEST_DEV` |
| `apps/web/.env` | `INNGEST_EVENT_KEY` and `INNGEST_BASE_URL`, and no `INNGEST_DEV` |

Nothing checks that the values agree across files. A mismatch is a 401 on every event send,
which the web app deliberately swallows so a ticket never fails to open because the bus is
down — the same posture `INGESTION_USAGE_TOKEN` already has.

## 3. aaPanel: sites and certificates, before nginx.conf

1. In aaPanel, add a site for `api.teggrouter.com` and a site for `teggrouter.com` with
   `www.teggrouter.com` as its alias domain (or a third, separate site for `www` — either
   way, `www` needs its own certificate to redirect over HTTPS).
2. Issue Let's Encrypt certificates for both from aaPanel's SSL tab, with "Force HTTPS" on.
   This is what writes the `listen 443 ssl` / `ssl_certificate` lines `deployments/nginx.conf`
   deliberately does not include.
3. Open each site's raw nginx config file from aaPanel (its "Config File" button) and, below
   its `#SSL-END` marker (name confirmed on this panel version, not assumed), paste the
   matching `server {}` block's *contents* from `deployments/nginx.conf` — the `api.` block
   into the `api.teggrouter.com` site, the `teggrouter.com` block into the apex site.
   If `www` is a separate site rather than an alias, its own config gets the `return 301`
   from the `www.teggrouter.com` block instead.
4. `nginx -t` (aaPanel exposes this from its own panel, or run it over SSH) before reloading.

## 4. Bring up the stack

```bash
docker compose -f docker-compose.prod.yml up -d --build postgres-app postgres-litellm
# wait for both healthy
docker compose -f docker-compose.prod.yml up -d --build litellm
docker compose -f docker-compose.prod.yml up -d --build web
# web owns the schema (§12) — wait for it healthy before starting ingestion
docker compose -f docker-compose.prod.yml up -d --build ingestion redis inngest
```

`depends_on: condition: service_healthy` already encodes this order for a plain
`docker compose up -d --build`, listed here mainly to explain *why* that order matters.

## 5. First admin

```bash
docker compose -f docker-compose.prod.yml --profile tools run --rm \
  -e ADMIN_DEFAULT_EMAIL=you@example.com \
  -e ADMIN_DEFAULT_PASSWORD='...' \
  web-tools run create-admin
```

Change the default password immediately after signing in.

## 6. Restrict the balance-hook role

`custom_callbacks.py`'s balance hook should not be able to do anything beyond reading the two
tables it needs — a proxy that can only `SELECT` from `user_billing` and `billing_pricing`
cannot become a way to write a balance, however it is compromised.

```sql
-- against postgres-app
CREATE ROLE litellm_hook LOGIN PASSWORD '...';
GRANT CONNECT ON DATABASE teggrouter TO litellm_hook;
-- Three tables, not two. The balance query is
--   select ub.balance from litellm_keys lk
--   join user_billing ub on ub.user_id = lk.user_id
--   where lk.litellm_key_id = $1 and lk.revoked_at is null
-- so `litellm_keys` — the FROM clause — is as necessary as the two obvious ones. Omit it and
-- every check raises InsufficientPrivilege, which the hook fails closed on: 100% of paid
-- inference returns 503 "Billing temporarily unavailable", with nothing in the response
-- naming the cause and §7's LiteLLM checks still passing.
GRANT SELECT ON litellm_keys, user_billing, billing_pricing TO litellm_hook;
```

Point `APP_DATABASE_URL` in `.env.litellm` at this role rather than the migrating `teggrouter`
user, and restart `litellm`.

## 7. Smoke test

- `curl -I https://teggrouter.com` → 200, `strict-transport-security` header present.
- `curl -I https://www.teggrouter.com` → 301 to the apex.
- Sign in and submit any form. A 403 here means `X-Forwarded-Proto` is not reaching the app —
  the single most likely failure mode of this reverse-proxy swap, and it only shows on a
  non-GET request (§12).
- `curl -o /dev/null -w '%{http_code}\n' https://api.teggrouter.com/key/generate` → 404.
  Same for `/ui`, `/spend/logs`, `/health` (the paid one), and — billing-critical, these two
  reach the provider on your key with no balance check if they are ever opened —
  `/v1/responses/input_tokens` and `/v1/messages/count_tokens`.
- The provider's identity must not be in the response headers. After the streaming call
  below:
  ```bash
  curl -sS -D- -o /dev/null https://api.teggrouter.com/v1/chat/completions \
    -H 'Authorization: Bearer <a real customer key>' -H 'Content-Type: application/json' \
    -d '{"model":"claude-opus-5","messages":[{"role":"user","content":"hi"}],"max_tokens":1}' \
    | grep -Ei 'x-litellm|llm_provider|x-ratelimit'
  ```
  Expected: exactly one line, `x-litellm-call-id`. Anything else — in particular a
  vendor-specific `llm_provider-*` name the enumeration in `deployments/nginx.conf` could not
  predict — gets added to that file.
- The LiteLLM admin path is reachable from the web container, which is what `/api-keys`
  needs and what nginx deliberately does not expose:
  ```bash
  docker compose -f docker-compose.prod.yml exec web \
    node -e "fetch('http://litellm:4000/health/liveliness').then(r=>console.log(r.status))"
  ```
  → `200`. Then create and revoke a key on `/api-keys` and confirm the page does not say the
  local placeholder driver is in use.
- Over the SSH tunnel to 8288, the Inngest UI's Apps page lists `teggrouter-ingestion` with
  all ten functions. An empty list means `INNGEST_BASE_URL` is missing from
  `apps/ingestion/.env`: the server's `--sdk-url` probe is reaching the app, so it looks
  alive, while the app registers against api.inngest.com instead. `docker compose logs
  inngest | head` should show `"starting server"` and `"using external redis"`, not a
  restart loop.
- `curl -o /dev/null -w '%{http_code}\n' https://teggrouter.com/api/inngest` → the **web's**
  404, never the ingestion's — confirms routing, not just that something answered.
- A streamed `/v1/chat/completions` call: tokens should arrive as they are generated, not all
  at once at the end. All at once means `proxy_buffering` is still on for that block.
- After that call, the request appears in `usage_events` and debits a real balance. A run for
  it also appears in the Inngest UI — no run means events are going to Inngest Cloud.
- Sign in, then `select ip_address from "session" order by created_at desc limit 1` against
  the app database: it must be your own public IP, not `127.0.0.1` and not nginx's. This is
  the **only** test of `ADDRESS_HEADER`/`XFF_DEPTH` — `usage_events` records no IP at all, and
  the `/v1/chat/completions` path (nginx → litellm → ingestion) never runs adapter-node.
- `docker compose -f docker-compose.prod.yml restart` (or a full VPS reboot): everything comes
  back up on its own, and nginx keeps serving throughout since it is not one of these
  containers. ⚠️ Note what this actually tests. `restart` reuses the existing containers and
  does **not** re-evaluate `depends_on: condition: service_healthy` (measured — it can and
  does start a dependent before its dependency is healthy), and a reboot is driven by each
  container's `restart: unless-stopped`, which dockerd applies in parallel with no ordering
  at all. So this is a resilience test, not an ordering one: the stack must converge from a
  disorderly start. Transient 503s from litellm while postgres-app catches up are expected and
  self-heal. For an *ordered* restart, use `up -d`.

## Updates

Schema first: `docker compose -f docker-compose.prod.yml up -d --build web`, wait for
healthy (migrations run in its `init` hook before it starts listening — §12), then
`ingestion`, then `litellm` if its config or image changed.

## Logs

```bash
docker compose -f docker-compose.prod.yml logs -f web ingestion
```

With `NODE_ENV=production` evlog turns off its human-readable printer and writes one JSON
object per line to stdout, which the `json-file` driver keeps (50 MB × 5 files per container).
Filter with `jq`: `… logs -f ingestion | jq -c 'select(.level=="error")'`.

The `logs-web` / `logs-ingestion` volumes hold the same events as NDJSON, kept longer, at
`/app/.evlog/logs` and `/repo/apps/ingestion/.evlog/logs`. Read one without attaching:

```bash
docker compose -f docker-compose.prod.yml exec ingestion sh -c 'cat .evlog/logs/*.jsonl' | jq
```

Retention there is a **disk budget, not a duration**: `maxFiles` counts files, and a day over
50 MB rotates into several.

## Rotating a Postgres password

`POSTGRES_PASSWORD` in `.env.postgres` is read **only** by `initdb`, on the first boot of an
empty `pgdata-app` / `pgdata-litellm` volume. Editing it and redeploying is a silent no-op:
compose reports success, both containers report healthy — their `pg_isready` healthcheck goes
over the local Unix socket, which the image's `pg_hba.conf` grants `trust`, so it never sees a
password at all — and the *old* password keeps working while the new one is refused. Measured,
not assumed. Rotate against the running server instead, one instance at a time.

```bash
# `\password` prompts and sends only the SCRAM verifier, so the new password never reaches
# the server log or your shell history.
docker compose -f docker-compose.prod.yml exec postgres-app psql -U teggrouter -d teggrouter
#   at the prompt:  \password teggrouter
#   and, if the §6 balance-hook role exists:  \password litellm_hook

docker compose -f docker-compose.prod.yml exec postgres-litellm psql -U litellm -d litellm
#   at the prompt:  \password litellm
```

`ALTER ROLE teggrouter WITH PASSWORD '...'` is the scriptable equivalent, but the literal can
land in the server log and in shell history — prefer `\password` unless you are automating it.

Then update every place the password is embedded — `DATABASE_URL` in `apps/web/.env` and
`apps/ingestion/.env`, `LITELLM_DATABASE_URL` in `apps/ingestion/.env`, `APP_DATABASE_URL` and
`LITELLM_PROXY_DATABASE_URL` in `.env.litellm` — and `POSTGRES_PASSWORD` in `.env.postgres`, so
a future rebuild from an empty volume starts from the password actually in use. Recreate the
consumers with `up -d`, **not** `restart`: `restart` reuses the existing container and never
re-reads `env_file`.

```bash
docker compose -f docker-compose.prod.yml up -d web ingestion litellm
```

Verify with the web and ingestion healthchecks going green, never with `pg_isready` — over the
local socket every password is accepted, so it can tell you nothing here.

A restore from backup has the same shape: the restored volume carries the roles as they were
when it was dumped, so the password *inside the backup* is what authenticates afterwards.

## Backups

Owned by the operator, out of scope for this document beyond what needs to be covered: the
`pgdata-app` and `pgdata-litellm` volumes, `inngest-data`, `redis-data`, and the `logs-web`/
`logs-ingestion` volumes. aaPanel's own certificate store is aaPanel's to back up, not this
stack's. A restore should be rehearsed at least once before relying on it.
