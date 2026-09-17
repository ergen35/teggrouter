import { error } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

/**
 * The second level of §6.2's two-level guard.
 *
 * The first level — `(dash)/+layout.server.ts` — admits both staff roles, because both belong in
 * the support queue and the catalogue. This one covers the four sections that are admin-only:
 * users, payments, stats and announcements, plus the system-messages screen.
 *
 * Without it the rule lived only inside each remote function, so a moderator typing the URL got
 * the whole page — heading, lede describing powers they do not have, filters, empty tables — and
 * only then a failed query. The refusal has to come before the description of the capability, not
 * after it.
 *
 * 404 rather than 403, matching `requireStaff`: an admin area that confirms its own existence to
 * someone who may not enter tells an attacker where to aim.
 */
export const load: LayoutServerLoad = async ({ parent }) => {
	const { role } = await parent();
	if (role !== 'admin') error(404, 'Not found');
	return {};
};
