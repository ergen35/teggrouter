import { numeric, timestamp } from 'drizzle-orm/pg-core';

/**
 * A credit amount. One credit is stored as one credit — `6500.000000`, not a scaled
 * integer. Never a float (§5): a request can cost 0.15 credits, and scale 6 leaves room
 * for costs finer than that rather than rounding them to zero.
 *
 * Drizzle returns `numeric` as a string. Arithmetic belongs in SQL
 * (`balance = balance - $1`, which is also what makes concurrent debits safe) or in
 * `decimal.js` — never in a JS number.
 */
export const credits = (name: string) => numeric(name, { precision: 20, scale: 6 });

/**
 * A timestamp we own, always with its zone.
 *
 * The four better-auth tables use plain `timestamp` because their file is generated and
 * we do not choose. Everything else here is `timestamptz` — billing data without a zone
 * is a worse problem than a database with two styles.
 */
export const tstz = (name: string) => timestamp(name, { withTimezone: true });
