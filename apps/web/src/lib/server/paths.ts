import { fileURLToPath } from 'node:url';

/**
 * Where the local drivers keep what a real service would hold.
 *
 * Derived from this module's own location rather than from `process.cwd()`, which differs
 * between `vite dev`, `node build` and a test runner — three working directories would mean
 * three different mailboxes and a reset link written somewhere nobody is looking.
 */
const appRoot = new URL('../../../', import.meta.url);

export const defaultMailDir = fileURLToPath(new URL('.mail/', appRoot));
export const defaultStorageDir = fileURLToPath(new URL('.storage/', appRoot));
