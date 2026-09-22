import { Elysia } from 'elysia';
import { z } from 'zod';
import { checkBearerToken, readBodyWithLimit } from '../auth';
import type { Drivers } from '../drivers';
import type { Env } from '../env';
import { log } from '../log';

const MAX_ALERTS_BODY_BYTES = 8 * 1024;

const alertBody = z.object({ kind: z.string().min(1), detail: z.string().min(1).max(2000) });

/**
 * `custom_callbacks.py::_alert` POSTs here for everything the proxy's own hooks can't debit
 * or route around — a balance check that timed out, a usage report dropped after three
 * retries. It already wraps its own POST in `try/except: pass` (an alert that cannot be sent
 * must not raise), so this forwards synchronously to Telegram and does not go through
 * Inngest: there is no redelivery to be idempotent against, and no further place to escalate
 * a delivery failure to without looping back on itself.
 */
export function litellmAlertsRoutes(env: Env, drivers: Drivers) {
	return new Elysia().post(
		'/litellm/alerts',
		async ({ request, status }) => {
			if (!checkBearerToken(request, env.INGESTION_USAGE_TOKEN)) {
				return status(401, 'Unauthorized');
			}

			const raw = await readBodyWithLimit(request, MAX_ALERTS_BODY_BYTES);
			if (raw === null) return status(413, 'Payload too large');

			let body: unknown;
			try {
				body = raw === '' ? undefined : JSON.parse(raw);
			} catch {
				return status(400, { issues: ['Body is not valid JSON'] });
			}

			const parsed = alertBody.safeParse(body);
			if (!parsed.success) {
				return status(400, { issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
			}

			try {
				await drivers.telegram.send(`[litellm:${parsed.data.kind}] ${parsed.data.detail}`);
			} catch (err) {
				log.error('litellm_alert_forward_failed', {
					kind: parsed.data.kind,
					error: err instanceof Error ? err.message : String(err)
				});
			}

			return status(202, { accepted: true });
		},
		{ parse: 'none' }
	);
}
