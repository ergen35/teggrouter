import { randomUUID } from 'node:crypto';
import { error } from '@sveltejs/kit';
import { command, form, query } from '$app/server';
import { z } from 'zod';
import {
	and,
	asc,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	isNull,
	models,
	ne,
	or,
	sql,
	supportAttachments,
	supportMessages,
	supportTickets,
	usageEvents,
	user,
	userBilling
} from '@teggrouter/db';
import { LOCAL_STORAGE_DIR, R2_ACCOUNT_ID } from '$app/env/private';
import { db } from '#lib/server/db';
import { emitSupportTicketEscalated } from '#lib/server/inngest/client';
import { eventIds } from '@teggrouter/shared';
import {
	mayReadUser,
	requireAdminActor,
	requireStaffActor,
	type StaffActor
} from '#lib/server/admin-guards';
import { staffRole, type StaffRole } from '#lib/server/guards';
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

/*
 * None of the schemas below is exported. A `.remote.ts` module may export remote functions
 * and nothing else, and Kit only says so when the production build analyses the module —
 * `bun run dev` serves this file happily. Types are erased, so the `export type`s are fine.
 */
const queueFilterSchema = z.object({
	status: z.enum(['open', 'pending', 'closed', 'all']).default('open'),
	assignment: z.enum(['mine', 'unassigned', 'everyone']).default('everyone'),
	page: z.number().int().min(1).max(1000).default(1)
});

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

const replySchema = z.object({
	ticketId: z.uuid(),
	body: z
		.string()
		.trim()
		.min(2, 'Write a reply before sending.')
		.max(5000, 'Keep a reply under 5000 characters. Split a long one in two.'),
	attachments: attachmentSlots
});

/* `pending` is deliberately unreachable: see `setTicketStatus`. */
const statusSchema = z.object({ ticketId: z.uuid(), status: z.enum(['open', 'closed']) });

const ticketRef = z.object({ ticketId: z.uuid() });

/* `staffId` is text, not a uuid: better-auth mints the `user` id. */
const reassignSchema = z.object({ ticketId: z.uuid(), staffId: z.string().trim().min(1).max(64) });

const contextSchema = z.object({ ticketId: z.uuid(), userId: z.string().min(1).max(255) });

const PAGE_SIZE = 25;

/** The window the context panel reports on, in days. */
const CONTEXT_DAYS = 30;

export type TicketStatus = 'open' | 'pending' | 'closed';
export type QueueStatusFilter = TicketStatus | 'all';
export type QueueAssignment = 'mine' | 'unassigned' | 'everyone';

export type QueueRow = {
	id: string;
	subject: string;
	status: TicketStatus;
	requesterName: string;
	requesterEmail: string;
	assigneeName: string | null;
	assignedToMe: boolean;
	escalatedAt: Date | null;
	updatedAt: Date;
};

export type QueueCounts = { total: number; matching: number; escalated: number };

export type QueuePage = {
	rows: QueueRow[];
	counts: QueueCounts;
	page: number;
	pageCount: number;
	pageSize: number;
};

export type AdminTicketMessage = {
	id: string;
	authorType: 'user' | 'staff';
	/** The staff member's name, or null when that account is gone. */
	authorName: string | null;
	isMine: boolean;
	body: string;
	createdAt: Date;
};

export type AdminTicket = {
	id: string;
	subject: string;
	status: TicketStatus;
	escalatedAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
	requester: { id: string; name: string; email: string };
	assignee: { id: string; name: string } | null;
	assignedToMe: boolean;
	messages: AdminTicketMessage[];
};

export type TicketUsageModel = {
	model: string;
	displayName: string | null;
	requests: number;
	credits: string;
};

export type TicketUserContext = {
	user: { id: string; name: string; email: string; createdAt: Date };
	/** A credits string, never a number. '0' when the account has no billing row yet. */
	balance: string;
	usage: {
		days: number;
		requests: number;
		credits: string;
		errors: number;
		unbilled: number;
		lastRequestAt: Date | null;
		topModels: TicketUsageModel[];
	};
};

