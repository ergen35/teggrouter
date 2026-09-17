import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type StoredObject = { body: Buffer; contentType: string };

export type StorageDriver = {
	readonly name: 'r2' | 'local';
	put(key: string, body: Buffer, contentType: string): Promise<void>;
	get(key: string): Promise<StoredObject | null>;
	remove(key: string): Promise<void>;
};

/**
 * Keys are minted by the app, never taken from a filename. This is belt and braces: a `..` in a
 * key would otherwise let a write escape the directory, and the cost of checking is nothing.
 */
function safeSegment(key: string): string {
	if (!/^[A-Za-z0-9._/-]+$/.test(key) || key.includes('..')) {
		throw new Error('Refusing a storage key with unexpected characters.');
	}
	return key;
}

function localDriver(directory: string): StorageDriver {
	const pathFor = (key: string) => join(directory, safeSegment(key));

	return {
		name: 'local',

		async put(key, body, contentType) {
			const path = pathFor(key);
			await mkdir(join(path, '..'), { recursive: true });
			await writeFile(path, body);
			// Beside the object, because a local file has nowhere else to carry its type and
			// serving an attachment back with the wrong one is how a PDF becomes a download prompt.
			await writeFile(`${path}.type`, contentType, 'utf8');
		},

		async get(key) {
			const path = pathFor(key);
			try {
				const [body, contentType] = await Promise.all([
					readFile(path),
					readFile(`${path}.type`, 'utf8').catch(() => 'application/octet-stream')
				]);
				return { body, contentType: contentType.trim() };
			} catch {
				return null;
			}
		},

		async remove(key) {
			const path = pathFor(key);
			await rm(path, { force: true });
			await rm(`${path}.type`, { force: true });
		}
	};
}

const r2Driver = (): StorageDriver => ({
	name: 'r2',
	async put() {
		// Deliberately not a silent no-op: reaching here means the R2 variables are set but the
		// S3 client was never written, and pretending an upload succeeded loses the file.
		throw new Error('The R2 storage driver is not implemented yet.');
	},
	async get() {
		throw new Error('The R2 storage driver is not implemented yet.');
	},
	async remove() {
		throw new Error('The R2 storage driver is not implemented yet.');
	}
});

/** Same rule as every other adapter here: configuration decides, not a flag. */
export function storageDriver(accountId: string | undefined, localDir: string): StorageDriver {
	return accountId ? r2Driver() : localDriver(localDir);
}
