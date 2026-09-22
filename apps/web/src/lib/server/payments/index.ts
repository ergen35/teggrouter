import { randomUUID } from 'node:crypto';
import DodoPayments from 'dodopayments';
import { applySuccessfulPurchase } from '@teggrouter/db';
import { db } from '#lib/server/db';
import type { Pack, PackId } from '@teggrouter/shared';

export type CheckoutRequest = { userId: string; pack: Pack; returnUrl: string };

/** Either send the buyer to a hosted checkout, or report that the purchase already landed. */
export type CheckoutResult = { kind: 'redirect'; url: string } | { kind: 'completed' };

export type PaymentDriver = {
	readonly name: 'dodopayments' | 'local';
	startCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
};

/**
 * Credits the account immediately, without taking any money.
 *
 * Used wherever DodoPayments is not configured, so that the whole buy-then-spend path can be
 * built and tested before a payment processor exists. It goes through the same
 * `applySuccessfulPurchase` the real webhook will use, which is the point: the code that
 * moves credits is exercised, only the part that moves money is skipped.
 */
const localDriver: PaymentDriver = {
	name: 'local',
	async startCheckout({ userId, pack }) {
		await applySuccessfulPurchase(db, {
			userId,
			// Prefixed so these are trivially greppable, and never collide with a real payment id.
			dodoPaymentId: `local_${randomUUID()}`,
			amountCents: pack.amountCents,
			credits: String(pack.credits)
		});
		return { kind: 'completed' };
	}
};

/**
 * Dodo sells **products**, one per pack, provisioned by hand in their dashboard (§8.7) — this
 * is the only place that mapping lives. `metadata` carries only `userId`/`packId`: the
 * webhook resolves credits and price itself from `packById()` (the canonical source, never
 * trusted from a value that merely echoed back what this driver sent), so nothing else needs
 * to travel with the checkout session.
 */
function dodoDriver(
	apiKey: string,
	environment: 'test_mode' | 'live_mode',
	productIds: Partial<Record<PackId, string>>
): PaymentDriver {
	const client = new DodoPayments({ bearerToken: apiKey, environment });

	return {
		name: 'dodopayments',
		async startCheckout({ userId, pack, returnUrl }) {
			const productId = productIds[pack.id];
			if (!productId) {
				// A configuration gap, not a user error — surfaces as the generic 500 checkout
				// already gets on any unexpected failure, and belongs in the server log, not a
				// message shown to whoever happened to pick this pack first.
				throw new Error(`No DodoPayments product id configured for pack "${pack.id}"`);
			}

			const session = await client.checkoutSessions.create({
				product_cart: [{ product_id: productId, quantity: 1 }],
				return_url: returnUrl,
				metadata: { userId, packId: pack.id }
			});

			if (!session.checkout_url) {
				throw new Error(`DodoPayments returned no checkout_url for session ${session.session_id}`);
			}

			return { kind: 'redirect', url: session.checkout_url };
		}
	};
}

/**
 * Chosen from configuration rather than from a flag, the same way Google sign-in is: the
 * real driver appears when its credentials do, and the absence is visible in the UI.
 */
export function paymentDriver(
	dodoApiKey: string | undefined,
	dodoEnvironment: 'test_mode' | 'live_mode',
	productIds: Partial<Record<PackId, string>>
): PaymentDriver {
	return dodoApiKey ? dodoDriver(dodoApiKey, dodoEnvironment, productIds) : localDriver;
}
