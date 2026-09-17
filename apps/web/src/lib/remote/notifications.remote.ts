import { error } from '@sveltejs/kit';
import { command, getRequestEvent, query } from '$app/server';
import { and, desc, eq, isNull, sql, userNotifications } from '@teggrouter/db';
import { db } from '#lib/server/db';

/** Remote functions run outside the route's guards, so each one re-establishes who is asking. */
function requireUserId(): string {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Sign in first');
	if (locals.user.banned) error(403, 'Account suspended');
	return locals.user.id;
}

export type NotificationType = 'credit_adjustment' | 'purchase_confirmation' | 'announcement';

export type Notification = {
	id: string;
	type: NotificationType;
	title: string;
	body: string | null;
	readAt: Date | null;
	createdAt: Date;
};

export type NotificationFeed = { items: Notification[]; unread: number };

/**
 * The bell's contents, newest first.
 *
 * Capped at twenty: this is a bell, not an archive. Nothing here is the only record of
 * anything — a credit adjustment is also a row on `/credits`, a purchase is also a receipt —
 * so an old notification falling off the end loses nothing.
 */
export const listNotifications = query(async (): Promise<NotificationFeed> => {
	const userId = requireUserId();

	const [items, [counted]] = await Promise.all([
		db
			.select({
				id: userNotifications.id,
				type: userNotifications.type,
				title: userNotifications.title,
				body: userNotifications.body,
				readAt: userNotifications.readAt,
				createdAt: userNotifications.createdAt
			})
			.from(userNotifications)
			.where(eq(userNotifications.userId, userId))
			.orderBy(desc(userNotifications.createdAt))
			.limit(20),
		db
			.select({ n: sql<number>`count(*)::int` })
			.from(userNotifications)
			// Counted over everything, not over the twenty fetched: a badge reading "20" when
			// there are forty is a badge that stops meaning anything.
			.where(and(eq(userNotifications.userId, userId), isNull(userNotifications.readAt)))
	]);

	return { items: items as Notification[], unread: counted?.n ?? 0 };
});

/**
 * Marks everything read. There is no per-item control, deliberately: opening the panel is
 * the act of reading, and a list where each row must also be dismissed turns a glance into
 * a chore.
 */
export const markNotificationsRead = command(async () => {
	const userId = requireUserId();

	await db
		.update(userNotifications)
		.set({ readAt: new Date() })
		.where(and(eq(userNotifications.userId, userId), isNull(userNotifications.readAt)));

	void listNotifications().refresh();
});
