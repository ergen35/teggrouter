import { relations, sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { user } from '../auth.schema';
import { tstz } from './columns';

/**
 * A support conversation. Opened by the user, answered by staff from `(admin)` (§7.3).
 *
 * `assigned_to` is set to whoever replies first and is reassignable by an admin. It is
 * `set null` rather than cascade so deleting a staff account does not take the tickets
 * they handled with it.
 *
 * `escalated_at` backs the moderator's "report to an admin" action — the escalation path
 * that replaces a ban, which moderators deliberately cannot perform (§6.2).
 */
export const supportTickets = pgTable(
	'support_tickets',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		subject: text('subject').notNull(),
		status: text('status').notNull().default('open'),
		assignedTo: text('assigned_to').references(() => user.id, { onDelete: 'set null' }),
		escalatedAt: tstz('escalated_at'),
		createdAt: tstz('created_at').defaultNow().notNull(),
		updatedAt: tstz('updated_at').defaultNow().notNull()
	},
	(t) => [
		index('support_tickets_status_assigned_idx').on(t.status, t.assignedTo),
		index('support_tickets_user_created_idx').on(t.userId, t.createdAt.desc()),
		check('support_tickets_status_check', sql`${t.status} in ('open', 'pending', 'closed')`)
	]
);

export const supportMessages = pgTable(
	'support_messages',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ticketId: uuid('ticket_id')
			.notNull()
			.references(() => supportTickets.id, { onDelete: 'cascade' }),
		authorType: text('author_type').notNull(),
		// Nullable so a deleted account leaves its side of the thread readable.
		authorId: text('author_id').references(() => user.id, { onDelete: 'set null' }),
		body: text('body').notNull(),
		createdAt: tstz('created_at').defaultNow().notNull()
	},
	(t) => [
		index('support_messages_ticket_created_idx').on(t.ticketId, t.createdAt),
		check('support_messages_author_type_check', sql`${t.authorType} in ('user', 'staff')`)
	]
);

/**
 * A file attached to a support message, uploaded straight to R2 through a presigned URL
 * (§8.5). `r2_key` is unique so two rows can never claim the same object.
 */
export const supportAttachments = pgTable(
	'support_attachments',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		messageId: uuid('message_id')
			.notNull()
			.references(() => supportMessages.id, { onDelete: 'cascade' }),
		r2Key: text('r2_key').notNull().unique(),
		filename: text('filename').notNull(),
		contentType: text('content_type').notNull(),
		sizeBytes: integer('size_bytes').notNull(),
		createdAt: tstz('created_at').defaultNow().notNull()
	},
	(t) => [index('support_attachments_message_idx').on(t.messageId)]
);

export const supportTicketsRelations = relations(supportTickets, ({ one, many }) => ({
	user: one(user, { fields: [supportTickets.userId], references: [user.id] }),
	assignee: one(user, { fields: [supportTickets.assignedTo], references: [user.id] }),
	messages: many(supportMessages)
}));

export const supportMessagesRelations = relations(supportMessages, ({ one, many }) => ({
	ticket: one(supportTickets, {
		fields: [supportMessages.ticketId],
		references: [supportTickets.id]
	}),
	author: one(user, { fields: [supportMessages.authorId], references: [user.id] }),
	attachments: many(supportAttachments)
}));

export const supportAttachmentsRelations = relations(supportAttachments, ({ one }) => ({
	message: one(supportMessages, {
		fields: [supportAttachments.messageId],
		references: [supportMessages.id]
	})
}));
