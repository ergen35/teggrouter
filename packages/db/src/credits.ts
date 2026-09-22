import { eq, sql } from 'drizzle-orm';
import type { Database } from './index';
import { creditPurchases, userBilling } from './schema/credits';

export type PurchaseInput = {
	userId: string;
	/** The processor's own identifier. Unique, so a redelivered webhook cannot credit twice. */
	dodoPaymentId: string;
	amountCents: number;
	credits: string;
};

export type PurchaseResult = { applied: boolean; purchaseId: string | null };

/**
 * Records a successful purchase and credits the balance, in one transaction.
 *
 * Lives in the package because two services need it and it must not drift: the web app runs
 * it for a locally-driven purchase, and the ingestion service runs it from the DodoPayments
 * webhook. Two implementations of the money path is one too many.
 *
 * Idempotent by construction. The unique constraint on `dodo_payment_id` decides; a second
 * delivery of the same payment returns `applied: false` and changes nothing. Webhooks are
 * delivered at-least-once, so this is the normal case, not the exceptional one.
 *
 * The one row it *does* overwrite is a `failed` one for the same payment. DodoPayments
 * documents out-of-order delivery, so a decline followed by a retry that succeeds can arrive
 * the wrong way round; without this the unique column would hold a `failed` row forever and
 * the customer would have paid for nothing. `status = 'failed'` in the WHERE clause is what
 * keeps it from touching an already-succeeded purchase.
 */
export async function applySuccessfulPurchase(
	database: Database,
	input: PurchaseInput
): Promise<PurchaseResult> {
	return database.transaction(async (tx) => {
		const inserted = await tx
			.insert(creditPurchases)
			.values({
				userId: input.userId,
				dodoPaymentId: input.dodoPaymentId,
				amountCents: input.amountCents,
				creditsGranted: input.credits,
				status: 'succeeded',
				completedAt: new Date()
			})
			.onConflictDoUpdate({
				target: creditPurchases.dodoPaymentId,
				set: {
					userId: input.userId,
					amountCents: input.amountCents,
					creditsGranted: input.credits,
					status: 'succeeded',
					completedAt: new Date()
				},
				setWhere: eq(creditPurchases.status, 'failed')
			})
			.returning({ id: creditPurchases.id });

		if (inserted.length === 0) return { applied: false, purchaseId: null };

		await tx
			.update(userBilling)
			.set({
				// Arithmetic in SQL: reading the balance into JS and writing it back loses an
				// update the moment two payments for one account land together.
				balance: sql`${userBilling.balance} + ${input.credits}`,
				lastPurchaseCredits: input.credits,
				// A fresh top-up re-arms the low-balance alert (§8.6).
				lowBalanceAlertSentAt: null,
				updatedAt: new Date()
			})
			.where(eq(userBilling.userId, input.userId));

		return { applied: true, purchaseId: inserted[0].id };
	});
}

export type FailedPurchaseInput = {
	/** `null` when the webhook's metadata never named an account (§3.5) — the row is still
	 * worth keeping, already filtered out of `/admin/payments`, and is what answers a "I
	 * paid and got nothing" ticket even when nothing else identifies the payer. */
	userId: string | null;
	dodoPaymentId: string;
	amountCents: number;
	/** The pack's *nominal* credit value — never granted, but `credit_purchases_credits_positive_check`
	 * requires a positive number here regardless of outcome, and `getBalanceHistory` reads it
	 * to show what a "Purchase (failed)" row would have been worth. */
	credits: string;
};

/**
 * Records a failed or cancelled payment. Never touches `user_billing` — nothing was paid, so
 * nothing is credited. `ON CONFLICT DO NOTHING`: a redelivery of the same failure writes
 * nothing twice, and — the one case worth naming — a `succeeded` row for the same
 * `dodo_payment_id` that arrived first (out-of-order delivery, §3.5) is never overwritten by
 * a `failed` one that shows up after it.
 */
export async function recordFailedPayment(database: Database, input: FailedPurchaseInput): Promise<void> {
	await database
		.insert(creditPurchases)
		.values({
			userId: input.userId,
			dodoPaymentId: input.dodoPaymentId,
			amountCents: input.amountCents,
			creditsGranted: input.credits,
			status: 'failed'
		})
		.onConflictDoNothing({ target: creditPurchases.dodoPaymentId });
}
