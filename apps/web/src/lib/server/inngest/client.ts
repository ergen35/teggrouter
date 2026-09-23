import { Inngest, eventType } from 'inngest';
import { EVENTS } from '@teggrouter/shared';
import { INNGEST_BASE_URL, INNGEST_DEV, INNGEST_EVENT_KEY } from '$app/env/private';

/**
 * The three support events, the only ones this app emits — `payment/*`, `litellm/*` and
 * `provider/*` are sent by the ingestion service (Étape 3.4/3.5/3.6), which is where their
 * source data actually lives. A second `eventType()` per contract, same as
 * `apps/ingestion/src/inngest/client.ts` — that file's own header explains why this is not
 * shared code: a copy of the `inngest` package per app, so a client built from one cannot be
 * handed a type from the other.
 */
const eventTypes = {
	supportTicketCreated: eventType(EVENTS.supportTicketCreated.name, {
		schema: EVENTS.supportTicketCreated.schema
	}),
	supportMessageCreated: eventType(EVENTS.supportMessageCreated.name, {
		schema: EVENTS.supportMessageCreated.schema
	}),
	supportTicketEscalated: eventType(EVENTS.supportTicketEscalated.name, {
		schema: EVENTS.supportTicketEscalated.schema
	})
} as const;

/**
 * This app never calls `serve()` — it only sends events, never runs a function — so it needs
 * no signing key, and no app id that matters to Inngest's own tooling (nothing syncs
 * functions under it). `isDev` mirrors the same "read as a literal, don't coerce" rule as
 * `apps/ingestion/src/env.ts`: an env var of `"false"` must not evaluate truthy.
 *
 * `baseUrl` is what aims this at the self-hosted server in production. Left undefined the SDK
 * defaults to Inngest Cloud, where an event key minted by our own `inngest start` is unknown
 * — every send 401s, and `send()` below deliberately swallows that, so the support events
 * would disappear with nothing but a console line to show for it.
 */
const client = new Inngest({
	id: 'teggrouter-web',
	isDev: INNGEST_DEV === '1' || INNGEST_DEV === 'true',
	baseUrl: INNGEST_BASE_URL,
	eventKey: INNGEST_EVENT_KEY,
	events: Object.values(eventTypes)
});

type EventTypes = typeof eventTypes;

/**
 * Catches and logs rather than throwing. A ticket opening, a reply being saved, or an
 * escalation being recorded must never fail because the bus is unreachable or
 * misconfigured — the row is already committed by the time this runs, and the alternative
 * to swallowing the error is telling the person their own action failed when it in fact
 * succeeded.
 *
 * Generic only over the already-built payload, not over `key` and `data` together: TypeScript
 * cannot verify inside a generic function body that a `data` typed via `EventTypes[K]`
 * matches the `.create()` overload selected by a still-generic `K` (a known limitation of
 * generic indexed access), so each event gets its own thin, concretely-typed wrapper below
 * that calls `.create()` on one specific, non-generic member of `eventTypes` and hands this
 * helper the already-validated result.
 */
async function send<K extends keyof EventTypes>(
	key: K,
	payload: ReturnType<EventTypes[K]['create']>
): Promise<void> {
	try {
		await client.send(payload);
	} catch (err) {
		console.error(
			`[inngest] failed to send ${EVENTS[key].name}`,
			err instanceof Error ? err.message : err
		);
	}
}

export function emitSupportTicketCreated(
	data: Parameters<EventTypes['supportTicketCreated']['create']>[0],
	id: string
): Promise<void> {
	return send('supportTicketCreated', eventTypes.supportTicketCreated.create(data, { id }));
}

export function emitSupportMessageCreated(
	data: Parameters<EventTypes['supportMessageCreated']['create']>[0],
	id: string
): Promise<void> {
	return send('supportMessageCreated', eventTypes.supportMessageCreated.create(data, { id }));
}

export function emitSupportTicketEscalated(
	data: Parameters<EventTypes['supportTicketEscalated']['create']>[0],
	id: string
): Promise<void> {
	return send('supportTicketEscalated', eventTypes.supportTicketEscalated.create(data, { id }));
}
