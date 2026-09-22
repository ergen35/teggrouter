import { error } from '@sveltejs/kit';
import { query } from '$app/server';
import { z } from 'zod';
// Operators come from the package, not from `drizzle-orm`: two copies exist and their types
// do not accept each other's columns.
import { and, eq, gte, inArray, models, modelDocs, sql, usageEvents } from '@teggrouter/db';
import { BILLED_STATUSES } from '@teggrouter/shared';
import { db } from '#lib/server/db';
import { renderModelDoc } from '#lib/server/content/render-model-doc';

const slugSchema = z.string().min(1).max(120);

/** Uptime and performance both read the same trailing window, so the two tabs cannot disagree. */
const WINDOW_DAYS = 30;
const windowStart = () => new Date(Date.now() - WINDOW_DAYS * 24 * 3_600_000);

/**
 * The public catalogue, one row per model.
 *
 * Uptime is aggregated in SQL from `usage_events` — what a model *answered*, not a synthetic
 * probe (§8.1ter) — rather than loaded row by row: this table already carries every request on
 * the platform, and a per-model roll-up here is one aggregate, not a second scan of it.
 */
export const listModels = query(async () => {
	const rows = await db
		.select({
			slug: models.slug,
			displayName: models.displayName,
			provider: models.provider,
			family: models.family,
			contextLength: models.contextLength,
			pricingNote: models.pricingNote,
			isAvailable: models.isAvailable,
			samples: sql<number>`count(${usageEvents.id})::int`,
			answered: sql<number>`count(*) filter (where ${inArray(usageEvents.status, BILLED_STATUSES)})::int`
		})
		.from(models)
		.leftJoin(
			usageEvents,
			and(eq(usageEvents.model, models.litellmModelName), gte(usageEvents.createdAt, windowStart()))
		)
		.where(eq(models.isActive, true))
		.groupBy(models.slug)
		.orderBy(models.sortOrder, models.slug);

	return rows.map(({ samples, answered, ...model }) => ({
		...model,
		// Null rather than 100% when nothing has been measured: an unmeasured model is not a
		// perfect one, and showing it as such is the sort of claim §1 forbids.
		uptime: samples > 0 ? answered / samples : null
	}));
});

/**
 * One model's public page: the catalogue-visible columns only.
 *
 * A hand-picked `.select()`, not `db.select().from(models)` — the whole-row query this used to
 * be sent `litellm_model_name`, `is_active` and `reference_docs` to an anonymous visitor, none
 * of which is anyone's business outside the admin editor. `isActive` is selected to gate the
 * 404 below and stripped before the response leaves this function.
 */
export const getModel = query(slugSchema, async (slug) => {
	const [model] = await db
		.select({
			slug: models.slug,
			displayName: models.displayName,
			provider: models.provider,
			description: models.description,
			contextLength: models.contextLength,
			pricingNote: models.pricingNote,
			docUrl: models.docUrl,
			codingToolIntegrationNotes: models.codingToolIntegrationNotes,
			family: models.family,
			apiSurfaces: models.apiSurfaces,
			isAvailable: models.isAvailable,
			isActive: models.isActive
		})
		.from(models)
		.where(eq(models.slug, slug))
		.limit(1);

	if (!model || !model.isActive) error(404, 'No such model');

	const [doc] = await db
		.select({ contentMd: modelDocs.contentMd, updatedAt: modelDocs.updatedAt })
		.from(modelDocs)
		.where(eq(modelDocs.modelSlug, slug))
		.limit(1);

	// Rendered here, so the raw markdown never crosses to the browser and the sanitiser is
	// not something a caller can forget to apply. `isActive` was only ever needed for the gate
	// above, so the public payload is built field by field rather than by discarding it from a
	// spread — a future column added to the `.select()` above lands here only on purpose.
	return {
		model: {
			slug: model.slug,
			displayName: model.displayName,
			provider: model.provider,
			description: model.description,
			contextLength: model.contextLength,
			pricingNote: model.pricingNote,
			docUrl: model.docUrl,
			codingToolIntegrationNotes: model.codingToolIntegrationNotes,
			family: model.family,
			apiSurfaces: model.apiSurfaces,
			isAvailable: model.isAvailable
		},
		doc: doc ? { html: await renderModelDoc(doc.contentMd), updatedAt: doc.updatedAt } : null
	};
});

/**
 * Refuses a slug that is not in the published catalogue, and hands back the one column the
 * uptime and performance queries actually join on.
 *
 * `getModel` already 404s an inactive model, but the uptime and performance queries went
 * straight to a slug-keyed table — so a visitor who guessed the slug of an unreleased or
 * withdrawn model got its usage series back from any page that imports this module. The three
 * public model endpoints have to agree on what exists.
 */
async function requirePublishedModel(slug: string): Promise<{ litellmModelName: string }> {
	const [row] = await db
		.select({ litellmModelName: models.litellmModelName })
		.from(models)
		.where(and(eq(models.slug, slug), eq(models.isActive, true)))
		.limit(1);

	if (!row) error(404, 'No such model');
	return row;
}

/**
 * Daily availability over the window, oldest first — the shape the uptime strip draws.
 *
 * "Available" here means *answered*: a request that reached this model and either completed or
 * came back truncated (`BILLED_STATUSES`, §8.1bis). This is measured on real traffic, not a
 * synthetic probe (§8.1ter) — a model with none is "not measured", never a false 100%.
 */
export const getModelUptime = query(slugSchema, async (slug) => {
	const { litellmModelName } = await requirePublishedModel(slug);

	const rows = await db
		.select({
			day: sql<string>`to_char(date_trunc('day', ${usageEvents.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`,
			samples: sql<number>`count(*)::int`,
			answered: sql<number>`count(*) filter (where ${inArray(usageEvents.status, BILLED_STATUSES)})::int`
		})
		.from(usageEvents)
		.where(and(eq(usageEvents.model, litellmModelName), gte(usageEvents.createdAt, windowStart())))
		.groupBy(sql`1`)
		.orderBy(sql`1`);

	return rows.map((row) => ({
		day: row.day,
		ratio: row.samples > 0 ? row.answered / row.samples : null
	}));
});

/**
 * Latency of real requests that got an answer, over the window — computed in SQL and never
 * post-processed: `percentile_cont` returns `NULL` on zero rows, which is exactly the "not
 * measured" case this reports.
 */
export const getModelPerformance = query(slugSchema, async (slug) => {
	const { litellmModelName } = await requirePublishedModel(slug);

	const [row] = await db
		.select({
			median: sql<
				number | null
			>`percentile_cont(0.5) within group (order by ${usageEvents.latencyMs})::int`,
			p95: sql<
				number | null
			>`percentile_cont(0.95) within group (order by ${usageEvents.latencyMs})::int`,
			samples: sql<number>`count(${usageEvents.latencyMs})::int`
		})
		.from(usageEvents)
		.where(
			and(
				eq(usageEvents.model, litellmModelName),
				gte(usageEvents.createdAt, windowStart()),
				inArray(usageEvents.status, BILLED_STATUSES)
			)
		);

	return { median: row?.median ?? null, p95: row?.p95 ?? null, samples: row?.samples ?? 0 };
});
