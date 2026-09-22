/**
 * What a request costs, and what it earns.
 *
 * The provider bills a successful request by the tier its *total* token count falls into,
 * not by the token (§8.1bis). There is no cost field to read in their response: the amount
 * is a step function of one variable, and we compute it. This module is that function,
 * plus the arithmetic the admin profitability screen needs to choose a sale grid.
 *
 * Three rules hold everything together:
 *
 * 1. **The upper bound of a tier is inclusive.** 10 000 tokens is the first tier. The
 *    provider's own wording claims 10 000 for both the first and the second tier; this is
 *    the reading we took, and the difference is 4.8× on the request that lands there.
 * 2. **A sale tier may never cross a provider boundary.** If it did, one price would cover
 *    two costs and the dearer one would decide whether we make money. Subdividing below a
 *    boundary is allowed and is not done — subdivision is a margin-capture device, and the
 *    policy is low prices.
 * 3. **Money is a string, never a number.** `numeric(20, 6)` in, decimal string out. A
 *    credit that passes through a JS float has already lost precision, and the losses
 *    accumulate in our favour or theirs at random.
 *
 * Pure: no database, no clock, no I/O. It runs identically in the ingestion service that
 * debits a balance and in the browser that previews a grid before an admin applies it.
 */

import Decimal from 'decimal.js';
import { z } from 'zod';
import { PACK_IDS, type PackId } from './constants';

/**
 * 40 significant digits: token counts reach 10^7 and credit amounts carry 6 decimals, so
 * the 20 of the default would start rounding inside intermediate divisions like
 * `20000 / 60`. This clone is local — it never touches a consumer's Decimal settings.
 */
const D = Decimal.clone({ precision: 40, toExpNeg: -18, toExpPos: 40 });

/** What `numeric(20, 6)` accepts, and the shape every amount in a grid must have. */
export const DECIMAL_STRING = /^\d{1,14}(\.\d{1,6})?$/;

/* -------------------------------------------------------------------------- */
/* Shapes                                                                      */
/* -------------------------------------------------------------------------- */

/** What the provider charges for a request in this band. `upTo` inclusive; `null` = open. */
export type CostTier = { upTo: number | null; cauris: string };

/** What we charge. Same band structure, our own amounts. */
export type SaleTier = { upTo: number | null; credits: string };

/** One row of `billing_pricing`, as the ingestion and the admin screen read it. */
export type PricingGrid = {
	caurisPerUsd: string;
	costTiers: CostTier[];
	saleTiers: SaleTier[];
};

/** Enough of a pack to price it. Structural, so `packs` from this package fits. */
export type PackLike = { id: string; amountCents: number; credits: number };

/**
 * The grid in force at the time of writing (§8.1bis), and the value migration 0003 loads
 * into `billing_pricing`. The migration's SQL literals must stay identical to these.
 */
export const INITIAL_GRID: PricingGrid = {
	caurisPerUsd: '500',
	costTiers: [
		{ upTo: 10_000, cauris: '2.7' },
		{ upTo: 100_000, cauris: '13' },
		{ upTo: null, cauris: '100' }
	],
	saleTiers: [
		{ upTo: 10_000, credits: '3.5' },
		{ upTo: 100_000, credits: '16' },
		{ upTo: null, credits: '125' }
	]
};

/** The default the admin screen starts from. Below 50 % by policy, not by accident (§1). */
export const DEFAULT_TARGET_MARGIN = '0.45';

/* -------------------------------------------------------------------------- */
/* Formatting                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * A decimal string with no exponent and no trailing zeros: `"3.5"`, `"16"`, `"0.8125"`.
 *
 * `numeric` comes back from Postgres as `"500.000000"` and must compare equal to a grid
 * that says `"500"`, so every value that leaves this module passes through here.
 */
export function dec(value: Decimal.Value): string {
	return new D(value).toFixed();
}

/** Rounded to `places`, half away from zero, then canonicalised. Used for ratios. */
function round(value: Decimal.Value, places: number): string {
	return new D(value).toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toFixed();
}

/* -------------------------------------------------------------------------- */
/* The step function                                                           */
/* -------------------------------------------------------------------------- */

