import { error } from '@sveltejs/kit';
import { command, form, getRequestEvent, query } from '$app/server';
import { z } from 'zod';
import { and, asc, eq, isNull, litellmKeys, sql } from '@teggrouter/db';
import { LITELLM_ADMIN_API_KEY, LITELLM_ADMIN_BASE_URL } from '$app/env/private';
import { db } from '#lib/server/db';
import { keyDriver, keyPrefixOf } from '#lib/server/litellm';

/** Remote functions run outside the route's guards, so each one re-establishes who is asking. */
function requireUserId(): string {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Sign in first');
	if (locals.user.banned) error(403, 'Account suspended');
	return locals.user.id;
}

const driver = () => keyDriver(LITELLM_ADMIN_BASE_URL, LITELLM_ADMIN_API_KEY);

/**
 * A ceiling on live keys, not on keys ever created.
 *
 * It exists so a scripted loop cannot mint keys against the gateway without bound. Ten is
 * generous for the stated job — one per editor, one per machine — and revoking frees a slot.
 */
const MAX_ACTIVE_KEYS = 10;

export type ApiKey = {
	id: string;
	name: string;
	keyPrefix: string;
	createdAt: Date;
	lastUsedAt: Date | null;
	revokedAt: Date | null;
};

export const getApiKeys = query(async (): Promise<ApiKey[]> => {
	const userId = requireUserId();

	return (
		db
			.select({
				id: litellmKeys.id,
				name: litellmKeys.name,
				keyPrefix: litellmKeys.keyPrefix,
				createdAt: litellmKeys.createdAt,
				lastUsedAt: litellmKeys.lastUsedAt,
				revokedAt: litellmKeys.revokedAt
			})
			.from(litellmKeys)
			.where(eq(litellmKeys.userId, userId))
			// Active keys first, then revoked ones — the list is a working tool before it is a
			// record. Within each group, oldest first, so a row never moves under the cursor.
			.orderBy(asc(sql`${litellmKeys.revokedAt} is not null`), asc(litellmKeys.createdAt))
	);
});

const nameSchema = z
	.string()
	.trim()
	.min(1, 'Give the key a name so you can tell it apart later.')
	.max(60, 'Keep the name under 60 characters.');

export const createApiKey = form(z.object({ name: nameSchema }), async ({ name }) => {
	const userId = requireUserId();

	const [{ count }] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(litellmKeys)
		.where(and(eq(litellmKeys.userId, userId), isNull(litellmKeys.revokedAt)));

	if (count >= MAX_ACTIVE_KEYS) {
		error(409, `You already have ${MAX_ACTIVE_KEYS} active keys. Revoke one to create another.`);
	}

	// The gateway is called first. If the insert fails afterwards we are left with an orphan
	// key at LiteLLM that authenticates nothing, which is recoverable; the reverse order would
	// show the user a row for a key that was never minted.
	const created = await driver().createKey({ userId, label: name });

	await db.insert(litellmKeys).values({
		userId,
		litellmKeyId: created.litellmKeyId,
		name,
		keyPrefix: keyPrefixOf(created.secret)
	});

	void getApiKeys().refresh();

	// The only time this value exists. It is not stored, and it is not recoverable.
	return { secret: created.secret, name };
});

export const revokeApiKey = command(z.object({ id: z.uuid() }), async ({ id }) => {
	const userId = requireUserId();

	const [row] = await db
		.select({ litellmKeyId: litellmKeys.litellmKeyId, revokedAt: litellmKeys.revokedAt })
		.from(litellmKeys)
		.where(and(eq(litellmKeys.id, id), eq(litellmKeys.userId, userId)))
		.limit(1);

	// Scoped to the caller, so someone else's key id reads as a key that does not exist.
	if (!row) error(404, 'No such key');
	if (row.revokedAt) return;

	await driver().revokeKey(row.litellmKeyId);

	await db
		.update(litellmKeys)
		.set({ revokedAt: new Date() })
		.where(and(eq(litellmKeys.id, id), eq(litellmKeys.userId, userId)));

	void getApiKeys().refresh();
});
