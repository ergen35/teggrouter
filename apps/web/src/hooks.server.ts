// `Handle` and `ServerInit` moved to `@sveltejs/kit/hooks` in Kit 3 — the published docs
// still describe the Kit 2 location (`@sveltejs/kit`), which no longer exports them. evlog's
// own `Handle`/`HandleServerError` are typed against the Kit 2 location too (unverified beyond
// `bun run check` passing here) — `sequence()` composes them by shape, not by which module the
// type came from, so this only matters if the shapes themselves have diverged.
import type { RequestEvent } from '@sveltejs/kit';
import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { sequence } from '@sveltejs/kit/hooks';
import { runMigrations } from '@teggrouter/db';
import type { DrainContext } from 'evlog';
import { createFsDrain } from 'evlog/fs';
import { createDrainPipeline } from 'evlog/pipeline';
import { createEvlogHooks } from 'evlog/sveltekit';
import { EVLOG_DRAIN_PATH } from '$app/env/private';
import { auth } from '#lib/server/auth';
import { db } from '#lib/server/db';

/**
 * `evlog/vite` (vite.config.ts) initializes the logger and stamps `service: 'web'` at compile
 * time — this only wires the request lifecycle and where events land. The fs drain needs no
 * credentials, which is why local dev works with nothing configured beyond the default path.
 *
 * Behind `createDrainPipeline`, not attached raw: evlog awaits the drain inline before the
 * response returns (no `waitUntil` on a long-lived server), and the fs drain re-reads and
 * re-sorts the whole log directory on every single write to enforce `maxFiles`. Batched, that
 * is one directory scan per 50 events instead of one per SSR response — measured at 0.125ms
 * against 0.0017ms on the request path, and it degrades as the directory fills.
 *
 * `maxFiles` counts FILES, not days. With `maxSizePerFile` set, a day over 50MB rotates into
 * `<date>.1.jsonl`, `<date>.2.jsonl`… and each one consumes a slot, so this is a 3GB ceiling
 * for the volume rather than a 60-day guarantee. The file drain is the archive; the primary
 * log surface in production is stdout, which compose's json-file driver captures.
 */
const drain = createDrainPipeline<DrainContext>({ batch: { size: 50, intervalMs: 2_000 } })(
	createFsDrain({ dir: EVLOG_DRAIN_PATH, maxFiles: 60, maxSizePerFile: 50 * 1024 * 1024 })
);

/**
 * The pipeline buffers, so a redeploy would otherwise drop whatever has not reached disk.
 * Fire-and-forget and `once`: adapter-node registers its own SIGTERM handler and owns the
 * exit, so this must not try to hold the process open.
 */
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
	process.once(signal, () => void drain.flush());
}

const { handle: evlogHandle, handleError: evlogHandleError } = createEvlogHooks({
	drain,
	// The container healthcheck polls `/health` every 5 seconds — 17 280 identical
	// "200 in 0ms" wide events a day, which is more log volume than the real traffic it
	// would be burying.
	exclude: ['/health']
});

/**
 * Migrations run once at startup, not per request, and the package applies them itself: it
 * keeps its own copy of drizzle-orm, so a migrator imported here would be a different class
 * than the one that built the client. It also owns the absolute path to the migrations
 * folder — `migrate()` resolves a relative one against `process.cwd()`, which stops being
 * the package directory the moment the server runs from its build output.
 *
 * Acceptable only because there is a single web instance (§12). A failure here stops the
 * server, which is the intent: serving requests against a schema that does not match is
 * worse than not serving them at all.
 */
export const init: ServerInit = async () => {
	await runMigrations(db);
};

/**
 * Populates the session for every request. Routing of `/api/auth/*` is NOT done here —
 * `svelteKitHandler` handles those paths in development but not in a production build, so
 * they get an explicit route instead (`src/routes/api/auth/[...all]/+server.ts`).
 *
 * Runs after `evlogHandle`, which is what makes `event.locals.log` exist here.
 */
