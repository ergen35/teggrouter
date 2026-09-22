import { sql, type SQL } from 'drizzle-orm';
import { numeric, timestamp, type AnyPgColumn } from 'drizzle-orm/pg-core';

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

/**
 * `column in ('a', 'b')`, as a CHECK constraint built from one of the `as const` tuples in
 * `@teggrouter/shared`.
 *
 * This is why there is not a single Postgres enum in the schema. An enum is a schema object:
 * adding a value is a migration, removing one is a rewrite, and the list of values ends up
 * written twice — once in the database, once in the TypeScript that has to narrow against
 * it — where the two quietly drift. Here the tuple is the only source; the constraint is
 * generated from it, and a value added to the tuple shows up as a migration on the next
 * `db:generate`.
 *
 * `sql.raw` is safe here and nowhere else: the values are our own compile-time constants,
 * never anything that came in over a request.
 */
export const oneOf = (column: AnyPgColumn, values: readonly string[]): SQL =>
	sql`${column} in (${sql.raw(values.map((value) => `'${value}'`).join(', '))})`;
