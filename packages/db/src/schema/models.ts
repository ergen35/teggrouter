import { relations, sql } from 'drizzle-orm';
import {
	bigserial,
	boolean,
	check,
	index,
	integer,
	jsonb,
	pgTable,
	text
} from 'drizzle-orm/pg-core';
import { API_SURFACES, MODEL_FAMILIES, type ApiSurface } from '../shared';
import { user } from '../auth.schema';
import { oneOf, tstz } from './columns';

/** The default for `api_surfaces`: LiteLLM translates, so a model answers on all three. */
const ALL_SURFACES = sql.raw(`'${JSON.stringify(API_SURFACES)}'::jsonb`);

/**
 * The public catalogue (§7.1). Curated here rather than mirrored from LiteLLM: the
 * ordering, the long description and the active flag are editorial.
 *
 * `litellm_model_name` is the join back to the proxy. The spec never said how `slug` maps
 * to what LiteLLM serves, and leaving it to a naming convention is how the two drift.
 */
export const models = pgTable(
	'models',
	{
		slug: text('slug').primaryKey(),
		litellmModelName: text('litellm_model_name').notNull(),
		displayName: text('display_name').notNull(),
		provider: text('provider').notNull(),
		/** Short blurb for the grid. The long form lives in `model_docs`. */
		description: text('description'),
		contextLength: integer('context_length'),
		referenceDocs: jsonb('reference_docs'),
		pricingNote: text('pricing_note'),
		docUrl: text('doc_url'),
		codingToolIntegrationNotes: text('coding_tool_integration_notes'),
		/**
		 * One of the five families teggrouter sells. `provider` is a free-text display name
		 * ("Anthropic"); this is the value code branches on, so it is constrained.
		 */
		family: text('family').notNull(),
		/**
		 * Which of `/v1/chat/completions`, `/v1/responses` and `/v1/messages` answer for this
		 * model. Defaults to all three because LiteLLM translates between them; a family whose
		 * upstream refuses one gets it removed here rather than in code.
		 */
		apiSurfaces: jsonb('api_surfaces').$type<ApiSurface[]>().notNull().default(ALL_SURFACES),
		/** Published to the catalogue. A commercial decision. */
		isActive: boolean('is_active').notNull().default(true),
		/**
		 * Working right now. A technical observation, set by hand from the back office before
		 * traffic notices (§7.3).
		 *
		 * Distinct from `is_active` and it must stay that way: confusing the two removes a
		 * temporarily broken model from the catalogue, and whoever was calling it from their
		 * editor gets no explanation. Kept separate, it stays listed and marked unavailable.
		 */
		isAvailable: boolean('is_available').notNull().default(true),
		sortOrder: integer('sort_order').notNull().default(0),
		releasedAt: tstz('released_at'),
		createdAt: tstz('created_at').defaultNow().notNull(),
		updatedAt: tstz('updated_at').defaultNow().notNull()
	},
	(t) => [
		index('models_active_sort_idx').on(t.isActive, t.sortOrder),
		check('models_family_check', oneOf(t.family, MODEL_FAMILIES)),
		check(
			'models_api_surfaces_check',
			sql`jsonb_typeof(${t.apiSurfaces}) = 'array' and jsonb_array_length(${t.apiSurfaces}) >= 1
			    and ${t.apiSurfaces} <@ ${ALL_SURFACES}`
		)
	]
);

/**
 * The long markdown description shown on `/models/[slug]`, editable by an admin without a
 * redeploy — which is why it is a row and not an `.svx` file (§3). Rendered to HTML
 * server-side through `render-model-doc.ts`; nothing here is trusted as markup.
 */
export const modelDocs = pgTable('model_docs', {
	modelSlug: text('model_slug')
		.primaryKey()
		.references(() => models.slug, { onDelete: 'cascade', onUpdate: 'cascade' }),
	contentMd: text('content_md').notNull(),
	updatedAt: tstz('updated_at').defaultNow().notNull(),
	updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' })
});

