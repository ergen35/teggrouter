# syntax=docker/dockerfile:1.7
#
# Built from the repository root: `docker build -f apps/web/Dockerfile .`. A `file:`
# dependency resolves relative to the consumer, so `packages/shared` and `packages/db` have
# to sit at their real relative paths inside the build context — this Dockerfile cannot live
# in `apps/web` with `apps/web` as its own context.
#
# Four stages. `deps` installs in the same order every other package in this repo does —
# shared → db → web — and cannot be flattened into one `bun install`: there is no root
# workspace tying the four packages together, so each is an independent install that only
# resolves its `file:` link once the target directory already exists on disk. `build`
# compiles with the full (dev) node_modules the Vite/SvelteKit toolchain needs. `prod-deps`
# reinstalls with `--production`, dropping devDependencies.
#
# ⚠️ Measured, not assumed, that `--production` still leaves a bootable server. Verified by
# building this image's exact steps in a scratch copy and booting the result against a real
# Postgres:
#   - `vite build`'s SSR output inlines `better-auth` into the compiled chunks regardless of
#     `ssr.noExternal` (only `@teggrouter/db`, `@teggrouter/shared` and `evlog` are listed
#     there) — it never appears as a runtime `require`, so it needs no node_modules entry.
#     It is a devDependency for exactly that reason, and correctly so.
#   - `drizzle-orm` and `postgres` are the opposite case and are declared `dependencies`:
#     `ssr.noExternal` inlines `@teggrouter/db` but leaves ITS imports of those two external,
#     so `build/index.js` resolves them from node_modules at runtime. They used to survive
#     `--production` only because Bun backfills a `file:` dependency's `peerDependencies`
#     into the consumer — measured, true, and far too quiet a thing for a server to rest on.
#   - `packages/db` and `packages/shared`'s own node_modules, and their source once installed,
#     are not read again at runtime — `apps/web/node_modules/@teggrouter/{db,shared}` already
#     carries everything the running server needs. Only `packages/db/migrations` is read at
#     runtime, by file path rather than by import, which is why it is copied separately below.
#
# `runtime` is the only stage that ships.

FROM oven/bun:1.4.2-slim@sha256:cb3bbbb08e13a4a2ff400f24c7a2a1d5efa83f6ef8544d52d95a519631e2fc61 AS deps
WORKDIR /repo
# HUSKY=0: `bun install` runs apps/web's `prepare` script, which invokes husky's v9 recipe —
# that exits 1 without a `.git` directory, which a build context never has.
ENV HUSKY=0
# COPY and install interleaved, one package at a time, rather than three COPYs followed by
# three installs. Two reasons, both load-bearing: Bun's `file:` linker mirrors only the files
# that exist at install time, so a package has to be on disk before the install that links
# it; and editing app source then leaves the `shared` and `db` layers cached.
#
# ⚠️ These installs are correct only because the root `.dockerignore` keeps `node_modules`
# out of the build context. Without it, `COPY apps/web apps/web` drags the host's
# `node_modules` in, where Bun's `file:` links are per-file symlinks to ABSOLUTE host paths
# that dangle inside the image — and `bun install` run on top of a pre-existing symlink
# rewrites its target to its own basename (`.env -> .env`) instead of replacing it. That is
# the real cause of the breakage this file once attributed to "a Bun bug specific to
# BuildKit": nothing about BuildKit was involved, and the ~20 lines of `rm -rf` + `ln -s`
# that used to sit here were treating the symptom. Do not "tidy" that `.dockerignore` rule.
COPY packages/shared packages/shared
RUN cd packages/shared && bun install --frozen-lockfile
COPY packages/db packages/db
RUN cd packages/db && bun install --frozen-lockfile
COPY apps/web apps/web
RUN cd apps/web && bun install --frozen-lockfile

FROM deps AS build
# ⚠️ `vite build` VALIDATES every variable `src/env.ts` declares (Kit 3's `defineEnvVars`), and
# three of them are required — so the build cannot start without values at all. These are
# deliberate, syntactically-valid placeholders, and they are safe for one reason worth stating:
# every variable in §11 is *dynamic*, read from `process.env` at request time, so none of them
# is inlined into `build/`. Verified by grepping the build output for the sentinel below.
#
# This is also why a `.dockerignore` is not optional. Without one, `COPY apps/web apps/web`
# brought the developer's real `apps/web/.env` into the context, `vite build` read it, and the
# build "worked" — on their live database URL, their `BETTER_AUTH_SECRET` and their
# `ORIGIN`. A build that passes because it found somebody's laptop secrets is not a build that
# passes.
ENV DATABASE_URL=postgres://build:build@build.invalid:5432/build \
	ORIGIN=https://build.invalid \
	BETTER_AUTH_SECRET=teggrouter-build-time-placeholder-not-a-secret
RUN cd apps/web && bun run build

