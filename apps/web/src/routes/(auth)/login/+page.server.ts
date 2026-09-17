import { redirect } from '@sveltejs/kit';
import { googleEnabled, mailDriverName } from '#lib/server/auth';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) redirect(303, '/dashboard');

	return {
		googleEnabled,
		// Nothing on this page sends mail. AuthForm takes the value on both modes anyway, so
		// /signup cannot lose its notice through a prop someone forgot to pass here.
		mailDriver: mailDriverName,
		next: url.searchParams.get('next') ?? '/dashboard'
	};
};
