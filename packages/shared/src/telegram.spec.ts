import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test';
import { telegramDriver } from './telegram';

let dir: string;

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), 'teggrouter-telegram-'));
});

afterAll(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe('telegramDriver', () => {
	it('uses the bot only when both the token and the chat id exist', () => {
		expect(telegramDriver('token', '-100123', join(dir, 'a.log')).name).toBe('telegram');
		expect(telegramDriver('token', undefined, join(dir, 'a.log')).name).toBe('local');
		expect(telegramDriver(undefined, '-100123', join(dir, 'a.log')).name).toBe('local');
		expect(telegramDriver(undefined, undefined, join(dir, 'a.log')).name).toBe('local');
	});

	it('appends each message rather than overwriting the last one', async () => {
		spyOn(console, 'info').mockImplementation(() => {});
		const path = join(dir, 'nested', 'messages.log');
		const driver = telegramDriver(undefined, undefined, path);

		await driver.send('New ticket from someone');
		await driver.send('New message on "Billing"');

		const lines = (await readFile(path, 'utf8')).trim().split('\n');
		expect(lines).toHaveLength(2);
		expect(lines[0]).toContain('New ticket from someone');
		expect(lines[1]).toContain('New message on "Billing"');
	});

	it('keeps one notification on one line, so the file stays greppable', async () => {
		spyOn(console, 'info').mockImplementation(() => {});
		const path = join(dir, 'multiline.log');

		await telegramDriver(undefined, undefined, path).send('Subject\nBody\nLink');

		const lines = (await readFile(path, 'utf8')).trim().split('\n');
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain('Subject\\nBody\\nLink');
	});
});
