# syntax=docker/dockerfile:1.7
#
# Base: the official LiteLLM image, pinned to tag AND digest (§12). `docker manifest inspect`
# resolves the digest for a new tag; never trust the tag alone to still point at what it did
# when this was written. Measured on this image (not assumed): WORKDIR /app, its venv at
# /app/.venv with `/app/.venv/bin` first on PATH, Python 3.13, entrypoint `exec litellm "$@"`,
# and psycopg (no pool) present as LiteLLM's own transitive dependency — but no asyncpg, no
# pip, no uv. Nothing here reaches the network at runtime to fetch a dependency.
#
# v1.102.0 has a published image and a real git tag but, at the time of this pin, no GitHub
# Release write-up — BerriAI's dev/rc tags routinely precede the final release notes by a few
# days. Confirmed before pinning: 1,488 commits ahead of v1.101.0, and everything
# custom_callbacks.py depends on (the three call_type strings, the async_pre_call_hook
# exception contract, StandardLoggingPayload's fields, and original_response staying outside
# redact_messages.py) re-verified unchanged against this image's own extracted source.
FROM ghcr.io/berriai/litellm:v1.102.0@sha256:32cfd7a427f6470033b4dcc9e75dfbea2aa32dbc298b0b511a40e962ce818362

# uv itself pinned to tag AND digest too — `--mount=from=` only needs the static binary at
# /uv, so this never becomes a layer in the final image. asyncpg over the transitive psycopg:
# depending on what LiteLLM happens to pull in is one version bump away from silently losing
# psycopg_pool, and asyncpg brings its own pin, its own pool, `command_timeout`, and decodes
# Postgres `numeric` as `Decimal` — no float ever touches a balance (§8.1bis).
RUN --mount=from=ghcr.io/astral-sh/uv:0.12.17@sha256:10787c682e4184e4f290de1171fd4703dc63de99221f10fe1c99002ce7fa9acc,source=/uv,target=/usr/local/bin/uv \
	uv pip install --python /app/.venv/bin/python --no-cache asyncpg==0.31.0

COPY config.yaml custom_callbacks.py tiers.py /app/

# The base image's ENTRYPOINT is `exec litellm "$@"` (docker/prod_entrypoint.sh) — these are
# its argv, not a shell command.
CMD ["--config", "/app/config.yaml", "--port", "4000"]
