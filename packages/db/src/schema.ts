/**
 * The single schema entry point: `drizzle.config.ts` points here, and the re-export of
 * `auth.schema` below is the one place where better-auth and drizzle-kit agree on the
 * same tables.
 *
 * `auth.schema.ts` is generated — never edit it. Everything under `./schema/` is ours.
 */
export * from './auth.schema';

export * from './schema/billing';
export * from './schema/credits';
export * from './schema/usage';
export * from './schema/models';
export * from './schema/support';
export * from './schema/notifications';
