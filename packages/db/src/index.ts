import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import * as schema from './schema';

export * from './schema';
export * as schema from './schema';

/**
 * Drizzle's query builders, re-exported so consumers use *this* package's copy.
 *
 * This package keeps its own `node_modules` (see README), so `eq` imported from a
 * consumer's `drizzle-orm` produces types that structurally reject columns defined here —
 * private and protected members make the two copies nominally distinct. The failure is a
 * wall of "separate declarations of a private property 'shouldInlineParams'", which points
 * at the operator rather than at the duplication.
 *
 * Import operators from `@teggrouter/db`, never from `drizzle-orm` directly.
 */
export * from 'drizzle-orm';
export * from './credits';
export * from './billing';

/**
 * Creates a Drizzle client bound to `url`.
 *
 * The URL is passed in rather than read from the environment: the web app reads it
 * from `$app/env/private`, the ingestion service from `Bun.env`.
 */
export function createDb(url: string) {
	return drizzle(postgres(url), { schema });
}

export type Database = ReturnType<typeof createDb>;

/**
 * Absolute path to the migrations folder.
 *
 * Two things defeat the obvious answer. `migrate()` resolves a relative path against
 * `process.cwd()`, which is not this directory. And the package-relative path derived from
 * `import.meta.url` only holds while this file is read from disk: the web app inlines the
 * package into its server bundle (`ssr.noExternal`), so after a build `import.meta.url`
 * points at the bundle and the path resolves to a folder that does not exist.
 *
 * `DB_MIGRATIONS_DIR` is therefore how a built deployment says where the folder landed. In
 * development, and for anything running this file from source, the derived path is right.
 */
export const migrationsFolder =
	process.env.DB_MIGRATIONS_DIR ?? fileURLToPath(new URL('../migrations', import.meta.url));

/**
 * Applies pending migrations.
 *
 * Exported from here rather than called by the consumer, because this package keeps its own
 * `node_modules` (see README): a `migrate()` imported from the app's copy of drizzle-orm
 * does not structurally accept a client built by this one, and the resulting type error is
 * real rather than cosmetic — they are two different classes.
 */
export async function runMigrations(database: Database): Promise<void> {
	if (!existsSync(join(migrationsFolder, 'meta', '_journal.json'))) {
		throw new Error(
			`No migrations found at ${migrationsFolder}. ` +
				'A bundled server cannot derive this path — set DB_MIGRATIONS_DIR to the folder ' +
				'the deployment copied `packages/db/migrations` into.'
		);
	}
	await migrate(database, { migrationsFolder });
}
