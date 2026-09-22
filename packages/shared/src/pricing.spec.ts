import { describe, expect, it } from 'bun:test';
import Decimal from 'decimal.js';
import {
	billableTokens,
	caurisFor,
	creditsFor,
	creditsPerUsd,
	dec,
	evaluate,
	INITIAL_GRID,
	pricingGridSchema,
	recommendSaleTiers,
	tierFor,
	validateSaleGrid,
	type CostTier,
	type SaleTier
} from './pricing';
import { packs } from './packs';
import fixtures from './tier-fixtures.json' with { type: 'json' };

const D = Decimal.clone({ precision: 40 });

const SALE = INITIAL_GRID.saleTiers;
const COST = INITIAL_GRID.costTiers;

describe('tierFor', () => {
	// The same cases the proxy's Python mirror runs. If these two suites ever disagree,
	// the balance hook is refusing requests at a different boundary than the one we bill on.
	for (const testCase of fixtures.cases) {
		it(`puts ${testCase.tokens.toLocaleString('en-US')} tokens in tier ${testCase.tier}${testCase.why ? ` — ${testCase.why}` : ''}`, () => {
			expect(tierFor(testCase.tokens, fixtures.tiers)?.index).toBe(testCase.tier);
		});
	}

	it('refuses a token count that is not a whole non-negative number', () => {
		expect(tierFor(-1, SALE)).toBeNull();
		expect(tierFor(1.5, SALE)).toBeNull();
		expect(tierFor(Number.NaN, SALE)).toBeNull();
		expect(tierFor(Number.POSITIVE_INFINITY, SALE)).toBeNull();
	});

	it('refuses an empty grid', () => {
		expect(tierFor(100, [])).toBeNull();
	});

	it('refuses a grid that never opens, once the request runs off the end', () => {
		const closed: SaleTier[] = [
			{ upTo: 10_000, credits: '3.5' },
			{ upTo: 100_000, credits: '16' }
		];
		expect(tierFor(100_000, closed)?.index).toBe(1);
		expect(tierFor(100_001, closed)).toBeNull();
	});

	it('refuses a grid whose bounds do not climb', () => {
		expect(
			tierFor(50, [
				{ upTo: 100, credits: '1' },
				{ upTo: 50, credits: '2' },
				{ upTo: null, credits: '3' }
			])
		).toBeNull();
	});

	it('refuses an open tier that is not last, because nothing after it is reachable', () => {
		expect(
			tierFor(50, [
				{ upTo: null, credits: '1' },
				{ upTo: 100, credits: '2' }
			])
		).toBeNull();
	});
});

describe('creditsFor and caurisFor', () => {
	it('prices the exact boundaries', () => {
		expect(creditsFor(9_999, SALE)).toBe('3.5');
		expect(creditsFor(10_000, SALE)).toBe('3.5');
		expect(creditsFor(10_001, SALE)).toBe('16');
		expect(creditsFor(100_000, SALE)).toBe('16');
		expect(creditsFor(100_001, SALE)).toBe('125');
	});

	it('returns null when no tier covers the request', () => {
		expect(creditsFor(-1, SALE)).toBeNull();
		expect(creditsFor(1_000, [])).toBeNull();
	});

	it('gives the provider cost on the same bands', () => {
		expect(caurisFor(10_000, COST)).toBe('2.7');
		expect(caurisFor(10_001, COST)).toBe('13');
		expect(caurisFor(100_001, COST)).toBe('100');
	});
});