/**
 * The first tier whose `upTo` is `null` or at least `tokens`.
 *
 * Returns `null` rather than guessing when the question has no answer: a token count that
 * is not a non-negative integer, an empty list, a list that is not ascending, or a list
 * with no open tier that ends below `tokens`. A `null` here becomes a `NULL` cost on the
 * usage row, which is the case a human looks at rather than one we invent a price for.
 */
export function tierFor<T extends { upTo: number | null }>(
	tokens: number,
	tiers: readonly T[]
): { index: number; tier: T } | null {
	if (!Number.isInteger(tokens) || tokens < 0) return null;
	if (tiers.length === 0) return null;

	// The whole grid is checked before any of it is used. Selecting first and validating as we
	// go would let a disorder further down the list go unnoticed whenever an earlier tier
	// happened to match — pricing a request against a grid we would have rejected. A grid that
	// is malformed anywhere prices nothing, and a human looks at it.
	let previous = -1;
	for (let index = 0; index < tiers.length; index += 1) {
		const bound = tiers[index]!.upTo;

		if (bound === null) {
			// An open tier is only meaningful as the last one; anything after it is unreachable.
			if (index !== tiers.length - 1) return null;
			break;
		}
		if (!Number.isInteger(bound) || bound <= previous) return null;
		previous = bound;
	}

	for (let index = 0; index < tiers.length; index += 1) {
		const bound = tiers[index]!.upTo;
		if (bound === null || tokens <= bound) return { index, tier: tiers[index]! };
	}

	// Ran off the end of a closed grid: this request is priced by nothing.
	return null;
}

/**
 * What we charge for a request of `tokens` billable tokens, as a decimal string.
 * `null` when no tier covers it — the caller stores `cost_credits` as `NULL` and debits
 * nothing.
 */
export function creditsFor(tokens: number, saleTiers: readonly SaleTier[]): string | null {
	const found = tierFor(tokens, saleTiers);
	if (!found) return null;
	if (!DECIMAL_STRING.test(found.tier.credits)) return null;
	return dec(found.tier.credits);
}

/** The provider's own cost for the same request, in cauris. Admin-only. */
export function caurisFor(tokens: number, costTiers: readonly CostTier[]): string | null {
	const found = tierFor(tokens, costTiers);
	if (!found) return null;
	if (!DECIMAL_STRING.test(found.tier.cauris)) return null;
	return dec(found.tier.cauris);
}

/* -------------------------------------------------------------------------- */
/* The basis                                                                   */
/* -------------------------------------------------------------------------- */

/** The raw usage block as the provider reports it, before LiteLLM normalises anything. */
export type UsageLike = {
	inputTokens: number;
	outputTokens: number;
	/** The provider's own total, when they send one. Compared, never used to bill. */
	totalTokens?: number | null;
	/** Tool token counts, which arrive *outside* `usage`. */
	toolUsage?: readonly { totalTokens: number }[];
};

export type BillableTokens = {
	/** `input + output + Σ tool_usage[*].total_tokens` — what the tier is chosen on. */
	tokens: number;
	/**
	 * Set when the provider's announced total disagrees with `input + output`. Not an
	 * arithmetic slip to correct: it means they are counting something we cannot see, so
	 * it is an alert. We still bill on our own basis.
	 */
	divergence: { reported: number; computed: number } | null;
};

/**
 * The tier is chosen on input plus output, and **tool tokens count**. They arrive in a
 * `tool_usage` block outside `usage`, so reading `usage.total_tokens` alone under-bills
 * every request that used a tool.
 *
 * Tool tokens are deliberately excluded from the divergence comparison: the provider's
 * `total_tokens` describes what is inside `usage`, so including them would make every
 * tool-using request look like a discrepancy.
 */
