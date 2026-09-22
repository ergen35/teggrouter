import { Elysia } from 'elysia';
import { evlog } from 'evlog/elysia';
import type { Database } from './db';
import type { Drivers } from './drivers';
import type { Env } from './env';
import { createAlertOnFunctionFailure } from './inngest/functions/alert-on-function-failure';
import { createCheckLowBalanceAndNotify } from './inngest/functions/check-low-balance-and-notify';
import { createCheckProviderCatalogue } from './inngest/functions/check-provider-catalogue';
import { createCheckProviderHealth } from './inngest/functions/check-provider-health';
import { createNotifySupportTelegram } from './inngest/functions/notify-support-telegram';
import { createProcessPayment } from './inngest/functions/process-payment';
import { createReconcileSpendLogs, createReconcileSpendLogsNightly } from './inngest/functions/reconcile-spend-logs';
import { createRecordFailedPayment } from './inngest/functions/record-failed-payment';
import { createSyncUsageEvents } from './inngest/functions/sync-usage-events';
import { createInngestClient } from './inngest/client';
import type { LiteLlmDb } from './litellm-db';
import { healthRoutes } from './routes/health';
import { inngestRoutes } from './routes/inngest';
import { dodoWebhookRoutes } from './routes/dodo-webhook';
import { litellmAlertsRoutes } from './routes/litellm-alerts';
import { litellmUsageRoutes } from './routes/litellm-usage';

export type AppDeps = {
	env: Env;
	db: Database;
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
		createNotifySupportTelegram(inngest, deps.drivers),
		createSyncUsageEvents(inngest, deps.db, deps.drivers),
		createCheckLowBalanceAndNotify(inngest, deps.db, deps.env, deps.drivers),
		createProcessPayment(inngest, deps.db, deps.drivers),
		createRecordFailedPayment(inngest, deps.db),
		createCheckProviderHealth(inngest, deps.db, deps.env),
		createReconcileSpendLogs(inngest, deps.db, deps.litellmDb, deps.drivers),
		createReconcileSpendLogsNightly(inngest, deps.db, deps.litellmDb, deps.drivers),
		createCheckProviderCatalogue(inngest, deps.db, deps.env, deps.drivers)
	];

	return new Elysia()
		// First, so `log`/`useLogger()` exist in every route below (§8.8). `/health` and
		// `/health/ready` are excluded — a compose healthcheck polls them every few seconds, and
		// a "200 in 1ms" wide event repeated that often would drown out everything real.
		.use(evlog({ exclude: ['/health', '/health/ready'] }))
		.use(healthRoutes(deps.db))
		.use(inngestRoutes(inngest, functions))
		.use(litellmUsageRoutes(deps.env, inngest))
		.use(litellmAlertsRoutes(deps.env, deps.drivers))
		.use(dodoWebhookRoutes(deps.env, inngest, deps.drivers));
}

export type App = ReturnType<typeof createApp>;
