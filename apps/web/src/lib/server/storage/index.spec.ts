import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { storageDriver } from './index';

/**
 * The local driver is what stands in for R2 until a bucket exists, so it is the code path every
 * support attachment actually takes today. Its two jobs worth testing are keeping a file's content
 * type — an attachment served as the wrong type is a download prompt or worse — and refusing a key
 * that could escape the directory.
 */
let dir: string;

beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), 'teggrouter-storage-'));
});

afterAll(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe('local storage driver', () => {
	it('is chosen when no R2 account is configured', () => {
		expect(storageDriver(undefined, dir).name).toBe('local');
	});

	it('hands R2 the work as soon as an account id exists', () => {
		expect(storageDriver('an-account-id', dir).name).toBe('r2');
	});

	it('round-trips a file with its content type', async () => {
		const driver = storageDriver(undefined, dir);
		const body = Buffer.from('%PDF-1.7 not really a pdf');

		await driver.put('tickets/abc/one.pdf', body, 'application/pdf');
		const stored = await driver.get('tickets/abc/one.pdf');

		expect(stored?.body.equals(body)).toBe(true);
		// Kept beside the object, because a file on disk has nowhere else to carry it.
		expect(stored?.contentType).toBe('application/pdf');
	});

	it('returns null for a key that was never written, rather than throwing', async () => {
		const driver = storageDriver(undefined, dir);
		expect(await driver.get('tickets/abc/missing.pdf')).toBeNull();
	});

	it('forgets a removed object and its type', async () => {
		const driver = storageDriver(undefined, dir);
		await driver.put('tickets/abc/two.txt', Buffer.from('bye'), 'text/plain');
		await driver.remove('tickets/abc/two.txt');
		expect(await driver.get('tickets/abc/two.txt')).toBeNull();
	});

	it('removing something that is not there is not an error', async () => {
		const driver = storageDriver(undefined, dir);
		await expect(driver.remove('tickets/abc/never.txt')).resolves.toBeUndefined();
	});

	// Keys are minted by the app and never taken from a filename, so this should be unreachable.
	// It is tested because "should be unreachable" is what every path-traversal write was called
	// before it happened.
	it.each([
		['../escape.txt', 'a parent segment'],
		['tickets/../../escape.txt', 'a parent segment further in'],
		['tickets/abc/\u0000.txt', 'a null byte'],
		['tickets/abc/../../../etc/passwd', 'a full traversal'],
		['tickets/abc/a b.txt', 'a space'],
		['C:\\windows\\system32', 'a backslash path']
	])('refuses %s (%s)', async (key) => {
		const driver = storageDriver(undefined, dir);
		await expect(driver.put(key, Buffer.from('x'), 'text/plain')).rejects.toThrow(
			/unexpected characters/
		);
	});

	it('does not leave the refused file behind', async () => {
		const driver = storageDriver(undefined, dir);
		await expect(driver.put('../escaped.txt', Buffer.from('x'), 'text/plain')).rejects.toThrow();
		await expect(readFile(join(dir, '..', 'escaped.txt'))).rejects.toThrow();
	});
});
