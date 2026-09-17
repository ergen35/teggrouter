import { relations, sql } from 'drizzle-orm';
import { boolean, check, index, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { user } from '../auth.schema';
import { tstz } from './columns';

/**
 * Personal notifications behind the bell (§8.13): credit adjustments, top-up
 * confirmations, and announcements broadcast by an admin. Written by both services — the
 * web app on an admin adjustment, the ingestion service on a confirmed purchase.
 */
export const userNotifications = pgTable(
	'user_notifications',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		type: text('type').notNull(),
		title: text('title').notNull(),
		body: text('body'),
		/** Points at the adjustment, purchase or announcement this came from. */
		relatedId: text('related_id'),
		readAt: tstz('read_at'),
		createdAt: tstz('created_at').defaultNow().notNull()
	},
	(t) => [
		index('user_notifications_user_read_idx').on(t.userId, t.readAt),
		index('user_notifications_user_created_idx').on(t.userId, t.createdAt.desc()),
		check(
			'user_notifications_type_check',
			sql`${t.type} in ('credit_adjustment', 'purchase_confirmation', 'announcement')`
		)
	]
);

/**
 * The global banner or popup, visible without an account — distinct from an announcement,
 * which is personal and lands in the bell (§8.13).
 *
 * No admin route manages this yet: `(admin)/admin/announcements` writes
 * `user_notifications`, and the spec never gave system messages a screen. The table is
 * here so the gap is in the UI rather than in the schema.
 */
export const systemMessages = pgTable(
	'system_messages',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		kind: text('kind').notNull(),
		variant: text('variant').notNull().default('info'),
		title: text('title').notNull(),
		body: text('body'),
		isActive: boolean('is_active').notNull().default(false),
		startsAt: tstz('starts_at'),
		endsAt: tstz('ends_at'),
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: tstz('created_at').defaultNow().notNull()
	},
	(t) => [
		index('system_messages_active_idx').on(t.isActive, t.startsAt),
		check('system_messages_kind_check', sql`${t.kind} in ('banner', 'popup')`),
		check('system_messages_variant_check', sql`${t.variant} in ('info', 'warning', 'critical')`)
	]
);

export const userNotificationsRelations = relations(userNotifications, ({ one }) => ({
	user: one(user, { fields: [userNotifications.userId], references: [user.id] })
}));

export const systemMessagesRelations = relations(systemMessages, ({ one }) => ({
	createdByUser: one(user, { fields: [systemMessages.createdBy], references: [user.id] })
}));
