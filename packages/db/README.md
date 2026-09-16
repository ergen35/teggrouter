# @teggrouter/db

Drizzle schema, connection factory and migrations, shared by `apps/web` and `apps/ingestion`.

The package ships raw TypeScript — Vite transpiles it for the web app, Bun runs it directly
for the ingestion service. There is no build step.

## Consuming it

Each service declares `"@teggrouter/db": "file:../../packages/db"` and resolves it through
Bun's `file:` linking. Two consequences of that mechanism are worth knowing:

- **Adding a new file under `src/`** requires re-running `bun install` in each consumer —
  Bun links `file:` targets outside the project one symlink per file.
- **Adding a dependency here** requires deleting and regenerating each consumer's `bun.lock`.
  Bun records a `file:` target's dependencies on first install and ignores later edits
  (oven-sh/bun#42030), including under `--force` and `--frozen-lockfile`.

For the same reason this package keeps its own `node_modules` (`drizzle-orm` and `postgres`
are listed in both `peerDependencies` and `devDependencies`): bare imports inside
`packages/db/src` resolve from this directory, not from the consumer's `node_modules`
(oven-sh/bun#40628). Run `bun install` here first.

## Migrations

This package has its own `.env` holding only `DATABASE_URL` (see `.env.example`); `bun run`
loads it automatically. It must point at the same database as `apps/web/.env` — nothing enforces
that, so it is the first thing to check if a table turns up missing.

```bash
bun run db:generate   # write a migration from the schema
bun run db:migrate    # apply pending migrations
```

Migrations live in `./migrations` and are read from disk at runtime, so they must be shipped
alongside the app (they are not bundled by `vite build`). Import `migrationsFolder` from this
package rather than hardcoding a relative path.

## better-auth

`src/auth.schema.ts` is **generated, never hand-edited** — `bunx auth generate` derives it from
`apps/web/src/lib/server/auth.ts`. It reaches the Drizzle schema through the `export * from
'./auth.schema'` in `src/schema.ts`, and that re-export is the single point where better-auth and
drizzle-kit agree on the same tables.

Any change to the better-auth config — adding the Google provider, the `admin` plugin, `twoFactor`,
or a `user.additionalFields` entry — means re-running the whole chain, not just the first step:

```bash
cd apps/web      && bun run auth:schema
cd packages/db   && bun run db:generate && bun run db:migrate
```

Skip it and the database ends up missing columns better-auth expects. Running
`bunx auth generate --config src/lib/server/auth.ts` from `apps/web` — or simply `bunx auth info`
with the same flag — reports the drift explicitly, listing the missing tables.

Of the features planned for this project: Google adds no table (it just writes more `account`
rows), the `admin` plugin adds columns to `user` and `session`, and `twoFactor` adds a single
`twoFactor` table.

Do **not** use `auth migrate`. `better-auth/minimal` disables it deliberately — drizzle-kit is the
only owner of migrations here, and letting both create tables is how the two schemas drift apart.
