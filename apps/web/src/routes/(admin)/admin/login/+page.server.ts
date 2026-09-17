import { redirect } from '@sveltejs/kit';
import { staffRole } from '#lib/server/guards';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user && staffRole(locals.user)) redirect(303, '/admin');
	return { next: url.searchParams.get('next') ?? '/admin' };
};