const handleAuth: Handle = async ({ event, resolve }) => {
	const session = await auth.api.getSession({ headers: event.request.headers });

	if (session) {
		event.locals.session = session.session;
		event.locals.user = session.user;
		// Never the email (§8.7, §8.8): the wide event this becomes is read by staff debugging
		// a request, not by anyone who needs to know whose it was beyond an id they can look up.
		// `?.` because evlog's handle returns before attaching the logger when a request is
		// filtered out by `exclude` above — an unguarded read would 500 every signed-in
		// request on any excluded path.
		event.locals.log?.set({ user: { id: session.user.id, role: session.user.role } });
	}

	return resolve(event);
};

export const handle: Handle = sequence(evlogHandle, handleAuth);

/**
 * `status`/`message` reach `evlogHandleError` only to satisfy its signature — it spends them
 * on a return value this hook discards. Its one side effect that matters is
 * `event.locals.log.error(err)`, and evlog performs that only for a real `Error`, which is
 * why every caller below normalizes first.
 */
const recordError = (event: RequestEvent, err: Error) =>
	evlogHandleError({ error: err, event, status: 500, message: err.message });

/** `String({})` is `'[object Object]'`, which says nothing about what was actually thrown. */
function describeThrown(value: unknown): string {
	if (typeof value !== 'object' || value === null) return String(value);
	try {
		return JSON.stringify(value) ?? Object.prototype.toString.call(value);
	} catch {
		return Object.prototype.toString.call(value);
	}
}

/**
 * Runs for every error Kit catches — in Kit 3 that includes the ones this app throws on
 * purpose with `error()`, and `kind` is what tells the two apart.
 *
 * ⚠️ What this returns is MERGED OVER the caught error's own body (`{ ...fallback, ...body }`
 * in Kit's `runtime/server/errors.js`), so any `message` returned here REPLACES the one the
 * call site authored. Returning one unconditionally silently rewrote 55 of this app's 65
 * `error()` sites into a single generic sentence — `error(409, 'You already have 5 active
 * keys. Revoke one to create another.')` reached the visitor as "Something went wrong on our
 * side.". So the expected kinds return nothing at all: what the hook omits, Kit inherits from
 * the thrown body. Only `kind: 'unknown'` carries a message unsafe to show, and only that one
 * is overridden.
 */
export const handleError: HandleServerError = async ({ kind, error, event }) => {
	if (kind !== 'unknown') {
		/*
		 * `app`, `framework` and `validation` all arrive as a plain `{ status, message }` that
		 * is already safe to show, never as an `Error`. A 4xx among them is a fact about the
		 * request rather than a failure, and logging every `401 Sign in first` buries the real
		 * ones; a 5xx thrown deliberately is a failure and still earns a line.
		 */
		const { status, message } = error as { status: number; message: string };

		if (status >= 500) await recordError(event, new Error(`${status} ${message}`));

		return;
	}

	/*
	 * An unexpected throw. Its message can carry a query, a header or a secret, so the visitor
	 * gets a fixed sentence and the detail goes to the wide event `evlogHandle` already opened
	 * for this request — one place to grep, not a `console.error` beside it that the same stack
	 * shows up in twice with nothing tying the two together.
	 *
	 * Wrapped when it is not an `Error`: evlog logs `Error` instances and nothing else, so
	 * `throw 'boom'` or a rejected plain object from a third-party SDK would otherwise render a
	 * 500 page and leave no trace anywhere. That is not hypothetical — a failed remote function
	 * returns HTTP 200 with the error in its body, so without this the wide event reads
	 * `status: 200`, `level: "info"`, no error field at all. `cause` keeps the original value.
	 */
	await recordError(
		event,
		error instanceof Error
			? error
			: new Error(`Non-Error thrown: ${describeThrown(error)}`, { cause: error })
	);

	return { message: 'Something went wrong on our side.' };
};