describe('billableTokens', () => {
	it('adds tool tokens, which can push a request into the next tier', () => {
		// 9 000 + 900 = 9 900 is tier 0. The 200 tool tokens make it 10 100, which is tier 1.
		// Reading usage.total_tokens alone would bill 3.5 credits instead of 16.
		const usage = {
			inputTokens: 9_000,
			outputTokens: 900,
			totalTokens: 9_900,
			toolUsage: [{ totalTokens: 200 }]
		};
		const basis = billableTokens(usage);

		expect(basis.tokens).toBe(10_100);
		expect(creditsFor(basis.tokens, SALE)).toBe('16');
		expect(creditsFor(usage.totalTokens, SALE)).toBe('3.5');
	});

	it('sums several tool blocks', () => {
		expect(
			billableTokens({
				inputTokens: 100,
				outputTokens: 50,
				toolUsage: [{ totalTokens: 10 }, { totalTokens: 5 }]
			}).tokens
		).toBe(165);
	});

	it('is just input plus output when no tool ran', () => {
		expect(billableTokens({ inputTokens: 1_200, outputTokens: 300 }).tokens).toBe(1_500);
	});

	it('reports no divergence when the provider total agrees', () => {
		expect(
			billableTokens({ inputTokens: 1_200, outputTokens: 300, totalTokens: 1_500 }).divergence
		).toBeNull();
	});

	it('reports a divergence when the provider counts something we cannot see', () => {
		expect(
			billableTokens({ inputTokens: 1_200, outputTokens: 300, totalTokens: 1_700 }).divergence
		).toEqual({ reported: 1_700, computed: 1_500 });
	});

	it('does not call tool tokens a divergence', () => {
		// The provider's total describes what is inside `usage`; tool tokens arrive outside it.
		// Counting them here would flag every tool-using request as a discrepancy.
		expect(
			billableTokens({
				inputTokens: 1_200,
				outputTokens: 300,
				totalTokens: 1_500,
				toolUsage: [{ totalTokens: 400 }]
			}).divergence
		).toBeNull();
	});

	it('reports no divergence when the provider sends no total', () => {
		expect(billableTokens({ inputTokens: 10, outputTokens: 5 }).divergence).toBeNull();
		expect(
			billableTokens({ inputTokens: 10, outputTokens: 5, totalTokens: null }).divergence
		).toBeNull();
	});
});

describe('validateSaleGrid', () => {
	it('accepts the grid we ship', () => {
		expect(validateSaleGrid(SALE, COST)).toEqual([]);
	});

	it('rejects a sale tier that straddles a provider boundary, and names the boundary', () => {
		const straddling: SaleTier[] = [
			{ upTo: 20_000, credits: '5' },
			{ upTo: 100_000, credits: '16' },
			{ upTo: null, credits: '125' }
		];
		const problems = validateSaleGrid(straddling, COST);

		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain('10,000');
		expect(problems[0]).toContain('20,000');
	});

	it('accepts subdividing below a boundary', () => {
		// Allowed, and deliberately not used: subdivision is a margin-capture device.
		expect(
			validateSaleGrid(
				[
					{ upTo: 5_000, credits: '2' },
					{ upTo: 10_000, credits: '3.5' },
					{ upTo: 100_000, credits: '16' },
					{ upTo: null, credits: '125' }
				],
				COST
			)
		).toEqual([]);
	});

	it('rejects an open sale tier that swallows a provider boundary', () => {
		const problems = validateSaleGrid(
			[
				{ upTo: 10_000, credits: '3.5' },
				{ upTo: null, credits: '16' }
			],
			COST
		);
		expect(problems.some((p) => p.includes('100,000'))).toBe(true);
	});

	it('rejects a grid with no open tier', () => {
		const problems = validateSaleGrid(
			[
				{ upTo: 10_000, credits: '3.5' },
				{ upTo: 100_000, credits: '16' }
			],
			COST
		);
		expect(problems.some((p) => p.includes('open-ended'))).toBe(true);
	});

	it('rejects two open tiers', () => {
		const problems = validateSaleGrid(
			[
				{ upTo: null, credits: '3.5' },
				{ upTo: null, credits: '16' }
			],
			COST
		);
		expect(problems.length).toBeGreaterThan(0);
	});

	it('rejects a free tier', () => {
		const problems = validateSaleGrid(
			[
				{ upTo: 10_000, credits: '0' },
				{ upTo: 100_000, credits: '16' },
				{ upTo: null, credits: '125' }
			],
			COST
		);
		expect(problems.some((p) => p.includes('zero'))).toBe(true);
	});

	it('rejects bounds that do not climb', () => {
		const problems = validateSaleGrid(
			[
				{ upTo: 100_000, credits: '16' },
				{ upTo: 10_000, credits: '3.5' },
				{ upTo: null, credits: '125' }
			],
			COST
		);
		expect(problems.some((p) => p.includes('climb'))).toBe(true);
	});
});