/**
 * Per-model availability samples.
 *
 * **Superseded, and dropped once the catalogue stops reading it.** Probing each model costs
 * a real inference request every pass: LiteLLM's `GET /health` runs one against every
 * configured model, which under tier pricing is 2.7 cauris a shot — around $466 a month at
 * ten models and a five-minute interval, the margin on more than a thousand dollars of sales
 * spent watching ourselves. `background_health_checks` does not fix it; it caches the
 * *reading* while the proxy keeps sampling for real.
 *
 * What replaces it (§8.1ter): uptime derived from `usage_events`, which is free and more
 * honest — what we show is what users actually got — plus `provider_health_checks` below for
 * "is the provider reachable at all", plus the manual `models.is_available` toggle for
 * declaring a model down before traffic notices.
 */
export const modelHealthChecks = pgTable(
	'model_health_checks',
	{
		id: bigserial('id', { mode: 'bigint' }).primaryKey(),
		modelSlug: text('model_slug')
			.notNull()
			.references(() => models.slug, { onDelete: 'cascade', onUpdate: 'cascade' }),
		checkedAt: tstz('checked_at').defaultNow().notNull(),
		isAvailable: boolean('is_available').notNull(),
		latencyMs: integer('latency_ms')
	},
	(t) => [index('model_health_checks_slug_checked_idx').on(t.modelSlug, t.checkedAt.desc())]
);

/**
 * Whether the provider answered at all, sampled by a cron in the ingestion service.
 *
 * No `model_slug`, because it cannot have one: the check is a plain `GET` against the
 * provider's health endpoint, with no inference and therefore no cost. It answers "is the
 * provider reachable", never "which model is broken" — those are different questions and
 * only the second one used to cost money to ask.
 */
export const providerHealthChecks = pgTable(
	'provider_health_checks',
	{
		id: bigserial('id', { mode: 'bigint' }).primaryKey(),
		checkedAt: tstz('checked_at').defaultNow().notNull(),
		isAvailable: boolean('is_available').notNull(),
		latencyMs: integer('latency_ms')
	},
	(t) => [index('provider_health_checks_checked_idx').on(t.checkedAt.desc())]
);

/**
 * One row per `check-provider-catalogue` tick (§3.6, cron every 3 days) — never written on a
 * change only, since the volume is tiny (~120 rows/year) and an unbroken series is simpler to
 * read than one with gaps to explain. `model_ids` is the provider's own codes, filtered to
 * `capabilities` containing `responses` — the text models this document sells, not the
 * image/video/tts/stt/embedding entries the same endpoint also lists. Comparing the latest
 * row against the one before it is what raises an alert naming exactly what changed; this
 * table never feeds `models` directly; a real new model is still a human decision.
 */
export const providerModelSnapshots = pgTable(
	'provider_model_snapshots',
	{
		id: bigserial('id', { mode: 'bigint' }).primaryKey(),
		checkedAt: tstz('checked_at').defaultNow().notNull(),
		modelIds: jsonb('model_ids').$type<string[]>().notNull()
	},
	(t) => [index('provider_model_snapshots_checked_idx').on(t.checkedAt.desc())]
);

export const modelsRelations = relations(models, ({ one, many }) => ({
	doc: one(modelDocs, { fields: [models.slug], references: [modelDocs.modelSlug] }),
	healthChecks: many(modelHealthChecks)
}));

export const modelDocsRelations = relations(modelDocs, ({ one }) => ({
	model: one(models, { fields: [modelDocs.modelSlug], references: [models.slug] }),
	updatedByUser: one(user, { fields: [modelDocs.updatedBy], references: [user.id] })
}));

export const modelHealthChecksRelations = relations(modelHealthChecks, ({ one }) => ({
	model: one(models, { fields: [modelHealthChecks.modelSlug], references: [models.slug] })
}));
