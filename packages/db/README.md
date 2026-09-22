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

### The link to `@teggrouter/shared` is relative, not a `file:` dependency

`packages/db` needs the pricing function and the shared constants from `@teggrouter/shared`,
and does **not** declare `"@teggrouter/shared": "file:../shared"` in `package.json` — a plain
relative import in `src/shared.ts` re-exports it instead. Measured, not a style choice:

`packages/db` and `packages/shared` install and type-check fine on their own with the
`file:` link in place. The break shows up only in the three-package chain, when a consumer
(`apps/web`) runs `bun install` and Bun tries to resolve the nested link. The two path
strings that reach the identical directory differ by nesting depth —
`"file:../../packages/shared"` from `apps/web`, `"file:../shared"` from `packages/db` — and
Bun fails on the second one:

```
error: Could not find package.json for "file:../../packages/shared" dependency "@teggrouter/shared"
error: @teggrouter/shared@file:../shared failed to resolve
```

The relative import in `src/shared.ts` sidesteps package resolution entirely, so `bun
install` never sees it. It still resolves `zod` and `decimal.js` correctly from inside
`packages/shared/src/*`, because Node/Bun module resolution walks up directories from the
file being imported, not from the file doing the importing — `packages/shared/node_modules`
is found regardless of who reaches the file. Every import of `@teggrouter/shared` inside this
package goes through `src/shared.ts`, so the workaround and its explanation live in one
place rather than being repeated at every call site.

## Migrations

This package has its own `.env` holding only `DATABASE_URL` (see `.env.example`); `bun run`
loads it automatically. It must point at the same database as `apps/web/.env` — nothing enforces
that, so it is the first thing to check if a table turns up missing.

```bash
bun run db:generate   # write a migration from the schema
bun run db:migrate    # apply pending migrations
```

`db:generate` needs a TTY as soon as a change both **creates and drops** a table: drizzle-kit
stops to ask whether the dropped one was renamed into the created one, and the prompt cannot
be answered from a pipe. Split the change into two migrations — creations first, then the
drop — and neither one is ambiguous. Guessing at the prompt is how a `DROP` turns into a
`RENAME` that silently keeps the wrong table.

While iterating locally, `bun run db:push` applies the schema straight to the database without
writing a migration file, shortening the loop to `auth:schema` + `db:push`. Use `db:generate` +
`db:migrate` for anything that gets committed — a pushed schema leaves no history to replay.

Migrations live in `./migrations` and are read from disk at runtime, so they must be shipped
alongside the app — `vite build` does not bundle them.

Apply them through **`runMigrations(db)`, exported from this package**, not through a
`migrate()` imported by the consumer. This package keeps its own `node_modules`, so the two
copies of `drizzle-orm` produce structurally different classes and the consumer's migrator
will not accept a client this one built.

In a **built** deployment, set `DB_MIGRATIONS_DIR` to wherever the image copied this folder.
The web app inlines this package into its server bundle (`ssr.noExternal`), so
`import.meta.url` then points at the bundle and the derived path resolves to nothing. Running
from source — development, the ingestion service — needs no variable.

## Demonstration data

```bash
bun run db:seed                                   # catalogue only
SEED_USER_EMAIL=you@example.com bun run db:seed   # plus a month of usage on that account
bun run db:seed:reset
```

Everything it writes is invented: eight models with their fiches, a month of hourly
availability samples, and — when `SEED_USER_EMAIL` names an existing account — a purchase, an
admin adjustment, three notifications and about two hundred usage events. The balance it sets
is the sum of those movements, so the credits page and the usage page tell the same story; a
seed whose balance contradicts its own history teaches you to distrust the page you are
testing.

It **refuses to run against a non-local host** unless `SEED_ALLOW_REMOTE=1` is set. The rows
it writes are indistinguishable from real ones, which is exactly why a mistake here would not
announce itself.

Usage events are the one place this crosses the §2 boundary — normally only the ingestion
service writes them. That is deliberate and confined to this script.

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

### Joins

`apps/web/src/lib/server/auth.ts` passes this package's whole `schema` namespace to the adapter and
sets `advanced.database.joins: true`, so `/get-session` — which runs on every request — resolves in
a single query instead of one per table. This only holds while every better-auth table has its
`relations()`; the generator emits them, so what needs protecting is the `export * from
'./auth.schema'` chain, not the relations themselves.

A missing relation does **not** fail. The adapter logs `The model "…" was not found in the query
object`, then `Falling back to regular query`, and goes on returning correct data at the old cost.
After any change to the auth config, that log line is the only thing that will tell you the
optimisation has switched itself off — worth a glance at the first session read.

The way to break this from our side is to declare a second `relations(user, …)` in one of the
modules under `src/schema/`. Drizzle keys relation configs by table, so ours would replace the
generated `userRelations` and take `sessions`/`accounts`/`twoFactors` with it. Our tables
therefore declare their relations **towards** `user` only; joining from the user side uses an
explicit join.

## Writing to a balance

`user_billing.balance` is the source of truth — there is no ledger to sum it from. Every change
must go through SQL:

```ts
await db.update(userBilling)
  .set({ balance: sql`${userBilling.balance} - ${cost}` })
  .where(eq(userBilling.userId, userId));
```

Reading the balance into the application and writing the new value back loses an update the
moment two requests for the same user overlap, and nothing in the schema will catch it.

Credit columns are `numeric(20, 6)`, which Drizzle returns as a **string**. Do the arithmetic in
SQL or with `decimal.js` — never by way of a JS number: `100 - 0.15 - 0.4 - 0.3` is `99.150000`
in `numeric` and `99.14999999999999` in floating point.
