import { mailDriverName } from '#lib/server/auth';
import type { PageServerLoad } from './$types';

/**
 * The session is read here, not from `authClient.useSession()`: this page is where a link in an
 * email lands, and a client-only session would render "sign in first" during SSR and then swap
 * to the signed-in branch. `hooks.server.ts` resolves the session against Postgres on every
 * request and no cookie cache is configured, so `emailVerified` is already true here on the
 * redirect back from /api/auth/verify-email.
 *
 * No guard, but nothing on the page will mail an address other than the session's own.
 */
export const load: PageServerLoad = async ({ locals, url }) => ({
	signedIn: Boolean(locals.user),
	email: locals.user?.email ?? null,
	verified: Boolean(locals.user?.emailVerified),
	// TOKEN_EXPIRED | INVALID_TOKEN | USER_NOT_FOUND | INVALID_USER, appended by better-auth.
	linkError: url.searchParams.get('error'),
	// Set by our own callbackURL, so a confirmation that lands in a browser with no session is
	// still distinguishable from someone who simply opened this page.
	returned: url.searchParams.has('checked'),
	mailDriver: mailDriverName
});
