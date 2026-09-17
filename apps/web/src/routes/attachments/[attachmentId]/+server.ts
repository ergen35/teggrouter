import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { eq, supportAttachments, supportMessages, supportTickets } from '@teggrouter/db';
import { LOCAL_STORAGE_DIR, R2_ACCOUNT_ID } from '$app/env/private';
import { db } from '#lib/server/db';
import { requireUser, staffRole } from '#lib/server/guards';
import { storageDriver } from '#lib/server/storage';
import { defaultStorageDir } from '#lib/server/paths';
import type { RequestHandler } from './$types';

/**
 * Serving a support attachment.
 *
 * §8.5 assumed a presigned R2 URL, and this route is the deliberate departure from it, for
 * two reasons. The local driver cannot presign, so presigning would mean two upload paths of
 * which only one is ever exercised here. And a presigned GET URL is a bearer token: whoever
 * it is forwarded to can read the file for as long as the signature lives, and an attachment
 * on a support ticket is customer data. Here every download is a request this app authorises,
 * so a link pasted into a chat is worth nothing to anyone not already allowed to read the
 * ticket.
 *
 * The authorisation is restated rather than imported — see `listTicketAttachments`, which
 * carries the same rule and the reason it cannot live in one place.
 */
export const GET: RequestHandler = async ({ params, locals, url }) => {
	// Signed out lands on `/login?next=…`, banned on `/banned`, for free.
	const user = requireUser(locals.user, url.pathname);

	// A non-uuid would reach Postgres as a cast error and come back a 500; a made-up id is a
	// 404 like any other.
	const parsed = z.uuid().safeParse(params.attachmentId);
	if (!parsed.success) error(404, 'Not found');

	const [row] = await db
		.select({
			r2Key: supportAttachments.r2Key,
			filename: supportAttachments.filename,
			contentType: supportAttachments.contentType,
			ticketOwnerId: supportTickets.userId,
			status: supportTickets.status,
			assignedTo: supportTickets.assignedTo
		})
		.from(supportAttachments)
		.innerJoin(supportMessages, eq(supportMessages.id, supportAttachments.messageId))
		.innerJoin(supportTickets, eq(supportTickets.id, supportMessages.ticketId))
		.where(eq(supportAttachments.id, parsed.data))
		.limit(1);

	if (!row) error(404, 'Not found');

	/*
	 * The elevated branch carries the condition `(admin)/admin/(dash)/+layout.server.ts` puts
	 * in front of every admin page: a staff account that has never enrolled in TOTP is sent to
	 * the enrolment page there, and that redirect is what makes §6.2's mandatory second factor
	 * true. This route has no layout above it, so without the check the same account still holds
	 * a session that reads any open ticket's files by id — past the gate, one URL at a time.
	 *
	 * Reading one's own ticket is untouched: the second factor guards staff powers, not the
	 * customer's own thread.
	 */
	const role = user.twoFactorEnabled ? staffRole(user) : null;
	const allowed =
		row.ticketOwnerId === user.id ||
		role === 'admin' ||
		(role === 'moderator' && (row.assignedTo === user.id || row.status === 'open'));

	if (!allowed) error(404, 'Not found');

	const object = await storageDriver(R2_ACCOUNT_ID, LOCAL_STORAGE_DIR ?? defaultStorageDir).get(
		row.r2Key
	);

	// The row is the record and the object is the file; a row whose object is gone is a bucket
	// that lost it, not a request that was wrong.
	if (!object) error(404, 'Not found');

	// A header value has nowhere to put a byte outside ASCII, and the quote and the backslash
	// are what delimits and escapes it. The real name follows in `filename*`.
	const ascii = [...row.filename]
		.map((char) => (char >= ' ' && char <= '~' && char !== '"' && char !== '\\' ? char : '_'))
		.join('');

	/*
	 * RFC 5987 ext-value, which is narrower than a URI component: `encodeURIComponent` leaves
	 * `'`, `(`, `)` and `*` alone and none of them is an `attr-char`. The apostrophe is the
	 * worst of them, because it is the delimiter of the ext-value itself — `bob's log.txt`
	 * would emit a third apostrophe inside the value, and a parser then either rejects the
	 * parameter or splits it in the wrong place. Either way the browser falls back to the
	 * underscored name above, for exactly the files this parameter exists to carry.
	 */
	const encoded = encodeURIComponent(row.filename).replace(
		/['()*]/g,
		(char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
	);

	/*
	 * `Response` wants a view whose backing store is a plain `ArrayBuffer`, and a `Buffer` is a
	 * window into a pooled one. This is the same window over the same bytes — no copy — spelled
	 * in the type the body accepts.
	 */
	const bytes = new Uint8Array(
		object.body.buffer as ArrayBuffer,
		object.body.byteOffset,
		object.body.byteLength
	);

	return new Response(bytes, {
		headers: {
			// The type recorded at upload, after the bytes were checked against it. Never the
			// type the browser claimed, and never one guessed from the extension now.
			'content-type': row.contentType,
			// Always an attachment, never inline. An HTML or SVG file rendered inline runs as
			// this origin, and this origin holds the session.
			'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`,
			// For the browser that ignores the line above.
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; sandbox",
			// Customer data behind a session check has no business in a shared cache.
			'cache-control': 'private, no-store',
			'referrer-policy': 'no-referrer'
		}
	});
};

// No `content-length`: `size_bytes` is what was uploaded and the body is what exists, and a
// header that disagrees with the body truncates the download. The runtime derives it.
