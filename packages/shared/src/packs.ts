import { PACK_IDS, type PackId } from './constants';

/**
 * The three packs are the entire price list. There is no subscription and no free tier.
 *
 * Credits per dollar **rise with the pack** — 320, 333, 340 — and must keep rising.
 * `packs.spec.ts` asserts it, because the failure is silent and public: a middle pack worth
 * less per dollar than the small one is two divisions away on `/pricing`, and it turns the
 * pricing page into an argument against the purchase it recommends.
 *
 * Publishing the rate *per pack* is therefore fine and `/pricing` does it. Publishing a
 * single rate is not, because there isn't one.
 */
export type Pack = {
	id: PackId;
	amountCents: number;
	credits: number;
};

export const packs: Pack[] = [
	{ id: 'starter', amountCents: 2500, credits: 8000 },
	{ id: 'standard', amountCents: 6000, credits: 20000 },
	{ id: 'scale', amountCents: 10000, credits: 34000 }
];

export function packById(id: string): Pack | undefined {
	return packs.find((pack) => pack.id === id);
}

export function formatUsd(cents: number): string {
	return `$${(cents / 100).toLocaleString('en-US')}`;
}

export { PACK_IDS, type PackId };
