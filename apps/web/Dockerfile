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
# ⚠️ Measured, not assumed, that `--production` still leaves a bootable server, because two
# things about it are not obvious from the package.jsons alone: `better-auth`, `drizzle-orm`
# and `postgres` are all *devDependencies* of `apps/web` (drizzle-orm/postgres only because
# `@teggrouter/db` already declares them as `peerDependencies` — see its own package.json).
# Verified by actually building this image's exact steps in a scratch copy and booting the
# result against a real Postgres before writing this file down:
#   - `bun install --production` auto-installs a `file:` dependency's own `peerDependencies`
#     (drizzle-orm, postgres) into the *consumer's* node_modules, even though the consumer
#     lists them only as devDependencies of its own.
#   - `vite build`'s SSR output inlines `better-auth` into the compiled chunks regardless of
#     `ssr.noExternal` (only `@teggrouter/db`, `@teggrouter/shared` and `evlog` are listed
#     there) — it never appears as a runtime `require`, so it needs no node_modules entry.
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
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/web apps/web
RUN cd packages/shared && bun install --frozen-lockfile
# ⚠️ Measured, not the symlink-to-sibling-directory behaviour the rest of this repo assumes
# (see vite.config.ts's own note on Bun's `file:` backend): inside this exact BuildKit
# environment, `bun install` links a `file:` dependency as a *directory of individual
# per-file symlinks*, each one computed relative rather than absolute — and that relative
# computation comes out wrong here, producing entries like `.env -> .env` (target equals its
# own name, i.e. broken) instead of pointing at the real source file. Confirmed by building
# only up to this stage and finding `readlink -f` fail on every file `bun install` linked.
# Reproduced on Bun 1.4.2 inside this BuildKit build; the identical install on the host,
# same Bun version, same source tree, links correctly (absolute per-file symlinks) — so this
# is specific to the containerized install, not this repo's dependency graph. Replacing
# Bun's per-file links with one absolute directory symlink per package sidesteps whichever
# internal path computation is wrong, rather than depending on it.
RUN cd packages/db && bun install --frozen-lockfile \
	&& rm -rf node_modules/@teggrouter/shared \
	&& mkdir -p node_modules/@teggrouter && ln -s /repo/packages/shared node_modules/@teggrouter/shared
RUN cd apps/web && bun install --frozen-lockfile \
	&& rm -rf node_modules/@teggrouter/db node_modules/@teggrouter/shared \
	&& mkdir -p node_modules/@teggrouter && ln -s /repo/packages/db node_modules/@teggrouter/db \
	&& mkdir -p node_modules/@teggrouter && ln -s /repo/packages/shared node_modules/@teggrouter/shared

FROM deps AS build
# No secret is read here. Every value the production server needs is either baked into the
# image at build time on purpose (see the ENV block below, all non-secret) or read from the
# process environment at request time (§11) — nothing `vite build` touches is sensitive.
RUN cd apps/web && bun run build

FROM oven/bun:1.4.2-slim@sha256:cb3bbbb08e13a4a2ff400f24c7a2a1d5efa83f6ef8544d52d95a519631e2fc61 AS prod-deps
WORKDIR /repo
ENV HUSKY=0
COPY packages/shared/package.json packages/shared/bun.lock packages/shared/
COPY packages/db/package.json packages/db/bun.lock packages/db/
COPY apps/web/package.json apps/web/bun.lock apps/web/
RUN cd packages/shared && bun install --frozen-lockfile --production
RUN cd packages/db && bun install --frozen-lockfile --production
# `rm -rf node_modules/@teggrouter` rather than the `deps` stage's symlink fix: this stage's
# node_modules ships in the runtime image on its own (this Dockerfile's next stage copies
# nothing else from `packages/db`/`packages/shared` alongside it), and the running server
# never reads `@teggrouter/db`/`@teggrouter/shared` back out of node_modules — `ssr.noExternal`
# inlined both into `build/` already. Measured by deleting both packages' source *and*
# node_modules entirely from a booted server's tree and confirming it still serves requests.
# Left in place, they would be whatever the same broken per-file linking above produces here.
RUN cd apps/web && bun install --frozen-lockfile --production && rm -rf node_modules/@teggrouter

# Runs `create-admin` and any other one-off script against a real deployment. The runtime
# stage below has no Bun, no `scripts/`, and no `better-auth` in node_modules (it is bundled
# into the SSR build, not installed) — none of those exist in an image that can run this.
FROM deps AS web-tools
WORKDIR /repo/apps/web
ENTRYPOINT ["bun", "run"]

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
#   specifically because nginx *appends* rather than replaces.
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
