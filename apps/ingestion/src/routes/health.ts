import { Elysia } from 'elysia';
import { latestBillingPricing } from '@teggrouter/db';
import type { Database } from '../db';

/**
 * `/health` — liveness. Answers as soon as the process is up; never touches the database, so
 * a slow or unreachable Postgres can't make an otherwise-healthy process look dead.
 *
 * `/health/ready` — readiness. Fails until `billing_pricing` has at least one row: without a
 * grid, `_check_balance` in `custom_callbacks.py` returns 503 to every request anyway, so
 * this service reporting "ready" before that row exists would be a readiness probe lying
 * about the one thing it exists to report.
 */
export function healthRoutes(db: Database) {
	return new Elysia()
		.get('/health', () => ({ status: 'ok' }))
		.get('/health/ready', async ({ status }) => {
			try {
				const pricing = await latestBillingPricing(db);
				if (!pricing) {
					return status(503, { status: 'not_ready', reason: 'billing_pricing is empty' });
				}
				return { status: 'ready' };
			} catch {
				return status(503, { status: 'not_ready', reason: 'database unreachable' });
			}
		});
}
