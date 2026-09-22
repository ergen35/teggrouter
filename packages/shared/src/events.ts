/**
 * The event contracts the web app emits and the ingestion service consumes.
 *
 * Names and Zod schemas only — **no `inngest` import**. The SDK would land a second copy in
 * this package's `node_modules`, and a client built from one copy does not satisfy a type
 * from the other. Each app calls `eventType()` itself over these schemas, which is ten
 * lines on either side and keeps the contract in one file.
 *
 * Two rules the schemas follow:
 *
 * - **No `.transform()`, `.default()` or `.coerce`.** The SDK validates the input shape on
 *   both the sending and the receiving side; a schema that rewrites its input would let the
 *   two sides disagree about what was actually sent.
 * - **Amounts are strings.** `numeric(20, 6)` never becomes a float on the way through an
 *   event bus.
 *
 * Deliberately absent: `credit_purchase.initiated`, which §8.3 lists. Nothing consumes it —
 * the truth about a purchase arrives with the webhook, not with the intent to pay.
 */

import { z } from 'zod';
import { KEY_ALIAS_PATTERN, PACK_IDS, USAGE_STATUSES } from './constants';

const isoDate = z.iso.datetime({ offset: true });
const creditString = z.string().regex(/^-?\d{1,14}(\.\d{1,6})?$/);
const keyAlias = z.string().regex(KEY_ALIAS_PATTERN);

/* -------------------------------------------------------------------------- */
/* Usage                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The provider's usage block, passed through unchanged.
 *
 * Loose on purpose: `input_tokens_details`, `num_requests` and whatever else they add ride
 * along instead of being dropped at the door. `total_tokens` is what *they* announce — it
 * is compared against `input + output` to raise the divergence alert of §8.1bis, and it is
 * never what we bill on. Tool tokens live in `tool_usage`, outside `usage`, which is exactly
 * why they are easy to miss and why they are named here.
 */
export const rawUsageSchema = z.looseObject({
	input_tokens: z.number().int().nonnegative(),
	output_tokens: z.number().int().nonnegative(),
	total_tokens: z.number().int().nonnegative().nullable(),
	tool_usage: z.array(
		z.looseObject({
			type: z.string().min(1),
			total_tokens: z.number().int().nonnegative()
		})
	)
});

export const requestCompletedData = z.object({
	/** LiteLLM's `litellm_call_id`, and the idempotency key on `usage_events`. */
	request_id: z.string().min(1),
	/** The provider's own response id. Kept for tracing; never used to deduplicate. */
	response_id: z.string().min(1).nullable(),
	/** The client-facing model name, which is our `models.slug`. */
	model: z.string().min(1),
	/**
	 * `null` when LiteLLM's own metadata never carried it — an old key minted before
	 * `/key/generate` was made to pass `user_id`, say. Advisory either way: the ingestion
	 * resolves the account it actually bills from `litellm_keys.user_id`, looked up by
	 * `key_alias`, and alerts rather than trusts this field on a disagreement (§3.4).
	 */
	user_id: z.string().min(1).nullable(),
	key_alias: keyAlias,
	status: z.enum(USAGE_STATUSES),
	/** `null` on an error or timeout that never produced counters. */
	usage: rawUsageSchema.nullable(),
	/** What LiteLLM normalised the counters to, so the ingestion can compare the two. */
	normalized: z
		.object({
			prompt_tokens: z.number().int().nonnegative().nullable(),
			completion_tokens: z.number().int().nonnegative().nullable(),
			total_tokens: z.number().int().nonnegative().nullable()
		})
		.nullable(),
	latency_ms: z.number().int().nonnegative().nullable(),
	ttft_ms: z.number().int().nonnegative().nullable(),
	started_at: isoDate,
	source: z.enum(['callback', 'reconciliation']),
	/**
	 * False when the row came from LiteLLM's spend logs, which are post-normalisation and
	 * cannot express tool usage. Such a request may be under-billed and says so.
	 */
	tool_usage_known: z.boolean(),
	/**
	 * Set only on `status: 'error' | 'timeout'`. Deliberately not `error_str` — that field
	 * can carry prompt text back from certain provider error bodies (§8.7). Not persisted to
	 * `usage_events`, which has no column for it; logged by `sync-usage-events` so a failure
	 * class is not silently discarded, the one place this callback's diagnostic detail can
	 * still reach a human.
	 */
	error: z
		.object({
			class: z.string().nullable(),
			status_code: z.union([z.string(), z.number()]).nullable()
		})
		.nullable()
});

/* -------------------------------------------------------------------------- */
/* Payments                                                                    */
/* -------------------------------------------------------------------------- */

