import { createDb, like, or, user } from '@teggrouter/db';
import { requireEnv } from './env';

/**
 * Removes the accounts the suite created. Every e2e address ends in `.test`, a TLD reserved
 * by RFC 2606 precisely so it can never belong to anyone. Without this the database
 * accumulates one account per run forever.
 */
export default async function teardown() {
	// Not `if (!url) return`, which is what this used to do: the suite reported a clean run while
	// leaving every account it created in the database.
	const db = createDb(requireEnv('DATABASE_URL'));
	await db
		.delete(user)
		.where(or(like(user.email, '%@example.test'), like(user.email, '%@test.invalid')));
}
