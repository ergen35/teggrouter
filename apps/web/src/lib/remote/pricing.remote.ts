import { query } from '$app/server';
import { latestSaleGrid } from '@teggrouter/db';
import type { SaleTier } from '@teggrouter/shared';
import { db } from '#lib/server/db';

/*
 * The only pricing surface a visitor — or a signed-in user — may read. `latestSaleGrid`
 * (packages/db/src/billing.ts) projects `id, sale_tiers, created_at` at the query itself, so
 * this module has no column to leak `cauris_per_usd` or `cost_tiers` through even by mistake;
 * `admin-billing.remote.ts` is the only reader of the whole row.
 *
 * Nothing below is exported except this one query. A `.remote.ts` module may export remote
 * functions and nothing else — the production build is what enforces it.
 */

export type SaleGridState = {
	saleTiers: SaleTier[];
	/** When this grid took effect — not a promise it will hold, just what is true right now. */
	updatedAt: Date;
};

/**
 * `/pricing`, `/` and `ModelDetail` all read this — one grid, the same three tiers everywhere,
 * because a page that computed its own copy of the boundaries is a page that can quietly drift
 * from what a request actually gets billed.
 */
export const getSaleGrid = query(async (): Promise<SaleGridState> => {
	const grid = await latestSaleGrid(db);
	// Migration 0003 seeds the first row; this only fires against a database that skipped it.
	if (!grid) {
		throw new Error('No billing_pricing row exists — has the billing_foundation migration run?');
	}

	return { saleTiers: grid.saleTiers, updatedAt: grid.createdAt };
});