describe('recommendSaleTiers', () => {
	it('reproduces the grid we ship, at the 45% target', () => {
		expect(recommendSaleTiers(COST, '500', packs, '0.45')).toEqual(SALE);
	});

	it('produces a grid that passes its own validation', () => {
		const suggested = recommendSaleTiers(COST, '500', packs, '0.3');
		expect(validateSaleGrid(suggested, COST)).toEqual([]);
	});

	it('keeps the provider boundaries', () => {
		expect(recommendSaleTiers(COST, '500', packs, '0.2').map((t) => t.upTo)).toEqual([
			10_000,
			100_000,
			null
		]);
	});

	it('asks for more when the target margin is higher', () => {
		const lean = recommendSaleTiers(COST, '500', packs, '0.2');
		const fat = recommendSaleTiers(COST, '500', packs, '0.6');
		expect(Number(fat[1]!.credits)).toBeGreaterThan(Number(lean[1]!.credits));
	});

	it('returns nothing rather than a free grid when the target is impossible', () => {
		expect(recommendSaleTiers(COST, '500', packs, '1')).toEqual([]);
		expect(recommendSaleTiers(COST, '0', packs, '0.45')).toEqual([]);
	});
});

describe('evaluate', () => {
	const result = evaluate(INITIAL_GRID, packs, { creditsInCirculation: '34000' });

	it('is valid', () => {
		expect(result.valid).toBe(true);
		expect(result.problems).toEqual([]);
	});

	// The nine margins printed in §8.1bis. If this table moves, the spec is wrong or we are.
	const expected = [
		{ tier: 0, starter: '0.5063', standard: '0.4857', scale: '0.4754' },
		{ tier: 1, starter: '0.48', standard: '0.4583', scale: '0.4475' },
		{ tier: 2, starter: '0.488', standard: '0.4667', scale: '0.456' }
	];

	for (const row of expected) {
		it(`reproduces the §8.1bis margins for tier ${row.tier}`, () => {
			const tier = result.tiers[row.tier]!;
			const margin = (id: string) => tier.packs.find((p) => p.packId === id)!.marginRatio;

			expect(margin('starter')).toBe(row.starter);
			expect(margin('standard')).toBe(row.standard);
			expect(margin('scale')).toBe(row.scale);
		});
	}

	it('finds the thinnest margin in the middle tier on the biggest pack', () => {
		// Not the cheapest tier, not the dearest: the one in the middle. Which is the point —
		// the tier that sets the reserve is wherever it happens to be.
		expect(result.thinnest).toEqual({ tierIndex: 1, packId: 'scale', marginRatio: '0.4475' });
	});

	it('takes the worst cauris-per-credit across every tier, not the average', () => {
		expect(result.worstCaurisPerCredit).toBe('0.8125');
		expect(result.tiers.map((t) => t.caurisPerCredit)).toEqual(['0.771429', '0.8125', '0.8']);
	});

	it('reserves against credits in circulation at that worst ratio', () => {
		expect(result.circulation).toEqual({
			credits: '34000',
			reserveCauris: '27625',
			reserveUsd: '55.25'
		});
	});

	it('makes the withdrawable share of a pack equal the thinnest margin', () => {
		// The rule from §1: what you can safely take out of a pack is exactly the margin of
		// its least profitable tier.
		const scale = result.packs.find((p) => p.packId === 'scale')!;

		expect(scale.reserveUsd).toBe('55.25');
		expect(scale.withdrawableUsd).toBe('44.75');
		expect(scale.withdrawableRatio).toBe(result.thinnest!.marginRatio);
	});

	it('reports the breakeven price per tier', () => {
		expect(result.tiers.map((t) => t.breakevenCredits)).toEqual(['1.836', '8.84', '68']);
	});

	it('publishes each pack rate, rising with the pack', () => {
		expect(result.packs.map((p) => p.creditsPerUsd)).toEqual([
			'320',
			'333.3333333333333333333333333333333333333',
			'340'
		]);
	});

	it('does not throw on a half-typed grid', () => {
		const broken = evaluate(
			{ caurisPerUsd: '', costTiers: COST, saleTiers: [{ upTo: 10_000, credits: '' }] },
			packs
		);
		expect(broken.valid).toBe(false);
		expect(broken.problems.length).toBeGreaterThan(0);
		expect(broken.tiers).toEqual([]);
	});

	it('reports a loss as a negative margin rather than hiding it', () => {
		const losing = evaluate(
			{ ...INITIAL_GRID, saleTiers: [{ upTo: null, credits: '0.001' }], costTiers: [COST[2]!] },
			packs
		);
		expect(losing.valid).toBe(true);
		expect(Number(losing.thinnest!.marginRatio)).toBeLessThan(0);
	});

	it('omits the circulation figure when nothing is outstanding', () => {
		expect(evaluate(INITIAL_GRID, packs).circulation).toBeNull();
	});
});

