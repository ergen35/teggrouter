import { and, eq, isNull, user, userBilling } from '@teggrouter/db';
import { EVENTS } from '@teggrouter/shared';
import type { Database } from '../../db';
import type { Drivers } from '../../drivers';
import { log } from '../../log';
import type { Env } from '../../env';
import type { InngestClient } from '../client';
import { logRunContext } from '../logging';

/**
 * §8.6: at most one email per recharge cycle, even under debits that raced to cross the 90%
 * line at the same time. `sync-usage-events` sends `credit_balance.low` on **every** debit
 * while the balance stays under the threshold — deliberately, since it has no reason to
 * track whether staff already know. The one thing allowed to decide "already sent" is this
 * claim: `UPDATE … WHERE low_balance_alert_sent_at IS NULL … RETURNING`. Zero rows back means
 * another run (or another concurrent debit) claimed it first, and this one does nothing.
 *
 * No Inngest `idempotency` option on the trigger either — that would suppress a *second*,
 * legitimate alert after a top-up re-arms `low_balance_alert_sent_at` (set back to `NULL` by
 * `applySuccessfulPurchase`) within the same 24-hour dedup window Inngest would apply.
 *
 * `event.data` is typed `BasicDataAny` here (measured: `createFunction` does not narrow it to
 * the registered event's schema from the trigger's event name) and is re-validated below.
 */
export function createCheckLowBalanceAndNotify(client: InngestClient, db: Database, env: Env, drivers: Drivers) {
	return client.createFunction(
		{ id: 'check-low-balance-and-notify', retries: 4, triggers: { event: EVENTS.creditBalanceLow.name } },
		async ({ event, runId, attempt }) => {
			logRunContext('check-low-balance-and-notify', runId, attempt);

			const parsed = EVENTS.creditBalanceLow.schema.safeParse(event.data);
			if (!parsed.success) {
				log.error('check_low_balance_unparseable', { issues: parsed.error.issues });
				return;
			}
			const data = parsed.data;

			const [claimed] = await db
				.update(userBilling)
				.set({ lowBalanceAlertSentAt: new Date() })
				.where(and(eq(userBilling.userId, data.user_id), isNull(userBilling.lowBalanceAlertSentAt)))
				.returning({ userId: userBilling.userId });

			if (!claimed) {
				log.info('low_balance_alert_already_claimed', { userId: data.user_id });
				return;
			}

			const [account] = await db
				.select({ email: user.email, name: user.name })
				.from(user)
				.where(eq(user.id, data.user_id))
				.limit(1);

			if (!account) {
				log.error('low_balance_alert_user_missing', { userId: data.user_id });
				return;
			}

			await drivers.email.send({
				to: account.email,
				subject: 'Your teggrouter balance is running low',
				text: [
					`Hi ${account.name},`,
					'',
					`Your credit balance is down to ${data.balance} credits — under 10% of your last top-up (${data.last_purchase_credits} credits).`,
					`Top up at ${env.ORIGIN}/credits/buy to keep your integrations running without interruption.`,
					'',
					'— teggrouter'
				].join('\n')
			});

			log.info('low_balance_alert_sent', { userId: data.user_id, balance: data.balance });
		}
	);
}
