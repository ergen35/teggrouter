/**
 * Exercises the real DodoPayments webhook path — signature verification, the écart checks,
 * and the Inngest hand-off — without a Dodo account. Signs its own envelope with the same
 * `whsec_…` secret the ingestion service is booted with, using `standardwebhooks`'s own
 * `.sign()` (the same primitive `custom_callbacks.py` doesn't need and this route does).
 *
 *   DODO_PAYMENTS_WEBHOOK_KEY='whsec_…' bun run scripts/simulate-payment.ts \
 *     --user <userId> --pack starter [--replay] [--tamper] [--fail]
 *
 * `--replay`: sends the same webhook id twice. The second POST still returns 202 — the route
 * cannot know it is a duplicate without running `process-payment`, which is exactly why the
 * proof of "no second credit" is `applySuccessfulPurchase`'s `ON CONFLICT`, not this script;
 * watch `user_billing.balance` (or the ingestion log's `payment_already_applied` line) across
 * the two runs to see it hold.
 *
 * `--tamper`: flips one byte of the signature after signing. Expects 401.
 *
 * `--fail`: sends `payment.failed` instead of `payment.succeeded`, exercising
 * `record-failed-payment` — no balance changes either way.
 */
import { randomUUID } from 'node:crypto';
import { Webhook } from 'standardwebhooks';

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

function flag(name: string): boolean {
	return process.argv.includes(`--${name}`);
}

function option(name: string): string | undefined {
	const index = process.argv.indexOf(`--${name}`);
	return index === -1 ? undefined : process.argv[index + 1];
}

const secret = process.env.DODO_PAYMENTS_WEBHOOK_KEY;
const baseUrl = process.env.INGESTION_BASE_URL ?? 'http://localhost:3001';
const userId = option('user');
const packId = option('pack') ?? 'starter';

if (!secret) fail('DODO_PAYMENTS_WEBHOOK_KEY is not set — the same value apps/ingestion boots with.');
if (!userId) fail('Pass --user <userId>, an id that exists in the `user` table.');

const replay = flag('replay');
const tamper = flag('tamper');
const asFailure = flag('fail');

const PACK_AMOUNT_CENTS: Record<string, number> = { starter: 2500, standard: 6000, scale: 10000 };
const amountCents = PACK_AMOUNT_CENTS[packId];
if (!amountCents) fail(`Unknown pack "${packId}" — one of ${Object.keys(PACK_AMOUNT_CENTS).join(', ')}.`);

const wh = new Webhook(secret);

async function send(webhookId: string, tamperSignature: boolean): Promise<Response> {
	const body = JSON.stringify({
		type: asFailure ? 'payment.failed' : 'payment.succeeded',
		data: {
			payment_id: `sim_${randomUUID()}`,
			total_amount: amountCents,
			currency: 'USD',
			error_code: asFailure ? 'card_declined' : null,
			error_message: asFailure ? 'The card was declined.' : null,
			customer: { email: null },
			metadata: { userId, packId }
		}
	});

	const timestamp = new Date();
	let signature = wh.sign(webhookId, timestamp, body);
	if (tamperSignature) {
		signature = signature.slice(0, -1) + (signature.at(-1) === 'A' ? 'B' : 'A');
	}

	const response = await fetch(new URL('/webhooks/dodopayments', baseUrl), {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'webhook-id': webhookId,
			'webhook-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
			'webhook-signature': signature
		},
		body
	});

	console.log(`${webhookId}: HTTP ${response.status}`, await response.text().catch(() => ''));
	return response;
}

const webhookId = `sim_${randomUUID()}`;

await send(webhookId, tamper);

if (replay) {
	console.log('Replaying the same webhook id — expect a second 202 and no second credit.');
	await send(webhookId, tamper);
}
