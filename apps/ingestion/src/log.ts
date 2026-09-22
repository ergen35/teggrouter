/**
 * One structured JSON line per event, to stdout. Deliberately not `evlog` yet — Phase 6 wires
 * `evlog({ exclude: ['/health'] })` in here once the observability phase actually needs
 * correlated wide events; until then this is the minimum every route and Inngest function
 * needs to log through one place, so swapping the implementation later touches this file
 * only, not every call site.
 *
 * Never pass `PROVIDER_HEALTH_URL`, `INGESTION_USAGE_TOKEN`, or anything from `.env.litellm`
 * into `fields` — this writes straight to stdout, which a container's log driver may keep for
 * weeks (§8.1ter, §8.7).
 */

type Level = 'info' | 'warn' | 'error';

function write(level: Level, event: string, fields?: Record<string, unknown>): void {
	const line = JSON.stringify({
		level,
		event,
		time: new Date().toISOString(),
		...fields
	});
	if (level === 'error') {
		console.error(line);
	} else {
		console.log(line);
	}
}

export const log = {
	info: (event: string, fields?: Record<string, unknown>) => write('info', event, fields),
	warn: (event: string, fields?: Record<string, unknown>) => write('warn', event, fields),
	error: (event: string, fields?: Record<string, unknown>) => write('error', event, fields)
};
