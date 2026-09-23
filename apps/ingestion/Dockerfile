# syntax=docker/dockerfile:1.7
#
# Built from the repository root: `docker build -f apps/ingestion/Dockerfile .`. No build
# step — Bun runs `src/index.ts` straight from source, so the image just needs the three
# packages' production dependencies installed in the same order every other Dockerfile in
# this repo uses (shared → db → ingestion, see apps/web/Dockerfile).
#
# ⚠️ Measured the same way as apps/web/Dockerfile: `@teggrouter/db` declares `drizzle-orm`
# and `postgres` as `peerDependencies` (not regular dependencies), and `bun install
# --production` auto-installs a `file:` dependency's peerDependencies into the *consumer's*
# node_modules — confirmed by installing this exact tree with `--production` in a scratch
# copy and booting `src/index.ts` against real Postgres instances before writing this down.
# The other half of what makes that work, and the reason `drizzle-orm` is deliberately NOT a
# dependency of apps/ingestion: `bun install --production` inside `packages/db` also installs
# that package's OWN peerDependencies into `packages/db/node_modules`, which is what resolves
# the bare `drizzle-orm` imports in `packages/db/src` — this service has no bundler to inline
# them. Declaring it here too would make a third copy, which apps/web's eslint config bans
# for the reason drizzle's class identity checks break across duplicate instances.

FROM oven/bun:1.4.2-slim@sha256:cb3bbbb08e13a4a2ff400f24c7a2a1d5efa83f6ef8544d52d95a519631e2fc61 AS runtime
WORKDIR /repo
ENV HUSKY=0
# COPY and install interleaved, one package at a time — Bun's `file:` linker mirrors only
# the files present at install time, so each package must be on disk before the install that
# links it, and an edit to this service's source then leaves the two package layers cached.
#
# ⚠️ Correct only because the root `.dockerignore` keeps `node_modules` out of the build
# context — and that matters more here than in apps/web, because this service has no build
# step to fail loudly: Bun runs `src/index.ts` straight from source, so a bad link surfaces
# as a `Cannot find module '@teggrouter/shared/email'` on a live request rather than at build
# time. `bun install` never validates the links it writes, so the image builds green either
# way. Verified by running the image and importing both packages. See apps/web/Dockerfile
# and the root `.dockerignore` for why copying host `node_modules` in breaks the linker.
COPY packages/shared packages/shared
RUN cd packages/shared && bun install --frozen-lockfile --production
COPY packages/db packages/db
RUN cd packages/db && bun install --frozen-lockfile --production
COPY apps/ingestion apps/ingestion
RUN cd apps/ingestion && bun install --frozen-lockfile --production

WORKDIR /repo/apps/ingestion
ENV NODE_ENV=production
# Measured: without this, evlog's fs drain finds its own default (relative) log directory
# unwritable under the non-root `bun` user and silently disables itself, logging one warning
# and then nothing else for the life of the process — a state nobody would notice until they
# went looking for a log that was never written. docker-compose.prod.yml bind-mounts over
# this path so logs survive a container restart; this still makes the image correct standalone.
RUN mkdir -p .evlog/logs .telegram .mail && chown -R bun:bun .evlog .telegram .mail
USER bun
EXPOSE 3001
CMD ["bun", "run", "start"]
