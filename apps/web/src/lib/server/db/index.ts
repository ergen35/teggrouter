import { createDb } from '@teggrouter/db';
import { DATABASE_URL } from '$app/env/private';

export const db = createDb(DATABASE_URL);
