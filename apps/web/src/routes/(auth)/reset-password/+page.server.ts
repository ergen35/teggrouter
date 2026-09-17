import { mailDriverName } from '#lib/server/auth';
import type { PageServerLoad } from './$types';

/**
 * Read here rather than from `page.url` in the component, so the first paint is already the
 * right one of the three states. The token travels to the browser because
 * `authClient.resetPassword` runs there — it is in the address bar either way, and reading it
 * here changes nothing about its exposure.
 *
 * No guard: the token is the only credential this page has, and better-auth validates it at
 * POST time. A session would prove nothing about whoever opened the link.
 */
export const load: PageServerLoad = async ({ url }) => ({
	token: url.searchParams.get('token'),
	// better-auth sends `?error=INVALID_TOKEN` for missing, unknown and expired alike.
	linkError: url.searchParams.get('error'),
	mailDriver: mailDriverName
});
