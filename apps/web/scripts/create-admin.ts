/**
 * Creates the first admin account.
 *
 * Without this there is no way into `/admin` at all: staff sign in with a password, and `role` is
 * rejected as request input, so no amount of signing up through the UI produces an admin.
 *
 *   ADMIN_DEFAULT_EMAIL=you@example.com ADMIN_DEFAULT_PASSWORD='…' bun run create-admin
 *
 * Idempotent: run it again and it promotes the existing account rather than failing. It never
 * changes an existing password — recovering a lost one is a different job with different risks.
 */
import { ensureAccount, type StaffRole } from './staff-account';

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

const databaseUrl = process.env.DATABASE_URL;
const secret = process.env.BETTER_AUTH_SECRET;
const email = process.env.ADMIN_DEFAULT_EMAIL;
const password = process.env.ADMIN_DEFAULT_PASSWORD;
const name = process.env.ADMIN_DEFAULT_NAME ?? 'Administrator';
/*
 * Admin by default, but a moderator can be minted the same way. Not a convenience: the §6.2 role
 * split is the security property of the whole admin zone, and it cannot be verified without an
 * account that actually holds the weaker role.
 */
const role = process.env.ADMIN_DEFAULT_ROLE ?? 'admin';

if (!databaseUrl) fail('DATABASE_URL is not set.');
if (!secret) fail('BETTER_AUTH_SECRET is not set.');
if (!email) fail('ADMIN_DEFAULT_EMAIL is not set.');
if (!password) fail('ADMIN_DEFAULT_PASSWORD is not set.');

/*
 * This account can read every balance, adjust credits and ban people. A short password on it is
 * not a smaller version of the same risk — it is the whole platform behind one guess.
 */
if (password.length < 12) fail('ADMIN_DEFAULT_PASSWORD must be at least 12 characters.');
if (role !== 'admin' && role !== 'moderator') {
	fail(`ADMIN_DEFAULT_ROLE must be 'admin' or 'moderator', not '${role}'.`);
}

const { created } = await ensureAccount({
	email,
	password,
	name,
	role: role as StaffRole,
	databaseUrl,
	secret,
	baseURL: process.env.ORIGIN
});

console.log(created ? `Created ${email}.` : `Account already exists for ${email}.`);
console.log(`${email} is now ${role === 'admin' ? 'an admin' : 'a moderator'}.`);
console.log(
	'Sign in at /admin/login. Two-factor enrolment is required before anything else in the admin ' +
		'area opens, and this password should be changed immediately.'
);

process.exit(0);
