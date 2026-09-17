import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, isoDate } from './dates';

describe('date formatting', () => {
	// The whole reason these helpers exist: `17/09/2026` and `09/17/2026` are the same string
	// to a parser and opposite dates to a reader, so the month is always spelled.
	it('spells the month rather than numbering it', () => {
		expect(formatDate(new Date('2026-09-17T12:00:00Z'))).toBe('17 Sept 2026');
	});

	it('accepts an ISO string as readily as a Date', () => {
		expect(formatDate('2026-01-05T00:00:00Z')).toBe(formatDate(new Date('2026-01-05T00:00:00Z')));
	});

	it('adds the time when two events on one day have to be told apart', () => {
		expect(formatDateTime('2026-09-17T08:05:00Z')).toMatch(/17 Sept 2026, \d{2}:\d{2}/);
	});

	it('gives a machine-readable day for a datetime attribute', () => {
		expect(isoDate('2026-09-17T23:59:59Z')).toBe('2026-09-17');
	});
});
