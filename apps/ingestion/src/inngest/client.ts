import { Inngest, eventType } from 'inngest';
import { EVENTS } from '@teggrouter/shared';
import type { Env } from '../env';
import { InngestRunContextLogging } from './logging';

/**
 * One `eventType()` per entry in `@teggrouter/shared`'s `EVENTS` registry. That package holds
 * the names and Zod schemas without importing `inngest` itself (its own header explains why:
 * a second copy of the SDK in this package's `node_modules` would make a client built from
 * one copy reject a type from the other) — wiring them into the SDK's own type is this file's
 * one job, ten lines, same shape on the web app's side once Étape 3.3 builds it there.
 */
export const eventTypes = {
	requestCompleted: eventType(EVENTS.requestCompleted.name, { schema: EVENTS.requestCompleted.schema }),
	paymentSucceeded: eventType(EVENTS.paymentSucceeded.name, { schema: EVENTS.paymentSucceeded.schema }),
	paymentFailed: eventType(EVENTS.paymentFailed.name, { schema: EVENTS.paymentFailed.schema }),
	creditBalanceLow: eventType(EVENTS.creditBalanceLow.name, { schema: EVENTS.creditBalanceLow.schema }),
	supportTicketCreated: eventType(EVENTS.supportTicketCreated.name, {
		schema: EVENTS.supportTicketCreated.schema
	}),
	supportMessageCreated: eventType(EVENTS.supportMessageCreated.name, {
		schema: EVENTS.supportMessageCreated.schema
	}),
	supportTicketEscalated: eventType(EVENTS.supportTicketEscalated.name, {
		schema: EVENTS.supportTicketEscalated.schema
	}),
	providerUnhealthy: eventType(EVENTS.providerUnhealthy.name, { schema: EVENTS.providerUnhealthy.schema }),
	providerRecovered: eventType(EVENTS.providerRecovered.name, { schema: EVENTS.providerRecovered.schema })
} as const;

/**
 * Never change this. It is how Inngest Cloud identifies which app a function belongs to;
 * renaming it splits history and in-flight runs across two apps instead of continuing the
 * one that exists. `inngest/function.failed`'s `function_id` is this id, a hyphen, and the
 * function's own id (measured live — see `alert-on-function-failure.ts`), so anything that
 * needs to recognise one specific function by that field depends on this string too.
 */
export const INNGEST_APP_ID = 'teggrouter-ingestion';

export function createInngestClient(env: Env) {
	return new Inngest({
		id: INNGEST_APP_ID,
		isDev: env.INNGEST_DEV,
		/*
		 * Aims both halves of the SDK at the self-hosted `inngest start` container: event
		 * sending and — the one that matters more here — function registration. Left undefined
		 * this service registers its functions against api.inngest.com, while the self-hosted
		 * server's own `--sdk-url` probe still reaches `/api/inngest` and reports the app as
		 * reachable. Nothing errors; no function ever runs.
		 */
		baseUrl: env.INNGEST_BASE_URL,
		eventKey: env.INNGEST_EVENT_KEY,
		signingKey: env.INNGEST_SIGNING_KEY,
		events: Object.values(eventTypes),
		// A class, not an instance: the SDK instantiates one per request. See `./logging`.
		middleware: [InngestRunContextLogging]
	});
}

export type InngestClient = ReturnType<typeof createInngestClient>;
