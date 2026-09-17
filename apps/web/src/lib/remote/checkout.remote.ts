import { error, redirect } from '@sveltejs/kit';
import { form, getRequestEvent } from '$app/server';
import { z } from 'zod';
import { packs } from '#lib/config/packs';
import { paymentDriver } from '#lib/server/payments';
import { DODO_PAYMENTS_API_KEY } from '$app/env/private';

export const initiatePurchase = form(
	z.object({ packId: z.enum(['starter', 'standard', 'scale']) }),
	async ({ packId }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) error(401, 'Sign in first');
		if (locals.user.banned) error(403, 'Account suspended');

		const pack = packs.find((p) => p.id === packId);
		if (!pack) error(400, 'No such pack');

		const driver = paymentDriver(DODO_PAYMENTS_API_KEY);
		const result = await driver.startCheckout({
			userId: locals.user.id,
			pack,
			returnUrl: '/credits'
		});

		if (result.kind === 'redirect') redirect(303, result.url);
		redirect(303, '/credits?bought=1');
	}
);
