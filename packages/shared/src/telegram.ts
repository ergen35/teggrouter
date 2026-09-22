import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export type TelegramDriver = {
	readonly name: 'telegram' | 'local';
	/**
	 * Sends one notification to the staff channel.
	 *
	 * Plain text, never Markdown or HTML. Most of what this carries is user-authored — a
	 * ticket subject, a message preview — and Telegram's parse modes reject a message with
	 * an unbalanced `*` or `_`. A subject nobody can send is a notification the staff never
	 * gets, about the ticket most likely to need them.
	 */
	send(text: string): Promise<void>;
};

/**
 * Appends the message to a file instead of sending it.
 *
 * The file matters for the same reason the local mail driver's does: a notification that
 * only scrolls past in a terminal cannot be asserted on, and the alerting paths of §8.5 are
 * exactly the ones nobody exercises by hand.
 */
function localDriver(path: string): TelegramDriver {
	return {
		name: 'local',
		async send(text) {
			await mkdir(dirname(path), { recursive: true });
			await appendFile(path, `${new Date().toISOString()} ${text.replace(/\n/g, '\\n')}\n`, 'utf8');
			console.info(`[telegram:local] ${text.split('\n')[0]} -> ${path}`);
		}
	};
}

function botDriver(botToken: string, chatId: string): TelegramDriver {
	return {
		name: 'telegram',
		async send(text) {
			const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				// No `parse_mode`, and link previews off: a ticket preview should not make the
				// channel fetch whatever URL a user happened to paste.
				body: JSON.stringify({
					chat_id: chatId,
					text,
					disable_web_page_preview: true
				}),
				signal: AbortSignal.timeout(10_000)
			});

			if (!response.ok) {
				// The body echoes the message, which carries user content. Only the status is logged,
				// and the URL itself carries the bot token, so it is never included either.
				throw new Error(`Telegram responded ${response.status}`);
			}
		}
	};
}

/** Same rule as mail, payments and the gateway: the real driver appears when its credentials do. */
export function telegramDriver(
	botToken: string | undefined,
	chatId: string | undefined,
	localPath: string
): TelegramDriver {
	return botToken && chatId ? botDriver(botToken, chatId) : localDriver(localPath);
}
