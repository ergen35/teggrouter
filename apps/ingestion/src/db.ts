import { createDb, type Database } from '@teggrouter/db';
import type { Env } from './env';

export type { Database } from '@teggrouter/db';

/**
 * The app database — schema and migrations owned by `apps/web` (§2). This service reads and
 * writes rows through the same Drizzle client `@teggrouter/db` gives every consumer, but
 * never calls `runMigrations`: two services racing to apply the same migration on boot is
 * exactly the kind of coordination problem a single owner avoids by construction.
 */
export function connectAppDb(env: Env): Database {
	return createDb(env.DATABASE_URL);
}
