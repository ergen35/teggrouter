import { error } from '@sveltejs/kit';
import { query } from '$app/server';
import { z } from 'zod';
import {
	and,
	countDistinct,
	creditPurchases,
	desc,
	eq,
	gte,
	lt,
	models,
	sql,
	usageEvents,
	user
} from '@teggrouter/db';
import { db } from '#lib/server/db';
import { requireAdminActor } from '#lib/server/admin-guards';
import { MAX_DAYS, dayAfter, dayStart } from '#lib/utils/usage-range';

/*
 * Payments and platform stats share one module because they share one audience and one rule:
 * both are admin-only (§6.2, §7.3), and a remote function runs outside
 * `(admin)/admin/(dash)/+layout.server.ts` — so the sidebar hiding a link protects nothing.
 * Each function re-establishes the caller itself.
 *
 * Nothing below is exported but the two queries and their types. A `.remote.ts` module may
 * export remote functions and nothing else, and Kit only says so when the production build
 * analyses the module: `bun run dev` serves an exported `const` happily, then the build fails
 * with "all exports from this file must be remote functions". Types are erased, so
 * `export type` is fine; a `const` is not.
 */

/** Twenty-five rows is what fits an admin screen without a scroll that hides the pager. */
const PAGE_SIZE = 25;

/** A horizontal bar chart taller than this stops being readable before it stops being honest. */
const TOP_MODELS = 12;

const TOP_USERS = 10;

/*
 * When a payment counts as money in. `completed_at` is set by the webhook that flips the row
 * to `succeeded`; falling back to `created_at` means a succeeded row that somehow lacks one is
 * still counted rather than silently dropping out of revenue — money vanishing from a report
 * with no error is the one failure nobody would notice.
 */
function paidWithin(start: Date, end: Date) {
	/*
	 * The bounds are bound as ISO strings with an explicit cast, not as `Date` objects.
	 * Interpolating a `Date` into a raw `sql` template gives the driver a value with no column to
	 * infer a type from, and it fails at execution with "The string argument must be of type
	 * string … Received an instance of Date". Typed helpers like `gte(column, date)` are fine —
	 * they carry the column. `coalesce(...)` is why this one cannot use them.
	 */
	return and(
		eq(creditPurchases.status, 'succeeded'),
		sql`coalesce(${creditPurchases.completedAt}, ${creditPurchases.createdAt}) >= ${start.toISOString()}::timestamptz`,
		sql`coalesce(${creditPurchases.completedAt}, ${creditPurchases.createdAt}) < ${end.toISOString()}::timestamptz`
	);
}

export type PaymentStatus = 'pending' | 'succeeded' | 'failed';
export type PaymentStatusFilter = 'all' | PaymentStatus;

export type PaymentRow = {
	id: string;
	dodoPaymentId: string;
	status: PaymentStatus;
	amountCents: number;
	creditsGranted: string;
	createdAt: Date;
	completedAt: Date | null;
	/** Null when the account has been deleted: the payment row outlives it by design (§5). */
	buyer: { id: string; name: string; email: string } | null;
};

export type PaymentsPage = {
	rows: PaymentRow[];
	page: number;
	pageCount: number;
	/** Rows matching the current filter. */
	total: number;
	/** Every status counted over the whole table, so the page can name what it is hiding. */
	counts: { all: number; succeeded: number; pending: number; failed: number };
};

export type PlatformTotals = {
	accounts: number;
	activeAccounts: number;
	revenueCents: number;
	purchases: number;
	creditsSold: string;
	creditsSpent: string;
	requests: number;
	errors: number;
	/** Requests with no computed cost, whatever their status: a failure, or an unresolved tier. */
	unbilled: number;
	/** Requests that returned a result. Nothing else could have carried a cost. */
	successes: number;
	/** Of those, the ones priced at null — a tier that could not be resolved (§8.1bis). */
	unbilledSuccesses: number;
};

export type ModelSpend = {
	/** The `litellm_model_name` the gateway reported. */
	model: string;
	/** The catalogue name, or `model` for a model that has left the catalogue. */
	displayName: string;
	credits: string;
	requests: number;
};

export type TopUser = {
	userId: string;
	name: string;
	email: string;
	credits: string;
	requests: number;
};

