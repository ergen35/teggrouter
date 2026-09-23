import type { RequestLogger } from 'evlog';
import type { auth } from '#lib/server/auth';

/**
 * Inferred from the configured auth instance rather than from better-auth's base `User`:
 * the base type knows nothing about `role`, `banned` or `twoFactorEnabled`, which the
 * admin and twoFactor plugins add. Hard-coding a shape here would drift from the config.
 */
declare global {
	namespace App {
		interface Locals {
			user?: typeof auth.$Infer.Session.user;
			session?: typeof auth.$Infer.Session.session;
			/**
			 * Set by evlog's `handle` hook, before `handleAuth` runs (§9 — hook order).
			 * Optional because that hook returns *before* attaching it when a request is
			 * filtered out (`exclude`, or `enabled: false`), so every read has to be guarded —
			 * declaring it required is what would let a later `exclude` 500 whole routes with
			 * nothing to warn about it at compile time.
			 */
			log?: RequestLogger;
		}
	}
}

export {};
