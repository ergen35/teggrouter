import { emailDriver, type EmailDriver } from '@teggrouter/shared/email';
import { telegramDriver, type TelegramDriver } from '@teggrouter/shared/telegram';
import type { Env } from './env';

export type Drivers = {
	email: EmailDriver;
	telegram: TelegramDriver;
	/** No driver object — `dodo-webhook.ts` builds its own `Webhook` from the raw secret,
	 * since verifying a signature is the entire integration on this side. This is just
	 * whether that secret is configured, which is all the boot summary needs to know. */
	dodoConfigured: boolean;
};

export function createDrivers(env: Env): Drivers {
	return {
		email: emailDriver(env.RESEND_API_KEY, env.EMAIL_FROM, env.LOCAL_MAIL_DIR),
		telegram: telegramDriver(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_STAFF_CHAT_ID, env.LOCAL_TELEGRAM_FILE),
		dodoConfigured: Boolean(env.DODO_PAYMENTS_WEBHOOK_KEY)
	};
}

/**
 * One line at boot naming every driver's real mode. A production deploy with a forgotten
 * secret shows up here, in the first line of the log, rather than in the silence of a
 * notification that never arrives.
 */
export function summarizeDrivers(drivers: Drivers, env: Env): string {
	const parts = [
		`email=${drivers.email.name}`,
		`telegram=${drivers.telegram.name}`,
		`dodo=${drivers.dodoConfigured ? 'configured' : 'disabled'}`,
		`inngest=${env.INNGEST_DEV ? 'dev' : 'cloud'}`
	];
	return parts.join(' ');
}
