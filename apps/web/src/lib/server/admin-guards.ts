import { error } from '@sveltejs/kit';
import { getRequestEvent } from '$app/server';
import { staffRole, type StaffRole } from '#lib/server/guards';

export type StaffActor = { id: string; email: string; role: StaffRole };

/**
 * Remote functions run **outside** the route's `+layout.server.ts`, so the guard that keeps a
 * visitor out of `/admin` does nothing for the functions that page calls. Every admin remote
 * function re-establishes the caller here, and a missing call is a privilege escalation rather
 * than a missing convenience.
 *
 * 404 rather than 403 for a non-staff caller, matching `requireStaff`: confirming that an
 * endpoint exists tells an attacker where to point a password list.
 */
export function requireStaffActor(): StaffActor {
	const { locals } = getRequestEvent();
	const user = locals.user;

	if (!user || user.banned) error(404, 'Not found');

	const role = staffRole(user);
	if (!role) error(404, 'Not found');

	/*
	 * §6.2 makes TOTP mandatory for both staff roles, and until now exactly one place enforced it:
	 * `(admin)/admin/(dash)/+layout.server.ts`. That is a page layout, and remote functions do not
	 * go through page layouts — so a staff session that had never enrolled was redirected to the
	 * enrolment screen while every admin endpoint behind it stayed reachable by direct POST. The
	 * guard has to sit where every staff path actually funnels, which is here.
	 *
	 * Enrolment itself is unaffected: `/admin/settings/security` calls better-auth's own endpoints
	 * through `authClient`, not a single remote function, so there is no ordering problem to solve.
	 */
	if (!user.twoFactorEnabled) error(404, 'Not found');

	return { id: user.id, email: user.email, role };
}

/**
 * Admin only: users, payments, stats, announcements, model editing, credit adjustments.
 *
 * A moderator reaching one of these is not a mistake to be forgiven — §6.2 gives them the
 * support queue and a read-only catalogue, and nothing else — so it fails rather than
 * degrading to a narrower result.
 */
export function requireAdminActor(): StaffActor {
	const actor = requireStaffActor();
	if (actor.role !== 'admin') error(403, 'Admins only');
	return actor;
}

/**
 * Whether a moderator may see this user's profile, balance and usage.
 *
 * §6.2 allows it **only for the user of the ticket currently open** — a rule access control
 * cannot express, because it has no notion of "the row in front of you". So it is a runtime
 * check: the caller names the ticket, and the answer depends on that ticket's author.
 */
export function mayReadUser(actor: StaffActor, ticketOwnerId: string | null, userId: string) {
	if (actor.role === 'admin') return true;
	return ticketOwnerId !== null && ticketOwnerId === userId;
}
