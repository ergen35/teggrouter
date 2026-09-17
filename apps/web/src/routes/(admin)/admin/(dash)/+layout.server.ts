import { redirect } from '@sveltejs/kit';
import { requireStaff } from '#lib/server/guards';
import type { LayoutServerLoad } from './$types';

/** The one page a staff account may reach before enrolling in TOTP. */
const ENROLMENT_PATH = '/admin/settings/security';

export const load: LayoutServerLoad = async ({ locals, url }) => {
	const [user, role] = requireStaff(locals.user, url.pathname);

	/*
	 * §6.2 makes TOTP mandatory for both staff roles, but the plugin only provides enrolment —
	 * nothing forces it. This guard is what makes "mandatory" true, and it has to let the
	 * enrolment page itself through or there is no way to satisfy it.
	 */
	if (!user.twoFactorEnabled && url.pathname !== ENROLMENT_PATH) {
		redirect(303, ENROLMENT_PATH);
	}

	return { email: user.email, role, twoFactorEnabled: Boolean(user.twoFactorEnabled) };
};
