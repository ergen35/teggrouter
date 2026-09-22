import { randomUUID } from 'node:crypto';
import { error, redirect } from '@sveltejs/kit';
import { form, getRequestEvent, query } from '$app/server';
import { z } from 'zod';
import {
	and,
	asc,
	desc,
	eq,
	supportAttachments,
	supportMessages,
	supportTickets
} from '@teggrouter/db';
import { LOCAL_STORAGE_DIR, R2_ACCOUNT_ID } from '$app/env/private';
import { db } from '#lib/server/db';
import { storageDriver } from '#lib/server/storage';
import { defaultStorageDir } from '#lib/server/paths';
import {
	checkAttachmentBytes,
	checkAttachmentClaim,
	MAX_ATTACHMENT_BYTES,
	MAX_ATTACHMENTS_PER_MESSAGE,
	sanitiseAttachmentName
} from '#lib/config/attachments';
import { listTicketAttachments } from '#lib/remote/attachments.remote';
import { emitSupportMessageCreated, emitSupportTicketCreated } from '#lib/server/inngest/client';
import { eventIds } from '@teggrouter/shared';

/** Remote functions run outside the route's guards, so each one re-establishes who is asking. */
function requireUserId(): string {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Sign in first');
	if (locals.user.banned) error(403, 'Account suspended');
	return locals.user.id;
}

export type TicketStatus = 'open' | 'pending' | 'closed';

export type TicketSummary = {
	id: string;
	subject: string;
	status: TicketStatus;
	updatedAt: Date;
	createdAt: Date;
};

export type TicketMessage = {
	id: string;
	authorType: 'user' | 'staff';
	body: string;
	createdAt: Date;
};

export type TicketThread = TicketSummary & { messages: TicketMessage[] };

export const listTickets = query(async (): Promise<TicketSummary[]> => {
	const userId = requireUserId();

	return (
		db
			.select({
				id: supportTickets.id,
				subject: supportTickets.subject,
				status: supportTickets.status,
				updatedAt: supportTickets.updatedAt,
				createdAt: supportTickets.createdAt
			})
			.from(supportTickets)
			.where(eq(supportTickets.userId, userId))
			// By last activity, not by creation: the one that just got an answer is the one being
			// looked for.
			.orderBy(desc(supportTickets.updatedAt))
			.limit(100) as Promise<TicketSummary[]>
	);
});

export const getTicket = query(z.uuid(), async (ticketId): Promise<TicketThread> => {
	const userId = requireUserId();

	const [ticket] = await db
		.select({
			id: supportTickets.id,
			subject: supportTickets.subject,
			status: supportTickets.status,
			updatedAt: supportTickets.updatedAt,
			createdAt: supportTickets.createdAt
		})
		.from(supportTickets)
		// Scoped to the owner, so someone else's ticket id reads as a ticket that does not exist
		// rather than as one they are not allowed to see.
		.where(and(eq(supportTickets.id, ticketId), eq(supportTickets.userId, userId)))
		.limit(1);

	if (!ticket) error(404, 'No such ticket');

	const messages = await db
		.select({
			id: supportMessages.id,
			authorType: supportMessages.authorType,
			body: supportMessages.body,
			createdAt: supportMessages.createdAt
		})
		.from(supportMessages)
		.where(eq(supportMessages.ticketId, ticketId))
		.orderBy(asc(supportMessages.createdAt));

	return { ...ticket, messages } as TicketThread;
});

const subject = z
	.string()
	.trim()
	.min(3, 'Give the ticket a subject so it can be found again.')
	.max(120, 'Keep the subject under 120 characters.');

const body = z
	.string()
	.trim()
	.min(10, 'Describe the problem in a sentence or two — a few words leave nothing to answer.')
	.max(5000, 'Keep a message under 5000 characters. Split a long one in two.');

/**
 * A reply says nothing on success — the thread is the answer, and it is on screen. A failure
 * has to carry a sentence, because the composer is the only place it can be read.
 */
