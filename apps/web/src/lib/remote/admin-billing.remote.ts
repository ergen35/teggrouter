import { form, query } from '$app/server';
import { z } from 'zod';
import {
	billingPricing,
	desc,
	eq,
	isNull,
	latestBillingPricing,
	ne,
	or,
	sql,
	user,
	userBilling,
	userNotifications
} from '@teggrouter/db';
import {
	DECIMAL_STRING,
	dec,
	evaluate,
	packs,
	type CostTier,
	type Evaluation,
	type PricingGrid,
	type SaleTier
} from '@teggrouter/shared';
import { db } from '#lib/server/db';
import { requireAdminActor } from '#lib/server/admin-guards';

/*
 * Nothing below is exported except the two remote functions and their types. A `.remote.ts`
 * module may export remote functions and nothing else — `bun run dev` serves an exported
 * `const` without complaint, and only the production build refuses it.
 *
 * The one rule this whole module exists to enforce (schema/billing.ts): `cauris_per_usd` and
 * `cost_tiers` are read only behind `requireAdminActor()`, never by a moderator, never by a
 * public query.
 */

/**
 * The phrase an admin must type to apply a new grid. Not a checkbox — a checkbox is ticked
 * without being read, and this write reprices every balance on the platform, including ones
 * the clicking admin will never see reconciled.
 */
const CONFIRM_PHRASE = 'reprice every balance';

/** Empty string means "open-ended" in the form; everything else must be a token count. */
const upToInput = z
	.string()
	.trim()
	.refine(
		(value) => value === '' || /^\d+$/.test(value),
		'A whole number of tokens, or empty for open-ended.'
	)
	.transform((value) => (value === '' ? null : Number(value)));

const amountInput = z.string().trim().min(1, 'Required.');

const costRowSchema = z.object({ upTo: upToInput, cauris: amountInput });
const saleRowSchema = z.object({ upTo: upToInput, credits: amountInput });

const applyBillingPolicySchema = z.object({
	caurisPerUsd: amountInput,
	costTiers: z.array(costRowSchema).min(1).max(12),
	saleTiers: z.array(saleRowSchema).min(1).max(12),
	note: z
		.string()
		.trim()
		.min(3, 'Say why this grid replaces the last one — the next admin reads it.')
		.max(500, 'Keep the note under 500 characters.'),
	confirmPhrase: z.string()
});

export type BillingHistoryRow = {
	id: string;
	note: string;
	createdAt: Date;
	createdByEmail: string | null;
};

export type BillingPolicyState = {
	current: {
		id: string;
		caurisPerUsd: string;
		costTiers: CostTier[];
		saleTiers: SaleTier[];
		note: string;
		createdAt: Date;
	};
	history: BillingHistoryRow[];
	packs: { id: string; amountCents: number; credits: number }[];
	creditsInCirculation: string;
	evaluation: Evaluation;
};

export type ApplyBillingPolicyResult =
	{ ok: true; id: string; announced: boolean } | { ok: false; problems: string[] };

/** Sum of every account's balance — never negative, `user_billing.balance` cannot go below 0. */
async function creditsInCirculation(): Promise<string> {
	const [row] = await db
		.select({ total: sql<string>`coalesce(sum(${userBilling.balance}), 0)` })
		.from(userBilling);
	return dec(row?.total ?? '0');
}

/**
 * Everything `/admin/billing` shows, in one round trip: the grid in force, the twenty most
 * recent versions before it, the packs a margin is measured against, and the evaluation of
 * the current grid — computed here with the exact function the browser re-runs on every
 * keystroke of a draft, so the two never disagree about what a number means.
 */
export const getBillingPolicy = query(async (): Promise<BillingPolicyState> => {
	requireAdminActor();

	const current = await latestBillingPricing(db);
	if (!current) {
		// Migration 0003 seeds the first row; this only fires against a database that skipped it.
		throw new Error('No billing_pricing row exists — has the billing_foundation migration run?');
	}

	const history = await db
		.select({
			id: billingPricing.id,
			note: billingPricing.note,
			createdAt: billingPricing.createdAt,
			createdByEmail: user.email
		})
		.from(billingPricing)
		// Left, not inner: `created_by` is `set null`, and a deleted admin's past grid must not
		// disappear from the history the next admin reads.
		.leftJoin(user, eq(user.id, billingPricing.createdBy))
		// The grid in force is excluded — it already has its own section above, with its own
		// note and date.
		.where(ne(billingPricing.id, current.id))
		.orderBy(desc(billingPricing.createdAt), desc(billingPricing.id))
		.limit(20);

	const circulation = await creditsInCirculation();

	const grid: PricingGrid = {
		caurisPerUsd: current.caurisPerUsd,
		costTiers: current.costTiers,
		saleTiers: current.saleTiers
	};

	return {
		current: {
			id: current.id,
			caurisPerUsd: current.caurisPerUsd,
			costTiers: current.costTiers,
			saleTiers: current.saleTiers,
			note: current.note,
			createdAt: current.createdAt
		},
		history,
		packs: packs.map(({ id, amountCents, credits }) => ({ id, amountCents, credits })),
		creditsInCirculation: circulation,
		evaluation: evaluate(grid, packs, { creditsInCirculation: circulation })
	};
});

