import { inArray, usageEvents } from '@teggrouter/db';
import type { EventData } from '@teggrouter/shared';
import type { Database } from '../db';
import type { Drivers } from '../drivers';
import type { LiteLlmDb } from '../litellm-db';
import { log } from '../log';
import { recordUsage } from './record-usage';

const PAGE_SIZE = 500;
/** The window ends this far in the past, not at "now" — a request whose callback is still
 * mid-flight (§2.4's three retries with backoff) must not be reconciled out from under it. */
const LAG_MINUTES = 2;

/**
 * Reads `"LiteLLM_SpendLogs"` for `[now − lag − windowHours, now − lag)`, keyset-paginated on
 * `("startTime", request_id)` (§3.2, §3.6 — **not** `request_id` alone, which repeats across
 * pages only in the sense that it is the wrong column entirely: the diff key is
 * `metadata->>'litellm_call_id'`, measured live to be identical to what the callback receives,
 * never this table's own `request_id`, which is the upstream's response id). Every row missing
 * from `usage_events` is backfilled through the exact same `recordUsage` transaction the live
 * callback path uses — one billing implementation, not two that could drift.
 *
 * A row with `litellm_call_id IS NULL` is **counted, never reemitted**: inventing an id from
 * this table's own `request_id` would let it collide with — or worse, silently replace — the
 * live callback's own dedupe key the moment that request's real report finally arrives.
 *
 * Telegram only fires when `missing > 0 || skipped > 0` — a clean pass says nothing, by design
 * (§8.5: this is the one alert line that measures money rather than errors).
 */
export async function reconcileSpendLogs(
	db: Database,
	litellmDb: LiteLlmDb,
	drivers: Drivers,
	windowHours: number
): Promise<{ missing: number; skipped: number }> {
	const end = new Date(Date.now() - LAG_MINUTES * 60_000);
	const start = new Date(end.getTime() - windowHours * 3_600_000);

	let cursorStartTime = start;
	let cursorRequestId = '';
	let missing = 0;
	let skipped = 0;

	for (;;) {
		const rows = await litellmDb<
			{
				request_id: string;
				startTime: Date;
				endTime: Date;
				completionStartTime: Date | null;
				model_group: string | null;
				total_tokens: number;
				prompt_tokens: number;
				completion_tokens: number;
				call_id: string | null;
				key_alias: string | null;
			}[]
		>`
			select request_id, "startTime", "endTime", "completionStartTime", model_group,
				total_tokens, prompt_tokens, completion_tokens,
				metadata->>'litellm_call_id' as call_id,
				metadata->>'user_api_key_alias' as key_alias
			from "LiteLLM_SpendLogs"
			where ("startTime", request_id) > (${cursorStartTime}, ${cursorRequestId})
				and "startTime" < ${end}
			order by "startTime" asc, request_id asc
			limit ${PAGE_SIZE}
		`;

		if (rows.length === 0) break;

		const callIds = rows.map((r) => r.call_id).filter((id): id is string => id !== null);
		const existing =
			callIds.length > 0
				? new Set(
						(
							await db
								.select({ requestId: usageEvents.requestId })
								.from(usageEvents)
								.where(inArray(usageEvents.requestId, callIds))
						).map((r) => r.requestId)
					)
				: new Set<string>();

		for (const row of rows) {
			if (!row.call_id) {
				skipped++;
				continue;
			}
			if (existing.has(row.call_id)) continue;

			missing++;

			const data: EventData<'requestCompleted'> = {
				request_id: row.call_id,
				response_id: row.request_id,
				model: row.model_group ?? 'unknown',
				user_id: null,
				key_alias: row.key_alias ?? '',
				status: 'success',
				usage: {
					input_tokens: row.prompt_tokens,
					output_tokens: row.completion_tokens,
					total_tokens: row.total_tokens,
					tool_usage: []
				},
				tool_usage_known: false,
				normalized: {
					prompt_tokens: row.prompt_tokens,
					completion_tokens: row.completion_tokens,
					total_tokens: row.total_tokens
				},
				latency_ms: Math.round(row.endTime.getTime() - row.startTime.getTime()),
				ttft_ms: row.completionStartTime
					? Math.round(row.completionStartTime.getTime() - row.startTime.getTime())
					: null,
				started_at: row.startTime.toISOString(),
				source: 'reconciliation',
				error: null
			};

			const result = await recordUsage(db, data);
			if (result.outcome === 'duplicate') continue;

			for (const alert of result.alerts) {
				log.error('reconciled_usage_anomaly', { requestId: row.call_id, alert });
				await drivers.telegram.send(`[reconciliation] ${alert}`);
			}
		}

		const last = rows[rows.length - 1];
		cursorStartTime = last.startTime;
		cursorRequestId = last.request_id;

		if (rows.length < PAGE_SIZE) break;
	}

	if (missing > 0 || skipped > 0) {
		await drivers.telegram.send(
			`Reconciliation (${windowHours}h window): ${missing} missing usage event(s) backfilled, ${skipped} row(s) skipped (no litellm_call_id).`
		);
	}

	log.info('reconciliation_complete', { windowHours, missing, skipped });

	return { missing, skipped };
}
