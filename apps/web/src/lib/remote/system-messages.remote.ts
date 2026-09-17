import { query } from '$app/server';
import { and, desc, eq, gt, isNull, lte, or, sql, systemMessages } from '@teggrouter/db';
import { db } from '#lib/server/db';

/*
 * No guard, and that is the design rather than an omission. `system_messages` has no `user_id`;
 * a live row is rendered into the HTML of the anonymous homepage, so a direct POST to this
 * endpoint returns what `curl https://teggrouter.com/` already returns. The projection is what
 * does the work a role check would do: only rows inside their window, and only the four columns
 * the page prints — never `is_active`, `starts_at`, `ends_at` or `created_by`. A maintenance
 * window scheduled for a date the company has not announced cannot be read off this endpoint
 * before it is meant to be seen, and that is guaranteed by the WHERE clause.
 */

export type LiveSystemMessage = {
	id: string;
	variant: 'info' | 'warning' | 'critical';
	title: string;
	body: string | null;
};

export type LiveSystemMessages = {
	banner: LiveSystemMessage | null;
	popup: LiveSystemMessage | null;
};

type Variant = LiveSystemMessage['variant'];

/**
 * Active *and* inside its window right now — the same predicate, character for character, as
 * the private `liveNow()` in `admin-announcements.remote.ts`. Duplicated rather than shared
 * because a `.remote.ts` may export nothing but remote functions, so neither file can hand the
 * other a helper. Start inclusive, end exclusive, exactly as the admin write path decides which
 * message to switch off: if the two drift, the admin screen prints 'Live' for a banner the site
 * does not show, which is the worst of both outcomes.
 */
const liveNow = () =>
	and(
		eq(systemMessages.isActive, true),
		or(isNull(systemMessages.startsAt), lte(systemMessages.startsAt, sql`now()`)),
		or(isNull(systemMessages.endsAt), gt(systemMessages.endsAt, sql`now()`))
	);

/**
 * The column's check constraint guarantees the three values; drizzle types `text` as string.
 * An unexpected value degrades to `info` rather than emitting a class that matches no rule.
 */
const asVariant = (value: string): Variant =>
	value === 'warning' || value === 'critical' ? value : 'info';

/**
 * The newest live row of one kind, or null. One statement per kind rather than one window
 * shared by both: one-live-per-kind is a write-path rule only — a window opening next Tuesday
 * cannot be checked against one that does not exist yet, and `admin-announcements.remote.ts`
 * reports overlapping windows rather than refusing them — so several rows of one kind can be
 * live at once. Under a shared limit, ten live banners would push a live popup off the end and
 * this would return null for it while the admin screen printed 'Live', which is the same
 * screen-disagrees-with-the-site failure `liveNow()` exists to avoid. Newest first, so the
 * choice between two live rows of one kind is deterministic rather than whichever row Postgres
 * happened to return first.
 */
const pickLive = async (kind: 'banner' | 'popup'): Promise<LiveSystemMessage | null> => {
	const [row] = await db
		.select({
			id: systemMessages.id,
			variant: systemMessages.variant,
			title: systemMessages.title,
			body: systemMessages.body
		})
		.from(systemMessages)
		.where(and(liveNow(), eq(systemMessages.kind, kind)))
		.orderBy(desc(systemMessages.createdAt))
		.limit(1);

	if (!row) return null;

	return {
		id: row.id,
		variant: asVariant(row.variant),
		title: row.title,
		body: row.body
	};
};

/**
 * The banner and the popup a visitor should be seeing right now, or nulls (§7bis).
 *
 * Read by the root layout, so this runs in front of the first byte of every page in all three
 * zones and for people with no account at all.
 */
export const getLiveSystemMessages = query(async (): Promise<LiveSystemMessages> => {
	try {
		// Issued together rather than one after the other: two round trips that overlap, in front
		// of the first byte of every page.
		const [banner, popup] = await Promise.all([pickLive('banner'), pickLive('popup')]);

		return { banner, popup };
	} catch (err) {
		/*
		 * Fails closed to "nothing is live" rather than throwing. The root layout awaits this on
		 * every route in all three zones, and it wraps the error page too — so a throw here would
		 * not cost a banner, it would replace the whole site, error page included, with Kit's bare
		 * fallback. A database that cannot answer this is a problem worth logging, not a reason to
		 * take the site down.
		 */
		console.error('[system-messages] live lookup failed', err);
		return { banner: null, popup: null };
	}
});