FROM oven/bun:1.4.2-slim@sha256:cb3bbbb08e13a4a2ff400f24c7a2a1d5efa83f6ef8544d52d95a519631e2fc61 AS prod-deps
WORKDIR /repo
ENV HUSKY=0
COPY packages/shared/package.json packages/shared/bun.lock packages/shared/
COPY packages/db/package.json packages/db/bun.lock packages/db/
COPY apps/web/package.json apps/web/bun.lock apps/web/
RUN cd packages/shared && bun install --frozen-lockfile --production
RUN cd packages/db && bun install --frozen-lockfile --production
# `rm -rf node_modules/@teggrouter`: this stage copies only each package's package.json and
# bun.lock, so Bun links a structurally incomplete `@teggrouter/*` — and the runtime stage
# takes this node_modules without `packages/` beside it, which would leave those links
# dangling in the shipped image. Removing them is safe because the running server never reads
# either package back out of node_modules: `ssr.noExternal` inlined both into `build/`
# already. Measured by deleting both packages' source *and* node_modules from a booted
# server's tree and confirming it still serves requests.
RUN cd apps/web && bun install --frozen-lockfile --production && rm -rf node_modules/@teggrouter

# Runs `create-admin` and any other one-off script against a real deployment. The runtime
# stage below has no Bun, no `scripts/`, and no `better-auth` in node_modules (it is bundled
# into the SSR build, not installed) — none of those exist in an image that can run this.
FROM deps AS web-tools
WORKDIR /repo/apps/web
# `["bun"]`, not `["bun", "run"]`: `docker compose run web-tools <args>` APPENDS to the
# entrypoint, and the documented invocation is `… run web-tools run create-admin`, which
# against `["bun", "run"]` becomes `bun run run create-admin` — `error: Script not found
# "run"`, on the one command that has to work on a fresh deployment where nobody can yet
# sign in to work around it.
ENTRYPOINT ["bun"]

FROM node:24.19-bookworm-slim@sha256:a9f5f7c91a432850b2a8a7797adf5eadb6c733ceed61167806cee7ea7fbc29df AS runtime
WORKDIR /app

COPY --from=build /repo/apps/web/build ./build
COPY --from=prod-deps /repo/apps/web/node_modules ./node_modules
COPY packages/db/migrations ./migrations

# Baked into the image, each for a reason measured against this exact adapter/build, not
# copied from a Caddy-era assumption:
#
# DB_MIGRATIONS_DIR — `ssr.noExternal` inlines @teggrouter/db into this bundle, so
#   `import.meta.url` inside it resolves to a path inside `build/`, not to a real
#   `packages/db/migrations` folder on disk. `runMigrations()` fails loudly naming this
#   variable rather than failing on a missing-file error nobody would connect to the cause.
# PROTOCOL_HEADER — Kit refuses any non-GET remote request whose Origin the server computes
#   differently from the one the browser sent, and without this the server assumes `https`
#   from a plain HTTP-behind-a-proxy request, so it disagrees with itself and every form
#   returns 403 (§12). The proxy must actually write this header — see deployments/nginx.conf.
# ADDRESS_HEADER + XFF_DEPTH=1 — exactly one trusted hop of X-Forwarded-For, which is what
#   makes getClientAddress() (and therefore better-auth's per-IP rate limiting) trustworthy
#   rather than trivially spoofable — see deployments/nginx.conf for why XFF_DEPTH=1 is safe
#   specifically because nginx *appends* rather than replaces. XFF_DEPTH=1 is also adapter-
#   node's own default, spelled out because it only means anything paired with that append,
#   and because depth 1 stops being the right hop the moment a second proxy (a CDN) is put in
#   front of nginx. ⚠️ ADDRESS_HEADER does NOT make getClientAddress() fall back to the socket
#   when the header is missing — adapter-node *throws*. Every call site has to tolerate that;
#   there is exactly one, and it does (src/routes/api/auth/[...all]/+server.ts).
# BODY_SIZE_LIMIT — adapter-node refuses a request body over 512kb by default; without this a
#   5MB support attachment 413s before any application code runs.
# SHUTDOWN_TIMEOUT — grace period for in-flight requests on SIGTERM (e.g. a `docker compose
#   down` or a redeploy), not a network timeout.
ENV NODE_ENV=production \
	PORT=3000 \
	HOST=0.0.0.0 \
	DB_MIGRATIONS_DIR=/app/migrations \
	PROTOCOL_HEADER=x-forwarded-proto \
	ADDRESS_HEADER=x-forwarded-for \
	XFF_DEPTH=1 \
	BODY_SIZE_LIMIT=16M \
	SHUTDOWN_TIMEOUT=30

# Measured (see apps/ingestion/Dockerfile for the same finding): without this, evlog's fs
# drain — and the local mail/storage drivers, still live until §8.7 provisions Resend/R2 —
# find their default relative paths unwritable under the non-root `node` user and disable
# themselves silently. docker-compose.prod.yml bind-mounts over .evlog/logs so it survives a
# restart; this still makes the image correct standalone.
RUN mkdir -p .evlog/logs .mail .storage && chown -R node:node .evlog .mail .storage

USER node
EXPOSE 3000
CMD ["node", "build/index.js"]
