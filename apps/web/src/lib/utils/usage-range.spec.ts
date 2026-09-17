import { describe, expect, it } from 'vitest';
import { MAX_DAYS, dayAfter, dayStart, everyDay } from './usage-range';

describe('day boundaries', () => {
	it('starts a day at midnight UTC, whatever the machine thinks local time is', () => {
		expect(dayStart('2026-09-17').toISOString()).toBe('2026-09-17T00:00:00.000Z');
	});

	it('ends a day at the next midnight, so the bound can be exclusive', () => {
		expect(dayAfter('2026-09-17').toISOString()).toBe('2026-09-18T00:00:00.000Z');
	});

	it('crosses a month boundary', () => {
		expect(dayAfter('2026-08-31').toISOString()).toBe('2026-09-01T00:00:00.000Z');
	});

	// The hour a naive `+ 1 day` breaks, if it ever stops being pure UTC arithmetic.
	it('crosses a spring-forward date without losing an hour', () => {
		expect(dayAfter('2026-03-29').toISOString()).toBe('2026-03-30T00:00:00.000Z');
	});
});

describe('everyDay', () => {
	it('includes both ends', () => {
		expect(everyDay('2026-09-15', '2026-09-17')).toEqual([
			'2026-09-15',
			'2026-09-16',
			'2026-09-17'
		]);
	});

	it('returns a single day when the range is one day', () => {
		expect(everyDay('2026-09-17', '2026-09-17')).toEqual(['2026-09-17']);
	});

	it('returns nothing when the range runs backwards', () => {
		expect(everyDay('2026-09-17', '2026-09-15')).toEqual([]);
	});

	it('spans a month boundary without skipping or repeating a day', () => {
		const days = everyDay('2026-08-30', '2026-09-02');
		expect(days).toEqual(['2026-08-30', '2026-08-31', '2026-09-01', '2026-09-02']);
	});

	// The value reaches this from a filter the user can edit; without the cap a wide range
	// builds a list long enough to stall the request.
	it('stops at the cap instead of building an unbounded list', () => {
		expect(everyDay('2000-01-01', '2026-09-17')).toHaveLength(MAX_DAYS);
	});
});