export type ReplyResult = { ok: true } | { ok: false; message: string };

/*
 * The files that came with the message, from one `multiple` input. Optional because a
 * hand-built POST need not send the part at all; dense because Kit packs a `multiple` input's
 * parts and drops the empty one a picker with nothing chosen submits. The handler still drops
 * a nameless `File` — that is a browser saying "no file chosen", not a mistake worth a message.
 */
const attachmentSlots = z
	.array(z.file())
	.max(
		MAX_ATTACHMENTS_PER_MESSAGE,
		`Attach at most ${MAX_ATTACHMENTS_PER_MESSAGE} files to one message.`
	)
	.optional();

export const openTicket = form(z.object({ subject, body }), async (input) => {
	const userId = requireUserId();
	const { locals } = getRequestEvent();
	const userEmail = locals.user!.email;

	const ticketId = await db.transaction(async (tx) => {
		const [ticket] = await tx
			.insert(supportTickets)
			.values({ userId, subject: input.subject })
			.returning({ id: supportTickets.id });

		await tx
			.insert(supportMessages)
			.values({ ticketId: ticket.id, authorType: 'user', authorId: userId, body: input.body });

		return ticket.id;
	});

	// §8.9: notifies staff on Telegram, from the ingestion service — this only sends the
	// event, committed after the transaction so a bus failure never rolls back a ticket that
	// was in fact opened.
	await emitSupportTicketCreated(
		{
			ticket_id: ticketId,
			user_id: userId,
			user_email: userEmail,
			subject: input.subject,
			body_preview: input.body.slice(0, 300)
		},
		eventIds.ticketCreated(ticketId)
	);

	redirect(303, `/support/${ticketId}`);
});

