import { Elysia } from 'elysia';
import { serve } from 'inngest/bun';
import type { InngestClient } from '../inngest/client';

/**
 * No `inngest/elysia` adapter exists — `inngest/bun`'s own `serve()` returns a plain
 * `(Request) => Promise<Response>`, mounted directly. `parse: 'none'` because that handler
 * reads the request body itself (to verify a Cloud signature before anything else touches
 * it); Elysia's own body parser would consume the stream first and leave nothing for it.
 */
export function inngestRoutes(client: InngestClient, functions: Parameters<typeof serve>[0]['functions']) {
	const handler = serve({ client, functions });
	return new Elysia().all('/api/inngest', ({ request }) => handler(request), { parse: 'none' });
}
