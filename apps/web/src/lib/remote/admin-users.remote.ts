import { error } from '@sveltejs/kit';
import { command, form, getRequestEvent, query } from '$app/server';
import { z } from 'zod';
import {
	account,
	and,
	asc,
	count,
	creditAdjustments,
	creditPurchases,
	desc,
	eq,
	gte,
	inArray,
	isNull,
	litellmKeys,
	models,
	or,
	sql,
	usageEvents,
	user,
	userBilling,
	userNotifications
} from '@teggrouter/db';
import { LITELLM_ADMIN_API_KEY, LITELLM_ADMIN_BASE_URL } from '$app/env/private';
import { auth } from '#lib/server/auth';
import { db } from '#lib/server/db';
import { keyDriver } from '#lib/server/litellm';
import { requireAdminActor } from '#lib/server/admin-guards';
import { staffRole, type StaffRole } from '#lib/server/guards';
import { USAGE_EXPORT_LIMIT } from '#lib/config/data-export';
import { formatCreditDelta, formatCredits } from '#lib/utils/credits';

/*
 * Nothing below is exported except the six remote functions and their types. A `.remote.ts`
 * module may export remote functions and nothing else, and Kit only says so when the
 * production build analyses the module — `bun run dev` serves an exported `const` happily and
 * then the build fails with "all exports from this file must be remote functions". Types are
 * erased, so `export type` is fine.
 */

const PAGE_SIZE = 25;

/** The window the detail page reports on. Stated in words on the page, never inferred. */
const USAGE_WINDOW_DAYS = 30;

/** An export is the whole record; this is only the point at which it says it was cut. */

/** better-auth mints the `user` id, so it is text rather than a uuid — length is all we check. */
const userIdSchema = z.string().trim().min(1).max(64);

/** How an adjustment's label reads inside a sentence the user is shown. */
const ADJUSTMENT_WORDS: Record<string, string> = {
	gift: 'gift',
	bonus: 'bonus',
	reconciliation: 'reconciliation',
	correction: 'correction'
};

const driver = () => keyDriver(LITELLM_ADMIN_BASE_URL, LITELLM_ADMIN_API_KEY);

/**
 * `staffRole` reads better-auth's inferred user, whose `role` is optional; the same column
 * selected straight from Postgres types as `string | null`. The two shapes differ only in how
 * "no role" is spelled, so they are reconciled once here rather than at every call site.
 */
function staffRoleOf(role: string | null): StaffRole | null {
	return staffRole({ role } as Parameters<typeof staffRole>[0]);
}

/**
 * `%` and `_` are wildcards in LIKE, so an unescaped search for `a_b` also matches `axb` —
 * and an email address with an underscore is ordinary. Escaped here and matched with an
 * explicit ESCAPE clause, which is why the match is raw `sql` rather than drizzle's `ilike()`:
 * that helper has no way to say what the escape character is.
 */
function likeTerm(term: string): string {
	return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

const listUsersSchema = z.object({
	q: z.string().trim().max(120).default(''),
	// Capped so a hand-edited value cannot ask Postgres for an offset of ten million.
	page: z.number().int().min(1).max(10_000).default(1)
});

export type UserRow = {
	id: string;
	name: string;
	email: string;
	/** Credits, as a string, from Postgres to pixel. */
	balance: string;
	activeKeys: number;
	createdAt: Date;
	banned: boolean;
	staff: StaffRole | null;
};

export type UserPage = {
	rows: UserRow[];
	total: number;
	page: number;
	pageSize: number;
	pageCount: number;
};

export const listUsers = query(listUsersSchema, async (input): Promise<UserPage> => {
	requireAdminActor();

	const where = input.q
		? or(
				sql`${user.name} ilike ${likeTerm(input.q)} escape '\\'`,
				sql`${user.email} ilike ${likeTerm(input.q)} escape '\\'`
			)
		: undefined;

	const [rows, [counted]] = await Promise.all([
		db
			.select({
				id: user.id,
				name: user.name,
				email: user.email,
				role: user.role,
				banned: user.banned,
				createdAt: user.createdAt,
				// Coalesced rather than read bare: the join is left, and an account without a
				// billing row has a balance of zero rather than no balance.
				balance: sql<string>`coalesce(${userBilling.balance}, 0)::text`,
				// A scalar subquery rather than a join and a group by: grouping a paginated
				// select by every selected column is how a page size stops being a page size.
				activeKeys: sql<number>`(
					select count(*)::int from ${litellmKeys}
					where ${litellmKeys.userId} = ${user.id} and ${litellmKeys.revokedAt} is null
				)`
			})
			.from(user)
			.leftJoin(userBilling, eq(userBilling.userId, user.id))
			.where(where)
			// `created_at` is not unique, and two accounts created in the same millisecond would
			// otherwise swap places between page 1 and page 2 — one row seen twice, another never.
			.orderBy(desc(user.createdAt), asc(user.id))
			.limit(PAGE_SIZE)
			.offset((input.page - 1) * PAGE_SIZE),
		db.select({ n: count() }).from(user).where(where)
	]);

	const total = counted?.n ?? 0;

	return {
		rows: rows.map((row) => ({
			id: row.id,
			name: row.name,
			email: row.email,
			balance: row.balance,
			activeKeys: row.activeKeys,
			createdAt: row.createdAt,
			banned: Boolean(row.banned),
			staff: staffRoleOf(row.role)
		})),
		total,
		page: input.page,
		pageSize: PAGE_SIZE,
		pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE))
	};
});

