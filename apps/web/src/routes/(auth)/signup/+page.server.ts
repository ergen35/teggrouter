import { redirect } from '@sveltejs/kit';
import { googleEnabled, mailDriverName } from '#lib/server/auth';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) redirect(303, '/dashboard');

	return {
		googleEnabled,
		// Sign-up promises a confirmation mail, so it owes the same admission as the recovery
		// pages: a screen that says it sends mail says when nothing is actually sent.
		mailDriver: mailDriverName,
		next: url.searchParams.get('next') ?? '/dashboard'
	};
};
