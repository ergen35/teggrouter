import type { LayoutServerLoad } from './$types';

/** The public shell only needs to know whether to offer "Sign in" or "Dashboard". */
export const load: LayoutServerLoad = async ({ locals }) => ({
	signedIn: Boolean(locals.user)
});
