import { reconcileSpendLogs } from '../../billing/reconcile-spend-logs';
import type { Database } from '../../db';
import type { Drivers } from '../../drivers';
import type { LiteLlmDb } from '../../litellm-db';
import type { InngestClient } from '../client';
import { logRunContext } from '../logging';

/**
 * Two functions, not one function with two `triggers` entries: the plan's own sketch (§3.6)
 * describes a single `reconcile-spend-logs` on two crons with two different window sizes, but
 * which cron actually fired is read from a cron-triggered event's `event.data.cron` — a field
 * the SDK's types do not expose (`event.data` is `BasicDataAny` here regardless, per the note
 * on `sync-usage-events`) and this codebase has no way to verify without a live Inngest Cloud
 * account. Getting that branch wrong would silently run the wrong window forever — the wrong
 * kind of bug to accept on faith for money-adjacent code. Two separately named, separately
 * retried functions sharing one implementation (`reconcileSpendLogs`) says the same thing
 * without depending on it.
 */
export function createReconcileSpendLogs(client: InngestClient, db: Database, litellmDb: LiteLlmDb, drivers: Drivers) {
	return client.createFunction(
		{ id: 'reconcile-spend-logs', retries: 2, singleton: { mode: 'skip' }, triggers: [{ cron: '*/10 * * * *' }] },
		async ({ runId, attempt }) => {
			logRunContext('reconcile-spend-logs', runId, attempt);
			await reconcileSpendLogs(db, litellmDb, drivers, 6);
		}
	);
}

/** The nightly deep pass — long enough to catch a gap the frequent 6h window would miss if
 * the service were down (or reconciliation itself failing) for the better part of a day. */
export function createReconcileSpendLogsNightly(
	client: InngestClient,
	db: Database,
	litellmDb: LiteLlmDb,
	drivers: Drivers
) {
	return client.createFunction(
		{
			id: 'reconcile-spend-logs-nightly',
			retries: 2,
			singleton: { mode: 'skip' },
			triggers: [{ cron: '20 4 * * *' }]
		},
		async ({ runId, attempt }) => {
			logRunContext('reconcile-spend-logs-nightly', runId, attempt);
			await reconcileSpendLogs(db, litellmDb, drivers, 48);
		}
	);
}
