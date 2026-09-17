/**
 * The three packs are the entire price list. There is no published rate per dollar — the
 * packs imply 260, 300 and 330 credits per dollar, and stating a single rate anywhere would
 * contradict all three.
 */
export type Pack = {
	id: 'starter' | 'standard' | 'scale';
	amountCents: number;
	credits: number;
};

export const packs: Pack[] = [
	{ id: 'starter', amountCents: 2500, credits: 6500 },
	{ id: 'standard', amountCents: 6000, credits: 18000 },
	{ id: 'scale', amountCents: 10000, credits: 33000 }
];

export function formatUsd(cents: number): string {
	return `$${(cents / 100).toLocaleString('en-US')}`;
}
