import { useLogger } from 'evlog/elysia';

/**
 * Enriches the request's wide event with which Inngest function, run and attempt produced it.
 *
 * Every Inngest step invocation — cron-triggered or event-triggered — arrives as a normal HTTP
 * POST to `/api/inngest`, so `evlog`'s Elysia plugin has already opened a wide event for it by
 * the time a function's handler runs; without this call every one of them logs as an
 * indistinguishable `POST /api/inngest 200`.
 *
 * Wrapped in try/catch on purpose: `@inngest/test`'s `InngestTestEngine` invokes a function's
 * handler directly, with no HTTP request and therefore no active logger context. Losing the
 * enrichment there is fine; failing the function itself over an observability call would not be.
 */
export function logRunContext(fnId: string, runId: string, attempt: number): void {
	try {
		useLogger().set({ inngest: { fn: fnId, runId, attempt } });
	} catch {
		// No active request context.
	}
}
