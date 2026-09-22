import { EVENTS } from '@teggrouter/shared';
import type { Drivers } from '../../drivers';
import { log } from '../../log';
import type { InngestClient } from '../client';
import { logRunContext } from '../logging';

/**
 * The three support events §3.3 wires from the web app: a ticket opened, a customer reply,
 * or a moderator's report. One function, three triggers, because all three reduce to the
 * same action — tell staff something needs a look.
 *
 * Plain text, **no `parse_mode`**: `subject` and `body_preview` are user-written, and
 * interpreting them as Markdown/HTML would let a ticket subject break formatting or, on
 * Telegram's HTML mode, be treated as markup at all. `telegramDriver.send` already sends
 * without one; this file just never gives it a reason to.
 *
 * `event.data` is typed `BasicDataAny` here (measured: a `createFunction` trigger does not
 * narrow it to the registered event's schema, even when the trigger's event name matches one
 * exactly) — each branch below re-validates against the real schema rather than trusting a
 * type the compiler cannot actually check, the same posture `alert-on-function-failure.ts`
 * already takes for the one internal event the SDK leaves untyped by design.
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
		async ({ event, runId, attempt }) => {
			logRunContext('notify-support-telegram', runId, attempt);

			let text: string;

			switch (event.name) {
				case EVENTS.supportTicketCreated.name: {
					const parsed = EVENTS.supportTicketCreated.schema.safeParse(event.data);
					if (!parsed.success) {
						log.error('notify_support_telegram_unparseable', { name: event.name, issues: parsed.error.issues });
						return;
					}
					text = `New support ticket from ${parsed.data.user_email}: "${parsed.data.subject}"\n${parsed.data.body_preview}`;
					break;
				}
				case EVENTS.supportMessageCreated.name: {
					const parsed = EVENTS.supportMessageCreated.schema.safeParse(event.data);
					if (!parsed.success) {
						log.error('notify_support_telegram_unparseable', { name: event.name, issues: parsed.error.issues });
						return;
					}
					text = `New reply on "${parsed.data.subject}" from ${parsed.data.user_email}:\n${parsed.data.body_preview}`;
					break;
				}
				case EVENTS.supportTicketEscalated.name: {
					const parsed = EVENTS.supportTicketEscalated.schema.safeParse(event.data);
					if (!parsed.success) {
						log.error('notify_support_telegram_unparseable', { name: event.name, issues: parsed.error.issues });
						return;
					}
					text = `Ticket escalated for review: "${parsed.data.subject}" (reported by ${parsed.data.escalated_by})`;
					break;
				}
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
