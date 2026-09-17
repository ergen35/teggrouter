/** Removes everything `seed.ts` wrote. Leaves accounts, billing and usage untouched. */
import { createDb } from './index';
import { models, modelDocs, modelHealthChecks } from './schema/models';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

const db = createDb(url);
await db.delete(modelHealthChecks);
await db.delete(modelDocs);
await db.delete(models);
console.log('Demonstration data removed.');
process.exit(0);
