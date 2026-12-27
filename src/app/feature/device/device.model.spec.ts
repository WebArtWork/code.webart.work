import { describe, expect, it } from 'vitest';
import { parseUsage, resetLabel, windowLabel } from './device.model';

describe('usage of an account', () => {
	it('names the limits', () => {
		expect(windowLabel('five_hour')).toBe('5 hours');
		expect(windowLabel('weekly Opus')).toBe('weekly Opus');
	});

	it('shows only the time for a reset today, and the words of the provider without a time', () => {
		const now = new Date(2026, 11, 27, 10, 0);
		const today = resetLabel({ id: 'five_hour', usedPercent: 1, resetsAt: new Date(2026, 11, 27, 14, 30).getTime() }, 'en', now);
		const later = resetLabel({ id: 'weekly', usedPercent: 1, resetsAt: new Date(2026, 11, 30, 14, 30).getTime() }, 'en', now);

		expect(today).not.toContain('Dec');
		expect(later).toContain('Dec');
		expect(resetLabel({ id: 'weekly', usedPercent: 1, resetsText: 'Dec 28, 4am' }, 'en', now)).toBe('Dec 28, 4am');
	});

	it('reads usage from another device and refuses anything else', () => {
		expect(parseUsage(JSON.stringify({ windows: [{ id: 'weekly', usedPercent: 140 }], limited: true, updatedAt: 5 }))).toEqual({
			windows: [{ id: 'weekly', usedPercent: 100 }],
			limited: true,
			updatedAt: 5,
		});
		expect(parseUsage('{"windows":[null,{"id":1}]}')).toBeNull();
		expect(parseUsage('nonsense')).toBeNull();
		expect(parseUsage(undefined)).toBeNull();
	});
});
