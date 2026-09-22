import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export type EmailMessage = {
	to: string;
	subject: string;
	/** Plain text is the message. Every mail this product sends is short enough to need nothing else. */
	text: string;
};

export type EmailDriver = {
	readonly name: 'resend' | 'local';
	send(message: EmailMessage): Promise<void>;
};

/**
 * Writes the message to disk instead of sending it.
 *
 * This is what makes password reset buildable before Resend exists, and it has to be a file
 * rather than a log line: a reset link is the whole point of the mail, and a link that scrolls
 * past in a terminal is a link nobody can use. The path is printed so it can be opened.
 *
 * It is also the reason the reset flow can be tested end to end — the suite reads the file.
 */
function localDriver(directory: string): EmailDriver {
	return {
		name: 'local',
		async send(message) {
			await mkdir(directory, { recursive: true });

			// The address is in the body, not the filename: a filename is the part that ends up in
			// a screenshot or a shell history, and it does not need to carry someone's address.
			const path = join(directory, `${randomUUID()}.txt`);
			const body = `To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`;

			await writeFile(path, body, 'utf8');
			console.info(`[email:local] ${message.subject} -> ${path}`);
		}
	};
}

function resendDriver(apiKey: string, from: string): EmailDriver {
	return {
		name: 'resend',
		async send(message) {
			const response = await fetch('https://api.resend.com/emails', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					authorization: `Bearer ${apiKey}`
				},
				body: JSON.stringify({
					from,
					to: [message.to],
					subject: message.subject,
					text: message.text
				}),
				signal: AbortSignal.timeout(10_000)
			});

			if (!response.ok) {
				// The body can echo the request, which contains the recipient and the reset link.
				// Only the status travels into the log.
				throw new Error(`Resend responded ${response.status}`);
			}
		}
	};
}

/** Same rule as payments and the gateway: the real driver appears when its credentials do. */
export function emailDriver(
	apiKey: string | undefined,
	from: string | undefined,
	localDir: string
): EmailDriver {
	return apiKey && from ? resendDriver(apiKey, from) : localDriver(localDir);
}
