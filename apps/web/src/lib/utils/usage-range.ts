/**
 * Day boundaries for the usage page, in UTC.
 *
 * The browser's timezone is not sent with a query, and inferring it would make two people
 * looking at the same account see two different charts. One boundary, stated on the page,
 * beats a boundary that happens to be right for whoever is looking.
 *
 * These live here rather than in `usage.remote.ts` because a `.remote.ts` module may export
 * remote functions and nothing else — so a helper left there is a helper no test can reach.
 */
const DAY_MS = 86_400_000;

/** Midnight UTC on the given `YYYY-MM-DD`. */
export function dayStart(isoDay: string): Date {
	return new Date(`${isoDay}T00:00:00.000Z`);
}

/** Midnight UTC on the following day, for an exclusive upper bound. */
export function dayAfter(isoDay: string): Date {
	return new Date(dayStart(isoDay).getTime() + DAY_MS);
}

/**
 * A year of daily points already exceeds what a chart of this size can say, and the value
 * comes from a query string. The cap is what stops a hand-edited range from asking the page
 * to build a list of a hundred thousand days.
 */
export const MAX_DAYS = 366;

/**
 * Every day in the range, inclusive of both ends.
 *
 * Days with no data still appear, so a gap reads as a gap rather than as a shorter month —
 * a chart that silently omits empty days draws a busier account than the one that exists.
 */
export function everyDay(from: string, to: string): string[] {
	const days: string[] = [];
	const last = dayStart(to).getTime();

	for (let t = dayStart(from).getTime(); t <= last && days.length < MAX_DAYS; t += DAY_MS) {
		days.push(new Date(t).toISOString().slice(0, 10));
	}

	return days;
}
