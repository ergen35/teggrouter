#!/bin/sh
# Runs once, on first init of an empty data volume (postgres-alpine's entrypoint convention).
# POSTGRES_DB already created `teggrouter`; LiteLLM needs its own separate database (§2) so
# its Prisma migrations never collide with what drizzle-kit governs here.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" <<-SQL
	CREATE DATABASE litellm OWNER $POSTGRES_USER;
SQL