describe('decimal handling', () => {
	it('reads a numeric column the same as a hand-written grid', () => {
		// Postgres returns numeric(20,6) as "500.000000"; the admin screen submits "500".
		expect(dec('500.000000')).toBe('500');
		expect(evaluate({ ...INITIAL_GRID, caurisPerUsd: '500.000000' }, packs)).toEqual(
			evaluate(INITIAL_GRID, packs)
		);
	});

	it('never emits exponent notation', () => {
		const everything = JSON.stringify(evaluate(INITIAL_GRID, packs, { creditsInCirculation: '1' }));
		expect(everything).not.toContain('e-');
		expect(everything).not.toContain('e+');
	});

	it('sums small costs exactly, where a float would not', () => {
		// Three Express requests cost 2.7 cauris each. In IEEE 754 that sums to
		// 8.100000000000001, and a day of those drifts a treasury figure by a visible amount.
		const three = [1, 2, 3].map(() => caurisFor(5_000, COST)!);

		expect(three).toEqual(['2.7', '2.7', '2.7']);
		expect(three.reduce((total, c) => total + Number(c), 0)).not.toBe(8.1);
		expect(dec(three.reduce((total, c) => new D(total).plus(c), new D(0)))).toBe('8.1');
	});

	it('gives each pack its rate as a canonical string', () => {
		expect(creditsPerUsd(packs[0]!)).toBe('320');
		expect(creditsPerUsd(packs[2]!)).toBe('340');
	});
});

describe('pricingGridSchema', () => {
	it('accepts the initial grid', () => {
		expect(pricingGridSchema.safeParse(INITIAL_GRID).success).toBe(true);
	});

	it('rejects more than six decimals, which numeric(20,6) would silently round', () => {
		expect(
			pricingGridSchema.safeParse({
				...INITIAL_GRID,
				saleTiers: [{ upTo: null, credits: '1.1234567' }]
			}).success
		).toBe(false);
	});

	it('rejects exponent notation', () => {
		expect(
			pricingGridSchema.safeParse({ ...INITIAL_GRID, caurisPerUsd: '5e2' }).success
		).toBe(false);
	});

	it('carries the straddling message through as an issue on saleTiers', () => {
		const parsed = pricingGridSchema.safeParse({
			...INITIAL_GRID,
			saleTiers: [
				{ upTo: 20_000, credits: '5' },
				{ upTo: 100_000, credits: '16' },
				{ upTo: null, credits: '125' }
			] satisfies SaleTier[]
		});

		expect(parsed.success).toBe(false);
		if (parsed.success) return;
		expect(parsed.error.issues[0]!.path).toEqual(['saleTiers']);
		expect(parsed.error.issues[0]!.message).toContain('10,000');
	});

	it('rejects a purchase rate of zero', () => {
		expect(pricingGridSchema.safeParse({ ...INITIAL_GRID, caurisPerUsd: '0' }).success).toBe(
			false
		);
	});
});

describe('the cost grid itself', () => {
	it('matches what the provider charges, at the rate we buy at', () => {
		// 1 $ = 500 cauris. Stated here so a change to INITIAL_GRID has to face this test.
		expect(INITIAL_GRID.caurisPerUsd).toBe('500');
		expect(COST.map((t: CostTier) => t.cauris)).toEqual(['2.7', '13', '100']);
	});

	it('keeps every margin under 50%, which is the policy and not an accident', () => {
		const { tiers } = evaluate(INITIAL_GRID, packs);
		for (const tier of tiers) {
			for (const pack of tier.packs) {
				expect(Number(pack.marginRatio)).toBeLessThan(0.51);
			}
		}
	});
});