export type PlatformStats = {
	totals: PlatformTotals;
	byModel: ModelSpend[];
	topUsers: TopUser[];
};

const paymentsFilterSchema = z.object({
	status: z.enum(['all', 'succeeded', 'pending', 'failed']).default('all'),
	// Capped so a hand-edited value cannot ask Postgres for an offset of ten million.
	page: z.number().int().min(1).max(10_000).default(1)
});

export const listPayments = query(paymentsFilterSchema, async (filter): Promise<PaymentsPage> => {
	requireAdminActor();

	/*
	 * Tally first, then clamp, then fetch — sequential on purpose. The page number arrives from
	 * the client, and a stale one has to land on the last page rather than on an empty table
	 * sitting under pager arrows that still offer pages.
	 */
	const [tally] = await db
		.select({
			all: sql<number>`count(*)::int`,
			succeeded: sql<number>`count(*) filter (where ${creditPurchases.status} = 'succeeded')::int`,
			pending: sql<number>`count(*) filter (where ${creditPurchases.status} = 'pending')::int`,
			failed: sql<number>`count(*) filter (where ${creditPurchases.status} = 'failed')::int`
		})
		.from(creditPurchases);

	const counts = tally ?? { all: 0, succeeded: 0, pending: 0, failed: 0 };
	const total = filter.status === 'all' ? counts.all : counts[filter.status];
	const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
	const page = Math.min(filter.page, pageCount);

	const rows = await db
		.select({
			id: creditPurchases.id,
			dodoPaymentId: creditPurchases.dodoPaymentId,
			status: creditPurchases.status,
			amountCents: creditPurchases.amountCents,
			creditsGranted: creditPurchases.creditsGranted,
			createdAt: creditPurchases.createdAt,
			completedAt: creditPurchases.completedAt,
			buyerId: user.id,
			buyerName: user.name,
			buyerEmail: user.email
		})
		.from(creditPurchases)
		// Left, not inner: `user_id` is set to null when an account is deleted, and a payment
		// that loses its buyer must keep its row — an inner join would erase the money along
		// with them.
		.leftJoin(user, eq(user.id, creditPurchases.userId))
		.where(filter.status === 'all' ? undefined : eq(creditPurchases.status, filter.status))
		.orderBy(desc(creditPurchases.createdAt))
		.limit(PAGE_SIZE)
		.offset((page - 1) * PAGE_SIZE);

	return {
		// `status` is plain `text` in Postgres; the check constraint of §5 is what makes the
		// narrowing true, not the column type.
		rows: rows.map((row) => ({
			id: row.id,
			dodoPaymentId: row.dodoPaymentId,
			status: row.status as PaymentStatus,
			amountCents: row.amountCents,
			creditsGranted: row.creditsGranted,
			createdAt: row.createdAt,
			completedAt: row.completedAt,
			// All three columns are `not null` on `user`; the left join is what makes them optional
			// here, and it makes them optional together. Testing all three is what narrows the
			// name and the email, not defensiveness about a half-present account.
			buyer:
				row.buyerId !== null && row.buyerName !== null && row.buyerEmail !== null
					? { id: row.buyerId, name: row.buyerName, email: row.buyerEmail }
					: null
		})),
		page,
		pageCount,
		total,
		counts
	};
});

const rangeSchema = z.object({
	/** Inclusive, `YYYY-MM-DD`. */
	from: z.iso.date(),
	/** Inclusive, `YYYY-MM-DD`. */
	to: z.iso.date()
});

export type StatsRange = z.infer<typeof rangeSchema>;

