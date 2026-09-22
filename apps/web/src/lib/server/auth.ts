import {
	ADMIN_TOTP_ISSUER,
	ORIGIN,
	BETTER_AUTH_SECRET,
	GOOGLE_CLIENT_ID,
	GOOGLE_CLIENT_SECRET,
	LITELLM_ADMIN_API_KEY,
	LITELLM_ADMIN_BASE_URL,
	EMAIL_FROM,
	LOCAL_MAIL_DIR,
	LOCAL_STORAGE_DIR,
	R2_ACCOUNT_ID,
	RESEND_API_KEY
} from '$app/env/private';
import { betterAuth } from 'better-auth/minimal';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { admin as adminPlugin, twoFactor } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { getRequestEvent } from '$app/server';
import {
	and,
	eq,
	isNull,
	litellmKeys,
	schema,
	supportAttachments,
	supportMessages,
	supportTickets,
	user as userTable,
	userBilling
} from '@teggrouter/db';
import { db } from '#lib/server/db';
import { emailDriver } from '@teggrouter/shared/email';
import { staffRole } from '#lib/server/guards';
import { keyDriver } from '#lib/server/litellm';
import { defaultMailDir, defaultStorageDir } from '#lib/server/paths';
import { storageDriver } from '#lib/server/storage';
import { ac, roles } from '#lib/permissions';

/**
 * Google is the second sign-in method for end users (§6.1); email and password is the first,
 * and works without any external credentials. The provider is registered only when both
 * values are present, and the sign-in page reads this flag — an absent provider is visible
 * rather than a button that fails when pressed.
 */
export const googleEnabled = Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);

/**
 * One driver for every mail better-auth sends. Without RESEND_API_KEY and EMAIL_FROM it writes
 * the message to a file and logs the path, which is the only reason these two flows can exist
 * at all before Resend is provisioned — §6.1 recorded both as gaps for exactly that reason.
 */
const mail = emailDriver(RESEND_API_KEY, EMAIL_FROM, LOCAL_MAIL_DIR ?? defaultMailDir);

/** Read by every page that promises mail — sign-up and the three recovery screens — each of
 *  which says out loud when nothing is actually sent. */
export const mailDriverName = mail.name;

/**
 * A send that fails must not change the answer the caller gets, and must not be logged with
 * whatever the transport chose to put in the error.
 *
 * `sendResetPassword` is only ever reached for an address that HAS an account, so a throw that
 * escaped would answer "ok" for an unknown address and an error for a known one — the
 * enumeration oracle the whole flow exists to avoid. `advanced.backgroundTasks` below detaches
 * these sends, which closes that channel and the timing one with it; this stays as the inner
 * guard so the flow is not safe only because that option happens to be set, and so the log line
 * is ours rather than better-auth's generic background-task one. Sign-up gets the same guard for
 * a different reason: an account must not fail to be created because a mailbox is unreachable.
 *
 * Only the reason is logged. Never the address, and never the URL — it carries the token.
 */
async function sendQuietly(to: string, subject: string, text: string): Promise<void> {
	try {
		await mail.send({ to, subject, text });
	} catch (thrown) {
		console.error(
			`[auth] "${subject}" could not be sent via ${mail.name}:`,
			thrown instanceof Error ? thrown.message : thrown
		);
	}
}

/**
 * The signed-in account's id, for the `before` hook below.
 *
 * A function with an explicit return type rather than the expression inline, and the reason is
 * the type system, not tidiness: `App.Locals` in `app.d.ts` is inferred from `typeof auth`, so
 * reading `locals` inside the object literal `auth` is inferred from would make the inference
 * circular. Annotated here, nothing in that literal depends on `App.Locals`.
 *
 * `hooks.server.ts` fills `locals` from `getSession` before any route runs, so this is the same
 * session better-auth authorises the request against. It throws outside a request context, which
 * is the right direction to fail in for a check that exists to refuse things.
 */
function callerId(): string | undefined {
	return getRequestEvent().locals.user?.id;
}

function callerEmail(): string | undefined {
	return getRequestEvent().locals.user?.email;
}

