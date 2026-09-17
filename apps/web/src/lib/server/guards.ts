import { error, redirect } from '@sveltejs/kit';
import type { auth } from './auth';

export type StaffRole = 'admin' | 'moderator';

type User = typeof auth.$Infer.Session.user;

/** better-auth stores multiple roles as one comma-separated string. */
export function rolesOf(user: Pick<User, 'role'>): string[] {
	return (user.role ?? '')
		.split(',')
		.map((r) => r.trim())
		.filter(Boolean);
}

export function staffRole(user: Pick<User, 'role'>): StaffRole | null {
	const roles = rolesOf(user);
	if (roles.includes('admin')) return 'admin';
	if (roles.includes('moderator')) return 'moderator';
	return null;
}

/**
 * Requires a signed-in, unbanned account.
 *
 * The ban check happens on every guarded request rather than at sign-in: a ban applied
 * while someone is browsing has to take effect on their next page, not on their next login.
 */
export function requireUser(user: User | undefined, pathname: string): User {
	if (!user) redirect(303, `/login?next=${encodeURIComponent(pathname)}`);
	if (user.banned) redirect(303, '/banned');
	return user;
}

/**
 * Requires a staff account. A non-staff visitor gets 404 rather than 403: confirming that
 * an admin area exists at this path tells an attacker where to point a password list.
 */
export function requireStaff(user: User | undefined, pathname: string): [User, StaffRole] {
	if (!user) redirect(303, `/admin/login?next=${encodeURIComponent(pathname)}`);
	if (user.banned) redirect(303, '/banned');

	const role = staffRole(user);
	if (!role) error(404, 'Not found');

	return [user, role];
}
