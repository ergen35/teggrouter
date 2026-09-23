import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { requireEnv } from './e2e/env';
import { ADMIN_STATE, MODERATOR_STATE, STORAGE_STATE } from './e2e/shared-account';

export default defineConfig({
	webServer: {
		/*
		 * `node build`, not `vite preview`.
		 *
		 * The two are not the same server, and the difference has already cost this project once:
		 * every `/api/auth/*` path returned 404 in a production build while working perfectly in
		 * dev, and nothing in the suite could see it. adapter-node is what the deployment runs, so
		 * it is what the suite runs — it applies BODY_SIZE_LIMIT, resolves ORIGIN and reads the
		 * address headers the way production does.
		 */
		command: 'npm run build && node build',
		port: 4173,
		// The built server runs from its bundle, where the package-relative migrations path no
		// longer resolves. A real deployment sets this variable the same way.
		env: {
			/*
			 * Passed explicitly because `node build` does not read `.env` — that was Vite, and
			 * losing it is the first thing this switch surfaced. A deployment supplies these the
			 * same way, from systemd or the container, so the suite now fails for the same reason
			 * production would rather than quietly inheriting them.
			 */
			DATABASE_URL: requireEnv('DATABASE_URL'),
			BETTER_AUTH_SECRET: requireEnv('BETTER_AUTH_SECRET'),
			DB_MIGRATIONS_DIR: fileURLToPath(new URL('../../packages/db/migrations', import.meta.url)),
			// better-auth rejects a request whose Origin does not match its baseURL, and the
			// baseURL is ORIGIN. Leaving the development value here makes every sign-in in the
			// suite fail CSRF for a reason that has nothing to do with the code under test.
			ORIGIN: 'http://localhost:4173',
			PORT: '4173',
			// adapter-node refuses a body over 512kb by default, which is smaller than one
			// attachment. `vite preview` never applied that limit, so this is a rule the suite
			// could not exercise until it started running the real server.
			BODY_SIZE_LIMIT: '16M',
			/*
			 * Without this every form in the app returns 403 in production, and only in production.
			 *
			 * Kit refuses a non-GET remote request whose `Origin` header does not equal
			 * `url.origin`, and that check is skipped in dev and in `vite preview`. adapter-node 6
			 * builds `url.origin` from `kit.paths.origin` baked in at BUILD time — the `ORIGIN`
			 * environment variable does not configure it any more — and with none baked in it falls
			 * back to the request headers, where the protocol defaults to `https`. A browser on
			 * `http://localhost:4173` therefore looks cross-site to itself.
			 *
			 * Naming the protocol header is what production needs anyway: deployments/nginx.conf
			 * sets `x-forwarded-proto` explicitly, so the same setting makes the deployment
			 * resolve its own origin. The suite sends the header itself (see `use` below) because
			 * nothing proxies it here.
			 */
			PROTOCOL_HEADER: 'x-forwarded-proto',
			// One identifier for the whole run, so the setup projects and the teardown agree on
			// which accounts belong to it.
			E2E_RUN_ID: String(Date.now())
		}
	},
	testMatch: '**/*.e2e.{ts,js}',
	// Standing in for the reverse proxy that sets this in production.
	use: { extraHTTPHeaders: { 'x-forwarded-proto': 'http' } },
	/*
	 * Ten seconds, not the default five. The suite now runs six projects against one preview
	 * server, and a form submission that returns in well under a second on its own can take
	 * longer than five under that load — which shows up as a redirect that "never happened"
	 * rather than as a slow one. Raised deliberately after a test that passes alone failed in
	 * the full run; it buys patience, not tolerance for a broken assertion.
	 */
	expect: { timeout: 10_000 },
	/*
	 * Three projects rather than one, because sign-up is rate limited to three attempts per ten
	 * seconds per address and every worker comes from 127.0.0.1. `setup` registers one account
	 * and saves its cookies; `user` reuses them and never signs up at all. Only `anon` — the
	 * public pages and the sign-up flow itself — starts from a blank browser.
	 */
	projects: [
		{ name: 'setup', testMatch: /e2e\/auth\.setup\.ts/ },
		{ name: 'anon', testMatch: /src\/routes\/\((auth|marketing)\)\/.*\.e2e\.ts/ },
		{
			name: 'user',
			testMatch: /src\/routes\/\(app\)\/.*\.e2e\.ts/,
			dependencies: ['setup'],
			use: { storageState: STORAGE_STATE }
		},
		/*
		 * Staff get their own setup because their accounts cannot be made over HTTP at all —
		 * `role` is rejected as request input — and because each one has to go through TOTP
		 * enrolment before any admin page opens.
		 */
		{ name: 'staff-setup', testMatch: /e2e\/staff\.setup\.ts/ },
		{
			name: 'admin',
			testMatch: /src\/routes\/\(admin\)\/.*\.admin\.e2e\.ts/,
			// Also `setup`: the credit-adjustment test adjusts the shared account's balance.
			dependencies: ['setup', 'staff-setup'],
			use: { storageState: ADMIN_STATE }
		},
		{
			name: 'moderator',
			testMatch: /src\/routes\/\(admin\)\/.*\.moderator\.e2e\.ts/,
			dependencies: ['staff-setup'],
			use: { storageState: MODERATOR_STATE }
		}
	],
	// Every run creates accounts; this is what stops them piling up.
	globalTeardown: './e2e/teardown.ts'
});