/**
 * A reply says nothing on success — the thread is the answer, and it is on screen. A failure
 * has to carry a sentence, because the composer is the only place it can be read.
 *
 * The same shape as the customer's `ReplyResult` on purpose: one composer renders both sides,
 * and it sees one type.
 */
export type ReplyResult = { ok: true } | { ok: false; message: string };

export type StaffAccount = { id: string; name: string; email: string; role: StaffRole };

/**
 * The tickets a moderator may touch: §6.2 scopes them to "les tickets support qui lui sont
 * assignés ou ouverts", and nothing wider. `permissions.ts` grants `support: ['list', 'read']`
 * with no scope attached because access control has no notion of "assigned to me" — the scope
 * is a predicate, so it lives here.
 *
 * An admin gets `undefined`, which `and(...)` drops, so their view stays whole.
 *
 * Applied to every path that takes a ticket id, not only the queue: the profile read in
 * `getTicketUserContext` is guarded by comparing the ticket's owner against the account asked
 * for, and that comparison only means something while the set of reachable tickets is the
 * narrow one. With every ticket reachable it resolves to "any user who has ever written in",
 * which is the user directory §6.2 denies a moderator.
 *
 * Nothing a moderator does drops a ticket out of their own scope: a reply claims an unclaimed
 * ticket in the same statement that moves it to `pending`, and closing one leaves it assigned.
 * A customer's own reply reopens a closed ticket, which puts it back in reach of whoever picks
 * it up. The "Unassigned" filter survives too — an unassigned ticket is by definition still
 * `open` — and clearing a report was always an admin's job.
 *
 * `reassignTicket` below is the one thing that does, and it is an admin's action rather than
 * theirs: a pending ticket handed to somebody else stops matching this predicate, which is
 * what handing it over means.
 */
function moderatorScope(actor: StaffActor) {
	if (actor.role === 'admin') return undefined;
	return or(eq(supportTickets.assignedTo, actor.id), eq(supportTickets.status, 'open'));
}

