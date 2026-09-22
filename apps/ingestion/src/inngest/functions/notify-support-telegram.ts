import { EVENTS } from '@teggrouter/shared';
import type { Drivers } from '../../drivers';
import { log } from '../../log';
import type { InngestClient } from '../client';

/**
 * The three support events §3.3 wires from the web app: a ticket opened, a customer reply,
 * or a moderator's report. One function, three triggers, because all three reduce to the
 * same action — tell staff something needs a look.
 *
 * Plain text, **no `parse_mode`**: `subject` and `body_preview` are user-written, and
 * interpreting them as Markdown/HTML would let a ticket subject break formatting or, on
 * Telegram's HTML mode, be treated as markup at all. `telegramDriver.send` already sends
 * without one; this file just never gives it a reason to.
 */
export function createNotifySupportTelegram(client: InngestClient, drivers: Drivers) {
	return client.createFunction(
		{
			id: 'notify-support-telegram',
			retries: 2,
			triggers: [
				{ event: EVENTS.supportTicketCreated.name },
				{ event: EVENTS.supportMessageCreated.name },
				{ event: EVENTS.supportTicketEscalated.name }
			]
		},
		async ({ event }) => {
			let text: string;

			switch (event.name) {
				case EVENTS.supportTicketCreated.name:
					text = `New support ticket from ${event.data.user_email}: "${event.data.subject}"\n${event.data.body_preview}`;
					break;
				case EVENTS.supportMessageCreated.name:
					text = `New reply on "${event.data.subject}" from ${event.data.user_email}:\n${event.data.body_preview}`;
					break;
				case EVENTS.supportTicketEscalated.name:
					text = `Ticket escalated for review: "${event.data.subject}" (reported by ${event.data.escalated_by})`;
					break;
				default:
					// Unreachable given the triggers above, unless the registry grows a fourth
					// support event and this file is not updated alongside it.
					log.error('notify_support_telegram_unexpected_event', { name: event.name });
					return;
			}

			await drivers.telegram.send(text);
		}
	);
}
