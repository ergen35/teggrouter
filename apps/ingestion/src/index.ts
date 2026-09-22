import { createApp } from './app';
import { connectAppDb } from './db';
import { createDrivers, summarizeDrivers } from './drivers';
import { loadEnv } from './env';
import { connectLiteLlmDb } from './litellm-db';
import { log } from './log';

const env = loadEnv();
const db = connectAppDb(env);
const litellmDb = connectLiteLlmDb(env);
const drivers = createDrivers(env);

const app = createApp({ env, db, litellmDb, drivers });

app.listen({ port: env.PORT, maxRequestBodySize: 256 * 1024 });

log.info('boot', { port: env.PORT, drivers: summarizeDrivers(drivers, env) });

/**
 * `evlog`'s drain flush joins this once Phase 6 wires it in — for now, closing the LiteLLM
 * connection pool is the one thing this process holds that a hard kill wouldn't clean up on
 * its own (postgres-js, which `db` also uses, closes its own sockets on process exit).
 */
process.on('SIGTERM', () => {
	log.info('shutdown');
	litellmDb
		.end({ timeout: 5 })
		.catch((error) => log.error('shutdown_error', { message: String(error) }))
		.finally(() => process.exit(0));
});
