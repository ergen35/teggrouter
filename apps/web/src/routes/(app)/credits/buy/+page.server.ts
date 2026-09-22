import { DODO_PAYMENTS_API_KEY, DODO_PAYMENTS_ENVIRONMENT } from '$app/env/private';
import { paymentDriver } from '#lib/server/payments';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({
	// The page says so out loud when no real processor is wired: a button that appears to
	// charge a card but does not is worse than one that admits it. Only `.name` is read here —
	// product ids are irrelevant to which driver this resolves to, so `{}` is enough.
	driver: paymentDriver(DODO_PAYMENTS_API_KEY, DODO_PAYMENTS_ENVIRONMENT, {}).name
});
