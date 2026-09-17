import { createAccessControl } from 'better-auth/plugins/access';
import { defaultStatements } from 'better-auth/plugins/admin/access';

/**
 * Resources the staff roles act on, on top of the `user`/`session` resources the admin
 * plugin ships with. `as const` is required for the permission types to infer.
 *
 * What this file does and does not decide is worth being clear about, because the two look
 * alike. These roles govern **better-auth's own endpoints** — everything under
 * `/api/auth/admin/*`, which the catch-all route serves directly. They are not what guards
 * this app's pages or remote functions: that is `staffRole()` in `lib/server/guards.ts` and
 * `requireStaffActor`/`requireAdminActor`/`mayReadUser` in `lib/server/admin-guards.ts`.
 * Adding a statement here grants an HTTP endpoint; it does not protect a page.
 */
export const statement = {
	...defaultStatements,
	support: ['list', 'read', 'reply', 'assign', 'escalate'],
	model: ['list', 'read', 'update', 'toggle'],
	credit: ['adjust'],
	payment: ['list'],
	stats: ['read'],
	announcement: ['send']
} as const;

export const ac = createAccessControl(statement);

/** Standard account. No control over anything but itself. */
export const user = ac.newRole({});

/**
 * Support staff. Answers tickets and reads the catalogue.
 *
 * Deliberately without `user: ['ban']` — a moderator escalates to an admin instead of
 * banning (§6.2). `user: ['get']` covers reading the profile of the ticket's author;
 * restricting that to the ticket at hand is a runtime check, since access control has no
 * notion of "the row currently open".
 */
export const moderator = ac.newRole({
	support: ['list', 'read', 'reply', 'escalate'],
	model: ['list', 'read'],
	user: ['get']
});

/**
 * Superset of `moderator` — but **not** a superset of the admin plugin's own statements.
 *
 * Spreading `adminAc.statements` here was a hole, and a measured one rather than a theoretical
 * one: with it, `POST /api/auth/admin/impersonate-user` returned 200 and a session as the
 * chosen account, and `POST /api/auth/admin/remove-user` returned `{"success": true}` and
 * deleted it. Those endpoints are served by `api/auth/[...all]`, so nothing in this app is
 * consulted on the way through — in particular `deleteUser.beforeDelete`, which is the only
 * thing that revokes the account's LiteLLM keys. A deletion by that route leaves keys alive at
 * the gateway for an account that no longer exists.
 *
 * Neither impersonation nor hard deletion is a capability this product offers, so neither is
 * granted. Two plugin statements are, and each has a screen behind it. `user: ['ban']` is used
 * by `auth.api.banUser`/`unbanUser` in `admin-users.remote.ts`. `user: ['set-password']` was
 * added for the §6.2 staff password reset at `/admin/staff`: `/admin/login` offers nothing but
 * an email address and a password, and no reset mail exists, so a staff member who loses their
 * password has no way back in that does not go through another admin.
 *
 * What that statement opens is `POST /api/auth/admin/set-user-password`, for every admin.
 * `api/auth/[...all]` serves it verbatim, so the two rules `admin-staff.remote.ts` enforces —
 * the target must be staff, and it must not be the caller — do not hold on that path from
 * there. They are enforced in the `hooks.before` of `lib/server/auth.ts`, beside the one that
 * refuses `/admin/ban-user` for a staff target. Without them this statement would be a
 * one-request path from any admin session to any customer's password, and signing in as that
 * customer afterwards is impersonation — the capability the paragraph above says is
 * deliberately not granted. Changing what that middleware refuses changes what this line
 * grants; the two are one decision written in two files.
 */
export const admin = ac.newRole({
	user: ['ban', 'set-password'],
	support: ['list', 'read', 'reply', 'assign', 'escalate'],
	model: ['list', 'read', 'update', 'toggle'],
	credit: ['adjust'],
	payment: ['list'],
	stats: ['read'],
	announcement: ['send']
});

export const roles = { user, moderator, admin };
