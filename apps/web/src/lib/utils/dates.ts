/**
 * One date vocabulary for the whole app.
 *
 * `en-GB` rather than `en-US` on purpose: `9/17/2026` and `17/9/2026` are both plausible
 * readings of the same string, and the audience is international. The month is spelled, so
 * there is nothing to misread.
 */
const DAY = new Intl.DateTimeFormat('en-GB', {
	day: 'numeric',
	month: 'short',
	year: 'numeric'
});

const MINUTE = new Intl.DateTimeFormat('en-GB', {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
});

export function formatDate(value: Date | string): string {
	return DAY.format(new Date(value));
}

/** For rows where two events on the same day have to be told apart. */
export function formatDateTime(value: Date | string): string {
	return MINUTE.format(new Date(value));
}

/** ISO-8601, for a `<time datetime>` attribute or a filename. */
export function isoDate(value: Date | string): string {
	return new Date(value).toISOString().slice(0, 10);
}
