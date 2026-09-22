/**
 * Demonstration data.
 *
 * Everything written here is invented so the catalogue, dashboard and charts can be judged
 * before the real integrations exist. It is not a fixture the product depends on, and none
 * of it should ever reach a production database — `db:seed` refuses unless the connection
 * looks local, and prints what it wrote.
 */
import Decimal from 'decimal.js';
import { desc, eq, sql } from 'drizzle-orm';
import { creditsFor, packs, USAGE_STATUSES, type ModelFamily } from './shared';
import { createDb } from './index';
import { user } from './auth.schema';
import { billingPricing } from './schema/billing';
import { creditAdjustments, creditPurchases, userBilling } from './schema/credits';
import { models, modelDocs, providerHealthChecks } from './schema/models';
import { userNotifications } from './schema/notifications';
import { litellmKeys, usageEvents } from './schema/usage';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

/**
 * The guard the header promises.
 *
 * This script invents a purchase, a balance and a month of usage. Run against production it
 * would not corrupt the schema — it would corrupt the accounts, which is worse, because the
 * rows look exactly like real ones. `SEED_ALLOW_REMOTE=1` is the deliberate way past it.
 */
const host = new URL(url).hostname;
if (!['localhost', '127.0.0.1', '::1', 'host.docker.internal'].includes(host)) {
	if (process.env.SEED_ALLOW_REMOTE !== '1') {
		throw new Error(
			`Refusing to seed ${host}: this writes invented purchases and usage. ` +
				'Set SEED_ALLOW_REMOTE=1 if that is really what you want.'
		);
	}
}

/** The account to attach demonstration usage to. Without it, only the catalogue is seeded. */
const seedUserEmail = process.env.SEED_USER_EMAIL;

type CatalogueEntry = {
	slug: string;
	name: string;
	provider: string;
	family: ModelFamily;
	ctx: number;
	order: number;
};

/**
 * The models the provider's own `GET {PROVIDER_API_BASE}/models` reported as real codes
 * (§8.1, measured against the pinned proxy — see the Étape 5bis measurement log). Only two
 * of the five families `MODEL_FAMILIES` allows are actually served today; `qwen`, `deepseek`
 * and `glm` stay valid in the type (a CHECK constraint, not a Postgres enum — adding a model
 * there later costs nothing) but are seeded with nothing until a model in one exists.
 * `litellm_model_name` is the slug: §8.1 settles that the slug, the client-facing model name
 * and the upstream code are the same string.
 *
 * `pricing_note` deliberately carries **no number**. Every model is priced by the same tier
 * grid, so a note quoting an amount would go stale at the first repricing and would sit
 * there contradicting `/pricing` until someone noticed.
 */
const CATALOGUE: CatalogueEntry[] = [
	{ slug: 'claude-opus-5', name: 'Claude Opus 5', provider: 'Anthropic', family: 'claude', ctx: 200_000, order: 10 },
	{ slug: 'claude-sonnet-5', name: 'Claude Sonnet 5', provider: 'Anthropic', family: 'claude', ctx: 200_000, order: 20 },
	{ slug: 'claude-fable-5-1', name: 'Claude Fable 5.1', provider: 'Anthropic', family: 'claude', ctx: 200_000, order: 30 },
	{ slug: 'gpt-6-astra', name: 'GPT 6 Astra', provider: 'OpenAI', family: 'gpt', ctx: 400_000, order: 40 },
	{ slug: 'gpt-5.6-terra', name: 'GPT 5.6 Terra', provider: 'OpenAI', family: 'gpt', ctx: 400_000, order: 50 },
	{ slug: 'gpt-5.6-luna', name: 'GPT 5.6 Luna', provider: 'OpenAI', family: 'gpt', ctx: 400_000, order: 60 },
	{ slug: 'gpt-5.6-sol', name: 'GPT 5.6 Sol', provider: 'OpenAI', family: 'gpt', ctx: 400_000, order: 70 }
];

const PRICING_NOTE =
	"Priced by the tier the request's total tokens fall into, the same grid as every model " +
	'here. Long context is never a surcharge: a 90,000-token request costs what a ' +
	'15,000-token one costs.';