export const getPlatformStats = query(rangeSchema, async (range): Promise<PlatformStats> => {
	requireAdminActor();

	if (range.from > range.to) error(400, 'The start of the range is after its end');

	const start = dayStart(range.from);
	const end = dayAfter(range.to);

	if ((end.getTime() - start.getTime()) / 86_400_000 > MAX_DAYS) {
		error(400, 'Pick a range of a year or less');
	}

	const window = and(gte(usageEvents.createdAt, start), lt(usageEvents.createdAt, end));

	const [[accountRow], [usageRow], [moneyRow], byModel, topUsers] = await Promise.all([
		// Staff accounts included, which the card says in words: filtering on `role is null`
		// would make the platform's account count depend on who happens to be staff today.
		db.select({ n: sql<number>`count(*)::int` }).from(user),

		db
			.select({
				requests: sql<number>`count(*)::int`,
				// `cost_credits` is NULL when a request failed or its tier could not be resolved
				// (§8.1bis); a NULL contributes nothing to the sum because it was never charged.
				creditsSpent: sql<string>`coalesce(sum(${usageEvents.costCredits}), 0)::text`,
				errors: sql<number>`count(*) filter (where ${usageEvents.status} <> 'success')::int`,
				unbilled: sql<number>`count(*) filter (where ${usageEvents.costCredits} is null)::int`,
				successes: sql<number>`count(*) filter (where ${usageEvents.status} = 'success')::int`,
				// Counted apart from `unbilled`: a failed request has no cost because it produced
				// nothing, so a range of nothing but errors would otherwise read as proof that
				// pricing itself is failing rather than that nothing in it ran.
				unbilledSuccesses: sql<number>`count(*) filter (
					where ${usageEvents.status} = 'success' and ${usageEvents.costCredits} is null
				)::int`,
				// `count(distinct …)` skips NULLs, which is the answer we want: a deleted account
				// is not an account active in the range.
				activeAccounts: countDistinct(usageEvents.userId)
			})
			.from(usageEvents)
			.where(window),

		// Revenue comes from `amount_cents` and never from credits. The two are not two views
		// of one number — a pack price is the only figure DodoPayments actually charged.
		db
			.select({
				revenueCents: sql<number>`coalesce(sum(${creditPurchases.amountCents}), 0)::int`,
				creditsSold: sql<string>`coalesce(sum(${creditPurchases.creditsGranted}), 0)::text`,
				purchases: sql<number>`count(*)::int`
			})
			.from(creditPurchases)
			.where(paidWithin(start, end)),

		db
			.select({
				model: usageEvents.model,
				displayName: models.displayName,
				credits: sql<string>`coalesce(sum(${usageEvents.costCredits}), 0)::text`,
				requests: sql<number>`count(*)::int`
			})
			.from(usageEvents)
			// Left, not inner: a model retired from the catalogue must not erase the requests
			// made against it.
			.leftJoin(models, eq(models.litellmModelName, usageEvents.model))
			.where(window)
			.groupBy(usageEvents.model, models.displayName)
			// Credits first, requests as the tie-break — which is what decides the order for as
			// long as nothing is metered and every sum is zero.
			.orderBy(sql`coalesce(sum(${usageEvents.costCredits}), 0) desc, count(*) desc`)
			.limit(TOP_MODELS),

		db
			.select({
				userId: user.id,
				name: user.name,
				email: user.email,
				credits: sql<string>`coalesce(sum(${usageEvents.costCredits}), 0)::text`,
				requests: sql<number>`count(*)::int`
			})
			.from(usageEvents)
			// Inner, unlike everywhere else here: this list ranks accounts, and a request whose
			// account has been deleted has no account to rank. It still counts in the totals.
			.innerJoin(user, eq(user.id, usageEvents.userId))
			.where(window)
			.groupBy(user.id, user.name, user.email)
			.orderBy(sql`coalesce(sum(${usageEvents.costCredits}), 0) desc, count(*) desc`)
			.limit(TOP_USERS)
	]);

	// An aggregate over no rows still returns one row, but Drizzle types the destructure as
	// possibly undefined — so each figure carries the value it would have had anyway.
	return {
		totals: {
			accounts: accountRow?.n ?? 0,
			activeAccounts: usageRow?.activeAccounts ?? 0,
			revenueCents: moneyRow?.revenueCents ?? 0,
			purchases: moneyRow?.purchases ?? 0,
			creditsSold: moneyRow?.creditsSold ?? '0',
			creditsSpent: usageRow?.creditsSpent ?? '0',
			requests: usageRow?.requests ?? 0,
			errors: usageRow?.errors ?? 0,
			unbilled: usageRow?.unbilled ?? 0,
			successes: usageRow?.successes ?? 0,
			unbilledSuccesses: usageRow?.unbilledSuccesses ?? 0
		},
		byModel: byModel.map((row) => ({ ...row, displayName: row.displayName ?? row.model })),
		topUsers
	};
});
