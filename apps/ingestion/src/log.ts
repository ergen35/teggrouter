/**
 * One structured event per call, through evlog's simple `log` API (§8.8) — `initLogger()`
 * (index.ts) wires the fs drain this writes to. The call-site shape here (`log.info(event,
 * fields)`) is our own, kept stable across the Phase 6 swap for the reason the original
 * placeholder comment gave: every route and Inngest function logs through one place, so
 * changing the implementation touches this file only, not every call site.
 *
 * Never pass `PROVIDER_HEALTH_URL`, `INGESTION_USAGE_TOKEN`, or anything from `.env.litellm`
 * into `fields` — evlog's fs drain persists to disk, which a container's log driver may also
 * keep for weeks (§8.1ter, §8.7).
 */

import { log as evlog } from 'evlog';

type Level = 'info' | 'warn' | 'error';

function write(level: Level, event: string, fields?: Record<string, unknown>): void {
	evlog[level]({ event, ...fields });
}

export const log = {
	info: (event: string, fields?: Record<string, unknown>) => write('info', event, fields),
	warn: (event: string, fields?: Record<string, unknown>) => write('warn', event, fields),
	error: (event: string, fields?: Record<string, unknown>) => write('error', event, fields)
};
