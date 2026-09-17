import { requireUser, staffRole } from '#lib/server/guards';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals.user, url.pathname);

	return {
		email: user.email,
		// Surfaces the admin entry in the account menu without a second round trip.
		staff: staffRole(user) !== null
	};
};
