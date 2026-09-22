import { initLogger } from 'evlog';
import { createFsDrain } from 'evlog/fs';
import { createApp } from './app';
import { connectAppDb } from './db';
import { createDrivers, summarizeDrivers } from './drivers';
import { loadEnv } from './env';
import { connectLiteLlmDb } from './litellm-db';
import { log } from './log';

const env = loadEnv();

/**
 * No Vite here (Bun runs this file's TypeScript directly), so unlike `apps/web` there is no
 * `evlog/vite` plugin to auto-init at compile time — this is the one explicit call. The fs
 * drain needs no credentials, which is why local dev works with nothing configured beyond the
 * default `.evlog/logs` path.
 */
initLogger({
	env: { service: 'ingestion' },
	drain: createFsDrain({ maxFiles: 30, maxSizePerFile: 50 * 1024 * 1024 })
});

const db = connectAppDb(env);
const litellmDb = connectLiteLlmDb(env);
const drivers = createDrivers(env);

const app = createApp({ env, db, litellmDb, drivers });

app.listen({ port: env.PORT, maxRequestBodySize: 256 * 1024 });

log.info('boot', { port: env.PORT, drivers: summarizeDrivers(drivers, env) });

/**
 * Writes to the fs drain are awaited per event, so there is nothing of evlog's to flush here —
 * that concern belongs to a batching network drain (`createDrainPipeline`), which this isn't.
 * Closing the LiteLLM connection pool is the one thing this process holds that a hard kill
 * wouldn't clean up on its own (postgres-js, which `db` also uses, closes its own sockets on
 * process exit).
 */
process.on('SIGTERM', () => {
	log.info('shutdown');
	litellmDb
		.end({ timeout: 5 })
		.catch((error) => log.error('shutdown_error', { message: String(error) }))
		.finally(() => process.exit(0));
});