export const paymentSucceededData = z.object({
	/** The Standard Webhooks delivery id — the Inngest event id, so a redelivery is one run. */
	webhook_id: z.string().min(1),
	/** Unique in `credit_purchases`: the guard that survives past Inngest's 24-hour window. */
	dodo_payment_id: z.string().min(1),
	user_id: z.string().min(1),
	pack_id: z.enum(PACK_IDS),
	credits: creditString,
	amount_cents: z.number().int().positive(),
	currency: z.literal('USD'),
	customer_email: z.email().nullable(),
	occurred_at: isoDate
});

export const paymentFailedData = z.object({
	webhook_id: z.string().min(1),
	dodo_payment_id: z.string().min(1),
	/** Null when the payment carried no metadata and cannot be attributed to an account. */
	user_id: z.string().min(1).nullable(),
	pack_id: z.enum(PACK_IDS).nullable(),
	credits: creditString.nullable(),
	amount_cents: z.number().int().nonnegative(),
	error_code: z.string().nullable(),
	error_message: z.string().nullable(),
	occurred_at: isoDate
});

/* -------------------------------------------------------------------------- */
/* Credits                                                                     */
/* -------------------------------------------------------------------------- */

export const creditBalanceLowData = z.object({
	user_id: z.string().min(1),
	balance: creditString,
	/** The alert is a share of the **last purchase**, not of lifetime credits (§8.6). */
	last_purchase_credits: creditString,
	threshold: creditString,
	/** The debit that crossed the line, so the log can point at one request. */
	request_id: z.string().min(1)
});

/* -------------------------------------------------------------------------- */
/* Support                                                                     */
/* -------------------------------------------------------------------------- */

const ticketBase = {
	ticket_id: z.uuid(),
	user_id: z.string().min(1),
	user_email: z.email(),
	subject: z.string().min(1)
};

export const supportTicketCreatedData = z.object({
	...ticketBase,
	/** Enough for the staff to triage from Telegram. Never the whole message. */
	body_preview: z.string().max(300)
});

export const supportMessageCreatedData = z.object({
	...ticketBase,
	message_id: z.uuid(),
	body_preview: z.string().max(300)
});

export const supportTicketEscalatedData = z.object({
	ticket_id: z.uuid(),
	escalated_by: z.string().min(1),
	subject: z.string().min(1)
});

/* -------------------------------------------------------------------------- */
/* Provider health                                                             */
/* -------------------------------------------------------------------------- */

export const providerUnhealthyData = z.object({
	since: isoDate,
	consecutive_failures: z.number().int().positive(),
	last_http_status: z.number().int().nullable(),
	/** An error class name. Never the URL, which identifies the provider (§8.1ter). */
	last_error: z.string().nullable()
});

export const providerRecoveredData = z.object({
	since: isoDate,
	recovered_at: isoDate,
	downtime_seconds: z.number().int().nonnegative()
});

/* -------------------------------------------------------------------------- */
/* The registry                                                                */
/* -------------------------------------------------------------------------- */

export const EVENTS = {
	requestCompleted: { name: 'litellm/request.completed', schema: requestCompletedData },
	paymentSucceeded: { name: 'payment/succeeded', schema: paymentSucceededData },
	paymentFailed: { name: 'payment/failed', schema: paymentFailedData },
	creditBalanceLow: { name: 'credit_balance.low', schema: creditBalanceLowData },
	supportTicketCreated: { name: 'support_ticket.created', schema: supportTicketCreatedData },
	supportMessageCreated: { name: 'support_message.created', schema: supportMessageCreatedData },
	supportTicketEscalated: { name: 'support_ticket.escalated', schema: supportTicketEscalatedData },
	providerUnhealthy: { name: 'provider/unhealthy', schema: providerUnhealthyData },
	providerRecovered: { name: 'provider/recovered', schema: providerRecoveredData }
} as const;

export type EventKey = keyof typeof EVENTS;
export type EventName = (typeof EVENTS)[EventKey]['name'];
export type EventData<K extends EventKey> = z.infer<(typeof EVENTS)[K]['schema']>;

/**
 * The deduplication ids passed to `inngest.send()`. Inngest ignores a repeated id for 24
 * hours, which covers a webhook redelivery or a double callback; the database constraints
 * (`usage_events.request_id`, `credit_purchases.dodo_payment_id`) cover the rest of time.
 */
export const eventIds = {
	usage: (requestId: string) => `usage-${requestId}`,
	reconciled: (litellmCallId: string) => `reconcile-${litellmCallId}`,
	payment: (webhookId: string) => `dodo-${webhookId}`,
	ticketCreated: (ticketId: string) => `support-ticket-created-${ticketId}`,
	messageCreated: (messageId: string) => `support-message-created-${messageId}`,
	ticketEscalated: (ticketId: string, at: string) => `support-escalated-${ticketId}-${at}`,
	providerUnhealthy: (since: string) => `provider-unhealthy-${since}`,
	providerRecovered: (since: string) => `provider-recovered-${since}`
} as const;
