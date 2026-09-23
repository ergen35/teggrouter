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
# Nothing here needed moving out of `packages/db`'s peerDependencies to make this work.

FROM oven/bun:1.4.2-slim@sha256:cb3bbbb08e13a4a2ff400f24c7a2a1d5efa83f6ef8544d52d95a519631e2fc61 AS runtime
WORKDIR /repo
ENV HUSKY=0
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/ingestion apps/ingestion
RUN cd packages/shared && bun install --frozen-lockfile --production
# ⚠️ Same fix as apps/web/Dockerfile, more load-bearing here: this service has no build step
# (Bun runs `src/index.ts` straight from source), so `@teggrouter/db`/`@teggrouter/shared`
# are read out of node_modules at actual runtime, not just while a bundler is looking. Left
# to `bun install`'s own linking, this exact BuildKit environment produces a directory of
# broken per-file symlinks (each one's target equal to its own filename) instead of a link to
# the real source — measured against apps/web's identical install, not assumed to apply here
# unverified. One absolute directory symlink per package replaces whichever of Bun's internal
# per-file relative-path computations is wrong, rather than depending on it.
RUN cd packages/db && bun install --frozen-lockfile --production \
	&& rm -rf node_modules/@teggrouter/shared \
	&& mkdir -p node_modules/@teggrouter && ln -s /repo/packages/shared node_modules/@teggrouter/shared
RUN cd apps/ingestion && bun install --frozen-lockfile --production \
	&& rm -rf node_modules/@teggrouter/db node_modules/@teggrouter/shared \
	&& mkdir -p node_modules/@teggrouter && ln -s /repo/packages/db node_modules/@teggrouter/db \
	&& mkdir -p node_modules/@teggrouter && ln -s /repo/packages/shared node_modules/@teggrouter/shared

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
