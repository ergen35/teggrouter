import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	applySuccessfulPurchase,
	creditPurchases,
	eq,
	like,
	user,
	userBilling
} from '@teggrouter/db';
import { db } from '#lib/server/db';

/**
 * Runs against the real database: this is the money path, and a mock that agrees with the
 * code proves nothing about the unique constraint that actually enforces idempotency.
 * Everything created here is removed afterwards.
 */
describe('applySuccessfulPurchase', () => {
	const userId = `test_${randomUUID()}`;
	const paymentId = `test_${randomUUID()}`;

	beforeAll(async () => {
		await db.insert(user).values({
			id: userId,
			name: 'Purchase Test',
			email: `${userId}@test.invalid`,
			emailVerified: false,
			createdAt: new Date(),
			updatedAt: new Date()
		});
		await db.insert(userBilling).values({ userId });
	});

	afterAll(async () => {
		// Deleting the account only detaches its purchases — `user_id` is `set null` so the
		// accounting record survives. Correct in production, litter in a test.
		await db.delete(creditPurchases).where(like(creditPurchases.dodoPaymentId, 'test\\_%'));
		await db.delete(user).where(eq(user.id, userId));
	});

	it('credits the balance and arms the low-balance alert', async () => {
		const result = await applySuccessfulPurchase(db, {
			userId,
			dodoPaymentId: paymentId,
			amountCents: 2500,
			credits: '6500'
		});

		expect(result.applied).toBe(true);

		const [billing] = await db
			.select()
			.from(userBilling)
			.where(eq(userBilling.userId, userId))
			.limit(1);

		expect(billing.balance).toBe('6500.000000');
		expect(billing.lastPurchaseCredits).toBe('6500.000000');
		expect(billing.lowBalanceAlertSentAt).toBeNull();
	});

	it('ignores a redelivery of the same payment', async () => {
		// Webhooks are delivered at-least-once, so this is the ordinary case rather than an edge.
		const result = await applySuccessfulPurchase(db, {
			userId,
			dodoPaymentId: paymentId,
			amountCents: 2500,
			credits: '6500'
		});

		expect(result.applied).toBe(false);

		const [billing] = await db
			.select()
			.from(userBilling)
			.where(eq(userBilling.userId, userId))
			.limit(1);

		// Still one purchase worth of credits, not two.
		expect(billing.balance).toBe('6500.000000');
	});

	it('adds a second, genuinely different payment', async () => {
		await applySuccessfulPurchase(db, {
			userId,
			dodoPaymentId: `test_${randomUUID()}`,
			amountCents: 10000,
			credits: '33000'
		});

		const [billing] = await db
			.select()
			.from(userBilling)
			.where(eq(userBilling.userId, userId))
			.limit(1);

		expect(billing.balance).toBe('39500.000000');
		// The threshold follows the latest top-up, not the largest or the first.
		expect(billing.lastPurchaseCredits).toBe('33000.000000');
	});
});
