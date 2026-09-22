// `Handle` and `ServerInit` moved to `@sveltejs/kit/hooks` in Kit 3 — the published docs
// still describe the Kit 2 location (`@sveltejs/kit`), which no longer exports them. evlog's
// own `Handle`/`HandleServerError` are typed against the Kit 2 location too (unverified beyond
// `bun run check` passing here) — `sequence()` composes them by shape, not by which module the
// type came from, so this only matters if the shapes themselves have diverged.
import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { sequence } from '@sveltejs/kit/hooks';
import { runMigrations } from '@teggrouter/db';
import { createFsDrain } from 'evlog/fs';
import { createEvlogHooks } from 'evlog/sveltekit';
import { EVLOG_DRAIN_PATH } from '$app/env/private';
import { auth } from '#lib/server/auth';
import { db } from '#lib/server/db';

/**
 * `evlog/vite` (vite.config.ts) initializes the logger and stamps `service: 'web'` at compile
 * time — this only wires the request lifecycle and where events land. The fs drain needs no
 * credentials, which is why local dev works with nothing configured beyond the default path.
 */
const { handle: evlogHandle, handleError: evlogHandleError } = createEvlogHooks({
	drain: createFsDrain({ dir: EVLOG_DRAIN_PATH, maxFiles: 30, maxSizePerFile: 50 * 1024 * 1024 })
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
		event.locals.log.set({ user: { id: session.user.id, role: session.user.role } });
	}

	return resolve(event);
};

export const handle: Handle = sequence(evlogHandle, handleAuth);

/**
 * Without this, an unexpected server error is swallowed: the visitor gets a 500 page and the
 * logs get nothing, which is how a broken form stays broken. The message returned stays
 * generic — the detail belongs in the log, not in the response.
 */
export const handleError: HandleServerError = async ({ error, event }) => {
	// An HTTP error thrown by `error()` arrives as `{ status, message }`. A 404 is a fact
	// about the request rather than a failure, and logging every one buries the real ones.
	const status =
		typeof error === 'object' && error !== null && 'status' in error
			? (error as { status: unknown }).status
			: undefined;

	if (status === 404) return { message: 'Not found' };

	/*
	 * Not a plain pass-through of Kit's own `handleError` argument: Kit 3 shapes it as a
	 * `CaughtError` union whose `status`/`message` only exist on some variants (measured via
	 * `bun run check` — evlog's own type still expects both, unconditionally, on every call).
	 * Built explicitly instead of cast, so a real error still reaches the wide event when Kit
	 * hands us the variant with neither field.
	 *
	 * Attaches the error to the wide event `evlogHandle` already opened for this request — one
	 * place to grep, not a `console.error` beside it that the same stack shows up in twice with
	 * nothing tying the two together.
	 */
	await evlogHandleError({
		error,
		event,
		status: typeof status === 'number' ? status : 500,
		message: error instanceof Error ? error.message : String(error)
	});

	return { message: 'Something went wrong on our side.' };
};
