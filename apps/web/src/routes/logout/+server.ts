import { redirect } from '@sveltejs/kit';
import { auth } from '#lib/server/auth';
import type { RequestHandler } from './$types';

/** POST only: a signed-out link a browser can prefetch is a way to be signed out by a crawler. */
export const POST: RequestHandler = async ({ request }) => {
	await auth.api.signOut({ headers: request.headers });
	redirect(303, '/');
};
