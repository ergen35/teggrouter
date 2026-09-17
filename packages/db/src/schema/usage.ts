import { relations, sql } from 'drizzle-orm';
import { bigserial, check, index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { user } from '../auth.schema';
import { credits, tstz } from './columns';

/**
 * A LiteLLM virtual key belonging to a user.
 *
 * The key itself is never stored: LiteLLM returns it once, the user copies it, and we
 * keep only `litellm_key_id` (to revoke through the admin API) and `key_prefix` (to show
 * which key a row refers to). Cascades on account deletion — §8.12 revokes the keys
 * against LiteLLM first, this only clears our side.
 */
export const litellmKeys = pgTable(
	'litellm_keys',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		litellmKeyId: text('litellm_key_id').notNull().unique(),
		name: text('name').notNull(),
		keyPrefix: text('key_prefix').notNull(),
		lastUsedAt: tstz('last_used_at'),
		revokedAt: tstz('revoked_at'),
		createdAt: tstz('created_at').defaultNow().notNull()
	},
	(t) => [index('litellm_keys_user_idx').on(t.userId)]
);

/**
 * One row per inference request, written only by the ingestion service.
 *
 * `request_id` is unique because Inngest retries functions — without the constraint a
 * replay of `sync-usage-events` debits the account a second time. It is also the key to
 * the raw prompt/response archive in R2 (§8.7); no prompt content is stored here.
 *
 * `cost_credits` stays NULL while the provider omits `usage.credits`, and a NULL cost
 * means the request was never debited (§8.1bis).
 *
 * `bigserial` rather than a uuid: this is the highest-volume table and monotonic keys
 * keep insertions at the end of the index instead of scattering them.
 */
export const usageEvents = pgTable(
	'usage_events',
	{
		id: bigserial('id', { mode: 'bigint' }).primaryKey(),
		userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
		litellmKeyId: uuid('litellm_key_id').references(() => litellmKeys.id, {
			onDelete: 'set null'
		}),
		model: text('model').notNull(),
		promptTokens: integer('prompt_tokens'),
		completionTokens: integer('completion_tokens'),
		totalTokens: integer('total_tokens'),
		costCredits: credits('cost_credits'),
		latencyMs: integer('latency_ms'),
		ttftMs: integer('ttft_ms'),
		status: text('status').notNull(),
		requestId: text('request_id').notNull().unique(),
		createdAt: tstz('created_at').defaultNow().notNull()
	},
	(t) => [
		index('usage_events_user_created_idx').on(t.userId, t.createdAt.desc()),
		index('usage_events_model_created_idx').on(t.model, t.createdAt.desc()),
		check('usage_events_status_check', sql`${t.status} in ('success', 'error', 'timeout')`)
	]
);

export const litellmKeysRelations = relations(litellmKeys, ({ one, many }) => ({
	user: one(user, { fields: [litellmKeys.userId], references: [user.id] }),
	usageEvents: many(usageEvents)
}));

export const usageEventsRelations = relations(usageEvents, ({ one }) => ({
	user: one(user, { fields: [usageEvents.userId], references: [user.id] }),
	litellmKey: one(litellmKeys, {
		fields: [usageEvents.litellmKeyId],
		references: [litellmKeys.id]
	})
}));
