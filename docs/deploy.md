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
cp apps/web/.env.example apps/web/.env
cp apps/ingestion/.env.example apps/ingestion/.env
```

- **`.env.postgres`** — one `POSTGRES_PASSWORD` (`openssl rand -hex 24`), shared by both
  Postgres containers (they are separate server processes on separate service names, not
  shared data, so one password costs nothing here).
- **`apps/web/.env`** — `DATABASE_URL=postgresql://teggrouter:<the password above>@postgres-app:5432/teggrouter`
  (the compose *service name*, not `127.0.0.1:15432` — dev's own address). `ORIGIN=https://teggrouter.com`.
  A real `BETTER_AUTH_SECRET`. The DodoPayments/Resend/R2/Google/LiteLLM-admin values from §8.7
  as they become available — every one of them is optional at boot and each says on-screen
  when it is missing, so this deployment can go live in stages.
- **`apps/ingestion/.env`** — `DATABASE_URL` identical to web's above.
  `LITELLM_DATABASE_URL=postgresql://litellm:<the same password>@postgres-litellm:5432/litellm`.
  `ORIGIN=https://teggrouter.com`. `INGESTION_USAGE_TOKEN` — same value as `.env.litellm`'s,
  below. `PROVIDER_HEALTH_URL` is **required** here once `NODE_ENV=production` (baked into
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

## 2. aaPanel: sites and certificates, before nginx.conf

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

## 3. Bring up the stack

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

## 4. First admin

```bash
docker compose -f docker-compose.prod.yml --profile tools run --rm \
  -e ADMIN_DEFAULT_EMAIL=you@example.com \
  -e ADMIN_DEFAULT_PASSWORD='...' \
  web-tools run create-admin
```

Change the default password immediately after signing in.

## 5. Restrict the balance-hook role

`custom_callbacks.py`'s balance hook should not be able to do anything beyond reading the two
tables it needs — a proxy that can only `SELECT` from `user_billing` and `billing_pricing`
cannot become a way to write a balance, however it is compromised.

```sql
-- against postgres-app
CREATE ROLE litellm_hook LOGIN PASSWORD '...';
GRANT CONNECT ON DATABASE teggrouter TO litellm_hook;
GRANT SELECT ON user_billing, billing_pricing TO litellm_hook;
```

Point `APP_DATABASE_URL` in `.env.litellm` at this role rather than the migrating `teggrouter`
user, and restart `litellm`.

## 6. Smoke test

- `curl -I https://teggrouter.com` → 200, `strict-transport-security` header present.
- `curl -I https://www.teggrouter.com` → 301 to the apex.
- Sign in and submit any form. A 403 here means `X-Forwarded-Proto` is not reaching the app —
  the single most likely failure mode of this reverse-proxy swap, and it only shows on a
  non-GET request (§12).
- `curl -o /dev/null -w '%{http_code}\n' https://api.teggrouter.com/key/generate` → 404.
  Same for `/ui`, `/spend/logs`, `/health` (the paid one).
- `curl -o /dev/null -w '%{http_code}\n' https://teggrouter.com/api/inngest` → the **web's**
  404, never the ingestion's — confirms routing, not just that something answered.
- A streamed `/v1/chat/completions` call: tokens should arrive as they are generated, not all
  at once at the end. All at once means `proxy_buffering` is still on for that block.
- After that call, the request appears in `usage_events` and debits a real balance — and the
  IP address the app recorded is the caller's, not `127.0.0.1` (confirms `XFF_DEPTH=1` is
  reading the right hop, not just that a value was set).
- `docker compose -f docker-compose.prod.yml restart` (or a full VPS reboot): everything comes
  back up on its own, and nginx keeps serving throughout since it is not one of these
  containers.

## Updates

Schema first: `docker compose -f docker-compose.prod.yml up -d --build web`, wait for
healthy (migrations run in its `init` hook before it starts listening — §12), then
`ingestion`, then `litellm` if its config or image changed.

## Backups

Owned by the operator, out of scope for this document beyond what needs to be covered: the
`pgdata-app` and `pgdata-litellm` volumes, `inngest-data`, `redis-data`, and the `logs-web`/
`logs-ingestion` volumes. aaPanel's own certificate store is aaPanel's to back up, not this
stack's. A restore should be rehearsed at least once before relying on it.