/** The queue, for both staff roles, each within the scope above. */
export const listAdminTickets = query(queueFilterSchema, async (filter): Promise<QueuePage> => {
	const actor = requireStaffActor();
	const scope = moderatorScope(actor);

	const where = and(
		scope,
		filter.status === 'all' ? undefined : eq(supportTickets.status, filter.status),
		filter.assignment === 'mine' ? eq(supportTickets.assignedTo, actor.id) : undefined,
		filter.assignment === 'unassigned' ? isNull(supportTickets.assignedTo) : undefined
	);
	const matching = where ?? sql`true`;

	/*
	 * Counted before the rows are fetched, because the offset has to be clamped against the
	 * real page count — a hand-typed page number would otherwise return an empty table that
	 * looks exactly like an empty queue. `total` comes from the same pass so the page can
	 * tell "nothing matches these filters" from "nobody has written yet".
	 *
	 * The whole pass sits inside the role scope, `total` included: a moderator told there are
	 * 400 tickets while the queue shows 12 has been handed the size of a list they may not read.
	 */
	// A report only counts while the ticket is still live. Nothing clears `escalated_at` when a
	// ticket closes, so counting every flagged row would announce a report that no filter on this
	// page can reach — the one figure an admin is meant to act on, pointing at nothing on screen.
	const flagged = isNotNull(supportTickets.escalatedAt);
	const stillLive = ne(supportTickets.status, 'closed');

	const [counts] = await db
		.select({
			total: sql<number>`count(*)::int`,
			matching: sql<number>`count(*) filter (where ${matching})::int`,
			escalated: sql<number>`count(*) filter (where ${flagged} and ${stillLive})::int`
		})
		.from(supportTickets)
		.where(scope);

	// An aggregate without GROUP BY returns exactly one row; the fallback answers the type,
	// not a case that can happen.
	const totals = counts ?? { total: 0, matching: 0, escalated: 0 };

	const pageCount = Math.max(1, Math.ceil(totals.matching / PAGE_SIZE));
	const current = Math.min(filter.page, pageCount);

	const rows = await db
		.select({
			id: supportTickets.id,
			subject: supportTickets.subject,
			status: supportTickets.status,
			assignedTo: supportTickets.assignedTo,
			escalatedAt: supportTickets.escalatedAt,
			updatedAt: supportTickets.updatedAt,
			requesterName: user.name,
			requesterEmail: user.email
		})
		.from(supportTickets)
		// Inner, not left: `user_id` is NOT NULL and cascades, so a ticket without an account
		// cannot exist.
		.innerJoin(user, eq(user.id, supportTickets.userId))
		.where(where)
		// Escalated first: that flag is a moderator asking an admin for help, and a queue where
		// it has to be hunted for is a queue where it is missed. Then by last activity.
		.orderBy(desc(sql`${supportTickets.escalatedAt} is not null`), desc(supportTickets.updatedAt))
		.limit(PAGE_SIZE)
		.offset((current - 1) * PAGE_SIZE);

	/*
	 * Assignee names in a second query rather than a second join on `user`: `alias()` lives in
	 * `drizzle-orm/pg-core`, which is import-banned here and not re-exported by
	 * `@teggrouter/db`, so joining the same table twice is not available. One page is 25 rows,
	 * so this is one extra round trip over a handful of ids.
	 */
	const assigneeIds = [...new Set(rows.map((row) => row.assignedTo).filter((id) => id !== null))];
	// Annotated rather than inferred: without it the two branches infer as a union of array
	// types, and `.map` on a union of generic signatures is not callable.
	const names: { id: string; name: string }[] = assigneeIds.length
		? await db
				.select({ id: user.id, name: user.name })
				.from(user)
				.where(inArray(user.id, assigneeIds))
		: [];
	const byId = new Map(names.map((row) => [row.id, row.name]));

	return {
		rows: rows.map((row) => ({
			id: row.id,
			subject: row.subject,
			// `status` is a `text` column with a check constraint, so Drizzle types it `string`.
			status: row.status as TicketStatus,
			requesterName: row.requesterName,
			requesterEmail: row.requesterEmail,
			assigneeName: row.assignedTo ? (byId.get(row.assignedTo) ?? null) : null,
			assignedToMe: row.assignedTo === actor.id,
			escalatedAt: row.escalatedAt,
			updatedAt: row.updatedAt
		})),
		counts: totals,
		page: current,
		pageCount,
		pageSize: PAGE_SIZE
	};
});

/**
 * One ticket and its whole thread.
 *
 * A ticket outside the caller's scope falls through to the same 404 as a ticket that never
 * existed: telling a moderator "that one is not yours" would confirm the id, and there is
 * nothing they could do with the answer.
 */
