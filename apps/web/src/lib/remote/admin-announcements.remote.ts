import { error } from '@sveltejs/kit';
import { command, form, query } from '$app/server';
import { z } from 'zod';
import {
	and,
	count,
	desc,
	eq,
	gt,
	inArray,
	isNull,
	lte,
	or,
	sql,
	systemMessages,
	user,
	userBilling,
	userNotifications
} from '@teggrouter/db';
import { db } from '#lib/server/db';
import { requireAdminActor } from '#lib/server/admin-guards';

/*
 * Nothing below is exported except the six remote functions and their types. A `.remote.ts`
 * module may export remote functions and nothing else, and Kit only says so when the
 * production build analyses the module — `bun run dev` serves an exported `const` happily and
 * then the build fails with "all exports from this file must be remote functions". Types are
 * erased, so `export type` is fine.
 */

/**
 * Kit serialises a query's argument into the request URL, so a pasted list has a ceiling the
 * browser enforces long before Postgres does. A hundred is a batch a person can still read back
 * before pressing send.
 */
const MAX_PASTED_EMAILS = 100;

/**
 * A banned account is redirected to `/banned` and never opens the bell, so a row written there
 * is a message addressed to nobody. Excluded in the query rather than filtered in the page.
 */
const notBanned = () => or(isNull(user.banned), eq(user.banned, false));

/**
 * Active *and* inside its window right now — the condition the public layout will use once it
 * reads this table, so turning one message on has to switch off exactly the one it replaces.
 */
const liveNow = () =>
	and(
		eq(systemMessages.isActive, true),
		or(isNull(systemMessages.startsAt), lte(systemMessages.startsAt, sql`now()`)),
		or(isNull(systemMessages.endsAt), gt(systemMessages.endsAt, sql`now()`))
	);

/*
 * An untouched textarea submits "", and so does one somebody typed in and then cleared. Both
 * mean "no body", and neither should reach the column as an empty string that renders as a
 * blank second line. Mapped after the string rules rather than before them, so the field the
 * form binds stays a string — `z.preprocess` would type its input as `unknown`.
 */
const optionalText = (max: number, message: string) =>
	z
		.string()
		.trim()
		.max(max, message)
		.transform((value) => (value === '' ? undefined : value))
		.optional();

const EMAIL = z.email();

/**
 * Splits on whitespace, commas and semicolons, lowercases, de-duplicates. One parser, used by
 * the preview and by the send, so the count shown before the button can never come from
 * different rules than the count inserted after it.
 */
function parseEmails(raw: string): { emails: string[]; invalid: string[] } {
	const parts = raw
		.split(/[\s,;]+/)
		.map((part) => part.trim().toLowerCase())
		.filter(Boolean);

	const emails: string[] = [];
	const invalid: string[] = [];

	for (const part of [...new Set(parts)]) {
		if (EMAIL.safeParse(part).success) emails.push(part);
		else invalid.push(part);
	}

	return { emails, invalid };
}

const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

/**
 * `datetime-local` carries no zone. The field is labelled UTC and read as UTC: reading it as
 * server-local time would move a scheduled banner by hours depending on where the box happens
 * to run, and nothing in the form would tell the admin which reading applied.
 */
function parseUtc(value: string | undefined): Date | null {
	if (!value) return null;
	return new Date(`${value.length === 16 ? `${value}:00` : value}Z`);
}

function stateOf(
	row: { isActive: boolean; startsAt: Date | null; endsAt: Date | null },
	now: Date
) {
	if (!row.isActive) return 'off' as const;
	if (row.startsAt && row.startsAt > now) return 'scheduled' as const;
	if (row.endsAt && row.endsAt <= now) return 'ended' as const;
	return 'live' as const;
}

/** `null` is an open bound, so it loses to any real date at the low end… */
const laterStart = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a > b ? a : b);
/** …and wins at the high end. */
const earlierEnd = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a < b ? a : b);

const audienceSchema = z.object({
	scope: z.enum(['everyone', 'with_balance', 'emails']).default('everyone'),
	/** Raw pasted text. Parsing lives in `parseEmails`, never inline. */
	emails: z.string().max(8000).optional()
});

/*
 * Deliberately not refined: a half-typed address list must produce a preview that reports the
 * problem, not a validation error thrown under the user's cursor. Only the form schema refuses.
 */
