import { error } from '@sveltejs/kit';
import { query } from '$app/server';
import { z } from 'zod';
// Operators come from the package, not from `drizzle-orm`: two copies exist and their types
// do not accept each other's columns.
import { and, desc, eq, gte, models, modelDocs, modelHealthChecks, sql } from '@teggrouter/db';
import { db } from '#lib/server/db';
import { renderModelDoc } from '#lib/server/content/render-model-doc';

const slugSchema = z.string().min(1).max(120);

/** Availability is sampled continuously; 30 days is the window the Uptime tab reports. */
const WINDOW_DAYS = 30;
const windowStart = () => new Date(Date.now() - WINDOW_DAYS * 24 * 3_600_000);

/**
 * The public catalogue, one row per model.
 *
 * Uptime is aggregated in SQL rather than by loading samples: at one sample per five minutes
 * per model this table is the fastest-growing thing in the database after `usage_events`.
 */
export const listModels = query(async () => {
	const rows = await db
		.select({
			slug: models.slug,
			displayName: models.displayName,
			provider: models.provider,
			contextLength: models.contextLength,
			pricingNote: models.pricingNote,
			samples: sql<number>`count(${modelHealthChecks.id})::int`,
			available: sql<number>`count(*) filter (where ${modelHealthChecks.isAvailable})::int`
		})
		.from(models)
		.leftJoin(
			modelHealthChecks,
			and(
				eq(modelHealthChecks.modelSlug, models.slug),
				gte(modelHealthChecks.checkedAt, windowStart())
			)
		)
		.where(eq(models.isActive, true))
		.groupBy(models.slug)
		.orderBy(models.sortOrder, models.slug);

	return rows.map(({ samples, available, ...model }) => ({
		...model,
		// Null rather than 100% when nothing has been measured: an unmeasured model is not a
		// perfect one, and showing it as such is the sort of claim §1 forbids.
		uptime: samples > 0 ? available / samples : null
	}));
});

export const getModel = query(slugSchema, async (slug) => {
	const [model] = await db.select().from(models).where(eq(models.slug, slug)).limit(1);
	if (!model || !model.isActive) error(404, 'No such model');

	const [doc] = await db
		.select({ contentMd: modelDocs.contentMd, updatedAt: modelDocs.updatedAt })
		.from(modelDocs)
		.where(eq(modelDocs.modelSlug, slug))
		.limit(1);

	// Rendered here, so the raw markdown never crosses to the browser and the sanitiser is
	// not something a caller can forget to apply.
	return {
		model,
		doc: doc ? { html: await renderModelDoc(doc.contentMd), updatedAt: doc.updatedAt } : null
	};
});

/**
 * Refuses a slug that is not in the published catalogue.
 *
 * `getModel` already 404s an inactive model, but the uptime and performance queries went
 * straight to `model_health_checks` on the slug alone — so a visitor who guessed the slug of an
 * unreleased or withdrawn model got its availability and latency series back from any page that
 * imports this module. The three public model endpoints have to agree on what exists.
 */
async function requirePublishedModel(slug: string): Promise<void> {
	const [row] = await db
		.select({ slug: models.slug })
		.from(models)
		.where(and(eq(models.slug, slug), eq(models.isActive, true)))
		.limit(1);

	if (!row) error(404, 'No such model');
}

/** Daily availability over the window, oldest first — the shape the uptime strip draws. */
export const getModelUptime = query(slugSchema, async (slug) => {
	await requirePublishedModel(slug);

	const rows = await db
		.select({
			day: sql<string>`date_trunc('day', ${modelHealthChecks.checkedAt})::date::text`,
			samples: sql<number>`count(*)::int`,
			available: sql<number>`count(*) filter (where ${modelHealthChecks.isAvailable})::int`
		})
		.from(modelHealthChecks)
		.where(
			and(eq(modelHealthChecks.modelSlug, slug), gte(modelHealthChecks.checkedAt, windowStart()))
		)
		.groupBy(sql`1`)
		.orderBy(sql`1`);

	return rows.map((row) => ({
		day: row.day,
		ratio: row.samples > 0 ? row.available / row.samples : null
	}));
});

/** Latency of the health probe, which is the only timing signal that exists before real usage. */
export const getModelPerformance = query(slugSchema, async (slug) => {
	await requirePublishedModel(slug);

	const rows = await db
		.select({
			checkedAt: modelHealthChecks.checkedAt,
			latencyMs: modelHealthChecks.latencyMs
		})
		.from(modelHealthChecks)
		.where(
			and(eq(modelHealthChecks.modelSlug, slug), gte(modelHealthChecks.checkedAt, windowStart()))
		)
		.orderBy(desc(modelHealthChecks.checkedAt))
		.limit(720);

	const latencies = rows.map((r) => r.latencyMs).filter((v): v is number => v !== null);
	if (latencies.length === 0) return { median: null, p95: null, samples: 0 };

	const sorted = [...latencies].sort((a, b) => a - b);
	const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];

	return { median: at(0.5), p95: at(0.95), samples: sorted.length };
});
