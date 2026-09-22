import { error } from '@sveltejs/kit';
import { getRequestEvent, query } from '$app/server';
import { z } from 'zod';
import { and, countDistinct, desc, eq, gte, lt, models, sql, usageEvents } from '@teggrouter/db';
import { db } from '#lib/server/db';
import { dayAfter, dayStart, everyDay } from '#lib/utils/usage-range';

/** Remote functions run outside the route's guards, so each one re-establishes who is asking. */
function requireUserId(): string {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Sign in first');
	if (locals.user.banned) error(403, 'Account suspended');
	return locals.user.id;
}

/*
 * Not exported. A `.remote.ts` module may export remote functions and nothing else, and Kit
 * only says so when the production build analyses the module — `bun run dev` serves this file
 * happily. Types are erased, so `export type` below is fine; a `const` is not.
 */
const usageFilterSchema = z.object({
	/** Inclusive, `YYYY-MM-DD`. */
	from: z.iso.date(),
	/** Inclusive, `YYYY-MM-DD`. */
	to: z.iso.date(),
	/** A `litellm_model_name`, or absent for every model. */
	model: z.string().min(1).optional()
});

export type UsageFilter = z.infer<typeof usageFilterSchema>;

export type UsageSummary = {
	requests: number;
	credits: string;
	tokens: number;
	errors: number;
	/** Requests with no computed cost: each either failed, or its tier could not be resolved. */
	unbilled: number;
	models: number;
};

export type UsageDay = { day: string; credits: string; requests: number };

export type UsageRow = {
	id: string;
	at: Date;
	model: string;
	displayName: string | null;
	tokens: number | null;
	credits: string | null;
	latencyMs: number | null;
	status: string;
};

export type UsageReport = {
	summary: UsageSummary;
	daily: UsageDay[];
	rows: UsageRow[];
};

function scope(userId: string, filter: UsageFilter) {
	const clauses = [
		eq(usageEvents.userId, userId),
		gte(usageEvents.createdAt, dayStart(filter.from)),
		lt(usageEvents.createdAt, dayAfter(filter.to))
	];
	if (filter.model) clauses.push(eq(usageEvents.model, filter.model));
	return and(...clauses);
}

export const getUsage = query(usageFilterSchema, async (filter): Promise<UsageReport> => {
	const userId = requireUserId();
	if (filter.from > filter.to) error(400, 'The start of the range is after its end');

	const where = scope(userId, filter);

	const [[summary], daily, rows] = await Promise.all([
		db
			.select({
				requests: sql<number>`count(*)::int`,
				// `cost_credits` is NULL when a request failed or its tier could not be resolved
				// (§8.1bis); a NULL contributes nothing to the total because it was never charged.
				credits: sql<string>`coalesce(sum(${usageEvents.costCredits}), 0)::text`,
				tokens: sql<number>`coalesce(sum(${usageEvents.totalTokens}), 0)::int`,
				errors: sql<number>`count(*) filter (where ${usageEvents.status} <> 'success')::int`,
				unbilled: sql<number>`count(*) filter (where ${usageEvents.costCredits} is null)::int`,
				models: countDistinct(usageEvents.model)
			})
			.from(usageEvents)
			.where(where),

		db
			.select({
				day: sql<string>`to_char(date_trunc('day', ${usageEvents.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`,
				credits: sql<string>`coalesce(sum(${usageEvents.costCredits}), 0)::text`,
				requests: sql<number>`count(*)::int`
			})
			.from(usageEvents)
			.where(where)
			.groupBy(sql`1`)
			.orderBy(sql`1`),

		db
			.select({
				id: usageEvents.id,
				at: usageEvents.createdAt,
				model: usageEvents.model,
				displayName: models.displayName,
				tokens: usageEvents.totalTokens,
				credits: usageEvents.costCredits,
				latencyMs: usageEvents.latencyMs,
				status: usageEvents.status
			})
			.from(usageEvents)
			// Left, not inner: a model retired from the catalogue must not erase the requests
			// that were made against it.
			.leftJoin(models, eq(models.litellmModelName, usageEvents.model))
			.where(where)
			.orderBy(desc(usageEvents.createdAt))
			.limit(50)
	]);

	const byDay = new Map(daily.map((d) => [d.day, d]));

	return {
		summary: summary ?? {
			requests: 0,
			credits: '0',
			tokens: 0,
			errors: 0,
			unbilled: 0,
			models: 0
		},
		daily: everyDay(filter.from, filter.to).map(
			(day) => byDay.get(day) ?? { day, credits: '0', requests: 0 }
		),
		// `bigserial` arrives as a bigint, which does not survive JSON.
		rows: rows.map((row) => ({ ...row, id: String(row.id) }))
	};
});

/**
 * The models this account has actually called, for the filter.
 *
 * Built from the usage rows rather than from the catalogue: offering a filter that can only
 * ever return nothing is a control that wastes the one click it takes to learn that.
 */
export const getUsedModels = query(async (): Promise<{ value: string; label: string }[]> => {
	const userId = requireUserId();

	const rows = await db
		.selectDistinct({
			value: usageEvents.model,
			label: models.displayName
		})
		.from(usageEvents)
		.leftJoin(models, eq(models.litellmModelName, usageEvents.model))
		.where(eq(usageEvents.userId, userId))
		.orderBy(usageEvents.model);

	return rows.map((row) => ({ value: row.value, label: row.label ?? row.value }));
});
