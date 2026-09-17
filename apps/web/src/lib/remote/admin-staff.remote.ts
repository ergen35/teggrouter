import { error } from '@sveltejs/kit';
import { command, getRequestEvent, query } from '$app/server';
import { z } from 'zod';
import {
	account,
	and,
	asc,
	count,
	eq,
	isNotNull,
	like,
	or,
	session,
	sql,
	user
} from '@teggrouter/db';
import { auth } from '#lib/server/auth';
import { db } from '#lib/server/db';
import { requireAdminActor } from '#lib/server/admin-guards';
import { staffRole, type StaffRole } from '#lib/server/guards';

/*
 * Nothing below is exported except the two remote functions and their types. A `.remote.ts`
 * module may export remote functions and nothing else, and Kit only says so when the
 * production build analyses the module — `bun run dev` serves an exported `const` happily and
 * then the build fails with "all exports from this file must be remote functions". Types are
 * erased, so `export type` is fine. The two password lengths below therefore reach the dialog
 * inside `listStaff().policy` rather than as an import, which also stops the sentence on the
 * screen and the schema in this file from drifting apart.
 */

/**
 * Stricter than better-auth's own floor, which `MIN_PASSWORD_LENGTH` puts at 8. This password
 * opens an account that reads every balance on the platform — the same reason
 * `scripts/create-admin.ts` refuses anything under 12 for the first admin. The ceiling keeps
 * the form inside better-auth's `maxPasswordLength`, left at its default.
 */
const MIN_STAFF_PASSWORD = 12;
const MAX_STAFF_PASSWORD = 128;

/** better-auth mints the `user` id, so it is text rather than a uuid — length is all we check. */
const userIdSchema = z.string().trim().min(1).max(64);

/**
 * `staffRole` reads better-auth's inferred user, whose `role` is optional; the same column
 * selected straight from Postgres types as `string | null`. Reconciled once here, the same way
 * `admin-users.remote.ts` does it — `guards.ts` is shared and stays as it is.
 */
function staffRoleOf(role: string | null): StaffRole | null {
	return staffRole({ role } as Parameters<typeof staffRole>[0]);
}

export type StaffMember = {
	id: string;
	name: string;
	email: string;
	role: StaffRole;
	/** The same column `(dash)/+layout.server.ts` redirects on, so this and that never disagree. */
	totpEnrolled: boolean;
	/** Whether a password credential exists at all. Decides what the dialog says, not whether
	 *  the control is offered. */
	hasPassword: boolean;
	joinedAt: Date;
	/** The row belonging to the admin reading the page. */
	isSelf: boolean;
	/** Whether the reset control may be rendered, and the sentence to show in its place. */
	reset: { allowed: boolean; blockedReason: string | null };
};

export type StaffList = {
	members: StaffMember[];
	/** The rule the server enforces, sent so the dialog cannot state a different one. */
	policy: { minLength: number; maxLength: number };
};

/** Both outcomes carry a sentence, because both are read in the same place by the same person. */
export type StaffPasswordResult = { ok: true; message: string } | { ok: false; message: string };

export const listStaff = query(async (): Promise<StaffList> => {
	const actor = requireAdminActor();

	const rows = await db
		.select({
			id: user.id,
			name: user.name,
			email: user.email,
			role: user.role,
			twoFactorEnabled: user.twoFactorEnabled,
			createdAt: user.createdAt,
			// `account.password` is named in a predicate and never in a projection: what comes
			// back is a boolean. A scalar subquery rather than a join, because a join turns one
			// staff member into one row per linked provider.
			hasPassword: sql<boolean>`exists (
				select 1 from ${account}
				where ${account.userId} = ${user.id}
				  and ${account.providerId} = 'credential'
				  and ${account.password} is not null
			)`
		})
		.from(user)
		// A prefilter, not the rule. `role` is one comma-separated string, so no equality test
		// can express "holds the admin role", and `defaultRole: 'user'` means every ordinary
		// account has a role too — `is not null` would return the whole table. This narrows the
		// scan; `staffRole()` below is what decides, so staff keeps one definition rather than two.
		.where(or(like(user.role, '%admin%'), like(user.role, '%moderator%')))
		// `created_at` is not unique; the id breaks the tie so the order is stable between reads.
		.orderBy(asc(user.createdAt), asc(user.id));

	const RANK: Record<StaffRole, number> = { admin: 0, moderator: 1 };

	const members: StaffMember[] = rows.flatMap((row) => {
		const role = staffRoleOf(row.role);
		// The prefilter over-matches by construction — a role named `superadmin` would pass it.
		if (!role) return [];

		const isSelf = row.id === actor.id;

		return [
			{
				id: row.id,
				name: row.name,
				email: row.email,
				role,
				totpEnrolled: Boolean(row.twoFactorEnabled),
				hasPassword: Boolean(row.hasPassword),
				joinedAt: row.createdAt,
				isSelf,
				/*
				 * Decided here so the page never renders a control that can only fail. Checked
				 * again inside `setStaffPassword`: a remote function is a public endpoint, and a
				 * missing button is not a check.
				 */
				reset: isSelf
					? {
							allowed: false,
							blockedReason:
								'This is your own account. Your password is changed under Security, ' +
								'which asks for the one you have now first.'
						}
					: { allowed: true, blockedReason: null }
			}
		];
	});

	// Admins first, then moderators; `Array.prototype.sort` is stable, so the joined-date order
	// the query established survives inside each group.
	members.sort((a, b) => RANK[a.role] - RANK[b.role]);

	return { members, policy: { minLength: MIN_STAFF_PASSWORD, maxLength: MAX_STAFF_PASSWORD } };
});

