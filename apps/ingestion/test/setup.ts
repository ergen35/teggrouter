import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll } from 'bun:test';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
	createDb,
	creditPurchases,
	inArray,
	like,
	runMigrations,
	user,
	usageEvents,
	type Database
} from '@teggrouter/db';

/**
 * Preloaded for every test file (`bunfig.toml`), so this guard runs before a single query
 * does. `DATABASE_URL` must name a database ending in `_test` — the same account this suite
 * creates and tears down by prefix is exactly what a shared dev or, worse, a production
 * database would also match, and a typo in an exported env var must not be the thing that
 * decides whether a test run wipes real accounts.
 */
function testDatabaseUrl(): string {
	const url = process.env.DATABASE_URL;
	if (!url) throw new Error('DATABASE_URL is not set — point it at a disposable database ending in "_test".');

	const name = new URL(url).pathname.replace(/^\//, '');
	if (!name.endsWith('_test') && process.env.TEST_ALLOW_SHARED_DB !== '1') {
		throw new Error(
			`Refusing to run tests against database "${name}" — its name does not end in "_test". ` +
				'Point DATABASE_URL at a disposable test database, or set TEST_ALLOW_SHARED_DB=1 to run against it anyway.'
		);
	}
	return url;
}

export const testDb: Database = createDb(testDatabaseUrl());

/** One id per test *run*, not per test — every account this run creates carries it, and
 * teardown deletes by matching the prefix, never by tracking individual ids. */
export const RUN_ID = randomUUID().slice(0, 8);

let counter = 0;
const nextId = () => `test-${RUN_ID}-${counter++}`;

export type TestUser = { id: string; email: string };

/** A user row only — no session, no password. Enough for anything that reads `user.id`. */
export async function createTestUser(overrides?: Partial<{ name: string }>): Promise<TestUser> {
	const id = nextId();
	const email = `${id}@example.test`;
	await testDb.insert(user).values({ id, name: overrides?.name ?? 'Test User', email, emailVerified: true });
	return { id, email };
}

/**
 * `usage_events.user_id` and `credit_purchases.user_id` are `ON DELETE SET NULL`, not
 * cascade — deliberately, so deleting an account never erases the billing history it left
 * behind (§5). That is exactly the property that would otherwise leak between test runs: a
 * user deleted last would nullify these rows rather than remove them, and a `_test` database
 * would accumulate one orphaned row per test forever. Deleted explicitly, by user id, before
 * the user itself goes — everything else really does cascade.
 */
export async function teardownTestData(): Promise<void> {
	const owned = await testDb.select({ id: user.id }).from(user).where(like(user.id, `test-${RUN_ID}-%`));
	const ids = owned.map((row) => row.id);

	if (ids.length > 0) {
		await testDb.delete(usageEvents).where(inArray(usageEvents.userId, ids));
		await testDb.delete(creditPurchases).where(inArray(creditPurchases.userId, ids));
	}

	await testDb.delete(user).where(like(user.id, `test-${RUN_ID}-%`));
}

beforeAll(async () => {
	await runMigrations(testDb);
});

afterAll(async () => {
	await teardownTestData();
});

/**
 * `onUnhandledRequest: 'error'` — measured live to intercept Bun's global `fetch` cleanly (no
 * `spyOn(globalThis, 'fetch')` fallback needed, the one thing §3.7 asked to prove first) and
 * to throw on a request no test declared a handler for, rather than letting it reach the
 * network. A test that talks to `PROVIDER_API_BASE` or DodoPayments without a `msw.use(...)`
 * handler fails loudly instead of making a real call.
 *
 * One base handler ships by default, not reset between tests (`resetHandlers()` restores to
 * exactly this list): every Inngest function under test calls `client.send()` on success,
 * which is a real POST to the dev event endpoint in `INNGEST_DEV` mode. Nothing in this test
 * suite reads that response — functions are exercised via `InngestTestEngine`, and a sent
 * event is observed by wrapping `client.send` itself, not by inspecting what came back over
 * the wire — so an empty 200 is enough to keep that call from being the one unhandled request
 * every single test would otherwise have to declare a handler for.
 */
export const mswServer = setupServer(
	http.post('http://localhost:8288/e/:eventKey', () => HttpResponse.json({ ids: [], status: 200 }))
);

beforeAll(() => {
	mswServer.listen({ onUnhandledRequest: 'error' });
});

afterEach(() => {
	mswServer.resetHandlers();
});

afterAll(() => {
	mswServer.close();
});
