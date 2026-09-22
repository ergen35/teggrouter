import { recordFailedPayment } from '@teggrouter/db';
import { EVENTS } from '@teggrouter/shared';
import type { Database } from '../../db';
import { log } from '../../log';
import type { InngestClient } from '../client';
import { logRunContext } from '../logging';

/**
 * `payment/failed` → a row in `credit_purchases`, never a debit or a credit. `/admin/payments`
 * already filters these out of the default view, and it is what answers a "I paid and got
 * nothing" support ticket without anyone having to ask DodoPayments directly.
 *
 * No email, no notification: a declined or cancelled payment is not news the account holder
 * needs pushed at them, and DodoPayments' own checkout UI already told them it failed.
 */
export function createRecordFailedPayment(client: InngestClient, db: Database) {
	return client.createFunction(
		{ id: 'record-failed-payment', retries: 4, triggers: { event: EVENTS.paymentFailed.name } },
		async ({ event, runId, attempt }) => {
			logRunContext('record-failed-payment', runId, attempt);

			const parsed = EVENTS.paymentFailed.schema.safeParse(event.data);
			if (!parsed.success) {
				log.error('record_failed_payment_unparseable', { issues: parsed.error.issues });
				return;
			}
			const data = parsed.data;

			if (!data.credits) {
				// Should not happen — the webhook route already resolved the pack before
				// emitting this event — but the column this would write to has a `> 0` CHECK,
				// and a row that cannot satisfy it is a row not worth half-inserting.
				log.error('record_failed_payment_no_credits', { dodoPaymentId: data.dodo_payment_id });
				return;
			}

			await recordFailedPayment(db, {
				userId: data.user_id,
				dodoPaymentId: data.dodo_payment_id,
				amountCents: data.amount_cents,
				credits: data.credits
			});

			log.info('payment_failure_recorded', {
				dodoPaymentId: data.dodo_payment_id,
				errorCode: data.error_code,
				userId: data.user_id
			});
		}
	);
}