const announcementSchema = z
	.object({
		title: z
			.string()
			.trim()
			.min(3, 'Give the announcement a title — it is the line people see in the bell.')
			.max(120, 'Keep the title under 120 characters.'),
		body: optionalText(2000, 'Keep the message under 2000 characters.'),
		scope: z.enum(['everyone', 'with_balance', 'emails']).default('everyone'),
		emails: z.string().max(8000).optional()
	})
	.superRefine((value, ctx) => {
		if (value.scope !== 'emails') return;

		const { emails } = parseEmails(value.emails ?? '');

		if (emails.length === 0) {
			ctx.addIssue({
				code: 'custom',
				message: 'Paste at least one email address, or choose a different audience.',
				path: ['emails']
			});
		} else if (emails.length > MAX_PASTED_EMAILS) {
			ctx.addIssue({
				code: 'custom',
				message: `That is ${emails.length} addresses. Send it in batches of ${MAX_PASTED_EMAILS} or fewer.`,
				path: ['emails']
			});
		}
	});

/** Empty is accepted before the shape is checked: an untouched picker submits "". */
const optionalInstant = z
	.string()
	.trim()
	.refine(
		(value) => value === '' || LOCAL_DATETIME.test(value),
		'Use the picker, or leave it empty.'
	)
	.transform((value) => (value === '' ? undefined : value))
	.optional();

const systemMessageSchema = z
	.object({
		kind: z.enum(['banner', 'popup']).default('banner'),
		variant: z.enum(['info', 'warning', 'critical']).default('info'),
		title: z
			.string()
			.trim()
			.min(3, 'Give the message a title.')
			.max(120, 'Keep the title under 120 characters.'),
		body: optionalText(500, 'Keep the message under 500 characters — it sits in a banner.'),
		activate: z.enum(['off', 'now']).default('off'),
		startsAt: optionalInstant,
		endsAt: optionalInstant
	})
	.superRefine((value, ctx) => {
		const from = parseUtc(value.startsAt);
		const to = parseUtc(value.endsAt);

		if (from && to && to <= from) {
			ctx.addIssue({
				code: 'custom',
				message: 'The end of the window is before its start.',
				path: ['endsAt']
			});
		}
	});

export type AudienceScope = 'everyone' | 'with_balance' | 'emails';

export type AudiencePreview = {
	recipients: number;
	/** Addresses with no account. */
	unmatched: string[];
	/** Addresses with a suspended account — matched, and deliberately skipped. */
	suspended: string[];
	/** Strings that are not email addresses at all. */
	invalid: string[];
	overLimit: boolean;
};

export type SendResult =
	| { ok: true; title: string; recipients: number; unmatched: string[]; suspended: string[] }
	| { ok: false; problem: string };

export type SentAnnouncement = {
	id: string;
	title: string;
	body: string | null;
	recipients: number;
	read: number;
	sentAt: Date;
};

export type SystemMessageKind = 'banner' | 'popup';
export type SystemMessageVariant = 'info' | 'warning' | 'critical';
export type SystemMessageState = 'live' | 'scheduled' | 'ended' | 'off';

export type SystemMessageRow = {
	id: string;
	kind: SystemMessageKind;
	variant: SystemMessageVariant;
	title: string;
	body: string | null;
	isActive: boolean;
	startsAt: Date | null;
	endsAt: Date | null;
	createdAt: Date;
	state: SystemMessageState;
};

export type MessageOverlap = {
	kind: SystemMessageKind;
	/** Both row ids. The page keys the list on these: two messages may share a title. */
	ids: [string, string];
	titles: [string, string];
	from: Date | null;
	to: Date | null;
};

export type SystemMessageList = { items: SystemMessageRow[]; overlaps: MessageOverlap[] };

export type ToggleResult = { title: string; active: boolean; turnedOff: string | null };

/**
 * Who an audience resolves to right now, for the sentence above the send button.
 *
 * Counted, never listed: an admin choosing "everyone" is deciding on a size, and a roster of
 * every account on the platform is a directory nobody asked this screen for.
 */
