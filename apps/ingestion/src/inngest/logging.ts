import { useLogger } from 'evlog/elysia';
import { Middleware } from 'inngest';

/**
 * Enriches the request's wide event with which Inngest function, run and attempt produced it.
 *
 * Every Inngest step invocation — cron-triggered or event-triggered — arrives as a normal HTTP
 * POST to `/api/inngest`, so `evlog`'s Elysia plugin has already opened a wide event for it by
 * the time this runs; without it every one of them logs as an indistinguishable
 * `POST /api/inngest 200`.
 *
 * One middleware registered on the client, rather than a call at the top of each handler: the
 * function id now comes from `fn.id()` — with no prefix, exactly the `createFunction({ id })`
 * string — so it cannot drift from the id the function is actually registered under the way a
 * hand-typed literal at ten call sites could. `reconcile-spend-logs.ts` declares two functions
 * whose ids differ by one suffix; a copy-paste there was invisible.
 *
 * `transformFunctionInput` and **not** `onRunStart`: the SDK calls this one once per *request*,
 * which is once per step-discovery round trip and once per retry. `onRunStart` fires only on a
 * run's very first request (zero memoized steps, attempt 0) and would leave every replay and
 * every retry untagged — the opposite of what this is for.
 *
 * `useLogger()` rather than the `{ log }` evlog's Elysia plugin derives: an Inngest handler is
 * invoked by `serve()` and never receives Elysia's context, so there is nothing to thread it
 * through. The plugin binds its logger with a native `AsyncLocalStorage.enterWith()` on Bun,
 * which does isolate per request — evlog's warning about interleaving applies to its `enterWith`
 * polyfill, installed only on runtimes lacking the native call (Workers), not here.
 */
export class InngestRunContextLogging extends Middleware.BaseMiddleware {
	readonly id = 'run-context-logging';

	transformFunctionInput(
		arg: Middleware.TransformFunctionInputArgs
	): Middleware.TransformFunctionInputArgs {
		try {
			useLogger().set({
				inngest: { fn: arg.fn.id(), runId: arg.ctx.runId, attempt: arg.ctx.attempt }
			});
		} catch {
			// `@inngest/test`'s `InngestTestEngine` runs a function with no HTTP request and so
			// no active logger context. Swallowed rather than rethrown because the middleware
			// manager does NOT catch hook errors — a throw here would fail the run itself over
			// an observability call, which is strictly worse than losing the field.
		}

		return arg;
	}
}
