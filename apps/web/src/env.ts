import { defineEnvVars } from '@sveltejs/kit/env';
import { z } from 'zod';

/**
 * Every variable carries a `schema`, so an invalid value stops the app at boot rather than
 * at the first request that needs it (§11). All are private and dynamic: a value inlined at
 * build time would stop the same image from running in two environments.
 */
export const variables = defineEnvVars({
	DATABASE_URL: {
		description: 'Postgres connection string, shared with the ingestion service.',
		schema: z.string().url()
	},
	ORIGIN: {
		description:
			'Public URL of the app, e.g. `http://localhost:5173`. Consumed by adapter-node and by better-auth as its baseURL.',
		schema: z.string().url()
	},
	BETTER_AUTH_SECRET: {
		description: 'Secret used to sign tokens. 32 high-entropy characters in production.',
		schema: z.string().min(32)
	},
	GOOGLE_CLIENT_ID: {
		description:
			'Google OAuth client id. Optional: the Google provider is only registered when both Google variables are set, so the app boots without them and the sign-in page says so.',
		schema: z.string().min(1).optional()
	},
	DODO_PAYMENTS_API_KEY: {
		description:
			'DodoPayments secret key. Optional: without it the app uses a local payment driver that credits the account without taking money, so the buy flow can be exercised before a processor exists.',
		schema: z.string().min(1).optional()
	},
	DODO_PAYMENTS_ENVIRONMENT: {
		description:
			'`test_mode` or `live_mode`, passed straight to the DodoPayments SDK. Defaults to `test_mode` — the safer failure is a checkout that quietly stays in sandbox, not one that takes a real card by accident.',
		schema: z.enum(['test_mode', 'live_mode']).default('test_mode')
	},
	DODO_PRODUCT_ID_STARTER: {
		description:
			'DodoPayments product id for the "starter" pack ($25 / 8,000 credits), provisioned by hand in their dashboard (§8.7). Required only once DODO_PAYMENTS_API_KEY is set.',
		schema: z.string().min(1).optional()
	},
	DODO_PRODUCT_ID_STANDARD: {
		description:
			'DodoPayments product id for the "standard" pack ($60 / 20,000 credits). See DODO_PRODUCT_ID_STARTER.',
		schema: z.string().min(1).optional()
	},
	DODO_PRODUCT_ID_SCALE: {
		description:
			'DodoPayments product id for the "scale" pack ($100 / 34,000 credits). See DODO_PRODUCT_ID_STARTER.',
		schema: z.string().min(1).optional()
	},
	GOOGLE_CLIENT_SECRET: {
		description: 'Google OAuth client secret. See GOOGLE_CLIENT_ID.',
		schema: z.string().min(1).optional()
	},
	LITELLM_ADMIN_BASE_URL: {
		description:
			'Base URL of the LiteLLM proxy admin API, e.g. `https://internal-litellm`. Optional: without it (or without the key) the app issues placeholder API keys that authenticate against nothing, and says so on the page.',
		schema: z.string().url().optional()
	},
	LITELLM_ADMIN_API_KEY: {
		description:
			'LiteLLM master or admin key, used to mint and revoke per-user virtual keys. See LITELLM_ADMIN_BASE_URL.',
		schema: z.string().min(1).optional()
	},
	RESEND_API_KEY: {
		description:
			'Resend API key. Optional: without it (or without EMAIL_FROM) transactional mail is written to LOCAL_MAIL_DIR instead of sent, so password reset and address verification work before a mail provider exists.',
		schema: z.string().min(1).optional()
	},
	EMAIL_FROM: {
		description:
			'Sender address for transactional mail, e.g. `teggrouter <no-reply@teggrouter.com>`. Required alongside RESEND_API_KEY; without both, mail is written to disk.',
		schema: z.string().min(1).optional()
	},
	LOCAL_MAIL_DIR: {
		description:
			'Where the local mail driver writes messages it would otherwise send. Development only; defaults to `.mail` inside the app directory.',
		schema: z.string().min(1).optional()
	},
	R2_ACCOUNT_ID: {
		description:
			'Cloudflare R2 account id. Optional: without it, support attachments are stored on local disk under LOCAL_STORAGE_DIR so the upload path can be exercised before a bucket exists.',
		schema: z.string().min(1).optional()
	},
	LOCAL_STORAGE_DIR: {
		description:
			'Where the local storage driver keeps uploaded files. Development only; defaults to `.storage` inside the app directory.',
		schema: z.string().min(1).optional()
	},
	ADMIN_TOTP_ISSUER: {
		description:
			'Label shown beside a staff entry in an authenticator app. Defaulted rather than required: staff enrol on staging and on production, and two entries both reading `teggrouter` invite typing the wrong code with no way to tell them apart.',
		schema: z.string().min(1).default('teggrouter')
	},
	API_BASE_URL: {
		description:
			'The inference endpoint users point their editor at. Public: it is printed in the integration guides, on the model pages and on /api-keys. Defaulted so an existing environment keeps working without it.',
		public: true,
		schema: z.string().url().default('https://api.teggrouter.com/v1')
	},
	INNGEST_DEV: {
		description:
			'Set to "1" to send events to a local `inngest dev` server, which accepts them unsigned. Unset in production, where INNGEST_EVENT_KEY is read instead. Read as a literal string, not coerced — see the same variable in apps/ingestion/src/env.ts.',
		schema: z.string().min(1).optional()
	},
	INNGEST_EVENT_KEY: {
		description:
			'Inngest event key, used to send events (this app never runs a function, so it has no need of a signing key). Optional: without it and without INNGEST_DEV, `emit()` logs and drops every event rather than throwing — a ticket must not fail to open because the bus is down.',
		schema: z.string().min(1).optional()
	},
	INNGEST_BASE_URL: {
		description:
			'Origin of the self-hosted Inngest server (`http://inngest:8288` on the compose network, §12). One variable covers both directions — the SDK resolves event sending and function registration from the same base, and `inngest start` answers both on one port. **Unset means Inngest Cloud**, which is a silent misdirection rather than an error: events 401 and functions register against api.inngest.com, so nothing ever runs. Optional only so a real Cloud deployment stays possible.',
		schema: z.string().url().optional()
	},
	EVLOG_DRAIN_PATH: {
		description:
			"Directory the evlog file-system drain writes NDJSON wide events to. Defaulted to evlog's own default (`.evlog/logs`, relative to the process working directory) so local dev needs nothing set; a deployment points this at a bind-mounted, persistent path instead.",
		schema: z.string().min(1).default('.evlog/logs')
	}
});