export const replyToTicket = form(
	z.object({ ticketId: z.uuid(), body, attachments: attachmentSlots }),
	async ({ ticketId, body: message, attachments }): Promise<ReplyResult> => {
		const userId = requireUserId();
		const { locals } = getRequestEvent();
		const userEmail = locals.user!.email;

		const [ticket] = await db
			.select({ id: supportTickets.id, subject: supportTickets.subject })
			.from(supportTickets)
			.where(and(eq(supportTickets.id, ticketId), eq(supportTickets.userId, userId)))
			.limit(1);

		if (!ticket) error(404, 'No such ticket');

		// An empty file input arrives as a `File` with no name; that is "no file chosen". A
		// named file of zero bytes is a mistake worth naming, and `checkAttachmentBytes` names
		// it rather than dropping it here.
		const files = (attachments ?? []).filter((f): f is File => f instanceof File && f.name !== '');

		// The schema caps the slots, this caps the files, and a hand-built POST goes through both.
		if (files.length > MAX_ATTACHMENTS_PER_MESSAGE) {
			return {
				ok: false,
				message: `Attach at most ${MAX_ATTACHMENTS_PER_MESSAGE} files to one message.`
			};
		}

		const prepared: {
			id: string;
			key: string;
			filename: string;
			contentType: string;
			body: Buffer;
		}[] = [];

		let total = 0;

		for (const file of files) {
			/*
			 * The extension and the per-file cap are decided from what the part says about itself,
			 * which saves a second copy — `arrayBuffer()` below — but not the first. Kit's `form()`
			 * resolves its input through `request.formData()`, so by the time this runs the whole
			 * multipart body has already been parsed and is in memory. The real bound on that is
			 * `BODY_SIZE_LIMIT`, and this comment used to claim otherwise.
			 *
			 * `file.size` is the parsed length, not a header the caller wrote, so lying in
			 * Content-Length gets an oversized file rejected here rather than stored.
			 */
			// The sum, not just each part: three files each a byte under the cap are within every
			// per-file check and still three times what a message is allowed to carry.
			total += file.size;
			if (total > MAX_ATTACHMENTS_PER_MESSAGE * MAX_ATTACHMENT_BYTES) {
				return {
					ok: false,
					message: `Those files come to more than this message can carry. Nothing was sent.`
				};
			}

			const claim = checkAttachmentClaim(file.name, file.size);
			if (!claim.ok) return { ok: false, message: `${claim.message} Nothing was sent.` };

			// Read once and kept: `Buffer.from(ArrayBuffer)` is a view over those same bytes, and
			// a Buffer is a Uint8Array, so the byte check reads it where it lies.
			const body = Buffer.from(await file.arrayBuffer());
			const verdict = checkAttachmentBytes(file.name, body);

			if (!verdict.ok) return { ok: false, message: `${verdict.message} Nothing was sent.` };

			/*
			 * The key is minted here and never taken from the filename: the key is a path on
			 * disk, the filename is whatever the browser handed over. `tickets/…` matches the
			 * key shape the storage driver's own tests use. The column is still called `r2_key`
			 * although the object sits on local disk today — renaming it is a migration this
			 * slice must not write.
			 *
			 * These objects outlive the rows that name them: `support_attachments` cascades from
			 * the ticket and so from the account, and `deleteUser.beforeDelete` in
			 * `lib/server/auth.ts` does not yet remove what the cascade is about to orphan. §7.2
			 * deletion is not complete until it does.
			 */
			const id = randomUUID();
			prepared.push({
				id,
				key: `tickets/${ticketId}/${id}`,
				filename: sanitiseAttachmentName(file.name),
				contentType: verdict.contentType,
				body
			});
		}

		const storage = storageDriver(R2_ACCOUNT_ID, LOCAL_STORAGE_DIR ?? defaultStorageDir);
		const written: string[] = [];
		let messageId = '';

		try {
			// The objects go first. A row pointing at a file nobody wrote is a download that 404s
			// for ever; an object nothing points at is invisible and costs a few megabytes. The
			// rows and the message are one transaction after that, and a failure there takes the
			// objects back out below.
			for (const object of prepared) {
				await storage.put(object.key, object.body, object.contentType);
				written.push(object.key);
			}

			await db.transaction(async (tx) => {
				const [row] = await tx
					.insert(supportMessages)
					.values({ ticketId, authorType: 'user', authorId: userId, body: message })
					.returning({ id: supportMessages.id });

				messageId = row.id;

				if (prepared.length > 0) {
					await tx.insert(supportAttachments).values(
						prepared.map((object) => ({
							id: object.id,
							messageId: row.id,
							r2Key: object.key,
							filename: object.filename,
							contentType: object.contentType,
							sizeBytes: object.body.byteLength
						}))
					);
				}

				// A reply reopens a closed ticket. Leaving it closed would file the answer somewhere
				// nobody is looking, which is the same as losing it.
				await tx
					.update(supportTickets)
					.set({ status: 'open', updatedAt: new Date() })
					.where(eq(supportTickets.id, ticketId));
			});
		} catch (err) {
			await Promise.all(written.map((key) => storage.remove(key).catch(() => {})));

			/*
			 * Logged rather than rethrown: the objects have just been cleaned up and the person
			 * needs a sentence they can act on more than an error page. Only `err.message` is
			 * logged, because a rethrown driver error can carry the query parameters, and the
			 * parameters here are what somebody wrote to support.
			 */
			console.error('[support] reply failed', err instanceof Error ? err.message : err);

			return {
				ok: false,
				message:
					'The reply was not sent and nothing was saved. Try again, and if it keeps failing, ' +
					'send it without the attachment.'
			};
		}

		await emitSupportMessageCreated(
			{
				ticket_id: ticketId,
				user_id: userId,
				user_email: userEmail,
				subject: ticket.subject,
				message_id: messageId,
				body_preview: message.slice(0, 300)
			},
			eventIds.messageCreated(messageId)
		);

		void getTicket(ticketId).refresh();
		void listTickets().refresh();
		void listTicketAttachments(ticketId).refresh();

		return { ok: true };
	}
);
