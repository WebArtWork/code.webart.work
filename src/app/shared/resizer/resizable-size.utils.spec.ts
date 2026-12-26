import { describe, expect, it } from 'vitest';
import { limitSize, readSize } from './resizable-size.utils';

const limits = { initial: 50, min: 25, max: 75 };

describe('resizable size', () => {
	it('stays within its limits', () => {
		expect([10, 40, 90].map((value) => limitSize(value, limits))).toEqual([25, 40, 75]);
	});

	it('reads the saved size, or starts with the first one', () => {
		expect(readSize('62.5', limits)).toBe(62.5);
		expect(readSize('900', limits)).toBe(75);
		expect([null, '', 'wide', 'NaN'].map((saved) => readSize(saved, limits))).toEqual([50, 50, 50, 50]);
	});
});