export type PurchaseRow = {
	id: string;
	amountCents: number;
	creditsGranted: string;
	status: string;
	createdAt: Date;
	completedAt: Date | null;
};

export type AdjustmentRow = {
	id: string;
	amount: string;
	label: string;
	reason: string;
	createdAt: Date;
	createdByEmail: string | null;
};

export type KeyRow = {
	id: string;
	name: string;
	keyPrefix: string;
	createdAt: Date;
	lastUsedAt: Date | null;
	revokedAt: Date | null;
};

export type UsageRow = {
	id: string;
	at: Date;
	model: string;
	displayName: string | null;
	tokens: number | null;
	credits: string | null;
	latencyMs: number | null;
	status: string;
};

export type UserDetail = {
	profile: {
		id: string;
		name: string;
		email: string;
		emailVerified: boolean;
		createdAt: Date;
		staff: StaffRole | null;
		banned: boolean;
		banReason: string | null;
		banExpires: Date | null;
		twoFactorEnabled: boolean;
		marketingOptIn: boolean;
	};
	signInMethods: string[];
	billing: { balance: string; lastPurchaseCredits: string | null } | null;
	purchases: PurchaseRow[];
	adjustments: AdjustmentRow[];
	keys: KeyRow[];
	activeKeys: number;
	/**
	 * Which driver would carry out a revocation. With no gateway configured it is `local`, and
	 * revoking marks our row and reaches nothing — which the ban dialog has to say rather than
	 * promise that requests stop.
	 */
	keyDriver: 'litellm' | 'local';
	usage: {
		windowDays: number;
		requests: number;
		credits: string;
		unbilled: number;
		rows: UsageRow[];
	};
	/** Whether the ban control may be rendered at all, and the sentence to show instead. */
	ban: { allowed: boolean; blockedReason: string | null };
};