export function billableTokens(usage: UsageLike): BillableTokens {
	const input = usage.inputTokens;
	const output = usage.outputTokens;
	const computed = input + output;

	let tools = 0;
	for (const tool of usage.toolUsage ?? []) tools += tool.totalTokens;

	const reported = usage.totalTokens;
	const divergence =
		typeof reported === 'number' && Number.isFinite(reported) && reported !== computed
			? { reported, computed }
			: null;

	return { tokens: computed + tools, divergence };
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                  */
/* -------------------------------------------------------------------------- */

function checkBands(
	tiers: readonly { upTo: number | null }[],
	amounts: readonly string[],
	what: string
): string[] {
	const problems: string[] = [];
	if (tiers.length === 0) return [`The ${what} grid needs at least one tier.`];

	let previous = -1;
	let sawOpen = false;

	tiers.forEach((tier, index) => {
		if (tier.upTo === null) {
			if (index !== tiers.length - 1) {
				problems.push(`The open-ended ${what} tier must be the last one.`);
			}
			sawOpen = true;
			return;
		}
		if (!Number.isInteger(tier.upTo) || tier.upTo <= 0) {
			problems.push(`A ${what} tier ends at ${tier.upTo}, which is not a whole token count.`);
			return;
		}
		if (tier.upTo <= previous) {
			problems.push(
				`The ${what} tiers must climb: ${formatTokens(tier.upTo)} comes after ${formatTokens(previous)}.`
			);
		}
		previous = tier.upTo;
	});

	if (!sawOpen) {
		problems.push(
			`The last ${what} tier must be open-ended, or a large enough request has no price.`
		);
	}

	amounts.forEach((amount, index) => {
		if (!DECIMAL_STRING.test(amount)) {
			problems.push(`Tier ${index + 1} of the ${what} grid has an unusable amount.`);
		} else if (new D(amount).lte(0)) {
			problems.push(`Tier ${index + 1} of the ${what} grid is priced at zero or less.`);
		}
	});

	return problems;
}

const formatTokens = (n: number) => n.toLocaleString('en-US');

/**
 * Everything wrong with a sale grid, as sentences an admin can act on. `[]` means valid.
 *
 * The rule that earns this function its place: **every provider boundary must also be a
 * sale boundary**. A sale tier that spans one covers two different costs with one price,
 * and the dearer half silently decides the margin.
 */
export function validateSaleGrid(
	saleTiers: readonly SaleTier[],
	costTiers: readonly CostTier[]
): string[] {
	const problems = [
		...checkBands(
			saleTiers,
			saleTiers.map((t) => t.credits),
			'sale'
		),
		...checkBands(
			costTiers,
			costTiers.map((t) => t.cauris),
			'cost'
		)
	];
	if (problems.length > 0) return problems;

	const saleBounds = new Set(saleTiers.map((t) => t.upTo).filter((b): b is number => b !== null));

	for (const cost of costTiers) {
		if (cost.upTo === null || saleBounds.has(cost.upTo)) continue;

		const straddling = saleTiers.find((sale, index) => {
			const from = index === 0 ? 0 : (saleTiers[index - 1]!.upTo ?? 0);
			return from < cost.upTo! && (sale.upTo === null || cost.upTo! < sale.upTo);
		});
		const ends = straddling?.upTo === null ? 'the open-ended sale tier' : undefined;

		problems.push(
			straddling
				? `${ends ?? `A sale tier ending at ${formatTokens(straddling.upTo!)}`} straddles the provider boundary at ${formatTokens(cost.upTo)}: one price would cover two costs, and the dearer one decides the margin.`
				: `The provider boundary at ${formatTokens(cost.upTo)} is not a sale boundary.`
		);
	}

	return problems;
}

export const costTierSchema = z.object({
	upTo: z.number().int().positive().nullable(),
	cauris: z.string().regex(DECIMAL_STRING)
});

export const saleTierSchema = z.object({
	upTo: z.number().int().positive().nullable(),
	credits: z.string().regex(DECIMAL_STRING)
});

export const pricingGridSchema = z
	.object({
		caurisPerUsd: z.string().regex(DECIMAL_STRING),
		costTiers: z.array(costTierSchema).min(1),
		saleTiers: z.array(saleTierSchema).min(1)
	})
	.superRefine((grid, ctx) => {
		if (new D(grid.caurisPerUsd).lte(0)) {
			ctx.addIssue({
				code: 'custom',
				message: 'The purchase rate must be greater than zero.',
				path: ['caurisPerUsd']
			});
		}
		for (const message of validateSaleGrid(grid.saleTiers, grid.costTiers)) {
			ctx.addIssue({ code: 'custom', message, path: ['saleTiers'] });
		}
	});

/* -------------------------------------------------------------------------- */
/* Recommendation                                                              */
/* -------------------------------------------------------------------------- */

/** Credits one dollar buys in this pack — the figure `/pricing` publishes per pack. */
export function creditsPerUsd(pack: PackLike): string {
	return dec(new D(pack.credits).times(100).div(pack.amountCents));
}

/**
 * Rounded to a step a price list can show: 0.5 below 10 credits, 1 up to 100, 5 above.
 * A recommendation nobody would publish verbatim is a recommendation nobody uses.
 */
function toPriceStep(value: Decimal): Decimal {
	const step = value.lt(10) ? new D('0.5') : value.lte(100) ? new D(1) : new D(5);
	return value.div(step).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).times(step);
}

