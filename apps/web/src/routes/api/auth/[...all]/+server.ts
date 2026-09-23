import { auth } from '#lib/server/auth';
import type { RequestEvent, RequestHandler } from './$types';

/**
 * Hands better-auth the caller's address under the header it reads.
 *
 * Without this, better-auth cannot resolve a client IP — it has no socket, only the Request —
 * and falls back to **one shared bucket per path for every visitor**. The §11 brute-force
 * protection then works backwards: one person hammering `/sign-in/email` locks everybody else
 * out of signing in. The suite found it by running four tests at once.
 *
 * The value is overwritten rather than defaulted. An inbound `x-forwarded-for` comes from the
 * caller and can say anything; `getClientAddress()` is the one SvelteKit vouches for, and
 * behind a reverse proxy it is adapter-node's `ADDRESS_HEADER`/`XFF_DEPTH` that decides how
 * far down the chain to trust — a decision that belongs to the deployment, not to this file.
 */
function withClientAddress(event: RequestEvent): Request {
	const headers = new Headers(event.request.headers);

	let address: string | undefined;
	try {
		address = event.getClientAddress();
	} catch {
		/*
		 * `ADDRESS_HEADER=x-forwarded-for` (apps/web/Dockerfile) makes adapter-node *throw* when
		 * the header is absent rather than fall back to the socket — so a request that did not
		 * come through nginx would turn every `/api/auth/*` path into a 500. There is genuinely
		 * no trustworthy address in that case, and the only callers who can reach the port
		 * directly are on the VPS's own loopback (the container healthcheck, a `curl` during an
		 * incident): better-auth gets none and falls back to its shared bucket, which is the
		 * right answer for them and leaves real traffic's per-IP bucket intact.
		 */
	}

	if (address) headers.set('x-forwarded-for', address);
	else headers.delete('x-forwarded-for');

	return new Request(event.request, { headers });
}

/**
 * Every better-auth endpoint, served explicitly.
 *
 * `svelteKitHandler` in `hooks.server.ts` appears to cover this — and does, in development.
 * In a production build every `/api/auth/*` path returns 404, so sign-in, sign-up and
 * session reads all fail the moment the app is deployed. An explicit route behaves the same
 * in both, which is the property that matters.
 */
export const GET: RequestHandler = (event) => auth.handler(withClientAddress(event));
export const POST: RequestHandler = (event) => auth.handler(withClientAddress(event));