export const getUserDetail = query(userIdSchema, async (userId): Promise<UserDetail> => {
	const actor = requireAdminActor();

	const [row] = await db
		.select({
			id: user.id,
			name: user.name,
			email: user.email,
			emailVerified: user.emailVerified,
			role: user.role,
			banned: user.banned,
			banReason: user.banReason,
			banExpires: user.banExpires,
			twoFactorEnabled: user.twoFactorEnabled,
			marketingOptIn: user.marketingOptIn,
			createdAt: user.createdAt
		})
		.from(user)
		.where(eq(user.id, userId))
		.limit(1);

	if (!row) error(404, 'No such account');

	const since = new Date(Date.now() - USAGE_WINDOW_DAYS * 86_400_000);
	const usageScope = and(eq(usageEvents.userId, userId), gte(usageEvents.createdAt, since));

	const [providers, [billing], purchases, adjustments, keys, [totals], usageRows] =
		await Promise.all([
			// Provider ids only. `account.password` and the OAuth tokens are never named in a
			// select anywhere in this file — stripping them afterwards is one edit away from
			// forgetting to.
			db.select({ providerId: account.providerId }).from(account).where(eq(account.userId, userId)),

			db
				.select({
					balance: userBilling.balance,
					lastPurchaseCredits: userBilling.lastPurchaseCredits
				})
				.from(userBilling)
				.where(eq(userBilling.userId, userId))
				.limit(1),

			db
				.select({
					id: creditPurchases.id,
					amountCents: creditPurchases.amountCents,
					creditsGranted: creditPurchases.creditsGranted,
					status: creditPurchases.status,
					createdAt: creditPurchases.createdAt,
					completedAt: creditPurchases.completedAt
				})
				.from(creditPurchases)
				.where(eq(creditPurchases.userId, userId))
				.orderBy(desc(creditPurchases.createdAt))
				.limit(50),

			db
				.select({
					id: creditAdjustments.id,
					amount: creditAdjustments.amount,
					label: creditAdjustments.label,
					reason: creditAdjustments.reason,
					createdBy: creditAdjustments.createdBy,
					createdAt: creditAdjustments.createdAt
				})
				.from(creditAdjustments)
				.where(eq(creditAdjustments.userId, userId))
				.orderBy(desc(creditAdjustments.createdAt))
				.limit(50),

			// `litellm_key_id` is the handle that revokes a key at the gateway. It is not
			// selected here, and the prefix is what tells one row from another anyway.
			db
				.select({
					id: litellmKeys.id,
					name: litellmKeys.name,
					keyPrefix: litellmKeys.keyPrefix,
					createdAt: litellmKeys.createdAt,
					lastUsedAt: litellmKeys.lastUsedAt,
					revokedAt: litellmKeys.revokedAt
				})
				.from(litellmKeys)
				.where(eq(litellmKeys.userId, userId))
				// Active keys first, then revoked ones — same order the user sees on their own
				// page, so the two screens describe the account the same way.
				.orderBy(asc(sql`${litellmKeys.revokedAt} is not null`), asc(litellmKeys.createdAt)),

			db
				.select({
					requests: sql<number>`count(*)::int`,
					// A NULL cost was never debited (§8.1bis), so it contributes nothing here and
					// is counted separately below instead of being read as a free request.
					credits: sql<string>`coalesce(sum(${usageEvents.costCredits}), 0)::text`,
					unbilled: sql<number>`count(*) filter (where ${usageEvents.costCredits} is null)::int`
				})
				.from(usageEvents)
				.where(usageScope),

			db
				.select({
					id: usageEvents.id,
					at: usageEvents.createdAt,
					model: usageEvents.model,
					displayName: models.displayName,
					tokens: usageEvents.totalTokens,
					credits: usageEvents.costCredits,
					latencyMs: usageEvents.latencyMs,
					status: usageEvents.status
				})
				.from(usageEvents)
				// Left, not inner: a model retired from the catalogue must not erase the requests
				// that were made against it.
				.leftJoin(models, eq(models.litellmModelName, usageEvents.model))
				.where(usageScope)
				.orderBy(desc(usageEvents.createdAt))
				.limit(20)
		]);

	/*
	 * A second, dependent read rather than a self-join through `alias()`: that helper lives in
	 * `drizzle-orm/pg-core`, which this app does not import from. An adjustment whose author was
	 * deleted keeps a null here and prints as a dash — the movement is still a record.
	 */
	const actorIds = [...new Set(adjustments.map((a) => a.createdBy).filter((id) => id !== null))];
	const actorEmails = new Map<string, string>();

	if (actorIds.length > 0) {
		const actors = await db
			.select({ id: user.id, email: user.email })
			.from(user)
			.where(inArray(user.id, actorIds));

		for (const a of actors) actorEmails.set(a.id, a.email);
	}

	const targetStaff = staffRoleOf(row.role);

	/*
	 * Decided here so the page never renders a control that can only fail. It is checked again
	 * inside `banUser`: a remote function is a public endpoint, and a hidden button is not a
	 * check.
	 */
	const ban =
		actor.id === row.id
			? {
					allowed: false,
					blockedReason:
						'You cannot ban your own account. Banning yourself would lock the last admin out of this area.'
				}
			: targetStaff !== null
				? {
						allowed: false,
						blockedReason:
							'This is a staff account. Staff cannot be banned from this screen — remove the role first.'
					}
				: { allowed: true, blockedReason: null };

	return {
		profile: {
			id: row.id,
			name: row.name,
			email: row.email,
			emailVerified: Boolean(row.emailVerified),
			createdAt: row.createdAt,
			staff: targetStaff,
			banned: Boolean(row.banned),
			banReason: row.banReason,
			banExpires: row.banExpires,
			twoFactorEnabled: Boolean(row.twoFactorEnabled),
			marketingOptIn: Boolean(row.marketingOptIn)
		},
		signInMethods: [...new Set(providers.map((p) => p.providerId))].sort(),
		billing: billing ?? null,
		purchases,
		adjustments: adjustments.map((a) => ({
			id: a.id,
			amount: a.amount,
			label: a.label,
			reason: a.reason,
			createdAt: a.createdAt,
			createdByEmail: a.createdBy ? (actorEmails.get(a.createdBy) ?? null) : null
		})),
		keys,
		activeKeys: keys.filter((k) => k.revokedAt === null).length,
		keyDriver: keyDriver(LITELLM_ADMIN_BASE_URL, LITELLM_ADMIN_API_KEY).name,
		usage: {
			windowDays: USAGE_WINDOW_DAYS,
			requests: totals?.requests ?? 0,
			credits: totals?.credits ?? '0',
			unbilled: totals?.unbilled ?? 0,
			// `bigserial` arrives as a bigint, which does not survive JSON.
			rows: usageRows.map((r) => ({ ...r, id: String(r.id) }))
		},
		ban
	};
});