/**
 * One sale tier per provider tier, priced to leave `targetMargin` on the **worst** pack —
 * the one giving the most credits per dollar, because that is the margin an account can
 * actually realise by spending its whole balance in that band.
 *
 * With the initial cost grid and the current packs at 0.45, this reproduces 3.5 / 16 / 125.
 */
export function recommendSaleTiers(
	costTiers: readonly CostTier[],
	caurisPerUsdValue: string,
	packs: readonly PackLike[],
	targetMargin: string = DEFAULT_TARGET_MARGIN
): SaleTier[] {
	const rate = new D(caurisPerUsdValue);
	const keep = new D(1).minus(targetMargin);
	if (rate.lte(0) || keep.lte(0) || packs.length === 0) return [];

	const worstRate = packs.reduce(
		(worst, pack) => Decimal.max(worst, new D(creditsPerUsd(pack))),
		new D(0)
	);

	return costTiers.map((tier) => ({
		upTo: tier.upTo,
		credits: dec(toPriceStep(new D(tier.cauris).div(rate).div(keep).times(worstRate)))
	}));
}

/* -------------------------------------------------------------------------- */
/* Evaluation                                                                  */
/* -------------------------------------------------------------------------- */

export type PackMargin = {
	packId: string;
	creditsPerUsd: string;
	/** What one request in this tier earns, in dollars. */
	revenueUsd: string;
	/** `1 − cost ÷ revenue`, four decimals, negative when the tier loses money. */
	marginRatio: string;
};

export type TierEvaluation = {
	index: number;
	/** First token count in the band. */
	from: number;
	upTo: number | null;
	costCauris: string;
	costUsd: string;
	saleCredits: string;
	/** Cauris owed per credit sold in this band. The largest one sets the reserve. */
	caurisPerCredit: string;
	/** The price below which the most generous pack stops covering its own cost. */
	breakevenCredits: string;
	packs: PackMargin[];
	thinnestMarginRatio: string;
};

export type PackTreasury = {
	packId: string;
	amountUsd: string;
	credits: string;
	creditsPerUsd: string;
	/** Cauris that must exist for this pack's credits to be spendable in the worst band. */
	reserveCauris: string;
	reserveUsd: string;
	withdrawableUsd: string;
	withdrawableRatio: string;
};

export type Evaluation = {
	valid: boolean;
	problems: string[];
	tiers: TierEvaluation[];
	/** The single worst margin anywhere in the grid — the number that decides the policy. */
	thinnest: { tierIndex: number; packId: string; marginRatio: string } | null;
	worstCaurisPerCredit: string | null;
	circulation: { credits: string; reserveCauris: string; reserveUsd: string } | null;
	packs: PackTreasury[];
};

const EMPTY = (problems: string[]): Evaluation => ({
	valid: false,
	problems,
	tiers: [],
	thinnest: null,
	worstCaurisPerCredit: null,
	circulation: null,
	packs: []
});

/**
 * Everything the profitability screen shows, from a grid and the packs.
 *
 * **Never throws.** The admin screen recomputes on every keystroke, so a half-typed grid
 * has to come back as `valid: false` with sentences rather than as an exception that blanks
 * the page mid-edit.
 *
 * The treasury figures answer the question the spec poses in §1: a sold credit is an
 * inference debt, so the reserve is `credits in circulation × max(cauris ÷ credit)` across
 * **all** tiers — the worst ratio, never the average, because nothing obliges a user to
 * spread their spending the way an average assumes.
 */