export const setStaffPassword = command(
	z.object({
		userId: userIdSchema,
		newPassword: z.string().min(MIN_STAFF_PASSWORD).max(MAX_STAFF_PASSWORD)
	}),
	async (input): Promise<StaffPasswordResult> => {
		/*
		 * A command with a client-held field rather than a `form()`, which is what every other
		 * mutation in this folder uses. A remote form field re-renders the value that was
		 * submitted so nobody retypes after a failed validation — correct for a credit amount,
		 * wrong for a plaintext password, which would then be written into the DOM as an
		 * attribute and kept in the form state after the dialog closes. Here the plaintext
		 * exists in one `$state` in `ResetStaffPasswordDialog`, which clears it the moment the
		 * dialog is not open, and in this argument. The length rule is in the schema as well as
		 * in the dialog, because this endpoint is reachable by direct POST; the dialog reads the
		 * same two numbers off `listStaff`, so the two cannot drift.
		 */
		const actor = requireAdminActor();

		/*
		 * Not only a hidden button. This endpoint is a direct POST away, and the rule the screen
		 * states — you do not reset your own password here, because nothing on this form asks
		 * for the one you have now — has to be refused where the write happens.
		 */
		if (input.userId === actor.id) {
			return {
				ok: false,
				message:
					'You cannot set your own password here. Security asks for your current password ' +
					'first, which is the point of it.'
			};
		}

		const [target] = await db
			.select({ id: user.id, email: user.email, role: user.role })
			.from(user)
			.where(eq(user.id, input.userId))
			.limit(1);

		if (!target) error(404, 'No such account');

		/*
		 * This screen resets *staff* passwords. Without this line the same endpoint sets any
		 * customer's password — a larger capability than the screen offers, and not one §6.2
		 * grants.
		 */
		if (staffRoleOf(target.role) === null) {
			return {
				ok: false,
				message: 'That account is not staff. Passwords are only set here for admins and moderators.'
			};
		}

		try {
			// The caller's own headers: the admin plugin authorises against their session, not
			// against this process. `user: ['set-password']` on the admin role is what lets it
			// through — see `lib/permissions.ts`.
			await auth.api.setUserPassword({
				body: { userId: target.id, newPassword: input.newPassword },
				headers: getRequestEvent().request.headers
			});
		} catch {
			// The thrown error can carry the request body, and the request body is a password.
			// Only the fact of the failure leaves this block.
			return {
				ok: false,
				message: `The password was not changed. ${target.email} still signs in with the one they had.`
			};
		}

		/*
		 * Whether `setUserPassword` creates a credential for an account that has none is not
		 * something this code should assume, and the answer decides whether the screen just told
		 * an admin to hand over a password that opens nothing. So it is asked rather than
		 * assumed. For an account that already had one this is always true and costs one index
		 * lookup.
		 */
		const [credential] = await db
			.select({ n: count() })
			.from(account)
			.where(
				and(
					eq(account.userId, target.id),
					eq(account.providerId, 'credential'),
					isNotNull(account.password)
				)
			);

		if ((credential?.n ?? 0) === 0) {
			return {
				ok: false,
				message:
					`The request was accepted, but ${target.email} still has no password on file. ` +
					'Nothing you can hand over changed, and that account still has no way in at /admin/login.'
			};
		}

		/*
		 * `setUserPassword` changes the credential and nothing else: a device already signed in
		 * stays signed in. The dialog promises those sessions end, so this is what makes that
		 * sentence true. The rows are deleted directly rather than through
		 * `auth.api.revokeUserSessions`, which would need `session: ['revoke']` — a second
		 * statement on `/api/auth/admin/*` that nothing else in this app wants. Sessions are
		 * stored in this database and nowhere else (no secondary storage, no cookie cache), so
		 * the row is the session.
		 *
		 * After the password rather than before: a failure here leaves the new password working
		 * and the old sessions alive, which the message below says outright instead of implying.
		 */
		// Left undeclared rather than seeded with 0: every path that reaches the message below
		// went through the delete, so a starting value would only be a number nobody counted.
		let signedOut: number;
		try {
			const removed = await db
				.delete(session)
				.where(eq(session.userId, target.id))
				.returning({ id: session.id });
			signedOut = removed.length;
		} catch {
			// The password is written and the credential confirmed, so `hasPassword` has already
			// flipped on this row. Refreshed here too, or the list keeps offering "Set a password"
			// and the dialog keeps saying that account has no way in — about an account that now
			// has one, on the screen this message sends them back to.
			void listStaff().refresh();

			return {
				ok: false,
				message:
					`The password was changed, but ${target.email}'s existing sessions could not be ` +
					'ended — a device they are already signed in on stays signed in. Setting the ' +
					'password again retries both.'
			};
		}

		// `hasPassword` is the one column on that list this can change.
		void listStaff().refresh();

		return {
			ok: true,
			message:
				signedOut === 0
					? `${target.email} can sign in with the new password. There were no open sessions to end.`
					: `${target.email} can sign in with the new password. ` +
						`${signedOut} session${signedOut === 1 ? '' : 's'} ended.`
		};
	}
);
