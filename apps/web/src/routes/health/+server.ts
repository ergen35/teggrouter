import { json } from '@sveltejs/kit';

/**
 * Liveness only, and deliberately not a database probe: `init()` runs migrations before the
 * server ever calls `listen()` (§12), so answering at all is already proof of both.
 *
 * It exists so the container healthcheck has something cheaper than `/` to poll. At one probe
 * every 5 seconds, `/` meant 17 280 full SSR renders of the marketing homepage a day, each one
 * an evlog wide event — and excluding `/` from logging to stop that would have blinded us to
 * every real homepage visit too. `hooks.server.ts` excludes this route instead.
 */
export const GET = () => json({ status: 'ok' });
