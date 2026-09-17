import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Reads `apps/web/.env` for the suite.
 *
 * Playwright's workers do not inherit the variables bun loads from `.env` — measured, not
 * assumed: a probe project printed `DATABASE_URL: UNSET` while the app under test was connecting
 * to the same database perfectly well, because `webServer` gets its own environment.
 *
 * This mattered more than it looks. `teardown.ts` began with `if (!url) return;`, so every run
 * since the suite was written had skipped its cleanup in silence and left one account per test
 * behind. A missing variable now throws, because the failure mode of guessing is a job that
 * reports success while doing nothing.
 */
const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));

let cache: Record<string, string> | null = null;

function parseEnvFile(): Record<string, string> {
	if (cache) return cache;

	let text: string;
	try {
		text = readFileSync(ENV_FILE, 'utf8');
	} catch {
		cache = {};
		return cache;
	}

	const values: Record<string, string> = {};
	for (const line of text.split('\n')) {
		const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
		if (!match) continue;
		// Only the outermost pair of quotes, so a password containing one survives.
		values[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/s, '$2');
	}

	cache = values;
	return cache;
}

/** The process environment wins, so CI can override without editing a file. */
export function requireEnv(name: string): string {
	const value = process.env[name] ?? parseEnvFile()[name];

	if (!value) {
		throw new Error(
			`${name} is not set, and ${ENV_FILE} does not define it. The e2e suite needs it to reach ` +
				'the same database the app under test uses.'
		);
	}

	return value;
}
