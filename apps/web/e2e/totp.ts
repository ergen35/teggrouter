import { createHmac } from 'node:crypto';

/**
 * A six-digit TOTP code, computed the way an authenticator app would (RFC 6238).
 *
 * The admin zone is unreachable without one — §6.2 makes enrolment mandatory for both staff
 * roles, and the layout guard redirects to the enrolment page until it is done. Stubbing that
 * out for the tests would mean the suite never exercises the guard that matters most.
 *
 * Thirty-odd lines rather than a dependency: the whole algorithm is one HMAC and a truncation,
 * and a test helper that pulls in a crypto library is a test helper nobody audits.
 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(secret: string): Buffer {
	const clean = secret.replace(/=+$/, '').replace(/\s/g, '').toUpperCase();
	const bytes: number[] = [];
	let bits = 0;
	let value = 0;

	for (const char of clean) {
		const index = ALPHABET.indexOf(char);
		if (index === -1) throw new Error(`"${char}" is not base32; the secret was misread.`);

		value = (value << 5) | index;
		bits += 5;

		if (bits >= 8) {
			bits -= 8;
			bytes.push((value >>> bits) & 0xff);
		}
	}

	return Buffer.from(bytes);
}

/** `atTime` exists so a test can prove a code expires, not just that one works. */
export function totp(secret: string, atTime = Date.now(), period = 30, digits = 6): string {
	const counter = Math.floor(atTime / 1000 / period);

	const message = Buffer.alloc(8);
	// A 64-bit counter written as two 32-bit halves: `writeBigUInt64BE` would need a BigInt for
	// a value that cannot exceed 2^53 here anyway.
	message.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
	message.writeUInt32BE(counter >>> 0, 4);

	const digest = createHmac('sha1', base32Decode(secret)).update(message).digest();

	// Dynamic truncation: the low nibble of the last byte picks where the four-byte window starts.
	const offset = digest[digest.length - 1] & 0x0f;
	const binary =
		((digest[offset] & 0x7f) << 24) |
		(digest[offset + 1] << 16) |
		(digest[offset + 2] << 8) |
		digest[offset + 3];

	return String(binary % 10 ** digits).padStart(digits, '0');
}

/** Milliseconds until the current code rolls over, for a test that must not submit a stale one. */
export function msUntilNextCode(atTime = Date.now(), period = 30): number {
	return period * 1000 - (atTime % (period * 1000));
}
