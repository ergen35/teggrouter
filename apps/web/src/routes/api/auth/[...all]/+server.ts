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
	headers.set('x-forwarded-for', event.getClientAddress());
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
