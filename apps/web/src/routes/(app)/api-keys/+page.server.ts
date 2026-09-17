import { LITELLM_ADMIN_API_KEY, LITELLM_ADMIN_BASE_URL } from '$app/env/private';
import { keyDriver } from '#lib/server/litellm';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({
	// Same rule as the buy page: a key that authenticates against nothing says so, rather
	// than letting someone spend an afternoon debugging their editor config.
	driver: keyDriver(LITELLM_ADMIN_BASE_URL, LITELLM_ADMIN_API_KEY).name
});