export const previewAnnouncementAudience = query(
	audienceSchema,
	async (input): Promise<AudiencePreview> => {
		requireAdminActor();

		if (input.scope === 'everyone') {
			const [row] = await db.select({ n: count() }).from(user).where(notBanned());
			return {
				recipients: row?.n ?? 0,
				unmatched: [],
				suspended: [],
				invalid: [],
				overLimit: false
			};
		}

		if (input.scope === 'with_balance') {
			const [row] = await db
				.select({ n: count() })
				.from(user)
				.innerJoin(userBilling, eq(userBilling.userId, user.id))
				// Compared in SQL. `balance` is numeric(20, 6) and arrives as a string; a JS
				// comparison would be a string comparison, where '9' is greater than '10'.
				.where(and(notBanned(), sql`${userBilling.balance} > 0`));

			return {
				recipients: row?.n ?? 0,
				unmatched: [],
				suspended: [],
				invalid: [],
				overLimit: false
			};
		}

		const { emails, invalid } = parseEmails(input.emails ?? '');

		// `inArray` on an empty list is not a query worth building, and drizzle will not build one.
		if (emails.length === 0) {
			return { recipients: 0, unmatched: [], suspended: [], invalid, overLimit: false };
		}

		if (emails.length > MAX_PASTED_EMAILS) {
			return { recipients: 0, unmatched: [], suspended: [], invalid, overLimit: true };
		}

		const known = await db
			.select({ email: sql<string>`lower(${user.email})`, banned: user.banned })
			.from(user)
			.where(inArray(sql`lower(${user.email})`, emails));

		const byEmail = new Map(known.map((row) => [row.email, row.banned === true]));

		return {
			recipients: known.filter((row) => row.banned !== true).length,
			unmatched: emails.filter((email) => !byEmail.has(email)),
			// Named apart from `unmatched`: "no such account" and "suspended" are different facts,
			// and reporting the second as the first sends an admin looking for a typo.
			suspended: emails.filter((email) => byEmail.get(email) === true),
			invalid,
			overLimit: false
		};
	}
);

/**
 * Writes one notification per recipient (§8.13). Personal, not public: nothing here touches
 * `system_messages`, and nobody without an account is reached.
 */
