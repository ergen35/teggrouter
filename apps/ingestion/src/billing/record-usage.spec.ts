import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'bun:test';
import { billingPricing, desc, eq, litellmKeys, userBilling, usageEvents } from '@teggrouter/db';
import { creditsFor, type EventData } from '@teggrouter/shared';
import { createTestUser, testDb } from '../../test/setup';
import { recordUsage } from './record-usage';

async function latestGrid() {
	const [row] = await testDb
		.select({ id: billingPricing.id, saleTiers: billingPricing.saleTiers })
		.from(billingPricing)
		.orderBy(desc(billingPricing.createdAt), desc(billingPricing.id))
		.limit(1);

	if (!row) {
		throw new Error(
			'No billing_pricing row in this test database. Run `bun run db:seed` (packages/db) ' +
				'against it first, or insert one directly — record-usage needs a real grid to price against.'
		);
	}
	return row;
}

async function createTestKey(userId: string): Promise<string> {
	const keyAlias = `tr_${randomUUID()}`;
	await testDb.insert(litellmKeys).values({ userId, litellmKeyId: keyAlias, name: 'test key', keyPrefix: 'sk-tgr_test' });
	return keyAlias;
}

function buildEvent(overrides: Partial<EventData<'requestCompleted'>> & { key_alias: string }): EventData<'requestCompleted'> {
	return {
		request_id: `req-${randomUUID()}`,
		response_id: null,
		model: 'test-model',
		user_id: null,
		status: 'success',
		usage: { input_tokens: 400, output_tokens: 100, total_tokens: 500, tool_usage: [] },
		tool_usage_known: true,
		normalized: { prompt_tokens: 400, completion_tokens: 100, total_tokens: 500 },
		latency_ms: 1000,
		ttft_ms: 200,
		started_at: new Date().toISOString(),
		source: 'callback',
		error: null,
		...overrides
	};
}

describe('recordUsage', () => {
	test('debits the account for a billable request, at the grid rate for its token count', async () => {
		const grid = await latestGrid();
		const { id: userId } = await createTestUser();
		await testDb.insert(userBilling).values({ userId, balance: '1000' });
		const keyAlias = await createTestKey(userId);

		const requestId = `req-${randomUUID()}`;
		const result = await recordUsage(testDb, buildEvent({ key_alias: keyAlias, request_id: requestId }));

		expect(result.outcome).toBe('recorded');
		if (result.outcome !== 'recorded') return;

		expect(result.userId).toBe(userId);
		expect(result.costCredits).toBe(creditsFor(500, grid.saleTiers));
		expect(result.alerts).toEqual([]);

		const [row] = await testDb.select().from(usageEvents).where(eq(usageEvents.requestId, requestId)).limit(1);
		expect(row?.status).toBe('success');
		expect(row?.totalTokens).toBe(500);
		expect(row?.pricingId).toBe(grid.id);
	});

	test('is idempotent: a replayed request_id neither debits again nor re-raises alerts', async () => {
		const { id: userId } = await createTestUser();
		await testDb.insert(userBilling).values({ userId, balance: '1000' });
		const keyAlias = await createTestKey(userId);
		const event = buildEvent({ key_alias: keyAlias });

		const first = await recordUsage(testDb, event);
		expect(first.outcome).toBe('recorded');

		const second = await recordUsage(testDb, event);
		expect(second.outcome).toBe('duplicate');

		const [billing] = await testDb.select({ balance: userBilling.balance }).from(userBilling).where(eq(userBilling.userId, userId));
		const grid = await latestGrid();
		const cost = creditsFor(500, grid.saleTiers);
		expect(billing?.balance).toBe(`${(1000 - Number(cost)).toFixed(6)}`);
	});

	test('falls back to the event\'s own user_id and alerts when key_alias is unknown', async () => {
		const { id: userId } = await createTestUser();
		await testDb.insert(userBilling).values({ userId, balance: '1000' });

		const result = await recordUsage(testDb, buildEvent({ key_alias: `tr_${randomUUID()}`, user_id: userId }));

		expect(result.outcome).toBe('recorded');
		if (result.outcome !== 'recorded') return;
		expect(result.userId).toBe(userId);
		expect(result.alerts.some((a) => a.includes('unknown key_alias'))).toBe(true);
	});

	test('litellm_keys.user_id is authoritative over a disagreeing event.user_id', async () => {
		const { id: keyOwner } = await createTestUser();
		const { id: impersonated } = await createTestUser();
		await testDb.insert(userBilling).values({ userId: keyOwner, balance: '1000' });
		const keyAlias = await createTestKey(keyOwner);

		const result = await recordUsage(testDb, buildEvent({ key_alias: keyAlias, user_id: impersonated }));

		expect(result.outcome).toBe('recorded');
		if (result.outcome !== 'recorded') return;
		expect(result.userId).toBe(keyOwner);
		expect(result.alerts.some((a) => a.includes('claims user'))).toBe(true);
	});

	test('crosses the low-balance threshold and reports it in the same write as the debit', async () => {
		const { id: userId } = await createTestUser();
		await testDb.insert(userBilling).values({ userId, balance: '1000', lastPurchaseCredits: '10000' });
		const keyAlias = await createTestKey(userId);

		const result = await recordUsage(testDb, buildEvent({ key_alias: keyAlias }));

		expect(result.outcome).toBe('recorded');
		if (result.outcome !== 'recorded') return;
		expect(result.lowBalance).not.toBeNull();
		expect(result.lowBalance?.lastPurchaseCredits).toBe('10000.000000');
	});

	test('does not report a low balance when the account has never purchased', async () => {
		const { id: userId } = await createTestUser();
		await testDb.insert(userBilling).values({ userId, balance: '1' });
		const keyAlias = await createTestKey(userId);

		const result = await recordUsage(testDb, buildEvent({ key_alias: keyAlias }));

		expect(result.outcome).toBe('recorded');
		if (result.outcome !== 'recorded') return;
		expect(result.lowBalance).toBeNull();
	});
});
