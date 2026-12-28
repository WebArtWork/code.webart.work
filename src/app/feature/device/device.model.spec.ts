import { describe, expect, it } from 'vitest';
import { modelNote, parseUsage, resetLabel, windowLabel } from './device.model';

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

describe('a local model', () => {
	const model = { name: 'q', title: 'Q', downloadGb: 1, installed: false, fits: true, note: 'from the device' };
	const computer = { memoryGb: 16, cores: 4 };

	it('says what to expect on this computer, also from an older device', () => {
		const note = (more: object, state: object = { computer }) => modelNote({ ...model, ...more }, { running: true, models: [], ...state });

		expect(note({ runsOn: 'card' })).toContain('fast');
		expect(note({ runsOn: 'processor' })).toContain('Slow without');
		expect(note({})).toContain('too weak');
		expect(note({}, {})).toContain('Slow without');
		expect(note({ fits: false })).toBe('from the device');
		expect(note({ fits: false, missing: { what: 'memory', neededGb: 48 } })).toContain('Not enough memory');
		expect(note({ error: 'broken' })).toBe('broken');
	});
});
