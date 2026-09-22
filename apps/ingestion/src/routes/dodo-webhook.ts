import { Elysia } from 'elysia';
import { Webhook, WebhookVerificationError } from 'standardwebhooks';
import { z } from 'zod';
import { eventIds, packById } from '@teggrouter/shared';
import { readBodyWithLimit } from '../auth';
import type { Drivers } from '../drivers';
import type { Env } from '../env';
import { eventTypes, type InngestClient } from '../inngest/client';
import { log } from '../log';

/** A payment payload, not a prompt — the same order of magnitude as `/litellm/usage`. */
const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;

const webhookEnvelope = z.object({ type: z.string().min(1), data: z.record(z.string(), z.unknown()) });

/**
 * `metadata` values are read as strings: this is exactly what `dodoDriver.startCheckout`
 * writes at checkout time (`apps/web/src/lib/server/payments/index.ts`), and this route only
 * ever needs to read back what it itself wrote. Anything else — Dodo silently re-typing a
 * value, a stale checkout session — fails this parse closed rather than guessed at.
 */
const paymentMetadata = z.object({
	userId: z.string().min(1),
	packId: z.string().min(1)
});

const paymentData = z.object({
	payment_id: z.string().min(1),
	total_amount: z.number(),
	currency: z.string(),
	error_code: z.string().nullish(),
	error_message: z.string().nullish(),
	customer: z.object({ email: z.email().nullish() }).nullish(),
	metadata: z.record(z.string(), z.unknown()).nullish()
});

/**
 * `custom_callbacks.py`'s counterpart on the money side: `custom_callbacks.py` never touches
 * this route, DodoPayments does. Standard Webhooks (`webhook-id`/`webhook-timestamp`/
 * `webhook-signature`, `whsec_…`), verified by the `standardwebhooks` package with no API key
 * involved — §3.5.
 *
 * **Verifies and emits, never credits.** The actual debit lives in `process-payment`
 * (`payment/succeeded`) and `record-failed-payment` (`payment/failed`) — this route's own
 * job stops at deciding whether the event is trustworthy enough to forward. Three of its
 * checks are synchronous and never reach Inngest, all returning **200, not an error status**,
 * because DodoPayments retries a non-2xx for up to 28 hours and none of the three would ever
 * resolve on retry: metadata this platform itself set is missing, a pack id doesn't resolve,
 * or the amount/currency actually charged disagrees with what that pack costs. Each one is a
 * human problem, so each one alerts instead.
 */
export function dodoWebhookRoutes(env: Env, inngest: InngestClient, drivers: Drivers) {
	return new Elysia().post(
		'/webhooks/dodopayments',
		async ({ request, status }) => {
			if (!env.DODO_PAYMENTS_WEBHOOK_KEY) return status(503, 'Payments not configured');

			const webhookId = request.headers.get('webhook-id');
			const webhookTimestamp = request.headers.get('webhook-timestamp');
			const webhookSignature = request.headers.get('webhook-signature');
			if (!webhookId || !webhookTimestamp || !webhookSignature) return status(401, 'Unauthorized');

			const raw = await readBodyWithLimit(request, MAX_WEBHOOK_BODY_BYTES);
			if (raw === null) return status(413, 'Payload too large');

			const wh = new Webhook(env.DODO_PAYMENTS_WEBHOOK_KEY);
			let verified: unknown;
			try {
				verified = wh.verify(raw, {
					'webhook-id': webhookId,
					'webhook-timestamp': webhookTimestamp,
					'webhook-signature': webhookSignature
				});
			} catch (err) {
				if (err instanceof WebhookVerificationError) return status(401, 'Unauthorized');
				throw err;
			}

			const envelope = webhookEnvelope.safeParse(verified);
			if (!envelope.success) {
				return status(400, { issues: envelope.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
			}

			const { type, data } = envelope.data;

			// Out of scope for credits (subscriptions, refunds, disputes, …) or a transient
			// in-flight state another delivery will resolve — acknowledged, not processed.
			if (type !== 'payment.succeeded' && type !== 'payment.failed' && type !== 'payment.cancelled') {
				return status(202, { accepted: true });
			}

			const payment = paymentData.safeParse(data);
			if (!payment.success) {
				log.error('dodo_webhook_unparseable_payment', { webhookId, type, issues: payment.error.issues });
				await drivers.telegram.send(`DodoPayments webhook ${webhookId} (${type}): payload did not match the expected shape. No credit was applied.`);
				return status(200, { accepted: true });
			}

			const metadata = paymentMetadata.safeParse(payment.data.metadata);
			if (!metadata.success) {
				await drivers.telegram.send(
					`DodoPayments webhook ${webhookId} (payment ${payment.data.payment_id}): missing or malformed metadata — cannot attribute this payment to an account. No credit was applied.`
				);
				return status(200, { accepted: true });
			}

			const pack = packById(metadata.data.packId);
			if (!pack) {
				await drivers.telegram.send(
					`DodoPayments webhook ${webhookId} (payment ${payment.data.payment_id}): metadata names pack "${metadata.data.packId}", which does not exist. No credit was applied.`
				);
				return status(200, { accepted: true });
			}

			if (payment.data.currency !== 'USD' || payment.data.total_amount !== pack.amountCents) {
				await drivers.telegram.send(
					`DodoPayments webhook ${webhookId} (payment ${payment.data.payment_id}): charged ${payment.data.total_amount} ${payment.data.currency}, but pack "${pack.id}" costs ${pack.amountCents} USD. No credit was applied.`
				);
				return status(200, { accepted: true });
			}

			const occurredAt = new Date().toISOString();

			if (type === 'payment.succeeded') {
				await inngest.send(
					eventTypes.paymentSucceeded.create(
						{
							webhook_id: webhookId,
							dodo_payment_id: payment.data.payment_id,
							user_id: metadata.data.userId,
							pack_id: pack.id,
							credits: String(pack.credits),
							amount_cents: pack.amountCents,
							currency: 'USD',
							customer_email: payment.data.customer?.email ?? null,
							occurred_at: occurredAt
						},
						{ id: eventIds.payment(webhookId) }
					)
				);
			} else {
				await inngest.send(
					eventTypes.paymentFailed.create(
						{
							webhook_id: webhookId,
							dodo_payment_id: payment.data.payment_id,
							user_id: metadata.data.userId,
							pack_id: pack.id,
							credits: String(pack.credits),
							amount_cents: pack.amountCents,
							error_code: payment.data.error_code ?? null,
							error_message: payment.data.error_message ?? null,
							occurred_at: occurredAt
						},
						{ id: eventIds.payment(webhookId) }
					)
				);
			}

			return status(202, { accepted: true });
		},
		{ parse: 'none' }
	);
}
