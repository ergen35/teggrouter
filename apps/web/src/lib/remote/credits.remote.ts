import { error } from '@sveltejs/kit';
import { query } from '$app/server';
import { getRequestEvent } from '$app/server';
import { z } from 'zod';
import { and, creditAdjustments, creditPurchases, desc, eq, gt, userBilling } from '@teggrouter/db';
import { db } from '#lib/server/db';

/** Remote functions run outside the route's guards, so each one re-establishes who is asking. */
function requireUserId(): string {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Sign in first');
	if (locals.user.banned) error(403, 'Account suspended');
	return locals.user.id;
}

export const getBalance = query(async () => {
	const userId = requireUserId();

	const [row] = await db
		.select({
			balance: userBilling.balance,
			lastPurchaseCredits: userBilling.lastPurchaseCredits,
			alertSentAt: userBilling.lowBalanceAlertSentAt
		})
		.from(userBilling)
		.where(eq(userBilling.userId, userId))
		.limit(1);

	// A user created before the billing hook existed has no row; zero is the honest answer.
	return row ?? { balance: '0', lastPurchaseCredits: null, alertSentAt: null };
});

export type Movement = {
	id: string;
	kind: 'purchase' | 'adjustment';
	label: string;
	amount: string;
	at: Date;
	detail: string | null;
};

const ADJUSTMENT_LABELS: Record<string, string> = {
	gift: 'Gift',
	bonus: 'Bonus',
	reconciliation: 'Reconciliation',
	correction: 'Correction'
};

/**
 * Purchases and admin adjustments in one list, newest first (§7.2).
 *
 * Two queries merged in memory rather than a SQL UNION: the columns differ in meaning, not
 * just in name, and an account has tens of these rather than thousands. If that stops being
 * true this becomes a real UNION with keyset pagination.
 */
export const getBalanceHistory = query(async (): Promise<Movement[]> => {
	const userId = requireUserId();

	const [purchases, adjustments] = await Promise.all([
		db
			.select({
				id: creditPurchases.id,
				credits: creditPurchases.creditsGranted,
				amountCents: creditPurchases.amountCents,
				status: creditPurchases.status,
				completedAt: creditPurchases.completedAt,
				createdAt: creditPurchases.createdAt
			})
			.from(creditPurchases)
			.where(eq(creditPurchases.userId, userId))
			.orderBy(desc(creditPurchases.createdAt))
			.limit(100),
		db
			.select({
				id: creditAdjustments.id,
				amount: creditAdjustments.amount,
				label: creditAdjustments.label,
				reason: creditAdjustments.reason,
				createdAt: creditAdjustments.createdAt
			})
			.from(creditAdjustments)
			.where(eq(creditAdjustments.userId, userId))
			.orderBy(desc(creditAdjustments.createdAt))
			.limit(100)
	]);

	const movements: Movement[] = [
		...purchases.map((p) => ({
			id: p.id,
			kind: 'purchase' as const,
			label: p.status === 'succeeded' ? 'Purchase' : `Purchase (${p.status})`,
			amount: p.credits,
			at: p.completedAt ?? p.createdAt,
			detail: `$${(p.amountCents / 100).toLocaleString('en-US')}`
		})),
		...adjustments.map((a) => ({
			id: a.id,
			kind: 'adjustment' as const,
			label: ADJUSTMENT_LABELS[a.label] ?? a.label,
			amount: a.amount,
			at: a.createdAt,
			// The reason is mandatory on an adjustment precisely so it can be shown here.
			detail: a.reason
		}))
	];

	return movements.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 100);
});

export type PurchaseStatus = 'credited' | 'failed' | 'pending';

/**
 * Polled by the `/credits` return page after a DodoPayments checkout (§3.5) — the webhook
 * that actually credits the account arrives on its own schedule, seconds after the browser
 * does. `since` (a client-supplied epoch ms, stamped by `initiatePurchase` right before
 * building the checkout session) is what tells *this* purchase apart from an older one
 * already in the account's history; a 5-second grace window absorbs ordinary clock drift
 * between this server and Postgres's own `now()`, which is what stamps `created_at`.
 *
 * `'pending'` covers both "no row yet" and a `credit_purchases.status` this type does not
 * otherwise name — the row can only ever be `succeeded` or `failed` once written, so nothing
 * else reaches here in practice.
 */
export const getPurchaseStatus = query(
	z.number().int().positive(),
	async (since): Promise<PurchaseStatus> => {
		const userId = requireUserId();

		const [row] = await db
			.select({ status: creditPurchases.status })
			.from(creditPurchases)
			.where(
				and(
					eq(creditPurchases.userId, userId),
					gt(creditPurchases.createdAt, new Date(since - 5000))
				)
			)
			.orderBy(desc(creditPurchases.createdAt))
			.limit(1);

		if (!row) return 'pending';
		if (row.status === 'succeeded') return 'credited';
		if (row.status === 'failed') return 'failed';
		return 'pending';
	}
);
