import { desc, providerHealthChecks, sql } from '@teggrouter/db';
import { eventIds } from '@teggrouter/shared';
import type { Database } from '../../db';
import type { Env } from '../../env';
import { log } from '../../log';
import { eventTypes, type InngestClient } from '../client';
import { logRunContext } from '../logging';

/** §8.1ter: reachability only, never per-model — LiteLLM's own `/health` costs a real
 * inference per configured model, which under tier pricing is money spent watching
 * ourselves. A plain `GET` against the provider's own status endpoint costs nothing. */
const TIMEOUT_MS = 10_000;
/** Consecutive failures before an incident is confirmed, matching the recovery symmetry
 * below — three data points, not one flaky tick, is what makes both directions worth an
 * alert instead of noise (§3.6). */
const K = 3;

async function probe(env: Env): Promise<{ isAvailable: boolean; latencyMs: number; httpStatus: number | null }> {
	const started = performance.now();
	try {
		const response = await fetch(env.PROVIDER_HEALTH_URL!, { signal: AbortSignal.timeout(TIMEOUT_MS) });
		return { isAvailable: response.ok, latencyMs: Math.round(performance.now() - started), httpStatus: response.status };
	} catch {
		return { isAvailable: false, latencyMs: Math.round(performance.now() - started), httpStatus: null };
	}
}

/** How many of the most recent checks, starting from `rows[0]`, are consecutive failures. */
function leadingFailureStreak(rows: { isAvailable: boolean }[]): number {
	let count = 0;
	for (const row of rows) {
		if (row.isAvailable) break;
		count++;
	}
	return count;
}

/**
 * Finds when the failing streak that just ended actually began — the earliest failing check
 * newer than the most recent success *before* `beforeCheckedAt`. Only called from the
 * `recovered` branch: a streak that could be far longer than the small `K+1` window this
 * function otherwise works from, so `downtime_seconds` needs the real start, not an
 * approximation from what happens to still be in that window. `checked_at < beforeCheckedAt`
 * excludes the recovering check itself — without it, the just-inserted success would be its
 * own "most recent success", and the query would find no failure newer than itself.
 */
async function incidentStart(db: Database, beforeCheckedAt: Date): Promise<Date> {
	// `::timestamptz`, not a raw Date: postgres-js's own driver serialises a bound parameter
	// as a string, and a `Date` embedded straight into a `sql` template throws at bind time
	// (the same bug already fixed once in `record-usage.ts`'s `lastUsedAt` update).
	const before = beforeCheckedAt.toISOString();
	const rows = await db.execute<{ checked_at: Date }>(sql`
		select checked_at from provider_health_checks
		where is_available = false
			and checked_at < ${before}::timestamptz
			and checked_at > coalesce(
				(select max(checked_at) from provider_health_checks
					where is_available = true and checked_at < ${before}::timestamptz),
				'-infinity'
			)
		order by checked_at asc
		limit 1
	`);
	// A raw `db.execute()` result is not schema-mapped the way `.select()` is — `checked_at`
	// arrives as whatever the driver gives a `timestamptz` back as (measured: a string, not a
	// `Date`, despite the type parameter above claiming otherwise), so it is parsed explicitly
	// rather than trusted.
	return rows[0]?.checked_at ? new Date(rows[0].checked_at) : beforeCheckedAt;
}

/**
 * `singleton: skip` — a tick that is still running when the next one fires is dropped rather
 * than queued, matching `retries: 0`: the next tick five minutes later is the retry, and two
 * overlapping runs would double-insert and could each see a different, inconsistent streak.
 */
export function createCheckProviderHealth(client: InngestClient, db: Database, env: Env) {
	return client.createFunction(
		{
			id: 'check-provider-health',
			retries: 0,
			singleton: { mode: 'skip' },
			triggers: [{ cron: '*/5 * * * *' }]
		},
		async ({ runId, attempt }) => {
			logRunContext('check-provider-health', runId, attempt);

			if (!env.PROVIDER_HEALTH_URL) {
				log.info('check_provider_health_unconfigured', {});
				return;
			}

			const result = await probe(env);

			await db.insert(providerHealthChecks).values({
				isAvailable: result.isAvailable,
				latencyMs: result.latencyMs
			});

			// K+1 rows, newest first: enough to see both the current tick and whether it just
			// crossed a threshold, without scanning an incident of unbounded length.
			const recent = await db
				.select({ checkedAt: providerHealthChecks.checkedAt, isAvailable: providerHealthChecks.isAvailable })
				.from(providerHealthChecks)
				.orderBy(desc(providerHealthChecks.checkedAt))
				.limit(K + 1);

			if (!result.isAvailable) {
				const failingStreak = leadingFailureStreak(recent);
				// Exactly K, and the row right before this streak was healthy (or does not exist
				// yet): the one tick that crosses the threshold. A streak already past K on a
				// previous tick must not alert again.
				const freshCrossing = failingStreak === K && (recent.length <= K || recent[K].isAvailable);
				if (freshCrossing) {
					// The streak is exactly K by definition here — its start is simply the
					// oldest of those K checks, already in hand, no query needed.
					const since = recent[K - 1].checkedAt;
					log.error('provider_unhealthy', { since: since.toISOString(), consecutiveFailures: K });
					await client.send(
						eventTypes.providerUnhealthy.create(
							{
								since: since.toISOString(),
								consecutive_failures: K,
								last_http_status: result.httpStatus,
								last_error: result.httpStatus === null ? 'FetchError' : null
							},
							{ id: eventIds.providerUnhealthy(since.toISOString()) }
						)
					);
				}
				return;
			}

			// Recovered: the current check succeeded, and the K checks immediately before it
			// (positions 1..K, excluding the current one at position 0) were all failures.
			const priorK = recent.slice(1, K + 1);
			if (priorK.length === K && priorK.every((r) => !r.isAvailable)) {
				const recoveredAt = recent[0].checkedAt;
				const since = await incidentStart(db, recoveredAt);
				const downtimeSeconds = Math.max(0, Math.round((recoveredAt.getTime() - since.getTime()) / 1000));
				log.info('provider_recovered', { since: since.toISOString(), downtimeSeconds });
				await client.send(
					eventTypes.providerRecovered.create(
						{ since: since.toISOString(), recovered_at: recoveredAt.toISOString(), downtime_seconds: downtimeSeconds },
						{ id: eventIds.providerRecovered(since.toISOString()) }
					)
				);
			}
		}
	);
}
