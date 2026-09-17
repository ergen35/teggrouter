import { requireUser } from '#lib/server/guards';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals.user, url.pathname);

	return {
		name: user.name,
		email: user.email,
		marketingOptIn: user.marketingOptIn ?? false,
		/*
		 * §8.6 sends low-balance alerts and purchase receipts to this address. An unconfirmed one
		 * means those go somewhere nobody checked, and until now the app never mentioned it —
		 * the verification flow existed with no way in from a signed-in account.
		 */
		emailVerified: Boolean(user.emailVerified),
		createdAt: user.createdAt
	};
};