export const sendAnnouncement = form(announcementSchema, async (input): Promise<SendResult> => {
	requireAdminActor();

	/*
	 * There is no announcements table behind this — `user_notifications` holds one row per
	 * recipient and nothing that ties them together — so the batch id written into every row's
	 * `related_id` *is* the announcement. `listAnnouncements` groups on it.
	 */
	const batchId = crypto.randomUUID();

	let emails: string[] = [];
	let unmatched: string[] = [];
	let suspended: string[] = [];

	if (input.scope === 'emails') {
		const parsed = parseEmails(input.emails ?? '');
		emails = parsed.emails;

		if (emails.length === 0) {
			return {
				ok: false,
				problem: 'None of that is an email address, so nothing was sent.'
			};
		}

		// The same lookup the preview ran, repeated here rather than trusted from the client: the
		// two can disagree, and the report below has to describe the send that happened.
		const known = await db
			.select({ email: sql<string>`lower(${user.email})`, banned: user.banned })
			.from(user)
			.where(inArray(sql`lower(${user.email})`, emails));

		const byEmail = new Map(known.map((row) => [row.email, row.banned === true]));
		unmatched = emails.filter((email) => !byEmail.has(email));
		suspended = emails.filter((email) => byEmail.get(email) === true);
	}

	/*
	 * Every column of `user_notifications`, in declaration order, defaults included. Drizzle
	 * checks the projection against the whole table before it builds any SQL and throws
	 * "selected fields are not the same or are in a different order compared to the table
	 * definition" on anything narrower — and the statement it emits names every column of the
	 * table regardless of what the select carries, so `id`, `read_at` and `created_at` have to be
	 * produced here rather than left to the column default.
	 */
	const projection = {
		/*
		 * Every computed column carries an `.as(...)`. Drizzle types a select's fields as if they
		 * were a subquery's, where a bare `SQL` resolves to "you cannot reference this field
		 * without assigning it an alias first" and fails the insert at compile time. Postgres
		 * matches an INSERT ... SELECT by position, so the names themselves change nothing.
		 */
		id: sql<string>`gen_random_uuid()`.as('id'),
		userId: user.id,
		// Every literal is cast: in a SELECT list Postgres cannot infer the type of a bare
		// parameter and refuses the statement with "could not determine data type of parameter $1".
		type: sql<string>`'announcement'::text`.as('type'),
		title: sql<string>`${input.title}::text`.as('title'),
		body: sql<string | null>`${input.body ?? null}::text`.as('body'),
		relatedId: sql<string>`${batchId}::text`.as('related_id'),
		readAt: sql<Date | null>`null::timestamptz`.as('read_at'),
		createdAt: sql<Date>`now()`.as('created_at')
	};

	let rows = db.select(projection).from(user).$dynamic();

	if (input.scope === 'with_balance') {
		rows = rows.innerJoin(userBilling, eq(userBilling.userId, user.id));
		rows = rows.where(and(notBanned(), sql`${userBilling.balance} > 0`));
	} else if (input.scope === 'emails') {
		rows = rows.where(and(notBanned(), inArray(sql`lower(${user.email})`, emails)));
	} else {
		rows = rows.where(notBanned());
	}

	/*
	 * One statement, not one insert per recipient: the rows never leave the database, so there is
	 * no bind-parameter ceiling to batch around and no window in which half an announcement
	 * exists. What comes back is what was written, which is what the result panel reports.
	 */
	const inserted = await db
		.insert(userNotifications)
		.select(rows)
		.returning({ id: userNotifications.id });

	if (inserted.length === 0) {
		if (input.scope !== 'emails') {
			return { ok: false, problem: 'That audience matched no account, so nothing was sent.' };
		}

		/*
		 * `notBanned()` sits in the insert's WHERE, so a list of addresses that are every one of
		 * them a real account still writes nothing when all of them are suspended. Reported as
		 * "no account", that sends the admin hunting for a typo that is not there — so the two
		 * facts are named apart here exactly as the preview names them apart.
		 */
		const reasons: string[] = [];
		if (unmatched.length > 0) reasons.push(`No account for ${unmatched.join(', ')}.`);
		if (suspended.length > 0) reasons.push(`Suspended, so skipped: ${suspended.join(', ')}.`);

		// Neither list explains it: an account was banned or deleted between the lookup above and
		// the insert. Rare, and worth saying plainly rather than blaming the addresses.
		if (reasons.length === 0) {
			return {
				ok: false,
				problem: 'Nothing was sent. Those accounts changed while the send ran — try again.'
			};
		}

		return { ok: false, problem: `Nothing was sent. ${reasons.join(' ')}` };
	}

	void listAnnouncements().refresh();

	/*
	 * `listNotifications` is not refreshed from here. That query belongs to the recipient, and
	 * the admin layout mounts `UserMenu` rather than the bell — there is nothing on this side of
	 * the app for it to update.
	 */
	return { ok: true, title: input.title, recipients: inserted.length, unmatched, suspended };
});

/** What has been sent, newest first. Fifty batches is a screen of history, not an archive. */
export const listAnnouncements = query(async (): Promise<SentAnnouncement[]> => {
	requireAdminActor();

	// Grouped by the batch id written at send time. A row with no batch id — one written before
	// this screen existed — becomes a group of one rather than being hidden or lumped in.
	const batch = sql<string>`coalesce(${userNotifications.relatedId}, ${userNotifications.id}::text)`;

	return (await db
		.select({
			id: batch,
			title: sql<string>`min(${userNotifications.title})`,
			body: sql<string | null>`min(${userNotifications.body})`,
			recipients: sql<number>`count(*)::int`,
			// count(column) counts non-nulls, which is exactly "has been read".
			read: sql<number>`count(${userNotifications.readAt})::int`,
			sentAt: sql<Date>`min(${userNotifications.createdAt})`
		})
		.from(userNotifications)
		.where(eq(userNotifications.type, 'announcement'))
		.groupBy(batch)
		.orderBy(desc(sql`min(${userNotifications.createdAt})`))
		.limit(50)) as SentAnnouncement[];
});

/**
 * A single-live rule is enforced on the write path only for *now* — a window opening next
 * Tuesday cannot be checked against one that does not exist yet. So future clashes are reported
 * rather than prevented: two banners fighting in silence is the failure worth avoiding.
 */
function overlapsOf(rows: SystemMessageRow[], now: Date): MessageOverlap[] {
	const out: MessageOverlap[] = [];

	for (const kind of ['banner', 'popup'] as const) {
		const active = rows.filter((row) => row.kind === kind && row.isActive);

		for (let i = 0; i < active.length; i++) {
			for (let j = i + 1; j < active.length; j++) {
				const a = active[i]!;
				const b = active[j]!;
				const from = laterStart(a.startsAt, b.startsAt);
				const to = earlierEnd(a.endsAt, b.endsAt);

				if (from && to && to <= from) continue; // the windows never meet
				if (to && to <= now) continue; // the clash is already over

				out.push({ kind, ids: [a.id, b.id], titles: [a.title, b.title], from, to });
			}
		}
	}

	return out;
}

