import { z } from 'zod';
import type { Drivers } from '../../drivers';
import { log } from '../../log';
import { INNGEST_APP_ID, type InngestClient } from '../client';
import { logRunContext } from '../logging';

/**
 * A function that has exhausted its retries and is never coming back — the platform's
 * backstop of last resort (§8.5: "Function Inngest en échec définitif", every occurrence,
 * no throttle). It ignores failures of its own runs, or it would alert forever on itself.
 *
 * `event.data`'s shape is not exported by the SDK's types (it resolves to `unknown`/a loose
 * fallback for this internal event) — measured live instead, by deliberately failing a probe
 * function against a real `inngest dev` server and reading what actually arrived. Fields used
 * here are exactly the ones confirmed present; anything else on the payload is left alone
 * rather than guessed at.
 */
const functionFailedData = z.object({
	function_id: z.string(),
	run_id: z.string(),
	error: z.object({ name: z.string().optional(), message: z.string().optional() }).optional(),
	/** The event that triggered the failed run — `sync-usage-events` is triggered by
	 * `litellm/request.completed`, whose `data.request_id` is what the alert names. */
	event: z.object({ data: z.record(z.string(), z.unknown()).optional() }).optional()
});

/** Measured: `inngest/function.failed`'s `function_id` is `${client.id}-${fn.id}`. */
const SYNC_USAGE_EVENTS_FUNCTION_ID = `${INNGEST_APP_ID}-sync-usage-events`;

export function createAlertOnFunctionFailure(client: InngestClient, drivers: Drivers) {
	return client.createFunction(
		{ id: 'alert-on-function-failure', retries: 0, triggers: { event: 'inngest/function.failed' } },
		async ({ event, runId, attempt }) => {
			logRunContext('alert-on-function-failure', runId, attempt);

			const parsed = functionFailedData.safeParse(event.data);
			if (!parsed.success) {
				log.error('function_failed_event_unparseable', { issues: parsed.error.issues });
				return;
			}
			const data = parsed.data;

			// sync-usage-events (Étape 3.4) does not exist yet — this branch has nothing to match
			// today, and starts firing the moment that function does.
			const isUnbilledUsage = data.function_id === SYNC_USAGE_EVENTS_FUNCTION_ID;
			const requestId = isUnbilledUsage ? data.event?.data?.request_id : undefined;
			const prefix = isUnbilledUsage ? `UNBILLED request ${typeof requestId === 'string' ? requestId : 'unknown'}: ` : '';

			const errorName = data.error?.name ?? 'Error';
			const errorMessage = data.error?.message ?? 'no message';
			const text = `${prefix}Inngest function "${data.function_id}" failed permanently (run ${data.run_id}): ${errorName} — ${errorMessage}`;

			log.error('inngest_function_failed', {
				functionId: data.function_id,
				runId: data.run_id,
				errorName,
				unbilledUsage: isUnbilledUsage
			});

			await drivers.telegram.send(text);
		}
	);
}
