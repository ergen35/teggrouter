import { relations, sql } from 'drizzle-orm';
import { check, index, jsonb, numeric, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import type { CostTier, SaleTier } from '../shared';
import { user } from '../auth.schema';
import { tstz } from './columns';

/**
 * One version of the pricing grid. The most recent row is the one in force.
 *
 * **Append-only.** Nothing in the codebase updates or deletes a row here, and that is the
 * point: `usage_events.pricing_id` points at the version that produced each debit, so
 * overwriting a grid in place would make every charge already pointing at it inexplicable.
 * The row would say 16 credits, the grid would say 18, and nothing would record that both
 * were right when they were written.
 *
 * The two tier lists are JSONB rather than child tables because a grid is a *value*: always
 * read whole, always written whole, never queried one band at a time. Splitting it into rows
 * would buy foreign keys nobody follows at the cost of an ordering to restore on every read.
 *
 * 🔒 `cauris_per_usd` and `cost_tiers` are what **we** pay. They are the most confidential
 * values in the database: the sale grid is public on `/pricing`, the purchase rate is not,
 * and together with a provider's published price list it would identify who we buy from.
 * Only `admin-billing.remote.ts` reads them, behind `requireAdminActor()` — never a
 * moderator, never a public query. `latestSaleGrid()` in `src/billing.ts` exists so the
 * public path and the debit path can read the sale tiers without touching either column.
 */
export const billingPricing = pgTable(
	'billing_pricing',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		/**
		 * 🔒 What one dollar buys from the provider. Not a credit amount, so not `credits()` —
		 * same precision because the same arithmetic runs over it, and it comes back a string
		 * for the same reason.
		 */
		caurisPerUsd: numeric('cauris_per_usd', { precision: 20, scale: 6 }).notNull(),
		/** 🔒 What the provider charges per band, in cauris. */
		costTiers: jsonb('cost_tiers').$type<CostTier[]>().notNull(),
		/** What we charge per band, in credits. Public. */
		saleTiers: jsonb('sale_tiers').$type<SaleTier[]>().notNull(),
		/** Why this grid replaced the last one. Required — the next admin reads it. */
		note: text('note').notNull(),
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: tstz('created_at').defaultNow().notNull()
	},
	(t) => [
		// "Latest" is `order by created_at desc, id desc limit 1`, read on every debit.
		index('billing_pricing_created_idx').on(t.createdAt.desc()),
		check('billing_pricing_rate_positive_check', sql`${t.caurisPerUsd} > 0`),
		check(
			'billing_pricing_tiers_check',
			sql`jsonb_typeof(${t.costTiers}) = 'array' and jsonb_array_length(${t.costTiers}) > 0
			    and jsonb_typeof(${t.saleTiers}) = 'array' and jsonb_array_length(${t.saleTiers}) > 0`
		),
		check('billing_pricing_note_check', sql`length(trim(${t.note})) > 0`)
	]
);

export const billingPricingRelations = relations(billingPricing, ({ one }) => ({
	createdByUser: one(user, { fields: [billingPricing.createdBy], references: [user.id] })
}));