export const getAdminTicket = query(z.uuid(), async (ticketId): Promise<AdminTicket> => {
	const actor = requireStaffActor();

	const [ticket] = await db
		.select({
			id: supportTickets.id,
			subject: supportTickets.subject,
			status: supportTickets.status,
			assignedTo: supportTickets.assignedTo,
			escalatedAt: supportTickets.escalatedAt,
			createdAt: supportTickets.createdAt,
			updatedAt: supportTickets.updatedAt,
			requesterId: user.id,
			requesterName: user.name,
			requesterEmail: user.email
		})
		.from(supportTickets)
		.innerJoin(user, eq(user.id, supportTickets.userId))
		.where(and(eq(supportTickets.id, ticketId), moderatorScope(actor)))
		.limit(1);

	if (!ticket) error(404, 'No such ticket');

	const assignedTo = ticket.assignedTo;

	const [assignee] = assignedTo
		? await db
				.select({ id: user.id, name: user.name })
				.from(user)
				.where(eq(user.id, assignedTo))
				.limit(1)
		: [];

	const messages = await db
		.select({
			id: supportMessages.id,
			authorType: supportMessages.authorType,
			authorId: supportMessages.authorId,
			authorName: user.name,
			body: supportMessages.body,
			createdAt: supportMessages.createdAt
		})
		.from(supportMessages)
		// Left, because `author_id` is set null when an account is deleted — the thread has to
		// stay readable without the person who wrote half of it.
		.leftJoin(user, eq(user.id, supportMessages.authorId))
		.where(eq(supportMessages.ticketId, ticketId))
		.orderBy(asc(supportMessages.createdAt));

	return {
		id: ticket.id,
		subject: ticket.subject,
		status: ticket.status as TicketStatus,
		escalatedAt: ticket.escalatedAt,
		createdAt: ticket.createdAt,
		updatedAt: ticket.updatedAt,
		requester: {
			id: ticket.requesterId,
			name: ticket.requesterName,
			email: ticket.requesterEmail
		},
		assignee: assignee ? { id: assignee.id, name: assignee.name } : null,
		assignedToMe: assignedTo === actor.id,
		messages: messages.map((message) => ({
			id: message.id,
			authorType: message.authorType as 'user' | 'staff',
			authorName: message.authorName,
			isMine: message.authorType === 'staff' && message.authorId === actor.id,
			body: message.body,
			createdAt: message.createdAt
		}))
	};
});

/**
 * The account behind a ticket: profile, balance and a usage summary (§7.3).
 *
 * Takes the ticket **and** the user it wants to read, rather than deriving the second from
 * the first, so that the guard below compares two independent claims. Deriving the user id
 * from the ticket would make the check tautological — always true, and therefore no check.
 */
export const getTicketUserContext = query(
	contextSchema,
	async (input): Promise<TicketUserContext> => {
		const actor = requireStaffActor();

		// Scoped like the thread it sits beside, so "the ticket in front of them" is a ticket
		// they may actually have open. Without it a moderator keeps a usable handle on every
		// account whose ticket they once saw, long after it left their queue.
		const [ticket] = await db
			.select({ userId: supportTickets.userId })
			.from(supportTickets)
			.where(and(eq(supportTickets.id, input.ticketId), moderatorScope(actor)))
			.limit(1);

		if (!ticket) error(404, 'No such ticket');

		/*
		 * §6.2 lets a moderator read a profile only for the user of the ticket in front of
		 * them. The ticket names its owner, the caller names the user it wants — without this
		 * comparison a moderator reads any account's name, email, balance and usage by editing
		 * one argument, which is exactly the user directory §6.2 denies them.
		 */
		if (!mayReadUser(actor, ticket.userId, input.userId)) {
			error(403, 'A moderator may only read the account of the ticket in front of them.');
		}

		const since = new Date(Date.now() - CONTEXT_DAYS * 86_400_000);
		const recent = and(eq(usageEvents.userId, input.userId), gte(usageEvents.createdAt, since));

		const [[account], [billing], [summary], topModels] = await Promise.all([
			db
				.select({
					id: user.id,
					name: user.name,
					email: user.email,
					createdAt: user.createdAt
				})
				.from(user)
				.where(eq(user.id, input.userId))
				.limit(1),

			db
				.select({ balance: userBilling.balance })
				.from(userBilling)
				.where(eq(userBilling.userId, input.userId))
				.limit(1),

			db
				.select({
					requests: sql<number>`count(*)::int`,
					// Summed in SQL and cast to text: `numeric(20, 6)` through a JS number is how
					// an exact balance stops being exact.
					credits: sql<string>`coalesce(sum(${usageEvents.costCredits}), 0)::text`,
					errors: sql<number>`count(*) filter (where ${usageEvents.status} <> 'success')::int`,
					unbilled: sql<number>`count(*) filter (where ${usageEvents.costCredits} is null)::int`,
					lastRequestAt: sql<Date | null>`max(${usageEvents.createdAt})`
				})
				.from(usageEvents)
				.where(recent),

			db
				.select({
					model: usageEvents.model,
					displayName: models.displayName,
					requests: sql<number>`count(*)::int`,
					credits: sql<string>`coalesce(sum(${usageEvents.costCredits}), 0)::text`
				})
				.from(usageEvents)
				// Left: a model retired from the catalogue must not erase the requests made
				// against it.
				.leftJoin(models, eq(models.litellmModelName, usageEvents.model))
				.where(recent)
				.groupBy(usageEvents.model, models.displayName)
				.orderBy(desc(sql`count(*)`))
				.limit(3)
		]);

		if (!account) error(404, 'No such account');

		const usage = summary ?? {
			requests: 0,
			credits: '0',
			errors: 0,
			unbilled: 0,
			lastRequestAt: null
		};

		return {
			user: account,
			// An account created before the billing hook has no row; zero is the honest answer.
			balance: billing?.balance ?? '0',
			usage: { days: CONTEXT_DAYS, ...usage, topModels }
		};
	}
);

