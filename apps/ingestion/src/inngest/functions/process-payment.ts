import { applySuccessfulPurchase, eq, sql, user } from '@teggrouter/db';
import { EVENTS, packById } from '@teggrouter/shared';
import type { Database } from '../../db';
import type { Drivers } from '../../drivers';
import { log } from '../../log';
import type { InngestClient } from '../client';
import { logRunContext } from '../logging';

/**
 * `payment/succeeded` → credit the account, then tell the person. `applySuccessfulPurchase`
 * (`@teggrouter/db`) is the one function both this and the web app's local driver call — the
 * money-moving statement is not duplicated here, only what happens after it.
 *
 * `applied: false` — a redelivered webhook, or one that lost a race with an earlier delivery
 * of the same `dodo_payment_id` — stops everything below it. The receipt and the bell
 * notification are for the delivery that actually moved the balance, not for every retry.
 */
export function createProcessPayment(client: InngestClient, db: Database, drivers: Drivers) {
	return client.createFunction(
		{ id: 'process-payment', retries: 4, triggers: { event: EVENTS.paymentSucceeded.name } },
		async ({ event, runId, attempt }) => {
			logRunContext('process-payment', runId, attempt);

			const parsed = EVENTS.paymentSucceeded.schema.safeParse(event.data);
			if (!parsed.success) {
				log.error('process_payment_unparseable', { issues: parsed.error.issues });
				return;
			}
			const data = parsed.data;

			const result = await applySuccessfulPurchase(db, {
				userId: data.user_id,
				dodoPaymentId: data.dodo_payment_id,
				amountCents: data.amount_cents,
				credits: data.credits
			});

			if (!result.applied) {
				log.info('payment_already_applied', { dodoPaymentId: data.dodo_payment_id });
				return;
			}

			const pack = packById(data.pack_id);
			const [account] = await db.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, data.user_id)).limit(1);

			// The row is credited either way — a missing account (deleted between checkout and
			// webhook, however unlikely) loses the receipt, never the balance already applied.
			if (account) {
				await drivers.email.send({
					to: account.email,
					subject: 'Your teggrouter receipt',
					text: [
						`Hi ${account.name},`,
						'',
						`Thanks for your purchase — $${(data.amount_cents / 100).toFixed(2)} for ${data.credits} credits${pack ? ` (${pack.id} pack)` : ''}.`,
						'Your balance has been updated.',
						'',
						'— teggrouter'
					].join('\n')
				});
			} else {
				log.error('process_payment_user_missing_for_receipt', { userId: data.user_id, purchaseId: result.purchaseId });
			}

			// `WHERE NOT EXISTS` rather than trusting `result.applied` alone: it is the
			// notification table's own guarantee, independent of whatever guaranteed
			// `applied: true` above — belt and braces on the one write in this function that
			// has no unique constraint of its own to fall back on.
			await db.execute(sql`
				insert into user_notifications (user_id, type, title, body, related_id)
				select ${data.user_id}, 'purchase_confirmation', 'Purchase confirmed',
					${`${data.credits} credits added to your balance.`}, ${result.purchaseId}
				where not exists (
					select 1 from user_notifications where related_id = ${result.purchaseId} and type = 'purchase_confirmation'
				)
			`);

			log.info('payment_processed', { userId: data.user_id, purchaseId: result.purchaseId, credits: data.credits });
		}
	);
}
