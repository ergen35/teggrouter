import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { emailDriver } from './index';

/**
 * The local driver is what makes password reset buildable before Resend exists. Its contract is
 * narrow but load-bearing: the message has to reach a file, because a reset link that only ever
 * scrolls past in a terminal is a link nobody can use — and the e2e suite reads that file.
 */
let dir: string;

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), 'teggrouter-mail-'));
});

afterAll(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe('email driver selection', () => {
	it('stays local until both the key and the sender exist', () => {
		expect(emailDriver(undefined, undefined, dir).name).toBe('local');
		expect(emailDriver('re_key', undefined, dir).name).toBe('local');
		expect(emailDriver(undefined, 'a@b.test', dir).name).toBe('local');
	});

	it('uses Resend once both are configured', () => {
		expect(emailDriver('re_key', 'a@b.test', dir).name).toBe('resend');
	});
});

describe('local email driver', () => {
	it('writes the whole message where it can be read back', async () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const driver = emailDriver(undefined, undefined, dir);

		await driver.send({
			to: 'someone@example.test',
			subject: 'Reset your password',
			text: 'Open https://teggrouter.test/reset-password?token=abc123 to choose a new one.'
		});

		const files = (await readdir(dir)).filter((name) => name.endsWith('.txt'));
		expect(files).toHaveLength(1);

		const body = await readFile(join(dir, files[0]), 'utf8');
		expect(body).toContain('To: someone@example.test');
		expect(body).toContain('Subject: Reset your password');
		expect(body).toContain('token=abc123');
	});

	it('creates the directory it was pointed at', async () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const nested = join(dir, 'does', 'not', 'exist', 'yet');
		const driver = emailDriver(undefined, undefined, nested);

		await driver.send({ to: 'a@b.test', subject: 'Hello', text: 'Body' });

		expect((await readdir(nested)).filter((n) => n.endsWith('.txt'))).toHaveLength(1);
	});

	// The filename is the part that ends up in a screenshot or a shell history; it does not need
	// to carry anybody's address.
	it('keeps the recipient out of the filename', async () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const own = await mkdtemp(join(tmpdir(), 'teggrouter-mail-name-'));
		const driver = emailDriver(undefined, undefined, own);

		await driver.send({ to: 'private.person@example.test', subject: 'Hi', text: 'Body' });

		const [name] = await readdir(own);
		expect(name).not.toContain('private.person');
		expect(name).toMatch(/^[0-9a-f-]{36}\.txt$/);

		await rm(own, { recursive: true, force: true });
	});
});