/** A staff answer. A form rather than a command: the reply must work without JavaScript. */
export const replyToTicketAsStaff = form(
	replySchema,
	async ({ ticketId, body, attachments }): Promise<ReplyResult> => {
		const actor = requireStaffActor();

		// Scoped: §6.2 phrases the moderator's limit as the tickets they may *answer*, so the
		// write side carries the same predicate as the read side. Otherwise a ticket id kept from
		// an earlier view is still a live reply endpoint after the ticket has left their queue.
		const [ticket] = await db
			.select({ id: supportTickets.id })
			.from(supportTickets)
			.where(and(eq(supportTickets.id, ticketId), moderatorScope(actor)))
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
			 * Judged on what the part claims, as on the customer's side — which saves the
			 * `arrayBuffer()` copy below, not the parse above it. `form()` resolves its input
			 * through `request.formData()`, so the whole multipart body is already in memory by
			 * the time this runs; `BODY_SIZE_LIMIT` is what actually bounds that.
			 *
			 * `file.size` is the parsed length rather than a header the caller wrote.
			 */

			// The sum, not just each part: three files each a byte under the cap pass every
			// per-file check and still carry three times what a message is allowed to.
			total += file.size;
			if (total > MAX_ATTACHMENTS_PER_MESSAGE * MAX_ATTACHMENT_BYTES) {
				return {
					ok: false,
					message: 'Those files come to more than this message can carry. Nothing was sent.'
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
			 * disk, the filename is whatever the browser handed over. Same shape as the
			 * customer's reply, so one ticket's files sit together whoever attached them.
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
					.values({ ticketId, authorType: 'staff', authorId: actor.id, body })
					.returning({ id: supportMessages.id });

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

				/*
				 * `coalesce` rather than a read then a write: two staff members opening the same
				 * unclaimed ticket and replying within the same second would otherwise each decide it
				 * was unassigned, and the second write would take the ticket from the first.
				 *
				 * This is the implicit claim of §5 — the ticket goes to whoever answers first — not the
				 * `support:assign` capability, which is why a moderator performs it and
				 * `assignTicketToMe` is admin-only.
				 *
				 * A reply always lands on `pending`, a closed ticket included: answering a closed ticket
				 * reopens it on the customer's side and puts the ball back with them. `escalated_at` is
				 * untouched — only an admin clears a report.
				 */
				await tx
					.update(supportTickets)
					.set({
						status: 'pending',
						assignedTo: sql`coalesce(${supportTickets.assignedTo}, ${actor.id})`,
						updatedAt: new Date()
					})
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
			console.error('[support] staff reply failed', err instanceof Error ? err.message : err);

			return {
				ok: false,
				message:
					'The reply was not sent and nothing was saved. Try again, and if it keeps failing, ' +
					'send it without the attachment.'
			};
		}

		void getAdminTicket(ticketId).refresh();
		void listTicketAttachments(ticketId).refresh();

		// The customer is not emailed, whatever the deployment has configured: nothing in the app
		// sends support-reply mail, and `user_notifications` accepts only 'credit_adjustment' |
		// 'purchase_confirmation' | 'announcement', so the bell cannot carry it either without a
		// migration. The reply is visible on their own support page, and the composer says so.

		return { ok: true };
	}
);

/**
 * Close or reopen.
 *
 * `pending` is deliberately not reachable from here. It means "waiting on the customer", and
 * a ticket marked that way with nothing said to them is a lie the queue tells itself — it is
 * a consequence of replying, never a switch.
 */
export const setTicketStatus = command(statusSchema, async ({ ticketId, status }) => {
	const actor = requireStaffActor();

	const [row] = await db
		.update(supportTickets)
		.set({ status, updatedAt: new Date() })
		.where(and(eq(supportTickets.id, ticketId), moderatorScope(actor)))
		.returning({ id: supportTickets.id });

	if (!row) error(404, 'No such ticket');

	void getAdminTicket(ticketId).refresh();
});

/**
 * "Report to an admin" — the moderator's only route for abuse, since they cannot ban (§6.2).
 *
 * Guarded with `requireStaffActor` rather than a moderator-only check: `permissions.ts`
 * grants `support:escalate` to both roles, and refusing a capability the role holds would be
 * the wrong kind of strictness. The page shows the control to moderators only.
 */
export const escalateTicket = command(ticketRef, async ({ ticketId }) => {
	const actor = requireStaffActor();

	const [ticket] = await db
		.select({ id: supportTickets.id, subject: supportTickets.subject })
		.from(supportTickets)
		.where(and(eq(supportTickets.id, ticketId), moderatorScope(actor)))
		.limit(1);

	if (!ticket) error(404, 'No such ticket');

	// Guarded on `escalated_at is null` so a second click is a no-op rather than a moved
	// timestamp — the flag records when the ticket was first reported.
	//
	// `updated_at` is not bumped: the flag is staff-internal and the customer saw nothing, so
	// it must not reorder a column the queue labels "last activity".
	const escalatedAt = new Date();
	const [escalated] = await db
		.update(supportTickets)
		.set({ escalatedAt })
		.where(and(eq(supportTickets.id, ticketId), isNull(supportTickets.escalatedAt)))
		.returning({ id: supportTickets.id });

	// No message is written to the thread. `support_messages.author_type` is only 'user' or
	// 'staff' — every row is visible to the customer — so an escalation note would tell the
	// person the ticket is about that they have been reported. The flag lives on the ticket.

	if (escalated) {
		// Only on the row that actually flipped: a second click found `escalated_at` already
		// set, updated nothing, and must not alert staff a second time about the same report.
		await emitSupportTicketEscalated(
			{ ticket_id: ticketId, escalated_by: actor.id, subject: ticket.subject },
			eventIds.ticketEscalated(ticketId, escalatedAt.toISOString())
		);
	}

	void getAdminTicket(ticketId).refresh();
});

/** Clearing a report is the admin half of the escalation path, so it is admin-only. */
export const clearTicketEscalation = command(ticketRef, async ({ ticketId }) => {
	requireAdminActor();

	const [ticket] = await db
		.select({ id: supportTickets.id })
		.from(supportTickets)
		.where(eq(supportTickets.id, ticketId))
		.limit(1);

	if (!ticket) error(404, 'No such ticket');

	// No `updated_at` bump, for the same reason `escalateTicket` does not bump it.
	await db
		.update(supportTickets)
		.set({ escalatedAt: null })
		.where(and(eq(supportTickets.id, ticketId), isNotNull(supportTickets.escalatedAt)));

	void getAdminTicket(ticketId).refresh();
});

/**
 * Taking a ticket. Admin-only: `support: ['assign']` is not in the moderator role, whose
 * claim happens by replying instead.
 */
export const assignTicketToMe = command(ticketRef, async ({ ticketId }) => {
	const actor = requireAdminActor();

	// No `updated_at` bump: who holds the ticket is staff bookkeeping, and the customer's
	// "last activity" is about what was said to them.
	const [row] = await db
		.update(supportTickets)
		.set({ assignedTo: actor.id })
		.where(eq(supportTickets.id, ticketId))
		.returning({ id: supportTickets.id });

	if (!row) error(404, 'No such ticket');

	void getAdminTicket(ticketId).refresh();
});

/**
 * Who a ticket can be handed to.
 *
 * Read off the `user` table rather than kept as a list in the code: a staff account granted
 * or demoted anywhere else has to appear here without an edit, and a hard-coded list is a
 * list that eventually offers a ticket to somebody who left.
 *
 * Banned accounts are left out. A banned account cannot sign in, so assigning a ticket to one
 * is a way of losing it quietly.
 */
export const listStaffAccounts = query(async (): Promise<StaffAccount[]> => {
	requireAdminActor();

	/*
	 * better-auth keeps roles as one comma-separated string, so a role has to be matched as a
	 * whole item: `like '%admin%'` would also match a future 'admin-readonly'. The value is
	 * wrapped in commas and matched against ',admin,'. Spaces are stripped because `rolesOf()`
	 * trims them on the way out and nothing trims them on the way in.
	 */
	const roleList = sql`',' || replace(coalesce(${user.role}, ''), ' ', '') || ','`;

	const rows = await db
		.select({ id: user.id, name: user.name, email: user.email, role: user.role })
		.from(user)
		.where(
			and(
				or(sql`${roleList} like '%,admin,%'`, sql`${roleList} like '%,moderator,%'`),
				or(isNull(user.banned), eq(user.banned, false))
			)
		)
		.orderBy(asc(user.name))
		.limit(200);

	// `staffRole` decides what the string means, here as everywhere else; a row it does not
	// recognise is dropped rather than given an invented role.
	return rows
		.map((row) => ({
			id: row.id,
			name: row.name,
			email: row.email,
			role: staffRole({ role: row.role ?? undefined })
		}))
		.filter((row): row is StaffAccount => row.role !== null);
});

/**
 * Handing a ticket to another staff account — §5's `assigned_to … réassignable par un admin`.
 *
 * Admin-only, like `assignTicketToMe`: `support: ['assign']` is not in the moderator role.
 * A moderator claims a ticket by answering it, and nothing they can do takes one off a
 * colleague.
 */
export const reassignTicket = command(reassignSchema, async ({ ticketId, staffId }) => {
	requireAdminActor();

	// Checked against the table rather than trusted from the select on the page: that list was
	// rendered at some earlier moment, and a role removed since then must not still be a valid
	// destination.
	const [target] = await db
		.select({ id: user.id, role: user.role, banned: user.banned })
		.from(user)
		.where(eq(user.id, staffId))
		.limit(1);

	if (!target || target.banned || staffRole({ role: target.role ?? undefined }) === null) {
		error(400, 'That account cannot take a ticket.');
	}

	// No `updated_at` bump: who holds the ticket is staff bookkeeping, and the customer's
	// "last activity" is about what was said to them.
	const [row] = await db
		.update(supportTickets)
		.set({ assignedTo: staffId })
		.where(eq(supportTickets.id, ticketId))
		.returning({ id: supportTickets.id });

	if (!row) error(404, 'No such ticket');

	void getAdminTicket(ticketId).refresh();
});

/**
 * Putting a ticket back in the pile. Admin-only, for the same reason as `reassignTicket`.
 *
 * An unassigned ticket comes back within reach of every moderator only while it is open —
 * `moderatorScope` says so — so this does not quietly widen who can read a closed one.
 */
export const unassignTicket = command(ticketRef, async ({ ticketId }) => {
	requireAdminActor();

	// No `updated_at` bump, for the reason given in `assignTicketToMe`.
	const [row] = await db
		.update(supportTickets)
		.set({ assignedTo: null })
		.where(eq(supportTickets.id, ticketId))
		.returning({ id: supportTickets.id });

	if (!row) error(404, 'No such ticket');

	void getAdminTicket(ticketId).refresh();
});