export const listSystemMessages = query(async (): Promise<SystemMessageList> => {
	requireAdminActor();

	const rows = await db
		.select({
			id: systemMessages.id,
			kind: systemMessages.kind,
			variant: systemMessages.variant,
			title: systemMessages.title,
			body: systemMessages.body,
			isActive: systemMessages.isActive,
			startsAt: systemMessages.startsAt,
			endsAt: systemMessages.endsAt,
			createdAt: systemMessages.createdAt
		})
		.from(systemMessages)
		.orderBy(desc(systemMessages.createdAt))
		.limit(100);

	// One clock for the whole answer: computing "live" per row against a moving `new Date()` can
	// put two rows in states that never existed together.
	const now = new Date();
	const items = rows.map((row) => ({ ...row, state: stateOf(row, now) })) as SystemMessageRow[];

	return { items, overlaps: overlapsOf(items, now) };
});

export const createSystemMessage = form(
	systemMessageSchema,
	async (input): Promise<ToggleResult> => {
		const actor = requireAdminActor();

		const startsAt = parseUtc(input.startsAt);
		const endsAt = parseUtc(input.endsAt);
		const active = input.activate === 'now';

		// Active is not the same as live. A message saved active but starting next week must not
		// switch off the banner on screen today — that would blank the site for a week.
		const now = new Date();
		const livesNow = active && (!startsAt || startsAt <= now) && (!endsAt || endsAt > now);

		const turnedOff = await db.transaction(async (tx) => {
			let displaced: string | null = null;

			if (livesNow) {
				// `.returning()` gives one title to name; if more than one was somehow live, the
				// rest are switched off too and the invariant is restored either way.
				const [gone] = await tx
					.update(systemMessages)
					.set({ isActive: false })
					.where(and(eq(systemMessages.kind, input.kind), liveNow()))
					.returning({ title: systemMessages.title });

				displaced = gone?.title ?? null;
			}

			await tx.insert(systemMessages).values({
				kind: input.kind,
				variant: input.variant,
				title: input.title,
				body: input.body ?? null,
				isActive: active,
				startsAt,
				endsAt,
				createdBy: actor.id
			});

			return displaced;
		});

		void listSystemMessages().refresh();

		return { title: input.title, active, turnedOff };
	}
);

export const setSystemMessageActive = command(
	z.object({ id: z.uuid(), active: z.boolean() }),
	async ({ id, active }): Promise<ToggleResult> => {
		requireAdminActor();

		const [row] = await db
			.select({
				title: systemMessages.title,
				kind: systemMessages.kind,
				isActive: systemMessages.isActive,
				startsAt: systemMessages.startsAt,
				endsAt: systemMessages.endsAt
			})
			.from(systemMessages)
			.where(eq(systemMessages.id, id))
			.limit(1);

		if (!row) error(404, 'No such message');

		if (row.isActive === active) {
			// Two admins on the same row: the second press is a no-op rather than an error, and the
			// refresh puts the second screen back in step with what is actually stored.
			void listSystemMessages().refresh();
			return { title: row.title, active, turnedOff: null };
		}

		const now = new Date();
		const livesNow =
			active && (!row.startsAt || row.startsAt <= now) && (!row.endsAt || row.endsAt > now);

		const turnedOff = await db.transaction(async (tx) => {
			let displaced: string | null = null;

			if (livesNow) {
				// Runs before this row is switched on, and `liveNow()` would not match it anyway —
				// it is still inactive at this point. Nothing cancels itself.
				const [gone] = await tx
					.update(systemMessages)
					.set({ isActive: false })
					.where(and(eq(systemMessages.kind, row.kind), liveNow()))
					.returning({ title: systemMessages.title });

				displaced = gone?.title ?? null;
			}

			await tx.update(systemMessages).set({ isActive: active }).where(eq(systemMessages.id, id));

			return displaced;
		});

		void listSystemMessages().refresh();

		return { title: row.title, active, turnedOff };
	}
);
