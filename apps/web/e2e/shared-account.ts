import { fileURLToPath } from 'node:url';

/** Where `auth.setup.ts` writes the shared session, and where the `user` project reads it. */
export const STORAGE_STATE = fileURLToPath(new URL('./.auth/user.json', import.meta.url));
export const ADMIN_STATE = fileURLToPath(new URL('./.auth/admin.json', import.meta.url));
export const MODERATOR_STATE = fileURLToPath(new URL('./.auth/moderator.json', import.meta.url));

/**
 * One account per run, not one per suite.
 *
 * The address is derived from a run identifier so a re-run never collides with the previous
 * one, and every address ends in `.test` — reserved by RFC 2606 — so the teardown can delete
 * them all without ever touching a real account.
 */
export function sharedAccount() {
	return {
		name: 'Shared Account',
		email: `e2e-shared-${runId()}@example.test`,
		password: 'An-Adequate-Passw0rd'
	};
}

function runId() {
	return process.env.E2E_RUN_ID ?? String(Date.now());
}

/**
 * The two staff accounts, minted straight into the database rather than through sign-up.
 *
 * `role` is rejected as request input, so there is no HTTP path to a staff account at all — and
 * going in-process also sidesteps the three-sign-ups-per-ten-seconds limit that shapes the rest
 * of this suite. Passwords are over twelve characters because `ensureStaffAccount` refuses
 * shorter ones, which is a rule worth keeping true in the tests too.
 */
/**
 * A plain account for the admin suite to act on.
 *
 * Its own, rather than the shared one: the adjustment test moves a balance, and the credits test
 * in the `user` project asserts that balance to the credit. The two projects run at the same
 * time, so sharing an account would make each one fail depending on which got there first.
 */
export function adminTargetAccount() {
	return {
		name: 'Adjustment Target',
		email: `e2e-target-${runId()}@example.test`,
		password: 'An-Adequate-Target-Passw0rd',
		role: null
	};
}

export function staffAccount(role: 'admin' | 'moderator') {
	return {
		name: role === 'admin' ? 'E2E Administrator' : 'E2E Moderator',
		email: `e2e-${role}-${runId()}@example.test`,
		password: 'An-Adequate-Staff-Passw0rd',
		role
	};
}