/**
 * Both outcomes carry a sentence, because both are read by the same person in the same place.
 * Declared rather than inferred so `ok` keeps its literal type and the page can narrow on it.
 */
export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

const banReasonSchema = z
	.string()
	.trim()
	.min(
		10,
		'Write down why, in a sentence. This is what another admin reads when the ban is questioned.'
	)
	.max(500, 'Keep the reason under 500 characters.');

export const banUser = form(
	z.object({ userId: userIdSchema, reason: banReasonSchema }),
	async ({ userId, reason }): Promise<ActionResult> => {
		const actor = requireAdminActor();

		const [target] = await db
			.select({ id: user.id, email: user.email, role: user.role, banned: user.banned })
			.from(user)
			.where(eq(user.id, userId))
			.limit(1);

		if (!target) error(404, 'No such account');

		if (target.id === actor.id) {
			return { ok: false, message: 'You cannot ban your own account.' };
		}

		if (staffRoleOf(target.role) !== null) {
			return {
				ok: false,
				message: 'This is a staff account. Remove its staff role before banning it.'
			};
		}

		if (target.banned) return { ok: false, message: 'This account is already banned.' };

		const keys = await db
			.select({ litellmKeyId: litellmKeys.litellmKeyId })
			.from(litellmKeys)
			.where(and(eq(litellmKeys.userId, userId), isNull(litellmKeys.revokedAt)));

		/*
		 * The keys go first, and a failure there aborts before the account is touched. `/banned`
		 * tells a suspended user their keys have stopped working, and the dialog that commits
		 * this says the account loses API access immediately: a ban that only ends the session
		 * makes both of those sentences untrue and leaves a key that still spends credits.
		 *
		 * Same ordering and same reasoning as `deleteUser.beforeDelete` in `server/auth.ts`.
		 */
		const gateway = driver();
		/*
		 * "at the gateway" is a claim about a thing that may not exist. With no LiteLLM
		 * credentials configured, `revokeKey` marks our row and calls nothing, so telling an admin
		 * that requests stop working would be a promise the deployment cannot keep.
		 */
		const atGateway = gateway.name === 'litellm' ? ' at the gateway' : '';

		try {
			for (const key of keys) {
				await gateway.revokeKey(key.litellmKeyId);

				// Stamped one key at a time rather than in one update at the end: a failure
				// halfway through would otherwise leave rows claiming a key is live when the
				// gateway has already stopped honouring it.
				await db
					.update(litellmKeys)
					.set({ revokedAt: new Date() })
					.where(eq(litellmKeys.litellmKeyId, key.litellmKeyId));
			}
		} catch {
			return {
				ok: false,
				message:
					'Revoking the account keys failed, so the ban was not applied and the account can ' +
					'still sign in. Keys revoked before it failed stay revoked. Try again.'
			};
		}

		try {
			// The caller's own headers: the admin plugin authorises against their session, not
			// against this process. `banExpiresIn` is omitted, so the ban is permanent.
			await auth.api.banUser({
				body: { userId, banReason: reason },
				headers: getRequestEvent().request.headers
			});
		} catch {
			/*
			 * Every key this account had is already revoked by the time this runs, and
			 * a revoked key cannot be brought back. So the failure names that: an admin told the
			 * account was left untouched has no reason to warn the user their keys stopped working.
			 */
			if (keys.length === 0) {
				return {
					ok: false,
					message: `The ban was not applied and ${target.email} can still sign in. Try again.`
				};
			}

			const revoked =
				keys.length === 1
					? 'its API key was already revoked'
					: `its ${keys.length} API keys were already revoked`;

			return {
				ok: false,
				message:
					`The ban was not applied and ${target.email} can still sign in, but ${revoked}` +
					`${atGateway} and cannot be restored. Try again.`
			};
		}

		void getUserDetail(userId).refresh();

		return {
			ok: true,
			message: `${target.email} is banned. ${keys.length} API key${keys.length === 1 ? '' : 's'} revoked.`
		};
	}
);

