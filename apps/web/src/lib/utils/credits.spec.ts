import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { formatCredits, formatCreditDelta, isLowBalance, lowBalanceThreshold } from './credits';

describe('formatCredits', () => {
	it('groups thousands and drops trailing zeros', () => {
		expect(formatCredits('6500.000000')).toBe('6,500');
		expect(formatCredits('18000.500000')).toBe('18,000.5');
		expect(formatCredits('0.150000')).toBe('0.15');
	});

	it('keeps decimal arithmetic exact where a float would not', () => {
		// 100 - 0.15 - 0.4 - 0.3 is 99.14999999999999 in floating point.
		const remaining = [0.15, 0.4, 0.3].reduce((acc, spend) => acc.minus(spend), new Decimal('100'));
		expect(100 - 0.15 - 0.4 - 0.3).not.toBe(99.15);
		expect(formatCredits(remaining)).toBe('99.15');
	});

	it('reports a real but tiny charge rather than rounding it to zero', () => {
		expect(formatCredits('0.004')).toBe('< 0.01');
		expect(formatCredits('0')).toBe('0');
	});
});

describe('formatCreditDelta', () => {
	it('signs both directions', () => {
		expect(formatCreditDelta('6500')).toBe('+6,500');
		expect(formatCreditDelta('-12.5')).toBe('-12.5');
	});
});

describe('low balance', () => {
	it('is ten percent of the last successful purchase', () => {
		expect(lowBalanceThreshold('6500')?.toString()).toBe('650');
		expect(isLowBalance('649', '6500')).toBe(true);
		expect(isLowBalance('651', '6500')).toBe(false);
	});

	it('never fires for an account that has never been topped up', () => {
		// Credited only by an admin adjustment: there is no purchase to measure against.
		expect(lowBalanceThreshold(null)).toBeNull();
		expect(isLowBalance('1', null)).toBe(false);
	});
});
