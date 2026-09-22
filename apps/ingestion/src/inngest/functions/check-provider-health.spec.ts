import { InngestTestEngine } from '@inngest/test';
import { beforeEach, describe, expect, test } from 'bun:test';
import { http, HttpResponse } from 'msw';
import { providerHealthChecks } from '@teggrouter/db';
import { mswServer, testDb } from '../../../test/setup';
import { createInngestClient } from '../client';
import { loadEnv } from '../../env';
import { createCheckProviderHealth } from './check-provider-health';

const HEALTH_URL = 'https://fake-provider.invalid/health';

const env = loadEnv({
	DATABASE_URL: process.env.DATABASE_URL,
	LITELLM_DATABASE_URL: 'postgresql://x:x@localhost:5432/x',
	ORIGIN: 'http://localhost:5173',
	INGESTION_USAGE_TOKEN: 'x'.repeat(32),
	INNGEST_DEV: '1',
	PROVIDER_HEALTH_URL: HEALTH_URL
});

const client = createInngestClient(env);
const fn = createCheckProviderHealth(client, testDb, env);

async function tick(): Promise<{ name: string; data: unknown }[]> {
	const sent: { name: string; data: unknown }[] = [];
	const originalSend = client.send.bind(client);
	client.send = (async (payload: { name: string; data: unknown }) => {
		sent.push({ name: payload.name, data: payload.data });
		return originalSend(payload);
	}) as typeof client.send;

	await new InngestTestEngine({ function: fn }).execute();
	client.send = originalSend;
	return sent;
}

function mockHealth(ok: boolean) {
	mswServer.use(http.get(HEALTH_URL, () => (ok ? HttpResponse.json({ ok: true }) : HttpResponse.error())));
}

describe('check-provider-health', () => {
	beforeEach(async () => {
		await testDb.delete(providerHealthChecks);
	});

	test('does not alert on the first two failures, alerts on the third, then stays quiet', async () => {
		mockHealth(false);
		expect(await tick()).toEqual([]);
		expect(await tick()).toEqual([]);

		const unhealthy = await tick();
		expect(unhealthy).toHaveLength(1);
		expect(unhealthy[0].name).toBe('provider/unhealthy');
		expect((unhealthy[0].data as { consecutive_failures: number }).consecutive_failures).toBe(3);

		expect(await tick()).toEqual([]);
	});

	test('alerts recovered on the first success after a confirmed outage, then stays quiet', async () => {
		mockHealth(false);
		await tick();
		await tick();
		await tick();

		mockHealth(true);
		const recovered = await tick();
		expect(recovered).toHaveLength(1);
		expect(recovered[0].name).toBe('provider/recovered');

		expect(await tick()).toEqual([]);
	});

	test('a single blip does not alert', async () => {
		mockHealth(false);
		await tick();

		mockHealth(true);
		expect(await tick()).toEqual([]);
	});
});
