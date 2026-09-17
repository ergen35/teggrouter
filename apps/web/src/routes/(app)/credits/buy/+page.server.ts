import { DODO_PAYMENTS_API_KEY } from '$app/env/private';
import { paymentDriver } from '#lib/server/payments';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({
	// The page says so out loud when no real processor is wired: a button that appears to
	// charge a card but does not is worse than one that admits it.
	driver: paymentDriver(DODO_PAYMENTS_API_KEY).name
});
