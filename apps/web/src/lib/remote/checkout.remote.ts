import { error, redirect } from '@sveltejs/kit';
import { form, getRequestEvent } from '$app/server';
import { z } from 'zod';
import { PACK_IDS, packById } from '@teggrouter/shared';
import { paymentDriver } from '#lib/server/payments';
import {
	DODO_PAYMENTS_API_KEY,
	DODO_PAYMENTS_ENVIRONMENT,
	DODO_PRODUCT_ID_SCALE,
	DODO_PRODUCT_ID_STANDARD,
	DODO_PRODUCT_ID_STARTER,
	ORIGIN
} from '$app/env/private';

export const initiatePurchase = form(z.object({ packId: z.enum(PACK_IDS) }), async ({ packId }) => {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Sign in first');
	if (locals.user.banned) error(403, 'Account suspended');

	const pack = packById(packId);
	if (!pack) error(400, 'No such pack');

	const driver = paymentDriver(DODO_PAYMENTS_API_KEY, DODO_PAYMENTS_ENVIRONMENT, {
		starter: DODO_PRODUCT_ID_STARTER,
		standard: DODO_PRODUCT_ID_STANDARD,
		scale: DODO_PRODUCT_ID_SCALE
	});

	// `since` is how the return page tells "the purchase that just happened" apart from any
	// earlier one in the account's history — see `getPurchaseStatus` (credits.remote.ts). The
	// local driver never reads `returnUrl` (it redirects to `?bought=1` below instead), but
	// building an absolute URL costs nothing and keeps this call the same for both drivers.
	const since = Date.now();
	const result = await driver.startCheckout({
		userId: locals.user.id,
		pack,
		returnUrl: `${ORIGIN}/credits?since=${since}`
	});

	if (result.kind === 'redirect') redirect(303, result.url);
	redirect(303, '/credits?bought=1');
});
