import { describe, expect, it } from 'vitest';
import { msUntilNextCode, totp } from './totp';

/**
 * RFC 6238's own published vectors (the SHA-1 set, base32 of the ASCII secret
 * "12345678901234567890"), so a mistake in the helper fails here rather than showing up as an
 * unexplained "that code was not accepted" in the admin suite.
 *
 * Worth recording: the first draft of this file had the 2009 vector wrong and the helper right.
 * Two of three passing is what said which one to doubt.
 */
const RFC_SECRET_BASE32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('totp', () => {
	it('matches the RFC 6238 vector for 1970-01-01T00:00:59Z', () => {
		expect(totp(RFC_SECRET_BASE32, 59_000, 30, 8)).toBe('94287082');
	});

	it('matches the RFC 6238 vector for 2005-03-18T01:58:29Z', () => {
		expect(totp(RFC_SECRET_BASE32, 1_111_111_109_000, 30, 8)).toBe('07081804');
	});

	it('matches the RFC 6238 vector for 2009-02-13T23:31:30Z', () => {
		expect(totp(RFC_SECRET_BASE32, 1_234_567_890_000, 30, 8)).toBe('89005924');
	});

	it('matches the RFC 6238 vector for 2033-05-18T03:33:20Z', () => {
		expect(totp(RFC_SECRET_BASE32, 2_000_000_000_000, 30, 8)).toBe('69279037');
	});

	it('gives six digits by default, zero-padded when the value is short', () => {
		expect(totp(RFC_SECRET_BASE32)).toMatch(/^\d{6}$/);
	});

	it('holds the same code for a whole 30-second window and changes at the boundary', () => {
		expect(totp(RFC_SECRET_BASE32, 60_000)).toBe(totp(RFC_SECRET_BASE32, 89_999));
		expect(totp(RFC_SECRET_BASE32, 60_000)).not.toBe(totp(RFC_SECRET_BASE32, 90_000));
	});

	it('decodes lowercase and spaced secrets, which is how they are displayed', () => {
		expect(totp('gezd gnbv gy3t qojq gezd gnbv gy3t qojq', 59_000, 30, 8)).toBe('94287082');
	});

	it('refuses a secret that is not base32 rather than returning a wrong code', () => {
		expect(() => totp('not-base32!')).toThrow(/base32/);
	});

	it('reports the time left in the window', () => {
		expect(msUntilNextCode(60_000)).toBe(30_000);
		expect(msUntilNextCode(89_000)).toBe(1_000);
	});

	// A counter past 2^32, where a 32-bit write would silently wrap and produce a valid-looking
	// code for the wrong window.
	it('matches the RFC 6238 vector beyond the 32-bit counter boundary', () => {
		expect(totp(RFC_SECRET_BASE32, 20_000_000_000_000, 30, 8)).toBe('65353130');
	});
});
