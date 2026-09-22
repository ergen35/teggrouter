/**
 * In-process alert throttle (§8.5's monitoring matrix — "5 / 10 min" for a signature failure,
 * "1/model/hour" for a usage divergence, and so on). One counter per key, reset on its own
 * sliding window; nothing persisted, so a restart clears every counter — acceptable, since
 * the failure modes this guards against (a burst of bad requests, a flapping dependency)
 * reappear immediately if they're real, and a fresh window after a deploy is not the kind of
 * gap worth a database table for.
 */

const windows = new Map<string, number[]>();

/**
 * Returns `true` the first `limit` times `key` is hit inside `windowMs`, `false` after —
 * callers alert on `true` and stay silent on `false`. Expired timestamps are pruned on every
 * call, so this never grows past the number of *keys* seen recently, not the number of hits.
 */
export function shouldAlert(key: string, windowMs: number, limit: number): boolean {
	const now = Date.now();
	const hits = (windows.get(key) ?? []).filter((at) => now - at < windowMs);
	hits.push(now);
	windows.set(key, hits);
	return hits.length <= limit;
}

/** Test-only: clears every counter so cases don't leak state into each other. */
export function resetAlertThrottles(): void {
	windows.clear();
}
