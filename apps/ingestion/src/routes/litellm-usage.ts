import { Elysia } from 'elysia';
import { eventIds, EVENTS } from '@teggrouter/shared';
import { checkBearerToken, readBodyWithLimit } from '../auth';
import type { Env } from '../env';
import { eventTypes, type InngestClient } from '../inngest/client';
import { log } from '../log';

/**
 * The payload is a handful of counters and ids, never a prompt — a limit two orders of
 * magnitude past any real one lands past the 4 MB `_estimate_prompt_tokens` guard in
 * `custom_callbacks.py`, which is the actual ceiling on how much this shape can carry.
 */
const MAX_USAGE_BODY_BYTES = 64 * 1024;

/**
 * `custom_callbacks.py::_post_usage` POSTs here, `parse: 'none'` because the bearer check
 * and the size limit both need the raw body before anything else touches it — Elysia's own
 * parser, and the `maxRequestBodySize` it enforces, never run on a route mounted this way.
 *
 * This route's only job is authenticate, validate the shape, and hand the event to Inngest —
 * `sync-usage-events` does the actual debit. That indirection is what lets a slow or
 * momentarily-down ingestion process not cost the proxy one of its three delivery attempts:
 * once Inngest has durably queued the event, this returns 202 and the debit is retried on
 * Inngest's own schedule, not the callback's.
 */
export function litellmUsageRoutes(env: Env, inngest: InngestClient) {
	return new Elysia().post(
		'/litellm/usage',
		async ({ request, status }) => {
			if (!checkBearerToken(request, env.INGESTION_USAGE_TOKEN)) {
				return status(401, 'Unauthorized');
			}

			const raw = await readBodyWithLimit(request, MAX_USAGE_BODY_BYTES);
			if (raw === null) return status(413, 'Payload too large');

			let body: unknown;
			try {
				body = raw === '' ? undefined : JSON.parse(raw);
			} catch {
				return status(400, { issues: ['Body is not valid JSON'] });
			}

			const parsed = EVENTS.requestCompleted.schema.safeParse(body);
			if (!parsed.success) {
				// Never the body itself (§8.7): it is never prompt content on this route, but the
				// habit of not echoing an untrusted POST body back is worth keeping uniform.
				return status(400, { issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
			}

			try {
				await inngest.send(
					eventTypes.requestCompleted.create(parsed.data, { id: eventIds.usage(parsed.data.request_id) })
				);
			} catch (err) {
				log.error('litellm_usage_send_failed', {
					requestId: parsed.data.request_id,
					error: err instanceof Error ? err.message : String(err)
				});
				return status(503, 'Usage bus unavailable');
			}

			return status(202, { accepted: true });
		},
		{ parse: 'none' }
	);
}
