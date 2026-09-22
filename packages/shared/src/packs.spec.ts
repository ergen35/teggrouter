import { describe, expect, it } from 'bun:test';
import { formatUsd, packById, packs } from './packs';
import { creditsPerUsd } from './pricing';
import { PACK_IDS } from './constants';

describe('packs', () => {
	it('is exactly the three ids the rest of the code enumerates', () => {
		expect(packs.map((p) => p.id)).toEqual([...PACK_IDS]);
	});

	it('gives credits per dollar that rise with the pack', () => {
		// The invariant from §1, and the reason this file has a test at all. It broke once —
		// 320, then 300, then 340 — which made two $25 packs a better deal than one $60 pack.
		// A buyer finds that from /pricing in two divisions.
		const rates = packs.map((pack) => Number(creditsPerUsd(pack)));

		for (let i = 1; i < rates.length; i += 1) {
			expect(rates[i]!).toBeGreaterThan(rates[i - 1]!);
		}
	});

	it('publishes the rates the pricing page shows', () => {
		expect(packs.map((pack) => Math.round(Number(creditsPerUsd(pack))))).toEqual([320, 333, 340]);
	});

	it('costs more for more credits', () => {
		for (let i = 1; i < packs.length; i += 1) {
			expect(packs[i]!.amountCents).toBeGreaterThan(packs[i - 1]!.amountCents);
			expect(packs[i]!.credits).toBeGreaterThan(packs[i - 1]!.credits);
		}
	});

	it('prices in whole dollars, because the page prints them that way', () => {
		for (const pack of packs) expect(pack.amountCents % 100).toBe(0);
		expect(packs.map((p) => formatUsd(p.amountCents))).toEqual(['$25', '$60', '$100']);
	});

	it('finds a pack by id, and nothing by a made-up one', () => {
		expect(packById('scale')?.credits).toBe(34000);
		expect(packById('enterprise')).toBeUndefined();
	});
});
