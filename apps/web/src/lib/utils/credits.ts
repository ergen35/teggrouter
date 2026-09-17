import Decimal from 'decimal.js';

/**
 * Credits arrive from the database as strings — Drizzle returns `numeric` that way, and
 * routing them through a JS number is how `0.15 + 0.4 + 0.3` becomes `0.8499999999999999`.
 * Everything here stays on Decimal until the final string.
 */
export type CreditAmount = string | number | Decimal;

/** The smallest amount worth showing. Below it, a figure is reported as "< 0.01". */
const DISPLAY_FLOOR = new Decimal('0.01');

/**
 * Formats a credit amount for display: thousands separated, trailing zeros dropped.
 *
 * A non-zero cost that would round to `0.00` is shown as `< 0.01` rather than as zero —
 * rounding a real charge down to nothing is the kind of small lie that makes a balance
 * impossible to reconcile by eye.
 */
export function formatCredits(value: CreditAmount, maxDecimals = 2): string {
	const amount = new Decimal(value);

	if (!amount.isZero() && amount.abs().lessThan(DISPLAY_FLOOR)) {
		return `${amount.isNegative() ? '-' : ''}< ${DISPLAY_FLOOR.toFixed(2)}`;
	}

	const rounded = amount.toDecimalPlaces(maxDecimals, Decimal.ROUND_DOWN);
	const [whole, fraction] = rounded.toFixed(maxDecimals).split('.');
	const grouped = Number(whole).toLocaleString('en-US');
	const trimmed = fraction?.replace(/0+$/, '') ?? '';

	return trimmed ? `${grouped}.${trimmed}` : grouped;
}

/** Signed form for movement rows, where the direction matters more than the figure. */
export function formatCreditDelta(value: CreditAmount): string {
	const amount = new Decimal(value);
	const sign = amount.isNegative() ? '' : '+';
	return `${sign}${formatCredits(amount)}`;
}

/**
 * The low-balance threshold of §8.6: 10% of the most recent successful top-up.
 *
 * `null` when the account has never been topped up — an account credited only by an admin
 * adjustment has no purchase to measure against, so no alert can be owed.
 */
export function lowBalanceThreshold(lastPurchaseCredits: CreditAmount | null): Decimal | null {
	if (lastPurchaseCredits === null) return null;
	return new Decimal(lastPurchaseCredits).times('0.1');
}

/** Whether a low-balance alert is owed. Never true without a prior purchase to measure. */
export function isLowBalance(
	balance: CreditAmount,
	lastPurchaseCredits: CreditAmount | null
): boolean {
	const threshold = lowBalanceThreshold(lastPurchaseCredits);
	if (threshold === null) return false;
	return new Decimal(balance).lessThanOrEqualTo(threshold);
}
