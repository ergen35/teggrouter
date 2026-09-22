import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { INITIAL_GRID, pricingGridSchema } from './shared';

const migrationsDir = fileURLToPath(new URL('../migrations', import.meta.url));

async function read(name: string) {
	return readFile(`${migrationsDir}/${name}`, 'utf8');
}

describe('the initial pricing grid', () => {
	/**
	 * Migration 0003 writes the grid as SQL literals, and `INITIAL_GRID` declares the same
	 * values in TypeScript. Nothing in the type system connects the two: a tier edited in one
	 * place and not the other produces a database that prices requests differently from every
	 * test that passes. This is the connection.
	 */
	it('is written into 0003 exactly as @teggrouter/shared declares it', async () => {
		const sql = await read('0003_billing_foundation.sql');
		const insert = sql.slice(sql.indexOf('INSERT INTO "billing_pricing"'));

		const literals = [...insert.matchAll(/'(\[[^']*\]|\d+(?:\.\d+)?)'(?:::jsonb)?/g)].map(
			(match) => match[1]!
		);
		const [rate, costTiers, saleTiers] = literals;

		expect(rate).toBe(INITIAL_GRID.caurisPerUsd);
		expect(JSON.parse(costTiers!)).toEqual(INITIAL_GRID.costTiers);
		expect(JSON.parse(saleTiers!)).toEqual(INITIAL_GRID.saleTiers);
	});

	it('is a grid the pricing code would accept', async () => {
		// The row lands before any validation runs over it, so the shape is checked here
		// instead. A grid the ingestion refuses is a platform that bills nothing.
		expect(pricingGridSchema.safeParse(INITIAL_GRID).success).toBe(true);
	});
});

describe('the migration journal', () => {
	it('lists every .sql file on disk, in order', async () => {
		const journal = JSON.parse(await read('meta/_journal.json')) as {
			entries: { idx: number; tag: string }[];
		};
		const onDisk = (await readdir(migrationsDir))
			.filter((name) => name.endsWith('.sql'))
			.sort();

		// A file drizzle-kit did not record is a file that never runs — and the failure shows up
		// as a missing column in production, not as an error here.
		expect(journal.entries.map((entry) => `${entry.tag}.sql`)).toEqual(onDisk);
		expect(journal.entries.map((entry) => entry.idx)).toEqual(
			journal.entries.map((_, index) => index)
		);
	});
});
