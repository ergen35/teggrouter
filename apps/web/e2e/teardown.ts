import { billingPricing, createDb, like, or, user } from '@teggrouter/db';
import { requireEnv } from './env';

/**
 * Removes what the suite created. Every e2e address ends in `.test`, a TLD reserved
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

	/*
	 * `billing_pricing` is append-only (schema/billing.ts) — nothing else in the app ever
	 * deletes a row here, so a run's own versions have to be swept explicitly or the pricing
	 * history every admin reads afterwards accumulates one `e2e-…` row per run forever. The
	 * seeded row from migration 0003 and anything a real admin wrote never match this prefix.
	 */
	await db.delete(billingPricing).where(like(billingPricing.note, 'e2e-%'));
}