export const unbanUser = form(
	z.object({ userId: userIdSchema }),
	async ({ userId }): Promise<ActionResult> => {
		requireAdminActor();

		const [target] = await db
			.select({ id: user.id, email: user.email, banned: user.banned })
			.from(user)
			.where(eq(user.id, userId))
			.limit(1);

		if (!target) error(404, 'No such account');
		if (!target.banned) return { ok: false, message: 'This account is not banned.' };

		try {
			await auth.api.unbanUser({
				body: { userId },
				headers: getRequestEvent().request.headers
			});
		} catch {
			return { ok: false, message: 'The ban was not lifted. The account still cannot sign in.' };
		}

		void getUserDetail(userId).refresh();

		/*
		 * A revoked LiteLLM key cannot be un-revoked — the secret was shown once and never
		 * stored — so the message says so rather than letting the admin assume otherwise.
		 */
		return {
			ok: true,
			message: `${target.email} can sign in again. The keys revoked by the ban stay revoked.`
		};
	}
);

export type AdjustmentResult =
	{ ok: true; amount: string; balance: string; label: string } | { ok: false; message: string };

const amountSchema = z
	.string()
	.trim()
	.regex(
		/^-?\d{1,14}(\.\d{1,6})?$/,
		'Write the amount as a number — 250, or -12.5 to take credits away. Up to six decimals.'
	)
	// Tested as text, not parsed: a credit that passes through a JS number is a credit that has
	// already lost precision. The only thing forbidden is zero.
	.refine((v) => !/^-?0+(\.0+)?$/.test(v), 'An adjustment of zero changes nothing.');

const adjustmentSchema = z.object({
	userId: userIdSchema,
	amount: amountSchema,
	label: z.enum(['gift', 'bonus', 'reconciliation', 'correction']),
	reason: z
		.string()
		.trim()
		.min(10, 'Say why, in a sentence. The user reads this in their own credit history.')
		.max(500, 'Keep the reason under 500 characters.')
});

export const addCreditAdjustment = form(
	adjustmentSchema,
	async (input): Promise<AdjustmentResult> => {
		const actor = requireAdminActor();

		const [target] = await db
			.select({ id: user.id, email: user.email })
			.from(user)
			.where(eq(user.id, input.userId))
			.limit(1);

		if (!target) error(404, 'No such account');

		const [billing] = await db
			.select({ balance: userBilling.balance })
			.from(userBilling)
			.where(eq(userBilling.userId, input.userId))
			.limit(1);

		/*
		 * Every account created since the `databaseHooks.user.create.after` hook has a billing
		 * row. This covers the ones that predate it, and it is what lets the floor check below
		 * mean one unambiguous thing: no row matched because the balance would go negative.
		 */
		if (!billing) {
			return {
				ok: false,
				message: 'This account has no billing record, so there is nothing to adjust.'
			};
		}

		const outcome = await db.transaction(async (tx) => {
			/*
			 * The floor is enforced in the same statement that moves the balance, so two admins
			 * adjusting at once cannot both pass a check and together go negative. Reading the
			 * balance into JS and writing it back loses one of the two writes outright.
			 */
			const [moved] = await tx
				.update(userBilling)
				.set({
					balance: sql`${userBilling.balance} + ${input.amount}::numeric`,
					updatedAt: new Date()
				})
				.where(
					and(
						eq(userBilling.userId, input.userId),
						sql`${userBilling.balance} + ${input.amount}::numeric >= 0`
					)
				)
				.returning({ balance: userBilling.balance });

			// No row matched, so nothing was written: the guard is what refused, and committing
			// an empty transaction is cheaper than unwinding one.
			if (!moved) return null;

			const [adjustment] = await tx
				.insert(creditAdjustments)
				.values({
					userId: input.userId,
					amount: input.amount,
					label: input.label,
					reason: input.reason,
					createdBy: actor.id
				})
				.returning({ id: creditAdjustments.id });

			/*
			 * In the same transaction as the movement, not after it. The bell is the only
			 * channel that exists — no email is sent — so an adjustment the user is never told
			 * about is one they discover by noticing their balance changed.
			 */
			await tx.insert(userNotifications).values({
				userId: input.userId,
				type: 'credit_adjustment',
				title: input.amount.startsWith('-') ? 'Credits removed' : 'Credits added',
				body: `${formatCreditDelta(input.amount)} credits, recorded as a ${ADJUSTMENT_WORDS[input.label]}. ${input.reason}`,
				relatedId: adjustment.id
			});

			return { balance: moved.balance };
		});

		// Refused rather than clamped, and it names the figure it refused against.
		if (!outcome) {
			return {
				ok: false,
				message: `This would take the balance below zero. ${target.email} has ${formatCredits(billing.balance)} credits.`
			};
		}

		void getUserDetail(input.userId).refresh();

		return { ok: true, amount: input.amount, balance: outcome.balance, label: input.label };
	}
);

