import { z } from 'zod';

/**
 * Every variable is validated at boot, not at the first request that needs it — the same
 * posture as `apps/web/src/env.ts`, reimplemented in plain Zod because this service has no
 * SvelteKit to supply `defineEnvVars`.
 *
 * Two conditional requirements, both enforced in `superRefine` rather than with `.default()`
 * (§3.2 of the plan bans `.default()`/`.transform()`/`.coerce` on the *event* schemas so the
 * two sides of the bus can't silently disagree — the same reasoning doesn't apply to process
 * env, which has exactly one reader, but the *conditional* shape still matters here):
 *
 * - Outside `INNGEST_DEV`, a Cloud deployment needs its own event/signing keys — the local
 *   dev server accepts unsigned requests and needs neither.
 * - In production, `PROVIDER_HEALTH_URL` is required — `check-provider-health` (§8.1ter) has
 *   nothing to poll without it. It stays optional otherwise so this service can boot before
 *   the provider is provisioned.
 */
const schema = z
	.object({
		NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
		PORT: z
			.string()
			.optional()
			.transform((value) => (value ? Number(value) : 3001))
			.pipe(z.number().int().positive()),

		/** The app database — shared with `apps/web`, migrated by it, never by this service. */
		DATABASE_URL: z.string().url(),
		/**
		 * LiteLLM's own database (§2), read-only from here. Distinct from `DATABASE_URL` — see
		 * `litellm-proxy/config.yaml`'s `LITELLM_PROXY_DATABASE_URL`, which is the same
		 * physical database under the name *that* process uses for it.
		 */
		LITELLM_DATABASE_URL: z.string().url(),

		/**
		 * Public URL of the web app — the only use is the `/credits/buy` link in the
		 * low-balance email (§8.6). Required rather than optional: the alternative is a
		 * transactional email with a broken link, which is worse than failing at boot.
		 */
		ORIGIN: z.string().url(),

		/**
		 * Bearer secret `custom_callbacks.py` presents on `/litellm/usage` and
		 * `/litellm/alerts` — the same value as `.env.litellm`'s `INGESTION_USAGE_TOKEN`.
		 * Compared with `timingSafeEqual`, never with `===` (§8.4).
		 */
		INGESTION_USAGE_TOKEN: z.string().min(32),

		/**
		 * `true` for `inngest dev` (unsigned, discovered by URL); unset/false for Inngest
		 * Cloud, which needs the two keys below. Read as a literal `"1"`, not coerced — an
		 * env var of `"false"` must not evaluate truthy, which is what `z.coerce.boolean()`
		 * would do to any non-empty string.
		 */
		INNGEST_DEV: z
			.string()
			.optional()
			.transform((value) => value === '1' || value === 'true'),
		INNGEST_EVENT_KEY: z.string().min(1).optional(),
		INNGEST_SIGNING_KEY: z.string().min(1).optional(),
		/**
		 * Origin of the self-hosted Inngest server (`http://inngest:8288` on the compose network, §12). One variable covers both directions — the SDK resolves event sending and function registration from the same base, and `inngest start` answers both on one port. **Unset means Inngest Cloud**, which is a silent misdirection rather than an error: events 401 and functions register against api.inngest.com, so nothing ever runs. Optional only so a real Cloud deployment stays possible.
		 */
		INNGEST_BASE_URL: z.string().url().optional(),

		/**
		 * The provider's own health/status endpoint. **Never logged, never included in an
		 * alert body** — like `PROVIDER_API_BASE` in `.env.litellm`, it names the provider
		 * (§8.1ter).
		 */
		PROVIDER_HEALTH_URL: z.string().url().optional(),

		/**
		 * The provider's own API, called directly by `check-provider-catalogue` (§3.6) —
		 * **not** through LiteLLM, which only ever reflects `config.yaml`. The same value as
		 * `.env.litellm`'s `PROVIDER_API_BASE`, duplicated into this service's own env rather
		 * than shared across the two gitignored files. **Never logged, never included in an
		 * alert body** — same rule as `PROVIDER_HEALTH_URL`. Model ids, unlike the URL, are
		 * not provider-identifying (§8.1ter) and do appear in the catalogue-diff alert.
		 */
		PROVIDER_API_BASE: z.string().url().optional(),
		/** The provider's own API key, read-only use against `/models`. Never logged. */
		PROVIDER_API_KEY: z.string().min(1).optional(),

		RESEND_API_KEY: z.string().min(1).optional(),
		EMAIL_FROM: z.string().min(1).optional(),
		LOCAL_MAIL_DIR: z.string().min(1).default('.mail'),

		TELEGRAM_BOT_TOKEN: z.string().min(1).optional(),
		TELEGRAM_STAFF_CHAT_ID: z.string().min(1).optional(),
		LOCAL_TELEGRAM_FILE: z.string().min(1).default('.telegram/messages.log'),

		/**
		 * The Standard Webhooks signing secret (`whsec_…`), not an API key — verifying a
		 * signature needs no credential beyond it (§3.5). Without it, `dodo-webhook.ts`
		 * returns 503 rather than constructing a `Webhook` from nothing.
		 */
		DODO_PAYMENTS_WEBHOOK_KEY: z.string().min(1).optional()
	})
	.superRefine((value, ctx) => {
		if (!value.INNGEST_DEV) {
			if (!value.INNGEST_EVENT_KEY) {
				ctx.addIssue({
					code: 'custom',
					path: ['INNGEST_EVENT_KEY'],
					message: 'Required outside INNGEST_DEV (Inngest Cloud needs an event key).'
				});
			}
			if (!value.INNGEST_SIGNING_KEY) {
				ctx.addIssue({
					code: 'custom',
					path: ['INNGEST_SIGNING_KEY'],
					message: 'Required outside INNGEST_DEV (Inngest Cloud signs its requests).'
				});
			}
		}
		if (value.NODE_ENV === 'production' && !value.PROVIDER_HEALTH_URL) {
			ctx.addIssue({
				code: 'custom',
				path: ['PROVIDER_HEALTH_URL'],
				message: 'Required in production — check-provider-health has nothing to poll without it.'
			});
		}
	});

export type Env = z.infer<typeof schema>;

/**
 * Parses and validates `source` (defaulting to `Bun.env`), throwing with every failing
 * variable named at once rather than one at a time across successive boots.
 */
export function loadEnv(source: Record<string, string | undefined> = Bun.env): Env {
	const result = schema.safeParse(source);
	if (!result.success) {
		const issues = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
		throw new Error(`Invalid environment:\n${issues.join('\n')}`);
	}
	return result.data;
}
