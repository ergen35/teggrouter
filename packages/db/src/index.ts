import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export * from './schema';
export * as schema from './schema';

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
 * Drizzle's `migrate()` resolves a relative `migrationsFolder` against `process.cwd()`,
 * which is not where this package lives once the app runs from its build output.
 */
export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));
