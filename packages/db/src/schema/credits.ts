import { relations, sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { user } from '../auth.schema';
import { credits, tstz } from './columns';

/**
 * The user's credit balance, and the state the low-balance alert needs.
 *
 * `balance` is the source of truth, incremented and decremented directly — there is no
 * ledger to sum. Every write must be `SET balance = balance ± $1` so two concurrent
 * requests cannot overwrite each other; reading into the app and writing back loses
 * updates silently.
 *
 * Lives here rather than on `user` because a balance has to be `numeric`, and
 * better-auth's `additionalFields` has no way to express precision and scale.
 */
export const userBilling = pgTable('user_billing', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	balance: credits('balance').notNull().default('0'),
	/**
	 * Credits granted by the most recent successful purchase — the basis for the 90%
	 * threshold (§8.6). NULL means the account has never been topped up (credited only by
	 * an admin adjustment, say), in which case no threshold exists and no alert fires.
	 */
	lastPurchaseCredits: credits('last_purchase_credits'),
	/** Set when the alert goes out, back to NULL on every successful purchase. */
	lowBalanceAlertSentAt: tstz('low_balance_alert_sent_at'),
	updatedAt: tstz('updated_at').defaultNow().notNull()
});

/**
 * A top-up. Written only by the ingestion service, from the DodoPayments webhook.
 *
 * `dodo_payment_id` is unique because webhooks are delivered at-least-once — without the
 * constraint a redelivery credits the account twice.
 */
export const creditPurchases = pgTable(
	'credit_purchases',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		// Nullable: an account deletion detaches the row rather than erasing the payment.
		userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
		dodoPaymentId: text('dodo_payment_id').notNull().unique(),
		amountCents: integer('amount_cents').notNull(),
		creditsGranted: credits('credits_granted').notNull(),
		status: text('status').notNull().default('pending'),
		createdAt: tstz('created_at').defaultNow().notNull(),
		completedAt: tstz('completed_at')
	},
	(t) => [
		index('credit_purchases_user_created_idx').on(t.userId, t.createdAt.desc()),
		check('credit_purchases_status_check', sql`${t.status} in ('pending', 'succeeded', 'failed')`),
		check('credit_purchases_credits_positive_check', sql`${t.creditsGranted} > 0`)
	]
);

/**
 * A manual credit movement made by an admin (§5).
 *
 * `amount` is signed. The spec's "additive only" rule existed to protect a balance that
 * was recomputed from a ledger; with a mutable balance and no recomputation, a correction
 * downwards has to be writable — otherwise an over-credit can never be undone.
 */
export const creditAdjustments = pgTable(
	'credit_adjustments',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
		amount: credits('amount').notNull(),
		label: text('label').notNull(),
		reason: text('reason').notNull(),
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: tstz('created_at').defaultNow().notNull()
	},
	(t) => [
		index('credit_adjustments_user_created_idx').on(t.userId, t.createdAt.desc()),
		check(
			'credit_adjustments_label_check',
			sql`${t.label} in ('gift', 'bonus', 'reconciliation', 'correction')`
		),
		check('credit_adjustments_amount_nonzero_check', sql`${t.amount} <> 0`)
	]
);

// Relations point one way only, from our tables towards `user`. Declaring a second
// `relations(user, …)` here would collide with the generated `userRelations` — Drizzle
// keys relation configs by table, so ours would replace better-auth's and quietly break
// the `joins: true` optimisation. Joining from the user side uses an explicit join.
export const userBillingRelations = relations(userBilling, ({ one }) => ({
	user: one(user, { fields: [userBilling.userId], references: [user.id] })
}));

export const creditPurchasesRelations = relations(creditPurchases, ({ one }) => ({
	user: one(user, { fields: [creditPurchases.userId], references: [user.id] })
}));

export const creditAdjustmentsRelations = relations(creditAdjustments, ({ one }) => ({
	user: one(user, { fields: [creditAdjustments.userId], references: [user.id] }),
	createdByUser: one(user, { fields: [creditAdjustments.createdBy], references: [user.id] })
}));
