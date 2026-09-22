import { Elysia } from 'elysia';
import type { Database } from './db';
import type { Drivers } from './drivers';
import type { Env } from './env';
import { createAlertOnFunctionFailure } from './inngest/functions/alert-on-function-failure';
import { createNotifySupportTelegram } from './inngest/functions/notify-support-telegram';
import { createInngestClient } from './inngest/client';
import type { LiteLlmDb } from './litellm-db';
import { healthRoutes } from './routes/health';
import { inngestRoutes } from './routes/inngest';

export type AppDeps = {
	env: Env;
	db: Database;
	/** Unused by any route yet — `reconcile-spend-logs` (Étape 3.6) is its first consumer.
	 * Threaded through from the start so that function's tests can inject a fake one the same
	 * way every other dependency here is injected, rather than reaching for a module mock. */
	litellmDb: LiteLlmDb;
	drivers: Drivers;
};

/**
 * Builds the app without listening — every route and Inngest function takes its dependencies
 * as arguments instead of importing a module-level singleton, so a test can construct one
 * against a throwaway database and a fake Telegram driver without touching the network.
 */
export function createApp(deps: AppDeps) {
	const inngest = createInngestClient(deps.env);
	const functions = [
		createAlertOnFunctionFailure(inngest, deps.drivers),
		createNotifySupportTelegram(inngest, deps.drivers)
	];

	return new Elysia().use(healthRoutes(deps.db)).use(inngestRoutes(inngest, functions));
}

export type App = ReturnType<typeof createApp>;
