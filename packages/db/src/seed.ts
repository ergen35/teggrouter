/**
 * Demonstration data.
 *
 * Everything written here is invented so the catalogue, dashboard and charts can be judged
 * before the real integrations exist. It is not a fixture the product depends on, and none
 * of it should ever reach a production database — `db:seed` refuses unless the connection
 * looks local, and prints what it wrote.
 */
import { eq, sql } from 'drizzle-orm';
import { createDb } from './index';
import { user } from './auth.schema';
import { creditAdjustments, creditPurchases, userBilling } from './schema/credits';
import { models, modelDocs, modelHealthChecks } from './schema/models';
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

const CATALOGUE = [
	{ slug: 'claude-opus-5', litellm: 'anthropic/claude-opus-5', name: 'Claude Opus 5', provider: 'Anthropic', ctx: 200_000, note: '12 credits per million input tokens, 60 per million output.', order: 10 },
	{ slug: 'claude-sonnet-5', litellm: 'anthropic/claude-sonnet-5', name: 'Claude Sonnet 5', provider: 'Anthropic', ctx: 200_000, note: '3 credits per million input tokens, 15 per million output.', order: 20 },
	{ slug: 'gpt-5-6-terra', litellm: 'openai/gpt-5.6-terra', name: 'GPT-5.6 Terra', provider: 'OpenAI', ctx: 400_000, note: '8 credits per million input tokens, 32 per million output.', order: 30 },
	{ slug: 'gpt-5-6-mini', litellm: 'openai/gpt-5.6-mini', name: 'GPT-5.6 Mini', provider: 'OpenAI', ctx: 400_000, note: '1 credit per million input tokens, 4 per million output.', order: 40 },
	{ slug: 'gemini-3-5-pro', litellm: 'gemini/gemini-3.5-pro', name: 'Gemini 3.5 Pro', provider: 'Google', ctx: 1_000_000, note: '5 credits per million input tokens, 20 per million output.', order: 50 },
	{ slug: 'llama-4-405b', litellm: 'together/llama-4-405b', name: 'Llama 4 405B', provider: 'Meta', ctx: 128_000, note: '2 credits per million input tokens, 2 per million output.', order: 60 },
	{ slug: 'deepseek-v4', litellm: 'deepseek/deepseek-v4', name: 'DeepSeek V4', provider: 'DeepSeek', ctx: 128_000, note: '0.6 credits per million input tokens, 1.8 per million output.', order: 70 },
	{ slug: 'qwen-3-max', litellm: 'qwen/qwen-3-max', name: 'Qwen 3 Max', provider: 'Alibaba', ctx: 256_000, note: '1.2 credits per million input tokens, 4 per million output.', order: 80 }
];

const doc = (m: (typeof CATALOGUE)[number]) => `## Overview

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
				litellmModelName: m.litellm,
				displayName: m.name,
				provider: m.provider,
				description: `${m.provider}'s ${m.name}, served through the teggrouter API.`,
				contextLength: m.ctx,
				pricingNote: m.note,
				sortOrder: m.order,
				isActive: true
			}))
		)
		.onConflictDoNothing();

	await db
		.insert(modelDocs)
		.values(CATALOGUE.map((m) => ({ modelSlug: m.slug, contentMd: doc(m) })))
		.onConflictDoNothing();

	// Thirty days of five-minute samples would be 8,640 rows per model; one an hour is enough
	// to draw an availability strip and keeps the seed quick.
	const now = Date.now();
	const samples = CATALOGUE.flatMap((m) =>
		Array.from({ length: 24 * 30 }, (_, i) => {
			const available = Math.random() > (m.slug === 'gemini-3-5-pro' ? 0.04 : 0.008);
			return {
				modelSlug: m.slug,
				checkedAt: new Date(now - i * 3_600_000),
				isAvailable: available,
				latencyMs: available ? 180 + Math.round(Math.random() * 420) : null
			};
		})
	);

	await db.insert(modelHealthChecks).values(samples);

	const [{ count }] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(modelHealthChecks);

	console.log(`Seeded ${CATALOGUE.length} models, ${CATALOGUE.length} docs, ${count} health samples.`);

	if (seedUserEmail) {
		await seedAccount(db, seedUserEmail);
	} else {
		console.log('No SEED_USER_EMAIL: the catalogue is seeded, but no account has usage.');
	}

	console.log('This is demonstration data. Clear it with `bun run db:seed:reset`.');
	process.exit(0);
}

/** Credits are `numeric(20, 6)`; whole micro-credits keep the arithmetic exact in integers. */
const MICRO = 1_000_000;
const toCredits = (micro: number) => (micro / MICRO).toFixed(6);

const PURCHASE_CREDITS = 6500;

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

	const now = Date.now();
	const events: (typeof usageEvents.$inferInsert)[] = [];
	let spentMicro = 0;

	for (let day = 29; day >= 0; day--) {
		// Uneven by design: a flat line per day is the shape no real usage has, and it is the
		// shape that makes a chart look fabricated the moment anyone reads it.
		const requests = Math.round(Math.random() ** 2 * 18);

		for (let i = 0; i < requests; i++) {
			const model = CATALOGUE[Math.floor(Math.random() * CATALOGUE.length)];
			const prompt = 400 + Math.floor(Math.random() * 12_000);
			const completion = 80 + Math.floor(Math.random() * 2_400);
			const roll = Math.random();
			const status = roll > 0.97 ? 'error' : roll > 0.955 ? 'timeout' : 'success';

			// One request in twenty carries no cost: the provider did not report `usage.credits`,
			// so it was never debited (§8.1bis). The usage page counts these separately, and that
			// count is only meaningful if the seed actually produces some.
			const billed = status === 'success' && Math.random() > 0.05;
			const costMicro = billed ? 20_000 + Math.floor(Math.random() * 380_000) : 0;
			if (billed) spentMicro += costMicro;

			events.push({
				userId: account.id,
				litellmKeyId: key?.id ?? null,
				model: model.litellm,
				promptTokens: prompt,
				completionTokens: completion,
				totalTokens: prompt + completion,
				costCredits: billed ? toCredits(costMicro) : null,
				latencyMs: status === 'timeout' ? 30_000 : 400 + Math.floor(Math.random() * 3_600),
				ttftMs: status === 'success' ? 120 + Math.floor(Math.random() * 900) : null,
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
			amountCents: 2500,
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
	const balance = PURCHASE_CREDITS + adjustmentCredits - spentMicro / MICRO;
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
			title: '6,500 credits added',
			body: 'Your $25 top-up completed.',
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
