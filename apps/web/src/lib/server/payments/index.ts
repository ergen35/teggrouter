import { randomUUID } from 'node:crypto';
import { applySuccessfulPurchase } from '@teggrouter/db';
import { db } from '#lib/server/db';
import type { Pack } from '@teggrouter/shared';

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

const dodoDriver: PaymentDriver = {
	name: 'dodopayments',
	async startCheckout() {
		// Deliberately not a silent no-op: reaching here means DODO_PAYMENTS_API_KEY is set but
		// the integration has not been written, and pretending to succeed would take money.
		throw new Error('The DodoPayments driver is not implemented yet.');
	}
};

/**
 * Chosen from configuration rather than from a flag, the same way Google sign-in is: the
 * real driver appears when its credentials do, and the absence is visible in the UI.
 */
export function paymentDriver(dodoApiKey: string | undefined): PaymentDriver {
	return dodoApiKey ? dodoDriver : localDriver;
}
