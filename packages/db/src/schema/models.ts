import { relations } from 'drizzle-orm';
import { bigserial, boolean, index, integer, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import { user } from '../auth.schema';
import { tstz } from './columns';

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
		isActive: boolean('is_active').notNull().default(true),
		sortOrder: integer('sort_order').notNull().default(0),
		releasedAt: tstz('released_at'),
		createdAt: tstz('created_at').defaultNow().notNull(),
		updatedAt: tstz('updated_at').defaultNow().notNull()
	},
	(t) => [index('models_active_sort_idx').on(t.isActive, t.sortOrder)]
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
 * Availability samples feeding the Uptime tab (§8.1ter).
 *
 * Note for whoever wires the cron: LiteLLM's `GET /health` runs a real request against
 * every configured model and therefore costs tokens, contrary to what §8.1ter assumes. It
 * also needs a valid key and returns `healthy_endpoints`/`unhealthy_endpoints`, not
 * `{"ok": true}`. Use its `background_health_checks` + `health_check_interval` settings so
 * the proxy samples on its own schedule and `/health` serves the cached result.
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