const doc = (m: CatalogueEntry) => `## Overview

${m.name} is served through teggrouter's OpenAI-compatible endpoint. Point your editor at
\`https://api.teggrouter.com/v1\` and set the model to \`${m.slug}\`.

## Recommended parameters

Leave \`temperature\` at the provider default unless you have a reason. Raising
\`max_tokens\` past what you need costs credits without improving the answer.

## Prompting notes

Works well with long files in context — it has ${(m.ctx / 1000).toFixed(0)}K tokens to play
with, so pasting the whole module usually beats summarising it.

## Known limits

Availability follows the upstream provider. When it degrades, requests fail rather than
silently routing elsewhere.
`;

async function main() {
	const db = createDb(url!);

	await db
		.insert(models)
		.values(
			CATALOGUE.map((m) => ({
				slug: m.slug,
				// §8.1: slug = client-facing model name = upstream code, one string throughout.
				litellmModelName: m.slug,
				displayName: m.name,
				provider: m.provider,
				family: m.family,
				description: `${m.provider}'s ${m.name}, served through the teggrouter API.`,
				contextLength: m.ctx,
				pricingNote: PRICING_NOTE,
				sortOrder: m.order,
				isActive: true,
				isAvailable: true
			}))
		)
		.onConflictDoNothing();

	await db
		.insert(modelDocs)
		.values(CATALOGUE.map((m) => ({ modelSlug: m.slug, contentMd: doc(m) })))
		.onConflictDoNothing();

	// Provider reachability, not per-model probes: the check is a plain GET with no inference,
	// so there is one series for the whole platform (§8.1ter). Hourly rather than every five
	// minutes — enough to draw the strip, and 720 rows instead of 8,640.
	const now = Date.now();
	const samples = Array.from({ length: 24 * 30 }, (_, i) => {
		const available = Math.random() > 0.006;
		return {
			checkedAt: new Date(now - i * 3_600_000),
			isAvailable: available,
			latencyMs: available ? 40 + Math.round(Math.random() * 160) : null
		};
	});

	await db.insert(providerHealthChecks).values(samples);

	const [{ count }] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(providerHealthChecks);

	console.log(
		`Seeded ${CATALOGUE.length} models, ${CATALOGUE.length} docs, ${count} provider health samples.`
	);

	if (seedUserEmail) {
		await seedAccount(db, seedUserEmail);
	} else {
		console.log('No SEED_USER_EMAIL: the catalogue is seeded, but no account has usage.');
	}

	console.log('This is demonstration data. Clear it with `bun run db:seed:reset`.');
	process.exit(0);
}

const STARTER = packs[0]!;
const PURCHASE_CREDITS = STARTER.credits;