export type UserExport = {
	exportedAt: string;
	exportedBy: string;
	notice: string;
	profile: {
		id: string;
		name: string;
		email: string;
		emailVerified: boolean;
		role: string | null;
		banned: boolean;
		banReason: string | null;
		banExpires: string | null;
		twoFactorEnabled: boolean;
		marketingOptIn: boolean;
		createdAt: string;
		updatedAt: string;
	};
	signInMethods: string[];
	billing: { balance: string; lastPurchaseCredits: string | null; updatedAt: string } | null;
	purchases: {
		id: string;
		dodoPaymentId: string;
		amountCents: number;
		creditsGranted: string;
		status: string;
		createdAt: string;
		completedAt: string | null;
	}[];
	adjustments: { id: string; amount: string; label: string; reason: string; createdAt: string }[];
	apiKeys: {
		id: string;
		name: string;
		keyPrefix: string;
		createdAt: string;
		lastUsedAt: string | null;
		revokedAt: string | null;
	}[];
	usage: {
		totalRequests: number;
		included: number;
		truncated: boolean;
		rows: {
			id: string;
			at: string;
			model: string;
			promptTokens: number | null;
			completionTokens: number | null;
			totalTokens: number | null;
			costCredits: string | null;
			latencyMs: number | null;
			status: string;
		}[];
	};
};

/*
 * Every sentence here is checked against what the deployment actually does. The previous version
 * told the data subject their prompts were archived for 90 days — §8.7 plans that, but R2 is not
 * provisioned and nothing writes an archive, so the file was answering a data request with a
 * claim about storage that does not exist.
 */
const EXPORT_NOTICE =
	'Personal data held by teggrouter for this account. Passwords, session tokens and API key ' +
	'secrets are not included — teggrouter does not store the API key itself, only the first ' +
	'characters of each one. Request contents (prompts and responses) are not stored at all, so ' +
	'none are in this file.';

const iso = (value: Date | null) => (value ? value.toISOString() : null);

/**
 * The §8.12 export, answered by hand because there is no self-service one.
 *
 * A command rather than a query: a query is keyed and can be prefetched, and compiling a full
 * personal-data file is something that should happen when a button is pressed and not before.
 * Everything is converted to JSON-safe primitives here — ISO strings for dates, strings for
 * credits — so the file is exactly what the browser stringifies.
 */
