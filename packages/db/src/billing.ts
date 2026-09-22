import { desc } from 'drizzle-orm';
import type { CostTier, SaleTier } from './shared';
import type { Database } from './index';
import { billingPricing } from './schema/billing';

/** What the public catalogue and the debit path are allowed to see. */
export type SaleGrid = {
	id: string;
	saleTiers: SaleTier[];
	createdAt: Date;
};

/** The whole row, purchase rate included. Admin and ingestion only. */
export type BillingPolicy = SaleGrid & {
	caurisPerUsd: string;
	costTiers: CostTier[];
	note: string;
	createdBy: string | null;
};

/**
 * The grid in force, projected down to what we sell for.
 *
 * 🔒 The projection is the point: this never selects `cauris_per_usd` or `cost_tiers`. The
 * sale tiers are public — they are printed on `/pricing` — but the purchase rate is the most
 * confidential value in the database, and a query that pulls the whole row is one refactor
 * away from serialising it into a page. Public queries and the ingestion's debit path both
 * come through here.
 */
export async function latestSaleGrid(database: Database): Promise<SaleGrid | null> {
	const [row] = await database
		.select({
			id: billingPricing.id,
			saleTiers: billingPricing.saleTiers,
			createdAt: billingPricing.createdAt
		})
		.from(billingPricing)
		.orderBy(desc(billingPricing.createdAt), desc(billingPricing.id))
		.limit(1);

	return row ?? null;
}

/**
 * The grid in force, whole.
 *
 * Only `admin-billing.remote.ts` behind `requireAdminActor()`, and the ingestion service.
 * Never a moderator, never a public query — see the header of `schema/billing.ts`.
 */
export async function latestBillingPricing(database: Database): Promise<BillingPolicy | null> {
	const [row] = await database
		.select()
		.from(billingPricing)
		.orderBy(desc(billingPricing.createdAt), desc(billingPricing.id))
		.limit(1);

	return row ?? null;
}