async function seedAccount(db: ReturnType<typeof createDb>, email: string) {
	const [account] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);

	if (!account) {
		console.log(`No account for ${email}; sign up first, then re-run with SEED_USER_EMAIL set.`);
		return;
	}

	const [key] = await db
		.insert(litellmKeys)
		.values({
			userId: account.id,
			litellmKeyId: `tr_seed_${account.id.slice(0, 8)}`,
			name: 'Seeded key',
			keyPrefix: 'sk-local-see'
		})
		.onConflictDoNothing()
		.returning({ id: litellmKeys.id });

	// Costs come from the grid in force, through the same function that bills a real request.
	// A seed that invents its own amounts produces a usage page whose credits column cannot be
	// reconciled with anything, which is the page people then learn to distrust.
	const [grid] = await db
		.select({ id: billingPricing.id, saleTiers: billingPricing.saleTiers })
		.from(billingPricing)
		.orderBy(desc(billingPricing.createdAt), desc(billingPricing.id))
		.limit(1);

	if (!grid) {
		console.log('No billing_pricing row: run `bun run db:migrate` first. Skipping usage.');
		return;
	}

	const now = Date.now();
	const events: (typeof usageEvents.$inferInsert)[] = [];
	let spent = new Decimal(0);

	for (let day = 29; day >= 0; day--) {
		// Uneven by design: a flat line per day is the shape no real usage has, and it is the
		// shape that makes a chart look fabricated the moment anyone reads it.
		const requests = Math.round(Math.random() ** 2 * 18);

		for (let i = 0; i < requests; i++) {
			const model = CATALOGUE[Math.floor(Math.random() * CATALOGUE.length)]!;

			// Spread across all three tiers, so the usage page shows the range of prices a real
			// month produces rather than a single band.
			const span = Math.random();
			const prompt =
				span > 0.97
					? 90_000 + Math.floor(Math.random() * 120_000)
					: span > 0.8
						? 9_000 + Math.floor(Math.random() * 60_000)
						: 400 + Math.floor(Math.random() * 7_000);
			const completion = 80 + Math.floor(Math.random() * 2_400);

			const roll = Math.random();
			const status: (typeof USAGE_STATUSES)[number] =
				roll > 0.985 ? 'error' : roll > 0.975 ? 'timeout' : roll > 0.95 ? 'incomplete' : 'success';

			// `incomplete` is billed like a success (§8.1bis): the request ran and the provider
			// charged for it. About one successful request in fifty gets no tier — the rare case
			// where a human has to look — and the usage page only shows that state if it exists.
			const billable = status === 'success' || status === 'incomplete';
			const resolved = billable && Math.random() > 0.02;
			const cost = resolved ? creditsFor(prompt + completion, grid.saleTiers) : null;
			if (cost) spent = spent.plus(cost);

			events.push({
				userId: account.id,
				litellmKeyId: key?.id ?? null,
				model: model.slug,
				promptTokens: prompt,
				completionTokens: completion,
				totalTokens: prompt + completion,
				costCredits: cost,
				pricingId: cost ? grid.id : null,
				latencyMs: status === 'timeout' ? 30_000 : 400 + Math.floor(Math.random() * 3_600),
				ttftMs: billable ? 120 + Math.floor(Math.random() * 900) : null,
				status,
				requestId: `seed-${account.id.slice(0, 8)}-${day}-${i}`,
				createdAt: new Date(now - day * 86_400_000 + i * 97_000)
			});
		}
	}

	if (events.length > 0) {
		await db.insert(usageEvents).values(events).onConflictDoNothing();
	}

	const purchasedAt = new Date(now - 30 * 86_400_000);
	await db
		.insert(creditPurchases)
		.values({
			userId: account.id,
			dodoPaymentId: `seed_${account.id.slice(0, 8)}`,
			amountCents: STARTER.amountCents,
			creditsGranted: String(PURCHASE_CREDITS),
			status: 'succeeded',
			createdAt: purchasedAt,
			completedAt: purchasedAt
		})
		.onConflictDoNothing();

	const adjustmentCredits = 250;
	await db.insert(creditAdjustments).values({
		userId: account.id,
		amount: String(adjustmentCredits),
		label: 'gift',
		reason: 'Seeded example of an admin adjustment.',
		createdAt: new Date(now - 12 * 86_400_000)
	});

	// The balance is set to what the movements add up to. A seed whose balance contradicts its
	// own history is worse than no seed: it teaches you to distrust the page you are testing.
	const balance = new Decimal(PURCHASE_CREDITS).plus(adjustmentCredits).minus(spent);
	await db
		.update(userBilling)
		.set({
			balance: balance.toFixed(6),
			lastPurchaseCredits: String(PURCHASE_CREDITS)
		})
		.where(eq(userBilling.userId, account.id));

	await db.insert(userNotifications).values([
		{
			userId: account.id,
			type: 'purchase_confirmation',
			title: `${PURCHASE_CREDITS.toLocaleString('en-US')} credits added`,
			body: `Your $${STARTER.amountCents / 100} top-up completed.`,
			readAt: new Date(now - 29 * 86_400_000),
			createdAt: purchasedAt
		},
		{
			userId: account.id,
			type: 'credit_adjustment',
			title: '250 credits added by an admin',
			body: 'Seeded example of an admin adjustment.',
			createdAt: new Date(now - 12 * 86_400_000)
		},
		{
			userId: account.id,
			type: 'announcement',
			title: 'Two models joined the catalogue',
			body: 'Qwen 3 Max and DeepSeek V4 are available now.',
			createdAt: new Date(now - 2 * 86_400_000)
		}
	]);

	console.log(
		`Seeded ${events.length} usage events for ${email}, ` +
			`balance ${balance.toFixed(2)} credits, 3 notifications.`
	);
}

main();