/** `true` when the sale tiers actually changed — an admin re-saving the same grid with a new
 *  note (a correction, a clarification) must not page every user for nothing. */
function saleTiersChanged(before: SaleTier[], after: SaleTier[]): boolean {
	if (before.length !== after.length) return true;
	return before.some((tier, i) => {
		const next = after[i]!;
		return tier.upTo !== next.upTo || dec(tier.credits) !== dec(next.credits);
	});
}

/**
 * Writes a new version of `billing_pricing`. Append-only (schema/billing.ts) — this never
 * updates or deletes a row, because `usage_events.pricing_id` points at whichever version
 * produced each debit.
 *
 * Re-evaluates the submitted grid with the same `evaluate()` the browser used to preview it,
 * and refuses anything the browser itself would have flagged `valid: false` — the client-side
 * check is a preview for the admin typing, never the authority on what gets written.
 */
export const applyBillingPolicy = form(
	applyBillingPolicySchema,
	async (input): Promise<ApplyBillingPolicyResult> => {
		const actor = requireAdminActor();

		if (input.confirmPhrase !== CONFIRM_PHRASE) {
			return { ok: false, problems: [`Type "${CONFIRM_PHRASE}" exactly to confirm.`] };
		}

		const grid: PricingGrid = {
			caurisPerUsd: input.caurisPerUsd,
			costTiers: input.costTiers,
			saleTiers: input.saleTiers
		};

		if (!DECIMAL_STRING.test(grid.caurisPerUsd)) {
			return { ok: false, problems: ['The purchase rate must be a plain decimal amount.'] };
		}
		for (const tier of grid.costTiers) {
			if (!DECIMAL_STRING.test(tier.cauris)) {
				return { ok: false, problems: ['Every cost tier needs a plain decimal amount.'] };
			}
		}
		for (const tier of grid.saleTiers) {
			if (!DECIMAL_STRING.test(tier.credits)) {
				return { ok: false, problems: ['Every sale tier needs a plain decimal amount.'] };
			}
		}

		const evaluation = evaluate(grid, packs);
		if (!evaluation.valid) {
			return { ok: false, problems: evaluation.problems };
		}

		const previous = await latestBillingPricing(db);
		const changed = !previous || saleTiersChanged(previous.saleTiers, grid.saleTiers);

		const [inserted] = await db
			.insert(billingPricing)
			.values({
				caurisPerUsd: dec(grid.caurisPerUsd),
				costTiers: grid.costTiers.map((t) => ({ upTo: t.upTo, cauris: dec(t.cauris) })),
				saleTiers: grid.saleTiers.map((t) => ({ upTo: t.upTo, credits: dec(t.credits) })),
				note: input.note,
				createdBy: actor.id
			})
			.returning({ id: billingPricing.id });

		if (!inserted) throw new Error('billing_pricing insert returned no row.');

		/*
		 * §5's "no grandfathering" clause — a reprice applies to credits already held, and the
		 * notice for that is this notification. Same shape as `sendAnnouncement`'s "everyone"
		 * scope: one row per non-banned account, written in a single INSERT ... SELECT rather
		 * than one insert per recipient.
		 */
		if (changed) {
			await db.insert(userNotifications).select(
				db
					.select({
						id: sql<string>`gen_random_uuid()`.as('id'),
						userId: user.id,
						type: sql<string>`'announcement'::text`.as('type'),
						title: sql<string>`'Credit prices have changed'::text`.as('title'),
						body: sql<string>`'The credit price for new requests has changed, including for credits you already hold. Check the current rates on the pricing page.'::text`.as(
							'body'
						),
						relatedId: sql<string>`${inserted.id}::text`.as('related_id'),
						readAt: sql<Date | null>`null::timestamptz`.as('read_at'),
						createdAt: sql<Date>`now()`.as('created_at')
					})
					.from(user)
					.where(or(isNull(user.banned), eq(user.banned, false)))
			);
		}

		void getBillingPolicy().refresh();

		return { ok: true, id: inserted.id, announced: changed };
	}
);
