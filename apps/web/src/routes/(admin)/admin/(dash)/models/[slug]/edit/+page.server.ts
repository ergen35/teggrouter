import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/**
 * §7.3 splits the catalogue: both roles read it, only an admin edits it. The list at
 * `/admin/models` is therefore shared, and this one subtree is not — which is why the guard sits
 * here rather than on a route group.
 *
 * 404 rather than 403, matching every other refusal in this zone.
 */
export const load: PageServerLoad = async ({ parent }) => {
	const { role } = await parent();
	if (role !== 'admin') error(404, 'Not found');
	return {};
};
