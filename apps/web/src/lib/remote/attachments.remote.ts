import { error } from '@sveltejs/kit';
import { getRequestEvent, query } from '$app/server';
import { z } from 'zod';
import { asc, eq, supportAttachments, supportMessages, supportTickets } from '@teggrouter/db';
import { LOCAL_STORAGE_DIR, R2_ACCOUNT_ID } from '$app/env/private';
import { db } from '#lib/server/db';
import { storageDriver } from '#lib/server/storage';
import { defaultStorageDir } from '#lib/server/paths';
import { staffRole } from '#lib/server/guards';

/*
 * Nothing is exported here but the remote functions and their types. A `.remote.ts` module
 * may export remote functions and nothing else, and Kit only says so when the production
 * build analyses the module — `bun run dev` serves an exported `const` happily. Types are
 * erased, so the `export type`s are fine.
 */

type Viewer = NonNullable<App.Locals['user']>;

/** Remote functions run outside the route's guards, so each one re-establishes who is asking. */
function requireViewer(): Viewer {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Sign in first');
	if (locals.user.banned) error(403, 'Account suspended');
	return locals.user;
}

/**
 * One rule for both sides of the thread: the ticket's owner, or staff — a moderator only
 * inside the scope §6.2 gives them, the tickets assigned to them or still open.
 *
 * The same rule is restated in `routes/attachments/[attachmentId]/+server.ts`, which serves
 * the bytes, and exists a third time as the SQL predicate `moderatorScope` in
 * `admin-support.remote.ts`. It is not imported from either: a `.remote.ts` module may export
 * remote functions and nothing else, and this slice owns no file under `lib/server/`. Three
 * copies, changed together.
 */
function mayReadTicket(
	viewer: Viewer,
	ticket: { userId: string; status: string; assignedTo: string | null }
): boolean {
	if (viewer.id === ticket.userId) return true;

	/*
	 * The staff branch carries the condition `(admin)/admin/(dash)/+layout.server.ts` puts in
	 * front of every admin page: a staff account that has not enrolled in TOTP is redirected to
	 * the enrolment page there, and that redirect is what makes §6.2's mandatory second factor
	 * true. A remote function runs outside that layout, so without this it would be a way round
	 * the gate. Reading one's own ticket is untouched, above.
	 */
	const role = viewer.twoFactorEnabled ? staffRole(viewer) : null;
	if (role === 'admin') return true;
	if (role === 'moderator') return ticket.assignedTo === viewer.id || ticket.status === 'open';

	return false;
}

export type AttachmentStorage = { driver: 'r2' | 'local' };

export type TicketAttachment = {
	id: string;
	messageId: string;
	filename: string;
	contentType: string;
	sizeBytes: number;
	/** Which side of the thread attached it. Never a name — see below. */
	authorType: 'user' | 'staff';
	createdAt: Date;
};

/**
 * Where this deployment keeps what is uploaded.
 *
 * A query rather than page data because neither ticket page has a `+page.server.ts` and this
 * slice may not add one; both pages need the same sentence, and this is the one way to reach
 * a private variable from both. Same rule as every other adapter here — configuration decides
 * which driver is live, and the screen that uses it says so.
 */
export const getAttachmentStorage = query(async (): Promise<AttachmentStorage> => {
	requireViewer();

	return { driver: storageDriver(R2_ACCOUNT_ID, LOCAL_STORAGE_DIR ?? defaultStorageDir).name };
});

/**
 * Every file on a ticket, for whichever side is reading it.
 *
 * No staff member is named. One query answers both sides of the thread, so anything in the
 * payload is in the customer's browser whether it is drawn or not — `TicketThread` collapses
 * staff into "teggrouter support" for exactly the same reason.
 */
export const listTicketAttachments = query(
	z.uuid(),
	async (ticketId): Promise<TicketAttachment[]> => {
		const viewer = requireViewer();

		const [ticket] = await db
			.select({
				userId: supportTickets.userId,
				status: supportTickets.status,
				assignedTo: supportTickets.assignedTo
			})
			.from(supportTickets)
			.where(eq(supportTickets.id, ticketId))
			.limit(1);

		// The same 404 for a ticket that is not there and one that is not theirs: telling
		// someone an id is real and not theirs is telling them something.
		if (!ticket || !mayReadTicket(viewer, ticket)) error(404, 'No such ticket');

		const rows = await db
			.select({
				id: supportAttachments.id,
				messageId: supportAttachments.messageId,
				filename: supportAttachments.filename,
				contentType: supportAttachments.contentType,
				sizeBytes: supportAttachments.sizeBytes,
				authorType: supportMessages.authorType,
				createdAt: supportAttachments.createdAt
			})
			.from(supportAttachments)
			.innerJoin(supportMessages, eq(supportMessages.id, supportAttachments.messageId))
			.where(eq(supportMessages.ticketId, ticketId))
			// By upload order, which is the order they were talked about in.
			.orderBy(asc(supportAttachments.createdAt));

		return rows.map((row) => ({
			...row,
			// `author_type` is a `text` column with a check constraint, so Drizzle types it
			// `string`.
			authorType: row.authorType as 'user' | 'staff'
		}));
	}
);
