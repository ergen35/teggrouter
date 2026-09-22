import Decimal from 'decimal.js';
import { NonRetriableError } from 'inngest';
import { dec, EVENTS } from '@teggrouter/shared';
import { recordUsage } from '../../billing/record-usage';
import type { Database } from '../../db';
import type { Drivers } from '../../drivers';
import { log } from '../../log';
import { eventTypes, type InngestClient } from '../client';
import { logRunContext } from '../logging';

/**
 * The debit path. Triggered by `litellm/request.completed` — from `POST /litellm/usage`
 * (source `"callback"`) or, once §3.6 ships, from `reconcile-spend-logs` (source
 * `"reconciliation"`). Retried by Inngest on failure: `recordUsage`'s unique constraint on
 * `usage_events.request_id` makes a retry a no-op rather than a second debit, so retrying
 * the whole function — not wrapping the transaction in a `step` — is enough.
 *
 * `retries: 4` (Inngest's default) rather than `0`: a transient DB blip must not turn into
 * an unbilled request when the next attempt would have succeeded. A permanent failure (the
 * account genuinely doesn't exist) throws `NonRetriableError` from `recordUsage` and skips
 * retries entirely — see `alert-on-function-failure`, which names this function specifically
 * so that failure reaches staff as "UNBILLED request …".
 *
 * `event.data` is typed `BasicDataAny` here (measured: `createFunction` does not narrow it to
 * the registered event's schema from the trigger's event name), so it is re-validated against
 * the real schema before anything downstream — including the debit itself — treats it as
 * shaped data. A malformed event reaching this far is itself the anomaly worth failing loudly
 * on: `NonRetriableError` skips retries a schema mismatch could never survive anyway.
 */
export function createSyncUsageEvents(client: InngestClient, db: Database, drivers: Drivers) {
	return client.createFunction(
		{ id: 'sync-usage-events', retries: 4, triggers: { event: EVENTS.requestCompleted.name } },
		async ({ event, runId, attempt }) => {
			logRunContext('sync-usage-events', runId, attempt);

			const parsed = EVENTS.requestCompleted.schema.safeParse(event.data);
			if (!parsed.success) {
				log.error('sync_usage_events_unparseable', { issues: parsed.error.issues });
				throw new NonRetriableError('litellm/request.completed event failed schema validation');
			}
			const data = parsed.data;

			const result = await recordUsage(db, data);

			if (result.outcome === 'duplicate') {
				log.info('usage_event_duplicate', { requestId: data.request_id });
				return;
			}

			for (const alert of result.alerts) {
				log.error('usage_event_anomaly', { requestId: data.request_id, alert });
				await drivers.telegram.send(alert);
			}

			if (result.lowBalance) {
				// No dedup id: `check-low-balance-and-notify` (§8.6) is what must send at most
				// one email per recharge cycle, and it does that with its own claim-then-send
				// update on `low_balance_alert_sent_at` — sending this event again on every
				// subsequent debit while the balance stays low is expected, not a bug to guard
				// against here.
				await client.send(
					eventTypes.creditBalanceLow.create({
						user_id: result.userId,
						balance: result.lowBalance.balance,
						last_purchase_credits: result.lowBalance.lastPurchaseCredits,
						threshold: dec(new Decimal(result.lowBalance.lastPurchaseCredits).mul('0.1')),
						request_id: data.request_id
					})
				);
			}

			log.info('usage_event_recorded', {
				requestId: data.request_id,
				usageEventId: String(result.usageEventId),
				billed: result.costCredits !== null
			});
		}
	);
}
