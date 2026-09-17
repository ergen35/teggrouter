import { createAuthClient } from 'better-auth/svelte';
import { adminClient, twoFactorClient, inferAdditionalFields } from 'better-auth/client/plugins';
import { ac, roles } from '#lib/permissions';

/**
 * The browser half of better-auth. It must be given the same access controller and roles as
 * the server, which is why `permissions.ts` sits outside `lib/server/` — SvelteKit refuses to
 * ship anything from there to the client.
 *
 * `inferAdditionalFields` is spelled out rather than inferred from `typeof auth`: that would
 * reach across the server boundary for a type, and the explicit shape costs three lines.
 */
export const authClient = createAuthClient({
	plugins: [
		adminClient({ ac, roles }),
		twoFactorClient(),
		inferAdditionalFields({
			// Mirrors the server: optional, so sign-up does not demand a consent decision as a
			// precondition to having an account.
			user: { marketingOptIn: { type: 'boolean', required: false } }
		})
	]
});

export const { signIn, signOut, signUp, useSession } = authClient;
