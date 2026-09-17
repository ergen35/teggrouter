import { error } from '@sveltejs/kit';
import { getRequestEvent, query } from '$app/server';
import {
	account,
	and,
	count,
	eq,
	isNull,
	isNotNull,
	litellmKeys,
	userBilling
} from '@teggrouter/db';
import { db } from '#lib/server/db';

/** Remote functions run outside the route's guards, so each one re-establishes who is asking. */
function requireUserId(): string {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Sign in first');
	if (locals.user.banned) error(403, 'Account suspended');
	return locals.user.id;
}

export type AccountOverview = {
	/** Whether a password exists, which decides how deletion can be confirmed. */
	hasPassword: boolean;
	/** Sign-in methods in use, for the account summary. */
	providers: string[];
	activeKeys: number;
	balance: string;
};

/**
 * Everything the settings page needs that the session does not already carry.
 *
 * The balance is here for one reason: deleting an account forfeits it, and the dialog that
 * says so has to name the figure rather than the idea of a figure.
 */
export const getAccountOverview = query(async (): Promise<AccountOverview> => {
	const userId = requireUserId();

	const [accounts, [keys], [billing]] = await Promise.all([
		db
			.select({ providerId: account.providerId, hasPassword: isNotNull(account.password) })
			.from(account)
			.where(eq(account.userId, userId)),
		db
			.select({ n: count() })
			.from(litellmKeys)
			.where(and(eq(litellmKeys.userId, userId), isNull(litellmKeys.revokedAt))),
		db
			.select({ balance: userBilling.balance })
			.from(userBilling)
			.where(eq(userBilling.userId, userId))
			.limit(1)
	]);

	return {
		hasPassword: accounts.some((row) => row.hasPassword),
		providers: [...new Set(accounts.map((row) => row.providerId))].sort(),
		activeKeys: keys?.n ?? 0,
		balance: billing?.balance ?? '0'
	};
});