export const auth = betterAuth({
	baseURL: ORIGIN,
	secret: BETTER_AUTH_SECRET,
	// `schema` carries the relations, which the adapter needs in order to join.
	database: drizzleAdapter(db, { provider: 'pg', schema }),
	socialProviders: googleEnabled
		? { google: { clientId: GOOGLE_CLIENT_ID!, clientSecret: GOOGLE_CLIENT_SECRET! } }
		: undefined,
	emailAndPassword: {
		enabled: true,
		/*
		 * Spelled out although it is better-auth's default, for the same reason as
		 * `advanced.ipAddress` below: /forgot-password and /reset-password both tell the user
		 * in words that the link lasts an hour. Changing this number changes that sentence.
		 */
		resetPasswordTokenExpiresIn: 60 * 60,
		/*
		 * Someone using this flow has usually lost control of the old password. Leaving the
		 * other sessions signed in leaves whoever has them signed in. Staff lose nothing by
		 * it: the TOTP challenge is on the sign-in path, so a reset does not walk past 2FA.
		 */
		revokeSessionsOnPasswordReset: true,
		sendResetPassword: async ({ user, url }) => {
			await sendQuietly(
				user.email,
				'Reset your teggrouter password',
				'Someone asked to reset the password for the teggrouter account on this address.\n\n' +
					`${url}\n\n` +
					'The link works once and stops working an hour after it was requested.\n\n' +
					'If this was not you, nothing has changed and you can ignore this message.'
			);
		}
	},
	emailVerification: {
		sendOnSignUp: true,
		// Same hour as the reset token, and /verify-email says so in words.
		expiresIn: 60 * 60,
		/*
		 * `emailAndPassword.requireEmailVerification` is deliberately NOT set.
		 *
		 * It blocks sign-in until the address is confirmed, over a mail path that on this
		 * deployment writes to a file on the server — nobody receives the link, and an account
		 * that has already been paid into becomes unreachable with no refund to fall back on
		 * (§1). That trades a soft problem for a total one. It has a second effect too:
		 * better-auth then answers a sign-up on an existing address with success instead of
		 * USER_ALREADY_EXISTS, which silently changes what /signup can tell someone.
		 *
		 * It goes on once RESEND_API_KEY and EMAIL_FROM are set in the deployment and mail has
		 * been seen to arrive. Nothing else has to change when it does.
		 */
		sendVerificationEmail: async ({ user, url }) => {
			await sendQuietly(
				user.email,
				'Confirm your teggrouter address',
				'Confirm this address so teggrouter can send you a warning when your credits are ' +
					'nearly spent, and a receipt after a purchase.\n\n' +
					`${url}\n\n` +
					'The link stops working an hour after it was sent.\n\n' +
					'If you did not create a teggrouter account, ignore this message. The address ' +
					'will not be used.'
			);
		}
	},
	user: {
		/**
		 * Self-service deletion (§7.2). The account's own keys are revoked at the gateway
		 * first, and a failure there aborts the deletion: once the rows are gone we no longer
		 * know which keys to revoke, so a key that outlives its owner would keep working
		 * against an account nobody can reach.
		 *
		 * Remaining credits are forfeited, not refunded. That is stated in the dialog that
		 * starts this, not discovered afterwards.
		 */
		deleteUser: {
			enabled: true,
			beforeDelete: async (account) => {
				const driver = keyDriver(LITELLM_ADMIN_BASE_URL, LITELLM_ADMIN_API_KEY);

				const keys = await db
					.select({ litellmKeyId: litellmKeys.litellmKeyId })
					.from(litellmKeys)
					.where(and(eq(litellmKeys.userId, account.id), isNull(litellmKeys.revokedAt)));

				for (const key of keys) {
					await driver.revokeKey(key.litellmKeyId);
				}

				/*
				 * The rows cascade, the objects do not.
				 *
				 * `support_attachments` goes with the ticket, which goes with the account — but the
				 * file itself lives in the storage driver, which no foreign key reaches. Without
				 * this, deleting an account leaves its screenshots on disk (or in the bucket) under
				 * keys nothing points at any more: undeletable in practice, because the only index
				 * of them was the rows that just went away.
				 *
				 * That matters twice over. `DeleteAccountDialog` promises the support history is
				 * deleted, and §8.12 makes this the GDPR erasure path.
				 *
				 * Failures are swallowed per object on purpose: one unreachable key must not abort
				 * the deletion the person asked for and leave the account half-removed.
				 */
				const storage = storageDriver(R2_ACCOUNT_ID, LOCAL_STORAGE_DIR ?? defaultStorageDir);

				const attachments = await db
					.select({ key: supportAttachments.r2Key })
					.from(supportAttachments)
					.innerJoin(supportMessages, eq(supportMessages.id, supportAttachments.messageId))
					.innerJoin(supportTickets, eq(supportTickets.id, supportMessages.ticketId))
					.where(eq(supportTickets.userId, account.id));

				for (const attachment of attachments) {
					await storage.remove(attachment.key).catch((thrown) => {
						console.error(
							`[delete-account] could not remove ${attachment.key}:`,
							thrown instanceof Error ? thrown.message : thrown
						);
					});
				}
			}
		},
		additionalFields: {
			// The only user-owned extra field: the user sets their own marketing consent.
			// The balance lives in `user_billing` — `additionalFields` cannot express a
			// numeric column, and a field left writable here is writable over the API.
			marketingOptIn: {
				type: 'boolean',
				required: false,
				defaultValue: false
			}
		}
	},
	databaseHooks: {
		user: {
			create: {
				/**
				 * Every account gets its billing row at creation, so nothing downstream has to
				 * decide what a missing row means. A balance that is absent and a balance that is
				 * zero are the same thing to a user and should not be two cases in the code.
				 */
				after: async (user) => {
					await db.insert(userBilling).values({ userId: user.id }).onConflictDoNothing();
				}
			}
		}
	},
	/**
	 * Written down because two pages quote these numbers to the person reading them.
	 *
	 * `/forgot-password` says "three requests a minute from one connection is the limit" and the
	 * sign-in form says to wait about a minute. Before this block those sentences described a
	 * library default nobody here had chosen, which could move under a dependency bump — a number
	 * in the interface has to be a number in the configuration.
	 *
	 * `enabled` is left at its default, which is production only. Storage is in memory, so the
	 * counters reset on restart and are per process: the day this runs behind more than one
	 * instance that becomes a real weakening, and the option to change is `storage: 'database'`.
	 */
	rateLimit: {
		window: 60,
		max: 100,
		customRules: {
			// Room for a mistyped password twice over, far short of working through a list.
			'/sign-in/email': { window: 60, max: 10 },
			'/sign-up/email': { window: 60, max: 5 },
			// These two send mail to an address the caller names, so a loose limit is paid for by
			// whoever owns the address rather than by the caller.
			'/request-password-reset': { window: 60, max: 3 },
			'/send-verification-email': { window: 60, max: 3 }
		}
	},
	hooks: {
		/**
		 * Two invariants that the screens offering them also state. They live here because a rule
		 * written in a remote function is a rule the endpoint never sees: `/admin/ban-user` and
		 * `/admin/set-user-password` are served verbatim by `api/auth/[...all]`, and both are
		 * granted to every admin in `lib/permissions.ts`. A granted statement is a reachable
		 * endpoint.
		 *
		 * **Ban.** An admin who banned themselves — by hand, or through anything that reached that
		 * endpoint — would lock themselves out of the only screen that can unban, and if they were
		 * the last admin the platform would need a database edit to recover. One check covers both
		 * invariants there: banning yourself is banning a staff account, because only staff reach
		 * this endpoint at all, so refusing every staff target refuses the self-ban too without
		 * resolving the caller's session.
		 *
		 * **Set password.** Here the check inverts and the caller does have to be resolved. A staff
		 * target is the whole point of `/admin/staff` (§6.2), so what has to be refused is a target
		 * who is *not* staff: without that, the statement is a one-request path from any admin
		 * session to any customer's password, and from there to their balance, keys and support
		 * history signed in as them. That is impersonation, and §8.11 records `impersonate-user`
		 * being taken off the admin role for precisely that — leaving this open re-opens it by
		 * another door. The second refusal is the caller's own id: this form asks for no current
		 * password, so it is not a way to change your own.
		 *
		 * The caller comes from `callerId()` above; nothing in `scripts/` reaches either path.
		 */
		before: createAuthMiddleware(async (ctx) => {
			/*
			 * **Resend a confirmation.** `/send-verification-email` takes an address in the body and
			 * needs no session, so without this anyone could make the app mail any address it knows.
			 * Measured before changing anything: it is *not* an enumeration oracle — an unknown
			 * address and a real one both answer `200 {"status":true}` and only the real one
			 * produces a message — so the leak the response could have been is already closed. What
			 * is open is the sending itself: a stranger's inbox filled with "confirm your address",
			 * and, once RESEND_API_KEY is real, our own sending reputation spent doing it.
			 *
			 * The only legitimate caller is someone asking for their own, so that is all that is
			 * allowed. Sign-up mail does not come through here — `sendOnSignUp` sends it directly.
			 */
			if (ctx.path === '/send-verification-email') {
				const requested = (ctx.body as { email?: unknown } | undefined)?.email;
				const caller = callerEmail();

				if (
					typeof requested !== 'string' ||
					!caller ||
					requested.toLowerCase() !== caller.toLowerCase()
				) {
					throw new APIError('FORBIDDEN', {
						message: 'A confirmation link is only sent to the address of the account asking for it.'
					});
				}
				return;
			}

			const banning = ctx.path === '/admin/ban-user';
			const settingPassword = ctx.path === '/admin/set-user-password';
			if (!banning && !settingPassword) return;

			const userId = (ctx.body as { userId?: unknown } | undefined)?.userId;
			// Anything else is refused by the endpoint's own validation; there is no target yet.
			if (typeof userId !== 'string') return;

			const [target] = await db
				.select({ role: userTable.role })
				.from(userTable)
				.where(eq(userTable.id, userId))
				.limit(1);

			const targetRole = target ? staffRole(target) : null;

			if (banning) {
				if (targetRole !== null) {
					throw new APIError('FORBIDDEN', {
						message: 'Staff accounts cannot be banned. Change the role first.'
					});
				}
				return;
			}

			// An id that matches nothing is refused with the same sentence as a customer's:
			// answering "no such account" here would make this endpoint a way to test ids.
			if (targetRole === null) {
				throw new APIError('FORBIDDEN', {
					message: 'Passwords are only set this way for admin and moderator accounts.'
				});
			}

			if (callerId() === userId) {
				throw new APIError('FORBIDDEN', {
					message:
						'Your own password is changed under Security, which asks for the one you have now.'
				});
			}

			/*
			 * An admin may reset a moderator's password, not another admin's.
			 *
			 * Setting someone's password and then signing in as them is impersonation with their
			 * name on every action that follows — the same capability §8.11 records being taken off
			 * this role, reached by a different door. Between peers there is no recovery argument
			 * for it either: `/forgot-password` works for staff accounts like any other, so an admin
			 * who forgets their password already has a way back that does not go through a colleague.
			 *
			 * A moderator reset stays, because §6.2 asks for it and the asymmetry is the point —
			 * the account being reset cannot reach payments, stats or anyone's balance.
			 */
			if (targetRole === 'admin') {
				throw new APIError('FORBIDDEN', {
					message:
						'An admin password is not reset from here. Use the reset link on the sign-in page.'
				});
			}
		})
	},
	advanced: {
		// Collapses /get-session into a single query. If a relation is ever missing the
		// adapter logs an error and falls back to separate queries rather than failing.
		database: { joins: true },
		/**
		 * Spelled out although it is the default, because the value only means anything
		 * together with the route that sets the header: `api/auth/[...all]/+server.ts`
		 * overwrites `x-forwarded-for` with SvelteKit's `getClientAddress()`. Without that
		 * pair, rate limiting has no address to key on and every visitor shares one bucket.
		 */
		ipAddress: { ipAddressHeaders: ['x-forwarded-for'] },
		/**
		 * Both branches of `/request-password-reset` have to cost the same.
		 *
		 * With no handler here, better-auth's `runInBackgroundOrAwait` simply awaits what it is
		 * given, and `sendResetPassword` is reached only for an address that HAS an account: that
		 * branch pays for a round trip to Resend, the unknown-address branch pays for one dummy
		 * verification lookup. One request then separates the two by how long it took, which is
		 * exactly what /forgot-password tells the visitor on screen we do not reveal. Handing the
		 * promise back unawaited makes the answer arrive at the same moment either way.
		 *
		 * `runInBackgroundOrAwait` attaches its own `.catch` before calling this, so nothing is
		 * left unhandled, and adapter-node keeps running long enough for the send to settle.
		 */
		backgroundTasks: {
			handler: (promise: Promise<unknown>) => {
				void promise;
			}
		}
	},
	plugins: [
		adminPlugin({ ac, roles, defaultRole: 'user', adminRoles: ['admin'] }),
		// Mandatory for both staff roles (§6.2). Enforcing enrolment is a guard in
		// (admin)/+layout.server.ts, not something the plugin does on its own.
		twoFactor({ issuer: ADMIN_TOTP_ISSUER }),
		sveltekitCookies(getRequestEvent) // make sure this is the last plugin in the array
	]
});
