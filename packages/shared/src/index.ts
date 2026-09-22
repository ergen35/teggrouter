/**
 * `@teggrouter/shared` — what the web app, the ingestion service and the schema package all
 * need to agree on.
 *
 * This entry point is **safe to import in a browser bundle**: constants, the pricing
 * function, the packs and the event contracts, none of which touch Node builtins. That is
 * why it matters — the admin profitability screen evaluates a grid in the browser on every
 * keystroke and the server revalidates the same grid with the same code, and two
 * implementations would drift on the only numbers that decide whether the platform makes
 * money.
 *
 * The server-only drivers live behind their own subpaths, because they import `node:fs`:
 *
 * ```ts
 * import { emailDriver } from '@teggrouter/shared/email';
 * import { telegramDriver } from '@teggrouter/shared/telegram';
 * ```
 */

export * from './constants';
export * from './pricing';
export * from './packs';
export * from './events';
