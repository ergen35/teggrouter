import { initLogger, type DrainContext } from 'evlog';
import { createFsDrain } from 'evlog/fs';
import { createDrainPipeline } from 'evlog/pipeline';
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
 *
 * The `createDrainPipeline` wrapper is here for the `flush()` it adds, not for batching —
 * hence `batch.size: 1`, which keeps the current one-append-per-event behaviour. evlog's
 * simple `log.*` API never awaits a drain (`emitWideEvent` only does so when handed a
 * `waitUntil`, and the `log` helpers pass no options at all), so every fs write is a floating
 * promise; a bare `createFsDrain()` has no flush of its own to wait on. That is measurable,
 * not theoretical: with the previous `process.exit(0)`, neither `shutdown` nor
 * `shutdown_error` ever reached `.evlog/logs` — the directory was not even created.
 *
 * `maxFiles` counts FILES, not days: with `maxSizePerFile` set, a day over 50MB rotates into
 * `<date>.1.jsonl`, `<date>.2.jsonl`… and each consumes a slot. This is a disk budget, not a
 * retention period. The file drain is the archive; in production evlog turns off its
 * human-readable printer and writes one JSON line per event to stdout, which is what compose's
 * json-file driver captures and what `docker compose logs -f` shows.
 */
const drain = createDrainPipeline<DrainContext>({ batch: { size: 1 } })(
	createFsDrain({ maxFiles: 60, maxSizePerFile: 50 * 1024 * 1024 })
);

initLogger({
	env: { service: 'ingestion' },
	drain
});

const db = connectAppDb(env);
const litellmDb = connectLiteLlmDb(env);
const drivers = createDrivers(env);

const app = createApp({ env, db, litellmDb, drivers });

app.listen({ port: env.PORT, maxRequestBodySize: 256 * 1024 });

log.info('boot', { port: env.PORT, drivers: summarizeDrivers(drivers, env) });

/**
 * Order matters here, and the previous version had two of the three steps missing.
 *
 * `app.stop()` first: without it an in-flight `/webhooks/dodopayments` or `/litellm/usage`
 * POST is killed mid-request by the `process.exit` below — a redeploy would drop a payment
 * webhook Dodo has already marked delivered. Then the LiteLLM pool, the one resource this
 * process holds that a hard kill would not clean up on its own (postgres-js, which `db` also
 * uses, closes its own sockets on process exit). Then the log drain, last, so the two events
 * above are actually on disk before the exit — `log.*` only pushes into a buffer.
 *
 * SIGINT as well as SIGTERM: Ctrl-C in dev skipped all of this entirely.
 */
let shuttingDown = false;

async function shutdown(signal: 'SIGTERM' | 'SIGINT'): Promise<void> {
	if (shuttingDown) return;
	shuttingDown = true;

	// docker-compose.prod.yml allows 15s before SIGKILL, at which point nothing below has
	// happened anyway. Exiting on our own terms first beats letting a hung socket or a
	// retrying drain hold the process open until the kernel takes it. Unref'd so a clean
	// shutdown is never delayed by this timer.
	const deadline = setTimeout(() => process.exit(1), 8_000);
	deadline.unref();

	log.info('shutdown', { signal });

	try {
		await app.stop();
		await litellmDb.end({ timeout: 5 });
	} catch (error) {
		log.error('shutdown_error', { message: String(error) });
	}

	await drain.flush().catch(() => {});
	process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