export function evaluate(
	grid: PricingGrid,
	packs: readonly PackLike[],
	options?: { creditsInCirculation?: string | null }
): Evaluation {
	try {
		const problems = validateSaleGrid(grid.saleTiers, grid.costTiers);
		if (!DECIMAL_STRING.test(grid.caurisPerUsd) || new D(grid.caurisPerUsd).lte(0)) {
			problems.push('The purchase rate must be a number greater than zero.');
		}
		if (packs.length === 0) problems.push('There are no packs to measure a margin against.');
		if (problems.length > 0) return EMPTY(problems);

		const rate = new D(grid.caurisPerUsd);
		const rates = packs.map((pack) => ({ pack, perUsd: new D(creditsPerUsd(pack)) }));

		const tiers: TierEvaluation[] = grid.saleTiers.map((sale, index) => {
			const from = index === 0 ? 0 : (grid.saleTiers[index - 1]!.upTo ?? 0) + 1;
			// The cost of a band is the cost of its dearest token — the tier the band's top
			// falls into, or the open tier when the band itself is open.
			const probe = sale.upTo ?? Number.MAX_SAFE_INTEGER;
			const cost = new D(
				tierFor(probe, grid.costTiers)?.tier.cauris ??
					grid.costTiers[grid.costTiers.length - 1]!.cauris
			);
			const costUsd = cost.div(rate);
			const credits = new D(sale.credits);

			const perPack: PackMargin[] = rates.map(({ pack, perUsd }) => {
				const revenue = credits.div(perUsd);
				return {
					packId: pack.id,
					creditsPerUsd: dec(perUsd),
					revenueUsd: round(revenue, 6),
					marginRatio: round(new D(1).minus(costUsd.div(revenue)), 4)
				};
			});

			return {
				index,
				from,
				upTo: sale.upTo,
				costCauris: dec(cost),
				costUsd: round(costUsd, 6),
				saleCredits: dec(credits),
				caurisPerCredit: round(cost.div(credits), 6),
				breakevenCredits: round(
					costUsd.times(rates.reduce((w, r) => Decimal.max(w, r.perUsd), new D(0))),
					4
				),
				packs: perPack,
				thinnestMarginRatio: perPack.reduce(
					(worst, p) => (new D(p.marginRatio).lt(worst) ? p.marginRatio : worst),
					perPack[0]!.marginRatio
				)
			};
		});

		let thinnest: Evaluation['thinnest'] = null;
		for (const tier of tiers) {
			for (const pack of tier.packs) {
				if (thinnest === null || new D(pack.marginRatio).lt(thinnest.marginRatio)) {
					thinnest = { tierIndex: tier.index, packId: pack.packId, marginRatio: pack.marginRatio };
				}
			}
		}

		const worst = tiers.reduce(
			(w, tier) => Decimal.max(w, new D(tier.caurisPerCredit)),
			new D(0)
		);

		const packTreasury: PackTreasury[] = rates.map(({ pack, perUsd }) => {
			const amountUsd = new D(pack.amountCents).div(100);
			const reserveCauris = new D(pack.credits).times(worst);
			const reserveUsd = reserveCauris.div(rate);
			const withdrawable = amountUsd.minus(reserveUsd);
			return {
				packId: pack.id,
				amountUsd: dec(amountUsd),
				credits: dec(pack.credits),
				creditsPerUsd: dec(perUsd),
				reserveCauris: round(reserveCauris, 6),
				reserveUsd: round(reserveUsd, 6),
				withdrawableUsd: round(withdrawable, 6),
				withdrawableRatio: round(withdrawable.div(amountUsd), 4)
			};
		});

		const outstanding = options?.creditsInCirculation;
		const circulation =
			typeof outstanding === 'string' && DECIMAL_STRING.test(outstanding)
				? {
						credits: dec(outstanding),
						reserveCauris: round(new D(outstanding).times(worst), 6),
						reserveUsd: round(new D(outstanding).times(worst).div(rate), 6)
					}
				: null;

		return {
			valid: true,
			problems: [],
			tiers,
			thinnest,
			worstCaurisPerCredit: dec(worst),
			circulation,
			packs: packTreasury
		};
	} catch {
		// A malformed draft must read as invalid, not blank the screen an admin is typing into.
		return EMPTY(['This grid could not be evaluated. Check every amount and boundary.']);
	}
}

/** Re-exported so a caller can type a pack id without importing two modules. */
export { PACK_IDS, type PackId };
