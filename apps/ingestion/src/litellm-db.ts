import postgres from 'postgres';
import type { Env } from './env';

export type LiteLlmDb = ReturnType<typeof postgres>;

/**
 * LiteLLM's own database, read-only from here — this service does not own that schema (Prisma
 * migrates it, on the proxy's own boot), so raw SQL rather than a Drizzle client with no
 * generated types to match against. `reconcile-spend-logs` (Étape 3.6) is the only consumer
 * today, reading `"LiteLLM_SpendLogs"` directly.
 *
 * **Measured (Étape 5bis, second pass), load-bearing for that function**: the table's own
 * `request_id` column holds the *upstream's* response id, never LiteLLM's `litellm_call_id` —
 * the value this platform actually keys `usage_events.request_id` on lives at
 * `metadata->>'litellm_call_id'` (jsonb) instead. Any query against this table that needs to
 * match a request must go through that path, not the `request_id` column.
 *
 * `max: 2` — this service only ever runs the reconciliation cron against this database, never
 * a request-path query; a small pool bounds it deliberately rather than defaulting to
 * `postgres`'s own default of 10.
 */
export function connectLiteLlmDb(env: Env): LiteLlmDb {
	return postgres(env.LITELLM_DATABASE_URL, { max: 2 });
}
