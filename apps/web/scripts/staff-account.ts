/**
 * Creating an account out of band.
 *
 * `role` is deliberately rejected as request input (§6.1) — that rejection is what stops anyone
 * from signing themselves up as an admin — so the first staff account, and every one the e2e
 * suite needs, has to be made here instead.
 *
 * This runs outside Vite and therefore cannot import the app's auth instance: that module reads
 * `$app/env/private`, which only exists inside a Vite process. It builds its own better-auth over
 * the same database. Password hashing is better-auth's default and does not depend on the secret,
 * so an account created here is one the app accepts.
 */
import { betterAuth } from 'better-auth/minimal';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { createDb, eq, schema, user, userBilling } from '@teggrouter/db';

export type StaffRole = 'admin' | 'moderator';

/** `null` makes an ordinary account — useful to the e2e suite, which needs targets as well as staff. */
export type AccountRole = StaffRole | null;

export type AccountInput = {
	email: string;
	password: string;
	name: string;
	role: AccountRole;
	databaseUrl: string;
	secret: string;
	baseURL?: string;
};

export type AccountResult = { userId: string; created: boolean };

export async function ensureAccount(input: AccountInput): Promise<AccountResult> {
	const db = createDb(input.databaseUrl);

	const auth = betterAuth({
		baseURL: input.baseURL ?? 'http://localhost:5173',
		secret: input.secret,
		database: drizzleAdapter(db, { provider: 'pg', schema }),
		emailAndPassword: { enabled: true }
	});

	const [existing] = await db
		.select({ id: user.id })
		.from(user)
		.where(eq(user.email, input.email))
		.limit(1);

	let userId: string;
	let created = false;

	if (existing) {
		userId = existing.id;
	} else {
		const result = await auth.api.signUpEmail({
			body: { name: input.name, email: input.email, password: input.password }
		});
		userId = result.user.id;
		created = true;
	}

	await db.update(user).set({ role: input.role }).where(eq(user.id, userId));

	// The app's `databaseHooks.user.create.after` belongs to its own auth instance, not this one,
	// so the billing row every account is supposed to have would be missing for exactly this one.
	await db.insert(userBilling).values({ userId }).onConflictDoNothing();

	return { userId, created };
}