export const exportUserData = command(userIdSchema, async (userId): Promise<UserExport> => {
	const actor = requireAdminActor();

	const [row] = await db
		.select({
			id: user.id,
			name: user.name,
			email: user.email,
			emailVerified: user.emailVerified,
			role: user.role,
			banned: user.banned,
			banReason: user.banReason,
			banExpires: user.banExpires,
			twoFactorEnabled: user.twoFactorEnabled,
			marketingOptIn: user.marketingOptIn,
			createdAt: user.createdAt,
			updatedAt: user.updatedAt
		})
		.from(user)
		.where(eq(user.id, userId))
		.limit(1);

	if (!row) error(404, 'No such account');

	const [providers, [billing], purchases, adjustments, keys, [totals], usageRows] =
		await Promise.all([
			db.select({ providerId: account.providerId }).from(account).where(eq(account.userId, userId)),

			db
				.select({
					balance: userBilling.balance,
					lastPurchaseCredits: userBilling.lastPurchaseCredits,
					updatedAt: userBilling.updatedAt
				})
				.from(userBilling)
				.where(eq(userBilling.userId, userId))
				.limit(1),

			db
				.select({
					id: creditPurchases.id,
					dodoPaymentId: creditPurchases.dodoPaymentId,
					amountCents: creditPurchases.amountCents,
					creditsGranted: creditPurchases.creditsGranted,
					status: creditPurchases.status,
					createdAt: creditPurchases.createdAt,
					completedAt: creditPurchases.completedAt
				})
				.from(creditPurchases)
				.where(eq(creditPurchases.userId, userId))
				.orderBy(desc(creditPurchases.createdAt)),

			// `created_by` is left out on purpose: which staff member acted is teggrouter's
			// record of its own work, not personal data about the subject.
			db
				.select({
					id: creditAdjustments.id,
					amount: creditAdjustments.amount,
					label: creditAdjustments.label,
					reason: creditAdjustments.reason,
					createdAt: creditAdjustments.createdAt
				})
				.from(creditAdjustments)
				.where(eq(creditAdjustments.userId, userId))
				.orderBy(desc(creditAdjustments.createdAt)),

			db
				.select({
					id: litellmKeys.id,
					name: litellmKeys.name,
					keyPrefix: litellmKeys.keyPrefix,
					createdAt: litellmKeys.createdAt,
					lastUsedAt: litellmKeys.lastUsedAt,
					revokedAt: litellmKeys.revokedAt
				})
				.from(litellmKeys)
				.where(eq(litellmKeys.userId, userId))
				.orderBy(asc(litellmKeys.createdAt)),

			db.select({ n: count() }).from(usageEvents).where(eq(usageEvents.userId, userId)),

			// No 30-day window here — an export is the whole record, cut only where it says.
			db
				.select({
					id: usageEvents.id,
					at: usageEvents.createdAt,
					model: usageEvents.model,
					promptTokens: usageEvents.promptTokens,
					completionTokens: usageEvents.completionTokens,
					totalTokens: usageEvents.totalTokens,
					costCredits: usageEvents.costCredits,
					latencyMs: usageEvents.latencyMs,
					status: usageEvents.status
				})
				.from(usageEvents)
				.where(eq(usageEvents.userId, userId))
				.orderBy(desc(usageEvents.createdAt))
				.limit(USAGE_EXPORT_LIMIT)
		]);

	const totalRequests = totals?.n ?? 0;

	return {
		exportedAt: new Date().toISOString(),
		// Provenance, so a file forwarded on a ticket can be traced back to who built it.
		exportedBy: actor.email,
		notice: EXPORT_NOTICE,
		profile: {
			id: row.id,
			name: row.name,
			email: row.email,
			emailVerified: Boolean(row.emailVerified),
			role: row.role,
			banned: Boolean(row.banned),
			banReason: row.banReason,
			banExpires: iso(row.banExpires),
			twoFactorEnabled: Boolean(row.twoFactorEnabled),
			marketingOptIn: Boolean(row.marketingOptIn),
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString()
		},
		signInMethods: [...new Set(providers.map((p) => p.providerId))].sort(),
		billing: billing
			? {
					balance: billing.balance,
					lastPurchaseCredits: billing.lastPurchaseCredits,
					updatedAt: billing.updatedAt.toISOString()
				}
			: null,
		purchases: purchases.map((p) => ({
			...p,
			createdAt: p.createdAt.toISOString(),
			completedAt: iso(p.completedAt)
		})),
		adjustments: adjustments.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
		apiKeys: keys.map((k) => ({
			...k,
			createdAt: k.createdAt.toISOString(),
			lastUsedAt: iso(k.lastUsedAt),
			revokedAt: iso(k.revokedAt)
		})),
		usage: {
			totalRequests,
			included: usageRows.length,
			truncated: totalRequests > usageRows.length,
			rows: usageRows.map((r) => ({ ...r, id: String(r.id), at: r.at.toISOString() }))
		}
	};
});
